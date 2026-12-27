import React from 'react';
import { watchSize } from '@/lib/watchSize';
import { installWholeWords } from '@/lib/wholeWords';

/**
 * The phone's text size (Android's font size setting) enlarges the app's words,
 * not its boxes, and no media query tells. A word of a known size, out of sight,
 * is measured instead. From 130% on the body carries `bw-large-text` and
 * `--bw-text-scale`; src/styles/large-text.css lays out from there.
 * Below that nothing is set: the page is exactly as drawn.
 *
 * A browser's own text setting is another thing: the root's size (rem) grows, so the spaces and the round
 * buttons, and a title's line gets narrower with its words as they were ("ANGEBO / T" at 320 in German).
 * Nothing is laid out again there; titles keep their words whole.
 */
const PROBE_PX = 20;
const LARGE = 1.25;
/** The root's size when nobody changed it. */
const ROOT_PX = 16;

const listeners = new Set<() => void>();
const heard = (tell: () => void) => (listeners.add(tell), () => void listeners.delete(tell));
let now = 1;
/** How much larger than laid out the words are drawn: 1.15 at 115%, before anything is laid out differently too. */
export const useTextScale = () => React.useSyncExternalStore(heard, () => now, () => 1);
const isLarge = () => document.body.classList.contains('bw-large-text');
/** Whether the phone's text is enlarged (130% or more), for a layout that css alone can't change. */
export const useLargeText = () =>
  React.useSyncExternalStore(heard, isLarge, () => false);

/** How much a page's name grows in the bar at the top, large in the page already: the bar has the room of the buttons beside it. */
const BAR = 1.28;
/** The sizes of a name in the bar at the top. */
export function useBarSizes(sizes: readonly number[]): readonly number[] {
  const large = useLargeText();
  const scale = useTextScale();
  return large ? sizes.map((s) => Math.round((s * Math.min(scale, BAR) * 100) / scale) / 100) : sizes;
}

export function installTextScale(): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {};
  const probe = document.createElement('span');
  probe.setAttribute('aria-hidden', 'true');
  probe.textContent = 'M';
  probe.style.cssText = `position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;font-size:${PROBE_PX}px;line-height:1`;
  // As wide as the root's size, to be told when it changes.
  const root = document.createElement('span');
  root.setAttribute('aria-hidden', 'true');
  root.style.cssText = 'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;width:1rem;height:1px';
  document.body.append(probe, root);
  let stopWords: (() => void) | undefined;
  let was = '';
  const tell = () => {
    const scale = Math.round((probe.offsetHeight / PROBE_PX) * 100) / 100;
    const large = scale >= LARGE;
    const whole = large || parseFloat(getComputedStyle(document.documentElement).fontSize) >= ROOT_PX * LARGE;
    if (`${scale}|${whole}` === was) return;
    was = `${scale}|${whole}`;
    if (scale !== now) {
      now = scale;
      document.body.classList.toggle('bw-large-text', large);
      if (large) document.body.style.setProperty('--bw-text-scale', String(scale));
      else document.body.style.removeProperty('--bw-text-scale');
      listeners.forEach((l) => l());
    }
    stopWords?.();
    // Every word whole (a browser's own text setting: the titles'); at the normal size it doesn't run.
    stopWords = whole ? installWholeWords(scale, { values: large }) : undefined;
  };
  const stop = watchSize([probe, root], tell);
  return () => {
    stop();
    stopWords?.();
    now = 1;
    probe.remove();
    root.remove();
  };
}

/** Letters of the longest word: large-text.css keeps it on one line. */
export const longestWord = (text: string) => Math.max(1, ...text.split(/[\s-]+/).map((w) => [...w].length));
