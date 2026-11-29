import { describe, it, expect, beforeEach, vi } from 'vitest';
import { buildSeed } from '../seed';
import {
  addTempoTestSong,
  DEMO_FIXTURE_KEY,
  TEMPO_TEST_AUDIO,
  TEMPO_TEST_CHART,
  TEMPO_TEST_MAP,
  TEMPO_TEST_SONG_ID,
  TEMPO_TEST_FIXTURE,
} from '../fixtures/tempoTestSong';
import { tempoMapFor, firstBarBpm } from '@/lib/tempoMap';
import { buildTimeline, barStarts } from '@/lib/playhead';
import { parseMidiTempo, midiSegments } from '@/lib/tempoSources';
import { meterOf } from '@/lib/meter';

const TONIGHT = '10000190-0000-4000-8000-000000000400';
// The app's tsconfig has no Node types: fs comes in untyped, by a name.
const nodeFs = 'node:fs';
const readAsset = async (name: string): Promise<Uint8Array> => {
  const fs = (await import(/* @vite-ignore */ nodeFs)) as { readFileSync: (p: string) => Uint8Array };
  // vitest runs from the repo root.
  const root = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
  return new Uint8Array(fs.readFileSync(`${root}/e2e/assets/tempo/${name}`));
};

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

describe('Demo fixture: the 2-tempo test song (part T emulator gate)', () => {
  it('adds the song once, first in tonight’s gig setlist', () => {
    const db = buildSeed();
    expect(addTempoTestSong(db)).toBe(true);
    expect(addTempoTestSong(db)).toBe(false);
    expect(db.songs.filter((s) => s.id === TEMPO_TEST_SONG_ID)).toHaveLength(1);
    const first = db.setlist_songs.filter((r) => r.setlist_id === TONIGHT).sort((a, b) => a.position - b.position)[0];
    expect(first.song_id).toBe(TEMPO_TEST_SONG_ID);
  });

  it('its map is for its own track and gives the Bridge its 92 (bar 9 at 0:17 in the file)', () => {
    expect(tempoMapFor(TEMPO_TEST_MAP, TEMPO_TEST_AUDIO)).not.toBeNull();
    const song = { bpm: 120, audio: TEMPO_TEST_AUDIO, tempoMap: TEMPO_TEST_MAP, firstDownbeatMs: 1000, chart: TEMPO_TEST_CHART };
    expect(firstBarBpm(song, { marks: true })).toBe(120);
    const tl = buildTimeline({ chart: TEMPO_TEST_CHART as never, bpm: 120, timeSignature: '4/4', tempoMap: { segments: TEMPO_TEST_MAP.segments, firstDownbeatMs: 1000 } })!;
    expect(tl.bars).toHaveLength(16);
    expect(tl.bars.slice(8).every((b) => Math.abs((b.tempo ?? 1) - 92 / 120) < 1e-6)).toBe(true);
    expect(Math.round(barStarts(tl, 120)[8]) + 1000).toBe(17000);
  });

  it('the committed MIDI file says the same: 120, then 92 at 17 s, first note on bar 1', async () => {
    const midi = parseMidiTempo(await readAsset('hudson-line-tempo.mid'))!;
    expect(midi.firstNoteMs).toBe(1000);
    expect(midiSegments(midi, meterOf('4/4')).map((s) => [Math.round(s.at), Math.round(s.bpm)])).toEqual([
      [0, 120],
      [17000, 92],
    ]);
  });

  it('the demo loads it only when asked; demo storage serves its files from the dev server', async () => {
    let { createDemoClient } = await import('../demoClient');
    let client = createDemoClient() as any;
    expect((await client.from('songs').select('id').eq('id', TEMPO_TEST_SONG_ID)).data).toEqual([]);
    expect((await client.storage.from('song-files').createSignedUrl('band/audio/x.mp3', 60)).data.signedUrl).toBe('');

    localStorage.clear();
    localStorage.setItem(DEMO_FIXTURE_KEY, TEMPO_TEST_FIXTURE);
    vi.resetModules();
    ({ createDemoClient } = await import('../demoClient'));
    client = createDemoClient() as any;
    const { data } = await client.from('songs').select('id, title, audio_url, tempo_map, first_downbeat_ms').eq('id', TEMPO_TEST_SONG_ID);
    expect(data[0]).toMatchObject({ title: 'Hudson Line (tempo test)', audio_url: TEMPO_TEST_AUDIO, first_downbeat_ms: 1000, tempo_map: TEMPO_TEST_MAP });
    const path = TEMPO_TEST_AUDIO.replace('sb://song-files/', '');
    expect((await client.storage.from('song-files').createSignedUrl(path, 3600)).data.signedUrl).toBe(`${window.location.origin}/e2e/assets/tempo/hudson-line-track.m4a`);
  });
});
