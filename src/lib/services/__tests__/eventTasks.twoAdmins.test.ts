import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Final audit before the release.
 * M3: two admins on one event's to-dos. One deleted by someone else stopped all
 * the new ones; to-dos nobody touched here were written over a rename made
 * meanwhile.
 * A3: a build given out before migration 291 (no assignee_ids, no required)
 * still shows and saves to-dos, with the columns of before.
 * A small table answers as PostgREST does.
 */
type Row = Record<string, any>;
const db = vi.hoisted(() => ({
  rows: [] as Record<string, any>[],
  events: ['ev'] as string[],
  /** Rows this person reads but may not change. */
  locked: [] as string[],
  /** Before 291: these columns are not there. */
  without: [] as string[],
  /** Any other refusal, for every call. */
  refuse: null as null | { code: string; message: string },
  writes: [] as { op: string; arg: any }[],
}));

vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let op = 'select';
    let arg: any;
    let cols = '';
    const filters: ((r: Row) => boolean)[] = [];
    const run = () => {
      if (db.refuse) return { data: null, error: db.refuse };
      if (table === 'events') return { data: db.events.map((id) => ({ id })).filter((r) => filters.every((f) => f(r))), error: null };
      if (op === 'select') {
        const missing = db.without.find((c) => cols.includes(c));
        if (missing) return { data: null, error: { code: '42703', message: `column rehearsal_tasks.${missing} does not exist` } };
      } else if (op !== 'delete') {
        const named = Object.keys(Array.isArray(arg) ? arg[0] : arg);
        const missing = db.without.find((c) => named.includes(c));
        if (missing) return { data: null, error: { code: 'PGRST204', message: `Could not find the '${missing}' column of 'rehearsal_tasks' in the schema cache` } };
      }
      const hit = db.rows.filter((r) => filters.every((f) => f(r)));
      if (op === 'select') return { data: hit.map((r) => ({ ...r })), error: null };
      db.writes.push({ op, arg });
      if (op === 'upsert') {
        for (const r of arg) if (!db.rows.some((x) => x.id === r.id)) db.rows.push({ ...r });
        return { data: null, error: null };
      }
      const mine = hit.filter((r) => !db.locked.includes(r.id));
      if (op === 'delete') db.rows = db.rows.filter((r) => !mine.includes(r));
      else mine.forEach((r) => Object.assign(r, arg));
      return { data: mine.map((r) => ({ id: r.id })), error: null };
    };
    const q: any = {
      select: (c?: string) => ((cols = c ?? '*'), q),
      upsert: (a: any) => ((op = 'upsert'), (arg = a), q),
      update: (a: any) => ((op = 'update'), (arg = a), q),
      delete: () => ((op = 'delete'), q),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), q),
      order: () => q,
      limit: () => q,
      then: (res: (v: unknown) => void, rej?: (e: unknown) => void) => Promise.resolve(run()).then(res, rej),
    };
    return q;
  };
  return { supabase: { from } };
});

import { listEventTasks, setEventTaskDone, syncEventTasks } from '../eventTasks';
import appSource from '@/app/AuthenticatedApp.tsx?raw';

const JONAH = 'u-jonah';
const MARTA = 'u-marta';
const row = (id: string, title: string, more: Row = {}): Row => ({
  id, event_id: 'ev', title, is_completed: false, due_date: null, assigned_to: null, assignee_ids: [], required: false, notes: null, ...more,
});
const titles = () => db.rows.map((r) => r.title);
const updates = () => db.writes.filter((w) => w.op === 'update');

beforeEach(() => {
  db.rows = [row('pa', 'Rent PA'), row('van', 'Book van')];
  db.events = ['ev'];
  db.locked = [];
  db.without = [];
  db.refuse = null;
  db.writes = [];
});

