/**
 * The to-dos of one gig or rehearsal, on its page: each change is saved the moment it is made
 * (add, who, when, tick, remove), with no form to open and no Save.
 *
 * What is on screen = the saved list + what waits for signal (withWaitingTasks) + what is being
 * saved or was refused, kept here outside React: leaving the page neither stops a save nor loses
 * what was not saved. The saves of one event go one after the other, so a person picked for a to-do
 * just added never arrives before it.
 */
import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { showAppToast } from '@/lib/appToast';
import { pendingDeletes, scheduleDelete } from '@/lib/deferredDelete';
import { accountEpoch, deviceAccount, onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { clearFormDraft, formDraftKey, readFormDraft, writeFormDraft } from '@/lib/formDraft';
import { isGone, useDeleteRefused } from '@/lib/heldDeletes';
import { hold, kept as keptTaps, todoOp, type Held } from '@/lib/heldWrites';
import { t } from '@/lib/i18n';
import { subscribeToSyncQueue, waitingTaskChanges } from '@/lib/offline/syncQueue';
import { userMessage } from '@/lib/userError';
import { dueDateFor, todosChanged } from '@/lib/todos';
import { tasksSavedByHand } from '@/lib/unsavedEventParts';
import { newUuid } from '@/lib/uuid';
import type { EditedAs } from './cancelledMeanwhile';
import { saveTasksEdit } from './eventEdits';
import { deleteTodo, peopleAfter, todoSeen, useEventTasks, type EventTask, type EventTaskDraft } from './eventTasks';

/** A to-do as the page shows it. */
export interface GigTodo extends EventTask {
  /** Refused or failed: why, in words. It stays on the page, with Try again. */
  failed?: string;
  /** The refused change is to a saved one: discard() goes back to it. */
  discardable?: boolean;
}

/** What a tap changes. `offset`: days from the gig's day; null with the day picked. */
export interface TodoPatch {
  title?: string;
  assignee_ids?: string[];
  required?: boolean;
  is_completed?: boolean;
  due?: { offset: number } | { date: string | null };
}

export interface NewTodo {
  title: string;
  assigneeIds?: string[];
  required?: boolean;
  dueOffset?: number | null;
}

/** The event the to-dos are of, as its page has it now. */
interface Gig {
  eventId: string;
  date: string | null;
  title: string;
  openedAs?: EditedAs | null;
}

interface Local {
  now: EventTask;
  /** The day was picked here: written also when it reads the same (someone else may have changed it since). */
  day?: boolean;
  /** As it is saved; null: a new one. */
  saved: EventTask | null;
  /** 'saved': the server has it, the list on screen may not yet. */
  state: 'saving' | 'saved' | 'failed';
  error?: string;
  /** `saved` is newer than the list on screen (changed again before the list was read after a save). */
  ahead?: boolean;
}

interface Kept {
  local: Map<string, Local>;
  /** Taken out, while Undo is offered and until the list is read again. */
  hidden: Set<string>;
  /** Written here, in order: they keep it whichever is saved first. */
  order: string[];
  chain: Promise<void>;
  /** Set by the page on screen: reads the list again (false: it could not). */
  reload?: () => Promise<boolean>;
}

const store = new Map<string, Kept>();
const listeners = new Set<() => void>();
let version = 0;
const emit = () => {
  version += 1;
  listeners.forEach((l) => l());
};
const kept = (eventId: string): Kept => {
  let k = store.get(eventId);
  if (!k) store.set(eventId, (k = { local: new Map(), hidden: new Set(), order: [], chain: Promise.resolve() }));
  return k;
};
/** Nothing of one account is left on screen, or saved, for the next. */
const forgetAll = () => {
  store.clear();
  emit();
};
onDeviceAccountLeaves(forgetAll);
export const clearGigTodosForTests = forgetAll;

/** Not saved, kept on the device too: still there, with Try again, after the app was closed. */
const failedKey = (eventId: string) => formDraftKey('todo-not-saved', deviceAccount(), eventId);
function keepFailed(eventId: string, k: Kept): void {
  const failed = [...k.local].filter(([, l]) => l.state === 'failed').map(([id, l]) => [id, { ...l, ahead: false }]);
  if (failed.length > 0) writeFormDraft(failedKey(eventId), failed);
  else clearFormDraft(failedKey(eventId));
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/** The row as it is saved now, with what was changed here on it: the rest of it may be someone else's since. */
function withMine(row: EventTask, l: Local): EventTask {
  const { now, saved } = l;
  if (!saved || l.ahead || l.state === 'saved') return now;
  const people = same(now.assignee_ids, saved.assignee_ids) ? row.assignee_ids : peopleAfter(row.assignee_ids, saved.assignee_ids, now.assignee_ids);
  return {
    ...row,
    title: now.title !== saved.title ? now.title : row.title,
    required: now.required !== saved.required ? now.required : row.required,
    is_completed: now.is_completed !== saved.is_completed ? now.is_completed : row.is_completed,
    due_date: l.day || now.due_date !== saved.due_date ? now.due_date : row.due_date,
    assignee_ids: people,
    assigned_to: people[0] ?? null,
  };
}

/** Only what differs from the saved one is written: someone else's change to the rest stays. */
function draftOf(id: string, l: Local): EventTaskDraft | null {
  const { now, saved } = l;
  if (!saved)
    return {
      clientId: id, title: now.title, assigneeIds: now.assignee_ids, required: now.required, done: now.is_completed,
      dueDate: now.due_date,
    };
  const due = !!l.day || now.due_date !== saved.due_date;
  const people = !same(now.assignee_ids, saved.assignee_ids);
  if (!due && !people && now.title === saved.title && now.required === saved.required && now.is_completed === saved.is_completed) return null;
  return {
    id,
    title: now.title,
    was: { title: saved.title, assigneeIds: saved.assignee_ids, dueDate: l.day ? undefined : saved.due_date, required: saved.required, done: saved.is_completed },
    ...(people ? { assigneeIds: now.assignee_ids } : {}),
    // "The day before" is a quick way to pick a date: the date is what is saved, and it stays if the gig moves.
    ...(due ? { dueOffset: null, dueDate: now.due_date } : {}),
    ...(now.required !== saved.required ? { required: now.required } : {}),
    ...(now.is_completed !== saved.is_completed ? { done: now.is_completed } : {}),
  };
}

/** Behind the saves before it; never as somebody else. */
function inTurn(k: Kept, run: (mine: () => boolean) => Promise<void>): Promise<void> {
  const epoch = accountEpoch();
  const mine = () => epoch === accountEpoch();
  k.chain = k.chain.then(() => (mine() ? run(mine) : undefined)).catch(() => undefined);
  return k.chain;
}

/** The list read again; what it now has needs no copy here. */
async function readAgain(k: Kept): Promise<boolean> {
  const done = [...k.local].filter(([, l]) => l.state === 'saved');
  const ahead = [...k.local.values()].filter((l) => l.ahead || l.state === 'saved').map((l) => [l, l.saved] as const);
  if (k.reload && !(await k.reload())) return false;
  for (const [l, was] of ahead) if (l.saved === was) l.ahead = false;
  for (const [id, l] of done) if (l.state === 'saved') k.local.delete(id);
  emit();
  return true;
}

/** To-dos changed from elsewhere (a list added from Settings): the gig's page, if open, reads them again. */
export async function reloadGigTodos(eventId: string): Promise<void> {
  const k = store.get(eventId);
  if (k?.reload) await readAgain(k);
}

/** On this device from the tap, before its turn: the app closed meanwhile, it still goes. */
function holdTodo(eventDate: string | null, eventId: string, id: string): Held | null {
  const l = kept(eventId).local.get(id);
  if (!l) return null;
  let draft = draftOf(id, l);
  // Back as it was while the change before it is on its way: that one may land, so this is a change over it.
  if (l.saved && draft?.done === undefined && keptTaps('tap').some((o) => o.key === todoOp(eventId, id, { drafts: [], originalIds: [], eventDate }).key)) {
    draft = { ...(draft ?? { id, title: l.now.title }), was: { title: l.now.title, ...draft?.was, done: !l.now.is_completed }, done: l.now.is_completed };
  }
  return draft && hold(todoOp(eventId, id, { drafts: [draft], originalIds: [], eventDate }));
}

function save(gig: Gig, ids: string[]): Promise<void> {
  const held = ids.map((id) => holdTodo(gig.date, gig.eventId, id));
  return saveInTurn(gig, ids).finally(() => held.forEach((h) => h?.done()));
}

function saveInTurn(gig: Gig, ids: string[]): Promise<void> {
  const k = kept(gig.eventId);
  return inTurn(k, async (mine) => {
    const sent: [string, Local, EventTask][] = [];
    const drafts: EventTaskDraft[] = [];
    for (const id of ids) {
      const l = k.local.get(id);
      if (!l || l.state === 'saved') continue;
      const draft = draftOf(id, l);
      if (!draft) {
        l.state = 'saved';
        continue;
      }
      drafts.push(draft);
      sent.push([id, l, l.now]);
    }
    let error: unknown = null;
    if (drafts.length > 0) {
      // A tick is anyone's, on a cancelled gig too: only what admins change asks for the gig as it is now.
      const onlyTicks = sent.every(([, l]) => l.saved && draftOf('', { ...l, now: { ...l.now, is_completed: l.saved.is_completed } }) === null);
      try {
        ({ error } = await saveTasksEdit(gig.eventId, drafts, gig.date, [], gig.title, onlyTicks ? undefined : gig.openedAs));
      } catch (err) {
        error = err;
      }
    }
    if (!mine()) return;
    for (const [id, l, as] of sent) {
      // Taken out meanwhile.
      if (k.local.get(id) !== l) continue;
      if (error) {
        l.state = 'failed';
        l.error = userMessage(error, t('Not saved'));
      } else {
        l.saved = as;
        // Changed again while it was sent: its own save comes next.
        if (l.now === as) {
          l.state = 'saved';
          l.day = false;
        } else l.ahead = true;
      }
    }
    keepFailed(gig.eventId, k);
    emit();
    // Typed again by hand: "Some parts were not saved" must not add them twice.
    if (!error) tasksSavedByHand(gig.eventId, sent.map(([, , as]) => as.title));
    if (error) {
      // The page has gone: said wherever they are. It is still there, with Try again.
      if (!k.reload) showAppToast(t('To-do not saved: “{title}”', { title: sent[0][1].now.title }), 'error');
      return;
    }
    await readAgain(k);
  });
}

/** Taken off the server (or the queue). */
async function takeOut(gig: Gig, ids: string[], alone = false): Promise<{ error: Error | null }> {
  const k = kept(gig.eventId);
  let error: Error | null = null;
  await inTurn(k, async (mine) => {
    // Never saved: nothing to take out.
    const there = ids.filter((id) => !(k.local.get(id) && !k.local.get(id)!.saved));
    try {
      // No answer: the error goes back as it is, and what is kept on this device goes later (deferredDelete.ts).
      if (there.length > 0) ({ error } = alone ? await deleteTodo(there[0], { eventId: gig.eventId }) : await saveTasksEdit(gig.eventId, [], gig.date, there, gig.title, gig.openedAs));
    } catch (err) {
      // Not even kept for later (the device is full): it is back on the page, and said.
      error = err instanceof Error ? err : new Error(String(err));
    }
    if (!mine() || error) return;
    ids.forEach((id) => k.local.delete(id));
    keepFailed(gig.eventId, k);
    await readAgain(k);
    ids.forEach((id) => k.hidden.delete(id));
    emit();
  });
  return { error };
}

export interface GigTodos {
  /** Everything on the page, taken-out ones aside. */
  tasks: GigTodo[];
  loading: boolean;
  /** Read at least once: what is there is known. Until then (no signal) only this person's own may be here. */
  loaded: boolean;
  /** The list is the copy kept on this device, read then (no signal). */
  savedAt?: number | null;
  /** The list could not be read. */
  error: string | null;
  reload: () => Promise<boolean>;
  /** Adds and saves; the new ids, in order. */
  add: (todos: NewTodo[]) => string[];
  change: (id: string, patch: TodoPatch) => void;
  toggle: (id: string) => void;
  /** Off the page at once, with Undo for ten seconds. */
  remove: (id: string) => void;
  /** Takes these out now (the Undo of a list just added). */
  removeNow: (ids: string[]) => void;
  retry: (id: string) => void;
  /** Lets a refused change go: the to-do as it is saved. */
  discard: (id: string) => void;
}

export function useGigTodos(eventId: string | null | undefined, event: { date?: string | null; title: string; openedAs?: EditedAs | null }): GigTodos {
  const { tasks: saved, loading, error, loaded, savedAt, reload: read } = useEventTasks(eventId, true);
  const reload = useCallback(async () => (eventId ? readAgain(kept(eventId)) : true), [eventId]);
  useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => version,
    () => version,
  );
  const gig = useRef<Gig>({ eventId: '', date: null, title: '' });
  gig.current = { eventId: eventId ?? '', date: event.date ? String(event.date).slice(0, 10) : null, title: event.title, openedAs: event.openedAs };

  /** The rows as they are saved, last read. */
  const rowsNow = useRef(saved);
  rowsNow.current = saved;
  const atOpen = useRef<[string, Local, EventTask][]>([]);
  useEffect(() => {
    if (!eventId) return;
    const k = kept(eventId);
    k.reload = read;
    atOpen.current = [...k.local].filter(([, l]) => l.saved && (l.state === 'saved' || l.ahead)).map(([id, l]) => [id, l, l.saved!]);
    const left = readFormDraft<[string, Local][]>(failedKey(eventId))?.value ?? [];
    for (const [id, l] of left) if (!k.local.has(id)) k.local.set(id, l);
    if (left.length > 0) emit();
    return () => {
      if (k.reload === read) k.reload = undefined;
    };
  }, [eventId, read]);

  // Read for the first time: what was saved from here before (or sent by the queue since) is in it, and
  // may have changed again. A change refused to one that is gone has nowhere to go.
  useEffect(() => {
    if (!eventId || !loaded) return;
    const k = kept(eventId);
    const there = new Set(rowsNow.current.map((task) => task.id));
    for (const [id, l, was] of atOpen.current) {
      if (k.local.get(id) !== l || l.saved !== was) continue;
      if (l.state === 'saved') k.local.delete(id);
      else l.ahead = false;
    }
    atOpen.current = [];
    for (const [id, l] of [...k.local]) if (l.state === 'failed' && l.saved && !there.has(id)) k.local.delete(id);
    keepFailed(eventId, k);
    emit();
  }, [eventId, loaded]);

  // What waited was sent, here or by another page: the list has it now.
  const waiting = useRef('');
  useEffect(() => {
    if (!eventId) return;
    waiting.current = '';
    let gone = false;
    const look = (first?: boolean) =>
      void waitingTaskChanges(eventId)
        .then((list) => {
          const now = list.length ? JSON.stringify(list) : '';
          if (gone || now === waiting.current) return;
          waiting.current = now;
          // What waits as the page opens is in the list being read.
          if (first !== true) void reload();
        })
        .catch(() => {});
    look(true);
    const stop = subscribeToSyncQueue(() => look());
    return () => {
      gone = true;
      stop();
    };
  }, [eventId, reload]);

  // Not taken out after all (somebody changed it, not allowed): it is on the page again.
  useDeleteRefused(() => {
    if (!eventId) return;
    const of = kept(eventId);
    const going = new Set(pendingDeletes().map((d) => d.key));
    for (const id of [...of.hidden]) if (!isGone('todo', id) && !going.has(`todo:${id}`)) of.hidden.delete(id);
    emit();
    void reload();
  });

  const k = eventId ? store.get(eventId) : undefined;
  const mark = version;
  const tasks = useMemo<GigTodo[]>(() => {
    if (!k) return saved;
    const shown: GigTodo[] = saved.map((task) => {
      const l = k.local.get(task.id);
      return l ? { ...withMine(task, l), waiting: l.state === 'saving' ? false : task.waiting, ...(l.state === 'failed' ? { failed: l.error, discardable: !!l.saved } : {}) } : task;
    });
    const there = new Set(saved.map((task) => task.id));
    // Not in the list yet: being saved, refused, or just saved and the list not read since.
    for (const [id, l] of k.local) {
      if (there.has(id) || (l.saved && l.state === 'failed' && !l.ahead)) continue;
      shown.push({ ...l.now, ...(l.state === 'failed' ? { failed: l.error, ...(l.saved ? { discardable: true } : {}) } : {}) });
    }
    // Those written here, among themselves in the order they were written: one refused stays where it is.
    const written = new Map(shown.filter((task) => k.order.includes(task.id)).map((task) => [task.id, task]));
    const inOrder = k.order.filter((id) => written.has(id));
    return shown.map((task) => (written.has(task.id) ? written.get(inOrder.shift()!)! : task)).filter((task) => !k.hidden.has(task.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `mark`: the store changed
  }, [saved, k, mark]);

  const onScreen = useRef(tasks);
  onScreen.current = tasks;

  const change = useCallback((id: string, patch: TodoPatch) => {
    const g = gig.current;
    const k = kept(g.eventId);
    const shown = onScreen.current.find((task) => task.id === id);
    const was = k.local.get(id);
    if (!was && !shown) return;
    const { failed: _f, waiting: _w, discardable: _d, ...plain } = (shown ?? was!.now) as GigTodo;
    const l: Local = was ?? { now: plain, saved: plain, state: 'saving' };
    // Refused before: on the row as it is now, not as it was then.
    const row = rowsNow.current.find((task) => task.id === id);
    if (l.state === 'failed' && l.saved && !l.ahead && row) {
      const { waiting: _q, ...as } = row;
      l.now = withMine(as, l);
      l.saved = as;
    }
    if (l.state === 'saved') l.ahead = true;
    const { due, ...rest } = patch;
    const next: EventTask = { ...l.now, ...rest };
    if (rest.assignee_ids) next.assigned_to = rest.assignee_ids[0] ?? null;
    if (due) {
      next.due_date = 'offset' in due ? dueDateFor(g.date, due.offset) : due.date;
      l.day = true;
    }
    l.now = next;
    l.state = 'saving';
    l.error = undefined;
    k.local.set(id, l);
    emit();
    void save(g, [id]);
  }, []);

  const add = useCallback((todos: NewTodo[]): string[] => {
    const g = gig.current;
    const k = kept(g.eventId);
    const ids = todos.map((todo) => {
      const id = newUuid();
      const people = todo.assigneeIds ?? [];
      k.local.set(id, {
        now: {
          id, event_id: g.eventId, title: todo.title.trim(), is_completed: false, due_date: dueDateFor(g.date, todo.dueOffset),
          assigned_to: people[0] ?? null, assignee_ids: people, required: !!todo.required, notes: null,
        },
        saved: null,
        state: 'saving',
      });
      k.order.push(id);
      return id;
    });
    emit();
    void save(g, ids);
    return ids;
  }, []);

  const toggle = useCallback((id: string) => {
    const task = onScreen.current.find((x) => x.id === id);
    if (task) change(id, { is_completed: !task.is_completed });
  }, [change]);

  const retry = useCallback((id: string) => change(id, {}), [change]);

  const discard = useCallback((id: string) => {
    const { eventId: of } = gig.current;
    const k = kept(of);
    const l = k.local.get(id);
    if (l?.state !== 'failed' || !l.saved) return;
    // Saved, the list not read since: the page has it from here until it is.
    if (l.ahead) Object.assign(l, { now: l.saved, state: 'saved', day: false, error: undefined });
    else k.local.delete(id);
    keepFailed(of, k);
    emit();
    void reload();
  }, [reload]);

  const remove = useCallback((id: string) => {
    const g = gig.current;
    const k = kept(g.eventId);
    const task = onScreen.current.find((x) => x.id === id);
    if (!task) return;
    const l = k.local.get(id);
    // One still in the queue goes out by the queue; one the server has, by itself, over what is on screen now.
    const alone = !g.eventId.startsWith('offline_') && !task.waiting && !(l && !l.saved);
    k.hidden.add(id);
    emit();
    scheduleDelete({
      key: `todo:${id}`,
      label: task.title,
      message: t('“{title}” removed', { title: task.title }),
      keep: alone
        ? { kind: 'delete', key: `todo:${id}`, what: 'todo', ids: [id], title: task.title, todo: { eventId: g.eventId, was: [task, ...(l?.saved ? [l.saved] : [])].map(todoSeen) } }
        : todoOp(g.eventId, id, { drafts: [], originalIds: [id], eventDate: g.date }),
      run: () => takeOut(g, [id], alone),
      restore: () => {
        k.hidden.delete(id);
        emit();
        todosChanged();
      },
    });
  }, []);

  const removeNow = useCallback((ids: string[]) => {
    const g = gig.current;
    const k = kept(g.eventId);
    ids.forEach((id) => k.hidden.add(id));
    emit();
    const held = ids.map((id) => hold(todoOp(g.eventId, id, { drafts: [], originalIds: [id], eventDate: g.date })));
    void takeOut(g, ids).finally(() => held.forEach((h) => h?.done())).then(({ error: e }) => {
      if (!e) return;
      ids.forEach((id) => k.hidden.delete(id));
      emit();
      showAppToast(userMessage(e, t('Not saved')), 'error');
    });
  }, []);

  return { tasks, loading, loaded, savedAt, error, reload, add, change, toggle, remove, removeNow, retry, discard };
}
