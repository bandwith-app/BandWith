import { describe, expect, it } from 'vitest';
import { liveReadiness, readinessOfSong, readinessOfLiveSong, setlistReadiness, type ReadinessSong } from '../liveReadiness';
import { lyricsHash, timingFromBars } from '../lineTiming';
import { audioKey } from '../tempoMap';
import { chartSong, chordsOverWords, rowThenLines } from '../__fixtures__/liveReadySongs';

// Live-ready songs (docs/plans/live-ready-songs.md §4): what a song is missing to be followed live.
const ready: ReadinessSong = {
  bpm: 120,
  lyrics: rowThenLines.lyrics,
  audio: 'band/s1/ferry-lights.m4a',
  firstDownbeatMs: 1_840,
  // 12 bars at 120 BPM = 24 s written; a 30 s track is within ×1.5.
  durationSeconds: 30,
  lineTiming: timingFromBars(rowThenLines.lyrics, [0, 2, 2, 2, 2, 0, 2, 2], 4),
};
const status = (song: ReadinessSong) => Object.fromEntries(liveReadiness(song).checks.map((c) => [c.key, [c.status, c.detail]]));

describe('Ready for live: the checks', () => {
  it('a song with everything: every check ok, nothing to fix', () => {
    const r = liveReadiness(ready);
    expect(r.checks.map((c) => c.key)).toEqual(['tempo', 'bar1', 'chords', 'lines', 'length']);
    expect(r.checks.every((c) => c.status === 'ok')).toBe(true);
    expect(r).toMatchObject({ toFix: 0, ready: true, follows: true });
  });

  it('tempo: no BPM is a fix (the song does not follow at all)', () => {
    const r = liveReadiness({ ...ready, bpm: null });
    expect(status({ ...ready, bpm: null }).tempo).toEqual(['fix', 'missing']);
    expect(r).toMatchObject({ follows: false, ready: false, toFix: 1 });
  });

  it('bar 1: fine with no track or with bar 1 set; a track with no bar 1 is a fix', () => {
    expect(status({ ...ready, audio: null }).bar1).toEqual(['ok', 'noTrack']);
    expect(status(ready).bar1).toEqual(['ok', 'set']);
    expect(status({ ...ready, firstDownbeatMs: 0 }).bar1).toEqual(['ok', 'set']);
    expect(status({ ...ready, firstDownbeatMs: null }).bar1).toEqual(['fix', 'unset']);
  });

  it('chords: a song with only a PDF or photos has them on its pages, and so do plain words with one', () => {
    const pages = 'sb://song-files/b1/chart/1.pdf';
    expect(status({ bpm: 96, pages }).chords).toEqual(['ok', 'pages']);
    expect(status({ bpm: 96, lyrics: 'Just words', pages }).chords).toEqual(['ok', 'pages']);
    expect(status({ ...ready, pages }).chords).toEqual(status(ready).chords);
    expect(readinessOfSong({ bpm: 96, chart_url: pages }).checks.find((c) => c.key === 'chords')?.detail).toBe('pages');
    expect(readinessOfLiveSong({ title: 'Harbor Lights', bpm: 96, score: pages }).checks.find((c) => c.key === 'chords')?.detail).toBe('pages');
  });

  it('chords: a chart, inline chords or chord rows are placed; words only, or nothing at all, is information', () => {
    expect(status({ ...ready, lyrics: chartSong.lyrics, chart: chartSong.chart }).chords).toEqual(['ok', 'chart']);
    expect(status({ ...ready, lyrics: chordsOverWords.lyrics, lineTiming: null }).chords).toEqual(['ok', 'inline']);
    expect(status(ready).chords).toEqual(['ok', 'rows']);
    expect(status({ ...ready, lyrics: '# Verse\nNo chords at all here\nJust the words', lineTiming: null }).chords).toEqual(['info', 'none']);
    const empty = liveReadiness({ ...ready, lyrics: '', lineTiming: null });
    // No lyrics and no chart (hub, #448 point 3): information. Live still plays the track, the click and the bars.
    expect(status({ ...ready, lyrics: '', lineTiming: null }).chords).toEqual(['info', 'nothing']);
    expect(empty.toFix).toBe(0);
    expect(empty.ready).toBe(true);
    expect(empty.follows).toBe(false);
  });

  it('lines: a valid "Sync lines" timing is ok; none: estimated (information); made for other words: a fix', () => {
    expect(status(ready).lines).toEqual(['ok', 'synced']);
    expect(status({ ...ready, lineTiming: null }).lines).toEqual(['info', 'estimated']);
    // Made for other words (Sync lines, part 3): to sync again, a fix.
    expect(status({ ...ready, lineTiming: { ...ready.lineTiming as object, hash: 'deadbeef' } }).lines).toEqual(['fix', 'stale']);
    expect(lyricsHash(rowThenLines.lyrics)).toBe('f0bd74e3');
  });

  it('lines: a song without words has nothing to time, so it is not said to be synced', () => {
    expect(status({ ...ready, lyrics: '', lineTiming: null }).lines).toEqual(['ok', 'noWords']);
    expect(status({ bpm: 92 }).lines).toEqual(['ok', 'noWords']);
    expect(liveReadiness({ bpm: 92 }).ready).toBe(true);
  });

  it('track length: a track much shorter than the lyrics is a fix', () => {
    // 24 s written over a 12 s track: ×2.
    expect(status({ ...ready, durationSeconds: 12 }).length).toEqual(['fix', 'trackShorter']);
    expect(status({ ...ready, durationSeconds: 17 }).length).toEqual(['ok', 'matches']);
    expect(status({ ...ready, audio: null }).length).toEqual(['ok', 'noTrack']);
    expect(status({ ...ready, durationSeconds: null }).length).toEqual(['ok', 'unknown']);
  });

  it('counts what to fix: information never counts', () => {
    expect(liveReadiness({ ...ready, bpm: null, firstDownbeatMs: null, lineTiming: null }).toFix).toBe(2);
  });
});

