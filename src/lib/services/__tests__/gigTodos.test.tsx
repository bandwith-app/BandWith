import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The to-dos of a gig's page: every change saved as it is made. Made-up band (New York). */
const srv = vi.hoisted(() => ({
  rows: [] as any[],
  saves: [] as any[],
  answer: null as null | ((n: number) => Promise<any> | any),
  waiting: [] as any[],
  offline: false,
  /** Taken out one at a time, and why not. */
  deleted: [] as string[],
  refuse: null as null | { code?: string; message: string },
  /** Holds the reading of the list. */
  hold: null as null | Promise<void>,
  queue: new Set<() => void>(),
  toasts: [] as string[],
}));
vi.mock('@/lib/supabase', () => ({ supabase: { from: () => { const q: any = { select: () => q, delete: () => ((q.del = true), q), eq: (c: string, v: string) => (c === 'id' && (q.id = v), q), order: () => q, then: (r: any) => {
  if (q.del && !srv.offline) {
    if (srv.refuse) return Promise.resolve({ data: null, error: srv.refuse }).then(r);
    srv.deleted.push(q.id);
    srv.rows = srv.rows.filter((x) => x.id !== q.id);
  }
  const res = srv.offline ? { data: null, error: { message: 'Failed to fetch' } } : { data: srv.rows.filter((x) => !q.id || x.id === q.id).map((x) => ({ ...x })), error: null }; return Promise.resolve(srv.hold).then(() => res).then(r); } }; return q; } } }));
vi.mock('@/lib/offline/syncQueue', () => ({
  waitingTaskChanges: async () => srv.waiting,
  waitingGigExtras: async () => ({ extras: null }),
  subscribeToSyncQueue: (cb: () => void) => { srv.queue.add(cb); return () => srv.queue.delete(cb); },
}));
vi.mock('@/lib/appToast', () => ({ showAppToast: (m: string) => { srv.toasts.push(m); return ''; } }));
vi.mock('../eventEdits', () => ({
  saveTasksEdit: vi.fn(async (_e: string, drafts: any[], _d: string, out: string[], _t: string, openedAs?: unknown) => {
    srv.saves.push({ drafts: JSON.parse(JSON.stringify(drafts)), out, openedAs });
    const res = (await srv.answer?.(srv.saves.length)) ?? { error: null };
    if (res.error || res.offline) return res;
    srv.rows = srv.rows.filter((r) => !out.includes(r.id));
    for (const d of drafts) {
      const id = d.id ?? d.clientId;
      const at = srv.rows.find((r) => r.id === id);
      const next = { ...(at ?? { id, event_id: 'g', is_completed: false, due_date: null, assignee_ids: [], required: false, notes: null }), title: d.title };
      if (d.assigneeIds) next.assignee_ids = d.assigneeIds;
      if (d.dueDate !== undefined) next.due_date = d.dueDate;
      if (d.done !== undefined) next.is_completed = d.done;
      if (d.required !== undefined) next.required = d.required;
      srv.rows = at ? srv.rows.map((r) => (r.id === id ? next : r)) : [...srv.rows, next];
    }
    return res;
  }),
}));

import { flushDeletes, resetDeferredDeletes, undoDelete } from '@/lib/deferredDelete';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';
import { dropHeld, kept } from '@/lib/heldWrites';
import { LIVE_REFUSED_EVENT } from '@/lib/liveOutbox';
import { clearUnsavedPartsForTests, keepUnsavedParts, tasksPart, unsavedParts } from '@/lib/unsavedEventParts';
import { clearGigTodosForTests, useGigTodos } from '../gigTodos';

const task = (id: string, title: string, over = {}) => ({ id, event_id: 'g', title, is_completed: false, due_date: null, assigned_to: null, assignee_ids: [], required: false, notes: null, ...over });
const page = async (date = '2099-06-20') => {
  const r = renderHook(({ d }) => useGigTodos('g', { date: d, title: 'Rooftop Session', openedAs: 'gig' as never }), { initialProps: { d: date } });
  await waitFor(() => expect(r.result.current.loading).toBe(false));
  return r;
};
const titles = (r: { result: { current: { tasks: { title: string }[] } } }) => r.result.current.tasks.map((x) => x.title);
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });

