import { describe, expect, it } from 'vitest';
import { shiftIn, withShift } from '../setKeys';

const G = { id: 'a', key: 'G' }, Em = { id: 'b', key: 'Em' };
describe('a key for one setlist', () => {
  it('says how far it is by the shortest way', () => {
    expect(shiftIn({ a: 'A' }, G)).toBe(2);
    expect(shiftIn({ a: 'E' }, G)).toBe(-3);
    expect(shiftIn({ b: 'F#m' }, Em)).toBe(2);
    expect(shiftIn({}, G)).toBe(0);
  });
  it('keeps the key, and nothing once it is the song’s own', () => {
    const up = withShift({ z: 'C' }, G, 2);
    expect(up).toEqual({ z: 'C', a: 'A' });
    expect(withShift(up, G, 0)).toEqual({ z: 'C' });
    expect(withShift(up, G, 12)).toEqual({ z: 'C' });
  });
  it('stays in its key when the song’s changes', () => {
    expect(shiftIn({ a: 'A' }, { id: 'a', key: 'A' })).toBe(0);
    expect(shiftIn({ a: 'A' }, { id: 'a', key: 'Bb' })).toBe(-1);
  });
  it('a song with no key can’t be moved', () => {
    expect(withShift({}, { id: 'a', key: '' }, 2)).toEqual({});
    expect(shiftIn({ a: 'A' }, { id: 'a', key: '' })).toBe(0);
  });
});