describe('M3: two admins on the same to-dos', () => {
  const opened = [
    { id: 'pa', title: 'Rent PA', assigneeIds: [], was: { title: 'Rent PA', assigneeIds: [] } },
    { id: 'van', title: 'Book van', assigneeIds: [], was: { title: 'Book van', assigneeIds: [] } },
  ];

  it('one deleted by someone else is skipped, and the new one is added', async () => {
    db.rows = db.rows.filter((r) => r.id !== 'van');
    const { error } = await syncEventTasks('ev', [opened[0], { ...opened[1], title: 'Book the big van' }, { title: 'Buy strings' }], '2099-01-10', ['pa', 'van']);
    expect(error).toBeNull();
    expect(titles()).toEqual(['Rent PA', 'Buy strings']);
  });

  it('the same for a change the queue of an older build kept', async () => {
    db.rows = db.rows.filter((r) => r.id !== 'van');
    const { error } = await syncEventTasks('ev', [{ id: 'pa', title: 'Rent PA' }, { id: 'van', title: 'Book van' }, { title: 'Buy strings' }], '2099-01-10', ['pa', 'van']);
    expect(error).toBeNull();
    expect(titles()).toEqual(['Rent PA', 'Buy strings']);
  });

  it('a to-do not touched here is not sent: the rename made meanwhile stays, and who does it', async () => {
    Object.assign(db.rows[0], { title: 'Rent PA and monitors', assignee_ids: [MARTA], assigned_to: MARTA });
    const { error } = await syncEventTasks('ev', [opened[0], { ...opened[1], title: 'Book the big van' }], '2099-01-10', ['pa', 'van']);
    expect(error).toBeNull();
    expect(titles()).toEqual(['Rent PA and monitors', 'Book the big van']);
    expect(db.rows[0].assignee_ids).toEqual([MARTA]);
    expect(updates()).toEqual([{ op: 'update', arg: { title: 'Book the big van' } }]);
  });

  it('only who does it changed here: their new title stays', async () => {
    db.rows[0].title = 'Rent PA and monitors';
    await syncEventTasks('ev', [{ ...opened[0], assigneeIds: [JONAH] }, opened[1]], '2099-01-10', ['pa', 'van']);
    expect(db.rows[0]).toMatchObject({ title: 'Rent PA and monitors', assignee_ids: [JONAH], assigned_to: JONAH });
    expect(updates()).toHaveLength(1);
  });

  it('still there but not theirs to change: said, not skipped', async () => {
    db.locked = ['van'];
    const { error } = await syncEventTasks('ev', [opened[0], { ...opened[1], title: 'Book the big van' }], '2099-01-10', ['pa', 'van']);
    expect(error?.message).toMatch(/can't edit this event's tasks/);
  });

  it('the event itself no longer readable (out of the band): said, not taken for a deleted to-do', async () => {
    db.rows = [];
    db.events = [];
    const { error } = await syncEventTasks('ev', [opened[0], { ...opened[1], title: 'Book the big van' }], '2099-01-10', ['pa', 'van']);
    expect(error?.message).toMatch(/can't edit this event's tasks/);
  });

  it('only a removal, by someone out of the band: said, not taken for saved', async () => {
    db.rows = [];
    db.events = [];
    const { error } = await syncEventTasks('ev', [opened[0]], '2099-01-10', ['pa', 'van']);
    expect(error?.message).toMatch(/can't edit this event's tasks/);
  });

  it('only a removal, by someone who may no longer change the list: said too', async () => {
    db.locked = ['van'];
    const { error } = await syncEventTasks('ev', [opened[0]], '2099-01-10', ['pa', 'van']);
    expect(error?.message).toMatch(/can't edit this event's tasks/);
  });

  it('a removal the other admin made first is saved', async () => {
    db.rows = db.rows.filter((r) => r.id !== 'van');
    expect((await syncEventTasks('ev', [opened[0]], '2099-01-10', ['pa', 'van'])).error).toBeNull();
  });

  it('the Edit page sends what each to-do was when it opened', () => {
    expect(appSource).toMatch(/was: t\.id && originalTaskIds\.includes\(t\.id\)/);
  });
});

describe('A3: a build given out before 291', () => {
  beforeEach(() => {
    db.without = ['assignee_ids', 'required'];
    db.rows = [
      { id: 'pa', event_id: 'ev', title: 'Rent PA', is_completed: false, due_date: null, assigned_to: JONAH, notes: null },
      { id: 'van', event_id: 'ev', title: 'Book van', is_completed: false, due_date: null, assigned_to: null, notes: null },
    ];
  });

  it('shows the to-dos, with the one person of before', async () => {
    const { data, error } = await listEventTasks('ev');
    expect(error).toBeNull();
    expect(data.map((x) => [x.title, x.assignee_ids, x.required])).toEqual([['Rent PA', [JONAH], false], ['Book van', [], false]]);
  });

  it('adds one, with its first person', async () => {
    const { error } = await syncEventTasks('ev', [{ title: 'Buy strings', assigneeIds: [MARTA, JONAH], required: true }], '2099-01-10', []);
    expect(error).toBeNull();
    const added = db.rows.find((r) => r.title === 'Buy strings')!;
    expect(added.assigned_to).toBe(MARTA);
    expect(Object.keys(added)).not.toContain('assignee_ids');
    expect(Object.keys(added)).not.toContain('required');
  });

  it('gives a saved one to someone else, renames it, marks it done', async () => {
    const { error } = await syncEventTasks('ev', [{ id: 'pa', title: 'Rent the PA', assigneeIds: [MARTA], required: true }, { id: 'van', title: 'Book van' }], '2099-01-10', ['pa', 'van']);
    expect(error).toBeNull();
    expect(db.rows[0]).toMatchObject({ title: 'Rent the PA', assigned_to: MARTA });
    expect((await setEventTaskDone('pa', true)).error).toBeNull();
  });

  it('given to someone before 291, it still has them after it', async () => {
    await syncEventTasks('ev', [{ id: 'van', title: 'Book van', assigneeIds: [MARTA] }], '2099-01-10', ['van']);
    db.without = [];
    db.rows.forEach((r) => Object.assign(r, { assignee_ids: [], required: false }));
    expect((await listEventTasks('ev')).data.map((x) => x.assignee_ids)).toEqual([[JONAH], [MARTA]]);
    // Taken from everyone later: nobody.
    await syncEventTasks('ev', [{ id: 'van', title: 'Book van', assigneeIds: [], was: { title: 'Book van', assigneeIds: [MARTA] } }], null, ['van']);
    expect((await listEventTasks('ev')).data[1].assignee_ids).toEqual([]);
  });

  it('only for that: any other refusal is said, and not tried again', async () => {
    db.refuse = { code: '42501', message: 'permission denied for table rehearsal_tasks' };
    expect((await listEventTasks('ev')).error).toBeTruthy();
    expect((await syncEventTasks('ev', [{ title: 'Buy strings' }], null, [])).error).toBeTruthy();
    db.refuse = { code: '42703', message: 'column rehearsal_tasks.notes does not exist' };
    expect((await listEventTasks('ev')).error).toBeTruthy();
  });
});
