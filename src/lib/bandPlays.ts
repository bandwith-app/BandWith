/**
 * The band plays in Live now: a count, a song that runs, a track, on this device or on the leader's. (soundNow() in
 * liveMode.ts says only what this device plays outside Live.) What the app does by itself waits for the end of it.
 */
import { useEffect } from 'react';
import type { CountInState } from './countIn';
import type { PlayheadState } from './playhead';
import { soundNow } from './liveMode';

const SEC = 1000;
/** A song with no length, and one the leader holds on a part: about as long as one lasts. Nobody has to press Stop. */
const SONG_MS = 6 * 60 * SEC;
const HELD_MS = 15 * 60 * SEC;
/** Two bars at the slowest, with what comes before them. */
const COUNT_MS = 30 * SEC;
/** Fermatas and a last chord. */
const TAIL_MS = 30 * SEC;

/** Until when, on this device's clock (0: it doesn't). `offset`: their clock minus mine. */
export function playsUntil(o: {
  track: boolean;
  count: { state: CountInState | null; offset: number };
  playhead: { state: PlayheadState | null; offset: number };
  /** The song's length, in seconds. */
  seconds: number | null | undefined;
}): number {
  if (o.track) return Infinity;
  const c = o.count.state;
  const p = o.playhead.state;
  const count = c?.on ? c.startAt - o.count.offset + COUNT_MS : 0;
  const song = p?.on ? p.startAt - o.playhead.offset + (p.hold ? HELD_MS : o.seconds ? (o.seconds * SEC) / (p.speed || 1) + TAIL_MS : SONG_MS) : 0;
  return Math.max(count, song);
}

let until = 0;
/** Said by the page Live is on. */
export function useBandPlays(ends: number): void {
  useEffect(() => {
    if (!ends) return;
    until = ends;
    return () => void (until = 0);
  }, [ends]);
}

/** A count, a song or a track, in Live or anywhere in the app. */
export const musicNow = (now = Date.now()): boolean => now < until || soundNow();
