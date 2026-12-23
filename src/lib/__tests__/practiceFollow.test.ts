/**
 * Practice follows the recording (owner 12-18, "ok"): the mini player's place
 * in the file is the playhead Stage follows, so the bar and the line come out
 * of the same engine (tempo map, synced lines, the estimate).
 */
import { describe, expect, it } from 'vitest';
import { buildTimeline, playheadAt, startPlayhead, withoutHolds } from '@/lib/playhead';
import { followContext, followFrame } from '@/lib/followTempo';
import { audioKey, songTempo } from '@/lib/tempoMap';
import { lyricsHash, timingFromBars, validLineTiming } from '@/lib/lineTiming';
import { normalizeLyrics } from '@/lib/songFormat';
import { barPlace, downbeatFor, pausedBar, PRACTICE_CLIENT, playableChart, practiceSongOf, recordingPlayhead, songEndsAt, timingForShown, waitingPlayhead } from '@/lib/practiceFollow';
import { TEMPO_TEST_AUDIO, TEMPO_TEST_CHART as CHART, TEMPO_TEST_MAP } from '@/lib/demo/fixtures/tempoTestSong';
import type { SongChart } from '@/lib/ireal';

const TEMPO_TEST_CHART = CHART as SongChart;

const NOW = 1_000_000;

describe('recordingPlayhead: the recording is the clock', () => {
  it('bar 1 starts where the recording has its first downbeat', () => {
    const s = recordingPlayhead(null, { songId: 'song-1', bpm: 120, position: 5.5, playing: true, firstDownbeatMs: 1000 }, NOW)!;
    expect(s).toMatchObject({ on: true, songId: 'song-1', bpm: 120, bar: 0, from: PRACTICE_CLIENT, hold: null });
    // 5.5 s into the file, bar 1 at 1 s: bar 1 started 4.5 s ago.
    expect(s.startAt).toBe(NOW - 4500);
  });

  it('before the first downbeat the song has not started yet (an intro, a count on the track)', () => {
    const tl = buildTimeline({ chart: TEMPO_TEST_CHART, bpm: 120 })!;
    const s = recordingPlayhead(null, { songId: 'x', bpm: 120, position: 0.4, playing: true, firstDownbeatMs: 1000 }, NOW)!;
    expect(playheadAt(tl, s, NOW).before).toBe(true);
  });

  it('maps the place in the file to the bar through the tempo map (8 bars at 120, then 92)', () => {
    const tl = buildTimeline({
      chart: TEMPO_TEST_CHART,
      bpm: 120,
      tempoMap: songTempo({ tempoMap: TEMPO_TEST_MAP, audio: TEMPO_TEST_AUDIO, firstDownbeatMs: 1000 }),
    })!;
    const at = (sec: number) => playheadAt(tl, recordingPlayhead(null, { songId: 'x', bpm: 120, position: sec, playing: true, firstDownbeatMs: 1000 }, NOW)!, NOW);
    // 0:04 → 3 s after bar 1 at 2 s a bar: bar 2 (index 1), half way.
    expect(at(4)).toMatchObject({ bar: 1, before: false });
    expect(at(4).phase).toBeCloseTo(0.5, 5);
    // 0:17 is bar 9, the Bridge, where the tempo drops to 92.
    expect(at(17.01)).toMatchObject({ bar: 8, section: 1 });
    // 0:20: 3 s into the Bridge, a bar at 92 is 2.609 s: bar 10 (index 9).
    expect(at(20).bar).toBe(9);
    // 0:30: bar 13 with the map; at one BPM it would read bar 15, two bars ahead of the band.
    const flat = buildTimeline({ chart: TEMPO_TEST_CHART, bpm: 120 })!;
    expect(at(30).bar).toBe(12);
    expect(playheadAt(flat, recordingPlayhead(null, { songId: 'x', bpm: 120, position: 30, playing: true, firstDownbeatMs: 1000 }, NOW)!, NOW).bar).toBe(14);
  });

  it('with synced lines, the line lit is the one tapped there (not the estimate)', () => {
    const lyrics = ['# Verse', 'Ferry lights across the water', 'Staten Island fading slow', 'Every horn a little louder', 'Calling everyone I know'].join('\n');
    // Lines tapped at beats 0, 2, 12, 14: the third line comes late, after a fill.
    const lineTiming = { v: 1, hash: lyricsHash(lyrics), at: [0, 2, 12, 14], mode: 'tap' };
    const tl = buildTimeline({ lyrics, bpm: 120, lineTiming })!;
    const ctx = followContext(tl, lyrics);
    const lineAt = (sec: number) => {
      const s = recordingPlayhead(null, { songId: 'x', bpm: 120, position: sec, playing: true, firstDownbeatMs: 0 }, NOW)!;
      return followFrame(ctx, playheadAt(tl, s, NOW), s).line;
    };
    expect(lineAt(0.1)).toBe('0:0');
    expect(lineAt(1.5)).toBe('0:1');
    // 4 s in (beat 8): the estimate would be on line 3 by now; the taps keep line 2.
    expect(lineAt(4)).toBe('0:1');
    expect(lineAt(6.2)).toBe('0:2');
    expect(lineAt(7.5)).toBe('0:3');
  });

  it('paused, stopped or with no BPM: no playhead (nothing is lit)', () => {
    expect(recordingPlayhead(null, { songId: 'x', bpm: 120, position: 3, playing: false }, NOW)).toBeNull();
    expect(recordingPlayhead(null, { songId: 'x', bpm: null, position: 3, playing: true }, NOW)).toBeNull();
    expect(recordingPlayhead(null, { songId: 'x', bpm: 0, position: 3, playing: true }, NOW)).toBeNull();
    expect(recordingPlayhead(null, { songId: 'x', bpm: 120, position: Number.NaN, playing: true }, NOW)).toBeNull();
  });

  it('keeps the same state while the recording plays on in time (no restart 4 times a second)', () => {
    const a = recordingPlayhead(null, { songId: 'x', bpm: 120, position: 10, playing: true }, NOW)!;
    // 250 ms later the file is 250 ms on (and a read 40 ms off is still in time).
    expect(recordingPlayhead(a, { songId: 'x', bpm: 120, position: 10.25, playing: true }, NOW + 250)).toBe(a);
    expect(recordingPlayhead(a, { songId: 'x', bpm: 120, position: 10.29, playing: true }, NOW + 250)).toBe(a);
  });

  it('a seek, another song or another BPM sets the playhead again', () => {
    const a = recordingPlayhead(null, { songId: 'x', bpm: 120, position: 10, playing: true }, NOW)!;
    const seek = recordingPlayhead(a, { songId: 'x', bpm: 120, position: 42, playing: true }, NOW + 250)!;
    expect(seek).not.toBe(a);
    expect(seek.startAt).toBe(NOW + 250 - 42_000);
    expect(seek.seq).toBeGreaterThan(a.seq);
    // Back a little (a scrub of 300 ms) is a seek too.
    expect(recordingPlayhead(a, { songId: 'x', bpm: 120, position: 9.95, playing: true }, NOW + 250)).not.toBe(a);
    expect(recordingPlayhead(a, { songId: 'y', bpm: 120, position: 10.25, playing: true }, NOW + 250)!.songId).toBe('y');
    expect(recordingPlayhead(a, { songId: 'x', bpm: 96, position: 10.25, playing: true }, NOW + 250)!.bpm).toBe(96);
  });
});

