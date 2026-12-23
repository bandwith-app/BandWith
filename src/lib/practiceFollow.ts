/**
 * Follow the tempo in Practice: the song's lyrics and chords follow its
 * recording in the mini player, the way Stage follows the band's playhead.
 *
 * Stage's follow engine (StageFollow.useFollowTempo) reads a playhead state,
 * "bar B starts at time T, at N BPM", and works out the bar, the line and
 * the chord from it with the song's timeline (tempo map, synced lines or the
 * estimate). Practice has no leader: the recording is the clock. Its place
 * in the file is turned into that same state, the inverse of Stage's
 * audioCue (playSequence.ts): bar 1 started `position − first downbeat` ago.
 * Nothing else is new, so Practice and Stage light the same line at the
 * same moment of the song.
 *
 * With no recording, the song's BPM is the clock: Play counts in and starts
 * the playhead on bar 1 (playSequence.planPlay), with the beat light.
 *
 * Pure: no React, no audio.
 */
import { barStarts, buildTimeline, playheadAt, sectionOf, startPlayhead, type PlayheadState, type Timeline } from './playhead';
import type { SongChart } from './ireal';
import { liveLines, lyricsHash, validLineTiming } from './lineTiming';
import { parseLyrics } from './lyrics';
import { normalizeLyrics } from './songFormat';
import { bar1For } from './trackBar1';

/** Who "sends" the Practice playhead (never sent anywhere: it stays on the device). */
export const PRACTICE_CLIENT = 'practice';

/**
 * How far the playhead may drift from the recording before it is set again
 * (ms). The audio clock and the screen's clock agree to a few ms an hour;
 * this only catches seeks, stalls while buffering and a late first read,
 * well under a beat at any tempo (a beat at 240 BPM is 250 ms).
 */
export const RECORDING_DRIFT_MS = 80;

/** What Practice reads of a song to follow it (songs columns; LyricsDoc.practice). */
export interface PracticeSong {
  bpm?: number | null;
  /** songs.time_signature. */
  timeSignature?: string | null;
  /** songs.line_timing (checked against the lyrics when used). */
  lineTiming?: unknown;
  /** songs.duration_seconds: stretches a lyrics-only timeline. */
  durationSeconds?: number | null;
  countInBars?: number | null;
  pickupBeats?: number | null;
  /** songs.audio_url: the recording the mini player plays. */
  audio?: string | null;
  /** songs.first_downbeat_ms: where bar 1 is in the recording. */
  firstDownbeatMs?: number | null;
  /** songs.arrangement (raw): the band's order, used with no recording. */
  arrangement?: unknown;
  /** songs.track_arrangement (raw): the sections a cut recording plays. */
  trackArrangement?: unknown;
}

/** The recording's place, as the mini player has it. */
export interface RecordingClock {
  songId: string;
  bpm: number | null | undefined;
  /** Seconds into the file. */
  position: number;
  playing: boolean;
  /** Playing, but waiting for data or seeking: the place doesn't move, so it isn't followed. */
  stalled?: boolean;
  /** Where bar 1 is in the file (ms); null: at 0. */
  firstDownbeatMs?: number | null;
}

const downbeatOf = (ms: number | null | undefined) => (typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : 0);

/**
 * The playhead the recording is at, in the screen's clock (`now`). Kept as
 * `prev` (the same object) while it still agrees with the recording within
 * `driftMs`, so the follow is not restarted 4 times a second; a seek, a song
 * or a tempo change gives a new one. Paused, stopped or with no BPM: none
 * (nothing is lit).
 */
export function recordingPlayhead(prev: PlayheadState | null, clock: RecordingClock, now: number, driftMs = RECORDING_DRIFT_MS): PlayheadState | null {
  const bpm = clock.bpm ?? 0;
  if (!clock.playing || clock.stalled || !(bpm > 0) || !Number.isFinite(clock.position) || clock.position < 0) return null;
  const startAt = now - (clock.position * 1000 - downbeatOf(clock.firstDownbeatMs));
  if (prev && prev.on && prev.bar === 0 && !prev.hold && prev.songId === clock.songId && prev.bpm === bpm && Math.abs(prev.startAt - startAt) <= driftMs) return prev;
  return startPlayhead({ from: PRACTICE_CLIENT, songId: clock.songId, bpm, startAt, prev });
}

/**
 * Pause and Resume from there (owner, 12-22), at the song's BPM: the bar being played, which Resume starts
 * again from its beginning. Null: nothing to resume (the first bar not begun yet, or the song over).
 */
export function pausedBar(timeline: Timeline, state: PlayheadState, now: number): number | null {
  const at = playheadAt(timeline, state, now);
  if (at.done) return null;
  // Counting in to where it was paused before: there again. Counting in to bar 1: stopped, as before Play.
  return at.before ? (state.bar > 0 ? state.bar : null) : at.bar;
}

/** Where a bar is, as Live says it: its section, and which bar of it (from 1). */
export function barPlace(timeline: Timeline, bar: number): { label: string | null; bar: number } {
  const sec = timeline.sections[sectionOf(timeline, bar)];
  return { label: sec?.label ?? null, bar: bar - (sec?.start ?? 0) + 1 };
}

/** The playhead waiting on `bar`: its line stays lit, nothing moves. */
export const waitingPlayhead = (songId: string, bpm: number, bar: number): PlayheadState =>
  startPlayhead({ from: PRACTICE_CLIENT, songId, bpm, bar, startAt: Number.MAX_SAFE_INTEGER });

