/** Tap tempo. (The tempo of a recording: tempoFinder/listen.ts.) */

export const MIN_BPM = 40;
export const MAX_BPM = 240;

/** Taps more than this apart start a new count. */
const TAP_RESET_MS = 2000;
const TAPS_KEPT = 8;

/** Tap tempo: give it the times of the taps (ms), get the BPM (or null below 2 taps). */
export function tapBpm(taps: number[]): number | null {
  const recent: number[] = [];
  for (let i = taps.length - 1; i >= 0 && recent.length < TAPS_KEPT; i--) {
    if (recent.length && recent[0] - taps[i] > TAP_RESET_MS) break;
    recent.unshift(taps[i]);
  }
  if (recent.length < 2) return null;
  const gaps = recent.slice(1).map((t, i) => t - recent[i]);
  // Median gap: one late tap doesn't drag the tempo.
  const sorted = [...gaps].sort((a, b) => a - b);
  const mid = sorted[Math.floor(sorted.length / 2)];
  const bpm = Math.round(60000 / mid);
  return bpm >= MIN_BPM && bpm <= MAX_BPM ? bpm : null;
}

/** Keeps only the taps that still count (same rules as tapBpm). */
export const keepTaps = (taps: number[], now: number) => {
  const last = taps[taps.length - 1];
  return last != null && now - last > TAP_RESET_MS ? [now] : [...taps.slice(-(TAPS_KEPT - 1)), now];
};
