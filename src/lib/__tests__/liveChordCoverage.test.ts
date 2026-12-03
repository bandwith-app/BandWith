import { describe, expect, it } from 'vitest';
import { LYRIC_FIXTURES } from '../__fixtures__/liveReadySongs';
import { litChordShare } from '../__fixtures__/litChordShare';
import { timingFromBars } from '../lineTiming';
import { barsPerLineEstimate } from '../syncLines';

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
    it(`${song.title}: the same with its lines synced (part 3), each sung a bar longer than estimated`, () => {
      const bars = barsPerLineEstimate(song).map((b) => (b > 0 ? b + 1 : 0));
      expect(litChordShare({ ...song, lineTiming: timingFromBars(song.lyrics, bars, 4) }).singing).toBeGreaterThanOrEqual(0.9);
    });
  }
});
