import { beforeEach, describe, expect, it, vi } from 'vitest';

// 335: a song's two files change places. A timing goes with the file it was made on, never onto the other one.
const db = vi.hoisted(() => ({ writes: [] as { update: Record<string, unknown>; eq: [string, unknown][] }[], row: {} as Record<string, unknown> }));
vi.mock('@/lib/supabase', () => {
  const from = () => {
    const call = { update: null as unknown as Record<string, unknown>, eq: [] as [string, unknown][] };
    const landed = () => call.eq.every(([c, v]) => c === 'id' || db.row[c] === v);
    const q: any = {
      update: (v: Record<string, unknown>) => ((call.update = v), db.writes.push(call), q),
      select: () => q,
      eq: (c: string, v: unknown) => (call.eq.push([c, v]), q),
      maybeSingle: async () => ({ data: db.row, error: null }),
      then: (res: (v: unknown) => unknown) => Promise.resolve({ data: landed() ? [{ id: 'song-1' }] : [], error: null }).then(res),
    };
    return q;
  };
  return { supabase: { from } };
});

import { saveTrackArrangement } from '../arrangements';
import { saveLineTiming } from '../lineTimings';
import { saveTempoMap } from '../tempoMaps';
import { asLineTiming } from '../../lineTiming';
import { audioKey } from '../../tempoMap';
import { bar1Marker } from '../../trackBar1';

const [TAKE, TRACK] = ['sb://song-files/velvet/audio/1-take.mp3', 'sb://song-files/velvet/track/2-track.wav'];
const lines = { v: 1 as const, hash: 'words', at: [0, 16], mode: 'tap' as const };

beforeEach(() => {
  db.writes = [];
  db.row = { id: 'song-1', bpm: 60, audio_url: TRACK, tempo_map: null, first_downbeat_ms: null, line_timing: { ...lines, from: 'lrc', ms: [0, 16000] } };
});

describe('a timing and its file', () => {
  it('lines say whose they are, and are read with it', async () => {
    await saveLineTiming({ songId: 'song-1', audio: TAKE, lineTiming: lines });
    expect(db.writes[0].update).toEqual({ line_timing: { ...lines, audio: audioKey(TAKE) } });
    expect(asLineTiming(db.writes[0].update.line_timing)).toEqual({ ...lines, audio: audioKey(TAKE) });
    await saveLineTiming({ songId: 'song-1', lineTiming: lines });
    expect(db.writes[1].update).toEqual({ line_timing: lines });
  });
  it('a tempo made on the file that is now the other one: sent with its mark, without the lines of the one in front', async () => {
    expect((await saveTempoMap({ songId: 'song-1', audio: TAKE, tempoMap: bar1Marker(TAKE), firstDownbeatMs: 4000 })).error).toBeNull();
    expect(db.writes[0].update).toEqual({ tempo_map: bar1Marker(TAKE), first_downbeat_ms: 4000 });
    await saveTempoMap({ songId: 'song-1', audio: TRACK, tempoMap: bar1Marker(TRACK), firstDownbeatMs: 4000 });
    expect(db.writes[1].update).toHaveProperty('line_timing');
  });
  it('taking a timing away: only from the file it was taken from', async () => {
    const all = (audio: string) => [
      () => saveLineTiming({ songId: 'song-1', audio, lineTiming: null }),
      () => saveTrackArrangement({ songId: 'song-1', audio, value: null }),
      () => saveTempoMap({ songId: 'song-1', audio, tempoMap: null, firstDownbeatMs: null }),
    ];
    for (const save of all(TRACK)) expect((await save()).error).toBeNull();
    for (const save of all(TAKE)) expect(((await save()).error as Error).message).toBe('Changed elsewhere. Reload to see the latest.');
    for (const w of db.writes) expect(w.eq.map(([c]) => c)).toEqual(['id', 'audio_url']);
  });
});
