import { describe, it, expect } from 'vitest';
import { addSongsToSet, moveSet, removeSet, setNamesBySong } from '../setBlocks';

// Sets of a setlist as the editors hold them (12-11, simpler sets): a song is
// in a setlist once, so adding it to another set moves it there.
type Song = { uid: string; songId?: string; title?: string; rowId?: string };
type Set = { uid: string; songs: Song[] };
const song = (songId: string, extra: Partial<Song> = {}): Song => ({ uid: `u-${songId}`, songId, title: songId, ...extra });
const ids = (sets: Set[]) => sets.map((s) => s.songs.map((sg) => sg.songId));
const newSet = () => ({ uid: 'set-new', songs: [] as Song[] });

describe('addSongsToSet', () => {
  const sets: Set[] = [
    { uid: 's1', songs: [song('A', { rowId: 'r1' }), song('B')] },
    { uid: 's2', songs: [song('C')] },
  ];

  it('appends new songs at the end of the set', () => {
    expect(ids(addSongsToSet(sets, 's2', [song('D'), song('E')], newSet))).toEqual([['A', 'B'], ['C', 'D', 'E']]);
  });

  it('a song in another set moves here and keeps its own row', () => {
    const next = addSongsToSet(sets, 's2', [song('A', { uid: 'picked-A' })], newSet);
    expect(ids(next)).toEqual([['B'], ['C', 'A']]);
    expect(next[1].songs[1]).toMatchObject({ uid: 'u-A', rowId: 'r1' });
  });

  it('a song already in this set stays where it is', () => {
    expect(ids(addSongsToSet(sets, 's1', [song('A'), song('D')], newSet))).toEqual([['A', 'B', 'D'], ['C']]);
  });

  it('no sets yet: makes the first one', () => {
    expect(ids(addSongsToSet([], null, [song('A')], newSet))).toEqual([['A']]);
  });

  it('an unknown set: the first one', () => {
    expect(ids(addSongsToSet(sets, 'gone', [song('D')], newSet))).toEqual([['A', 'B', 'D'], ['C']]);
  });
});

describe('moveSet and removeSet', () => {
  const sets: Set[] = [
    { uid: 's1', songs: [song('A')] },
    { uid: 's2', songs: [song('B')] },
    { uid: 's3', songs: [] },
  ];
  it('moves a set up or down, and not past the ends', () => {
    expect(moveSet(sets, 's2', -1).map((s) => s.uid)).toEqual(['s2', 's1', 's3']);
    expect(moveSet(sets, 's2', 1).map((s) => s.uid)).toEqual(['s1', 's3', 's2']);
    expect(moveSet(sets, 's1', -1)).toBe(sets);
    expect(moveSet(sets, 's3', 1)).toBe(sets);
  });
  it('removes a set with its songs', () => {
    expect(ids(removeSet(sets, 's1'))).toEqual([['B'], []]);
  });
});

describe('setNamesBySong', () => {
  it('names the set each song is in, leaving out the given set', () => {
    const sets: Set[] = [
      { uid: 's1', songs: [song('A'), song('B')] },
      { uid: 's2', songs: [song('C')] },
    ];
    expect(setNamesBySong(sets, 's2', (n) => `Set ${n}`)).toEqual({ A: 'Set 1', B: 'Set 1' });
  });
});
