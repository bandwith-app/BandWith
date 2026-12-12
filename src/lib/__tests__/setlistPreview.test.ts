import { describe, it, expect } from 'vitest';
import { setlistPreview } from '../setlistPreview';

/** Songs in play order, `n` per set (titles "S1-1", "S1-2", …). */
const songs = (...perSet: number[]) =>
  perSet.flatMap((n, si) => Array.from({ length: n }, (_, i) => ({ title: `S${si + 1}-${i + 1}`, setNumber: si + 1 })));

describe('setlistPreview (event overview, 12-11)', () => {
  it('one set: the first 5 songs and how many more', () => {
    const p = setlistPreview(songs(22));
    expect(p.many).toBe(false);
    expect(p.total).toBe(22);
    expect(p.sets).toHaveLength(1);
    expect(p.sets[0].shown.map((r) => r.song.title)).toEqual(['S1-1', 'S1-2', 'S1-3', 'S1-4', 'S1-5']);
    expect(p.sets[0].shown.map((r) => r.number)).toEqual([1, 2, 3, 4, 5]);
    expect(p.hidden).toBe(17);
  });

  it('5 songs or fewer: all of them, nothing hidden', () => {
    const p = setlistPreview(songs(4));
    expect(p.sets[0].shown).toHaveLength(4);
    expect(p.hidden).toBe(0);
  });

  it('several sets: every set named with its count and its first songs, numbers run on', () => {
    const p = setlistPreview(songs(11, 11));
    expect(p.many).toBe(true);
    expect(p.sets.map((s) => [s.setNumber, s.count])).toEqual([
      [1, 11],
      [2, 11],
    ]);
    expect(p.sets[0].shown.map((r) => r.song.title)).toEqual(['S1-1', 'S1-2', 'S1-3']);
    expect(p.sets[1].shown.map((r) => r.song.title)).toEqual(['S2-1', 'S2-2']);
    expect(p.sets[1].shown.map((r) => r.number)).toEqual([12, 13]);
    expect(p.hidden).toBe(17);
  });

  it('more sets than the limit: each set still shows its first song', () => {
    const p = setlistPreview(songs(3, 3, 3, 3, 3, 3));
    expect(p.sets.every((s) => s.shown.length >= 1)).toBe(true);
    expect(p.hidden).toBe(18 - 6);
  });

  it('a short set leaves its room to the others', () => {
    const p = setlistPreview(songs(1, 9));
    expect(p.sets[0].shown).toHaveLength(1);
    expect(p.sets[1].shown).toHaveLength(4);
    expect(p.hidden).toBe(5);
  });

  it('songs without a set number belong to Set 1; set numbers with gaps stay in order', () => {
    const p = setlistPreview([{ title: 'a' }, { title: 'b', setNumber: 3 }, { title: 'c', setNumber: 1 }]);
    expect(p.sets.map((s) => s.setNumber)).toEqual([1, 3]);
    expect(p.sets[0].count).toBe(2);
  });

  it('no songs: nothing to show', () => {
    expect(setlistPreview([])).toEqual({ sets: [], total: 0, hidden: 0, many: false });
  });
});