describe('songEndsAt', () => {
  it('is the end of the last bar, from where the playhead started', () => {
    const tl = buildTimeline({ chart: TEMPO_TEST_CHART, bpm: 120 })!;
    // 16 bars of 4/4 at 120: 32 s.
    expect(songEndsAt(tl, { bpm: 120, bar: 0, startAt: NOW })).toBe(NOW + 32_000);
    expect(songEndsAt(tl, { bpm: 120, bar: 8, startAt: NOW })).toBe(NOW + 16_000);
  });
});

describe('practiceSongOf', () => {
  it('reads the song row Practice follows it with', () => {
    expect(
      practiceSongOf({
        bpm: 120,
        time_signature: '4/4',
        line_timing: { v: 1 },
        duration_seconds: 32,
        count_in_bars: 2,
        pickup_beats: 1,
        audio_url: 'sb://song-files/x.m4a',
        first_downbeat_ms: 1000,
        arrangement: { v: 1, order: [] },
        track_arrangement: null,
      }),
    ).toEqual({
      bpm: 120,
      timeSignature: '4/4',
      lineTiming: { v: 1 },
      durationSeconds: 32,
      countInBars: 2,
      pickupBeats: 1,
      audio: 'sb://song-files/x.m4a',
      firstDownbeatMs: 1000,
      arrangement: { v: 1, order: [] },
      trackArrangement: null,
    });
    expect(practiceSongOf({ audio_url: '', first_downbeat_ms: 'x' })).toMatchObject({ audio: null, firstDownbeatMs: null, bpm: null });
  });
});

