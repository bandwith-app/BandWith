/** A song in G minor with a major IV and the ♭VII minor was "in C minor", and a change of key moved it wrong (seen by a musician, Dec 29). */
import { expect, it } from 'vitest';
import type { SongChart } from '@/lib/ireal';
import { keyMove } from '@/lib/keyMove';
import { checkKey, restsOn } from '@/lib/songFormat';

const WORDS = '[Gm]Paper [Eb]boats [Fm]on [Bb7]the [Ebmaj7]water\n[Gm]Harbor [C7]lights [Fm]again [D7b9]now';
const CHART = { v: 1, source: 'manual', title: 'x', key: 'Gm', sections: [{ label: null, bars: ['Gm', 'Gm', 'Fm', 'Fm', 'Bb7', 'Ebmaj7', 'C7', 'D7b9'].map((c) => ({ chords: [c] })) }] } as unknown as SongChart;

it('the home chord opens, closes or comes back most: the chords are in that key', () => {
  expect(checkKey(WORDS, 'Gm')).toBeNull();
  expect(restsOn(['C7', 'Gm', 'Fm', 'Gm', 'Eb'], { pc: 7, minor: true })).toBe(true);
  expect(restsOn(['C7', 'Gm', 'Fm', 'Eb'], { pc: 7, minor: true })).toBe(false);
  expect(restsOn([], { pc: 7, minor: true })).toBe(false);
});

it('chords really in another key are still said', () => {
  expect(checkKey('[A]Lights [E]on the [F#m]bridge [D]tonight', 'G')).toEqual({ found: 'A', expected: 'G', semitones: -2 });
  expect(checkKey('[Cm]a [Bbm]b [F7]c [Abmaj7]d [G7b9]e', 'Gm')).not.toBeNull();
});

it('a change of key moves them by what the key moved, chart and words alike', () => {
  expect(keyMove('Am', 'Gm', WORDS, CHART)).toEqual({ words: 2, chart: 2, from: 'Gm' });
});

it('only the key’s name was wrong: chords already resting on the new one stay', () => {
  expect(keyMove('Gm', 'Cm', WORDS, CHART)).toBeNull();
});