describe('Ready for live: from a song row and from a setlist song', () => {
  it('reads the song columns', () => {
    const r = readinessOfSong({ bpm: 120, lyrics: rowThenLines.lyrics, audio_url: 'x.m4a', first_downbeat_ms: null, duration_seconds: 30, line_timing: null, chord_chart: null, time_signature: '4/4' });
    expect(r.checks.find((c) => c.key === 'bar1')?.status).toBe('fix');
  });

  it('reads a live setlist song ("3:05" length)', () => {
    const r = readinessOfLiveSong({ title: 'Ferry Lights', bpm: 120, lyrics: rowThenLines.lyrics, audio: 'x.m4a', firstDownbeatMs: 0, duration: '0:12' });
    expect(r.checks.find((c) => c.key === 'length')?.detail).toBe('trackShorter');
  });

  it('a setlist: the songs that are not ready, in order', () => {
    const s = setlistReadiness([
      { title: 'Ferry Lights', bpm: 120, lyrics: rowThenLines.lyrics },
      { title: 'No tempo yet', lyrics: rowThenLines.lyrics },
      { title: 'Queens Boulevard', bpm: 120, lyrics: chartSong.lyrics, chart: chartSong.chart! },
      { title: 'Nothing written' , bpm: 100 },
    ]);
    // Only real blockers count: a song with nothing written still plays (information on its page).
    expect(s.notReady.map((x) => x.song.title)).toEqual(['No tempo yet']);
    expect(s.total).toBe(4);
  });
});

describe('Ready for live: a sync made for other words (part 3)', () => {
  it('lines synced, then the lyrics changed: "Lines need a new sync" (a fix), not "estimated"', () => {
    const stale = { ...(ready.lineTiming as object), hash: 'deadbeef' };
    expect(status({ ...ready, lineTiming: stale }).lines).toEqual(['fix', 'stale']);
    expect(liveReadiness({ ...ready, lineTiming: stale }).toFix).toBe(1);
    // Never synced: information only, as before.
    expect(status({ ...ready, lineTiming: null }).lines).toEqual(['info', 'estimated']);
  });
});

