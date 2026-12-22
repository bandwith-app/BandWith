import { useEffect, useRef } from 'react';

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

/** Adds a guard; returns the function that removes it. */
export function registerUnsavedGuard(guard: Guard): () => void {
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
 */
export function runGuarded(action: () => void, onCancel?: () => void): void {
  runFrom([...guards].reverse(), 0, action, onCancel ?? (() => {}));
}

// Newest first; once a guard lets go (Save or Discard), the older ones still
// with changes ask in turn (a dirty sheet over a dirty page asks for both).
function runFrom(list: Guard[], start: number, action: () => void, cancel: () => void): void {
  for (let i = start; i < list.length; i++) {
    const guard = list[i];
    if (!guards.has(guard)) continue;
    if (guard(() => runFrom(list, i + 1, action, cancel), cancel)) return;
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
 */
export function useUnsavedGuard(dirty: boolean, ask: (proceed: () => void, cancel: () => void) => void): void {
  const askRef = useRef(ask);
  askRef.current = ask;
  useEffect(() => {
    if (!dirty) return;
    return registerUnsavedGuard((proceed, cancel) => {
      askRef.current(proceed, cancel);
      return true;
    });
  }, [dirty]);
}
