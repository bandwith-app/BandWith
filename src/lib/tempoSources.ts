/**
 * Where a tempo map comes from (plan part T), in order of precision:
 *
 * T1. A click stem: the sequence's separate click track. Every click is
 *     found in the decoded samples (clickBeats), near exact; the louder,
 *     accented click is the 1 of the bar (guessDownbeat).
 * T2. A MIDI file exported from the DAW (Ableton, Logic, Cubase…): its tempo
 *     track gives the exact changes (parseMidiTempo), counted like the song
 *     (midiSegments).
 *
 * Both end as tempoMap.ts segments, checked by the admin on the review
 * screen before the show. (T3, analysing the full mix, comes later.)
 *
 * Pure: samples and bytes in, numbers out; no Web Audio here.
 */
import type { Meter } from './meter';
import { beatsToSegments, msForBeats, type TempoSegment } from './tempoMap';

export interface Click {
  /** ms from the start of the file. */
  at: number;
  /** Peak level of the click (0…1). */
  level: number;
}

/** Clicks closer than this are one click (a click is a few ms; 1500 BPM of sixteenths would still pass). */
const REFRACTORY_MS = 40;

/** Every click in a click stem (mono samples, -1…1). */
export function clickBeats(samples: Float32Array, sampleRate: number): Click[] {
  const hop = Math.max(1, Math.round(sampleRate / 1000));
  const hops = Math.floor(samples.length / hop);
  if (!hops) return [];
  const env = new Float32Array(hops);
  let peak = 0;
  for (let h = 0; h < hops; h++) {
    let m = 0;
    for (let i = h * hop, end = i + hop; i < end; i++) {
      const a = Math.abs(samples[i]);
      if (a > m) m = a;
    }
    env[h] = m;
    if (m > peak) peak = m;
  }
  const sorted = Array.from(env).sort((a, b) => a - b);
  const floor = sorted[sorted.length >> 1];
  // Above the noise (four times its level) and a good part of the loudest click.
  const thr = Math.max(0.25 * peak, 4 * floor, 0.02);
  if (peak < thr) return [];
  const out: Click[] = [];
  let lastAt = -Infinity;
  for (let h = 0; h < hops; h++) {
    if (env[h] < thr) continue;
    const msHere = (h * hop * 1000) / sampleRate;
    if (msHere - lastAt < REFRACTORY_MS) continue;
    // The first sample of the click, inside this hop or the one before.
    let i = Math.max(0, (h - 1) * hop);
    const rise = thr * 0.5;
    while (i < (h + 1) * hop && Math.abs(samples[i]) < rise) i++;
    const at = (i * 1000) / sampleRate;
    let level = 0;
    for (let j = i, end = Math.min(samples.length, i + Math.round(sampleRate * 0.01)); j < end; j++) level = Math.max(level, Math.abs(samples[j]));
    out.push({ at: Math.round(at * 10) / 10, level });
    lastAt = at;
  }
  return out;
}

/** Where bar 1 is: the first accented (clearly louder) click; none: the first click. */
export function guessDownbeat(clicks: Click[]): number | null {
  if (!clicks.length) return null;
  const levels = clicks.map((c) => c.level).sort((a, b) => a - b);
  const median = levels[levels.length >> 1];
  const accented = clicks.find((c) => c.level > median * 1.4);
  return (accented ?? clicks[0]).at;
}

/** A click stem straight to segments (the song's BPM tells how to count it). */
export const clickSegments = (clicks: Click[], songBpm?: number | null): TempoSegment[] => beatsToSegments(clicks.map((c) => c.at), songBpm);

// ── MIDI ────────────────────────────────────────────────────────────────────

export interface MidiTempo {
  /** Tempo changes, ms from the start, BPM of quarter notes (as MIDI counts). */
  tempos: { at: number; quarterBpm: number }[];
  /** Time signatures written in the file. */
  times: { at: number; time: string }[];
  /** The first note: where the music starts (null: tempo track only). */
  firstNoteMs: number | null;
}

