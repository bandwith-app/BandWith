import { describe, expect, it } from 'vitest';
import { ownKeyOf, setShift } from '@/lib/songPage/setKeys';
import { buildSeed } from '../seed';

/** Owner, Dec 26: a setlist's own keys are seen at once in the demo, with how far they are from the song's. */
describe('demo data: "Rooftop set" plays two songs in another key', () => {
  it('the second two up, the third one down; the first and the others as they are', () => {
    const db = buildSeed();
    const set = db.setlists.find((s) => s.name === 'Rooftop set')!;
    const rows = db.setlist_songs.filter((r) => r.setlist_id === set.id);
    const by = rows.map((r) => setShift(r.key, ownKeyOf(db.songs.find((s) => s.id === r.song_id)!)));
    expect(by).toEqual([0, 2, -1, ...rows.slice(3).map(() => 0)]);
    expect(rows.slice(1, 3).map((r) => r.key)).toEqual(['Bb', 'D']);
    expect(db.setlist_songs.filter((r) => r.setlist_id !== set.id && r.key)).toEqual([]);
  });
});
