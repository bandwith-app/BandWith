import { describe, it, expect, vi } from 'vitest';

const svc = vi.hoisted(() => ({
  getSongs: vi.fn(async (..._args: unknown[]) => ({ data: [{ id: 's1', title: 'A' }], error: null })),
  getSetlists: vi.fn(async (..._args: unknown[]) => ({ data: [{ id: 'sl-1', name: 'Main' }, { id: 'sl-2', name: 'Encore' }], error: null })),
  getSetlist: vi.fn(),
  getSetlistSongIds: vi.fn(async (..._args: unknown[]) => ({ data: new Map([['sl-1', ['s1', 's2']]]), error: null })),
}));
vi.mock('@/lib/services/songs', () => svc);
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/sessionUser', () => ({ sessionUserId: async () => 'me' }));
const kept = vi.hoisted(() => ({ v: null as unknown }));
vi.mock('@/lib/offline/repertoire', () => ({ readRepertoire: async () => kept.v }));

import { loadRehearsalLibrary } from '../rehearsalLibrary';

describe('loadRehearsalLibrary (rehearsal wizard)', () => {
  it('loads songs without lyrics and every setlist order in one query, not one full setlist each', async () => {
    const lib = await loadRehearsalLibrary('band-1');
    expect(svc.getSongs).toHaveBeenCalledWith('band-1', expect.objectContaining({ columns: 'list' }));
    expect(svc.getSetlist).not.toHaveBeenCalled();
    expect(svc.getSetlistSongIds).toHaveBeenCalledTimes(1);
    expect(svc.getSetlistSongIds).toHaveBeenCalledWith(['sl-1', 'sl-2']);
    expect(lib.songs.map((s) => s.id)).toEqual(['s1']);
    expect(lib.setlists.map((s) => [s.setlist.id, s.songIds])).toEqual([
      ['sl-1', ['s1', 's2']],
      ['sl-2', []],
    ]);
  });

  // Dec 26: with no signal the wizard had no songs and no setlists, though Repertoire opens them.
  it('no signal: the repertoire kept here, also as 1.1.0 kept it (no key in a setlist)', async () => {
    const off = { data: null, error: new TypeError('Failed to fetch') };
    svc.getSongs.mockResolvedValueOnce(off as never);
    svc.getSetlists.mockResolvedValueOnce(off as never);
    svc.getSetlistSongIds.mockResolvedValueOnce({ data: new Map(), error: null } as never);
    kept.v = {
      savedAt: 1,
      songs: [{ id: 's1', title: 'Harbor Lights' }, { id: 's2', title: 'Paper Boats' }, { id: 's3', title: 'Old one', status: 'archived' }],
      setlists: [
        { id: 'sl-1', name: 'Main', rows: [{ id: 'r1', song_id: 's2' }, { id: 'r2', song_id: 's1' }] },
        { id: 'sl-2', name: 'Encore', rows: [{ id: 'r3', song_id: 's1', key: 'D' }] },
      ],
    };
    const lib = await loadRehearsalLibrary('band-1');
    expect(lib.songs.map((s) => s.title)).toEqual(['Harbor Lights', 'Paper Boats']);
    expect(lib.setlists.map((s) => [s.setlist.name, s.songIds, s.keys])).toEqual([
      ['Main', ['s2', 's1'], {}],
      ['Encore', ['s1'], { s1: 'D' }],
    ]);
    // It says how old it is.
    expect(lib.savedAt).toBe(1);
  });

  it('no signal: a setlist whose songs were never kept says so, not "0 songs"; an older copy of one, its day', async () => {
    svc.getSongs.mockResolvedValueOnce({ data: null, error: new TypeError('Failed to fetch') } as never);
    svc.getSetlists.mockResolvedValueOnce({ data: null, error: new TypeError('Failed to fetch') } as never);
    svc.getSetlistSongIds.mockResolvedValueOnce({ data: new Map(), error: null } as never);
    kept.v = { savedAt: 9, songs: [], setlists: [{ id: 'sl-1', name: 'Main' }, { id: 'sl-2', name: 'Encore', rowsAt: 4, rows: [{ id: 'r3', song_id: 's1' }] }] };
    const lib = await loadRehearsalLibrary('band-1');
    expect(lib.setlists.map((s) => [s.setlist.name, s.unread, s.savedAt])).toEqual([['Main', true, undefined], ['Encore', undefined, 4]]);
  });

  it('nothing read and nothing kept: said, never an empty repertoire', async () => {
    svc.getSongs.mockResolvedValueOnce({ data: null, error: new TypeError('Failed to fetch') } as never);
    svc.getSetlists.mockResolvedValueOnce({ data: null, error: new TypeError('Failed to fetch') } as never);
    kept.v = null;
    expect(await loadRehearsalLibrary('band-1')).toEqual({ unread: true, songs: [], setlists: [] });
    expect((await loadRehearsalLibrary('band-1')).unread).toBeUndefined();
  });
});
