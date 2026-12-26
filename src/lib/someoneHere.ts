/**
 * Is somebody at this device? The screen stays on while the app is in front (keepAwake.ts), so a page on screen says
 * nothing: what counts is the last touch. A touch is a finger, a mouse that moves, a key, typing, a wheel; bringing the
 * app back to the front is one too, as is a notification tapped (noteTouch). A list that scrolls by itself is not:
 * that is why 'scroll' isn't listened to, only what a hand does to scroll.
 */
const HANDS = ['pointerdown', 'touchmove', 'wheel', 'keydown', 'input'] as const;

let last = 0;
let watching = false;
/** Where the mouse was: a browser says "moved" under a still mouse too, when the page moves. */
let mouse = '';
const listeners = new Set<() => void>();

export const noteTouch = (): void => {
  last = Date.now();
  [...listeners].forEach((l) => l());
};
/** When, ms; 0: not since the app opened. */
export const lastTouch = (): number => last;
export const touchedWithin = (ms: number): boolean => last > 0 && Date.now() - last < ms;

export const isInFront = (): boolean => typeof document === 'undefined' || document.visibilityState !== 'hidden';

/** From the start of the app (main.tsx): the tap that opens a page comes before the page's own code. */
export function watchTouches(): void {
  if (watching || typeof window === 'undefined') return;
  watching = true;
  for (const what of HANDS) window.addEventListener(what, noteTouch, { capture: true, passive: true });
  window.addEventListener('pointermove', (e) => {
    const at = `${e.screenX}:${e.screenY}`;
    const moved = !!mouse && at !== mouse;
    mouse = at;
    if (moved) noteTouch();
  }, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => {
    if (isInFront()) noteTouch();
  });
}

export function onTouch(listener: () => void): () => void {
  watchTouches();
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
