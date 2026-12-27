// The list said 38 min and the setlist's page 39: a song had got its length after the list was read.
// Then one rule for the list and the page: songs shown = songs counted = minutes counted.
import { describe, expect, it } from 'vitest';
import type { KeptSetlist } from '@/lib/offline/repertoire';
import { setlistLine, setlistShown } from '../setlistSeconds';

const set = (over: Partial<KeptSetlist> = {}) =>
  ({ id: 'set', name: 'Rooftop set', song_count: 2, total_duration_seconds: 200, rows: [{ song_id: 'a' }, { song_id: 'b' }], lengths: { a: 200, b: 0 }, ...over }) as unknown as KeptSetlist;
const songs = new Map<string, { duration_seconds: number | null }>([
  ['a', { duration_seconds: 200 }],
  ['b', { duration_seconds: 40 }],
]);

describe('a setlist, as the list says it', () => {
  it('counts the songs as they are now', () => expect(setlistShown(set(), songs)).toEqual({ count: 2, seconds: 240 }));
  it('a song with no length adds nothing', () => expect(setlistShown(set(), new Map([...songs, ['b', { duration_seconds: null }]]))).toEqual({ count: 2, seconds: 200 }));
  it('the same song twice counts twice', () => expect(setlistShown(set({ rows: [{ song_id: 'a' }, { song_id: 'a' }] as never }), songs)).toEqual({ count: 2, seconds: 400 }));
  it('one this person can’t read is neither shown nor counted', () => expect(setlistShown(set({ song_count: 3, rows: [{ song_id: 'a' }, { song_id: 'hidden' }, { song_id: 'b' }] as never }), songs)).toEqual({ count: 2, seconds: 240 }));
  it('one out of the repertoire and still played there is counted with the length it was read with', () =>
    expect(setlistShown(set({ rows: [{ song_id: 'a' }, { song_id: 'old' }] as never, lengths: { a: 200, old: 180 } }), songs)).toEqual({ count: 2, seconds: 380 }));
  it('its songs not read, or kept before which ones could be was: as it was counted then', () => {
    expect(setlistShown(set({ rows: undefined }), songs)).toEqual({ count: 2, seconds: 200 });
    expect(setlistShown(set({ lengths: undefined }), new Map([['a', { duration_seconds: 200 }]]))).toEqual({ count: 2, seconds: 200 });
  });
  it('in one line, hours written as everywhere', () => {
    const t = (s: string, v?: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => String(v?.[k]));
    expect(setlistLine({ count: 6, seconds: 3900 }, t)).toBe('6 songs · 1 h 5 min');
    expect(setlistLine({ count: 1, seconds: 0 }, t)).toBe('1 song');
  });
});
