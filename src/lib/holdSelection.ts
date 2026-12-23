/**
 * Holding a chat message opens our sheet, and iOS starts its own text selection
 * a moment later, on whatever is under the finger by then: words of the sheet,
 * with its "Copy / Look Up / Translate" bar over Report (iPad, Dec 23). From
 * finger down until just after the lift nothing on the page can be selected but
 * text fields (`.bw-holding`, index.css).
 */
export const HOLDING_CLASS = 'bw-holding';
/** iOS decides about its selection a little after the lift. */
export const HOLDING_TAIL_MS = 400;
/** A lift nobody told us of: the page is never left like this. */
export const HOLDING_MAX_MS = 10_000;

let stop: (() => void) | null = null;

/** A finger (`pointerId`) went down. The one returned takes the page back at once (`now`) or just after the lift. */
export function holdSelection(pointerId?: number): (now?: boolean) => void {
  stop?.();
  const root = document.documentElement;
  root.classList.add(HOLDING_CLASS);
  let timer = setTimeout(() => off(), HOLDING_MAX_MS);
  const lifted = () => {
    clearTimeout(timer);
    timer = setTimeout(() => off(), HOLDING_TAIL_MS);
  };
  // Another finger, or a palm, lifting is not this one.
  const up = (e: PointerEvent) => { if (pointerId === undefined || e.pointerId === pointerId) lifted(); };
  const hidden = () => off();
  // On the window: the message held may be gone when the finger lifts.
  const off = () => {
    clearTimeout(timer);
    window.removeEventListener('pointerup', up, true);
    window.removeEventListener('pointercancel', up, true);
    window.removeEventListener('blur', hidden);
    document.removeEventListener('visibilitychange', hidden);
    if (stop !== off) return;
    stop = null;
    root.classList.remove(HOLDING_CLASS);
  };
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
  window.addEventListener('blur', hidden);
  document.addEventListener('visibilitychange', hidden);
  stop = off;
  return (now) => {
    if (stop !== off) return;
    if (now) off();
    else lifted();
  };
}