describe('Codex 12-18: what Practice follows holds up', () => {
  it('a recording waiting for data (stalled) is not followed: nothing runs ahead of it', () => {
    expect(recordingPlayhead(null, { songId: 'x', bpm: 120, position: 3.9, playing: true, stalled: true }, NOW)).toBeNull();
  });

  it('playableChart: a chart whose bars all have their chords; a broken one is left out', () => {
    expect(playableChart(TEMPO_TEST_CHART)).toBe(TEMPO_TEST_CHART);
    const broken = { v: 1, source: 'ireal', title: 'x', sections: [{ label: 'A', bars: [{}] }] } as unknown as SongChart;
    expect(playableChart(broken)).toBeNull();
    expect(playableChart({ ...TEMPO_TEST_CHART, sections: [{ label: 'A', bars: null }] } as unknown as SongChart)).toBeNull();
    expect(playableChart(null)).toBeNull();
  });

  it('withoutHolds: past a fermata the playhead goes on (no leader taps Continue in Practice)', () => {
    const chart = { v: 1, source: 'ireal', title: 'x', time: '4/4', sections: [{ label: 'A', bars: [{ chords: ['C'], fermata: true }, { chords: ['F'] }, { chords: ['G'] }] }] } as SongChart;
    const tl = buildTimeline({ chart, bpm: 120 })!;
    const s = recordingPlayhead(null, { songId: 'x', bpm: 120, position: 4.5, playing: true }, NOW)!;
    expect(playheadAt(tl, s, NOW)).toMatchObject({ bar: 0, waiting: true });
    expect(playheadAt(withoutHolds(tl), s, NOW)).toMatchObject({ bar: 2, waiting: false });
  });
});

describe('Codex 12-18 round 2', () => {
  it('#1 playableChart: a chart whose meter or text the engine can’t read is left out too', () => {
    const bad = (bar: object, top: object = {}) => ({ v: 1, source: 'ireal', title: 'x', ...top, sections: [{ label: 'A', bars: [{ chords: ['C'] }, { chords: ['F'], ...bar }] }] }) as unknown as SongChart;
    expect(playableChart(bad({ time: 3 }))).toBeNull();
    expect(playableChart(bad({}, { time: 34 }))).toBeNull();
    expect(playableChart(bad({ text: 7 }))).toBeNull();
    expect(playableChart(bad({ time: '3/4' }))).not.toBeNull();
  });

  it('#3 bar 1 of a replaced recording is not the new one’s: with a tempo map of another file, from 0', () => {
    const map = { v: 1, audio: audioKey('sb://song-files/old-take.m4a'), source: 'tap', segments: [{ at: 0, bpm: 120 }] };
    expect(downbeatFor({ tempoMap: map, audio: 'sb://song-files/new-take.m4a', firstDownbeatMs: 5000 })).toBeNull();
    expect(downbeatFor({ tempoMap: map, audio: 'sb://song-files/old-take.m4a', firstDownbeatMs: 5000 })).toBe(5000);
    // No map to tell: bar 1 as saved.
    expect(downbeatFor({ tempoMap: null, audio: 'sb://song-files/new-take.m4a', firstDownbeatMs: 5000 })).toBe(5000);
  });

  it('#4 lines synced on chords-over-words lyrics follow the reader’s merged lines', () => {
    const raw = ['# Verse', 'C        G', 'Ferry lights across the water', 'F          C', 'Staten Island fading slow', '# Chorus', 'Am       F', 'Hold the rail and sing it'].join('\n');
    const shown = normalizeLyrics(raw);
    // Synced on the stored lyrics: each chord row then its sung line (bars 0, 0, 1, 1, 4, 4).
    const timing = timingFromBars(raw, [0, 1, 0, 3, 0, 2], 4);
    expect(validLineTiming(timing, raw)).not.toBeNull();
    expect(validLineTiming(timing, shown)).toBeNull();
    const mapped = timingForShown(timing, raw, shown);
    const ok = validLineTiming(mapped, shown)!;
    expect(ok).not.toBeNull();
    // The sung lines keep their own starts (bars 0, 1, 4 → ticks 0, 4, 16).
    expect(ok.at).toEqual([0, 4, 16]);
    // Already right for what's shown, or not for these lyrics at all: as it was.
    expect(timingForShown(timing, raw, raw)).toBe(timing);
    expect(timingForShown({ v: 1, hash: 'nope', at: [0], mode: 'tap' }, raw, shown)).toEqual({ v: 1, hash: 'nope', at: [0], mode: 'tap' });
  });

  it('round 3 #2 a chord row on its own (an intro) keeps the sync: it is a line of its own in the reader too', () => {
    const raw = ['# Intro', 'C G Am F', '# Verse', 'C        G', 'Ferry lights across the water', 'F          C', 'Staten Island fading slow'].join('\n');
    const shown = normalizeLyrics(raw);
    // Intro 2 bars, then chord row + line, chord row + line.
    const timing = timingFromBars(raw, [2, 0, 1, 0, 4], 4);
    const ok = validLineTiming(timingForShown(timing, raw, shown), shown)!;
    expect(ok).not.toBeNull();
    expect(ok.at).toEqual([0, 8, 12]);
    expect(ok.bars).toEqual([2, 1, 4]);
  });

  it('round 3 #2 bars per line: a chord row’s bars go to its sung line, so the song keeps its length', () => {
    const raw = ['# Verse', 'C        G', 'Ferry lights across the water', 'F          C', 'Staten Island fading slow'].join('\n');
    const shown = normalizeLyrics(raw);
    const timing = timingFromBars(raw, [1, 1, 1, 4], 4);
    const ok = validLineTiming(timingForShown(timing, raw, shown), shown)!;
    expect(ok.at).toEqual([0, 8]);
    // 2 + 5 bars: 7 bars at 120 in 4/4 is 14 s, as synced.
    expect(ok.bars).toEqual([2, 5]);
    const tl = buildTimeline({ lyrics: shown, bpm: 120, timeSignature: '4/4', lineTiming: ok })!;
    expect(tl.bars.length).toBe(7);
  });

  it('round 4 #1 a one-chord intro (a heading in the reader) lends its time to no line: the verse starts as synced', () => {
    const raw = ['# Intro', 'Am', '# Verse', 'Ferry lights across the water', 'Staten Island fading slow'].join('\n');
    const shown = normalizeLyrics(raw);
    // Tapped: the intro chord at 0, the sung lines at 4 s and 6 s (beats 8 and 12 at 120).
    const timing = { v: 1, hash: lyricsHash(raw), at: [0, 8, 12], mode: 'tap' };
    const ok = validLineTiming(timingForShown(timing, raw, shown), shown)!;
    expect(ok).not.toBeNull();
    expect(ok.at).toEqual([8, 12]);
    // Bars per line: the intro's bars stay before the verse (the song keeps its length from there).
    const byBars = validLineTiming(timingForShown(timingFromBars(raw, [2, 1, 4], 4), raw, shown), shown)!;
    expect(byBars.at).toEqual([8, 12]);
    expect(byBars.bars).toEqual([1, 4]);
  });

  it('round 4 #1 one chord over a sung line still joins it', () => {
    const raw = ['# Verse', 'Am', 'Ferry lights across the water', 'Staten Island fading slow'].join('\n');
    const shown = normalizeLyrics(raw);
    const ok = validLineTiming(timingForShown(timingFromBars(raw, [1, 2, 4], 4), raw, shown), shown)!;
    expect(ok.at).toEqual([0, 12]);
    expect(ok.bars).toEqual([3, 4]);
  });
});

