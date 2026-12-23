// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const me = vi.hoisted(() => ({ id: 'me' }));
const svc = vi.hoisted(() => ({ getSongs: vi.fn(), getSetlists: vi.fn(), getSetlist: vi.fn() }));
vi.mock('@/lib/services/songs', () => svc);
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false, getSessionOfflineSafe: async () => ({ session: { user: { id: me.id } } }), getSafeUser: async () => ({ data: { user: { id: me.id } } }) }));
import { keepRepertoire, keptSongCounts, readRepertoire, refreshKeptRepertoire, REPERTOIRE_MAX_AGE_MS } from '../repertoire';

const song = (id: string, status: string) => ({ id, band_id: 'b', title: id, status }) as never;
beforeEach(() => {
  localStorage.clear();
  me.id = 'me';
  svc.getSongs.mockReset().mockResolvedValue({ data: [song('new', 'ready')], error: null });
  svc.getSetlists.mockReset().mockResolvedValue({ data: [], error: null });
});

describe('the repertoire kept on the phone (Dec 23)', () => {
  it('Home counts it as the server does: archived songs left out', async () => {
    await keepRepertoire('me', 'b', { songs: [song('1', 'ready'), song('2', 'learning'), song('3', 'suggested'), song('4', 'archived')], setlists: [], savedAt: 1 });
    expect(await keptSongCounts('me', 'b')).toEqual({ all: 3, ready: 1, learning: 1 });
  });
  it('nothing kept, or another account’s: unknown, never zero', async () => {
    me.id = 'other';
    await keepRepertoire('other', 'b', { songs: [song('1', 'ready')], setlists: [], savedAt: 1 });
    me.id = 'me';
    expect(await keptSongCounts('other', 'b')).not.toBeNull();
    expect(await keptSongCounts('me', 'b')).toBeNull();
  });
  it('read again once it is 3 hours old, not before', async () => {
    const now = 1_000_000_000;
    await keepRepertoire('me', 'b', { songs: [], setlists: [], savedAt: now - REPERTOIRE_MAX_AGE_MS + 1000 });
    await refreshKeptRepertoire('me', 'b', now);
    expect(svc.getSongs).not.toHaveBeenCalled();
    await refreshKeptRepertoire('me', 'b', now + 2000);
    expect((await readRepertoire('me', 'b'))?.songs.map((s) => s.id)).toEqual(['new']);
    expect(REPERTOIRE_MAX_AGE_MS).toBeLessThanOrEqual(3 * 3600_000);
  });
  it('a setlist whose songs couldn’t be read: the ones it had stay, and it is asked again soon', async () => {
    const rows = [{ id: 'r', setlist_id: 'l', song_id: '1', position: 1, set_number: 1 }] as never;
    await keepRepertoire('me', 'b', { songs: [song('1', 'ready')], setlists: [{ id: 'l', name: 'Rooftop Set', rows } as never], savedAt: 1 });
    svc.getSetlists.mockResolvedValue({ data: [{ id: 'l', name: 'Rooftop Set (new)' }], error: null });
    expect(await refreshKeptRepertoire('me', 'b', 9e12)).toBe(false);
    expect((await readRepertoire('me', 'b'))?.savedAt).toBe(1);
    // Repertoire opened in the same moment keeps its lists: still with songs to open offline.
    await keepRepertoire('me', 'b', { songs: [song('1', 'ready')], setlists: [{ id: 'l', name: 'Rooftop Set (new)' } as never], savedAt: 2 });
    expect((await readRepertoire('me', 'b'))?.setlists[0]).toMatchObject({ name: 'Rooftop Set (new)', rows });
  });
});
