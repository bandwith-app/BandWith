import { useLayoutEffect, useSyncExternalStore } from 'react';

/**
 * The band's uploaded pages (a PDF or a picture) that are drawn on the screen now. They stay in the key
 * they are printed in, so whoever says the key above them asks here: not the view picked, which can be
 * a digital score, a link that opens outside, or a file that isn't on this device.
 */
const drawn = new Map<string, number>();
const listeners = new Set<() => void>();
const change = (score: string, by: 1 | -1) => {
  const n = (drawn.get(score) ?? 0) + by;
  if (n > 0) drawn.set(score, n);
  else drawn.delete(score);
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** In the view that draws them. Before paint: the line above never comes a moment later. */
export function useDrawsPages(score: string, draws: boolean) {
  useLayoutEffect(() => {
    if (!draws) return;
    change(score, 1);
    return () => change(score, -1);
  }, [score, draws]);
}

export const usePagesShown = (score: string | null | undefined) => useSyncExternalStore(subscribe, () => !!score && drawn.has(score), () => false);

/** The pages that can be written on: drawn by the app one by one, not a file shown by the browser. */
const onPaper = (score: string) => `written on ${score}`;
export const useWritesOnPages = (score: string, writes: boolean) => useDrawsPages(onPaper(score), writes);
export const usePagesWritable = (score: string | null | undefined) => usePagesShown(score ? onPaper(score) : null);
