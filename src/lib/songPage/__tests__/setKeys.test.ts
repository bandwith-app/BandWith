import { describe, expect, it } from 'vitest';
import { setKeyAt, setShift } from '../setKeys';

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
