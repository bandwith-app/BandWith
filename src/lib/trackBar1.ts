/**
 * Bar 1 of a track, found on the device (docs/plans/live-ready-songs.md §6,
 * part 4): the method of the Dec 2 study (librosa there), in plain math so
 * it runs in the WebView on the decoded track. Nothing is uploaded.
 *
 * 1. Where the band comes in: the first moment the sound stays loud (within
 *    12 dB of the track's median, for 90% of a second), backed off to its
 *    attack. Sticks or a click don't hold the level: they are not the band.
 * 2. The hits before it (energy onsets). A count-in is 2 or more even hits
 *    whose next one would fall where the band comes in: bar 1 is that next
 *    hit (snapped to the band's own onset).
 *      high    the hits are at the song's tempo (or half / double it)
 *      medium  no song BPM to compare, or 4+ hits at another tempo (bar 1 =
 *              the band's entry); 2–3 hits at another tempo: nothing.
 * 3. No count-in and nothing but silence before the band (from the top of
 *    the file, or after a silent lead-in): bar 1 on its first hit (medium:
 *    wrong only when the track opens on a pickup).
 * 4. Anything else (a drum intro, sounds before the band that aren't a
 *    count-in): null, the admin's ear.
 *
 * The admin hears the proposal with the preview click and confirms it in the
 * Tempo map sheet; nothing is saved without them.
 *
 * Pure: no React, no audio API.
 */
import { audioKey } from './tempoMap';

export interface Bar1Guess {
  /** Bar 1, in ms from the file's start. */
  ms: number;
  /** A count-in before the band, or the band's first hit after silence. */
  kind: 'count-in' | 'start';
  confidence: 'high' | 'medium';
  /** The count-in's hits (ms), and the time between them. */
  hits: number[];
  intervalMs?: number;
}

const HOP_S = 0.005;
const SMOOTH_S = 0.25;
const HOLD_S = 1;
/** Only the start of the track is read: a count-in is in its first seconds. */
const READ_S = 30;

