import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock('../storage', () => ({
  getCacheKey: (u: string, b: string, k: string) => `bw:${u}:${b}:${k}`,
  getOfflineItem: async (k: string) => store.get(k) ?? null,
  setOfflineItem: async (k: string, v: unknown) => void store.set(k, v),
}));
vi.mock('../../supabase', () => ({ supabase: {}, isDemoMode: false }));
import { keptLiveSetlist, withKeptSongs } from '../keptLiveSetlist';

const row = (id: string, song_id: string, position: number, set_number = 1) => ({ id, setlist_id: 'sl', song_id, position, set_number, created_at: '' });
const song = (id: string, title: string, more = {}) => ({ id, band_id: 'b', title, status: 'ready', ...more });
beforeEach(() => {
  store.clear();
  store.set('bw:u:b:repertoire', {
    songs: [song('s1', 'Superstition', { key: 'Em', bpm: 100, lyrics: 'la la' }), song('s2', 'Ferry Lights'), song('s3', 'Valerie')],
    setlists: [
      { id: 'sl', band_id: 'b', name: 'Friday', rows: [row('r3', 's3', 1, 2), row('r2', 's2', 2), row('r1', 's1', 1), row('r4', 'gone', 3)] },
      { id: 'half', band_id: 'b', name: 'Not read whole' },
    ],
    savedAt: Date.parse('2026-12-24T18:46:00Z'),
  });
});

describe('the setlist of a gig never opened with a signal', () => {
  it('comes from the kept repertoire, in order across the sets, with what Live needs', async () => {
    const kept = await keptLiveSetlist('u', 'b', 'sl', 'Unknown Song');
    expect(kept?.songs.map((s) => s.title)).toEqual(['Superstition', 'Ferry Lights', 'Unknown Song', 'Valerie']);
    expect(kept?.songs[0]).toMatchObject({ id: 'r1', songId: 's1', key: 'Em', bpm: 100, lyrics: 'la la', setNumber: 1 });
    expect(kept?.savedAt).toBe('2026-12-24T18:46:00.000Z');
  });
  it('a song added with no signal has its lyrics and chords; the others stay as they are', async () => {
    const there = { id: 'r9', songId: 's3', title: 'Valerie', key: 'Eb' };
    const out = await withKeptSongs([there, { songId: 's1', title: 'Superstition', setNumber: 2 }], 'u', 'b');
    expect(out[0]).toBe(there);
    expect(out[1]).toMatchObject({ songId: 's1', title: 'Superstition', key: 'Em', lyrics: 'la la', setNumber: 2 });
  });
  it('nothing kept, or not whole: null, so the page says it could not be loaded', async () => {
    expect(await keptLiveSetlist('u', 'b', 'half', '?')).toBeNull();
    expect(await keptLiveSetlist('u', 'b', 'other', '?')).toBeNull();
    expect(await keptLiveSetlist('someone', 'b', 'sl', '?')).toBeNull();
  });
});
