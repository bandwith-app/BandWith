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
import { timingFromLineTimes, parseLrc } from '../../lrc';
import { meterOf } from '../../meter';

const updates = () => db.calls.filter((c) => c.update);

beforeEach(() => {
  db.calls = [];
  db.error = null;
  db.row = null;
});

const map = { v: 1 as const, audio: 'a1b2c3d4', source: 'click' as const, segments: [{ at: 0, bpm: 120 }, { at: 16000, bpm: 92 }] };

describe('the tempo map on the song (part T)', () => {
  it('saves the map and where bar 1 is, together', async () => {
    expect(await saveTempoMap({ songId: 'song-1', tempoMap: map, firstDownbeatMs: 1234.6 })).toEqual({ error: null });
    expect(updates()).toEqual([{ table: 'songs', update: { tempo_map: map, first_downbeat_ms: 1235 }, eq: [['id', 'song-1']] }]);
  });

  it('removing it keeps "first downbeat at"; 0 is bar 1 at the file’s start (set), null none (live-ready songs §6)', async () => {
    await saveTempoMap({ songId: 'song-1', tempoMap: null, firstDownbeatMs: 0 });
    expect(updates()[0].update).toEqual({ tempo_map: null, first_downbeat_ms: 0 });
    await saveTempoMap({ songId: 'song-1', tempoMap: null, firstDownbeatMs: null });
    expect(updates()[1].update).toEqual({ tempo_map: null, first_downbeat_ms: null });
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

// Second review of the .lrc import, H1: the file's times are moments of the recording; bar 1 set later must not move them.
describe('lines timed from a .lrc file', () => {
  const words = 'Lanterns on the water\nHold the light';
  const lrc = parseLrc('[00:12.00]Lanterns on the water\n[00:40.00]Hold the light')!;
  const timing = timingFromLineTimes(lrc.times!, words, { bpm: 60, meter: meterOf('4/4'), firstDownbeatMs: null, tempo: null })!.timing;
  const row = { bpm: 60, time_signature: '4/4', chord_chart: null, audio_url: 'songs/b1/a.mp3', tempo_map: null, first_downbeat_ms: null, line_timing: timing };

  it('bar 1 at 4 s: the lines still start at 12 and 40 s', async () => {
    db.row = row;
    await saveTempoMap({ songId: 'song-1', tempoMap: null, firstDownbeatMs: 4000 });
    expect(updates()[0].update).toMatchObject({ first_downbeat_ms: 4000, line_timing: { at: [8, 36], from: 'lrc' } });
  });

  // 12-26: a line is tapped on a moment of the recording too. It stayed in ticks from bar 1, and so moved with it.
  it('lines tapped by hand: the same', async () => {
    db.row = { ...row, line_timing: { ...timing, from: undefined } };
    await saveTempoMap({ songId: 'song-1', tempoMap: null, firstDownbeatMs: 4000 });
    expect(updates()[0].update).toMatchObject({ first_downbeat_ms: 4000, line_timing: { at: [8, 36], mode: 'tap' } });
  });

  it('counted in bars: they follow the 1', async () => {
    db.row = { ...row, line_timing: { v: 1, hash: timing.hash, at: [0, 16], mode: 'bars' } };
    await saveTempoMap({ songId: 'song-1', tempoMap: null, firstDownbeatMs: 4000 });
    expect(updates()[0].update).not.toHaveProperty('line_timing');
  });
});
