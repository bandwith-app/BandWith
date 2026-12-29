/**
 * One Play, counted in unless somebody in the band does it (live v2, plan docs/plans/live-v2-and-feedback.md §L4).
 *
 * The leader presses Play and every phone gets, from one plan:
 * 1. the count-in in the song's BPM and meter (bars, pickup), also for a song with a backing track or Regia audio (the
 *    owner reversed the 21 Nov "no count-in with a track" on 28 Nov), unless
 *    the song says its count is already in the track (count_in_bars 0);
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
import { COUNTIN_LEAD_MS, countInPlan, startCountIn, type CountInState } from './countIn';
import type { Meter } from './meter';
import { barStarts, startPlayhead, type PlayheadState, type Timeline } from './playhead';
import { nextSeq } from './stageLive';

export interface PlaySong {
  /** setlist_songs row id. */
  id: string | null;
  bpm: number;
  meter: Meter;
  countInBars?: number | null;
  pickupBeats?: number | null;
  /** The song plays with audio (a backing track / sequence, or the Regia's file). */
  audio?: boolean;
  /** It is played with a backing track: with `countInBars: 0` the count is already in it. */
  backingTrack?: boolean | null;
  /** Where bar 1 is in the audio file (ms); null: at 0. */
  firstDownbeatMs?: number | null;
  /**
   * Part T: bar 1's BPM when it isn't the song's (a tempo map, an "Intro =
   * 92"; tempoMap.firstBarBpm). The count-in runs at it; the playhead keeps
   * the song's BPM, the timeline's bars carry their own tempo.
   */
  countInBpm?: number | null;
  /**
   * The app itself plays the file, on some phone (the Regia is on). What it has before bar 1 is then heard whole:
   * where that is longer than the count, the count waits and falls on the last bars before bar 1.
   */
  fileFromTop?: boolean;
}

/** Less than this of the file's start lost before the count is no loss: nothing waits for it. */
const CUT_MS = 250;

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
  /** Somebody in the band counts: Play is pressed on the one, and bar 1 is now (`now`: the press, pressMoment.ts). */
  byBand?: boolean;
  now: number;
  prev?: { countIn?: { seq: number } | null; playhead?: { seq: number } | null };
}): PlayPlan {
  const { song } = opts;
  if (!(song.bpm > 0)) throw new Error('planPlay: a BPM is needed to count in');
  const counted = startCountIn({
    from: opts.from,
    songId: song.id,
    bpm: song.countInBpm && song.countInBpm > 0 ? song.countInBpm : song.bpm,
    meter: song.meter,
    bars: song.countInBars,
    pickup: song.pickupBeats,
    now: opts.now,
    prev: opts.prev?.countIn ?? null,
  });
  // The count is in the track: the file plays from its start, and nothing is counted over it. Resumed from the
  // middle there is no count to hear, and the band is counted in as ever (planResume).
  const inTrack = song.countInBars === 0 && !!song.audio && !!song.backingTrack;
  // (A count in the track is the track's: it plays from its start whoever counts the other songs.)
  if (opts.byBand && !inTrack) {
    // Before bar 1 the file has more than a bar the band counts over: it is heard from its top, from the one.
    const opening = song.audio && song.fileFromTop ? downbeatOf(song.firstDownbeatMs) : 0;
    const bar1At = opts.now + (opening > countInPlan(counted).endAt + CUT_MS ? opening : 0);
    const playhead = startPlayhead({ from: opts.from, songId: song.id, bpm: song.bpm, startAt: bar1At, prev: (opts.prev?.playhead as PlayheadState | null) ?? null });
    return { countIn: { ...counted, on: false }, playhead, bar1At, audio: song.audio ? { zeroAt: bar1At - downbeatOf(song.firstDownbeatMs) } : null };
  }
  // The file would have started before the leader pressed Play: its opening bars were cut (12-26).
  const cut = !inTrack && song.audio && song.fileFromTop ? downbeatOf(song.firstDownbeatMs) - countInPlan(counted).endAt - COUNTIN_LEAD_MS : 0;
  const countIn = cut > CUT_MS ? { ...counted, startAt: counted.startAt + cut + COUNTIN_LEAD_MS } : counted;
  const bar1At = countIn.startAt + (inTrack ? downbeatOf(song.firstDownbeatMs) : countInPlan(countIn).endAt);
  const playhead = startPlayhead({ from: opts.from, songId: song.id, bpm: song.bpm, startAt: bar1At, prev: (opts.prev?.playhead as PlayheadState | null) ?? null });
  return { countIn: inTrack ? { ...countIn, on: false } : countIn, playhead, bar1At, audio: song.audio ? { zeroAt: bar1At - downbeatOf(song.firstDownbeatMs) } : null };
}

