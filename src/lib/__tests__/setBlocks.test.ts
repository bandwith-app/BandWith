import { describe, it, expect } from 'vitest';
import { addSongsToSet, moveSet, moveSongToSet, putSetBack, putSongBack, removeSet, setNamesBySong } from '../setBlocks';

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

describe('moveSongToSet (owner 12-12: songs move between sets often)', () => {
  const two = (): Set[] => [
    { uid: 'a', songs: [song('s1'), song('s2', { rowId: 'r2' }), song('s3')] },
    { uid: 'b', songs: [song('s4')] },
  ];
  it('takes the song out of its set and puts it at the end of the other, with its own entry', () => {
    const out = moveSongToSet(two(), 'u-s2', 'b', newSet);
    expect(ids(out)).toEqual([['s1', 's3'], ['s4', 's2']]);
    expect(out[1].songs[1].rowId).toBe('r2');
  });
  it('null makes a new set at the end for it', () => {
    const out = moveSongToSet(two(), 'u-s1', null, newSet);
    expect(out.map((s) => s.uid)).toEqual(['a', 'b', 'set-new']);
    expect(ids(out)).toEqual([['s2', 's3'], ['s4'], ['s1']]);
  });
  it('same set, unknown song or unknown set: unchanged', () => {
    const sets = two();
    expect(moveSongToSet(sets, 'u-s1', 'a', newSet)).toBe(sets);
    expect(moveSongToSet(sets, 'u-nope', 'b', newSet)).toBe(sets);
    expect(moveSongToSet(sets, 'u-s1', 'zz', newSet)).toBe(sets);
  });
});

describe('Undo of Remove song and Remove set', () => {
  const was: Set[] = [
    { uid: 's1', songs: [song('A', { rowId: 'r1' }), song('B'), song('C')] },
    { uid: 's2', songs: [song('D')] },
    { uid: 's3', songs: [song('E')] },
  ];
  const without = (sets: Set[], ...gone: string[]) => sets.map((s) => ({ ...s, songs: s.songs.filter((sg) => !gone.includes(sg.uid)) }));

  it('a song is back at its place, itself', () => {
    const back = putSongBack(without(was, 'u-A'), 'u-A', was);
    expect(back).toEqual(was);
    expect(putSongBack(back, 'u-A', was)).toBe(back);
  });

  it('two taken out, put back in either order: the same setlist', () => {
    const noA = without(was, 'u-A');
    const noAB = without(noA, 'u-B');
    expect(putSongBack(putSongBack(noAB, 'u-A', was), 'u-B', noA)).toEqual(was);
    expect(putSongBack(putSongBack(noAB, 'u-B', noA), 'u-A', was)).toEqual(was);
  });

  it('its set left meanwhile: the set comes back with it, and then the rest of the set', () => {
    const noA = without(was, 'u-A');
    const gone = removeSet(noA, 's1');
    const one = putSongBack(gone, 'u-A', was);
    expect(ids(one)).toEqual([['A'], ['D'], ['E']]);
    expect(ids(putSetBack(one, 's1', noA)).map((s) => [...s].sort())).toEqual([['A', 'B', 'C'], ['D'], ['E']]);
  });

  it('a whole set is back between the same two, without a song that came back elsewhere', () => {
    expect(putSetBack(removeSet(was, 's2'), 's2', was)).toEqual(was);
    const elsewhere = addSongsToSet(removeSet(was, 's1'), 's2', [song('B')], newSet);
    expect(ids(putSetBack(elsewhere, 's1', was))).toEqual([['A', 'C'], ['D', 'B'], ['E']]);
  });
});