// Live-ready songs, part 4 (docs/plans/live-ready-songs.md §6, D4): the sections marked on a cut track.
describe('Ready for live: the sections on the track (D4)', () => {
  const LYRICS = '[Verse]\nRiver up the line\nLights along the shore\n\n[Chorus]\nHudson, carry me\nHome\n\n[Verse 2]\nMorning on the train\nCoffee in the cold\n\n[Chorus]\nHudson, carry me\nHome';
  const audio = 'band/s1/hudson-cut.m4a';
  // 4 sections of 4 bars at 120: 32 s written; the 12 s track is a cut.
  const cutSong: ReadinessSong = { bpm: 120, lyrics: LYRICS, audio, firstDownbeatMs: 0, durationSeconds: 12 };
  const marked = { v: 1, audio: audioKey(audio), order: [{ at: 0, label: 'Verse' }, { at: 1, label: 'Chorus' }] };

  it('a cut track with its sections marked: the length compares those sections (16 s) to the track, ok', () => {
    expect(status(cutSong).length).toEqual(['fix', 'trackShorter']);
    expect(status({ ...cutSong, trackArrangement: marked }).length).toEqual(['ok', 'sections']);
  });

  it('sections marked on another file: not this track’s, the check stays', () => {
    expect(status({ ...cutSong, audio: 'band/s1/full.m4a', trackArrangement: marked }).length).toEqual(['fix', 'trackShorter']);
  });

  it('lines tapped along the whole track, then its sections marked: a fix (sync again, bars per line); bars per line stay synced', () => {
    const lines = 8;
    const tap = { v: 1, hash: lyricsHash(LYRICS), mode: 'tap', at: Array.from({ length: lines }, (_, i) => i * 4) };
    expect(status({ ...cutSong, lineTiming: tap }).lines).toEqual(['ok', 'synced']);
    expect(status({ ...cutSong, lineTiming: tap, trackArrangement: marked }).lines).toEqual(['fix', 'trackCut']);
    const bars = { ...tap, mode: 'bars', bars: Array.from({ length: lines }, () => 2) };
    expect(status({ ...cutSong, lineTiming: bars, trackArrangement: marked }).lines).toEqual(['ok', 'synced']);
  });

  it('read from the song row and from the live pack’s song', () => {
    const row = { bpm: 120, lyrics: LYRICS, audio_url: audio, first_downbeat_ms: 0, duration_seconds: 12, line_timing: null, chord_chart: null, time_signature: '4/4', track_arrangement: marked };
    expect(readinessOfSong(row).checks.find((c) => c.key === 'length')?.detail).toBe('sections');
    expect(readinessOfLiveSong({ title: 'Hudson Line', bpm: 120, lyrics: LYRICS, audio, firstDownbeatMs: 0, duration: '0:12', trackArrangement: marked }).checks.find((c) => c.key === 'length')?.detail).toBe('sections');
  });
});

describe('review M7: bar 1 set on an older recording is not "set" for the new one', () => {
  it('readinessOfSong asks for bar 1 again when the marker names another file', async () => {
    const { bar1Marker } = await import('../trackBar1');
    const row = { bpm: 120, lyrics: 'La la', audio_url: 'song-files/b/new-take.mp3', first_downbeat_ms: 8000, tempo_map: bar1Marker('song-files/b/old-take.mp3') };
    expect(readinessOfSong(row).checks.find((c) => c.key === 'bar1')?.status).toBe('fix');
    expect(readinessOfSong({ ...row, tempo_map: bar1Marker(row.audio_url) }).checks.find((c) => c.key === 'bar1')?.status).toBe('ok');
  });
});

describe('a song with nothing but its digital score', () => {
  const form = { v: 1, source: 'musicxml', sections: [{ label: 'A', bars: [{ chords: [] }, { chords: [] }] }] } as never;
  const chords = (r: ReturnType<typeof liveReadiness>) => r.checks.find((c) => c.key === 'chords');
  it('is ready: Live follows its bars', () => {
    const r = liveReadiness({ bpm: 92, form });
    expect(r).toMatchObject({ ready: true, follows: true });
    expect(chords(r)).toMatchObject({ status: 'ok', detail: 'score' });
    expect(liveReadiness({ bpm: 92 }).follows).toBe(false);
  });
  it('with words of its own, says what the words have', () => {
    expect(chords(liveReadiness({ bpm: 92, lyrics: 'City asleep', form }))).toMatchObject({ status: 'info', detail: 'none' });
  });
});