/**
 * Resume a paused song: counted in like Play, then from the start of the bar
 * it was paused in, in that bar's meter and at the tempo of that point (the
 * band's, with its taps and rehearsal speed, times the bar's own). The song's
 * pickup leads into bar 1 only: none here. A Hold goes on. Null: not paused.
 */
export function planResume(opts: {
  from: string;
  state: PlayheadState;
  timeline: Timeline;
  countInBars?: number | null;
  /** As in planPlay: that bar is now. */
  byBand?: boolean;
  now: number;
  prev?: { countIn?: { seq: number } | null };
}): { countIn: CountInState; playhead: PlayheadState; startAt: number } | null {
  const { state, timeline } = opts;
  if (!state.paused || !timeline.bars.length) return null;
  const at = Math.min(Math.max(0, state.bar), timeline.bars.length - 1);
  const bar = timeline.bars[at];
  const countIn = startCountIn({
    from: opts.from,
    songId: state.songId,
    bpm: state.bpm * (bar.tempo ?? 1),
    meter: bar.meter,
    bars: opts.countInBars,
    pickup: 0,
    now: opts.now,
    prev: opts.prev?.countIn ?? null,
  });
  const startAt = opts.byBand ? opts.now : countIn.startAt + countInPlan(countIn).endAt;
  const { paused: _paused, ...rest } = state;
  return { countIn: opts.byBand ? { ...countIn, on: false } : countIn, playhead: { ...rest, seq: nextSeq(state.seq), from: opts.from, on: true, bar: at, startAt }, startAt };
}

/**
 * Where the audio file is on the shared playhead: when its position 0 plays,
 * in this phone's clock (`offset`: the playhead sender's clock minus mine).
 * barStarts reads each bar's tempo (the tempo map, plan part T).
 * Stopped or holding a section: no cue (a recording can't loop a section).
 * `counted`: this start is counted in. From the middle of the song (Resume) the
 * file is then silent until its bar, `startAt` (from the top, what is before
 * bar 1 plays, as ever).
 */
export function audioCue(state: PlayheadState, timeline: Timeline, opts: { firstDownbeatMs?: number | null; offset: number; counted?: boolean }): { songId: string | null; zeroAt: number; startAt?: number } | null {
  if (!state.on || state.hold) return null;
  const bar = Math.min(Math.max(0, state.bar), timeline.bars.length);
  const intoSong = barStarts(timeline, state.bpm)[bar] ?? 0;
  const startAt = state.startAt - opts.offset;
  return { songId: state.songId, zeroAt: startAt - intoSong - downbeatOf(opts.firstDownbeatMs), ...(opts.counted && bar > 0 ? { startAt } : {}) };
}

/** Paused: where in the audio file the band comes back in. Undefined: no file plays along (on Hold, arranged). */
export const pausedFileMs = (state: PlayheadState, timeline: Timeline, firstDownbeatMs?: number | null): number | undefined => {
  if (!state.paused || timeline.arranged) return undefined;
  const cue = audioCue({ ...state, on: true }, timeline, { firstDownbeatMs, offset: 0 });
  return cue ? state.startAt - cue.zeroAt : undefined;
};

/** This start is counted in (Play, Resume): the count-in ends where the playhead begins. */
export const countedIn = (state: PlayheadState, countIn: CountInState | null | undefined): boolean =>
  !!countIn?.on && countIn.songId === state.songId && Math.abs(countIn.startAt + countInPlan(countIn).endAt - state.startAt) < 1;

/**
 * The bar a count-in leads to: 0 from the top; Resume's own (rehearsals). Null: the song is still
 * paused here, the playhead that says which of the two comes right after the count-in.
 */
export const countStartBar = (state: PlayheadState | null | undefined, countIn: CountInState | null | undefined): number | null => {
  if (!state || !countIn?.on || countIn.songId !== state.songId) return 0;
  if (state.paused) return null;
  return state.on && countedIn(state, countIn) ? state.bar : 0;
};

/** From a cue: how long to wait before Play (not before `startAt`), and where in the file to start (late: now, from where the song is). */
export function audioStart(zeroAt: number, now: number, startAt = zeroAt): { waitMs: number; seekMs: number } {
  const at = Math.max(zeroAt, startAt, now);
  return { waitMs: at - now, seekMs: at - zeroAt };
}
