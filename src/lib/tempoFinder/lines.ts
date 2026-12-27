/**
 * Beats to a few straight lines: one tempo for as long as it holds, a new one where the music really
 * changes. A drummer who breathes is not a change; a medley's next song, a slower bridge, a stop are.
 * Pure.
 */
import type { TempoSegment } from '../tempoMap';

/** What a new line costs, against the beats it puts right (ms², summed over the beats). */
const COST = 30 * 900;
/** One beat far off (heard on the wrong sound) counts at most this. */
const FAR_MS = 60;
/** Lines are tried from no further back than this many beats: the longest steady stretch is made of a few of them, joined after. */
const BACK = 400;
/** The song's last tempo is one when it holds for this many beats: a last hit that rings, a little early or late, isn't. */
const HOLDS = 12;

/** The middle of the beats around each one, seen along their own tempo: a beat heard late doesn't bend the line. */
function smooth(t: number[]): number[] {
  return t.map((x, i) => {
    const a = Math.max(0, i - 3);
    const b = Math.min(t.length - 1, i + 3);
    if (b - a < 6) return x;
    const step = (t[b] - t[a]) / (b - a);
    // Across a jump the seven beats are not one tempo: left as they are.
    const off = [];
    for (let k = a; k <= b; k++) off.push(t[k] - t[i] - (k - i) * step);
    off.sort((p, q) => p - q);
    return off[6] - off[0] > 160 ? x : x + off[3];
  });
}

/** Which beats the tempo changes at (their places in `beats`), the first and the last included. */
export function changesAt(beats: number[]): number[] {
  const n = beats.length;
  if (n < 3) return n ? [0, n - 1].slice(0, n) : [];
  const t = smooth(beats);
  const best = new Float64Array(n).fill(Infinity);
  const from = new Int32Array(n);
  best[0] = 0;
  for (let j = 1; j < n; j++) {
    for (let i = Math.max(0, j - BACK); i < j; i++) {
      const base = best[i] + COST;
      if (base >= best[j]) continue;
      const step = (t[j] - t[i]) / (j - i);
      let cost = base;
      for (let k = i + 1; k < j && cost < best[j]; k++) {
        const off = Math.min(FAR_MS, Math.abs(t[k] - t[i] - (k - i) * step));
        cost += off * off;
      }
      if (cost < best[j]) {
        best[j] = cost;
        from[j] = i;
      }
    }
  }
  const out = [n - 1];
  while (out[0] > 0) out.unshift(from[out[0]]);
  return out;
}

/** Those lines as a tempo map's segments. Each lasts a whole number of beats, so the bars stay whole. */
export function segmentsOf(beats: number[]): TempoSegment[] {
  const at = changesAt(beats);
  // At the start they stay: bar 1 may be one of those beats, and every bar after is counted from it (tempoLines says no change).
  while (at.length > 2 && at[at.length - 1] - at[at.length - 2] < HOLDS) at.pop();
  const t = smooth(beats);
  const out: TempoSegment[] = [];
  for (let k = 0; k + 1 < at.length; k++) {
    const bpm = (60000 * (at[k + 1] - at[k])) / (t[at[k + 1]] - t[at[k]]);
    out.push({ at: Math.round(t[at[k]] * 10) / 10, bpm: Math.round(bpm * 1000) / 1000 });
  }
  return out;
}
