import { describe, expect, it } from 'vitest';
import { meterOf } from './meter';
import { clickBeats, guessDownbeat, midiBar1, midiSegments, parseMidiTempo } from './tempoSources';

// ── A click stem, made here: short bursts at known times over a little noise.
function clickStem(times: number[], opts: { sr?: number; lengthMs?: number; accent?: number[]; noise?: number } = {}) {
  const sr = opts.sr ?? 22050;
  const len = Math.ceil((((opts.lengthMs ?? (times[times.length - 1] + 1000)) as number) * sr) / 1000);
  const out = new Float32Array(len);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let i = 0; i < len; i++) out[i] = rnd() * (opts.noise ?? 0.01);
  times.forEach((t, k) => {
    const amp = opts.accent?.includes(k) ? 0.9 : 0.45;
    const at = Math.round((t * sr) / 1000);
    for (let j = 0; j < sr * 0.012 && at + j < len; j++) out[at + j] += amp * Math.sin((2 * Math.PI * 1500 * j) / sr) * Math.exp(-j / (sr * 0.003));
  });
  return { samples: out, sampleRate: sr };
}

describe('T1: the clicks of a click stem', () => {
  it('finds every click within 2 ms, steady tempo', () => {
    const times = Array.from({ length: 24 }, (_, i) => 250 + i * 500);
    const { samples, sampleRate } = clickStem(times);
    const found = clickBeats(samples, sampleRate);
    expect(found.map((b) => b.at)).toHaveLength(times.length);
    found.forEach((b, i) => expect(Math.abs(b.at - times[i])).toBeLessThanOrEqual(2));
  });

  it('a tempo change and a fermata: still every click', () => {
    const times = [0, 500, 1000, 1500, 2000, 4500, 5152, 5804, 6456, 7108];
    const { samples, sampleRate } = clickStem(times, { sr: 44100 });
    const found = clickBeats(samples, sampleRate).map((b) => b.at);
    expect(found).toHaveLength(times.length);
    found.forEach((t, i) => expect(Math.abs(t - times[i])).toBeLessThanOrEqual(2));
  });

  it('quiet noise and silence are no clicks', () => {
    const { samples, sampleRate } = clickStem([], { lengthMs: 3000, noise: 0.02 });
    expect(clickBeats(samples, sampleRate)).toEqual([]);
  });

  it('the accented click (the one on 1) is louder: bar 1 is the first of them', () => {
    const times = Array.from({ length: 12 }, (_, i) => 1000 + i * 500);
    // Two count-in clicks before bar 1, then 1 accented every 4.
    const { samples, sampleRate } = clickStem(times, { accent: [2, 6, 10] });
    const found = clickBeats(samples, sampleRate);
    expect(guessDownbeat(found)).toBeCloseTo(2000, -1);
  });

  it('no accents: bar 1 is the first click', () => {
    const times = Array.from({ length: 8 }, (_, i) => 800 + i * 500);
    const { samples, sampleRate } = clickStem(times);
    expect(guessDownbeat(clickBeats(samples, sampleRate))).toBeCloseTo(800, -1);
  });
});

// ── A MIDI file, made here.
const vlq = (n: number) => {
  const bytes = [n & 0x7f];
  while ((n >>= 7)) bytes.unshift((n & 0x7f) | 0x80);
  return bytes;
};
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u16 = (n: number) => [(n >> 8) & 255, n & 255];
const tempo = (bpm: number) => {
  const us = Math.round(60_000_000 / bpm);
  return [0xff, 0x51, 0x03, (us >> 16) & 255, (us >> 8) & 255, us & 255];
};
const timeSig = (num: number, den: number) => [0xff, 0x58, 0x04, num, Math.log2(den), 24, 8];
const track = (events: [number, number[]][]) => {
  const body = events.flatMap(([delta, ev]) => [...vlq(delta), ...ev]).concat([0, 0xff, 0x2f, 0]);
  return [0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body];
};
const smf = (ppq: number, tracks: number[][]) =>
  new Uint8Array([0x4d, 0x54, 0x68, 0x64, ...u32(6), ...u16(tracks.length > 1 ? 1 : 0), ...u16(tracks.length), ...u16(ppq), ...tracks.flat()]);

describe('T2: the tempo track of a MIDI file from the DAW', () => {
  const PPQ = 480;
  it('tempo changes in ms: 4 bars at 120, then 92', () => {
    const midi = smf(PPQ, [track([[0, timeSig(4, 4)], [0, tempo(120)], [PPQ * 16, tempo(92)]])]);
    const parsed = parseMidiTempo(midi)!;
    expect(parsed.tempos.map((t) => t.at)).toEqual([0, 8000]);
    expect(parsed.tempos[1].quarterBpm).toBeCloseTo(92, 2);
    expect(parsed.times).toEqual([{ at: 0, time: '4/4' }]);
  });

  it('format 1: the tempo map in the first track, notes in others; running status', () => {
    const notes = track([
      [PPQ * 4, [0x90, 60, 100]],
      [PPQ, [60, 0]], // running status: note off as velocity 0
    ]);
    const midi = smf(PPQ, [track([[0, tempo(100)], [PPQ * 8, tempo(80)]]), notes]);
    const parsed = parseMidiTempo(midi)!;
    expect(parsed.tempos.map((t) => [t.at, Math.round(t.quarterBpm)])).toEqual([
      [0, 100],
      [4800, 80],
    ]);
    // The first note, on bar 2: where the music starts in the file.
    expect(parsed.firstNoteMs).toBe(2400);
    expect(midiBar1(parsed)).toBe(2400);
    // A note before the 1 is in the bar it is written in; a tempo track alone doesn't say.
    expect(midiBar1({ ...parsed, firstNoteMs: 4000 })).toBe(2400);
    expect(midiBar1({ ...parsed, firstNoteMs: null })).toBeNull();
  });

  it('no tempo event: 120, as the MIDI standard says', () => {
    const midi = smf(PPQ, [track([[0, [0x90, 60, 100]], [PPQ, [0x80, 60, 0]]])]);
    expect(parseMidiTempo(midi)!.tempos).toEqual([{ at: 0, quarterBpm: 120 }]);
  });

  it('not a MIDI file, or SMPTE time: none', () => {
    expect(parseMidiTempo(new Uint8Array([1, 2, 3, 4]))).toBeNull();
    const smpte = smf(PPQ, [track([[0, tempo(120)]])]);
    smpte[12] = 0xe7; // division: SMPTE (top bit)
    expect(parseMidiTempo(smpte)).toBeNull();
  });

  it('counted like the song: quarters in 4/4, halves in 2/2, dotted quarters in 6/8', () => {
    const t = { tempos: [{ at: 0, quarterBpm: 120 }], times: [], firstNoteMs: null };
    expect(midiSegments(t, meterOf('4/4'))).toEqual([{ at: 0, bpm: 120 }]);
    expect(midiSegments(t, meterOf('2/2'))).toEqual([{ at: 0, bpm: 60 }]);
    expect(midiSegments({ ...t, tempos: [{ at: 0, quarterBpm: 90 }] }, meterOf('6/8'))).toEqual([{ at: 0, bpm: 60 }]);
    // A 6/8 with no time signature of its own counts eighths (meter.ts, perTick).
    expect(midiSegments({ ...t, tempos: [{ at: 0, quarterBpm: 90 }] }, meterOf('6/8', null, true))).toEqual([{ at: 0, bpm: 180 }]);
  });
});