beforeEach(() => {
  srv.rows = [task('pa', 'Rent PA')];
  srv.saves = [];
  srv.answer = null;
  srv.waiting = [];
  srv.offline = false;
  srv.deleted = [];
  srv.refuse = null;
  srv.hold = null;
  localStorage.clear();
  srv.toasts = [];
  __resetDeviceAccount();
  setDeviceAccount('A');
});
afterEach(() => {
  resetDeferredDeletes();
  clearGigTodosForTests();
  clearUnsavedPartsForTests();
});

describe('added', () => {
  it('there at once, saved at once', async () => {
    const r = await page();
    act(() => void r.result.current.add([{ title: 'Print setlists' }]));
    expect(titles(r)).toEqual(['Rent PA', 'Print setlists']);
    await settle();
    expect(srv.rows.map((x) => x.title)).toEqual(['Rent PA', 'Print setlists']);
    expect(titles(r)).toEqual(['Rent PA', 'Print setlists']);
  });
  // Outside act, as in the app: every drawing counts (a row gone for one of them loses the focus and what is typed in it).
  it('never off the page, nor back as it was, while its save lands and the list is read again', async () => {
    const drawn: string[] = [];
    const r = renderHook(() => {
      const todos = useGigTodos('g', { date: '2099-06-20', title: 'Rooftop Session', openedAs: 'gig' as never });
      drawn.push(todos.tasks.map((x) => `${x.title}${x.is_completed ? ' ✓' : ''}`).join(', '));
      return todos;
    });
    await settle();
    const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
    const was = env.IS_REACT_ACT_ENVIRONMENT;
    env.IS_REACT_ACT_ENVIRONMENT = false;
    try {
      const pause = () => new Promise((done) => setTimeout(done, 60));
      drawn.length = 0;
      r.result.current.add([{ title: 'Print setlists' }]);
      await pause();
      expect(srv.rows).toHaveLength(2);
      expect([...new Set(drawn)]).toEqual(['Rent PA, Print setlists']);
      drawn.length = 0;
      r.result.current.toggle('pa');
      await pause();
      expect(srv.rows[0].is_completed).toBe(true);
      expect([...new Set(drawn)]).toEqual(['Rent PA ✓, Print setlists']);
      // Two written one right after the other: never the second above the first.
      drawn.length = 0;
      r.result.current.add([{ title: 'Pack cables' }]);
      r.result.current.add([{ title: 'Load the van' }]);
      await pause();
      expect(srv.rows).toHaveLength(4);
      expect([...new Set(drawn)]).toEqual(['Rent PA ✓, Print setlists, Pack cables, Load the van']);
    } finally {
      env.IS_REACT_ACT_ENVIRONMENT = was;
    }
  });
  it('given to someone before its save is back: that goes after it, and alone', async () => {
    let go = () => {};
    srv.answer = (n) => (n === 1 ? new Promise((res) => { go = () => res({ error: null }); }) : null);
    const r = await page();
    let id = '';
    act(() => { [id] = r.result.current.add([{ title: 'Print setlists' }]); });
    await settle();
    act(() => r.result.current.change(id, { assignee_ids: ['marta'] }));
    await settle();
    expect(srv.saves).toHaveLength(1);
    go();
    await waitFor(() => expect(srv.saves).toHaveLength(2));
    expect(srv.saves[0].drafts[0]).toMatchObject({ clientId: id, title: 'Print setlists', assigneeIds: [] });
    expect(srv.saves[1].drafts[0]).toMatchObject({ id, assigneeIds: ['marta'] });
    expect(srv.saves[1].drafts[0]).not.toHaveProperty('dueDate');
    await settle();
    expect(r.result.current.tasks[1].assignee_ids).toEqual(['marta']);
  });
});

describe('in the order they were written', () => {
  it('one refused stays above the next, which is saved; and once it is saved too', async () => {
    srv.answer = (n) => (n === 1 ? { error: new Error('no') } : null);
    const r = await page();
    act(() => void r.result.current.add([{ title: 'Bring the PA' }]));
    await settle();
    expect(r.result.current.tasks[1].failed).toBeTruthy();
    act(() => void r.result.current.add([{ title: 'Rent the van' }]));
    await settle();
    expect(srv.rows.map((x) => x.title)).toEqual(['Rent PA', 'Rent the van']);
    expect(titles(r)).toEqual(['Rent PA', 'Bring the PA', 'Rent the van']);
    act(() => r.result.current.retry(r.result.current.tasks[1].id));
    await settle();
    expect(srv.rows.map((x) => x.title)).toEqual(['Rent PA', 'Rent the van', 'Bring the PA']);
    expect(titles(r)).toEqual(['Rent PA', 'Bring the PA', 'Rent the van']);
  });
});