describe('Pause and Resume from there, at the BPM (owner, 12-22)', () => {
  // 4/4 at 120: a bar is 2 s, a line two bars. Verse: bars 0-3, Chorus: 4-7.
  const tl = buildTimeline({ lyrics: ['# Verse', 'Ferry lights', 'Staten Island', '# Chorus', 'Hold the rail', 'Sing it home'].join('\n'), bpm: 120, timeSignature: '4/4' })!;
  const from = (bar: number) => startPlayhead({ from: PRACTICE_CLIENT, songId: 's', bpm: 120, startAt: NOW, bar });

  it('the bar being played, wherever in it', () => {
    expect(pausedBar(tl, from(0), NOW + 1)).toBe(0);
    expect(pausedBar(tl, from(0), NOW + 9_999)).toBe(4);
    expect(pausedBar(tl, from(0), NOW + 10_001)).toBe(5);
    // Resumed at bar 5 and paused a bar later: from there, not from the first pause.
    expect(pausedBar(tl, from(5), NOW + 2_001)).toBe(6);
  });

  it('counting in: to bar 1, nothing to keep; to where it was paused, there again', () => {
    expect(pausedBar(tl, from(0), NOW - 500)).toBeNull();
    expect(pausedBar(tl, from(5), NOW - 500)).toBe(5);
  });

  it('the song over: nothing to resume', () => {
    expect(pausedBar(tl, from(0), NOW + 16_001)).toBeNull();
  });

  it('is named as Live names it: the section, and which bar of it', () => {
    expect(barPlace(tl, 0)).toEqual({ label: 'Verse', bar: 1 });
    expect(barPlace(tl, 5)).toEqual({ label: 'Chorus', bar: 2 });
  });

  it('waiting, its line stays lit and nothing moves', () => {
    const ctx = followContext(tl, ['# Verse', 'Ferry lights', 'Staten Island', '# Chorus', 'Hold the rail', 'Sing it home'].join('\n'));
    const s = waitingPlayhead('s', 120, 4);
    for (const now of [NOW, NOW + 3_600_000]) expect(followFrame(ctx, playheadAt(tl, s, now), s)).toMatchObject({ line: '1:0', bar: 4 });
  });
});
