import { flushSync } from 'react-dom';

/** What is to be told in the coming frame: everyone together, drawn once. */
let due: Set<() => void> | null = null;
function nextFrame(tell: () => void) {
  if (due) {
    due.add(tell);
    return;
  }
  due = new Set([tell]);
  requestAnimationFrame(() => {
    const now = due!;
    due = null;
    // Drawn within this frame: left to React it would be on the page a frame later.
    flushSync(() => {
      for (const t of now) {
        try {
          t();
        } catch (e) {
          setTimeout(() => {
            throw e;
          });
        }
      }
    });
  });
}

const drawn = (el: Element) => `${(el as HTMLElement).offsetWidth}x${(el as HTMLElement).offsetHeight}`;

/**
 * Tells when a box changes size: once at once (so nothing is painted before it is measured), then in the
 * frame after each change, and only when the numbers are other ones.
 *
 * Never inside the observer's own call: what is told there often changes a size that is watched too, in the
 * same frame, and the browser reports "ResizeObserver loop completed with undelivered notifications".
 *
 *   useLayoutEffect(() => watchSize(ref.current, () => setWidth(ref.current!.clientWidth)), []);
 */
export function watchSize(what: Element | null | undefined | readonly (Element | null | undefined)[], tell: () => void): () => void {
  const els = (Array.isArray(what) ? what : [what]).filter((el): el is Element => !!el);
  if (!els.length) return () => {};
  tell();
  if (typeof ResizeObserver === 'undefined') return () => {};
  let on = true;
  const once = () => {
    if (on) tell();
  };
  // As read just now: the observer says each size once more when it starts, and that is no news.
  const start = new Map(els.map((el) => [el, drawn(el)]));
  const last = new Map<Element, string>();
  const seen = new ResizeObserver((entries) => {
    let news = !entries?.length;
    for (const { target, contentRect: r } of entries ?? []) {
      const is = r ? `${r.width}x${r.height}` : '';
      const was = last.get(target);
      last.set(target, is);
      if (was === undefined ? drawn(target) !== start.get(target) : was !== is) news = true;
    }
    if (news) nextFrame(once);
  });
  els.forEach((el) => seen.observe(el));
  return () => {
    on = false;
    seen.disconnect();
  };
}
