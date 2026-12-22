import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({
  calls: [] as { table: string; update?: unknown; select?: string; eq: [string, unknown][] }[],
  error: null as unknown,
  row: null as unknown,
}));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    const call = { table, eq: [] as [string, unknown][] } as (typeof db.calls)[number];
    db.calls.push(call);
    const q: any = {
      update: (v: unknown) => ((call.update = v), q),
      select: (c: string) => ((call.select = c), q),
      eq: (c: string, v: unknown) => (call.eq.push([c, v]), q),
      maybeSingle: async () => ({ data: db.row, error: db.error }),
      then: (res: (v: unknown) => void) => res({ error: db.error }),
    };
    return q;
  };
  return { supabase: { from } };
});

import { loadTempoMap, saveTempoMap } from '../tempoMaps';

beforeEach(() => {
  db.calls = [];
  db.error = null;
  db.row = null;
});

const map = { v: 1 as const, audio: 'a1b2c3d4', source: 'click' as const, segments: [{ at: 0, bpm: 120 }, { at: 16000, bpm: 92 }] };

describe('the tempo map on the song (part T)', () => {
  it('saves the map and where bar 1 is, together', async () => {
    expect(await saveTempoMap({ songId: 'song-1', tempoMap: map, firstDownbeatMs: 1234.6 })).toEqual({ error: null });
    expect(db.calls).toEqual([{ table: 'songs', update: { tempo_map: map, first_downbeat_ms: 1235 }, eq: [['id', 'song-1']] }]);
  });

  it('removing it keeps "first downbeat at"; 0 is bar 1 at the file’s start (set), null none (live-ready songs §6)', async () => {
    await saveTempoMap({ songId: 'song-1', tempoMap: null, firstDownbeatMs: 0 });
    expect(db.calls[0].update).toEqual({ tempo_map: null, first_downbeat_ms: 0 });
    await saveTempoMap({ songId: 'song-1', tempoMap: null, firstDownbeatMs: null });
    expect(db.calls[1].update).toEqual({ tempo_map: null, first_downbeat_ms: null });
  });

  it('loads bar 1 at the file’s start as 0, not none', async () => {
    db.row = { tempo_map: null, first_downbeat_ms: 0 };
    expect((await loadTempoMap('song-1')).firstDownbeatMs).toBe(0);
  });

  it('no song: nothing sent', async () => {
    expect((await saveTempoMap({ songId: undefined, tempoMap: map, firstDownbeatMs: 0 })).error).toBeTruthy();
    expect(db.calls).toEqual([]);
  });

  it('a database error comes back', async () => {
    db.error = new Error('denied');
    expect((await saveTempoMap({ songId: 'song-1', tempoMap: map, firstDownbeatMs: 0 })).error).toEqual(new Error('denied'));
  });

  it('loads what the song has (bad shapes: none)', async () => {
    db.row = { tempo_map: map, first_downbeat_ms: 800 };
    expect(await loadTempoMap('song-1')).toEqual({ tempoMap: map, firstDownbeatMs: 800, bar1On: 'a1b2c3d4', error: null });
    expect(db.calls[0]).toMatchObject({ table: 'songs', select: 'tempo_map, first_downbeat_ms', eq: [['id', 'song-1']] });
    db.row = { tempo_map: 'x', first_downbeat_ms: null };
    expect(await loadTempoMap('song-1')).toEqual({ tempoMap: null, firstDownbeatMs: null, bar1On: null, error: null });
  });
});
