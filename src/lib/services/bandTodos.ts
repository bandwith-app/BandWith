/**
 * Every to-do of the band's coming gigs and rehearsals, for the To-dos page (2.0): mine first, then the
 * band's. The to-dos stay each gig's own (rehearsal_tasks); this reads them together and ticks them, with
 * no signal too. Written on the gig (useGigTodos), as always.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../supabase';
import { TODOS_CHANGED, todosChanged } from '@/lib/todos';
import { subscribeToSyncQueue, waitingTaskChanges } from '@/lib/offline/syncQueue';
import { keptRead } from '@/lib/offline/keptCopy';
import { useBackOnline } from '@/app/hooks/useBackOnline';
import { normalizeTask, withWaitingTasks, type EventTask } from './eventTasks';
import { reloadGigTodos } from './gigTodos';
import { holding, todoOp } from '@/lib/heldWrites';
import { saveTasksEdit } from './eventEdits';
import { eventOfTask, type BandTodo } from '@/lib/bandTodoList';

const COLUMNS = 'id, event_id, title, is_completed, due_date, assigned_to, assignee_ids, required, notes, created_at, events!inner(title, event_date, event_type, status, band_id, is_recurring, recurrence_rule)';

/** What a page holds at most, newest first: a band that never closes its old ones still sees the coming gigs'. */
const MOST = 1000;

async function readRows(bandId: string) {
  const { data, error } = await supabase
    .from('rehearsal_tasks')
    .select(COLUMNS)
    .eq('events.band_id', bandId)
    .order('created_at', { ascending: false })
    .limit(MOST);
  return {
    data: ((data ?? []) as any[]).reverse().map((row): BandTodo => ({ ...normalizeTask(row), event: eventOfTask(row.events) })),
    error,
  };
}

/** With this person's own changes that still wait to be sent. */
async function withWaiting(rows: BandTodo[]): Promise<BandTodo[]> {
  const events = new Map(rows.map((x) => [x.event_id, x.event]));
  const out: BandTodo[] = [];
  for (const [id, event] of events) {
    const waiting = await waitingTaskChanges(id).catch(() => []);
    const of: EventTask[] = rows.filter((x) => x.event_id === id);
    out.push(...withWaitingTasks(of, waiting, id).map((x) => ({ ...x, event })));
  }
  return out;
}

export interface BandTodosState {
  todos: BandTodo[] | null;
  /** The list on screen is the copy kept on this device, read then. */
  savedAt: number | null;
  failed: boolean;
  reload: () => Promise<void>;
  /** Ticks or unticks. The answer: null when saved (or kept to be sent), the reason when not. */
  setDone: (todo: BandTodo, done: boolean) => Promise<Error | null>;
}

export function useBandTodos(bandId: string | null | undefined): BandTodosState {
  const [rows, setRows] = useState<{ bandId: string; list: BandTodo[] } | null>(null);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  /** Ticked here and not in the list yet: shown at once, dropped when a read asked after the save has it. */
  const [ticks, setTicks] = useState<ReadonlyMap<string, boolean>>(new Map());
  const turn = useRef(0);
  const shown = useRef(false);
  shown.current = rows?.bandId === bandId && savedAt === null;

  const reload = useCallback(async () => {
    if (!bandId) return;
    const mine = ++turn.current;
    const res = await keptRead('band-todos', bandId, () => readRows(bandId), () => shown.current).catch((error) => ({ data: [] as BandTodo[], error, savedAt: undefined }));
    if (mine !== turn.current) return;
    if (res.error) {
      setFailed(true);
      return;
    }
    const list = await withWaiting(res.data ?? []);
    if (mine !== turn.current) return;
    setFailed(false);
    setSavedAt(res.savedAt ?? null);
    setRows({ bandId, list });
  }, [bandId]);

  useEffect(() => {
    void reload();
    const again = () => void reload();
    window.addEventListener(TODOS_CHANGED, again);
    const stop = subscribeToSyncQueue(again);
    return () => {
      turn.current += 1;
      window.removeEventListener(TODOS_CHANGED, again);
      stop();
    };
  }, [reload]);
  useBackOnline(reload, !!bandId && (failed || savedAt !== null));

  const setDone = useCallback(async (todo: BandTodo, done: boolean) => {
    setTicks((prev) => new Map(prev).set(todo.id, done));
    let error: Error | null = null;
    try {
      const drafts = [{ id: todo.id, title: todo.title, was: { title: todo.title, done: !done }, done }];
      ({ error } = await holding(todoOp(todo.event_id, todo.id, { drafts, originalIds: [], eventDate: todo.event.date }), () =>
        saveTasksEdit(todo.event_id, drafts, todo.event.date, [], todo.event.title),
      ));
    } catch (err) {
      error = err instanceof Error ? err : new Error(String(err));
    }
    if (!error) {
      setRows((prev) => prev && { ...prev, list: prev.list.map((x) => (x.id === todo.id ? { ...x, is_completed: done } : x)) });
      // The gig's page and Home's Your turn say the same.
      void reloadGigTodos(todo.event_id);
      todosChanged();
    }
    setTicks((prev) => {
      const next = new Map(prev);
      if (next.get(todo.id) === done) next.delete(todo.id);
      return next;
    });
    return error;
  }, []);

  const todos = useMemo(
    () => (rows && rows.bandId === bandId ? rows.list.map((x) => (ticks.has(x.id) ? { ...x, is_completed: !!ticks.get(x.id) } : x)) : null),
    [rows, bandId, ticks],
  );
  return { todos, savedAt, failed, reload, setDone };
}

