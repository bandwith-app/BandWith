/**
 * Live v2 (plan L4): the Regia's cue from the shared playhead. The audio has
 * no clock of its own: whichever admin device is the Regia starts the song's
 * file when the playhead says (playSequence.audioCue), in its own clock and
 * in the playhead sender's (sent to the band with the Regia state).
 */
import { useMemo } from 'react';
import { liveArrangement } from '@/lib/arrangement';
import { countInPlan, type CountInState } from '@/lib/countIn';
import { buildTimeline, type PlayheadState } from '@/lib/playhead';
import { audioCue } from '@/lib/playSequence';
import { normalizeLyrics } from '@/lib/songFormat';
import { songTempo } from '@/lib/tempoMap';
import type { SongChart } from '@/lib/ireal';
import type { RegiaCue } from './useStageRegia';

export interface CueSong {
  id?: string;
  bpm?: number | null;
  chart?: SongChart | null;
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

/** The count-in this playhead starts on (Play, Resume): it ends where the playhead begins. */
const countedIn = (state: PlayheadState, countIn: CountInState | null | undefined) =>
  !!countIn?.on && countIn.songId === state.songId && Math.abs(countIn.startAt + countInPlan(countIn).endAt - state.startAt) < 1;

export function regiaCueOf(state: PlayheadState | null | undefined, offset: number, songs: CueSong[], countIn?: CountInState | null): RegiaCue | null {
  if (!state?.on) return null;
  const song = songs.find((s) => s.id && s.id === state.songId);
  if (!song) return null;
  const timeline = buildTimeline({
    chart: song.chart,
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