describe('someone else on the same list', () => {
  it('only what was changed here is written: their new words stay', async () => {
    const r = await page();
    srv.rows[0].title = 'Rent PA and monitors';
    act(() => r.result.current.change('pa', { due: { offset: -1 } }));
    await settle();
    expect(srv.saves[0]).toMatchObject({ drafts: [{ id: 'pa', dueOffset: null, dueDate: '2099-06-19', was: { title: 'Rent PA' } }], out: [] });
    expect(srv.saves[0].drafts[0].title).toBe('Rent PA');
  });
  it('a tick asks nothing of the gig; who does it does', async () => {
    const r = await page();
    act(() => r.result.current.toggle('pa'));
    await settle();
    expect(srv.saves[0]).toMatchObject({ drafts: [{ id: 'pa', done: true }] });
    expect(srv.saves[0].openedAs).toBeUndefined();
    act(() => r.result.current.change('pa', { assignee_ids: ['marta'] }));
    await settle();
    expect(srv.saves[1].openedAs).toBe('gig');
  });
});

describe('not saved', () => {
  it('stays with the reason, and Try again sends all of it', async () => {
    srv.answer = (n) => (n === 1 ? { error: new Error('boom') } : null);
    const r = await page();
    act(() => void r.result.current.add([{ title: 'Print setlists', assigneeIds: ['marta'] }]));
    await waitFor(() => expect(r.result.current.tasks[1].failed).toBeTruthy());
    act(() => r.result.current.retry(r.result.current.tasks[1].id));
    await settle();
    expect(srv.rows[1]).toMatchObject({ title: 'Print setlists', assignee_ids: ['marta'] });
    expect(r.result.current.tasks[1].failed).toBeUndefined();
  });
  it('the page left meanwhile: said, and still there on coming back', async () => {
    let fail = () => {};
    srv.answer = () => new Promise((res) => { fail = () => res({ error: new Error('boom') }); });
    const r = await page();
    act(() => void r.result.current.add([{ title: 'Print setlists' }]));
    await settle();
    r.unmount();
    fail();
    await settle();
    expect(srv.toasts.join()).toContain('Print setlists');
    const again = await page();
    expect(titles(again)).toEqual(['Rent PA', 'Print setlists']);
    expect(again.result.current.tasks[1].failed).toBeTruthy();
  });
  it('never shown to the next account', async () => {
    srv.answer = () => ({ error: new Error('boom') });
    const r = await page();
    act(() => void r.result.current.add([{ title: 'Print setlists' }]));
    await settle();
    act(() => setDeviceAccount('B'));
    expect(titles(r)).toEqual(['Rent PA']);
  });
});

describe('no signal', () => {
  it('waits on the row until it is sent', async () => {
    srv.answer = () => {
      srv.waiting = [{ drafts: srv.saves[0].drafts, originalIds: [], eventDate: '2099-06-20' }];
      // A moment later, as the queue does (two imports of a mock at once load the real one here).
      setTimeout(() => srv.queue.forEach((cb) => cb()), 30);
      return { error: null, offline: true };
    };
    const r = await page();
    act(() => void r.result.current.add([{ title: 'Print setlists' }]));
    await waitFor(() => expect(r.result.current.tasks[1]).toMatchObject({ title: 'Print setlists', waiting: true }));
    srv.rows.push(task(srv.saves[0].drafts[0].clientId, 'Print setlists'));
    srv.waiting = [];
    act(() => srv.queue.forEach((cb) => cb()));
    await waitFor(() => expect(r.result.current.tasks[1].waiting).toBeFalsy());
    expect(titles(r)).toEqual(['Rent PA', 'Print setlists']);
  });
});

