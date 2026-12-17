/**
 * The chord analyzer's grid (Chord Analyzer prototype, 12-15; behind a local
 * dev flag). The musician confirms the tempo and the first downbeat; the
 * analyzer gets one interval per quarter note, complete 4/4 bars only; the
 * cells the musician reviewed become a SongChart v1: one section with no
 * label, four tokens a bar, the chord written again at the start of each bar
 * and '/' for the same chord later in the bar. No key, sections, extensions,
 * inversions or repeats are guessed.
 */
import type { SongChart } from '@/lib/ireal';
import { MAX_BPM, MIN_BPM } from '@/lib/tempo';
import type { Candidate } from './triads';

/** The analyzer takes at most 240 intervals (60 bars of 4/4). */
const MAX_BEATS = 240;
const BEATS = 4;

export interface BeatEdges {
  /** Quarter-note edges, the last one included, from the start of the samples. */
  edgesMs: number[];
  /** Audio not analysed: before the first downbeat, after the last full bar. */
  leftOut: { beforeMs: number; afterMs: number };
}

export function beatEdges({ downbeatMs, bpm, durationMs }: { downbeatMs: number; bpm: number; durationMs: number }): BeatEdges {
  const beatMs = 60000 / bpm;
  const ok = Number.isFinite(bpm) && bpm >= MIN_BPM && bpm <= MAX_BPM && downbeatMs >= 0 && durationMs > downbeatMs;
  const bars = ok ? Math.min(Math.floor((durationMs - downbeatMs) / (beatMs * BEATS) + 1e-9), MAX_BEATS / BEATS) : 0;
  const edgesMs = bars > 0 ? Array.from({ length: bars * BEATS + 1 }, (_, i) => downbeatMs + (i * 60000) / bpm) : [];
  const end = edgesMs.length ? edgesMs[edgesMs.length - 1] : downbeatMs;
  return { edgesMs, leftOut: { beforeMs: Math.max(0, downbeatMs), afterMs: Math.max(0, Math.round(durationMs - end)) } };
}

/** A cell as the musician reviews it: the analyzer's guess, or their own token ('N.C.' = no chord). */
export type Cell = Candidate;

/** Indexes of cells with no chord chosen yet: uncertain or quiet ones need a decision. */
export const unresolved = (cells: Cell[]): number[] => cells.flatMap((c, i) => (c.token ? [] : [i]));

export function cellsToChart(cells: Cell[], { title, bpm }: { title: string; bpm?: number }): SongChart {
  if (!cells.length || cells.length % BEATS) throw new RangeError('incomplete_bars');
  if (unresolved(cells).length) throw new RangeError('unresolved_cells');
  const bars = [];
  for (let b = 0; b < cells.length; b += BEATS) {
    const beats = cells.slice(b, b + BEATS).map((c) => c.token as string);
    bars.push({ chords: beats.map((tok, i) => (i > 0 && tok === beats[i - 1] ? '/' : tok)) });
  }
  return { v: 1, source: 'audio-analysis', title, time: '4/4', ...(bpm ? { bpm: Math.round(bpm) } : {}), sections: [{ label: null, bars }] };
}
