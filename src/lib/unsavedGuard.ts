import { useEffect, useRef, useState } from 'react';
import { useIsPresent } from 'motion/react';
import { takeBackMark } from '@/lib/backStack';

/**
 * Leaving a form with something typed in it (Dec 20 feedback, cases 19-24,
 * 94-267): the app always asks the same question first, whatever the way
 * out (the sheet's X, a tap outside, a swipe down, system Back, the tab bar,
 * another row in the list, a notification).
 *
 * Each screen with changes registers a guard while it is dirty (normally
 * through `useLeaveGuard`, src/app/components/bw/LeaveGuard.tsx). Every
 * navigation the user starts runs through `runGuarded`: the most recent guard
 * with changes asks (Save / Keep editing / Discard) and runs the navigation
 * only once the user chooses to leave; "Keep editing" runs `cancel`.
 *
 * Seam with the navigation model (b2-nav, Dec 21): the navigation code calls
 * `runGuarded(() => navigate())` for every move the user starts (tabs, rail,
 * list rows that replace the open page, notification and inbox taps, deep
 * links, back-stack pops). Forms never touch navigation; navigation never
 * looks inside forms.
 */
export type Guard = (proceed: () => void, cancel: () => void) => boolean;

const guards = new Set<Guard>();
const kept = new Set<() => void>();
/** Told whenever a leave question is answered "Keep editing": what was waiting for that move is off. */
export function onLeaveCancelled(fn: () => void): () => void {
  kept.add(fn);
  return () => {
    kept.delete(fn);
  };
}
/** When each guard's screen opened (backStack's marks): which page it is on. */
const marks = new WeakMap<Guard, number>();

/** Adds a guard; returns the function that removes it. */
export function registerUnsavedGuard(guard: Guard, mark: number = takeBackMark()): () => void {
  marks.set(guard, mark);
  guards.add(guard);
  return () => {
    guards.delete(guard);
  };
}

/** True while any open screen has changes it would ask about. */
export function hasUnsavedChanges(): boolean {
  return guards.size > 0;
}

/**
 * Runs `action` now, or hands it to the screen with unsaved changes to run
 * after it asks. `onCancel` runs if the user keeps editing.
 *
 * `answered`: for one move that asks twice (before and after it reads something):
 * the same Set in both calls. A form already answered in this move is not asked
 * again: it is still there while it fades out, and the question would leave with
 * it, and the move with the question.
 *
 * `floor`: only the screens opened since that mark are asked: the move closes the page in front, and
 * what is beneath it stays as it is.
 */
export function runGuarded(action: () => void, onCancel?: () => void, answered?: Set<Guard>, floor = 0): void {
  const cancel = () => {
    kept.forEach((fn) => fn());
    onCancel?.();
  };
  runFrom([...guards].reverse().filter((g) => (marks.get(g) ?? 0) >= floor), 0, action, cancel, answered);
}

/**
 * While a move reads something after its first question: anything typed makes the
 * answers given so far void, so a form that stayed open is asked again. Returns the
 * function that stops listening.
 */
export function askAgainIfTyped(answered: Set<Guard>): () => void {
  const typed = () => answered.clear();
  document.addEventListener('input', typed, true);
  return () => document.removeEventListener('input', typed, true);
}

// Newest first; once a guard lets go (Save or Discard), the older ones still
// with changes ask in turn (a dirty sheet over a dirty page asks for both).
function runFrom(list: Guard[], start: number, action: () => void, cancel: () => void, answered?: Set<Guard>): void {
  for (let i = start; i < list.length; i++) {
    const guard = list[i];
    if (!guards.has(guard) || answered?.has(guard)) continue;
    const letGo = () => {
      answered?.add(guard);
      runFrom(list, i + 1, action, cancel, answered);
    };
    if (guard(letGo, cancel)) return;
  }
  action();
}

/**
 * The same question as a promise, for a step that must know the answer
 * before it goes on: true once the user saved or discarded (or there was
 * nothing to ask about), false if they kept editing.
 *
 * Prefer `runGuarded(next)`: four older screens (event setlist draft,
 * setlist editor, rider stage, chord editor) never call `cancel`, so over
 * them this promise stays pending after Keep editing until they move to
 * useLeaveGuard.
 */
export function confirmLeave(): Promise<boolean> {
  return new Promise((resolve) => runGuarded(() => resolve(true), () => resolve(false)));
}

/** While `dirty`, the browser asks before a reload or closing the tab (useLeaveGuard does it by itself). */
export function useAskBeforeUnload(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [dirty]);
}

/**
 * While `dirty`, navigation through `runGuarded` calls `ask(proceed, cancel)`
 * instead of leaving; the screen shows its "Unsaved changes" sheet and calls
 * `proceed` after Save or Discard, `cancel` after Keep editing.
 *
 * A form fading out (saved or discarded, still mounted by its AnimatePresence)
 * asks nothing: its question would leave with it, and the move with the
 * question (a new gig saved in part never opened, #760; 111).
 */
export function useUnsavedGuard(dirty: boolean, ask: (proceed: () => void, cancel: () => void) => void): void {
  const askRef = useRef(ask);
  askRef.current = ask;
  const present = useIsPresent();
  // When the form opened, not when it was first typed in.
  const [mark] = useState(takeBackMark);
  useEffect(() => {
    if (!dirty || !present) return;
    return registerUnsavedGuard((proceed, cancel) => {
      askRef.current(proceed, cancel);
      return true;
    }, mark);
  }, [dirty, present, mark]);
}