describe('the app closed before it is saved (Dec 26)', () => {
  const left = () => kept('tap').map((o) => (o.payload as { eventId: string; extras: { tasks: { drafts: unknown[]; originalIds: string[] } } }));
  it('ticked, added, taken out: on this device from the tap, as the queue would have them; saved or undone, no more', async () => {
    let answer!: (r: unknown) => void;
    srv.answer = () => new Promise((r) => { answer = r; });
    const r = await page();
    act(() => r.result.current.toggle('pa'));
    expect(left()).toEqual([expect.objectContaining({ eventId: 'g', extrasOnly: true, extras: { tasks: expect.objectContaining({ drafts: [expect.objectContaining({ id: 'pa', done: true })], originalIds: [] }) } })]);
    await settle();
    // Back as it was before the answer: the first may land, so this is said too.
    act(() => r.result.current.toggle('pa'));
    expect(left()[0].extras.tasks.drafts).toEqual([expect.objectContaining({ id: 'pa', done: false, was: expect.objectContaining({ done: true }) })]);
    act(() => void r.result.current.add([{ title: 'Print setlists' }]));
    expect(left()).toHaveLength(2);
    srv.answer = null;
    answer(null);
    await settle();
    expect(left()).toEqual([]);
    act(() => r.result.current.remove('pa'));
    // By itself, with what it said: changed by somebody else meanwhile, it stays.
    expect(kept('delete')).toEqual([expect.objectContaining({ what: 'todo', ids: ['pa'], title: 'Rent PA', todo: { eventId: 'g', was: [expect.objectContaining({ title: 'Rent PA', is_completed: false })] } })]);
    act(() => void undoDelete('todo:pa'));
    expect(kept('delete')).toEqual([]);
  });
});

describe('taken out', () => {
  it('goes at once, Undo brings it back and nothing was deleted', async () => {
    const r = await page();
    act(() => r.result.current.remove('pa'));
    expect(titles(r)).toEqual([]);
    act(() => void undoDelete('todo:pa'));
    expect(titles(r)).toEqual(['Rent PA']);
    await settle();
    expect(srv.saves).toEqual([]);
  });
  it('the time for Undo over: deleted', async () => {
    const r = await page();
    act(() => r.result.current.remove('pa'));
    await act(async () => { await flushDeletes(); });
    expect(srv.deleted).toEqual(['pa']);
    expect(titles(r)).toEqual([]);
  });
  it('no signal as it goes: off the page, and still to go', async () => {
    const r = await page();
    act(() => r.result.current.remove('pa'));
    srv.offline = true;
    await act(async () => { await flushDeletes(); });
    expect(titles(r)).toEqual([]);
    expect(kept('delete')).toEqual([expect.not.objectContaining({ held: expect.anything() })]);
    // Somebody changed it: asked about, and on the page again.
    srv.offline = false;
    srv.rows[0].title = 'Rent PA and lights';
    const [op] = kept('delete');
    dropHeld('delete', op.key);
    act(() => void window.dispatchEvent(new CustomEvent(LIVE_REFUSED_EVENT, { detail: { userId: 'A', kind: 'delete' } })));
    await settle();
    expect(titles(r)).toEqual(['Rent PA and lights']);
  });
  it('one still in the queue: by the queue', async () => {
    srv.waiting = [{ drafts: [{ id: 'pa', title: 'Rent PA', done: true }], originalIds: [], eventDate: null }];
    const r = await page();
    act(() => r.result.current.remove('pa'));
    await act(async () => { await flushDeletes(); });
    expect(srv.deleted).toEqual([]);
    expect(srv.saves[0]).toMatchObject({ drafts: [], out: ['pa'] });
  });
  it('refused: it is back', async () => {
    srv.refuse = { code: '42501', message: 'no' };
    const r = await page();
    act(() => r.result.current.remove('pa'));
    await act(async () => { await flushDeletes(); });
    expect(titles(r)).toEqual(['Rent PA']);
  });
  it('one never saved: only from the page', async () => {
    srv.answer = () => ({ error: new Error('boom') });
    const r = await page();
    act(() => void r.result.current.add([{ title: 'Print setlists' }]));
    await settle();
    act(() => r.result.current.remove(r.result.current.tasks[1].id));
    await act(async () => { await flushDeletes(); });
    expect(srv.saves).toHaveLength(1);
    expect(titles(r)).toEqual(['Rent PA']);
  });
});

it('could not even be kept to remove later (the device is full): back on the page, and said', async () => {
  const r = await page();
  const full = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError'); });
  act(() => r.result.current.remove('pa'));
  full.mockRestore();
  srv.offline = true;
  await act(async () => { await flushDeletes(); });
  await settle();
  expect(titles(r)).toEqual(['Rent PA']);
});

