import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Cases 235 and 239 (12-20): a task can be given to one or more people
 * (rehearsal_tasks.assignee_ids, migration 291; assigned_to keeps the first
 * one for older builds), and a to-do list's "Required" stays on the task
 * (rehearsal_tasks.required). Made-up band (New York).
 */
const db = vi.hoisted(() => ({
  calls: [] as { op: string; arg?: any; filters: [string, unknown][]; select?: string }[],
  /** Rows an update or select answers with (null = the default). */
  answer: null as null | ((c: { op: string }) => { data: any; error: any }),
}));

// Nothing waits for signal here.
vi.mock('@/lib/offline/syncQueue', () => ({ waitingTaskChanges: async () => [] }));
vi.mock('@/lib/supabase', () => {
  const from = () => {
    const call: { op: string; arg?: any; filters: [string, unknown][]; select?: string } = { op: 'select', filters: [] };
    const q: any = {
      select: (cols?: string) => {
        if (call.op === 'select' || !call.select) call.select = cols ?? '*';
        return q;
      },
      insert: (arg: any) => ((call.op = 'insert'), (call.arg = arg), q),
      upsert: (arg: any) => ((call.op = 'upsert'), (call.arg = arg), q),
      update: (arg: any) => ((call.op = 'update'), (call.arg = arg), q),
      delete: () => ((call.op = 'delete'), q),
      eq: (c: string, v: unknown) => (call.filters.push([c, v]), q),
      in: (c: string, v: unknown) => (call.filters.push([c, v]), q),
      order: () => q,
      then: (res: (v: unknown) => void, rej?: (e: unknown) => void) => {
        db.calls.push(call);
        const out = db.answer
          ? db.answer(call)
          : { data: call.op === 'update' || call.op === 'delete' ? [{ id: 'x' }] : [], error: null };
        return Promise.resolve(out).then(res, rej);
      },
    };
    return q;
  };
  return { supabase: { from } };
});

import { orderTasks } from '@/lib/todos';
import { listEventTasks, syncEventTasks, type EventTask } from '../eventTasks';

beforeEach(() => {
  db.calls.length = 0;
  db.answer = null;
});

const JONAH = 'u-jonah';
const MARTA = 'u-marta';
const LEO = 'u-leo';

describe('235: who does a task', () => {
  it('a new task is saved with everyone picked, and the first one in assigned_to', async () => {
    const { error } = await syncEventTasks('ev', [{ title: 'Print setlists', assigneeIds: [MARTA, LEO] }], '2099-06-06', []);
    expect(error).toBeNull();
    const up = db.calls.find((c) => c.op === 'upsert')!;
    expect(up.arg[0]).toMatchObject({ title: 'Print setlists', assignee_ids: [MARTA, LEO], assigned_to: MARTA });
  });

  it('a new task given to nobody has an empty list', async () => {
    await syncEventTasks('ev', [{ title: 'Bring the PA' }], '2099-06-06', []);
    const up = db.calls.find((c) => c.op === 'upsert')!;
    expect(up.arg[0]).toMatchObject({ assignee_ids: [], assigned_to: null });
  });

  it('a saved task given to someone else is updated, and must come back written', async () => {
    const { error } = await syncEventTasks('ev', [{ id: 't1', title: 'Bring the PA', assigneeIds: [JONAH] }], '2099-06-06', ['t1']);
    expect(error).toBeNull();
    const upd = db.calls.find((c) => c.op === 'update')!;
    expect(upd.arg).toMatchObject({ title: 'Bring the PA', assignee_ids: [JONAH], assigned_to: JONAH });
    expect(upd.select).toBeTruthy();
  });

  it('a saved task whose people are not known by the form keeps them (no assignee columns written)', async () => {
    await syncEventTasks('ev', [{ id: 't1', title: 'Bring the PA' }], '2099-06-06', ['t1']);
    const upd = db.calls.find((c) => c.op === 'update')!;
    expect(upd.arg).toEqual({ title: 'Bring the PA' });
  });

  it('an update refused by the database (0 rows) is not "saved"', async () => {
    db.answer = (c) => ({ data: c.op === 'update' ? [] : [], error: null });
    const { error } = await syncEventTasks('ev', [{ id: 't1', title: 'Bring the PA', assigneeIds: [JONAH] }], '2099-06-06', ['t1']);
    expect(error).toBeTruthy();
  });

  it('tasks read back with their people (old rows: assigned_to only)', async () => {
    db.answer = () => ({
      data: [
        { id: 'a', event_id: 'ev', title: 'Print setlists', is_completed: false, assignee_ids: [MARTA, LEO], assigned_to: MARTA, required: false },
        { id: 'b', event_id: 'ev', title: 'Old row', is_completed: false, assigned_to: JONAH },
      ],
      error: null,
    });
    const { data } = await listEventTasks('ev');
    expect(db.calls[0].select).toMatch(/assignee_ids/);
    expect(db.calls[0].select).toMatch(/required/);
    expect(data[0].assignee_ids).toEqual([MARTA, LEO]);
    expect(data[1].assignee_ids).toEqual([JONAH]);
  });
});

describe('239: Required stays on the task', () => {
  it('a task from a to-do list marked Required is saved required', async () => {
    await syncEventTasks('ev', [{ title: 'Pack the truck', required: true, dueOffset: -1 }, { title: 'Soundcheck' }], '2099-06-06', []);
    const up = db.calls.find((c) => c.op === 'upsert')!;
    expect(up.arg[0]).toMatchObject({ title: 'Pack the truck', required: true });
    expect(up.arg[1]).toMatchObject({ title: 'Soundcheck', required: false });
  });

  it('required tasks not done yet come first; done ones go back to their place', () => {
    const task = (id: string, required: boolean, done: boolean): EventTask => ({
      id, event_id: 'ev', title: id, is_completed: done, due_date: null, assigned_to: null, assignee_ids: [], required, notes: null,
    });
    const list = [task('soundcheck', false, false), task('pack', true, false), task('invoice', false, false), task('contract', true, true)];
    expect(orderTasks(list).map((x) => x.id)).toEqual(['pack', 'soundcheck', 'invoice', 'contract']);
  });
});
