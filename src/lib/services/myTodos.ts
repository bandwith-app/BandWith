/**
 * The open to-dos given to the signed-in person, each with the gig or rehearsal
 * it is of, for Home's "Your turn". A copy stays on the device, so the rows are
 * there with no signal like the others. Their own changes that wait to be sent
 * already count: one ticked with no signal is off the list.
 */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { isDeviceAccount, onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { getCacheKey, getOfflineItem, setOfflineItem } from '@/lib/offline/storage';
import { subscribeToSyncQueue, waitingTaskChanges } from '@/lib/offline/syncQueue';
import type { QueuedTasks } from '@/lib/offline/eventExtras';
import { TODOS_CHANGED } from '@/lib/todos';
import { supabase } from '../supabase';
import { normalizeTask, withWaitingTasks, type EventTask } from './eventTasks';

export interface MyTodo extends EventTask {
  event: { title: string; date: string | null; type: string | null; status: string | null; bandId: string | null; repeats: boolean; rule: unknown };
}

const NONE: MyTodo[] = [];
let owner: string | null = null;
/** As the server has them, or this device's copy. */
let saved: MyTodo[] | null = null;
/** When that read began (ms); 0: not known. */
let savedAt = 0;
/** What Home draws: `saved` with the changes that wait to be sent. */
let shown: MyTodo[] | null = null;
/** Closed by those changes: hidden until a read that began after they were sent. */
let closed: ReadonlySet<string> = new Set();
/** The read failed and there is no copy: their to-dos are unknown, not none. */
let unread = false;
/** Reads started, and the last one drawn: an older answer never replaces a newer one. */
let started = 0;
let drawn = 0;
const listeners = new Set<() => void>();

const cacheKey = (userId: string) => getCacheKey(userId, 'global', 'my_todos');
const timeKey = (userId: string) => getCacheKey(userId, 'global', 'my_todos_at');
const draw = (open: MyTodo[] | null) => {
  shown = open && closed.size ? open.filter((x) => !closed.has(x.id)) : open;
  listeners.forEach((l) => l());
};
const forget = () => {
  owner = null;
  saved = null;
  savedAt = 0;
  closed = new Set();
  unread = false;
  draw(null);
};
onDeviceAccountLeaves(forget);
export const clearMyTodosForTests = forget;

async function read(userId: string): Promise<MyTodo[] | null> {
  const { data, error } = await supabase
    .from('rehearsal_tasks')
    .select('id, event_id, title, is_completed, due_date, assigned_to, assignee_ids, required, notes, created_at, events!inner(title, event_date, event_type, status, band_id, is_recurring, recurrence_rule)')
    .eq('is_completed', false)
    .or(`assigned_to.eq.${userId},assignee_ids.cs.{${userId}}`)
    .order('created_at', { ascending: false })
    .limit(500);
  if (error || !Array.isArray(data)) return null;
  // Newest first is only for the limit: shown in the order they were added.
  return (data as any[]).reverse().map((row): MyTodo => {
    const e = Array.isArray(row.events) ? row.events[0] : row.events;
    return {
      ...normalizeTask(row),
      event: {
        title: e?.title ?? '',
        date: e?.event_date ? String(e.event_date).slice(0, 10) : null,
        type: e?.event_type ?? null,
        status: e?.status ?? null,
        bandId: e?.band_id ?? null,
        repeats: !!e?.is_recurring,
        rule: e?.recurrence_rule ?? null,
      },
    };
  });
}

/** The ones still open and theirs once their own waiting changes are counted, those these close, and those these open again. */
async function withWaiting(rows: MyTodo[], userId: string): Promise<{ open: MyTodo[]; gone: string[]; back: Set<string> }> {
  const said = new Set<string>();
  const now = new Map<string, EventTask>();
  for (const eventId of new Set(rows.map((x) => x.event_id))) {
    const of = rows.filter((x) => x.event_id === eventId);
    const waiting = await waitingTaskChanges(eventId).catch(() => []);
    waiting.forEach((w) => w.drafts.forEach((d) => d.id && said.add(d.id)));
    withWaitingTasks(of, waiting, eventId).forEach((x) => now.set(x.id, x));
  }
  const open: MyTodo[] = [];
  const gone: string[] = [];
  for (const x of rows) {
    const as = now.get(x.id);
    if (as && !as.is_completed && as.assignee_ids.includes(userId)) open.push({ ...x, ...as });
    else gone.push(x.id);
  }
  return { open, gone, back: new Set(open.filter((x) => said.has(x.id)).map((x) => x.id)) };
}

async function load(userId: string): Promise<void> {
  if (owner !== userId) {
    forget();
    owner = userId;
  }
  const still = () => owner === userId && isDeviceAccount(userId);
  const mine = ++started;
  if (!saved) {
    const [copy, at] = await Promise.all([getOfflineItem<MyTodo[]>(cacheKey(userId)), getOfflineItem<number>(timeKey(userId))]).catch(() => [null, null]);
    if (!still()) return;
    if (!saved && Array.isArray(copy)) {
      saved = copy;
      savedAt = typeof at === 'number' ? at : 0;
    }
  }
  let before: string[] = [];
  if (saved) {
    const { open, gone, back } = await withWaiting(saved, userId);
    if (!still()) return;
    before = gone;
    // One that left the queue was just sent: hidden until a read that began after it says so.
    // With no signal nothing was sent: it was taken back, and its row is here again.
    if (mine > drawn) {
      closed = navigator.onLine === false ? new Set(gone) : new Set([...[...closed].filter((id) => !back.has(id)), ...gone]);
      draw(open);
    }
  }
  const asked = Date.now();
  const rows = await read(userId).catch(() => null);
  if (!still()) return;
  if (!rows) {
    // No signal: what is on screen stays.
    if (!saved) {
      unread = true;
      listeners.forEach((l) => l());
    }
    return;
  }
  unread = false;
  const { open, gone } = await withWaiting(rows, userId);
  if (!still() || mine < drawn) return;
  drawn = mine;
  saved = rows;
  savedAt = asked;
  // One sent while this was read may still be open in it: the queue's own call reads again.
  closed = new Set([...before, ...gone]);
  draw(open);
  void setOfflineItem(cacheKey(userId), rows);
  void setOfflineItem(timeKey(userId), asked);
}

/**
 * Theirs on one gig as this device has them, for its page when the list can't be read. One closed here stays out
 * once that was sent. `since`: only if Home read them after that moment (the page has a copy of the list that old).
 */
export const myTodosOf = (eventId: string, waiting: QueuedTasks[], since?: number): EventTask[] => {
  if (since !== undefined && savedAt <= since) return [];
  const said = new Set(waiting.flatMap((w) => w.drafts.map((d) => d.id)));
  return (saved ?? []).filter((x) => x.event_id === eventId && (!closed.has(x.id) || said.has(x.id))).map(({ event: _event, ...task }) => task);
};

/** One of theirs is open on this gig, as this device knows: its page opens for them also outside its lineup. */
export const haveTodoOn = (userId: string, eventId: string): boolean =>
  owner === userId && (saved ?? []).some((x) => x.event_id === eventId && !closed.has(x.id));

/** On a weak signal the page waiting for this goes on without it. */
const FIND_MS = 4000;

/** The same, read first when it isn't known yet (a notification that started the app). */
export async function findTodoOn(userId: string, eventId: string): Promise<boolean> {
  if (!haveTodoOn(userId, eventId)) await Promise.race([load(userId), new Promise((done) => setTimeout(done, FIND_MS))]);
  return haveTodoOn(userId, eventId);
}

/** The same, or null when it could be neither read nor found kept on this device: not a "no". */
export async function knowsTodoOn(userId: string, eventId: string): Promise<boolean | null> {
  if (await findTodoOn(userId, eventId)) return true;
  return owner === userId && saved ? false : null;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** This band's. `refresh`: anything that changes when Home itself is read again. */
export function useMyTodos(userId: string | null | undefined, bandId: string | null | undefined, refresh?: unknown): MyTodo[] {
  const on = !!bandId && !!userId;
  useEffect(() => {
    if (!on) return;
    if (owner !== userId) return void load(userId!);
    // Home's own lists come in one after the other: one read for all of them.
    const soon = setTimeout(() => void load(userId!), 300);
    return () => clearTimeout(soon);
  }, [on, userId, refresh]);
  useEffect(() => {
    if (!on) return;
    const again = () => void load(userId!);
    const onVisible = () => {
      if (document.visibilityState === 'visible') again();
    };
    window.addEventListener(TODOS_CHANGED, again);
    window.addEventListener('online', again);
    document.addEventListener('visibilitychange', onVisible);
    const stop = subscribeToSyncQueue(again);
    return () => {
      window.removeEventListener(TODOS_CHANGED, again);
      window.removeEventListener('online', again);
      document.removeEventListener('visibilitychange', onVisible);
      stop();
    };
  }, [on, userId]);
  const all = useSyncExternalStore(subscribe, () => shown, () => shown);
  const list = on && owner === userId ? all : null;
  return useMemo(() => list?.filter((x) => x.event.bandId === bandId) ?? NONE, [list, bandId]);
}

/** Neither read nor failed yet: whether they have any isn't known. */
export function useMyTodosWaiting(userId: string | null | undefined, bandId: string | null | undefined): boolean {
  const known = useSyncExternalStore(subscribe, () => shown !== null || unread, () => shown !== null || unread);
  return !!bandId && !!userId && !(owner === userId && known);
}

/** Their to-dos could not be read, now or ever on this device. */
export function useMyTodosUnread(userId: string | null | undefined, bandId: string | null | undefined): boolean {
  const failed = useSyncExternalStore(subscribe, () => unread, () => unread);
  return !!bandId && !!userId && owner === userId && failed;
}