it('not saved, and the app closed: still there with Try again', async () => {
  setDeviceAccount('jonah');
  srv.answer = () => ({ error: new Error('no') });
  const r = await page();
  act(() => void r.result.current.add([{ title: 'Bring the lights' }]));
  await settle();
  expect(r.result.current.tasks[1].failed).toBeTruthy();
  r.unmount();
  clearGigTodosForTests(); // the app starts again
  srv.answer = null;
  const again = await page();
  expect(again.result.current.tasks[1]).toMatchObject({ title: 'Bring the lights', failed: expect.any(String) });
  act(() => again.result.current.retry(again.result.current.tasks[1].id));
  await settle();
  expect(srv.rows.map((x) => x.title)).toEqual(['Rent PA', 'Bring the lights']);
  expect(Object.keys(localStorage).filter((k) => k.includes('todo-not-saved'))).toEqual([]);
});

it('“The day before” is saved as its date: the gig moved after, it stays; picked again, it is written again', async () => {
  srv.rows = [task('pa', 'Rent PA', { due_date: '2099-06-19' })];
  const r = await page();
  act(() => r.result.current.change('pa', { due: { offset: -1 } }));
  act(() => void r.result.current.add([{ title: 'Book van', dueOffset: -7 }]));
  await settle();
  expect(srv.saves[0].drafts[0]).toMatchObject({ dueOffset: null, dueDate: '2099-06-19' });
  expect(srv.saves[0].drafts[0].was).not.toHaveProperty('dueDate');
  expect(srv.saves[1].drafts[0]).toMatchObject({ title: 'Book van', dueDate: '2099-06-13' });
  expect(srv.saves[1].drafts[0].dueOffset ?? null).toBeNull();
  r.rerender({ d: '2099-06-27' });
  await settle();
  expect(r.result.current.tasks.map((x) => x.due_date)).toEqual(['2099-06-19', '2099-06-13']);
});

it('typed again by hand, a to-do not saved with the gig is not added twice', async () => {
  keepUnsavedParts('g', [tasksPart(['Print setlists', 'Call the venue'], async () => true)]);
  const r = await page();
  act(() => void r.result.current.add([{ title: 'Call the venue' }]));
  await settle();
  expect(unsavedParts('g')[0]).toMatchObject({ titles: ['Print setlists'] });
});

