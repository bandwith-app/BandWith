/**
 * Home's "Your turn" shows the to-dos given to me (owner, Dec 22): the list with its gigs, its copy
 * on the device, and my own changes that wait to be sent. Made-up band (New York).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  fail: false,
  listFails: false,
  lists: 0,
  listHold: null as null | Promise<void>,
  or: '',
  reads: 0,
  hold: null as null | Promise<void>,
  cache: new Map<string, unknown>(),
  waiting: {} as Record<string, unknown[]>,
  queue: new Set<() => void>(),
}));
vi.mock('../../supabase', () => {
  const q: Record<string, unknown> = {};
  for (const k of ['select', 'eq', 'order', 'update']) q[k] = () => q;
  q.or = (x: string) => { h.or = x; return q; };
  q.limit = async () => {
    h.reads += 1;
    const rows = [...h.rows];
    if (h.hold) await h.hold;
    return h.fail ? { data: null, error: { message: 'Failed to fetch' } } : { data: rows, error: null };
  };
  q.then = (ok: (v: unknown) => unknown) => {
    h.lists += 1;
    return Promise.resolve(h.listHold).then(() => (h.listFails ? { data: null, error: { message: 'Failed to fetch' } } : { data: [{ id: 'a' }], error: null })).then(ok);
  };
  return { supabase: { from: () => q } };
});
vi.mock('@/lib/offline/storage', async (orig) => ({
  ...(await orig<typeof import('@/lib/offline/storage')>()),
  getOfflineItem: async (k: string) => h.cache.get(k) ?? null,
  setOfflineItem: async (k: string, v: unknown) => { h.cache.set(k, v); return true; },
}));
vi.mock('@/lib/offline/syncQueue', () => ({
  waitingTaskChanges: async (eventId: string) => h.waiting[eventId] ?? [],
  eventChangeWaiting: async (eventId: string) => !!h.waiting[eventId]?.length,
  subscribeToSyncQueue: (cb: () => void) => { h.queue.add(cb); return () => h.queue.delete(cb); },
}));

import { clearMyTodosForTests, findTodoOn, haveTodoOn, useMyTodos } from '../myTodos';
import { setEventTaskDone, useEventTasks } from '../eventTasks';
import { useGigTodos } from '../gigTodos';
import { TODOS_CHANGED } from '@/lib/todos';
import { keepCopy } from '@/lib/offline/keptCopy';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';

const ME = 'u-me';
const BAND = 'b1';
const KEY = `bw:${ME}:global:my_todos`;
const GIG = { title: 'Rooftop Session', event_date: '2026-12-29', event_type: 'gig', status: 'confirmed', band_id: BAND, is_recurring: false };
/** As the server sends them: the newest first. */
const row = (id: string, more: Record<string, unknown> = {}) => ({ id, event_id: 'e1', title: id, is_completed: false, required: false, due_date: null, assigned_to: ME, assignee_ids: [ME], notes: null, events: GIG, ...more });
const change = (ids: string[], drafts: Record<string, unknown>[]) => ({ e1: [{ drafts, originalIds: ids, eventDate: null }] });
const ids = (r: { current: { id: string }[] }) => r.current.map((x) => x.id);
const mount = () => renderHook(() => useMyTodos(ME, BAND));
const queueSays = () => act(async () => h.queue.forEach((l) => l()));
const changed = () => act(async () => { window.dispatchEvent(new Event(TODOS_CHANGED)); });

beforeEach(() => {
  Object.assign(h, { rows: [], fail: false, listFails: false, lists: 0, listHold: null, reads: 0, hold: null, waiting: {} });
  h.cache.clear();
  clearMyTodosForTests();
});
afterEach(() => (cleanup(), vi.restoreAllMocks()));

