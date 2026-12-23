/**
 * The leader's re-align and tempo, on the beat (live v2, plan
 * docs/plans/live-v2-and-feedback.md §L2).
 *
 * - Sync here: an explicit action (a long-press on a bar, a line or a
 *   section) replaces the invisible tap that moved the whole band. The
 *   target bar starts on the running beat nearest to the press, so the beat
 *   grid (the click, the chords) never jumps by a fraction of a beat.
 * - Tap tempo: four taps on the beat give the BPM the band is really
 *   playing; the playhead keeps its place and its beat falls on the last tap.
 *
 * Pure: no React, no clock.
 */
import { tickMs, type Meter } from './meter';
import { barStarts, heldFrom, jumpTo, playheadAt, type PlayheadState, type Timeline } from './playhead';
import { nextSeq } from './stageLive';

/** Taps needed for a tempo. */
export const TAPS_NEEDED = 4;
/** A gap longer than this starts the taps again. */
export const TAP_RESET_MS = 2_000;
/** Taps further apart than this from the median make no tempo (a mistap). */
const TAP_SPREAD = 0.15;
const MIN_BPM = 30;
const MAX_BPM = 300;
/** At most this many of the last taps are read. */
const TAPS_READ = 8;

/** The counted beat nearest to `ticks` in a bar (in ticks; `num` = the next bar's downbeat). */
const nearestBeat = (m: Meter, ticks: number) => {
  let best = 0;
  for (const s of [...m.starts, m.num]) if (Math.abs(s - ticks) < Math.abs(best - ticks) - 1e-9) best = s;
  return best;
};

/** A bar position (index + fraction), clamped to the song and put on its nearest beat: [bar, ticks in it]. */
function onBeat(timeline: Timeline, target: number): [number, number] {
  const n = timeline.bars.length;
  const t = Math.min(Math.max(0, Number.isFinite(target) ? target : 0), n - 1e-6);
  let bar = Math.floor(t);
  const m = timeline.bars[bar].meter;
  let ticks = nearestBeat(m, (t - bar) * m.num);
  if (ticks >= m.num) {
    if (bar + 1 < n) {
      bar += 1;
      ticks = 0;
    } else ticks = m.starts[m.starts.length - 1];
  }
  return [bar, ticks];
}

/** The BPM bar `bar` plays at: the state's times the bar's own tempo (part T: a tempo map, "= 92"). */
const bpmOfBar = (timeline: Timeline, bar: number, bpm: number) => bpm * (timeline.bars[bar]?.tempo ?? 1);

const keepHold = (hold: PlayheadState['hold'], bar: number) => (hold && hold[0] <= bar && bar <= hold[1] ? hold : null);

/**
 * "The band is at `target` now" (a bar index, or a line's bar position):
 * the target's beat lands on the running beat nearest to `now`.
 */
export function syncHere(state: PlayheadState, timeline: Timeline, target: number, now: number): PlayheadState {
  const [bar, ticks] = onBeat(timeline, target);
  const at = (t: number) => t - ticks * tickMs(timeline.bars[bar].meter, bpmOfBar(timeline, bar, state.bpm));
  const base = { ...jumpTo(state, timeline, target, now), seq: nextSeq(state.seq), on: true, bar, hold: keepHold(state.hold, bar) };
  if (!state.on) return { ...base, startAt: at(now) };
  const pos = playheadAt(timeline, state, now, 0);
  if (pos.before || pos.waiting || pos.done) return { ...base, startAt: at(now) };
  // The running beats around the press: this bar's, and the next downbeat.
  const starts = barStarts(timeline, state.bpm);
  const len = starts[pos.bar + 1] - starts[pos.bar];
  const barStart = now - pos.phase * len;
  const m = timeline.bars[pos.bar].meter;
  const step = tickMs(m, bpmOfBar(timeline, pos.bar, state.bpm));
  let beat = barStart;
  for (const s of [...m.starts, m.num]) {
    const t = barStart + s * step;
    if (Math.abs(t - now) < Math.abs(beat - now) - 1e-9) beat = t;
  }
  return { ...base, startAt: Math.round(at(beat) * 1000) / 1000 };
}

/** BPM from the last steady taps (ms), to one decimal; null when they are too few, uneven or out of range. */
export function tapTempoBpm(taps: number[]): number | null {
  // Only the taps since the last pause.
  let from = 0;
  for (let i = 1; i < taps.length; i++) if (taps[i] - taps[i - 1] > TAP_RESET_MS || taps[i] < taps[i - 1]) from = i;
  const run = taps.slice(from).slice(-TAPS_READ);
  if (run.length < TAPS_NEEDED) return null;
  const gaps = run.slice(1).map((t, i) => t - run[i]);
  const sorted = [...gaps].sort((a, b) => a - b);
  const median = sorted[sorted.length >> 1];
  if (!(median > 0) || gaps.some((g) => Math.abs(g - median) > TAP_SPREAD * median)) return null;
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const bpm = Math.round((60_000 / mean) * 10) / 10;
  return bpm >= MIN_BPM && bpm <= MAX_BPM ? bpm : null;
}

/**
 * The band plays at `bpm`: same place in the song, its beat on the last tap.
 * Tapped in a bar with its own tempo (part T), the whole map scales: the
 * state's BPM is the song's that makes this bar `bpm`.
 */
export function nudgeTempo(state: PlayheadState, timeline: Timeline, bpm: number, lastTap: number): PlayheadState {
  if (!state.on) return { ...state, seq: nextSeq(state.seq), bpm };
  const pos = playheadAt(timeline, state, lastTap, 0);
  const scale = pos.before || pos.done ? 1 : timeline.bars[pos.bar]?.tempo ?? 1;
  const base = { ...state, seq: nextSeq(state.seq), bpm: bpm / scale };
  if (pos.before || pos.done) return base;
  let [bar, ticks] = onBeat(timeline, pos.bar + pos.phase);
  // A held section: past its last bar is its first bar again (the loop), never
  // the bar after it, which would end the hold for the whole band.
  const hold = state.hold && state.hold[0] <= pos.bar && pos.bar <= state.hold[1] ? state.hold : null;
  let again = false;
  if (hold) {
    // Read on the unrounded tap: a hold ending on the song's last bar has no
    // bar after it, so onBeat keeps the last beat there instead.
    const m = timeline.bars[pos.bar].meter;
    if (bar > hold[1] || (pos.bar === hold[1] && nearestBeat(m, pos.phase * m.num) >= m.num)) {
      [bar, ticks] = [hold[0], 0];
      again = !!timeline.overlaps;
    }
  }
  return { ...base, ...heldFrom(state, pos, again), bar, startAt: lastTap - ticks * tickMs(timeline.bars[bar].meter, bpmOfBar(timeline, bar, base.bpm)) };
}