export function detectBar1(samples: Float32Array, sampleRate: number, opts: { bpm?: number | null } = {}): Bar1Guess | null {
  const hop = Math.max(1, Math.round(sampleRate * HOP_S));
  const frames = Math.min(Math.floor(samples.length / hop), Math.round(READ_S / HOP_S));
  if (frames < (2 * HOLD_S) / HOP_S) return null;
  const sec = (f: number) => f * HOP_S;

  // Frame energy and its 250 ms average (dB).
  const rms = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let sum = 0;
    for (let i = f * hop; i < (f + 1) * hop; i++) sum += samples[i] * samples[i];
    rms[f] = Math.sqrt(sum / hop);
  }
  const k = Math.max(1, Math.round(SMOOTH_S / HOP_S));
  const half = Math.floor(k / 2);
  const prefix = new Float64Array(frames + 1);
  for (let f = 0; f < frames; f++) prefix[f + 1] = prefix[f] + rms[f];
  const level = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const a = Math.max(0, f - half);
    const b = Math.min(frames, f + half + 1);
    level[f] = 20 * Math.log10((prefix[b] - prefix[a]) / (b - a) + 1e-9);
  }
  const sorted = Array.from(level).sort((x, y) => x - y);
  const ref = sorted[Math.floor(sorted.length / 2)];
  if (ref < -90) return null;
  // The first sound, on the frames themselves (the average rises before it).
  const firstSound = sec(Math.max(0, rms.findIndex((r) => 20 * Math.log10(r + 1e-9) > ref - 30)));

  // 1. The band comes in.
  const held = Math.round(HOLD_S / HOP_S);
  let start = -1;
  let inWin = 0;
  for (let f = 0; f < frames; f++) {
    inWin += level[f] > ref - 12 ? 1 : 0;
    if (f >= held) inWin -= level[f - held] > ref - 12 ? 1 : 0;
    if (f >= held - 1 && inWin >= 0.9 * held) {
      start = f - held + 1;
      break;
    }
  }
  if (start < 0) return null;
  let peak = -Infinity;
  for (let f = start; f < Math.min(frames, start + held); f++) peak = Math.max(peak, level[f]);
  let j = start;
  while (j > 0 && level[j - 1] > peak - 18 && sec(start) - sec(j - 1) < 0.6) j--;
  const music = sec(j);

  // 2. Onsets: rises of the log energy, peaks at least 60 ms apart, above a share of the strongest.
  const rise = new Float32Array(frames);
  let prev = Math.log1p(1000 * rms[0]);
  for (let f = 1; f < frames; f++) {
    const e = Math.log1p(1000 * rms[f]);
    rise[f] = Math.max(0, e - prev);
    prev = e;
  }
  let strongest = 0;
  for (let f = 0; f < frames; f++) strongest = Math.max(strongest, rise[f]);
  const gap = Math.round(0.06 / HOP_S);
  const onsets: number[] = [];
  for (let f = 1; f < frames; f++) {
    if (rise[f] < 0.25 * strongest || rise[f] < 0.3) continue;
    let isPeak = true;
    for (let d = -gap; d <= gap && isPeak; d++) if (d && f + d >= 0 && f + d < frames && rise[f + d] > rise[f]) isPeak = false;
    if (isPeak && (!onsets.length || f - onsets[onsets.length - 1] >= gap)) onsets.push(f);
  }
  const onsetS = onsets.map(sec);
  const snap = (t: number, w = 0.06) => {
    let best: number | null = null;
    for (const o of onsetS) if (Math.abs(o - t) <= w && (best == null || Math.abs(o - t) < Math.abs(best - t))) best = o;
    return best;
  };

  const hits = onsetS.filter((o) => o < music - 0.1 && o >= firstSound - 0.05);
  if (hits.length >= 2) {
    const last = hits.length - 1;
    const sp = hits[last] - hits[last - 1];
    if (sp < 0.2 || sp > 1.6) return null;
    let first = last;
    while (first > 0 && Math.abs(hits[first] - hits[first - 1] - sp) < 0.06 * sp) first--;
    const run = hits.slice(first);
    const pred = hits[last] + sp;
    const lands = Math.abs(pred - music) < 0.6 * sp || (music < pred + 0.6 * sp && music > hits[last]);
    if (!lands) return null;
    const bpm = opts.bpm && opts.bpm > 0 ? opts.bpm : null;
    const sameTempo = bpm != null && [1, 0.5, 2].some((m) => Math.abs(60 / sp / bpm - m) / m <= 0.03);
    const out = (s: number, confidence: Bar1Guess['confidence']): Bar1Guess => ({
      ms: Math.round(s * 1000),
      kind: 'count-in',
      confidence,
      hits: run.map((h) => Math.round(h * 1000)),
      intervalMs: Math.round(sp * 1000),
    });
    if (sameTempo || bpm == null) return out(snap(pred) ?? pred, sameTempo ? 'high' : 'medium');
    if (run.length < 4) return null;
    // Another tempo than the song's: bar 1 is the band's own entry.
    let entry = music;
    let best = -1;
    for (const f of onsets) {
      const t = sec(f);
      if (t >= music - 0.12 && t <= music + 0.35 && rise[f] > best) {
        best = rise[f];
        entry = t;
      }
    }
    return out(entry, 'medium');
  }

  // 3. Only silence before the band: bar 1 on its first hit.
  if (!hits.length && music - firstSound < 0.35) {
    const s = onsetS.find((o) => o >= firstSound - 0.02 && o <= music + 0.35) ?? firstSound;
    return { ms: Math.round(s * 1000), kind: 'start', confidence: 'medium', hits: [] };
  }
  return null;
}

// ── whose bar 1 (case 67) ─────────────────────────────────────────────────

/**
 * Bar 1 set without a tempo map is kept with the file it was tapped on: an
 * empty map (songs.tempo_map, no segments: every reader takes it for "one
 * tempo") that carries the file's key. A new recording then asks for bar 1
 * again instead of following it from the old file's place.
 */
export type Bar1Marker = { v: 1; audio: string; source: 'tap'; segments: [] };

export function bar1Marker(audioUrl: string): Bar1Marker {
  return { v: 1, audio: audioKey(audioUrl), source: 'tap', segments: [] };
}

/** The file a saved map (or bar 1 marker) was made on; null when none says. */
export function markedAudio(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const a = (raw as { audio?: unknown }).audio;
  return typeof a === 'string' && a ? a : null;
}

/**
 * Bar 1 (ms) for this recording: null when it was set on another file.
 * Saved before files were marked (no map at all): kept as it was.
 */
export function bar1For(rawMap: unknown, firstDownbeatMs: number | null | undefined, audioUrl: string | null | undefined): number | null {
  if (firstDownbeatMs == null) return null;
  const on = markedAudio(rawMap);
  if (on && audioUrl && on !== audioKey(audioUrl)) return null;
  return firstDownbeatMs;
}

/** Bar 1 was set, but on a file replaced since: tap it again (case 67). */
export const bar1Stale = (rawMap: unknown, firstDownbeatMs: number | null | undefined, audioUrl: string | null | undefined): boolean =>
  firstDownbeatMs != null && bar1For(rawMap, firstDownbeatMs, audioUrl) == null;