/** When the song is over (the screen's clock): the end of its last bar, from where `state` started. */
export function songEndsAt(timeline: Timeline, state: Pick<PlayheadState, 'bpm' | 'bar' | 'startAt'>): number {
  const starts = barStarts(timeline, state.bpm);
  const from = Math.min(Math.max(0, state.bar), timeline.bars.length);
  return state.startAt + starts[starts.length - 1] - starts[from];
}

/**
 * A stored chart the follow can play out: every section a list of bars, every
 * bar its chords (asSongChart only checks the outline; a broken bar would
 * throw while the reader draws). Null otherwise: the lyrics are followed.
 */
export function playableChart(chart: SongChart | null | undefined): SongChart | null {
  if (!chart || !Array.isArray(chart.sections) || !chart.sections.length || !optional(chart.time, 'string')) return null;
  for (const sec of chart.sections) {
    if (!sec || typeof sec !== 'object' || !Array.isArray(sec.bars) || !(sec.label === null || optional(sec.label, 'string'))) return null;
    for (const bar of sec.bars) {
      if (!bar || typeof bar !== 'object' || !Array.isArray(bar.chords) || !bar.chords.every((c) => typeof c === 'string')) return null;
      if (!optional(bar.time, 'string') || !optional(bar.text, 'string')) return null;
    }
  }
  // Whatever else the engine can't play out (it is the one that has to read it).
  try {
    buildTimeline({ chart, bpm: 120 });
  } catch {
    return null;
  }
  return chart;
}

const optional = (v: unknown, type: 'string') => v === undefined || typeof v === type;

/**
 * Bar 1 in the recording (songs.first_downbeat_ms), unless the song's tempo
 * map says it was set on another file (the recording replaced since): then
 * the new file is followed from its start.
 */
export function downbeatFor(song: { tempoMap?: unknown; audio?: string | null; firstDownbeatMs?: number | null }): number | null {
  // A map, or bar 1 alone (its marker, case 67), made on another file: not this one's.
  return bar1For(song.tempoMap, song.firstDownbeatMs, song.audio);
}

/**
 * Line timing synced on the lyrics as stored, for the lyrics as the reader
 * shows them (normalizeLyrics merges a chord row into the line under it):
 * each line shown starts where the stored lines it took in start (a chord
 * row, then its sung line) and, synced by bars, lasts as long as they did.
 * As it was when it already fits what is shown, or isn't for these lyrics at all.
 */
export function timingForShown(timing: unknown, raw: string, shown: string): unknown {
  if (raw === shown || validLineTiming(timing, shown)) return timing;
  const t = validLineTiming(timing, raw);
  if (!t) return timing;
  // Each stored line as the reader would draw it: a chord row over a sung line has no words (it
  // joins the line below), nor has a chord row on its own (an intro: "[C] [G] [Am] [F]"). One that
  // isn't a line at all there (one chord alone, "[Am]", reads as a heading) is gone.
  const sections = parseLyrics(raw);
  const from = liveLines(raw).map((l) => {
    const lines = sections[l.section]?.lines ?? [];
    const alone = liveLines(normalizeLyrics(lines[l.line] ?? ''));
    const next = lines[l.line + 1];
    const joins = !alone.length && !!next?.trim() && liveLines(normalizeLyrics(`${lines[l.line]}\n${next}`)).length === 1;
    return { text: alone[0]?.text ?? '', gone: !alone.length && !joins };
  });
  const bars = t.bars && t.bars.length === t.at.length ? t.bars : null;
  const at: number[] = [];
  const outBars: number[] = [];
  let i = 0;
  for (const line of liveLines(shown)) {
    // The stored lines it took in (the chord row above it) start it and lend it their bars; a gone
    // line's bars stay with the line before it.
    let first = -1;
    let own = 0;
    for (; i < from.length && (from[i].gone || from[i].text !== line.text); i++) {
      if (from[i].gone) {
        if (bars && outBars.length) outBars[outBars.length - 1] += bars[i];
      } else {
        if (first < 0) first = i;
        if (bars) own += bars[i];
      }
    }
    if (i >= from.length) return timing;
    at.push(t.at[first < 0 ? i : first]);
    if (bars) outBars.push(own + bars[i]);
    i++;
  }
  if (bars && outBars.length) for (; i < from.length; i++) outBars[outBars.length - 1] += bars[i];
  return { ...t, hash: lyricsHash(shown), at, ...(bars ? { bars: outBars } : {}) };
}

/** A song row → what Practice follows it with. */
export function practiceSongOf(song: {
  bpm?: number | null;
  time_signature?: string | null;
  line_timing?: unknown;
  duration_seconds?: number | null;
  count_in_bars?: number | null;
  pickup_beats?: number | null;
  audio_url?: string | null;
  first_downbeat_ms?: unknown;
  arrangement?: unknown;
  track_arrangement?: unknown;
}): PracticeSong {
  const downbeat = typeof song.first_downbeat_ms === 'number' && Number.isFinite(song.first_downbeat_ms) ? song.first_downbeat_ms : null;
  return {
    bpm: song.bpm ?? null,
    timeSignature: song.time_signature ?? null,
    lineTiming: song.line_timing ?? null,
    durationSeconds: song.duration_seconds ?? null,
    countInBars: song.count_in_bars ?? null,
    pickupBeats: song.pickup_beats ?? null,
    audio: song.audio_url || null,
    firstDownbeatMs: downbeat,
    arrangement: song.arrangement ?? null,
    trackArrangement: song.track_arrangement ?? null,
  };
}
