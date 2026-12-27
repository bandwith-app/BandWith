/**
 * Beats to a few straight lines: one tempo for as long as it holds, a new one where the music really
 * changes. A drummer who breathes is not a change; a medley's next song, a slower bridge, a stop are.
 * Pure.
 */
import { TEMPO_MIN_BPM, type TempoSegment } from '../tempoMap';

/** What a new line costs, against the beats it puts right (ms², summed over the beats). */
const COST = 30 * 900;
/** One beat far off (heard on the wrong sound) counts at most this. */
const FAR_MS = 60;
/** Lines are tried from no further back than this many beats: the longest steady stretch is made of a few of them, joined after. */
const BACK = 400;
/** The song's last tempo is one when it holds for this many beats. Fewer are one only when they agree (endingFrom). */
const HOLDS = 12;
/** Fewer beats than this at the end are never a tempo: a last hit that rings, a little early or late. */
const ENDING = 4;
/** The lines of an ending may be this far from a beat, which nobody hears; further, up to FAR_MS, only where the tempo before it was further still. */
const BENDS_MS = 20;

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

/**
 * A short ending from the beat `at` on: its beats leave the tempo before them (`before`, ms a beat) and agree up to the last
 * one, all at one new tempo, or slower and slower. Where its lines begin and end; null: they wobble.
 */
function endingFrom(beats: number[], at: number, before: number): number[] | null {
  const last = beats.length - 1;
  const gaps = beats.slice(at + 1).map((ms, i) => (ms - beats[at + i]) / before);
  const mean = gaps.reduce((a, b) => a + b) / gaps.length;
  if (Math.abs(mean - 1) >= 0.06 && gaps.every((g) => Math.abs(g / mean - 1) < 0.05)) return [at, last];
  if (gaps[gaps.length - 1] < 1.1 || !gaps.every((g, i) => g >= 1.03 && g >= 0.96 * (gaps[i - 1] ?? 0))) return null;
  // A slow-down is followed two beats at a time: one line over it all is a third of a beat off in the middle.
  const lines = [at];
  for (let next = at + 2; last - next >= 2; next += 2) lines.push(next);
  return [...lines, last];
}

/**
 * The lines from `start` to the last beat with a short ending, or null: the tempo up to `held` goes on. They never leave a
 * beat further off than that does, nor far off at all. What is between `held` and the ending (a stop, a tempo of a few beats) may be a line of its own.
 */
function withEnding(beats: number[], start: number, held: number, to: number): number[] | null {
  const step = (a: number, b: number) => (beats[b] - beats[a]) / (b - a);
  const off = (i: number, a: number, b: number) => Math.abs(beats[i] - beats[a] - (i - a) * step(a, b));
  const fits = (lines: number[]) =>
    lines.slice(1).every((b, k) => {
      const a = lines[k];
      if (60_000 / step(a, b) < TEMPO_MIN_BPM) return false;
      for (let i = a + 1; i < b; i++) if (off(i, a, b) > Math.min(FAR_MS, Math.max(BENDS_MS, off(i, start, held)))) return false;
      return true;
    });
  for (let at = Math.max(start + 1, held - 3); at <= to && beats.length - 1 - at >= ENDING; at++) {
    const ending = endingFrom(beats, at, step(start, held));
    if (!ending) continue;
    if (fits([start, ...ending])) return [start, ...ending];
    if (at > held && fits([start, held, ...ending])) return [start, held, ...ending];
  }
  return null;
}

