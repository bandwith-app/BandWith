/**
 * Practice's count-in on this device (case 48, 12-20): how many bars
 * (off, 1, 2; none chosen: the song's own) and whether it sounds and
 * vibrates. Chosen in the count-in strip itself, kept per device. Sound is
 * on by default: practising alone, the count is heard (Live's count-in, for
 * the stage, stays silent unless chosen: countInPrefs.ts).
 */
import { useSyncExternalStore } from 'react';

export interface PracticeCountInPrefs {
  /** 0: no count-in (the song starts at once); null: the song's count_in_bars. */
  bars: 0 | 1 | 2 | null;
  sound: boolean;
  vibrate: boolean;
}

export const PRACTICE_COUNTIN_KEY = 'bw.practice.countin';
export const PRACTICE_COUNTIN_DEFAULT: PracticeCountInPrefs = { bars: null, sound: true, vibrate: false };

let cached: PracticeCountInPrefs | null = null;
const listeners = new Set<() => void>();

export function parsePracticeCountIn(raw: string | null | undefined): PracticeCountInPrefs {
  try {
    const p = raw ? (JSON.parse(raw) as Partial<PracticeCountInPrefs>) : {};
    return {
      bars: p.bars === 0 || p.bars === 1 || p.bars === 2 ? p.bars : null,
      sound: p.sound !== false,
      vibrate: p.vibrate === true,
    };
  } catch {
    return { ...PRACTICE_COUNTIN_DEFAULT };
  }
}

export function getPracticeCountIn(): PracticeCountInPrefs {
  if (cached) return cached;
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(PRACTICE_COUNTIN_KEY);
  } catch {
    /* private mode */
  }
  cached = parsePracticeCountIn(raw);
  return cached;
}

export function setPracticeCountIn(next: Partial<PracticeCountInPrefs>): void {
  cached = { ...getPracticeCountIn(), ...next };
  try {
    localStorage.setItem(PRACTICE_COUNTIN_KEY, JSON.stringify(cached));
  } catch {
    /* kept for this session */
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const usePracticeCountIn = (): PracticeCountInPrefs => useSyncExternalStore(subscribe, getPracticeCountIn, getPracticeCountIn);

/** The bars counted: the choice on this device, else the song's (1 or 2), else 1. */
export const practiceBars = (prefs: PracticeCountInPrefs, songBars: number | null | undefined): 0 | 1 | 2 =>
  prefs.bars ?? (songBars === 2 ? 2 : 1);

/** Test hook. */
export const __resetPracticeCountIn = () => {
  cached = null;
};
