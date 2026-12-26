import { describe, expect, it } from 'vitest';
import { playedKeyOf, setKeyAt, setShift } from '../setKeys';

describe('a key for one setlist', () => {
  it('says how far it is by the shortest way', () => {
    expect(setShift('A', 'G')).toBe(2);
    expect(setShift('E', 'G')).toBe(-3);
    expect(setShift('F#m', 'Em')).toBe(2);
    expect(setShift(null, 'G')).toBe(0);
  });
  it('keeps the key, and nothing once it is the song’s own', () => {
    expect(setKeyAt('G', 2)).toBe('A');
    expect(setKeyAt('Em', 2)).toBe('F#m');
    expect(setKeyAt('G', 0)).toBeNull();
    expect(setKeyAt('G', 12)).toBeNull();
  });
  it('stays in its key when the song’s changes', () => {
    expect(setShift('A', 'A')).toBe(0);
    expect(setShift('A', 'Bb')).toBe(-1);
  });
  it('a song with no key can’t be moved', () => {
    expect(setKeyAt('', 2)).toBeNull();
    expect(setShift('A', null)).toBe(0);
  });
});

/** Review of 2.0: the setlist plays it in D, the song's label is corrected from C to Am, its chords are the same. */
describe('major and minor: a key and its relative are the same notes', () => {
  it.each([
    // setlist, song, how far, what is said
    ['D', 'C', 2, 'D'],
    ['D', 'Am', 2, 'Bm'],
    ['Bm', 'C', 2, 'D'],
    ['C', 'Am', 0, 'Am'],
    ['F', 'Gm', -5, 'Dm'],
    ['Eb', 'F#m', 6, 'Cm'],
    ['Bb', 'F#m', 1, 'Gm'],
    ['Ab', 'Em', 1, 'Fm'],
    ['A♭', 'F♯m', -1, 'Fm'],
    ['F#', 'Ebm', 0, 'Ebm'],
    ['F#m', 'Bb', -1, 'A'],
    ['C#m', 'Eb', 1, 'E'],
    ['G#m', 'Db', -2, 'B'],
    ['F#m', 'Em', 2, 'F#m'],
    ['Bb', 'A', 1, 'Bb'],
  ])('%s in the setlist, %s the song: %i, said %s', (inSet, own, by, said) => {
    expect(setShift(inSet, own)).toBe(by);
    expect(playedKeyOf(inSet, own)).toBe(said);
  });
});
