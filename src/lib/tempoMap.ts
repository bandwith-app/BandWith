/**
 * Tempo map (plan docs/plans/live-v2-and-feedback.md, part T): a backing
 * track or sequence whose tempo changes (several BPMs, a ritardando, a
 * fermata). One BPM is not enough for the playhead to stay on the track.
 *
 * The map is a list of segments in the audio file's time: from `at` ms
 * into the file, beats every 60000 / bpm ms, until the next segment. The BPM
 * is counted like the song's own (songs.bpm, meter.ts): a click on every
 * eighth of a 120 song reads as 120, not 240. It is built once, when the
 * admin adds it (a click stem, a MIDI tempo track, or by hand on the review
 * screen), stored on the song (songs.tempo_map) and carried by the live
 * pack, so every phone plays the same map and none works it out at the gig.
 *
 * The map belongs to one file (`audio`, a key of its address): a new track
 * drops it.
 *
 * The timeline reads it bar by bar (barTempos): each bar gets a `tempo`, its
 * BPM over the song's, so the shared state (one BPM, bar B at time T) and
 * old phones stay as they are, and the rehearsal speed still slows the
 * whole map alike.
 *
 * Songs with no track: a tempo per section written in the chart, "Bridge =
 * 92" (sectionTempo); that section plays at 92, the others at the song's.
 *
 * Pure: no React, no audio.
 */
import { barMs, type Meter } from './meter';

export const TEMPO_MAP_MAX_SEGMENTS = 2000;
export const TEMPO_MIN_BPM = 20;
export const TEMPO_MAX_BPM = 400;

export interface TempoSegment {
  /** ms into the audio file. */
  at: number;
  /** Counted like the song's BPM. */
  bpm: number;
}

/** audio: found in the recording itself (tempoFinder); an app from before reads it as a click's. */
export type TempoSource = 'click' | 'midi' | 'tap' | 'audio';

export interface TempoMap {
  v: 1;
  /** audioKey of the file it was made from. */
  audio: string;
  source: TempoSource;
  segments: TempoSegment[];
}

