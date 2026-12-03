import { describe, expect, it } from 'vitest';
import { LYRIC_FIXTURES } from '../__fixtures__/liveReadySongs';
import { litChordShare } from '../__fixtures__/litChordShare';

// Live-ready songs (docs/plans/live-ready-songs.md §8): the guard. On every
// way bands write chords, a chord is lit while the band sings. The Dec 2
// study measured 2% on songs with a chord row at the top of the section.
describe('a chord is lit while the band sings (simulation guard)', () => {
  for (const song of LYRIC_FIXTURES) {
    it(`${song.title}: at least 90% of the sung time`, () => {
      expect(litChordShare(song).singing).toBeGreaterThanOrEqual(0.9);
    });
    it(`${song.title}: the same with the song stretched to a track length`, () => {
      expect(litChordShare({ ...song, durationSeconds: 150 }).singing).toBeGreaterThanOrEqual(0.9);
    });
  }
});
