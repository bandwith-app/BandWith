import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { supabase } from '../supabase';
import { dueDateFor, todosChanged } from '@/lib/todos';
import { t } from '@/lib/i18n';
import { serverErrorText } from '@/lib/deletionRefusal';
import { UserError } from '@/lib/userError';
import { withoutGone } from '@/lib/heldDeletes';
import type { DeletedTodo, TodoSeen } from '@/lib/liveOutbox';
import type { QueuedTasks } from '@/lib/offline/eventExtras';
import { changeCopy, keptRead, renewCopy } from '@/lib/offline/keptCopy';
import { useBackOnline } from '@/app/hooks/useBackOnline';

/* ─────────────────────────────────────────────────────────────────────────
 * Event tasks (table `rehearsal_tasks`, migration 008: despite the name it
 * holds the to-dos of any event, gigs included). A database before 291 has
 * no `assignee_ids` and `required`: read and written without them.
 * ───────────────────────────────────────────────────────────────────────── */

export interface EventTask {
  id: string;
  event_id: string;
  title: string;
  is_completed: boolean;
  due_date: string | null;
  assigned_to: string | null;
  /** Everyone the task is given to (291); older rows: just `assigned_to`. */
  assignee_ids: string[];
  /** From a to-do list task marked Required (291): stays on top until done. */
  required: boolean;
  notes: string | null;
  /** Kept on this device, its last change not sent yet. */
  waiting?: boolean;
}

/** The parts of a task a person can change. */
export type TaskPart = 'title' | 'people' | 'required' | 'notes' | 'due' | 'done';

/** A task as the create/edit forms hold it. `id` = already saved. */
export interface EventTaskDraft {
  id?: string;
  title: string;
  /** Days before (<0) / after (>0) the event. It wins over `dueDate`: the gig may change day before this is sent. */
  dueOffset?: number | null;
  /** The day it is due (YYYY-MM-DD), null for none. Undefined = a saved task keeps its day. */
  dueDate?: string | null;
  /** Ticked. Undefined = a saved task keeps its tick. */
  done?: boolean;
  assignedTo?: string | null;
  /**
   * Who does it (user ids, several allowed). Undefined = the form does not
   * know: a saved task keeps its people. `assigned_to` gets the first one,
   * for older builds.
   */
  assigneeIds?: string[];
  /** A to-do list task marked Required. Undefined = a saved task keeps it. */
  required?: boolean;
  notes?: string | null;
  /**
   * What a saved task was when the form opened: only what was changed since
   * is written, so another admin's rename is not undone. Absent (a queue item
   * of an older build): everything the form knows is written.
   */
  was?: { title: string; assigneeIds?: string[]; dueDate?: string | null; required?: boolean; done?: boolean };
  /**
   * A new task's id, chosen the first time it is sent and kept with the
   * draft (also in the offline queue), so a retry after a lost answer does
   * not add it twice (Codex #297).
   */
  clientId?: string;
  /**
   * What was changed while its gig waited to be sent: written also on the row an earlier try made,
   * and only that (someone else may have changed the rest since).
   */
  edited?: TaskPart[];
}

const newId = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });

/**
 * Gives every new draft its id, on the drafts themselves, before the first
 * try or the queue (Codex #297 round 3): the queue stores it, and every
 * later replay sends the same one.
 */
export function withTaskClientIds<T extends EventTaskDraft>(drafts: T[]): T[] {
  for (const d of drafts) if (!d.id && !d.clientId) d.clientId = newId();
  return drafts;
}

const COLUMNS = 'id, event_id, title, is_completed, due_date, assigned_to, assignee_ids, required, notes';
/** Before 291. */
const OLD_COLUMNS = 'id, event_id, title, is_completed, due_date, assigned_to, notes';

type DbError = { code?: string; message?: string } | null;
/** The database has no `assignee_ids` / `required` yet (291): Postgres 42703, PostgREST PGRST204. */
const before291 = (error: DbError): boolean =>
  !!error && (error.code === '42703' || error.code === 'PGRST204') && /assignee_ids|required/.test(error.message || '');
