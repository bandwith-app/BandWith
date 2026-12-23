import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * To-dos written on the gig's page: the day set by hand, the tick, and what waits for signal.
 * Made-up band (New York).
 */
const db = vi.hoisted(() => ({
  calls: [] as { op: string; arg?: any; id?: unknown }[],
  rows: [] as Record<string, unknown>[],
  waiting: [] as unknown[],
  fail: false,
}));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => {
      const call: { op: string; arg?: any; id?: unknown } = { op: 'select' };
      const q: any = {
        select: () => q, order: () => q, in: () => q,
        eq: (c: string, v: unknown) => ((call.id = c === 'id' ? v : call.id), q),
        upsert: (arg: any) => ((call.op = 'upsert'), (call.arg = arg), q),
        update: (arg: any) => ((call.op = 'update'), (call.arg = arg), q),
        delete: () => ((call.op = 'delete'), q),
        then: (res: (v: unknown) => void) => {
          db.calls.push(call);
          if (call.op === 'select') return Promise.resolve(db.fail ? { data: null, error: { message: 'Failed to fetch' } } : { data: db.rows, error: null }).then(res);
          return Promise.resolve({ data: [{ id: 'x' }], error: null }).then(res);
        },
      };
      return q;
    },
  },
}));
vi.mock('@/lib/offline/syncQueue', () => ({ waitingTaskChanges: async () => db.waiting, waitingGigExtras: async () => ({ extras: null }) }));

import { listEventTasks, syncEventTasks } from '../eventTasks';
import { mergeExtras } from '@/lib/offline/eventExtras';

beforeEach(() => {
  db.calls.length = 0;
  db.rows = [];
  db.waiting = [];
  db.fail = false;
});
const GIG = '2099-06-20';
const update = () => db.calls.find((c) => c.op === 'update')?.arg;
const added = () => db.calls.find((c) => c.op === 'upsert')?.arg;

describe('when a to-do is due', () => {
  it('a saved one gets the day picked, and only that is written', async () => {
    await syncEventTasks('g', [{ id: 't', title: 'Rent PA', was: { title: 'Rent PA', dueDate: null }, dueOffset: null, dueDate: '2099-06-11' }], GIG);
    expect(update()).toEqual({ due_date: '2099-06-11' });
  });
  it('"The day before" follows the day the gig has when it is sent', async () => {
    await syncEventTasks('g', [{ id: 't', title: 'Rent PA', was: { title: 'Rent PA', dueDate: '2099-06-19' }, dueOffset: -1, dueDate: '2099-06-19' }], '2099-06-27');
    expect(update()).toEqual({ due_date: '2099-06-26' });
  });
  it('the day is taken off', async () => {
    await syncEventTasks('g', [{ id: 't', title: 'Rent PA', was: { title: 'Rent PA', dueDate: '2099-06-19' }, dueOffset: null, dueDate: null }], GIG);
    expect(update()).toEqual({ due_date: null });
  });
  it('a form that does not know the day leaves it', async () => {
    await syncEventTasks('g', [{ id: 't', title: 'Rent the PA', was: { title: 'Rent PA' } }], GIG);
    expect(update()).toEqual({ title: 'Rent the PA' });
  });
  it('a new one is saved with its day and its tick', async () => {
    await syncEventTasks('g', [{ title: 'Rent PA', dueDate: '2099-06-11', done: true }], GIG);
    expect(added()[0]).toMatchObject({ due_date: '2099-06-11', is_completed: true });
  });
});

describe('a tick', () => {
  it('writes only the tick, what a member may write', async () => {
    await syncEventTasks('g', [{ id: 't', title: 'Rent PA', was: { title: 'Rent PA', done: false }, done: true }], GIG);
    expect(update()).toEqual({ is_completed: true });
  });
});

it('a list added at once keeps its order: each to-do has its own instant', async () => {
  await syncEventTasks('g', [{ title: 'A' }, { title: 'B' }, { title: 'C' }], GIG);
  const at = added().map((r: { created_at: string }) => r.created_at);
  expect([...at].sort()).toEqual(at);
  expect(new Set(at).size).toBe(3);
});

describe('what waits for signal is on the page', () => {
  const row = (id: string, title: string) => ({ id, event_id: 'g', title, is_completed: false, due_date: null, assigned_to: null, assignee_ids: [], required: false, notes: null });
  it('added, given, ticked, dated and taken out', async () => {
    db.rows = [row('a', 'Rent PA'), row('b', 'Book van'), row('c', 'Call Joe')];
    db.waiting = [
      { drafts: [{ clientId: 'n', title: 'Print setlists', dueOffset: -1 }], originalIds: [], eventDate: GIG },
      { drafts: [{ id: 'a', title: 'Rent PA', assigneeIds: ['marta'], done: true }], originalIds: [], eventDate: GIG },
      { drafts: [], originalIds: ['b'], eventDate: GIG },
      { drafts: [{ id: 'n', title: 'Print the setlists', dueOffset: null, dueDate: '2099-06-11' }], originalIds: [], eventDate: GIG },
    ];
    const { data } = await listEventTasks('g');
    expect(data.map((x) => x.title)).toEqual(['Rent PA', 'Call Joe', 'Print the setlists']);
    expect(data[0]).toMatchObject({ assignee_ids: ['marta'], is_completed: true, waiting: true });
    expect(data[1].waiting).toBeUndefined();
    expect(data[2]).toMatchObject({ due_date: '2099-06-11', waiting: true });
  });
  it('also when the list itself cannot be read', async () => {
    db.fail = true;
    db.waiting = [{ drafts: [{ clientId: 'n', title: 'Print setlists' }], originalIds: [], eventDate: GIG }];
    const { data, error } = await listEventTasks('g');
    expect(error).toBeTruthy();
    expect(data.map((x) => x.title)).toEqual(['Print setlists']);
  });
});

describe('a gig made with no signal, its to-dos changed before it is sent', () => {
  const tasks = { drafts: [{ clientId: 'a', title: 'Rent PA', dueOffset: -7 }, { clientId: 'b', title: 'Book van' }], originalIds: [], eventDate: GIG };
  it('the day and the tick go in, the order stays', () => {
    const out = mergeExtras({ tasks }, { tasks: { drafts: [{ id: 'a', title: 'Rent PA', dueOffset: null, dueDate: '2099-06-11', done: true }], originalIds: [], eventDate: GIG } });
    expect(out?.tasks?.drafts.map((d) => d.title)).toEqual(['Rent PA', 'Book van']);
    expect(out?.tasks?.drafts[0]).toMatchObject({ clientId: 'a', dueOffset: null, dueDate: '2099-06-11', done: true, edited: ['due', 'done'] });
  });
});