/** The tempo track of a Standard MIDI File (type 0 or 1, PPQ). Null: not one we can read. */
export function parseMidiTempo(bytes: Uint8Array): MidiTempo | null {
  const tag = (at: number) => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  const u32 = (at: number) => ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
  const u16 = (at: number) => (bytes[at] << 8) | bytes[at + 1];
  if (bytes.length < 14 || tag(0) !== 'MThd') return null;
  const headLen = u32(4);
  const ntrks = u16(10);
  const division = u16(12);
  if (division & 0x8000 || !division) return null; // SMPTE time: not a tempo map
  const ppq = division;
  const tempoTicks: { tick: number; us: number }[] = [];
  const timeTicks: { tick: number; time: string }[] = [];
  let firstNote = Infinity;

  let p = 8 + headLen;
  for (let t = 0; t < ntrks && p + 8 <= bytes.length; t++) {
    if (tag(p) !== 'MTrk') return null;
    const end = Math.min(bytes.length, p + 8 + u32(p + 4));
    p += 8;
    let tick = 0;
    let status = 0;
    const vlq = () => {
      let n = 0;
      for (let k = 0; k < 4 && p < end; k++) {
        const b = bytes[p++];
        n = (n << 7) | (b & 0x7f);
        if (!(b & 0x80)) break;
      }
      return n;
    };
    while (p < end) {
      tick += vlq();
      const b = bytes[p];
      if (b === 0xff) {
        const type = bytes[p + 1];
        p += 2;
        const len = vlq();
        if (type === 0x51 && len === 3) tempoTicks.push({ tick, us: (bytes[p] << 16) | (bytes[p + 1] << 8) | bytes[p + 2] });
        else if (type === 0x58 && len >= 2) timeTicks.push({ tick, time: `${bytes[p]}/${2 ** bytes[p + 1]}` });
        p += len;
        if (type === 0x2f) break;
        continue;
      }
      if (b === 0xf0 || b === 0xf7) {
        p++;
        p += vlq();
        continue;
      }
      if (b & 0x80) {
        status = b;
        p++;
      } else if (!status) {
        return null; // data with no status: not a file we understand
      }
      const kind = status & 0xf0;
      const n = kind === 0xc0 || kind === 0xd0 ? 1 : 2;
      if (kind === 0x90 && bytes[p + 1] > 0) firstNote = Math.min(firstNote, tick);
      p += n;
    }
    p = end;
  }

  // Ticks to ms on the tempo changes (120 BPM until the first one, as MIDI says).
  const changes = tempoTicks.sort((a, b) => a.tick - b.tick).filter((c, i, all) => i + 1 >= all.length || all[i + 1].tick !== c.tick);
  if (!changes.length || changes[0].tick > 0) changes.unshift({ tick: 0, us: 500_000 });
  const marks: { tick: number; ms: number; us: number }[] = [];
  for (const c of changes) {
    const prev = marks[marks.length - 1];
    const ms = prev ? prev.ms + ((c.tick - prev.tick) * prev.us) / ppq / 1000 : 0;
    marks.push({ tick: c.tick, ms, us: c.us });
  }
  const msOf = (tick: number) => {
    let m = marks[0];
    for (const x of marks) if (x.tick <= tick) m = x;
    return m.ms + ((tick - m.tick) * m.us) / ppq / 1000;
  };
  const r1 = (n: number) => Math.round(n * 10) / 10;
  return {
    tempos: marks.map((m) => ({ at: r1(m.ms), quarterBpm: Math.round((60_000_000 / m.us) * 1000) / 1000 })),
    times: timeTicks.sort((a, b) => a.tick - b.tick).map((x) => ({ at: r1(msOf(x.tick)), time: x.time })),
    firstNoteMs: Number.isFinite(firstNote) ? r1(msOf(firstNote)) : null,
  };
}

/** How many quarter notes the song's BPM counts as one (meter.ts: tickMs). */
function unitQuarters(meter: Meter): number {
  if (meter.den <= 4 || meter.perTick) return 4 / meter.den;
  if (meter.compound) return 12 / meter.den;
  return 1;
}

/** The MIDI tempos as segments, counted like the song in its meter. */
export function midiSegments(midi: MidiTempo, meter: Meter): TempoSegment[] {
  const q = unitQuarters(meter);
  return midi.tempos.map((t) => ({ at: t.at, bpm: Math.round((t.quarterBpm / q) * 1000) / 1000 }));
}

/** Where bar 1 is by the MIDI file: the bar its first note is in, by its own time signatures (null: no notes). */
export function midiBar1(midi: MidiTempo): number | null {
  if (midi.firstNoteMs == null) return null;
  const first = midi.firstNoteMs + 30; // played a hair early, it is still that bar's
  const quarters = midi.tempos.map((t) => ({ at: t.at, bpm: t.quarterBpm }));
  for (let at = 0, n = 0; n < 5000; n++) {
    const [num, den] = (midi.times.filter((x) => x.at <= at + 1).pop()?.time ?? '4/4').split('/').map(Number);
    const next = msForBeats(quarters, at, (num * 4) / den);
    if (!(next > at) || next > first) return Math.round(at);
    at = next;
  }
  return null;
}
