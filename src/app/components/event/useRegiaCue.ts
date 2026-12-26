/**
 * Live v2 (plan L4): the Regia's cue from the shared playhead. The audio has
 * no clock of its own: whichever admin device is the Regia starts the song's
 * file when the playhead says (playSequence.audioCue), in its own clock and
 * in the playhead sender's (sent to the band with the Regia state).
 */
import { useMemo } from 'react';
import { liveArrangement } from '@/lib/arrangement';
import type { CountInState } from '@/lib/countIn';
import { buildTimeline, playheadAt, type PlayheadState } from '@/lib/playhead';
import { audioCue, countedIn } from '@/lib/playSequence';
import { normalizeLyrics } from '@/lib/songFormat';
import { songTempo } from '@/lib/tempoMap';
import type { SongChart } from '@/lib/ireal';
import type { RegiaCue } from './useStageRegia';

export interface CueSong {
  id?: string;
  bpm?: number | null;
  chart?: SongChart | null;
  form?: SongChart | null;
  lyrics?: string | null;
  timeSignature?: string | null;
  lineTiming?: unknown;
  durationSeconds?: number | null;
  firstDownbeatMs?: number | null;
  /** Live v2 (S3): the song's and this gig's arrangement (raw), and whether a backing track plays it. */
  arrangement?: unknown;
  setlistArrangement?: unknown;
  backingTrack?: boolean;
  /** Part T: songs.audio_url and its tempo map (raw), for the bars' own tempo. */
  audio?: string | null;
  tempoMap?: unknown;
  /** D4: the sections the cut track plays (songs.track_arrangement, raw). */
  trackArrangement?: unknown;
}

const cueTimeline = (song: CueSong) =>
  buildTimeline({
    chart: song.chart,
    form: song.form,
    lyrics: normalizeLyrics(song.lyrics),
    timeSignature: song.timeSignature,
    bpm: song.bpm,
    durationSeconds: song.durationSeconds,
    lineTiming: song.lineTiming,
    // S3 / D4: the band's order, or the cut track's own sections (then the file plays).
    ...liveArrangement(song),
    // Part T: the track's tempo map (its bars as the file plays them), or a section's "= 92".
    tempoMap: songTempo(song),
    tempoMarks: true,
  });

/** A song with no length and no bars to follow is over this long after bar 1. */
const NO_LENGTH_S = 360;
/** Bar 1 was this long ago (on the clock of who started it): a song counted in, with nothing else to say when it ends. */
export const lengthOver = (song: Pick<CueSong, 'durationSeconds'>, startAt: number, leaderNow: number) => leaderNow > startAt + (song.durationSeconds || NO_LENGTH_S) * 1000;

/** The shared playhead ran past the end of `song`. `offset`: its sender's clock minus this one's. */
export function songOver(song: CueSong, state: PlayheadState, now: number, offset: number): boolean {
  const timeline = cueTimeline(song);
  return timeline ? playheadAt(timeline, state, now, offset).done : lengthOver(song, state.startAt, now + offset);
}

export function regiaCueOf(state: PlayheadState | null | undefined, offset: number, songs: CueSong[], countIn?: CountInState | null): RegiaCue | null {
  if (!state?.on) return null;
  const song = songs.find((s) => s.id && s.id === state.songId);
  if (!song) return null;
  const timeline = cueTimeline(song);
  // Arranged (S3): the band plays the sections in another order than the
  // recording; a file can't be cut on stage, so the Regia plays none. The
  // sections of a cut track (D4) are the file's own order: it plays.
  if (timeline?.arranged) return null;
  // Nothing to follow (no chart, no lyrics): bar 1 is where the playhead starts.
  const cue = timeline
    ? audioCue(state, timeline, { firstDownbeatMs: song.firstDownbeatMs, offset, counted: countedIn(state, countIn) })
    : state.hold
      ? null
      : { songId: state.songId, zeroAt: state.startAt - offset - Math.max(0, song.firstDownbeatMs ?? 0) };
  if (!cue) return null;
  return { songId: cue.songId, zeroAt: cue.zeroAt, leaderZeroAt: cue.zeroAt + offset, clock: state.from, ...('startAt' in cue && cue.startAt != null ? { startAt: cue.startAt } : {}) };
}

/** The cue while live v2 is on (null otherwise: the Regia works as before). */
export function useRegiaCue(v2: boolean, playhead: { state: PlayheadState | null; offset: number } | undefined, songs: CueSong[], countIn?: CountInState | null): RegiaCue | null {
  const state = playhead?.state ?? null;
  const offset = playhead?.offset ?? 0;
  return useMemo(() => (v2 ? regiaCueOf(state, offset, songs, countIn) : null), [v2, state, offset, songs, countIn]);
}
