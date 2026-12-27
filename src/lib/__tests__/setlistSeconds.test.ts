// The list said 38 min and the setlist's page 39: a song had got its length after the list was read.
import { describe, expect, it } from 'vitest';
import type { KeptSetlist } from '@/lib/offline/repertoire';
import { setlistSeconds } from '../setlistSeconds';

const set = (over: Partial<KeptSetlist> = {}) =>
  ({ id: 'set', name: 'Rooftop set', song_count: 2, total_duration_seconds: 200, rows: [{ song_id: 'a' }, { song_id: 'b' }], ...over }) as unknown as KeptSetlist;
const songs = new Map([
  ['a', { duration_seconds: 200 }],
  ['b', { duration_seconds: 40 }],
]);

describe('setlistSeconds', () => {
  it('counts the songs as they are now', () => expect(setlistSeconds(set(), songs)).toBe(240));
  it('a song with no length adds nothing', () => expect(setlistSeconds(set(), new Map([...songs, ['b', { duration_seconds: null }]] as [string, { duration_seconds: number | null }][]))).toBe(200));
  it('keeps the total it was read with when its songs aren’t all here, or its rows are of another moment', () => {
    expect(setlistSeconds(set({ rows: undefined }), songs)).toBe(200);
    expect(setlistSeconds(set(), new Map([['a', { duration_seconds: 200 }]]))).toBe(200);
    expect(setlistSeconds(set({ song_count: 3 }), songs)).toBe(200);
  });
});