/** The row for that database: `assigned_to` has the first person. */
const withoutPeople = ({ assignee_ids: _people, required: _required, ...row }: Record<string, unknown>): Record<string, unknown> => row;

const asError = (err: unknown, fallback: string) => {
  // An account deletion's refusal in the app's words (180, round 7).
  // The queue reads the cause: no signal is not a refusal.
  return new UserError(serverErrorText(err, fallback), { cause: err });
};

const notAllowed = () => new Error(t("This change wasn't saved: you can't edit this event's to-dos."));


export const normalizeTask = (row: any): EventTask => ({
  id: row.id,
  event_id: row.event_id,
  title: row.title ?? '',
  is_completed: !!row.is_completed,
  due_date: row.due_date ? String(row.due_date).slice(0, 10) : null,
  assigned_to: row.assigned_to ?? null,
  // Given before 291: only `assigned_to` (291 starts every list empty; whoever empties one empties both).
  assignee_ids: row.assignee_ids?.some(Boolean) ? row.assignee_ids.filter(Boolean) : row.assigned_to ? [row.assigned_to] : [],
  required: !!row.required,
  notes: row.notes ?? null,
});

const samePeople = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * Who does it once this change is on it: whom I added and took off, on the people it has now.
 * Someone else's pick stays, also when mine comes hours later (no signal).
 */
export const peopleAfter = (now: string[], was: string[], mine: string[]): string[] => [
  ...now.filter((id) => mine.includes(id) || !was.includes(id)),
  ...mine.filter((id) => !was.includes(id) && !now.includes(id)),
];

/** The people of a draft, or undefined when the form does not know them. */
const draftAssignees = (t: EventTaskDraft): string[] | undefined =>
  Array.isArray(t.assigneeIds) ? [...new Set(t.assigneeIds.filter(Boolean))] : t.assignedTo ? [t.assignedTo] : undefined;

/** The day of a new task: counted from the gig's day, or the one picked. */
const draftDue = (t: EventTaskDraft, eventDate: string | null | undefined): string | null =>
  t.dueOffset != null ? dueDateFor(eventDate, t.dueOffset) : t.dueDate ?? null;

/** The to-dos of a gig made offline that still waits: the server doesn't know them yet (final audit H4). */
const waitingTasks = (left: QueuedTasks | undefined, eventId: string): EventTask[] =>
  withTaskClientIds(left?.drafts ?? [])
    .filter((d) => d.title.trim())
    .map((d) =>
      normalizeTask({
        id: d.clientId, event_id: eventId, title: d.title.trim(), due_date: draftDue(d, left?.eventDate), is_completed: d.done,
        assignee_ids: draftAssignees(d) ?? [], assigned_to: draftAssignees(d)?.[0], required: d.required, notes: d.notes,
      }),
    )
    .map((task) => ({ ...task, waiting: true }));

/** A saved list with this person's own changes that still wait to be sent (oldest first). */
export function withWaitingTasks(saved: EventTask[], waiting: QueuedTasks[], eventId: string): EventTask[] {
  // Taken out with Undo and not sent yet (heldDeletes.ts): off every list.
  let list = withoutGone('todo', saved);
  for (const change of waiting) {
    const kept = new Set(change.drafts.map((d) => d.id ?? d.clientId));
    const out = new Set(change.originalIds.filter((id) => !kept.has(id)));
    list = list.filter((task) => !out.has(task.id));
    for (const d of change.drafts) {
      const at = list.findIndex((task) => task.id === (d.id ?? d.clientId));
      if (at < 0) {
        // Changed here, taken out by someone else meanwhile: nothing to show.
        if (!d.id) list = [...list, ...waitingTasks({ ...change, drafts: [d] }, eventId)];
        continue;
      }
      const mine = draftAssignees(d);
      const people = mine && d.was?.assigneeIds ? peopleAfter(list[at].assignee_ids, d.was.assigneeIds, mine) : mine;
      const now: EventTask = {
        ...list[at],
        ...(d.title.trim() ? { title: d.title.trim() } : {}),
        ...(people ? { assignee_ids: people, assigned_to: people[0] ?? null } : {}),
        ...(typeof d.required === 'boolean' ? { required: d.required } : {}),
        ...(d.dueOffset != null || d.dueDate !== undefined ? { due_date: draftDue(d, change.eventDate) } : {}),
        ...(typeof d.done === 'boolean' ? { is_completed: d.done } : {}),
        waiting: true,
      };
      list = list.map((task, i) => (i === at ? now : task));
    }
  }
  return list;
}

