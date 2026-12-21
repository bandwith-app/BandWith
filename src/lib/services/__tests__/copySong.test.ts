import { describe, it, expect, vi, beforeEach } from 'vitest';

// Dec 20 feedback, case 55: copying a song to another band where I'm admin.
// The song's own files are copied into that band's folder (its members can't
// read the first band's folder), then migration 284's
// bw_copy_song_to_band makes the copy on the server (admin in both bands,
// everything but private notes). A copy that fails leaves no stray file.
type Call = { fn: string; args: Record<string, unknown> };
const s = vi.hoisted(() => ({
  copies: [] as Array<{ from: string; to: string }>,
  removed: [] as string[][],
  rpcs: [] as Call[],
  rpcError: null as null | { message: string; code?: string },
  copyError: null as null | { message: string },
  songs: [] as Array<{ band_id: string; title: string; artist: string | null }>,
}));
vi.mock('@/lib/supabase', () => {
  const bucket = {
    copy: async (from: string, to: string) => {
      if (s.copyError) return { data: null, error: s.copyError };
      s.copies.push({ from, to });
      return { data: { path: to }, error: null };
    },
    remove: async (paths: string[]) => {
      s.removed.push(paths);
      return { data: [], error: null };
    },
  };
  const query = () => {
    const filters: Array<(r: Record<string, unknown>) => boolean> = [];
    const b: Record<string, unknown> = {
      select: () => b,
      in: (k: string, v: unknown[]) => (filters.push((r) => v.includes(r[k])), b),
      or: () => b,
      ilike: (k: string, v: string) => (filters.push((r) => String(r[k]).toLowerCase() === v.replace(/\\/g, '').toLowerCase()), b),
      then: (res: (v: unknown) => unknown) => Promise.resolve({ data: s.songs.filter((r) => filters.every((f) => f(r))), error: null }).then(res),
    };
    return b;
  };
  return {
    supabase: {
      storage: { from: () => bucket },
      from: query,
      rpc: async (fn: string, args: Record<string, unknown>) => {
        s.rpcs.push({ fn, args });
        return s.rpcError ? { data: null, error: s.rpcError } : { data: `copy-of-${String(args.p_song_id)}-in-${String(args.p_band_id)}`, error: null };
      },
    },
    isDemoMode: false,
  };
});
vi.stubGlobal('crypto', { randomUUID: () => 'fixed-id' });

import { bandsWithSong, copySongToBands } from '../copySong';

const song = {
  id: 'song-1', band_id: 'band-a', title: 'Ferry Lights', artist: 'The Hudson Trio',
  audio_url: 'sb://song-files/band-a/audio/123-ferry-lights.mp3',
  chart_url: 'https://example.com/ferry-lights.pdf',
};

beforeEach(() => {
  s.copies = [];
  s.removed = [];
  s.rpcs = [];
  s.rpcError = null;
  s.copyError = null;
  s.songs = [];
});

describe('copySongToBands', () => {
  it('copies the stored recording into each band, then the server makes the song', async () => {
    const res = await copySongToBands(song, ['band-b', 'band-c']);
    expect(res.failed).toEqual([]);
    expect(res.copied).toEqual(['band-b', 'band-c']);
    expect(s.copies).toEqual([
      { from: 'band-a/audio/123-ferry-lights.mp3', to: 'band-b/audio/fixed-id-ferry-lights.mp3' },
      { from: 'band-a/audio/123-ferry-lights.mp3', to: 'band-c/audio/fixed-id-ferry-lights.mp3' },
    ]);
    expect(s.rpcs).toEqual([
      { fn: 'bw_copy_song_to_band', args: { p_song_id: 'song-1', p_band_id: 'band-b', p_audio_url: 'sb://song-files/band-b/audio/fixed-id-ferry-lights.mp3', p_chart_url: null } },
      { fn: 'bw_copy_song_to_band', args: { p_song_id: 'song-1', p_band_id: 'band-c', p_audio_url: 'sb://song-files/band-c/audio/fixed-id-ferry-lights.mp3', p_chart_url: null } },
    ]);
  });

  it('a refused copy removes the file it copied for that band and says which band failed', async () => {
    s.rpcError = { message: 'Only an admin of both bands can copy a song', code: '42501' };
    const res = await copySongToBands(song, ['band-b']);
    expect(res.copied).toEqual([]);
    expect(res.failed).toEqual(['band-b']);
    expect(res.error).toBeTruthy();
    expect(s.removed).toEqual([['band-b/audio/fixed-id-ferry-lights.mp3']]);
  });

  it('a file that can’t be copied stops that band before the song is made', async () => {
    s.copyError = { message: 'The resource already exists' };
    const res = await copySongToBands(song, ['band-b']);
    expect(res.failed).toEqual(['band-b']);
    expect(s.rpcs).toEqual([]);
  });
});

describe('bandsWithSong', () => {
  it('names the bands that already have this song (same title and artist)', async () => {
    s.songs = [
      { band_id: 'band-b', title: 'Ferry Lights', artist: 'The Hudson Trio' },
      { band_id: 'band-c', title: 'Ferry Lights', artist: 'Someone Else' },
    ];
    expect([...(await bandsWithSong(['band-b', 'band-c'], 'Ferry Lights', 'The Hudson Trio'))]).toEqual(['band-b']);
  });
});
