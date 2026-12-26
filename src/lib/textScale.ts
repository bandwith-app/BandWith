import React from 'react';
import { watchSize } from '@/lib/watchSize';
import { installWholeWords } from '@/lib/wholeWords';

/**
 * The phone's text size (Android's font size setting) enlarges the app's words,
 * not its boxes, and no media query tells. A word of a known size, out of sight,
 * is measured instead. From 130% on the body carries `bw-large-text` and
 * `--bw-text-scale`; src/styles/large-text.css lays out from there.
 * Below that nothing is set: the page is exactly as drawn.
 */
const PROBE_PX = 20;
const LARGE = 1.25;

const listeners = new Set<() => void>();
const isLarge = () => document.body.classList.contains('bw-large-text');
/** Whether the phone's text is enlarged (130% or more), for a layout that css alone can't change. */
export const useLargeText = () =>
  React.useSyncExternalStore((tell) => (listeners.add(tell), () => listeners.delete(tell)), isLarge, () => false);

export function installTextScale(): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {};
  const probe = document.createElement('span');
  probe.setAttribute('aria-hidden', 'true');
  probe.textContent = 'M';
  probe.style.cssText = `position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;font-size:${PROBE_PX}px;line-height:1`;
  document.body.append(probe);
  let stopWords: (() => void) | undefined;
  let was = 1;
  const tell = () => {
    const scale = Math.round((probe.offsetHeight / PROBE_PX) * 100) / 100;
    const large = scale >= LARGE;
    if (large) document.body.style.setProperty('--bw-text-scale', String(scale));
    else document.body.style.removeProperty('--bw-text-scale');
    if (isLarge() !== large) {
      document.body.classList.toggle('bw-large-text', large);
      listeners.forEach((l) => l());
    }
    if (scale === was) return;
    was = scale;
    stopWords?.();
    // Titles keep their words whole; at the normal size it doesn't run.
    stopWords = large ? installWholeWords(scale) : undefined;
  };
  const stop = watchSize(probe, tell);
  return () => {
    stop();
    stopWords?.();
    probe.remove();
  };
}

/** Letters of the longest word: large-text.css keeps it on one line. */
export const longestWord = (text: string) => Math.max(1, ...text.split(/[\s-]+/).map((w) => [...w].length));
