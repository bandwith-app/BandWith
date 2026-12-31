import { useEffect, useRef } from 'react';

/**
 * Nested screens that handle the system Back (Android back button / gesture)
 * themselves: e.g. a Settings sub-section goes back to the section list
 * instead of closing Settings.
 *
 * The app-level back handler asks the most recently registered handler first;
 * a handler returns true when it consumed the back press.
 */
type BackHandler = () => boolean;

// Each handler with its registration number. Numbers only grow, so a floor
// taken when a page opened still means "registered since" after handlers
// beneath it went away (review M2: an index shifted with every removal).
const stack: Array<{ n: number; run: BackHandler; always?: boolean }> = [];
let registered = 0;

/**
 * Runs the topmost handler. True if a screen handled the back press.
 * `floor`: only handlers registered since that mark are asked (the screens
 * of the page in front, not of a page hidden beneath it, 29).
 */
export const handleBackFromStack = (floor = 0): boolean => {
  for (let i = stack.length - 1; i >= 0; i--) {
    // Beneath the page in front: only a layer that is always in front (the tour).
    if (stack[i].n < floor && !stack[i].always) continue;
    if (stack[i].run()) return true;
  }
  return false;
};

/** The mark of the next handler to register: the floor of a page about to open. */
export const backDepth = (): number => registered;

/** A mark of its own, for what is mounted and registers nothing here (a form's guard): the floor of the next page is past it. */
export const takeBackMark = (): number => registered++;

/**
 * Registers `onBack` while `active` is true. Return true from it when it handled
 * the press (return false to let the next screen / the app handle it).
 */
export const useSystemBack = (
  active: boolean,
  onBack: () => boolean | void,
  /** `always`: a layer drawn over every page (the guided tour), asked whatever opened after it. */
  opts?: { always?: boolean },
) => {
  const always = !!opts?.always;
  const ref = useRef(onBack);
  ref.current = onBack;
  useEffect(() => {
    if (!active) return;
    const handler = { n: registered++, run: () => ref.current() !== false, always };
    stack.push(handler);
    return () => {
      const i = stack.lastIndexOf(handler);
      if (i >= 0) stack.splice(i, 1);
    };
  }, [active, always]);
};

/**
 * Where a back request comes from:
 * - `native`: Android Back (may switch tab and, on Home, exit the app);
 * - `web`: the browser's Back in the web build (may switch tab, never exits);
 * - `key`: the Escape key (only closes layers).
 */
export type BackMode = 'native' | 'web' | 'key';

type AppBack = (mode: BackMode) => boolean;
let appBack: AppBack | null = null;

/**
 * The signed-in app's own back chain (its screens and overlays), asked
 * instead of the bare stack while it is mounted (it asks the stack first).
 * Returns the unregister function.
 */
export const setAppBack = (fn: AppBack) => {
  appBack = fn;
  return () => {
    if (appBack === fn) appBack = null;
  };
};

/**
 * While BandWith is locked in Live (lib/liveLock.ts) Back is asked here first, and never reaches the app's own chain
 * (which could switch tab, or leave). Returns the unregister function.
 */
let lockBack: (() => boolean) | null = null;
export const setLockBack = (fn: () => boolean) => {
  lockBack = fn;
  return () => {
    if (lockBack === fn) lockBack = null;
  };
};

/** True: the lock took this Back. Asked before any chain (lib/useBackWiring.ts too). */
export const runLockBack = (): boolean => !!lockBack?.();

/** One back request: the app chain when the app is mounted, else the stack. */
export const runBack = (mode: BackMode): boolean => runLockBack() || (appBack ? appBack(mode) : handleBackFromStack());

/** Escape typed in a field belongs to the field (clearing it, closing a picker). */
export function isEditableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  const tag = el.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || el.isContentEditable === true;
}

/**
 * Escape closes the top layer, like Android Back, through the same chain
 * (iPad with a hardware keyboard, desktop web). Fields and menus that use
 * Escape themselves call preventDefault and are left alone. One listener for
 * the whole app, so two stacked sheets never both close on one press.
 *
 * In a field with words in it, or on a page, the first press only leaves the field: a draft is never closed by it,
 * and the next one closes. In a sheet that opened with the cursor in an empty field there is nothing to keep: it
 * closes at once ("Add to-do" could not be closed from the keyboard at all, walk 12).
 */
/** Boxes, switches and sliders: nothing is typed there. */
const NOT_TYPED = ['checkbox', 'radio', 'button', 'submit', 'range', 'file', 'color'];
export const onEscapeKey = (e: KeyboardEvent) => {
  if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return;
  const field = e.target as HTMLInputElement;
  if (isEditableTarget(field) && !NOT_TYPED.includes(field.type)) {
    const empty = field.isContentEditable ? !field.textContent?.trim() : field.value === '';
    if (!empty || !field.closest('.bw-sheet, [role="dialog"]')) return field.blur();
  }
  if (runBack('key')) e.preventDefault();
};

// Registered once, before any screen's own listeners; it calls the latest
// module's handler (dev hot reload replaces it).
type EscapeHost = Window & { __bwEscapeBack?: (e: KeyboardEvent) => void };
if (typeof window !== 'undefined') {
  const w = window as EscapeHost;
  if (!w.__bwEscapeBack) window.addEventListener('keydown', (e) => w.__bwEscapeBack?.(e));
  w.__bwEscapeBack = onEscapeKey;
}
