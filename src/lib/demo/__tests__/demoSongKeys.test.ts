import { describe, expect, it } from 'vitest';
import { chartChords, checkKey, guessKey, songChords } from '@/lib/songFormat';
import { buildSeed } from '../seed';
import { addMySongs } from '../fixtures/mySongs';

/**
 * Dec 26: a picture of Live said E♭m over C, F and G, and a musician sees that at once. The demo is in the
 * store pictures, the Academy and the site: every song's chords, over the words and in the chart, are in its key.
 */
describe('demo data: a song’s chords are in its key', () => {
  const db = buildSeed();
  addMySongs(db);
  const withChords = db.songs.filter((s) => songChords(s.lyrics).length || chartChords(s.chord_chart).length);

  it('there are songs to check', () => expect(withChords.length).toBeGreaterThanOrEqual(8));

  it.each(withChords.map((s) => [`${s.title} (${s.key})`, s] as const))('%s', (_, s) => {
    if (songChords(s.lyrics).length) expect(checkKey(s.lyrics, s.key)).toBeNull();
    const inChart = chartChords(s.chord_chart);
    if (inChart.length) expect(checkKey(inChart.map((c) => `[${c}]la`).join(' '), s.key)).toBeNull();
    // Told from its chords, not passed over: four different chords or more always say a key.
    const all = [...songChords(s.lyrics), ...inChart];
    if (new Set(all).size >= 4) expect(guessKey(all)?.fit).toBeGreaterThanOrEqual(0.8);
  });
});