/** The list with those of `own` it doesn't have, at the end. */
const withNew = (list: EventTask[], own: EventTask[], waiting: QueuedTasks[], eventId: string): EventTask[] => {
  const more = own.filter((x) => !list.some((task) => task.id === x.id));
  return more.length > 0 ? withWaitingTasks([...list, ...more], waiting, eventId) : list;
};

/** `waiting`: with a read that failed, this person's own changes still to be sent. */
type TaskList = { data: EventTask[]; error: Error | null; waiting?: QueuedTasks[]; savedAt?: number };

/** An event's to-dos as this device keeps them: as stored, without what waits to be sent. */
const copyOf = (eventId: string) => `tasks:${eventId}`;
const readRows = async (eventId: string) => {
  const read = (columns: string) =>
    supabase.from('rehearsal_tasks').select(columns).eq('event_id', eventId).order('created_at', { ascending: true });
  const res = await read(COLUMNS);
  return before291(res.error) ? await read(OLD_COLUMNS) : res;
};

/** `kept`: with no signal, the list this device read last, with `savedAt` (pages that show it; a form that compares wants the server's). */
export async function listEventTasks(id: string, kept = false): Promise<TaskList> {
  let eventId = id;
  // Loaded here: the queue uses this file.
  const queue = () => import('@/lib/offline/syncQueue');
  if (id.startsWith('offline_')) {
    const { realId, extras } = await (await queue()).waitingGigExtras(id);
    if (!realId) return { data: waitingTasks(extras?.tasks, id), error: null };
    eventId = realId;
  }
  // The queue first: a change sent between the two reads is in the list, never in neither.
  const waiting = await queue().then((q) => q.waitingTaskChanges(eventId)).catch(() => []);
  const { data, error, savedAt }: { data: unknown[] | null; error: DbError; savedAt?: number } = kept ? await keptRead(copyOf(eventId), null, () => readRows(eventId)) : await readRows(eventId);
  if (savedAt) return { data: withWaitingTasks((data || []).map(normalizeTask), waiting, eventId), error: null, waiting, savedAt };
  if (error) return { data: withWaitingTasks([], waiting, eventId), error: asError(error, t('Could not load the to-dos.')), waiting };
  return { data: withWaitingTasks((data || []).map(normalizeTask), waiting, eventId), error: null };
}

/**
 * Saves what the form changed: removes the tasks taken out (`originalIds` not
 * in `drafts`), writes the changed fields of the kept ones (`was`), adds the
 * new ones. One another admin deleted meanwhile is skipped. Blank titles are
 * ignored.
 */