/** Those lines as a tempo map's segments. Each lasts a whole number of beats, so the bars stay whole. */
export function segmentsOf(beats: number[]): TempoSegment[] {
  const at = changesAt(beats);
  const last = beats.length - 1;
  // At the start they stay: bar 1 may be one of those beats, and every bar after is counted from it (tempoLines says no change).
  while (at.length > 2 && at[at.length - 1] - at[at.length - 2] < HOLDS) at.pop();
  // A last line that holds, but not for long, is looked at too: it may be a slow-down, and it starts within a few beats.
  const short = at.length > 2 && at[at.length - 1] === last && last - at[at.length - 2] < 2 * HOLDS;
  const held = at.length - (short ? 2 : 1);
  const lines = at[held] < last ? withEnding(beats, at[held - 1], at[held], short ? at[held] + 3 : last) : null;
  if (lines) at.splice(held - 1, 3, ...lines);
  // A short ending is taken as it was heard: the seven beats around a bend are not one tempo.
  const own = lines ? lines[1] : beats.length;
  const t = smooth(beats).map((ms, i) => (i >= own ? beats[i] : ms));
  const out: TempoSegment[] = [];
  for (let k = 0; k + 1 < at.length; k++) {
    const bpm = (60000 * (at[k + 1] - at[k])) / (t[at[k + 1]] - t[at[k]]);
    out.push({ at: Math.round(t[at[k]] * 10) / 10, bpm: Math.round(bpm * 1000) / 1000 });
  }
  return out;
}

/** A stretch that holds for this many beats says where the beat is; a slip is over in fewer. */
const SURE_BEATS = 16;
/** It takes this many at least: in fewer it is a jump. */
const SLIPS_BEATS = 4;
/** One that holds for this many, and goes straight into the next, leaves no doubt about where the beat is there. */
const LEADS_BEATS = 64;

/**
 * Half a beat lost or won: over a fill or a push the beats move, in a few seconds, onto what falls between them, and then
 * go on exactly as before. No band does that: the tempo before and after is the same, and between them there is half a
 * beat too much or too little. Such stretches are put back on one beat: the one the song was on until there, or, of the
 * two, the one that `sounds` more like it.
 */
export function unslipped(beats: number[], sounds: (beats: number[]) => number): number[] {
  const between = (its: number[]) => its.slice(1).map((b, k) => (b + its[k]) / 2);
  const at = changesAt(beats);
  const parts = at.slice(1).map((to, k) => ({ from: at[k], to, beats: to - at[k], step: (beats[to] - beats[at[k]]) / (to - at[k]) }));
  type Held = (typeof parts)[number] & { side: boolean };
  const chains: Held[][] = [[]];
  parts.forEach((p, k) => {
    if (p.beats < SURE_BEATS) return;
    const chain = chains[chains.length - 1];
    const last = chain[chain.length - 1];
    if (last && Math.abs(last.step / p.step - 1) < 0.003) {
      if (last.to === p.from) return void chain.push({ ...p, side: last.side });
      const more = (beats[p.from] - beats[last.to]) / ((last.step + p.step) / 2) - (p.from - last.to);
      // All at once it may be written so (a bar of 7/8): then both sides of it sound right where they are.
      const written = p.from - last.to < SLIPS_BEATS && [last, p].every((x) => sounds(beats.slice(x.from, x.to + 1)) >= sounds(between(beats.slice(x.from, x.to + 1))));
      if (parts[k - 2]?.to === last.to && Math.abs(Math.abs(more) - 0.5) < 0.1 && !written) return void chain.push({ ...p, side: !last.side });
    }
    chains.push([{ ...p, side: false }]);
  });
  const out: number[] = [];
  let done = 0;
  for (const chain of chains) {
    if (!chain.some((p) => p.side)) continue;
    const [one, other] = [false, true].map((side) => {
      const its: number[] = [];
      for (const p of chain) {
        const own = beats.slice(p.from, p.to + 1);
        const right = p.side === side ? own : between(own);
        // From the last one there, as many as fit.
        const last = its[its.length - 1];
        const n = its.length ? Math.round((right[0] - last) / p.step) : 1;
        for (let k = 1; k < n; k++) its.push(last + ((right[0] - last) * k) / n);
        its.push(...(n ? right : right.slice(1)));
      }
      return its;
    });
    const led = parts.some((p) => p.to === chain[0].from && p.beats >= LEADS_BEATS);
    const right = !led && sounds(other) > sounds(one) ? other : one;
    const next = chain[chain.length - 1].to + 1;
    const near = chain[0].step / 2;
    out.push(...beats.slice(done, chain[0].from).filter((b) => b < right[0] - near), ...right);
    // What comes after goes on from there.
    while (out.length && next < beats.length && out[out.length - 1] > beats[next] - near) out.pop();
    done = next;
  }
  return [...out, ...beats.slice(done)];
}
