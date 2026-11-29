/**
 * One Play, always counted in (live v2, plan docs/plans/live-v2-and-feedback.md §L4).
 *
 * The leader presses Play and every phone gets, from one plan:
 * 1. the count-in in the song's BPM and meter (bars, pickup, the band's
 *    direction), also for a song with a backing track or Regia audio (the
 *    owner reversed the 21 Nov "no count-in with a track" on 28 Nov);
 * 2. the playhead, bar 1 starting where the count-in ends;
 * 3. the audio (backing track / sequence / Regia), lined up so the track's
 *    first downbeat ("first downbeat at", ms into the file) plays on bar 1.
 *
 * The audio never has its own clock: any phone that is the Regia works out
 * when to start the file from the shared playhead (audioCue), so lyrics,
 * chords and audio follow the same time and a late phone joins in time.
 *
 * Pure: no React, no clock.
 */
import { countInPlan, startCountIn, type CountInState, type CountInStyle } from './countIn';
import type { Meter } from './meter';
import { barStarts, startPlayhead, type PlayheadState, type Timeline } from './playhead';

export interface PlaySong {
  /** setlist_songs row id. */
  id: string | null;
  bpm: number;
  meter: Meter;
  countInBars?: number | null;
  pickupBeats?: number | null;
  /** The song plays with audio (a backing track / sequence, or the Regia's file). */
  audio?: boolean;
  /** Where bar 1 is in the audio file (ms); null: at 0. */
  firstDownbeatMs?: number | null;
  /**
   * Part T: bar 1's BPM when it isn't the song's (a tempo map, an "Intro =
   * 92"; tempoMap.firstBarBpm). The count-in runs at it; the playhead keeps
   * the song's BPM, the timeline's bars carry their own tempo.
   */
  countInBpm?: number | null;
}

export interface PlayPlan {
  countIn: CountInState;
  playhead: PlayheadState;
  /** When bar 1 starts (the caller's clock). */
  bar1At: number;
  /** When position 0 of the file plays (the caller's clock); null with no audio. */
  audio: { zeroAt: number } | null;
}

const downbeatOf = (ms: number | null | undefined) => (typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : 0);

export function planPlay(opts: {
  from: string;
  song: PlaySong;
  style: CountInStyle;
  now: number;
  prev?: { countIn?: { seq: number } | null; playhead?: { seq: number } | null };
}): PlayPlan {
  const { song } = opts;
  if (!(song.bpm > 0)) throw new Error('planPlay: a BPM is needed to count in');
  const countIn = startCountIn({
    from: opts.from,
    songId: song.id,
    bpm: song.countInBpm && song.countInBpm > 0 ? song.countInBpm : song.bpm,
    meter: song.meter,
    bars: song.countInBars,
    pickup: song.pickupBeats,
    style: opts.style,
    now: opts.now,
    prev: opts.prev?.countIn ?? null,
  });
  const bar1At = countIn.startAt + countInPlan(countIn).endAt;
  const playhead = startPlayhead({ from: opts.from, songId: song.id, bpm: song.bpm, startAt: bar1At, prev: (opts.prev?.playhead as PlayheadState | null) ?? null });
  return { countIn, playhead, bar1At, audio: song.audio ? { zeroAt: bar1At - downbeatOf(song.firstDownbeatMs) } : null };
}

/**
 * Where the audio file is on the shared playhead: when its position 0 plays,
 * in this phone's clock (`offset`: the playhead sender's clock minus mine).
 * barStarts reads each bar's tempo (the tempo map, plan part T).
 * Stopped or holding a section: no cue (a recording can't loop a section).
 */
export function audioCue(state: PlayheadState, timeline: Timeline, opts: { firstDownbeatMs?: number | null; offset: number }): { songId: string | null; zeroAt: number } | null {
  if (!state.on || state.hold) return null;
  const bar = Math.min(Math.max(0, state.bar), timeline.bars.length);
  const intoSong = barStarts(timeline, state.bpm)[bar] ?? 0;
  return { songId: state.songId, zeroAt: state.startAt - opts.offset - intoSong - downbeatOf(opts.firstDownbeatMs) };
}

/** From a cue: how long to wait before Play, and where in the file to start (late: now, from where the song is). */
export function audioStart(zeroAt: number, now: number): { waitMs: number; seekMs: number } {
  return zeroAt >= now ? { waitMs: zeroAt - now, seekMs: 0 } : { waitMs: 0, seekMs: now - zeroAt };
}
