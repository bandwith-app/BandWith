import { useSyncExternalStore } from 'react';
import { usePagesWritable } from './pagesShown';

/**
 * How this person reads a PDF or photos, wherever they are drawn (the song's page, Practice, Live):
 * - the size of a song's pages, 1 (as wide as the screen) to 3: two fingers, or "Page size". It lasts
 *   while they are on the screen;
 * - "Dark pages", white on black, for the stage: a choice of this device, for every song.
 */
export const PAGE_SIZE = { min: 1, max: 3, step: 0.25 };
const DARK_KEY = 'bw-song-dark-pages';

const sizes = new Map<string, number>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

export const pageSizeOf = (score: string | null | undefined): number => (score ? (sizes.get(score) ?? 1) : 1);
export const usePageSize = (score: string | null | undefined): number => useSyncExternalStore(subscribe, () => pageSizeOf(score), () => 1);
export function setPageSize(score: string, size: number): void {
  const next = Math.max(PAGE_SIZE.min, Math.min(PAGE_SIZE.max, size));
  if (next === pageSizeOf(score)) return;
  if (next === 1) sizes.delete(score);
  else sizes.set(score, next);
  tell();
}
/** One step larger or smaller, on the quarters: 137% goes to 150%, or back to 125%. */
export const stepPageSize = (score: string, d: 1 | -1): void => {
  const at = pageSizeOf(score) / PAGE_SIZE.step;
  setPageSize(score, (d > 0 ? Math.floor(at + 1.001) : Math.ceil(at - 1.001)) * PAGE_SIZE.step);
};

interface Sizes { min: boolean; max: boolean; step: (d: 1 | -1) => void }
/** What "smaller" and "bigger" do on what is read: its letters, or the pages of a PDF or photos, whose letters are the paper's (`paper`: its file). */
export function useReadSize(song: { score?: string | null; digital?: unknown } | null | undefined, view: string | null, text: Sizes): Sizes & { paper: string | null } {
  const file = view === 'score' && !song?.digital ? (song?.score ?? null) : null;
  const paper = usePagesWritable(file) ? file : null;
  const size = usePageSize(paper);
  return paper ? { paper, min: size <= PAGE_SIZE.min, max: size >= PAGE_SIZE.max, step: (d) => stepPageSize(paper, d) } : { paper, min: text.min, max: text.max, step: text.step };
}

let dark: boolean | null = null;
const darkPages = (): boolean => {
  if (dark === null) {
    try {
      dark = localStorage.getItem(DARK_KEY) === 'on';
    } catch {
      dark = false;
    }
  }
  return dark;
};
export const useDarkPages = (): boolean => useSyncExternalStore(subscribe, darkPages, () => false);
export function keepDarkPages(on: boolean): void {
  dark = on;
  try {
    if (on) localStorage.setItem(DARK_KEY, 'on');
    else localStorage.removeItem(DARK_KEY);
  } catch {
    /* while the app is open */
  }
  tell();
}
/** Test helper. */
export const __resetPageLook = () => {
  sizes.clear();
  dark = null;
  tell();
};
