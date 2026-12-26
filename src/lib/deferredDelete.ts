/**
 * U2.5 · Undo instead of "Are you sure?" (plan §6g, option A, no migration).
 *
 * The row leaves the screen at once; the real delete runs when the 10 s are
 * up. Undo cancels the timer: nothing was deleted, so nothing to restore on
 * the server and every cascade (setlist_songs, kit items…) stays intact.
 *
 * Waiting deletes run straight away when their screen closes, the app goes to
 * the background, on logout and on a band switch (`flushDeletes`). If the real
 * delete is refused the row comes back and the failure is kept for the toast to
 * say so: an item is never lost silently.
 *
 * With `keep`, it is on this device from the tap (heldWrites.ts): the app closed
 * meanwhile, or no signal, it goes later by itself, over the item as it was on
 * screen only; undone, it is never sent.
 */
import { accountEpoch, onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { useSyncExternalStore } from 'react';
import { showAppToast } from '@/lib/appToast';
import { hold, type Held, type ToHold } from '@/lib/heldWrites';
import { t } from '@/lib/i18n';
import { isNoAnswer, isOfflineError, isServerUnreachable } from '@/lib/offline/networkErrors';

export const UNDO_MS = 10_000;

export interface DeferredDelete {
  /** One delete per key ("song:<id>"): scheduling it again is ignored. */
  key: string;
  /** What the toast names: "Deleted “Paper Boats”". */
  label: string;
  /** The toast's own words instead ("Note deleted"). */
  message?: string;
  /** The real delete. `later`: not sent, no signal: what is kept goes by itself, and it was said. */
  run: () => Promise<{ error: Error | null; later?: boolean }>;
  /** Puts the row back on screen (Undo, or the delete failed). */
  restore: () => void;
  /** No toast while it waits: its own row offers Undo (an answer given on a row, lib/rowAnswer). */
  quiet?: boolean;
  /** The same as `run`, in words this device can keep: for the app closed before it ran. */
  keep?: ToHold;
}

export interface PendingDelete {
  key: string;
  label: string;
  message?: string;
  /** Date.now() when the real delete runs. */
  dueAt: number;
}

export interface DeleteFailure {
  key: string;
  label: string;
  /** Why, for `userMessage`: never shown as it is (316). */
  error: Error;
}

interface Entry extends DeferredDelete {
  held: Held | null;
  dueAt: number;
  timer: ReturnType<typeof setTimeout>;
}

const entries = new Map<string, Entry>();
/** Asked of the server, no answer yet. */
const asking = new Set<string>();
let failure: DeleteFailure | null = null;
let snapshot: { pending: PendingDelete[]; failure: DeleteFailure | null } = { pending: [], failure: null };
const listeners = new Set<() => void>();

function emit() {
  snapshot = {
    pending: [...entries.values()].filter((e) => !e.quiet).map(({ key, label, message, dueAt }) => ({ key, label, dueAt, ...(message ? { message } : {}) })),
    failure,
  };
  listeners.forEach((l) => l());
}

async function commit(key: string): Promise<void> {
  const entry = entries.get(key);
  if (!entry) return;
  clearTimeout(entry.timer);
  entries.delete(key);
  asking.add(key);
  emit();
  let error: Error | null;
  let later: boolean | undefined;
  const asked = accountEpoch();
  try {
    ({ error, later } = await entry.run());
  } catch (e) {
    error = e instanceof Error ? e : new Error(String(e));
  }
  asking.delete(key);
  if (entry.held && (later || (error && entry.keep?.kind === 'delete' && noSignal(error)))) {
    entry.held.letGo();
    if (!later && asked === accountEpoch()) showAppToast(t('{title} is deleted when you’re back online.', { title: entry.label }), 'info');
    return;
  }
  entry.held?.done();
  if (!error) return;
  try {
    entry.restore();
  } catch {
    // Its screen has gone: the row reappears on the next load (it was never deleted).
  }
  // Its account left meanwhile: what failed is not the next one's to read.
  if (asked !== accountEpoch()) return;
  failure = { key: entry.key, label: entry.label, error };
  emit();
}

const noSignal = (error: unknown): boolean => isOfflineError(error) || isNoAnswer(error) || isServerUnreachable(error);

/** Hides nothing itself: the caller has taken the row off screen already. */
export function scheduleDelete(d: DeferredDelete): void {
  if (entries.has(d.key)) return;
  const dueAt = Date.now() + UNDO_MS;
  const timer = setTimeout(() => void commit(d.key), UNDO_MS);
  entries.set(d.key, { ...d, dueAt, timer, held: d.keep ? hold(d.keep, UNDO_MS) : null });
  emit();
}

/** Undo: true when it was still waiting (the row is put back). */
export function undoDelete(key: string): boolean {
  const entry = entries.get(key);
  if (!entry) return false;
  clearTimeout(entry.timer);
  entries.delete(key);
  entry.held?.done();
  entry.restore();
  emit();
  return true;
}

/** Runs one waiting delete now (its page is being opened). */
export const flushDelete = (key: string): Promise<void> => commit(key);

/** Runs every waiting delete now (screen closed, background, logout, band switch). */
export function flushDeletes(): Promise<void> {
  return Promise.all([...entries.keys()].map((k) => commit(k))).then(() => undefined);
}

/**
 * The account left with deletes still waiting (its session ended by itself; the
 * sign-out button runs them first): never run as somebody else, and nothing
 * keeps their items hidden. What is kept (`keep`) goes when that account is in again.
 */
onDeviceAccountLeaves(() => {
  const waiting = [...entries.values()];
  waiting.forEach((e) => e.held?.letGo());
  resetDeferredDeletes();
  waiting.forEach((e) => {
    try {
      e.restore();
    } catch {
      // Its screen has gone.
    }
  });
});

export function pendingDeletes(): PendingDelete[] {
  return snapshot.pending;
}

export function deleteFailure(): DeleteFailure | null {
  return snapshot.failure;
}

export function dismissDeleteFailure(): void {
  if (!failure) return;
  failure = null;
  emit();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Outside React: a delete started waiting, ran or was undone. */
export const onDeletesChange = subscribe;

/** The pending deletes and the last failure, for the toast. */
export function useDeferredDeletes() {
  return useSyncExternalStore(subscribe, () => snapshot, () => snapshot);
}

/** Off the screen and not deleted yet: its Undo is still offered, or the server hasn't answered. */
export const isDeleting = (key: string): boolean => entries.has(key) || asking.has(key);

/**
 * Flushes when the app goes to the background or the page goes away
 * (a WebView backgrounded by iOS or Android fires visibilitychange too).
 */
export function installDeleteFlush(): () => void {
  if (typeof document === 'undefined') return () => {};
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') void flushDeletes();
  };
  const onPageHide = () => void flushDeletes();
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onPageHide);
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', onPageHide);
  };
}

/** Forgets everything without running it. */
export function resetDeferredDeletes(): void {
  entries.forEach((e) => clearTimeout(e.timer));
  entries.clear();
  failure = null;
  emit();
}
