import { useCallback, useRef } from 'react';
import { watchSize } from '@/lib/watchSize';

/** The bars at the bottom of the pages on screen, the last one opened on top. */
const bars: { el: HTMLElement; space: number; whole?: boolean }[] = [];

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

/** Room for a message of a few lines, in large text too. */
const MESSAGE_ROOM = 168;
/** A sheet whose controls are at its top: over the whole of it, or with no room there over its bar `el`. In a card in the middle of a tablet it covers nothing. */
function spaceOfSheet(el: HTMLElement): number {
  const box = el.closest('[role="dialog"]')?.getBoundingClientRect();
  if (!box || window.innerHeight - box.bottom >= MESSAGE_ROOM) return 0;
  return box.top >= MESSAGE_ROOM ? Math.ceil(window.innerHeight - box.top) : spaceOf(el);
}
const measured = (el: HTMLElement, whole?: boolean) => (whole ? spaceOfSheet(el) : spaceOf(el));

/** Measured again: a page that has slid in (a transform ending resizes nothing). */
export function measureToastClear(): void {
  for (const bar of bars) bar.space = measured(bar.el, bar.whole);
  publish();
}

/**
 * Ref for a bar pinned to the bottom of a page: while it is there, the app's messages show
 * above it (`--bw-answer-bar-h`, styles/index.css). Before, "Saved on this device" lay over
 * "Change your answer" (Dec 20 feedback 115, 298), and an error, which stays until it is closed,
 * over Accept / Decline (271). `whole`: the bar of a sheet, all of which stays clear.
 */
export function useToastClear(whole?: boolean): (el: HTMLElement | null) => void {
  const stop = useRef<(() => void) | null>(null);
  return useCallback((el: HTMLElement | null) => {
    stop.current?.();
    stop.current = null;
    if (!el) return;
    const bar = { el, space: measured(el, whole), whole };
    bars.push(bar);
    publish();
    const measure = () => {
      bar.space = measured(el, whole);
      publish();
    };
    // The page slides in, and a pose change settles after the resize: measure again at rest.
    let late = window.setTimeout(measure, 400);
    const onResize = () => {
      measure();
      window.clearTimeout(late);
      late = window.setTimeout(measure, 400);
    };
    // The page around it growing moves the bar down to the edge.
    const unwatch = watchSize([el, el.parentElement, ...(whole ? [el.closest<HTMLElement>('[role="dialog"]')] : [])], measure);
    window.addEventListener('resize', onResize);
    // A bar that slides in (a song's menu) is still off the screen when first read, and on a slow phone at the second
    // look too: a delete's Undo then lay over Play for as long as it was there.
    el.addEventListener('transitionend', measure);
    stop.current = () => {
      unwatch();
      window.clearTimeout(late);
      window.removeEventListener('resize', onResize);
      el.removeEventListener('transitionend', measure);
      bars.splice(bars.indexOf(bar), 1);
      publish();
    };
  }, [whole]);
}