export async function syncEventTasks(
  eventId: string,
  drafts: EventTaskDraft[],
  eventDate: string | null | undefined,
  originalIds: string[] = [],
): Promise<{ error: Error | null }> {
  // Normally chosen already (withTaskClientIds); a queue item from an older
  // build gets them here.
  withTaskClientIds(drafts);
  const clean = drafts
    .map((t) => ({ ...t, title: (t.title || '').trim() }))
    .filter((t) => t.title);
  const keptIds = new Set(clean.filter((t) => t.id).map((t) => t.id as string));
  const removed = originalIds.filter((id) => !keptIds.has(id));
  let gone = false;

  if (removed.length > 0) {
    const { data, error } = await supabase.from('rehearsal_tasks').delete().in('id', removed).select('id');
    if (error) return { error: asError(error, t('Could not remove the to-dos.')) };
    if ((data?.length ?? 0) < removed.length) {
      // Not all removed: still there = refused; not there = someone else did it first.
      const left = await supabase.from('rehearsal_tasks').select('id').in('id', removed);
      if (left.error) return { error: asError(left.error, t('Could not remove the to-dos.')) };
      if (left.data && left.data.length > 0) return { error: notAllowed() };
      gone = true;
    }
  }
  for (const task of clean.filter((x) => x.id)) {
    const id = task.id as string;
    const patch: Record<string, unknown> = {};
    if (task.title !== task.was?.title.trim()) patch.title = task.title;
    const people = draftAssignees(task);
    const given = people && !(task.was?.assigneeIds && samePeople(people, task.was.assigneeIds)) ? people : undefined;
    const givenOn = given && task.was?.assigneeIds;
    if (given && !givenOn) {
      patch.assignee_ids = given;
      patch.assigned_to = given[0] ?? null;
    }
    if (typeof task.required === 'boolean' && task.required !== task.was?.required) patch.required = task.required;
    const due = task.dueOffset != null ? draftDue(task, eventDate) : task.dueDate;
    if (due !== undefined && due !== task.was?.dueDate) patch.due_date = due;
    if (typeof task.done === 'boolean' && task.done !== task.was?.done) patch.is_completed = task.done;
    let data: { id: string }[] | null = null;
    let error: DbError = null;
    /** `on`: only while it still has these people. */
    const write = (row: Record<string, unknown>, on?: string[]) => {
      const to = supabase.from('rehearsal_tasks').update(row).eq('id', id);
      return (on ? to.eq('assignee_ids', `{${on.join(',')}}`) : to).select('id');
    };
    if (given && givenOn) {
      // On the people it has now, and only if nobody changes them meanwhile: read again then.
      for (let tries = 0; tries < 4; tries += 1) {
        const now = await supabase.from('rehearsal_tasks').select('assignee_ids, assigned_to').eq('id', id);
        if (now.error && !before291(now.error)) return { error: asError(now.error, t('Could not update the to-dos.')) };
        const row0 = now.error ? undefined : now.data?.[0];
        const stored: string[] | undefined = row0 ? row0.assignee_ids ?? [] : undefined;
        // Given before 291: only `assigned_to`.
        const has = row0 && normalizeTask(row0).assignee_ids;
        const next = has ? peopleAfter(has, givenOn, given) : given;
        const people = has && samePeople(next, has) ? {} : { assignee_ids: next, assigned_to: next[0] ?? null };
        const row = { ...patch, ...people };
        if (Object.keys(row).length === 0) {
          data = [{ id }];
          break;
        }
        ({ data, error } = await write(row, has && 'assignee_ids' in people ? stored : undefined));
        if (before291(error)) Object.assign(patch, people);
        if (error || !has || (data && data.length > 0)) break;
      }
    } else {
      if (Object.keys(patch).length === 0) continue;
      ({ data, error } = await write(patch));
    }
    if (before291(error)) {
      const old = withoutPeople(patch);
      if (Object.keys(old).length === 0) continue;
      ({ data, error } = await write(old));
    }
    if (error) return { error: asError(error, t('Could not update the to-dos.')) };
    if (data && data.length > 0) continue;
    // 0 rows: still there = refused, not saved; not there = deleted by someone else.
    const left = await supabase.from('rehearsal_tasks').select('id').eq('id', id);
    if (left.error) return { error: asError(left.error, t('Could not update the to-dos.')) };
    if (left.data && left.data.length > 0) return { error: notAllowed() };
    gone = true;
  }
  if (gone) {
    // Out of the band every task reads as gone: only a list this person still reads can miss one.
    const event = await supabase.from('events').select('id').eq('id', eventId);
    if (event.error) return { error: asError(event.error, t('Could not update the to-dos.')) };
    if (!event.data || event.data.length === 0) return { error: notAllowed() };
  }
  const added = clean.filter((t) => !t.id);
  if (added.length > 0) {
    // Rows already saved by a try whose answer was lost are left as they are.
    // Several at once (a list): each its own instant, or a tick would change their order.
    const now = Date.now();
    const rows = added.map((t, i) => {
      const people = draftAssignees(t) ?? [];
      return {
        id: t.clientId,
        event_id: eventId,
        title: t.title,
        is_completed: !!t.done,
        due_date: draftDue(t, eventDate),
        // The server tells everyone newly given a task (291).
        assignee_ids: people,
        assigned_to: people[0] ?? null,
        required: !!t.required,
        notes: t.notes?.trim() || null,
        ...(added.length > 1 ? { created_at: new Date(now + i).toISOString() } : {}),
      };
    });
    const write = (list: Record<string, unknown>[]) =>
      supabase.from('rehearsal_tasks').upsert(list, { onConflict: 'id', ignoreDuplicates: true });
    let { error } = await write(rows);
    if (before291(error)) ({ error } = await write(rows.map(withoutPeople)));
    if (error) return { error: asError(error, t('Could not save the to-dos.')) };
    for (const [i, { id, title, assignee_ids, assigned_to, required, notes, due_date, is_completed }] of rows.entries()) {
      const edited = added[i].edited ?? [];
      const patch = Object.assign({}, ...edited.map((k) => ({ title: { title }, people: { assignee_ids, assigned_to }, required: { required }, notes: { notes }, due: { due_date }, done: { is_completed } })[k]));
      const put = async (r: Record<string, unknown>) =>
        Object.keys(r).length > 0 ? await supabase.from('rehearsal_tasks').update(r).eq('id', id) : { error: null };
      let { error: editError } = await put(patch);
      if (before291(editError)) ({ error: editError } = await put(withoutPeople(patch)));
      if (editError) return { error: asError(editError, t('Could not save the to-dos.')) };
    }
  }
  // Also what waited, sent with the event's page closed: its copy is still the list from before.
  void renewCopy(copyOf(eventId), null, () => readRows(eventId));
  todosChanged();
  return { error: null };
}

