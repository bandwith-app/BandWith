import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { t } from '@/lib/i18n';
import { serverErrorText } from '@/lib/deletionRefusal';
import { UserError } from '@/lib/userError';
import type { QueuedTasks } from '@/lib/offline/eventExtras';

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
}

/** A task as the create/edit forms hold it. `id` = already saved. */
export interface EventTaskDraft {
  id?: string;
  title: string;
  /** Days before (<0) / after (>0) the event, from a template. */
  dueOffset?: number;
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
  was?: { title: string; assigneeIds?: string[] };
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
  edited?: ('title' | 'people' | 'required' | 'notes')[];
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

const notAllowed = () => new Error(t("This change wasn't saved: you can't edit this event's tasks."));

/** Event date (YYYY-MM-DD) shifted by `offset` days; null when unknown. */
export const dueDateFor = (eventDate: string | null | undefined, offset: number | undefined): string | null => {
  if (!eventDate || offset == null || !Number.isFinite(offset)) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(eventDate);
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + Math.round(offset)));
  return d.toISOString().slice(0, 10);
};

const normalize = (row: any): EventTask => ({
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

/** The people of a draft, or undefined when the form does not know them. */
const draftAssignees = (t: EventTaskDraft): string[] | undefined =>
  Array.isArray(t.assigneeIds) ? [...new Set(t.assigneeIds.filter(Boolean))] : t.assignedTo ? [t.assignedTo] : undefined;

/**
 * Shown order: required tasks not done yet first (239), then the others in
 * the order they were added.
 */
export function orderTasks<T extends Pick<EventTask, 'required' | 'is_completed'>>(tasks: T[]): T[] {
  const urgent = (t: T) => t.required && !t.is_completed;
  return [...tasks.filter(urgent), ...tasks.filter((t) => !urgent(t))];
}

/** The to-dos of a gig made offline that still waits: the server doesn't know them yet (final audit H4). */
const waitingTasks = (left: QueuedTasks | undefined, eventId: string): EventTask[] =>
  withTaskClientIds(left?.drafts ?? [])
    .filter((d) => d.title.trim())
    .map((d) =>
      normalize({
        id: d.clientId, event_id: eventId, title: d.title.trim(), due_date: dueDateFor(left?.eventDate, d.dueOffset),
        assignee_ids: draftAssignees(d) ?? [], assigned_to: draftAssignees(d)?.[0], required: d.required, notes: d.notes,
      }),
    );

export async function listEventTasks(id: string): Promise<{ data: EventTask[]; error: Error | null }> {
  let eventId = id;
  if (id.startsWith('offline_')) {
    // Loaded here: the queue uses this file.
    const { realId, extras } = await (await import('@/lib/offline/syncQueue')).waitingGigExtras(id);
    if (!realId) return { data: waitingTasks(extras?.tasks, id), error: null };
    eventId = realId;
  }
  const read = (columns: string) =>
    supabase.from('rehearsal_tasks').select(columns).eq('event_id', eventId).order('created_at', { ascending: true });
  let { data, error } = await read(COLUMNS);
  if (before291(error)) ({ data, error } = await read(OLD_COLUMNS));
  if (error) return { data: [], error: asError(error, t('Could not load the tasks.')) };
  return { data: (data || []).map(normalize), error: null };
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
    if (error) return { error: asError(error, t('Could not remove the tasks.')) };
    if ((data?.length ?? 0) < removed.length) {
      // Not all removed: still there = refused; not there = someone else did it first.
      const left = await supabase.from('rehearsal_tasks').select('id').in('id', removed);
      if (left.error) return { error: asError(left.error, t('Could not remove the tasks.')) };
      if (left.data && left.data.length > 0) return { error: notAllowed() };
      gone = true;
    }
  }
  for (const task of clean.filter((x) => x.id)) {
    const id = task.id as string;
    const patch: Record<string, unknown> = {};
    if (task.title !== task.was?.title.trim()) patch.title = task.title;
    const people = draftAssignees(task);
    if (people && !(task.was?.assigneeIds && samePeople(people, task.was.assigneeIds))) {
      patch.assignee_ids = people;
      patch.assigned_to = people[0] ?? null;
    }
    if (typeof task.required === 'boolean') patch.required = task.required;
    if (Object.keys(patch).length === 0) continue;
    const write = (row: Record<string, unknown>) => supabase.from('rehearsal_tasks').update(row).eq('id', id).select('id');
    let { data, error } = await write(patch);
    if (before291(error)) {
      const old = withoutPeople(patch);
      if (Object.keys(old).length === 0) continue;
      ({ data, error } = await write(old));
    }
    if (error) return { error: asError(error, t('Could not update the tasks.')) };
    if (data && data.length > 0) continue;
    // 0 rows: still there = refused, not saved; not there = deleted by someone else.
    const left = await supabase.from('rehearsal_tasks').select('id').eq('id', id);
    if (left.error) return { error: asError(left.error, t('Could not update the tasks.')) };
    if (left.data && left.data.length > 0) return { error: notAllowed() };
    gone = true;
  }
  if (gone) {
    // Out of the band every task reads as gone: only a list this person still reads can miss one.
    const event = await supabase.from('events').select('id').eq('id', eventId);
    if (event.error) return { error: asError(event.error, t('Could not update the tasks.')) };
    if (!event.data || event.data.length === 0) return { error: notAllowed() };
  }
  const added = clean.filter((t) => !t.id);
  if (added.length > 0) {
    // Rows already saved by a try whose answer was lost are left as they are.
    const rows = added.map((t) => {
      const people = draftAssignees(t) ?? [];
      return {
        id: t.clientId,
        event_id: eventId,
        title: t.title,
        is_completed: false,
        due_date: dueDateFor(eventDate, t.dueOffset),
        // The server tells everyone newly given a task (291).
        assignee_ids: people,
        assigned_to: people[0] ?? null,
        required: !!t.required,
        notes: t.notes?.trim() || null,
      };
    });
    const write = (list: Record<string, unknown>[]) =>
      supabase.from('rehearsal_tasks').upsert(list, { onConflict: 'id', ignoreDuplicates: true });
    let { error } = await write(rows);
    if (before291(error)) ({ error } = await write(rows.map(withoutPeople)));
    if (error) return { error: asError(error, t('Could not save the tasks.')) };
    for (const [i, { id, title, assignee_ids, assigned_to, required, notes }] of rows.entries()) {
      const edited = added[i].edited ?? [];
      const patch = Object.assign({}, ...edited.map((k) => ({ title: { title }, people: { assignee_ids, assigned_to }, required: { required }, notes: { notes } })[k]));
      const put = async (r: Record<string, unknown>) =>
        Object.keys(r).length > 0 ? await supabase.from('rehearsal_tasks').update(r).eq('id', id) : { error: null };
      let { error: editError } = await put(patch);
      if (before291(editError)) ({ error: editError } = await put(withoutPeople(patch)));
      if (editError) return { error: asError(editError, t('Could not save the tasks.')) };
    }
  }
  return { error: null };
}

export async function setEventTaskDone(id: string, done: boolean): Promise<{ error: Error | null }> {
  const { data, error } = await supabase
    .from('rehearsal_tasks')
    .update({ is_completed: done })
    .eq('id', id)
    .select('id');
  if (error) return { error: asError(error, t('Could not update the task.')) };
  if (!data || (Array.isArray(data) && data.length === 0)) {
    return { error: new UserError(t("This change wasn't saved: you can't edit this event's tasks.")) };
  }
  return { error: null };
}

/** Tasks of one event, with an optimistic done/undone toggle. */
export function useEventTasks(eventId: string | null | undefined) {
  const [tasks, setTasks] = useState<EventTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The event the list on screen was read for: until then an empty list says nothing. */
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  /** Whether it was read. */
  const reload = useCallback(async (): Promise<boolean> => {
    if (!eventId) {
      setTasks([]);
      return false;
    }
    setLoading(true);
    const res = await listEventTasks(eventId);
    // Not read: the list on screen stays.
    if (!res.error) setTasks(res.data);
    setLoadedFor(eventId);
    setError(res.error ? res.error.message : null);
    setLoading(false);
    return !res.error;
  }, [eventId]);

  useEffect(() => {
    let cancelled = false;
    if (!eventId) {
      setTasks([]);
      return;
    }
    setLoading(true);
    listEventTasks(eventId).then((res) => {
      if (cancelled) return;
      setTasks(res.data);
      setLoadedFor(eventId);
      setError(res.error ? res.error.message : null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  const toggle = useCallback(async (id: string) => {
    const current = tasks.find((t) => t.id === id);
    if (!current) return;
    // Its gig still waits to be sent: there is no row to tick yet.
    if (eventId?.startsWith('offline_')) {
      setError(t('Could not update the task.'));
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
    }
  }, [tasks, eventId]);

  return { tasks, loading, loaded: !!eventId && loadedFor === eventId, error, toggle, reload };
}
