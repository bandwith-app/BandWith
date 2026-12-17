/**
 * The chord analyzer's numbers (Codex's smoke.mjs, as Vitest): isolated,
 * static probes, no audio files, no song fragments, no network.
 */
import { describe, it, expect } from 'vitest';
import { analyzeTriads, RATE } from './triads';

function probe(pitches: number[]): Float32Array {
  return Float32Array.from({ length: RATE }, (_, t) =>
    pitches.reduce((value, midi) => value + 0.15 * Math.sin((2 * Math.PI * (440 * 2 ** ((midi - 69) / 12)) * t) / RATE), 0),
  );
}
const call = (samples: Float32Array, edgesMs = [0, 500], sampleRate = RATE) => analyzeTriads({ samples, sampleRate, edgesMs });
const roots = 'C C# D Eb E F F# G Ab A Bb B'.split(' ');

describe('analyzeTriads', () => {
  it('names all 24 isolated major and minor triads', () => {
    for (const [i, name] of roots.entries()) {
      for (const third of [3, 4]) {
        const root = 48 + i;
        const [out] = call(probe([root, root + third, root + 7]));
        expect(out.state, `${name} ${third}`).toBe('candidate');
        expect(out.token).toBe(name + (third === 3 ? '-' : ''));
        expect(out.margin).toBeGreaterThan(0);
      }
    }
  });

  it('silence is quiet; one note, a fifth or both thirds are never a chord', () => {
    expect(call(probe([]))[0].state).toBe('quiet');
    expect(call(probe([60]))[0].state).toBe('uncertain');
    expect(call(probe([60, 67]))[0].token).toBeNull();
    expect(call(probe([60, 63, 64, 67]))[0].token).toBeNull();
  });

  it('keeps the boundaries it was given', () => {
    const [a, b] = call(probe([55]), [25, 425, 950]);
    expect([a.fromMs, a.toMs, b.fromMs, b.toMs]).toEqual([25, 425, 425, 950]);
  });

  it('refuses bad boundaries and bad samples', () => {
    const single = probe([55]);
    for (const edges of [[], [0], [0, NaN], [-1, 499], [0, 1001], [0, 500, 400], [0, 60]]) {
      expect(() => call(single, edges)).toThrow(/invalid_edges/);
    }
    expect(() => call(single, [0, 500], 44100)).toThrow(/invalid_pcm/);
    expect(() => call(new Float32Array(61 * RATE))).toThrow(/invalid_pcm/);
    single[77] = NaN;
    expect(() => call(single)).toThrow(/invalid_pcm/);
  });
});
