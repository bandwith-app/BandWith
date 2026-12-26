/**
 * Practice's timing for a song (Codex 12-18 #4, #5): read fresh when the
 * reader opens (an admin's line timing or track sections saved a moment ago
 * count at once), and offline from the Live pack saved on this device, which
 * keeps the tempo map the repertoire leaves out.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ select: '' as string, eq: [] as [string, unknown][], row: null as unknown, error: null as unknown, throws: false }));
vi.mock('@/lib/supabase', () => {
  const q: any = {
    select: (c: string) => ((db.select = c), q),
    eq: (c: string, v: unknown) => (db.eq.push([c, v]), q),
    maybeSingle: async () => {
      if (db.throws) throw new TypeError('Failed to fetch');
      return { data: db.row, error: db.error };
    },
  };
  return { supabase: { from: () => q } };
});
const packs = vi.hoisted(() => ({ listPacks: vi.fn(async (_userId: string | null | undefined) => [] as unknown[]) }));
vi.mock('@/lib/livePackStore', () => packs);

import { loadPracticeTiming } from '../practiceTiming';

const MAP = { v: 1, audio: 'song-files/ferry.m4a', source: 'tap', segments: [{ at: 0, bpm: 120 }, { at: 17000, bpm: 92 }] };

beforeEach(() => {
  db.select = '';
  db.eq = [];
  db.row = null;
  db.error = null;
  db.throws = false;
  packs.listPacks.mockReset();
  packs.listPacks.mockResolvedValue([]);
});

describe('loadPracticeTiming', () => {
  it('online: the tempo map, bar 1, the synced lines and the track sections, as saved now', async () => {
    db.row = { audio_url: 'sb://song-files/ferry.m4a', tempo_map: MAP, first_downbeat_ms: 1000, line_timing: { v: 1, at: [0, 4] }, track_arrangement: { v: 1 } };
    const t = await loadPracticeTiming({ songId: 'song-1', audio: 'sb://song-files/ferry.m4a', userId: 'me' });
    expect(db.select).toBe('audio_url, tempo_map, first_downbeat_ms, line_timing, track_arrangement, backing_track, other_audio_url, other_audio_timing');
    expect(db.eq).toEqual([['id', 'song-1']]);
    expect(t).toEqual({ tempoMap: MAP, firstDownbeatMs: 1000, lineTiming: { v: 1, at: [0, 4] }, trackArrangement: { v: 1 }, fresh: true });
    expect(packs.listPacks).not.toHaveBeenCalled();
  });

  it('a song with two files (335): each its own timing, whichever is in front', async () => {
    const [take, track] = ['sb://song-files/b/audio/take.m4a', 'sb://song-files/b/track/track.m4a'];
    db.row = { audio_url: track, other_audio_url: take, backing_track: true, first_downbeat_ms: 300, tempo_map: null, line_timing: null, track_arrangement: null, other_audio_timing: { first_downbeat_ms: 1200, tempo_map: { ...MAP, audio: 'song-files/b/audio/take.m4a' }, line_timing: { v: 1, at: [0] } } };
    expect(await loadPracticeTiming({ songId: 'song-1', audio: track, userId: 'me' })).toMatchObject({ firstDownbeatMs: 300, tempoMap: null });
    expect(await loadPracticeTiming({ songId: 'song-1', audio: take, userId: 'me' })).toMatchObject({ firstDownbeatMs: 1200, tempoMap: { source: 'tap' }, lineTiming: { v: 1, at: [0] } });
    expect(await loadPracticeTiming({ songId: 'song-1', audio: 'sb://song-files/b/audio/gone.m4a', userId: 'me' })).toBeNull();
  });

  it('offline: the Live pack on this device gives the tempo map and bar 1 of the same recording', async () => {
    db.throws = true;
    packs.listPacks.mockResolvedValue([
      { songs: [{ songId: 'other', audio: 'sb://song-files/ferry.m4a', tempoMap: { v: 9 } }] },
      { songs: [{ songId: 'song-1', audio: 'sb://song-files/old.m4a', tempoMap: { v: 8 } }, { songId: 'song-1', audio: 'sb://song-files/ferry.m4a', tempoMap: MAP, firstDownbeatMs: 1000 }] },
    ]);
    const t = await loadPracticeTiming({ songId: 'song-1', audio: 'sb://song-files/ferry.m4a', userId: 'me' });
    expect(packs.listPacks).toHaveBeenCalledWith('me');
    expect(t).toEqual({ tempoMap: MAP, firstDownbeatMs: 1000, fresh: false });
  });

  it('an error from the server is offline too; nothing saved for this recording: nothing', async () => {
    db.error = { message: 'network' };
    packs.listPacks.mockResolvedValue([{ songs: [{ songId: 'song-1', audio: 'sb://song-files/old.m4a', tempoMap: MAP }] }]);
    expect(await loadPracticeTiming({ songId: 'song-1', audio: 'sb://song-files/ferry.m4a', userId: 'me' })).toBeNull();
    expect(await loadPracticeTiming({ songId: 'song-1', audio: null, userId: 'me' })).toBeNull();
  });

  it('offline: the newest pack with this recording decides, a tempo map removed since included (Codex round 2, #5)', async () => {
    db.throws = true;
    const OLD = { ...MAP, segments: [{ at: 0, bpm: 100 }] };
    packs.listPacks.mockResolvedValue([
      { savedAt: '2026-12-10T10:00:00Z', songs: [{ songId: 'song-1', audio: 'sb://song-files/ferry.m4a', tempoMap: OLD, firstDownbeatMs: 5000 }] },
      { savedAt: '2026-12-17T10:00:00Z', songs: [{ songId: 'song-1', audio: 'sb://song-files/ferry.m4a', tempoMap: MAP, firstDownbeatMs: 1000 }] },
      { savedAt: '2026-12-12T10:00:00Z', songs: [{ songId: 'song-1', audio: 'sb://song-files/ferry.m4a', tempoMap: OLD, firstDownbeatMs: 5000 }] },
    ]);
    expect(await loadPracticeTiming({ songId: 'song-1', audio: 'sb://song-files/ferry.m4a', userId: 'me' })).toEqual({ tempoMap: MAP, firstDownbeatMs: 1000, fresh: false });
    // The newest pack has no map any more (removed): none, not an older one.
    packs.listPacks.mockResolvedValue([
      { savedAt: '2026-12-10T10:00:00Z', songs: [{ songId: 'song-1', audio: 'sb://song-files/ferry.m4a', tempoMap: OLD, firstDownbeatMs: 5000 }] },
      { savedAt: '2026-12-17T10:00:00Z', songs: [{ songId: 'song-1', audio: 'sb://song-files/ferry.m4a' }] },
    ]);
    expect(await loadPracticeTiming({ songId: 'song-1', audio: 'sb://song-files/ferry.m4a', userId: 'me' })).toEqual({ tempoMap: null, firstDownbeatMs: null, fresh: false });
  });

  it('Codex round 4 #5: the song has another recording now (replaced since this list was read): none of its timing for this file', async () => {
    db.row = { audio_url: 'sb://song-files/new-take.m4a', tempo_map: null, first_downbeat_ms: 5000, line_timing: null, track_arrangement: null };
    expect(await loadPracticeTiming({ songId: 'song-1', audio: 'sb://song-files/ferry.m4a', userId: 'me' })).toBeNull();
    expect(packs.listPacks).not.toHaveBeenCalled();
    // No recording followed (Play at the BPM): the lines as saved now, whatever the file.
    expect(await loadPracticeTiming({ songId: 'song-1', audio: null, userId: 'me' })).toMatchObject({ firstDownbeatMs: 5000, fresh: true });
  });
});

