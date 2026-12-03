import { describe, expect, it } from 'vitest';
import { detectBar1 } from '../trackBar1';

// Live-ready songs, part 4 (docs/plans/live-ready-songs.md §6): bar 1 found
// on the device when a track is attached. A count-in (2–5 even hits before
// the music) puts bar 1 where the band comes in; music from the top of the
// file puts it on the first hit; anything else is left to the admin's ear.
const RATE = 11025;

/** A made-up track: sticks (short bursts) at `hits` seconds, then the band from `entry` (sustained, a beat accent every `beat` s). */
function track({ hits = [], entry, beat = 0.5, length = 12 }: { hits?: number[]; entry: number | null; beat?: number; length?: number }) {
  const out = new Float32Array(Math.round(length * RATE));
  let seed = 7;
  const noise = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647) * 2 - 1;
  };
  for (const h of hits) {
    const at = Math.round(h * RATE);
    for (let i = 0; i < Math.round(0.03 * RATE); i++) out[at + i] += 0.8 * noise() * (1 - i / (0.03 * RATE));
  }
  if (entry != null) {
    for (let i = Math.round(entry * RATE); i < out.length; i++) {
      const t = i / RATE;
      const since = (t - entry) % beat;
      const accent = since < 0.04 ? 0.5 * (1 - since / 0.04) * noise() : 0;
      out[i] += 0.25 * Math.sin(2 * Math.PI * 220 * t) + 0.15 * Math.sin(2 * Math.PI * 330 * t) + accent;
    }
  }
  return out;
}

describe('bar 1 from the track (count-in detection)', () => {
  it('4 sticks at the song’s tempo, then the band: bar 1 where the band comes in, confident', () => {
    const g = detectBar1(track({ hits: [0.5, 1, 1.5, 2], entry: 2.5 }), RATE, { bpm: 120 })!;
    expect(g.kind).toBe('count-in');
    expect(g.confidence).toBe('high');
    expect(g.hits).toHaveLength(4);
    expect(Math.abs(g.ms - 2500)).toBeLessThan(25);
    expect(Math.abs(g.intervalMs! - 500)).toBeLessThan(15);
  });

  it('2 sticks then the band (a "1 · 2" count): bar 1 is the next hit', () => {
    const g = detectBar1(track({ hits: [0.6, 1.1], entry: 1.6 }), RATE, { bpm: 120 })!;
    expect(g.kind).toBe('count-in');
    expect(g.hits).toHaveLength(2);
    expect(Math.abs(g.ms - 1600)).toBeLessThan(25);
  });

  it('a count-in at another tempo than the song’s: bar 1 is the band’s entry, to check by ear', () => {
    const g = detectBar1(track({ hits: [0.3, 1.3, 2.3, 3.3], entry: 4.3, beat: 1 }), RATE, { bpm: 72 })!;
    expect(g.kind).toBe('count-in');
    expect(g.confidence).toBe('medium');
    expect(Math.abs(g.ms - 4300)).toBeLessThan(40);
  });

  it('a song with no BPM yet: a clear count-in still counts (to check by ear)', () => {
    const g = detectBar1(track({ hits: [0.5, 1, 1.5, 2], entry: 2.5 }), RATE, { bpm: null })!;
    expect(g.kind).toBe('count-in');
    expect(g.confidence).toBe('medium');
    expect(Math.abs(g.ms - 2500)).toBeLessThan(25);
  });

  it('the band from the top of the file, or after a silent lead-in: bar 1 on its first hit', () => {
    const top = detectBar1(track({ entry: 0.12 }), RATE, { bpm: 120 })!;
    expect(top.kind).toBe('start');
    expect(Math.abs(top.ms - 120)).toBeLessThan(25);
    const late = detectBar1(track({ entry: 3 }), RATE, { bpm: 120 })!;
    expect(late.kind).toBe('start');
    expect(Math.abs(late.ms - 3000)).toBeLessThan(25);
  });

  it('sounds before the band that aren’t a count-in, or silence: nothing proposed (the ear decides)', () => {
    expect(detectBar1(track({ hits: [0.4, 1.7], entry: 3.1 }), RATE, { bpm: 120 })).toBeNull();
    expect(detectBar1(track({ hits: [0.5, 0.9, 1.6, 1.8], entry: 3.4 }), RATE, { bpm: 120 })).toBeNull();
    expect(detectBar1(new Float32Array(RATE * 8), RATE, { bpm: 120 })).toBeNull();
  });
});
