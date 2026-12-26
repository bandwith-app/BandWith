import { describe, expect, it } from 'vitest';
import { chordRow, isChordToken, splitChords } from '../lyrics';
import { transposeLyrics } from '../transpose';

// The site's calculator moved C6/9 and the app read it as a word (review Dec 26).
describe('a chord with 6/9 in the words', () => {
  it.each(['C6/9', 'Bb6/9', 'Cmaj7/9', 'C7/13', 'C6/9/E', 'F#m7/11'])('%s is a chord', (c) => expect(isChordToken(c)).toBe(true));
  it.each(['C/', 'C/4', 'C6/99', 'A/B/9', 'x2', 'Chorus', 'Bridge'])('%s is not', (c) => expect(isChordToken(c)).toBe(false));
  it('moves with the song, over the words and in a row of chords', () => {
    expect(transposeLyrics('[C6/9]Paper [Am]boats', 2, false)).toBe('[D6/9]Paper [Bm]boats');
    expect(splitChords('[C6/9/E]Paper')?.[0].chord).toBe('C6/9/E');
    expect(chordRow('[C6/9] | [G]')?.filter((p) => p.kind === 'chord')).toHaveLength(2);
  });
});
