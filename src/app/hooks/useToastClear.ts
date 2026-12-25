import { useCallback, useRef } from 'react';

/** The bars at the bottom of the pages on screen, the last one opened on top. */
const bars: { el: HTMLElement; space: number }[] = [];

function publish() {
  const root = document.documentElement;
  const top = bars[bars.length - 1];
  if (top) root.style.setProperty('--bw-answer-bar-h', `${top.space}px`);
  else root.style.removeProperty('--bw-answer-bar-h');
}

/** From the bar's top to the bottom of the screen: on a tablet held upright the tab bar is under it. */
function spaceOf(el: HTMLElement): number {
  const box = el.getBoundingClientRect();
  if (box.height === 0) return 0; // not shown in this pose
  return Math.ceil(Math.min(Math.max(0, window.innerHeight - box.top), window.innerHeight * 0.6));
}

/** Measured again: a page that has slid in (a transform ending resizes nothing). */
export function measureToastClear(): void {
  for (const bar of bars) bar.space = spaceOf(bar.el);
  publish();
}

/**
 * Ref for a bar pinned to the bottom of a page: while it is there, the app's messages show
 * above it (`--bw-answer-bar-h`, styles/index.css). Before, "Saved on this device" lay over
 * "Change your answer" (Dec 20 feedback 115, 298), and an error, which stays until it is closed,
 * over Accept / Decline (271).
 */
export function useToastClear(): (el: HTMLElement | null) => void {
  const stop = useRef<(() => void) | null>(null);
  return useCallback((el: HTMLElement | null) => {
    stop.current?.();
    stop.current = null;
    if (!el) return;
    const bar = { el, space: spaceOf(el) };
    bars.push(bar);
    publish();
    const measure = () => {
      bar.space = spaceOf(el);
      publish();
    };
    // The page slides in, and a pose change settles after the resize: measure again at rest.
    let late = window.setTimeout(measure, 400);
    const onResize = () => {
      measure();
      window.clearTimeout(late);
      late = window.setTimeout(measure, 400);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    // The page around it growing moves the bar down to the edge.
    if (el.parentElement) ro?.observe(el.parentElement);
    window.addEventListener('resize', onResize);
    stop.current = () => {
      ro?.disconnect();
      window.clearTimeout(late);
      window.removeEventListener('resize', onResize);
      bars.splice(bars.indexOf(bar), 1);
      publish();
    };
  }, []);
}