describe('the to-dos given to me', () => {
  it('asks for mine, in the order they were added, each with its gig; one only its first person has is left out', async () => {
    h.rows = [row('new'), row('old-app', { assignee_ids: [] }), row('given-on', { assignee_ids: ['u2'] })];
    const { result } = mount();
    await waitFor(() => expect(ids(result)).toEqual(['old-app', 'new']));
    expect(h.or).toBe(`assigned_to.eq.${ME},assignee_ids.cs.{${ME}}`);
    expect(result.current[0].event).toEqual({ title: 'Rooftop Session', date: '2026-12-29', type: 'gig', status: 'confirmed', bandId: BAND, repeats: false, rule: null });
  });

  it('another band’s are never shown under this one', async () => {
    h.rows = [row('b2', { event_id: 'e9', events: { ...GIG, band_id: 'b2' } }), row('b1')];
    const { result, rerender } = renderHook(({ band }) => useMyTodos(ME, band), { initialProps: { band: BAND } });
    await waitFor(() => expect(ids(result)).toEqual(['b1']));
    rerender({ band: 'b2' });
    expect(ids(result)).toEqual(['b2']);
  });

  it('with no signal shows the copy on this device, and keeps it', async () => {
    h.rows = [row('a')];
    const first = mount();
    await waitFor(() => expect(ids(first.result)).toEqual(['a']));
    first.unmount();
    // The app is opened again, with no signal.
    clearMyTodosForTests();
    h.fail = true;
    const { result } = mount();
    await waitFor(() => expect(ids(result)).toEqual(['a']));
    await waitFor(() => expect(h.reads).toBe(2));
    expect(ids(result)).toEqual(['a']);
    expect(result.current[0].event.title).toBe('Rooftop Session');
  });

  it('a gig I have a to-do on opens for me, also when a notification starts the app; done, it no longer does', async () => {
    h.rows = [row('a')];
    expect(haveTodoOn(ME, 'e1')).toBe(false);
    expect(await findTodoOn(ME, 'e1')).toBe(true);
    expect(haveTodoOn(ME, 'e1')).toBe(true);
    expect(haveTodoOn('u-other', 'e1')).toBe(false);
    expect(await findTodoOn(ME, 'e2')).toBe(false);
    h.rows = [];
    expect(await findTodoOn(ME, 'e2')).toBe(false);
    expect(haveTodoOn(ME, 'e1')).toBe(false);
  });

  it('a signal too weak to answer never holds the page for long', async () => {
    vi.useFakeTimers();
    try {
      h.hold = new Promise(() => {});
      let said: boolean | null = null;
      void findTodoOn(ME, 'e1').then((x) => { said = x; });
      await vi.advanceTimersByTimeAsync(3900);
      expect(said).toBeNull();
      await vi.advanceTimersByTimeAsync(200);
      expect(said).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('ticked with a signal: read again at once', async () => {
    h.rows = [row('b'), row('a')];
    const { result } = mount();
    await waitFor(() => expect(ids(result)).toEqual(['a', 'b']));
    h.rows = [row('b')];
    await act(async () => { await setEventTaskDone('a', true); });
    await waitFor(() => expect(ids(result)).toEqual(['b']));
  });

  it('with no signal: ticked, taken out or given to someone else is off the list; renamed shows its new words; taken back is here again', async () => {
    h.cache.set(KEY, ['a', 'b', 'c', 'd'].map((id) => ({ ...row(id), event: { title: 'Rooftop Session', date: '2026-12-29', type: 'gig', status: 'confirmed', bandId: BAND, repeats: false } })));
    h.fail = true;
    const { result } = mount();
    await waitFor(() => expect(ids(result)).toEqual(['a', 'b', 'c', 'd']));
    h.waiting = change(['a', 'b', 'c', 'd'], [{ id: 'a', title: 'a', done: true }, { id: 'c', title: 'c', assigneeIds: ['u2'] }, { id: 'd', title: 'Bring both PAs' }]);
    await queueSays();
    await waitFor(() => expect(ids(result)).toEqual(['d']));
    expect(result.current[0].title).toBe('Bring both PAs');
    h.waiting = {};
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await queueSays();
    await waitFor(() => expect(ids(result)).toEqual(['a', 'b', 'c', 'd']));
  });

  it('once the change that waited is sent, its row does not come back, also while the list is read again or that read fails', async () => {
    h.rows = [row('b'), row('a')];
    h.waiting = change(['a'], [{ id: 'a', title: 'a', done: true }]);
    const seen: string[] = [];
    const { result } = renderHook(() => {
      const list = useMyTodos(ME, BAND);
      seen.push(...list.map((x) => x.id));
      return list;
    });
    await waitFor(() => expect(ids(result)).toEqual(['b']));
    // Sent, and the signal goes again.
    h.waiting = {};
    h.fail = true;
    let reads = h.reads;
    await queueSays();
    await waitFor(() => expect(h.reads).toBeGreaterThan(reads));
    // And then it is read.
    h.fail = false;
    h.rows = [row('b')];
    reads = h.reads;
    await queueSays();
    await waitFor(() => expect(h.reads).toBeGreaterThan(reads));
    expect(seen).not.toContain('a');
    // Open again later: it is there again.
    h.rows = [row('b'), row('a')];
    await changed();
    await waitFor(() => expect(ids(result)).toEqual(['a', 'b']));
  });

  it('ticked and unticked where the phone thinks it has a signal but nothing arrives: it is here again', async () => {
    h.rows = [row('a')];
    const { result } = mount();
    await waitFor(() => expect(ids(result)).toEqual(['a']));
    h.fail = true;
    h.waiting = change(['a'], [{ id: 'a', title: 'a', done: true }]);
    await queueSays();
    await waitFor(() => expect(ids(result)).toEqual([]));
    h.waiting = { e1: [...h.waiting.e1, ...change(['a'], [{ id: 'a', title: 'a', done: false }]).e1] };
    await queueSays();
    await waitFor(() => expect(ids(result)).toEqual(['a']));
  });

  it('a slow read that ends after a newer one does not replace it', async () => {
    h.rows = [row('old')];
    let free = () => {};
    h.hold = new Promise<void>((r) => { free = r; });
    const { result } = mount();
    await waitFor(() => expect(h.reads).toBe(1));
    h.hold = null;
    h.rows = [row('new')];
    await changed();
    await waitFor(() => expect(ids(result)).toEqual(['new']));
    await act(async () => { free(); await new Promise((r) => setTimeout(r, 20)); });
    expect(ids(result)).toEqual(['new']);
  });

  it("a gig whose list can't be read has theirs, with what waits to be sent, and says it couldn't", async () => {
    h.rows = [row('b'), row('a'), row('other', { event_id: 'e2' })];
    const { result: home } = mount();
    await waitFor(() => expect(home.current).toHaveLength(3));
    h.listFails = true;
    h.waiting = change(['a'], [{ id: 'a', title: '', done: true }]);
    const { result } = renderHook(() => useEventTasks('e1', true));
    await waitFor(() => expect(result.current.error).toBeTruthy());
    const now = () => result.current.tasks.map((x) => [x.id, x.is_completed]);
    expect(now()).toEqual([['a', true], ['b', false]]);
    // Never taken for the whole list.
    expect(result.current.loaded).toBe(false);
    // Try again, still no signal.
    await act(async () => { await result.current.reload(); });
    expect(now()).toEqual([['a', true], ['b', false]]);
    h.listFails = false;
    await act(async () => { await result.current.reload(); });
    expect(result.current).toMatchObject({ loaded: true, error: null });
    expect(result.current.tasks).toHaveLength(1);
    // Anything that counts them (Home's readiness) gets none.
    h.listFails = true;
    const { result: counted } = renderHook(() => useEventTasks('e1'));
    await waitFor(() => expect(counted.current.error).toBeTruthy());
    expect(counted.current.tasks).toEqual([]);
  });

  // Home's readiness keeps the next gig's list: with no signal its page showed that copy, without the to-do Home was asking for.
  describe('the copy of the gig’s list on this device', () => {
    beforeEach(() => setDeviceAccount(ME));
    afterEach(() => __resetDeviceAccount());
    const theirs = { id: 'z', event_id: 'e1', title: 'z', is_completed: true, assignee_ids: ['u2'], assigned_to: 'u2' };
    const page = async (ownUnread = true) => {
      h.listFails = true;
      const { result } = renderHook(() => useEventTasks('e1', ownUnread));
      await waitFor(() => expect(result.current.savedAt).toBeTruthy());
      return result.current.tasks.map((x) => [x.id, x.is_completed]);
    };

    it('older than Home’s: with the ones given to me since, and my tick that waits', async () => {
      await keepCopy('tasks:e1', null, [theirs], Date.now() - 60_000);
      h.rows = [row('b'), row('a')];
      const { result: home } = mount();
      await waitFor(() => expect(home.current).toHaveLength(2));
      h.waiting = change(['a'], [{ id: 'a', title: '', done: true }]);
      expect(await page()).toEqual([['z', true], ['a', true], ['b', false]]);
      // What only counts them (Home's readiness) keeps to the copy.
      expect(await page(false)).toEqual([['z', true]]);
    });

    it('the same after the app is opened again with no signal', async () => {
      await keepCopy('tasks:e1', null, [], Date.now() - 60_000);
      h.rows = [row('a')];
      const first = mount();
      await waitFor(() => expect(first.result.current).toHaveLength(1));
      first.unmount();
      clearMyTodosForTests();
      h.fail = true;
      const { result: home } = mount();
      await waitFor(() => expect(home.current).toHaveLength(1));
      expect(await page()).toEqual([['a', false]]);
    });

    it('newer than Home’s: one taken away since does not come back, and a tick stays', async () => {
      h.rows = [row('b'), row('a')];
      const { result: home } = mount();
      await waitFor(() => expect(home.current).toHaveLength(2));
      await keepCopy('tasks:e1', null, [{ ...row('a'), is_completed: true }], Date.now() + 1000);
      expect(await page()).toEqual([['a', true]]);
    });
  });

  it("with a tick already waiting, the gig's page still has the other one", async () => {
    h.rows = [row('b'), row('a')];
    const { result: home } = mount();
    await waitFor(() => expect(home.current).toHaveLength(2));
    h.listFails = true;
    h.waiting = change(['a'], [{ id: 'a', title: '', done: true }]);
    let free = () => {};
    h.listHold = new Promise<void>((r) => { free = r; });
    const { result } = renderHook(() => useGigTodos('e1', { date: '2026-12-29', title: 'Rooftop Session' }));
    // The queue asks for a second read while the first is still on its way (once it has the queue: two
    // imports of a mocked module at the same moment give the real one here).
    await waitFor(() => expect(h.lists).toBe(1));
    await queueSays();
    await act(async () => { free(); });
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.tasks.map((x) => [x.id, x.is_completed])).toEqual([['a', true], ['b', false]]);
    expect(result.current.loaded).toBe(false);
  });

  it('back on a gig read before, with no signal: its own, not those of the one between', async () => {
    h.rows = [row('b', { event_id: 'e2' }), row('a')];
    const { result: home } = mount();
    await waitFor(() => expect(home.current).toHaveLength(2));
    const { result, rerender } = renderHook(({ id }) => useEventTasks(id, true), { initialProps: { id: 'e1' } });
    await waitFor(() => expect(result.current.loaded).toBe(true));
    h.listFails = true;
    rerender({ id: 'e2' });
    await waitFor(() => expect(result.current.tasks.map((x) => x.id)).toEqual(['b']));
    rerender({ id: 'e1' });
    await waitFor(() => expect(result.current.tasks.map((x) => x.id)).toEqual(['a']));
    expect(result.current.loaded).toBe(false);
  });

  it('one ticked and sent just before the signal went is not open again on its gig', async () => {
    h.rows = [row('b'), row('a')];
    const { result: home } = mount();
    await waitFor(() => expect(home.current).toHaveLength(2));
    h.waiting = change(['a'], [{ id: 'a', title: 'a', done: true }]);
    await queueSays();
    await waitFor(() => expect(ids(home)).toEqual(['b']));
    Object.assign(h, { waiting: {}, fail: true, listFails: true });
    await queueSays();
    const { result } = renderHook(() => useEventTasks('e1', true));
    await waitFor(() => expect(result.current.error).toBeTruthy());
    expect(result.current.tasks.map((x) => x.id)).toEqual(['b']);
  });
});
