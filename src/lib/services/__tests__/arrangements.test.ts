import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ calls: [] as { table: string; update?: unknown; select?: unknown; eq: [string, unknown][] }[], error: null as unknown, row: null as unknown }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const call: { table: string; update?: unknown; select?: unknown; eq: [string, unknown][] } = { table, eq: [] };
    db.calls.push(call);
    const q: any = {
      update: (v: unknown) => {
        call.update = v;
        return q;
      },
      select: (v: unknown) => {
        call.select = v;
        return q;
      },
      maybeSingle: async () => ({ data: db.row, error: db.error }),
      eq: (c: string, v: unknown) => {
        call.eq.push([c, v]);
        return q;
      },
      then: (res: (v: unknown) => void) => res({ error: db.error }),
    };
    return q;
  };
  return { supabase: { from } };
});

import { loadTrackArrangement, saveArrangement, saveTrackArrangement } from '../arrangements';

beforeEach(() => {
  db.calls = [];
  db.error = null;
  db.row = null;
});

describe('saving an arrangement (plan S3)', () => {
  const short = { v: 1 as const, order: [{ at: 1, label: 'Chorus' }] };
  it('tonight: on this gig\'s setlist row', async () => {
    expect(await saveArrangement({ scope: 'gig', rowId: 'row-1', songId: 'song-1', value: short })).toEqual({ error: null });
    expect(db.calls).toEqual([{ table: 'setlist_songs', update: { arrangement: short }, eq: [['id', 'row-1']] }]);
  });
  it('every time: on the song', async () => {
    await saveArrangement({ scope: 'song', rowId: 'row-1', songId: 'song-1', value: null });
    expect(db.calls).toEqual([{ table: 'songs', update: { arrangement: null }, eq: [['id', 'song-1']] }]);
  });
  it('no row or song to write: refused, nothing sent', async () => {
    expect((await saveArrangement({ scope: 'song', rowId: 'row-1', songId: undefined, value: null })).error).toBeTruthy();
    expect((await saveArrangement({ scope: 'gig', rowId: '', songId: 'song-1', value: null })).error).toBeTruthy();
    expect(db.calls).toHaveLength(0);
  });
  it('the error comes back', async () => {
    db.error = { message: 'permission denied' };
    expect((await saveArrangement({ scope: 'gig', rowId: 'row-1', songId: 'song-1', value: short })).error).toEqual({ message: 'permission denied' });
  });
});

// Live-ready songs, part 4 (docs/plans/live-ready-songs.md §6, D4).
describe('the sections on the track (215)', () => {
  const cut = { v: 1 as const, audio: 'a1b2c3d4', order: [{ at: 1, label: 'Chorus' }] };
  it('saved on the song, straight away; null: as written', async () => {
    expect(await saveTrackArrangement({ songId: 'song-1', value: cut })).toEqual({ error: null });
    await saveTrackArrangement({ songId: 'song-1', value: null });
    expect(db.calls).toEqual([
      { table: 'songs', update: { track_arrangement: cut }, eq: [['id', 'song-1']] },
      { table: 'songs', update: { track_arrangement: null }, eq: [['id', 'song-1']] },
    ]);
  });
  it('no song: refused, nothing sent', async () => {
    expect((await saveTrackArrangement({ songId: undefined, value: cut })).error).toBeTruthy();
    expect(db.calls).toHaveLength(0);
  });
  it('read alone from the song (the full song row is not needed)', async () => {
    db.row = { track_arrangement: cut };
    expect(await loadTrackArrangement('song-1')).toEqual({ value: cut, error: null });
    expect(db.calls[0]).toMatchObject({ table: 'songs', select: 'track_arrangement', eq: [['id', 'song-1']] });
    db.row = null;
    expect((await loadTrackArrangement('song-1')).value).toBeNull();
  });
});
