import { describe, expect, it } from 'vitest';
import { liveSets, setlistLine } from '../setlistAware';

const songs = [1, 1, 2, 2, 2].map((setNumber, i) => ({ id: `r${i + 1}`, title: `Song ${i + 1}`, setNumber }));

describe('the sets of a night, in Live (E4)', () => {
  it('which set each place is in; one set has no name', () => {
    expect(liveSets(songs)).toEqual([1, 1, 2, 2, 2]);
    expect(liveSets(songs.map((s) => ({ ...s, setNumber: 1 })))).toBeNull();
    expect(liveSets(songs.map((s) => ({ ...s, setNumber: undefined })))).toBeNull();
    // A set taken out of the middle: counted as the gig's page counts them.
    expect(liveSets(songs.map((s) => ({ ...s, setNumber: s.setNumber * 2 - 1 })))).toEqual([1, 1, 2, 2, 2]);
  });
  it('a song moved across the break takes the set of its new place, as it is saved', () => {
    expect(liveSets([songs[2], songs[0], songs[1], songs[3], songs[4]])).toEqual([1, 1, 2, 2, 2]);
  });
  it('the last song of a set that will be played says which set ends', () => {
    expect(setlistLine(songs, 0)).toMatchObject({ next: { index: 1 }, ends: null });
    expect(setlistLine(songs, 1)).toMatchObject({ position: 2, total: 5, next: { index: 2 }, ends: 1 });
    // The set's last song struck off tonight: the one before it ends the set.
    expect(setlistLine(songs, 0, new Set(['r2']))).toMatchObject({ next: { index: 2 }, ends: 1 });
    // The night's last song is "Last song", as ever.
    expect(setlistLine(songs, 4)).toMatchObject({ next: null, ends: null });
  });
});