export const todoSeen = ({ title, is_completed, due_date, assignee_ids, required, notes }: EventTask): TodoSeen => ({ title, is_completed, due_date, assignee_ids, required, notes });
const sameTodo = (a: TodoSeen, b: TodoSeen): boolean =>
  a.title === b.title && a.is_completed === b.is_completed && a.required === b.required && (a.due_date ?? null) === (b.due_date ?? null) && (a.notes || null) === (b.notes || null) && samePeople(a.assignee_ids, b.assignee_ids);

/** One to-do taken out, over what was on screen only: changed by somebody else since (BW_CHANGED_SINCE), it stays and is asked about. */
export async function deleteTodo(id: string, of: DeletedTodo): Promise<{ error: Error | null }> {
  const read = (columns: string) => supabase.from('rehearsal_tasks').select(columns).eq('id', id);
  let res = await read(COLUMNS);
  if (before291(res.error)) res = await read(OLD_COLUMNS);
  if (res.error) return { error: asError(res.error, t('Could not remove the to-dos.')) };
  const row = (res.data as unknown[] | null)?.[0];
  if (row) {
    const now = todoSeen(normalizeTask(row));
    if (of.was && !of.was.some((x) => sameTodo(x, now))) {
      // The lists have it again once this delete has left the device.
      setTimeout(todosChanged, 0);
      return { error: Object.assign(new Error('Changed since.'), { code: 'BW_CHANGED_SINCE' }) };
    }
    const { error } = await supabase.from('rehearsal_tasks').delete().eq('id', id).select('id');
    if (error) return { error: asError(error, t('Could not remove the to-dos.')) };
    const left = await supabase.from('rehearsal_tasks').select('id').eq('id', id);
    if (left.error) return { error: asError(left.error, t('Could not remove the to-dos.')) };
    if (left.data && left.data.length > 0) {
      setTimeout(todosChanged, 0);
      return { error: Object.assign(notAllowed(), { code: '42501' }) };
    }
  }
  void renewCopy(copyOf(of.eventId), null, () => readRows(of.eventId));
  todosChanged();
  return { error: null };
}

export async function setEventTaskDone(id: string, done: boolean): Promise<{ error: Error | null }> {
  const { data, error } = await supabase
    .from('rehearsal_tasks')
    .update({ is_completed: done })
    .eq('id', id)
    .select('id');
  if (error) return { error: asError(error, t('Could not update the to-do.')) };
  if (!data || (Array.isArray(data) && data.length === 0)) {
    return { error: new UserError(t("This change wasn't saved: you can't edit this event's to-dos.")) };
  }
  todosChanged();
  return { error: null };
}