/** Second review, Dec 22: what I changed before never hides what others did since. */
describe('others changed it since', () => {
  it('changed with no signal, sent while the page was closed, then changed or deleted by someone else', async () => {
    srv.answer = () => ({ error: null, offline: true });
    const r = await page();
    srv.offline = true;
    act(() => r.result.current.change('pa', { title: 'Rent PA and mics' }));
    await settle();
    r.unmount();
    srv.offline = false;
    srv.rows = [task('pa', 'Rent PA, mics, stands', { is_completed: true })];
    const again = await page();
    await settle();
    expect(again.result.current.tasks[0]).toMatchObject({ title: 'Rent PA, mics, stands', is_completed: true });
    again.unmount();
    srv.rows = [];
    const gone = await page();
    await settle();
    expect(gone.result.current.tasks).toEqual([]);
  });

  const refused = async () => {
    srv.answer = () => ({ error: new Error('no') });
    const r = await page();
    act(() => r.result.current.change('pa', { title: 'Rent the PA' }));
    await settle();
    r.unmount();
    clearGigTodosForTests(); // the app starts again
    srv.rows = [task('pa', 'Rent PA, big one', { is_completed: true, assignee_ids: ['marta'] })];
    const again = await page();
    await settle();
    return again;
  };

  it('a refused change kept on the device: only my words over their row, the tick works', async () => {
    const r = await refused();
    expect(r.result.current.tasks[0]).toMatchObject({ title: 'Rent the PA', is_completed: true, assignee_ids: ['marta'], failed: expect.any(String), discardable: true });
    srv.answer = null;
    act(() => r.result.current.toggle('pa'));
    await settle();
    expect(srv.rows[0]).toMatchObject({ title: 'Rent the PA', is_completed: false, assignee_ids: ['marta'] });
  });

  it('let go: theirs is back, and nothing is left on the device', async () => {
    const r = await refused();
    act(() => r.result.current.discard('pa'));
    await settle();
    expect(r.result.current.tasks[0]).toMatchObject({ title: 'Rent PA, big one' });
    expect(r.result.current.tasks[0].failed).toBeUndefined();
    expect(Object.keys(localStorage).filter((k) => k.includes('todo-not-saved'))).toEqual([]);
  });

  it('changed again while the first is sent: neither goes back on screen', async () => {
    let go: (v: unknown) => void = () => {};
    srv.answer = (n) => (n === 1 ? new Promise((res) => { go = res; }) : { error: new Error('no') });
    const r = await page();
    act(() => r.result.current.change('pa', { title: 'Rent the PA' }));
    await settle();
    act(() => r.result.current.change('pa', { required: true }));
    go({ error: null });
    await settle();
    expect(r.result.current.tasks[0]).toMatchObject({ title: 'Rent the PA', required: true, failed: expect.any(String) });
  });

  // Third review: what was just saved went off the screen, and the next tap wrote it off the server.
  it('changed again after the save, before the list is read: what was saved stays', async () => {
    const r = await page();
    let read: () => void = () => {};
    srv.hold = new Promise((res) => { read = res; });
    act(() => r.result.current.change('pa', { title: 'Rent the PA', assignee_ids: ['marta'], due: { date: '2099-06-01' } }));
    await settle();
    act(() => r.result.current.toggle('pa'));
    expect(r.result.current.tasks[0]).toMatchObject({ title: 'Rent the PA', assignee_ids: ['marta'], due_date: '2099-06-01', is_completed: true });
    act(() => r.result.current.change('pa', { assignee_ids: [...r.result.current.tasks[0].assignee_ids, 'jonah'] }));
    read();
    srv.hold = null;
    await settle();
    await settle();
    expect(srv.rows[0]).toMatchObject({ title: 'Rent the PA', assignee_ids: ['marta', 'jonah'], is_completed: true });
    expect(srv.saves[srv.saves.length - 1].drafts[0].was.assigneeIds).toEqual(['marta']);
    expect(r.result.current.tasks[0]).toMatchObject({ title: 'Rent the PA', assignee_ids: ['marta', 'jonah'] });
    // Read since: the next change of someone else shows again, also under a refused one of mine.
    srv.answer = () => ({ error: new Error('no') });
    act(() => r.result.current.change('pa', { required: true }));
    await settle();
    srv.rows = [{ ...srv.rows[0], title: 'Rent PA, big one' }];
    await act(async () => { await r.result.current.reload(); });
    expect(r.result.current.tasks[0]).toMatchObject({ title: 'Rent PA, big one', required: true, failed: expect.any(String) });
  });

  it('added, the list not read, then a change refused: it stays, with Try again', async () => {
    const r = await page();
    srv.offline = true;
    let id = '';
    act(() => { [id] = r.result.current.add([{ title: 'Print setlists' }]); });
    await settle();
    srv.answer = () => ({ error: new Error('no') });
    act(() => r.result.current.change(id, { assignee_ids: ['marta'] }));
    await settle();
    expect(r.result.current.tasks.find((x) => x.id === id)).toMatchObject({ title: 'Print setlists', assignee_ids: ['marta'], failed: expect.any(String), discardable: true });
    // Let go: it is on the server, so it stays on the page.
    act(() => r.result.current.discard(id));
    await settle();
    const there = r.result.current.tasks.find((x) => x.id === id);
    expect(there).toMatchObject({ title: 'Print setlists', assignee_ids: [] });
    expect(there?.failed).toBeUndefined();
    srv.offline = false;
    await act(async () => { await r.result.current.reload(); });
    expect(titles(r)).toEqual(['Rent PA', 'Print setlists']);
  });

  it('saved but not read, then one refused; the page opened again: what others did since shows', async () => {
    const r = await page();
    srv.offline = true;
    act(() => r.result.current.change('pa', { title: 'Rent the PA' }));
    await settle();
    srv.answer = () => ({ error: new Error('no') });
    act(() => r.result.current.change('pa', { required: true }));
    await settle();
    r.unmount();
    srv.offline = false;
    srv.rows = [task('pa', 'Rent PA, big one', { is_completed: true, assignee_ids: ['leo'] })];
    const again = await page();
    await settle();
    expect(again.result.current.tasks[0]).toMatchObject({ title: 'Rent PA, big one', is_completed: true, assignee_ids: ['leo'], required: true, failed: expect.any(String) });
  });
});
