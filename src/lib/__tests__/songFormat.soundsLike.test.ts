import { describe, expect, it } from 'vitest';
import { soundsLike } from '../songFormat';

const words = (chords: string) => chords.split(' ').map((c) => `[${c}]la`).join(' ');

describe('the key a song with none is offered', () => {
  it.each([
    ['G C D Em G', 'G'],
    ['G D/F# Em C G D Em C', 'G'],
    ['Am F C G Am E7 Am', 'Am'],
    ['Bb Eb F Gm Bb', 'Bb'],
    ['A7 D7 E7 A7', 'A'],
    // The chords of C and of G both: it starts and ends on C.
    ['C Am Em G C', 'C'],
  ])('%s: %s', (chords, key) => expect(soundsLike(words(chords))).toBe(key));

  it.each([
    ['two chords', 'G C G C'],
    ['the chords of two keys, and only one end on home', 'C Am Em G'],
    ['starts on the minor, ends on the major', 'Em C G D G'],
    ['never on its home chord', 'C D Em C D'],
    ['out of any key', 'C Eb F# A C'],
    ['no chords', ''],
  ])('quiet: %s', (_, chords) => expect(soundsLike(words(chords))).toBeNull());

  it('a word in brackets is no chord', () => expect(soundsLike('[Chorus]\n[G]la [x2]')).toBeNull());
});