/**
 * Tasks of one event, with an optimistic done/undone toggle. `ownUnread`: while the list was never
 * read (no signal), the to-dos Home keeps on this device for this person are there to tick; `loaded`
 * stays false, so nobody takes them for the whole list.
 */
export function useEventTasks(eventId: string | null | undefined, ownUnread = false) {
  const [tasks, setTasks] = useState<EventTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The event whose list was read, whatever happened after. */
  const [readFor, setReadFor] = useState<string | null>(null);
  /** The list on screen is the copy kept on this device, read then (no signal): `loaded` stays false. */
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const known = useRef<string | null>(null);
  /** The event asked for last: the rows on screen are its. */
  const of = useRef<string | null>(null);

  const show = useCallback(async (id: string, res: Awaited<ReturnType<typeof listEventTasks>>, still: () => boolean): Promise<boolean> => {
    const waiting = res.waiting ?? [];
    // A copy may be from before one was given to them: Home, read since, already says so.
    const own = (res.error || res.savedAt) && ownUnread && known.current !== id ? await import('./myTodos').then((m) => m.myTodosOf(id, waiting, res.savedAt)).catch(() => []) : [];
    if (!still()) return false;
    const fresh = !res.error && !res.savedAt;
    // Read since the page opened: what is on screen is newer than the copy.
    const old = !!res.savedAt && known.current === id;
    if (fresh) known.current = id;
    // Drawn before the caller hears of it: it then lets go of its own copy, and a row in neither
    // would leave the page for a moment, with the focus and what is typed in it (gigTodos).
    flushSync(() => {
      // A read that failed leaves what is on screen (with what waits to be sent).
      setTasks((prev) => (old ? withWaitingTasks(prev, waiting, id) : res.error ? withWaitingTasks([...own.filter((x) => !prev.some((p) => p.id === x.id)), ...prev], waiting, id) : withNew(res.data, own, waiting, id)));
      setError(res.error ? res.error.message : null);
      if (fresh) setReadFor(id);
      setSavedAt((v) => (fresh ? null : old ? v : res.savedAt ?? v));
      setLoading(false);
    });
    return fresh;
  }, [ownUnread]);

  // Of several reads on their way, the last one asked for is the one shown.
  const turn = useRef(0);
  const reload = useCallback(async (): Promise<boolean> => {
    if (!eventId) {
      setTasks([]);
      return true;
    }
    setLoading(true);
    const mine = ++turn.current;
    return show(eventId, await listEventTasks(eventId, true), () => mine === turn.current);
  }, [eventId, show]);
  useBackOnline(reload, !!eventId && (savedAt !== null || !!error));

  useEffect(() => {
    let cancelled = false;
    if (!eventId) {
      setTasks([]);
      return;
    }
    setLoading(true);
    const mine = ++turn.current;
    // Another event's are no part of this one.
    if (of.current !== eventId) {
      if (of.current) setTasks([]);
      setSavedAt(null);
      known.current = null;
      setReadFor(null);
    }
    of.current = eventId;
    void listEventTasks(eventId, true).then((res) => show(eventId, res, () => !cancelled && mine === turn.current));
    return () => {
      cancelled = true;
    };
  }, [eventId, show]);

  const toggle = useCallback(async (id: string) => {
    const current = tasks.find((t) => t.id === id);
    if (!current) return;
    // Its gig still waits to be sent: there is no row to tick yet.
    if (eventId?.startsWith('offline_')) {
      setError(t('Could not update the to-do.'));
      return;
    }
    const next = !current.is_completed;
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, is_completed: next } : t)));
    const res = await setEventTaskDone(id, next);
    if (res.error) {
      setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, is_completed: !next } : t)));
      setError(res.error.message);
    } else {
      setError(null);
      if (eventId) void changeCopy<{ id: string }[]>(copyOf(eventId), null, (rows) => rows.map((x) => (x.id === id ? { ...x, is_completed: next } : x)));
    }
  }, [tasks, eventId]);

  return { tasks, loading, error, loaded: !!eventId && readFor === eventId, savedAt, toggle, reload };
}