/** The tempo the timeline reads: the map's segments and where bar 1 is in the file. */
export interface TimelineTempo {
  segments: TempoSegment[];
  firstDownbeatMs?: number | null;
}

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/** A key of the file's address (signed links differ only in their query string). */
export function audioKey(url: string): string {
  const path = url.split(/[?#]/)[0];
  // FNV-1a, 32 bits: enough to tell one track from another on a song.
  let h = 0x811c9dc5;
  for (let i = 0; i < path.length; i++) {
    h ^= path.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export function parseTempoMap(raw: unknown): TempoMap | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as { v?: unknown; audio?: unknown; source?: unknown; segments?: unknown };
  if (r.v !== 1 || typeof r.audio !== 'string' || !r.audio || !Array.isArray(r.segments)) return null;
  const source: TempoSource = r.source === 'midi' || r.source === 'tap' || r.source === 'audio' ? r.source : 'click';
  const segments: TempoSegment[] = [];
  for (const s of r.segments) {
    if (segments.length >= TEMPO_MAP_MAX_SEGMENTS) break;
    const at = (s as { at?: unknown })?.at;
    const bpm = (s as { bpm?: unknown })?.bpm;
    if (typeof at !== 'number' || !Number.isFinite(at) || at < 0 || at > 3_600_000) continue;
    if (typeof bpm !== 'number' || !Number.isFinite(bpm) || bpm < TEMPO_MIN_BPM || bpm > TEMPO_MAX_BPM) continue;
    // In time order: one that goes back is left out.
    if (segments.length && at <= segments[segments.length - 1].at) continue;
    segments.push({ at, bpm });
  }
  return segments.length ? { v: 1, audio: r.audio, source, segments } : null;
}

/** The song's map, only when it was made from this file. */
export function tempoMapFor(raw: unknown, audioUrl: string | null | undefined): TempoMap | null {
  if (!audioUrl) return null;
  const m = parseTempoMap(raw);
  return m && m.audio === audioKey(audioUrl) ? m : null;
}

// Subdivisions a click is made of (eighths, triplets, halves…); never 3/2,
// which would read a real 92 against a 120 song as 138.
const FACTORS = [1 / 4, 1 / 3, 1 / 2, 1, 2, 3, 4];

/** How to count a click like the song: the factor that brings `raw` nearest `ref`. */
export function bpmFactor(raw: number, ref: number | null | undefined): number {
  if (!(ref && ref > 0) || !(raw > 0)) return 1;
  let best = 1;
  for (const f of FACTORS) if (Math.abs(Math.log((raw * f) / ref)) < Math.abs(Math.log((raw * best) / ref))) best = f;
  return best;
}

export const normalizeBpm = (raw: number, ref: number | null | undefined) => round(raw * bpmFactor(raw, ref), 2);

/** A change of more than this between beats starts a new segment. */
const STEP_TOL = 0.04;
/** …or when one tempo for the segment would put a beat this far off (ms). */
const DRIFT_MS = 8;

/**
 * Beat times (ms into the file, in order) to segments. The click's
 * subdivision is the same all through, so it is counted like the song once,
 * from the median beat; a fermata stays one long beat.
 */
export function beatsToSegments(beats: number[], songBpm?: number | null): TempoSegment[] {
  const t = beats.filter((b) => Number.isFinite(b)).sort((a, b) => a - b);
  if (t.length < 2) return [];
  const iv = t.slice(1).map((b, i) => b - t[i]).filter((d) => d > 0);
  const median = [...iv].sort((a, b) => a - b)[iv.length >> 1];
  const factor = bpmFactor(60000 / median, songBpm);
  const out: TempoSegment[] = [];
  let from = 0; // index in t where the segment starts
  const close = (to: number) => {
    const n = to - from;
    if (n < 1) return;
    const mean = (t[to] - t[from]) / n;
    out.push({ at: round(t[from], 1), bpm: round((60000 / mean) * factor, 3) });
  };
  for (let k = from + 1; k < t.length; k++) {
    if (k - from < 2) continue;
    const mean = (t[k - 1] - t[from]) / (k - 1 - from);
    const d = t[k] - t[k - 1];
    let split = Math.abs(d - mean) > STEP_TOL * mean;
    if (!split) {
      const m2 = (t[k] - t[from]) / (k - from);
      for (let j = from + 1; j < k && !split; j++) split = Math.abs(t[j] - (t[from] + (j - from) * m2)) > DRIFT_MS;
    }
    if (split) {
      close(k - 1);
      from = k - 1;
    }
  }
  close(t.length - 1);
  return out.filter((s) => s.bpm >= TEMPO_MIN_BPM && s.bpm <= TEMPO_MAX_BPM);
}

/** Where `beats` beats after `start` (ms into the file) fall, walking the segments. */
export function msForBeats(segments: TempoSegment[], start: number, beats: number): number {
  if (!segments.length) return start;
  let s = 0;
  while (s + 1 < segments.length && segments[s + 1].at <= start) s++;
  let t = start;
  let left = beats;
  for (;;) {
    const beatMs = 60000 / segments[s].bpm;
    const next = s + 1 < segments.length && segments[s + 1].at > t ? segments[s + 1].at : Infinity;
    const room = (next - t) / beatMs;
    if (left <= room + 1e-9) return t + left * beatMs;
    left -= room;
    t = next;
    s++;
  }
}

const TEMPO_RATIO_MIN = 0.2;
const TEMPO_RATIO_MAX = 5;

/**
 * Each bar's tempo over the song's, from bar 1 at `firstDownbeatMs` in the
 * file: what the track plays in that bar's beats (an average when it
 * changes inside it).
 */
export function barTempos(meters: Meter[], segments: TempoSegment[], songBpm: number, firstDownbeatMs?: number | null): number[] {
  if (!segments.length || !(songBpm > 0)) return meters.map(() => 1);
  let t = typeof firstDownbeatMs === 'number' && firstDownbeatMs > 0 ? firstDownbeatMs : 0;
  return meters.map((m) => {
    const beats = (barMs(m, songBpm) * songBpm) / 60000;
    const end = msForBeats(segments, t, beats);
    const d = end - t;
    t = end;
    const ratio = d > 0 ? (barMs(m, songBpm) / d) : 1;
    return Math.min(TEMPO_RATIO_MAX, Math.max(TEMPO_RATIO_MIN, round(ratio, 6)));
  });
}

const MARK_RE = /(?:♩\s*=?|=|@)\s*(\d{2,3}(?:[.,]\d+)?)(?!\d)|\(\s*(\d{2,3})\s*bpm\s*\)|\b(\d{2,3})\s*bpm\b/i;

/** "Bridge = 92", "Bridge ♩=92", "Outro @ 70", "Intro (92 bpm)" → the section's BPM. */
export function sectionTempo(label: string | null | undefined): number | null {
  if (!label) return null;
  const m = label.match(MARK_RE);
  if (!m) return null;
  const bpm = Number((m[1] || m[2] || m[3]).replace(',', '.'));
  return bpm >= TEMPO_MIN_BPM && bpm <= 300 ? bpm : null;
}

/** The tempo the timeline reads for a song, from its map, only for the file it was made from. */
export function songTempo(song: { tempoMap?: unknown; audio?: string | null; firstDownbeatMs?: number | null }): TimelineTempo | null {
  const m = tempoMapFor(song.tempoMap, song.audio);
  return m ? { segments: m.segments, firstDownbeatMs: song.firstDownbeatMs ?? null } : null;
}

/** The BPM playing at `ms` into the file (before the first segment: its BPM). */
export function bpmAt(segments: TempoSegment[], ms: number): number | null {
  if (!segments.length) return null;
  let s = segments[0];
  for (const x of segments) if (x.at <= ms) s = x;
  return s.bpm;
}

/**
 * The label of the first section played: the order's first entry when the
 * song is played in an order of its own (an intro left out starts on the
 * verse), else the chart's first section. Read here without arrangement.ts
 * (it imports this file): an order is `{ order: [{ at, label }] }`, a gig's
 * "as written" `{ full: true }`.
 */
function firstPlayedLabel(chart: { sections?: { label?: string | null }[] } | null | undefined, arrangement: unknown): string | null | undefined {
  const order = arrangement && typeof arrangement === 'object' && !('full' in arrangement) ? (arrangement as { order?: unknown }).order : null;
  const first = Array.isArray(order) ? (order[0] as { at?: unknown; label?: unknown } | undefined) : undefined;
  if (first && typeof first === 'object') {
    if (typeof first.label === 'string' && first.label.trim()) return first.label;
    if (typeof first.at === 'number' && Number.isInteger(first.at) && first.at >= 0) return chart?.sections?.[first.at]?.label;
  }
  return chart?.sections?.[0]?.label;
}

/** The tempo as it is said: one number for one song, the song's own when the bar's is within one of it. */
export const saidBpm = (bpm: number, songBpm: number | null | undefined): number => (songBpm && Math.abs(bpm - songBpm) < 1 ? songBpm : Math.round(bpm));

/**
 * Bar 1's BPM, the count-in's: the track's map at bar 1; else (with the
 * marks read, live v2) the "= 92" of the first section played (case 68: an
 * intro with its own tempo left out of the order doesn't set it); else the
 * song's BPM.
 */
export function firstBarBpm(
  song: {
    bpm?: number | null;
    tempoMap?: unknown;
    audio?: string | null;
    firstDownbeatMs?: number | null;
    chart?: { sections?: { label?: string | null }[] } | null;
    /** The order played (arrangement.resolveArrangement, raw). */
    arrangement?: unknown;
  },
  opts: { marks: boolean },
): number | null {
  if (!(song.bpm && song.bpm > 0)) return null;
  const t = opts.marks ? songTempo(song) : null;
  if (t) return bpmAt(t.segments, t.firstDownbeatMs ?? 0) ?? song.bpm;
  const mark = opts.marks ? sectionTempo(firstPlayedLabel(song.chart, song.arrangement)) : null;
  return mark ?? song.bpm;
}
