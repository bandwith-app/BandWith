/**
 * Demo-mode fixture for the live v2 part T device gate (#367): "Hudson Line
 * (tempo test)", a song whose backing track changes tempo once. It has 1 s
 * of silence, then 8 bars of 4/4 at 120 (bar 1 at 1000 ms in the file), then
 * 8 bars at 92 from 17000 ms. The tempo map was made from the click stem.
 *
 * Demo only (development builds, no Supabase). Turn it on with localStorage
 * `bw-demo-fixture` = 'tempo-test' or the URL `?demo-fixture=tempo-test`.
 * It goes first in tonight's gig setlist ("Rooftop set") in the demo band.
 * The files are e2e/assets/tempo/, served by the dev server: demo storage
 * hands them out for the song's stored refs (demoFileUrl).
 * Steps: e2e/assets/tempo/README.md.
 */
import { addMySongs, MY_SONGS_EMPTY_FIXTURE, MY_SONGS_FIXTURE } from './mySongs';
import type { DemoDB } from '../seed';
import { audioKey, type TempoMap } from '@/lib/tempoMap';
import { addDemoScores, SCORES_FIXTURE } from './demoScores';

export const DEMO_FIXTURE_KEY = 'bw-demo-fixture';
export const TEMPO_TEST_FIXTURE = 'tempo-test';

export const TEMPO_TEST_SONG_ID = 'ce000000-0000-4000-8000-000000000001';
export const TEMPO_TEST_ROW_ID = 'ce000000-0000-4000-8000-000000000002';
export const TEMPO_TEST_TITLE = 'Hudson Line (tempo test)';
/** Tonight's gig setlist in the seed ("Rooftop set", seed id(400)). */
const TONIGHT_SETLIST = '10000190-0000-4000-8000-000000000400';

const ASSETS = '/e2e/assets/tempo';
/** Stored paths in the demo's song-files bucket → the dev server's files. */
export const DEMO_FIXTURE_FILES: Record<string, string> = {
  'demo-fixtures/tempo/hudson-line-track.m4a': `${ASSETS}/hudson-line-track.m4a`,
  'demo-fixtures/tempo/hudson-line-click.m4a': `${ASSETS}/hudson-line-click.m4a`,
  'demo-fixtures/tempo/hudson-line-tempo.mid': `${ASSETS}/hudson-line-tempo.mid`,
};
export const TEMPO_TEST_AUDIO = 'sb://song-files/demo-fixtures/tempo/hudson-line-track.m4a';

/** The map T1 makes from hudson-line-click.m4a (checked in tempoTestSong.test.ts). */
export const TEMPO_TEST_MAP: TempoMap = {
  v: 1,
  audio: audioKey(TEMPO_TEST_AUDIO),
  source: 'click',
  segments: [
    { at: 1000, bpm: 120 },
    { at: 17000, bpm: 92 },
  ],
};

const bars = (chords: string[]) => chords.map((c) => ({ chords: [c] }));
export const TEMPO_TEST_CHART = {
  v: 1,
  source: 'ireal',
  title: TEMPO_TEST_TITLE,
  key: 'C',
  bpm: 120,
  time: '4/4',
  sections: [
    { label: 'Verse', bars: bars(['C', 'F', 'G', 'C', 'C', 'F', 'G', 'C']) },
    { label: 'Bridge', bars: bars(['A-', 'F', 'C', 'G', 'A-', 'F', 'C', 'G']) },
  ],
};

/**
 * The file a demo stored ref points to, on the app's own origin (the dev
 * server, or the demo build with e2e/assets/tempo copied in); '' for any
 * other path, as before.
 */
export const demoFileUrl = (bucket: string, path: string): string => {
  const file = bucket === 'song-files' ? DEMO_FIXTURE_FILES[path] : undefined;
  if (!file) return '';
  try {
    return new URL(file, window.location.origin).toString();
  } catch {
    return file;
  }
};

/** The fixture this device asked for (localStorage, or the URL once: it is then remembered). */
export function requestedFixture(): string | null {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('demo-fixture');
    if (fromUrl) localStorage.setItem(DEMO_FIXTURE_KEY, fromUrl);
    return localStorage.getItem(DEMO_FIXTURE_KEY);
  } catch {
    return null;
  }
}

/**
 * Adds the song (once) and puts it first in tonight's setlist. Returns
 * whether anything changed.
 */
export function addTempoTestSong(db: DemoDB, now = new Date().toISOString()): boolean {
  const setlist = db.setlists?.find((s) => s.id === TONIGHT_SETLIST);
  if (!setlist || !db.songs || !db.setlist_songs) return false;
  let changed = false;
  if (!db.songs.some((s) => s.id === TEMPO_TEST_SONG_ID)) {
    db.songs.push({
      id: TEMPO_TEST_SONG_ID,
      band_id: setlist.band_id,
      title: TEMPO_TEST_TITLE,
      artist: 'BandWith QA',
      duration_seconds: 39,
      bpm: 120,
      key: 'C',
      genre: 'Test',
      category: 'repertoire',
      status: 'ready',
      priority: 'normal',
      times_played: 0,
      added_by: setlist.created_by,
      lyrics: null,
      notes: 'Tempo map test: 8 bars at 120, then 8 at 92 from 0:17.',
      chord_chart: TEMPO_TEST_CHART,
      time_signature: '4/4',
      count_in_bars: 1,
      pickup_beats: 0,
      backing_track: true,
      line_timing: null,
      audio_url: TEMPO_TEST_AUDIO,
      first_downbeat_ms: 1000,
      tempo_map: TEMPO_TEST_MAP,
      created_at: now,
      updated_at: now,
    });
    changed = true;
  }
  if (!db.setlist_songs.some((r) => r.id === TEMPO_TEST_ROW_ID)) {
    db.setlist_songs.push({
      id: TEMPO_TEST_ROW_ID,
      setlist_id: TONIGHT_SETLIST,
      song_id: TEMPO_TEST_SONG_ID,
      position: 0,
      set_number: 1,
      notes: null,
      created_at: now,
    });
    setlist.song_count = (Number(setlist.song_count) || 0) + 1;
    changed = true;
  }
  return changed;
}

/** The fixtures this device asked for, on the demo's data (demoClient getDB). */
export function applyDemoFixtures(db: DemoDB): boolean {
  const asked = requestedFixture();
  if (asked === SCORES_FIXTURE) return addDemoScores(db);
  if (asked === MY_SONGS_FIXTURE || asked === MY_SONGS_EMPTY_FIXTURE) return addMySongs(db, asked === MY_SONGS_EMPTY_FIXTURE);
  return asked === TEMPO_TEST_FIXTURE ? addTempoTestSong(db) : false;
}
