/**
 * Follow the tempo in Stage and rehearsal Live mode (plan §4.1–4.2).
 *
 * A per-device switch (off by default, remembered like the song view). When
 * it is on and the leader starts the song, this phone works out from the
 * shared playhead (useStageLive().playhead, src/lib/playhead.ts) where the
 * band is, many times a second, and shows it:
 * - the chart's current bar lit, its section marked, kept in view;
 * - the lyrics' current line lit, scrolled smoothly (no line timing: section
 *   by section, the lines spread over the section's bars);
 * - one line above the song: "Next: Bridge in 4 bars" (or Starting…,
 *   Waiting for the leader, Repeating…);
 * - on the floor wedge (Duo Laptop pose) a big "Chorus in 4" instead of the
 *   lyrics.
 * The leader also gets Start, Hold / Let go, Go on (a fermata, ad lib) and
 * Stop, and taps a bar, a line or a section to move everyone there. Members
 * only switch the view on or off.
 *
 * The position lives in a small store outside React state, so only the
 * strip, the lit elements and the countdown update while the song plays,
 * not the whole of Stage mode.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/app/components/ui/utils';
import { haptic } from '@/lib/haptics';
import { ScoreJumpContext } from '@/app/components/score/ScoreJump';
import { useT } from '@/lib/i18n';
import { barMs } from '@/lib/meter';
import { sectionLabel } from '@/lib/songFormat';
import { nowMs } from '@/lib/stageClick';
import {
  buildTimeline,
  canFollow as songCanFollow,
  continuePlayhead,
  holdSection,
  inPlace,
  movePause,
  pausedPosition,
  pausePlayhead,
  playheadAt,
  realign,
  releaseHold,
  sectionOf,
  startPlayhead,
  stopPlayhead,
  withoutHolds,
  type PlayheadState,
  type Timeline,
} from '@/lib/playhead';
import { nudgeTempo, syncHere, tapTempoBpm, TAP_RESET_MS, TAPS_NEEDED } from '@/lib/syncTempo';
import { liveArrangement, sectionStep } from '@/lib/arrangement';
import { showUpNext } from '@/lib/setlistAware';
import { atBar, BarsDrawnContext, drawnCell, touchedCell } from '@/lib/songPage/drawnCell';
import { playedCell, barForCell, barForLine, barForSection, posForLine, followContext, followFrame, leaderStartAt, type FollowContext, type FollowFrame, type FollowStatus } from '@/lib/followTempo';
import type { SongChart } from '@/lib/ireal';
import type { StageClickControls } from './StageClick';
import { LineHoldFirst, usePersonalScope } from '@/app/components/songs/PersonalLayer';
import { countInCover, useCountInRoom, useCountInStrip } from './countInRoom';
import { countStartBar } from '@/lib/playSequence';
import type { CountInState } from '@/lib/countIn';
import { useFlag } from '@/lib/appFlags';
import { ANTICIPATION_BEATS, buildChordSync, chordFrame, chordSyncFrom, passingChords, sameChordFrame, simplifyChordSync, type Anticipation, type ChordFrame } from '@/lib/chordSync';
import { overlapPlayed } from '@/lib/lineOverlap';
import { useTranspose } from '@/app/components/ui/Transpose';
import { isPinching } from '@/lib/songPage/usePinch';
import { transposeChord } from '@/lib/transpose';
import { songTempo } from '@/lib/tempoMap';
import { planPlayed } from '@/lib/track/timeline';
import '@/styles/follow.css';
import { NoteText } from '@/app/components/ui/Accidentals';
import { useLockOk } from '@/lib/liveLockLayer';

/** useStageLive().playhead */
export interface StageFollowPlayhead {
  state: PlayheadState | null;
  mine: boolean;
  /** Their clock minus mine (0 for my own playhead). */
  offset: number;
  set: (next: PlayheadState) => void;
  clientId: string;
}

/** The song as Follow the tempo reads it (StageSong / WedgeSong). */
export interface FollowSong {
  id?: string;
  bpm?: number | null;
  chart?: SongChart | null;
  /** The bars of its digital score, for a song with no chart and no words (playhead.ts). */
  form?: SongChart | null;
  /** Shown as drawn: normalizeLyrics() of songs.lyrics (the line keys match the screen). */
  lyrics?: string | null;
  timeSignature?: string | null;
  lineTiming?: unknown;
  /** "3:45", or seconds. */
  duration?: string | number | null;
  /** Live v2 (S3): the song's and this gig's arrangement (raw); a backing track keeps the recording's order. */
  arrangement?: unknown;
  setlistArrangement?: unknown;
  backingTrack?: boolean;
  /** Live v2 (part T): songs.audio_url, its tempo map (raw) and where bar 1 is in it. */
  audio?: string | null;
  tempoMap?: unknown;
  firstDownbeatMs?: number | null;
  /** D4: the sections the cut track plays (songs.track_arrangement, raw; for `audio` only). */
  trackArrangement?: unknown;
  /** songs.track_plan (raw): the song on its bars. */
  trackPlan?: unknown;
}

// ── The per-device switch ──────────────────────────────────────────────────

export const FOLLOW_TEMPO_KEY = 'bw-follow-tempo';
const prefListeners = new Set<() => void>();
const readPref = () => {
  try {
    return localStorage.getItem(FOLLOW_TEMPO_KEY) === '1';
  } catch {
    return false;
  }
};

/** Follow the tempo on this device: off by default, remembered like the song view. */
export function useFollowTempoPreference(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    (cb) => {
      prefListeners.add(cb);
      return () => prefListeners.delete(cb);
    },
    readPref,
    () => false,
  );
  const set = useCallback((next: boolean) => {
    try {
      if (next) localStorage.setItem(FOLLOW_TEMPO_KEY, '1');
      else localStorage.removeItem(FOLLOW_TEMPO_KEY);
    } catch {
      /* per-device preference */
    }
    prefListeners.forEach((l) => l());
  }, []);
  return [on, set];
}

// ── Live v2: one Follow; "Hide moving highlight" per device ────────────────

export const HIDE_HIGHLIGHT_KEY = 'bw-hide-highlight';
const hideListeners = new Set<() => void>();
const readHide = () => {
  try {
    return localStorage.getItem(HIDE_HIGHLIGHT_KEY) === '1';
  } catch {
    return false;
  }
};

/** Live v2: following is song + position; this device can hide the moving highlight (static lyrics). */
export function useHideHighlightPreference(): [boolean, (hide: boolean) => void] {
  const hide = useSyncExternalStore(
    (cb) => {
      hideListeners.add(cb);
      return () => hideListeners.delete(cb);
    },
    readHide,
    () => false,
  );
  const set = useCallback((next: boolean) => {
    try {
      if (next) localStorage.setItem(HIDE_HIGHLIGHT_KEY, '1');
      else localStorage.removeItem(HIDE_HIGHLIGHT_KEY);
    } catch {
      /* per-device preference */
    }
    hideListeners.forEach((l) => l());
  }, []);
  return [hide, set];
}

// ── Simplified chords (live v2, per device; owner 12-16) ───────────────────

export const SIMPLE_CHORDS_KEY = 'bw-simple-chords';
const simpleListeners = new Set<() => void>();
const readSimple = () => {
  try {
    return localStorage.getItem(SIMPLE_CHORDS_KEY) === '1';
  } catch {
    return false;
  }
};

/** Live v2: this musician hides the passing chords (a beat or less) in the lyrics and the chart. Off by default. */
export function useSimplifiedChords(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(
    (cb) => {
      simpleListeners.add(cb);
      return () => simpleListeners.delete(cb);
    },
    readSimple,
    () => false,
  );
  const set = useCallback((next: boolean) => {
    try {
      if (next) localStorage.setItem(SIMPLE_CHORDS_KEY, '1');
      else localStorage.removeItem(SIMPLE_CHORDS_KEY);
    } catch {
      /* per-device preference */
    }
    simpleListeners.forEach((l) => l());
  }, []);
  return [on, set];
}

// ── Chord anticipation (live v2, per device) ───────────────────────────────

export const CHORD_ANTICIPATION_KEY = 'bw-chord-anticipation';
const antListeners = new Set<() => void>();
const readAnticipation = (): Anticipation => {
  try {
    const v = localStorage.getItem(CHORD_ANTICIPATION_KEY);
    return v === 'off' || v === 'one' ? v : 'half';
  } catch {
    return 'half';
  }
};

/** How early the next chord lights on this device: off / half a beat (default) / one beat. */
export function useChordAnticipation(): [Anticipation, (v: Anticipation) => void] {
  const v = useSyncExternalStore(
    (cb) => {
      antListeners.add(cb);
      return () => antListeners.delete(cb);
    },
    readAnticipation,
    () => 'half' as Anticipation,
  );
  const set = useCallback((next: Anticipation) => {
    try {
      if (next === 'half') localStorage.removeItem(CHORD_ANTICIPATION_KEY);
      else localStorage.setItem(CHORD_ANTICIPATION_KEY, next);
    } catch {
      /* per-device preference */
    }
    antListeners.forEach((l) => l());
  }, []);
  return [v, set];
}

// ── The position, as a store ───────────────────────────────────────────────

interface FrameStore {
  get: () => FollowChordsFrame | null;
  subscribe: (cb: () => void) => () => void;
}

/** How often the position is worked out: enough for a bar or a line, light on the battery. */
const TICK_MS = 40;
/** With chord-level sync (live v2): a chord change shows within 20 ms of its beat. */
const CHORD_TICK_MS = 20;

const sameFrame = (a: FollowChordsFrame | null, b: FollowChordsFrame | null) =>
  a === b ||
  (!!a &&
    !!b &&
    a.cell === b.cell &&
    a.chartSection === b.chartSection &&
    a.lyricSection === b.lyricSection &&
    a.line === b.line &&
    a.held === b.held &&
    a.label === b.label &&
    a.bar === b.bar &&
    JSON.stringify(a.status) === JSON.stringify(b.status) &&
    sameChordFrame(a.chords?.chart, b.chords?.chart) &&
    sameChordFrame(a.chords?.lyric, b.chords?.lyric) &&
    sameChordFrame(a.chords?.held, b.chords?.held) &&
    !!a.upNext === !!b.upNext &&
    a.section === b.section &&
    a.barsToNext === b.barsToNext);

/** Live v2: the frame with the chord to play now and the next one (chordSync.ts). */
export type FollowChordsFrame = FollowFrame & {
  chords?: {
    chart: ChordFrame;
    lyric: ChordFrame;
    /** Two voices at once: the first line's chords beside the second one's (songs whose lines overlap). */
    held?: ChordFrame;
  };
  /** Live v2 (plan L5): the last section or the last 8 bars: the Up next card shows. */
  upNext?: boolean;
  /** Live v2: the timeline section being played, and how many bars to the next one (the section bar). */
  section?: number;
  barsToNext?: number | null;
};

const secondsOf = (d: string | number | null | undefined) => {
  if (typeof d === 'number') return d > 0 ? d : null;
  const m = typeof d === 'string' ? d.match(/^(\d+):(\d{2})$/) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export interface FollowTempo {
  /** Stage is live (there is a shared playhead to follow). */
  available: boolean;
  /** The switch on this device. */
  on: boolean;
  setOn: (on: boolean) => void;
  /** The song can be followed (a BPM, and a chart or lyrics). */
  canFollow: boolean;
  /** It can't for want of a BPM: "Add a BPM to follow this song". */
  needsBpm: boolean;
  /** Switched on, and the playhead runs on this song. */
  active: boolean;
  /** Switched on and followable: the strip shows. */
  shown: boolean;
  leader: boolean;
  /** The song followed (setlist row id), and whether the band's playhead runs on it, followed here or not. */
  songId: string | null;
  running: boolean;
  ctx: FollowContext | null;
  store: FrameStore;
  start: () => void;
  hold: () => void;
  release: () => void;
  goOn: () => void;
  stop: () => void;
  /** Leader in a rehearsal: stop here, to resume from the start of this bar (playhead.pausePlayhead). */
  pause: () => void;
  /** The band is paused on this song (state.bar: where it resumes from). */
  paused: boolean;
  /** The bar the count-in leads to (playSequence.countStartBar): 0 from the top, null not known yet. */
  fromBar: number | null;
  /** The tempo it goes on at. */
  fromBpm?: number;
  /** Leader: a tap on the song (a bar, a line, a section heading) moves everyone there. */
  tap: (target: EventTarget | null) => boolean;
  /** Live v2: chord-level sync is on (the chord now and the next one light, not just the bar). */
  chords: boolean;
  /** Live v2: the first chord of the chart and of the lyrics, before anything plays. */
  firstChord?: { chart?: string; lyric?: string };
  /** Live v2: every chord of the song, one after the other (NOW and NEXT keep one size, with room for the longest two). */
  songChords?: { chart: string[]; lyric: string[] };
  /** Live v2: one Follow (no "Follow the tempo" switch); the switch hides the moving highlight. */
  v2: boolean;
  /** Live v2, leader: "Sync here" on a long-pressed bar, line or section (on the beat). */
  syncAt: (target: EventTarget | null) => boolean;
  /** Live v2, leader: the song position (in bars) of a long-pressed bar / line / section; null when it is none. */
  syncPoint: (target: EventTarget | null) => number | null;
  /** Live v2, leader: move the band to that position, on the beat nearest now ("Sync the band here", confirmed). */
  syncTo: (at: number) => boolean;
  /** The same for a chart cell ("section:bar"): the time through it nearest now. */
  syncCell: (cell: string) => boolean;
  /** Live v2, leader: one tap on the beat; after four steady ones the band's BPM follows. Taps still needed (0: applied). */
  tapTempo: () => { left: number; bpm: number | null };
  /** Live v2 (S3), leader while the band plays: the pedal moves everyone to the next section (1) or back (-1), on the beat. */
  stepSection: (d: 1 | -1) => boolean;
  /** Live v2, "Simplified chords" on this device: the drawn chord tokens to hide (chordSync keys); null when off. */
  passing: { chart: Set<string>; lyric: Set<string> } | null;
}

export function useFollowTempo(opts: {
  playhead?: StageFollowPlayhead;
  song?: FollowSong | null;
  isLeader: boolean;
  click?: StageClickControls;
  /** Live v2 (band flag live_v2): one Follow, chord-level sync, Sync here, tap tempo. */
  chords?: boolean;
  /** false: fermatas and ad lib bars don't wait (Practice: no leader to tap Continue). */
  holds?: boolean;
  /** The band's count-in: in a rehearsal it can lead to the middle of the song (Resume). */
  countIn?: CountInState | null;
}): FollowTempo {
  const { playhead, song, isLeader, click, chords = false, holds = true, countIn } = opts;
  const v2 = chords;
  const [anticipation] = useChordAnticipation();
  const [pref, setPref] = useFollowTempoPreference();
  const [hide, setHide] = useHideHighlightPreference();
  // Live v2: following the leader is following the song and its position; only the highlight can be hidden.
  const on = v2 ? !hide : pref;
  const setOn = useCallback((next: boolean) => (v2 ? setHide(!next) : setPref(next)), [v2, setHide, setPref]);
  // The kill switch (app_flags follow_tempo, docs/flags.md): off, there is nothing to follow, so
  // the switch, the strip, the leader's buttons and the lit bar all go. This device's own choice
  // (`on`) is kept for when it is back.
  const flagOn = useFlag('follow_tempo');
  const available = flagOn && !!playhead;
  const canFollow = !!song && songCanFollow({ bpm: song.bpm, chart: song.chart, lyrics: song.lyrics, form: song.form });
  const needsBpm = !!song && !(song.bpm && song.bpm > 0);
  const timeline = useMemo(() => {
    const tl =
      song && canFollow
        ? buildTimeline({
            chart: song.chart,
            form: song.form,
            lyrics: song.lyrics,
            timeSignature: song.timeSignature,
            bpm: song.bpm,
            durationSeconds: secondsOf(song.duration),
            lineTiming: song.lineTiming,
            trackPlan: planPlayed(song.trackPlan, song.audio, song),
            // Live v2 (S3): every phone follows the same arranged timeline.
            ...(v2
              ? {
                  // D4: or the sections the cut track plays.
                  ...liveArrangement(song),
                  // Part T: the bars at the track's tempo map, or a section's "= 92".
                  tempoMap: songTempo(song),
                  tempoMarks: true,
                }
              : {}),
          })
        : null;
    return tl && !holds ? withoutHolds(tl) : tl;
  }, [song, canFollow, v2, holds]);
  const ctx = useMemo(() => (timeline ? followContext(timeline, song?.lyrics) : null), [timeline, song?.lyrics]);
  const fullSync = useMemo(() => (chords && ctx ? buildChordSync(ctx, song?.chart, song?.lyrics) : null), [chords, ctx, song?.chart, song?.lyrics]);
  // "Simplified chords": the passing ones are not drawn, and NOW / NEXT / Big chords skip them.
  const [simple] = useSimplifiedChords();
  const chordSync = useMemo(() => (fullSync && simple ? simplifyChordSync(fullSync) : fullSync), [fullSync, simple]);
  const passing = useMemo(() => (fullSync && simple ? passingChords(fullSync) : null), [fullSync, simple]);
  const songChords = useMemo(() => (chordSync ? { chart: chordSync.chart.map((c) => c.chord), lyric: chordSync.lyric.map((c) => c.chord) } : undefined), [chordSync]);
  const state = playhead?.state ?? null;
  const offset = playhead?.offset ?? 0;
  const active = available && on && !!ctx && !!state && inPlace(state) && (state.songId ?? null) === (song?.id ?? null);

  // The store: the frame, worked out every TICK_MS while active.
  const frameRef = useRef<FollowChordsFrame | null>(null);
  const listeners = useRef(new Set<() => void>());
  const store = useMemo<FrameStore>(
    () => ({
      get: () => frameRef.current,
      subscribe: (cb) => {
        listeners.current.add(cb);
        return () => listeners.current.delete(cb);
      },
    }),
    [],
  );
  useEffect(() => {
    const emit = (next: FollowChordsFrame | null) => {
      if (sameFrame(frameRef.current, next)) return;
      frameRef.current = next;
      listeners.current.forEach((l) => l());
    };
    if (!active || !ctx || !state) {
      emit(null);
      return;
    }
    const early = ANTICIPATION_BEATS[anticipation];
    const { start } = state;
    const firstPass = chordSync && chordSyncFrom(chordSync, (o) => overlapPlayed(o, { start }));
    const later = chordSync && state.hold ? chordSyncFrom(chordSync, (o) => overlapPlayed(o, { loopFrom: state.hold![0] })) : firstPass;
    const tick = () => {
      const pos = state.paused ? pausedPosition(ctx.timeline, state) : playheadAt(ctx.timeline, state, nowMs(), offset);
      const frame: FollowChordsFrame = followFrame(ctx, pos, state);
      if (v2) {
        frame.upNext = showUpNext(ctx.timeline, pos);
        frame.section = pos.before ? -1 : pos.done ? ctx.timeline.sections.length : pos.section;
        frame.barsToNext = pos.barsToNext;
      }
      const sync = pos.looped ? later : firstPass;
      if (sync && later) {
        // The hold as the playhead reads it (playheadAt): only when it starts inside it.
        const hold = state.hold && state.hold[0] <= state.bar && state.bar <= state.hold[1] ? state.hold : null;
        frame.chords = {
          chart: chordFrame(sync.chart, sync, pos, { anticipation: early, hold }),
          lyric: chordFrame(sync.lyric, sync, pos, { anticipation: early, hold, loop: later.lyric }),
          ...(sync.held ? { held: chordFrame(sync.held, sync, pos, { anticipation: early, hold, loop: later.held }) } : {}),
        };
      }
      emit(frame);
    };
    tick();
    // Paused: it stands still.
    if (state.paused) return;
    // Chord-level sync: often enough to land on the beat (a beat at 180 BPM is 333 ms).
    const id = window.setInterval(tick, chordSync ? CHORD_TICK_MS : TICK_MS);
    return () => window.clearInterval(id);
  }, [active, ctx, state, offset, chordSync, anticipation, v2]);

  // The leader's taps. A state from another phone is first put in my clock.
  const leader = isLeader && available;
  const mineNow = () => (state && !playhead?.mine ? { ...state, startAt: state.startAt - offset } : state);
  const send = (next: PlayheadState) => {
    haptic.tap();
    playhead?.set(next);
  };
  const start = () => {
    if (!leader || !ctx || !song?.bpm || !playhead) return;
    const clickState = click?.mine && click.state?.on ? click.state : null;
    const startAt = leaderStartAt({ now: nowMs(), click: clickState, barMs: barMs(ctx.timeline.bars[0].meter, song.bpm * (ctx.timeline.bars[0].tempo ?? 1)) });
    send(startPlayhead({ from: playhead.clientId, songId: song.id ?? null, bpm: song.bpm, startAt, prev: state }));
  };
  const letGo = (s: PlayheadState, now: number, c: FollowContext) => releaseHold(s, now, c.timeline);
  const withState = (fn: (s: PlayheadState, now: number, c: FollowContext) => PlayheadState) => () => {
    const s = mineNow();
    if (!leader || !ctx || !s || !(s.on || (fn === letGo && s.paused))) return;
    send(fn(s, nowMs(), ctx));
  };
  const hold = withState((s, now, c) => holdSection(s, now, c.timeline));
  const release = withState(letGo);
  const goOn = withState((s, now, c) => continuePlayhead(s, now, c.timeline));
  // Stop needs no place in the song: one with a tempo and no words, chart or score has no timeline (`ctx`),
  // Play starts it all the same, and its Stop did nothing. The same with Follow the tempo switched off for everyone.
  const stop = () => {
    const s = mineNow();
    if (isLeader && s?.on) send(stopPlayhead(s));
  };
  const pause = withState((s, now, c) => pausePlayhead(s, now, c.timeline));
  const here = (state?.songId ?? null) === (song?.id ?? null);
  const paused = available && !!ctx && !!state?.paused && here;
  const tap = (target: EventTarget | null) => {
    // Live v2: a plain tap never moves the band (accidental taps did); Sync here is a long-press.
    if (v2) return false;
    const s = mineNow();
    if (!leader || !active || !ctx || !s || !(target instanceof Element)) return false;
    const near = frameRef.current?.bar ?? 0;
    let bar: number | null = null;
    const cell = touchedCell(target);
    const line = target.closest('[data-line]')?.getAttribute('data-line');
    const chartSec = target.closest('[data-chart-section]')?.getAttribute('data-chart-section');
    const lyricSec = target.closest('[data-lyric-section],[data-structure-section]');
    if (cell) {
      const [a, b, n] = cell.split(':').map(Number);
      bar = barForCell(ctx, a, b, near, n);
    } else if (line) {
      bar = barForLine(ctx, line, near);
    } else if (chartSec != null) {
      bar = barForSection(ctx, { chart: Number(chartSec) }, near);
    } else if (lyricSec) {
      const n = Number(lyricSec.getAttribute('data-lyric-section') ?? lyricSec.getAttribute('data-structure-section'));
      bar = barForSection(ctx, { lyric: n }, near);
    }
    if (bar == null) return false;
    send(realign(s, bar, nowMs(), ctx.timeline));
    return true;
  };

  /** Live v2: the long-pressed bar / line / section → its bar position, then Sync here on the beat. */
  const syncPoint = (target: EventTarget | null): number | null => {
    if (!v2 || !leader || !active || !ctx || !mineNow() || !(target instanceof Element)) return null;
    const near = frameRef.current?.bar ?? 0;
    let at: number | null = null;
    const cell = touchedCell(target);
    const line = target.closest('[data-line]')?.getAttribute('data-line');
    const chartSec = target.closest('[data-chart-section]')?.getAttribute('data-chart-section');
    const lyricSec = target.closest('[data-lyric-section],[data-structure-section]');
    if (cell) {
      const [a, b, n] = cell.split(':').map(Number);
      at = barForCell(ctx, a, b, near, n);
    } else if (line) {
      at = posForLine(ctx, line, near);
    } else if (chartSec != null) {
      at = barForSection(ctx, { chart: Number(chartSec) }, near);
    } else if (lyricSec) {
      const n = Number(lyricSec.getAttribute('data-lyric-section') ?? lyricSec.getAttribute('data-structure-section'));
      at = barForSection(ctx, { lyric: n }, near);
    }
    return at;
  };
  const syncTo = (at: number) => {
    const s = mineNow();
    if (!v2 || !leader || !active || !ctx || !s) return false;
    haptic.medium();
    playhead?.set(s.paused ? movePause(s, at, ctx.timeline) : syncHere(s, ctx.timeline, at, nowMs()));
    return true;
  };
  const syncAt = (target: EventTarget | null) => {
    const at = syncPoint(target);
    return at != null && syncTo(at);
  };

  const syncCell = (cell: string) => {
    if (!ctx) return false;
    const [a, b] = cell.split(':').map(Number);
    const at = barForCell(ctx, a, b, frameRef.current?.bar ?? 0);
    return at != null && syncTo(at);
  };

  const stepSection = (d: 1 | -1) => {
    const s = mineNow();
    // Paused: the place to resume from moves instead.
    if (v2 && leader && paused && ctx && s?.paused) {
      const to = sectionStep(ctx.timeline, s.bar, d);
      if (to == null) return false;
      haptic.medium();
      playhead?.set(movePause(s, to, ctx.timeline));
      return true;
    }
    // While this song plays, also with the moving highlight hidden on this phone.
    if (!v2 || !leader || !available || !ctx || !s?.on || (s.songId ?? null) !== (song?.id ?? null)) return false;
    const pos = playheadAt(ctx.timeline, s, nowMs(), 0);
    if (pos.before || pos.done) return false;
    const at = sectionStep(ctx.timeline, pos.bar + pos.phase, d);
    if (at == null) return false;
    haptic.medium();
    playhead?.set(syncHere(s, ctx.timeline, at, nowMs()));
    return true;
  };

  const taps = useRef<number[]>([]);
  const tapTempo = () => {
    const now = nowMs();
    const last = taps.current[taps.current.length - 1];
    if (last != null && now - last > TAP_RESET_MS) taps.current = [];
    taps.current = [...taps.current, now].slice(-8);
    haptic.tap();
    const bpm = tapTempoBpm(taps.current);
    const s = mineNow();
    if (bpm == null) return { left: Math.max(1, TAPS_NEEDED - taps.current.length), bpm: null };
    if (v2 && leader && ctx && s?.on) playhead?.set(nudgeTempo(s, ctx.timeline, bpm, now));
    return { left: 0, bpm };
  };

  return {
    available,
    on,
    setOn,
    canFollow,
    needsBpm,
    active,
    shown: available && on && canFollow,
    leader,
    songId: song?.id ?? null,
    running: !!state?.on && (state.songId ?? null) === (song?.id ?? null),
    ctx,
    store,
    start,
    hold,
    release,
    goOn,
    stop,
    pause,
    paused,
    fromBar: (state?.songId ?? null) === (song?.id ?? null) ? countStartBar(state, countIn) : 0,
    fromBpm: state?.bpm,
    tap,
    chords: !!chordSync,
    songChords,
    firstChord: chordSync ? { chart: chordSync.chart[0]?.chord, lyric: chordSync.lyric[0]?.chord } : undefined,
    v2,
    syncAt,
    syncPoint,
    syncTo,
    syncCell,
    tapTempo,
    stepSection,
    passing,
  };
}

const useFrame = (follow: FollowTempo) => useSyncExternalStore(follow.store.subscribe, follow.store.get, () => null);
/** The frame the song is at (null when not following): for the parts outside this file (Up next). */
export const useFollowFrame = useFrame;

// ── Words ──────────────────────────────────────────────────────────────────

type T = ReturnType<typeof useT>;
const nameOf = (label: string | null, t: T) => (label ? sectionLabel(label, t) : null);

/** Where a bar is, as Live says it everywhere: "Chorus · Bar 2". */
export function placeText(timeline: Timeline, bar: number, t: T): string {
  const sec = timeline.sections[sectionOf(timeline, bar)];
  const n = sec ? bar - sec.start + 1 : bar + 1;
  const name = nameOf(sec?.label ?? null, t);
  return name ? t('{section} · Bar {n}', { section: name, n }) : t('Bar {n}', { n });
}

/** The one line above the song. */
export function statusText(status: FollowStatus, t: T): string {
  switch (status.kind) {
    case 'starting':
      return t('Starting…');
    case 'paused':
      return status.held ? `${t('Paused')} · ${status.label ? t('Repeating {section}', { section: nameOf(status.label, t)! }) : t('Repeating this section')}` : t('Paused');
    case 'waiting':
      return t('Waiting for the leader');
    case 'end':
      return t('End of the song');
    case 'holding': {
      const name = nameOf(status.label, t);
      return name ? t('Repeating {section} until the leader lets go', { section: name }) : t('Repeating this section until the leader lets go');
    }
    case 'last': {
      const name = nameOf(status.label, t);
      return name ? t('Last section: {section}', { section: name }) : t('Last section');
    }
    case 'next': {
      const name = nameOf(status.label, t);
      if (!name) return status.bars === 1 ? t('Next section in 1 bar') : t('Next section in {n} bars', { n: status.bars });
      return status.bars === 1 ? t('Next: {section} in 1 bar', { section: name }) : t('Next: {section} in {n} bars', { section: name, n: status.bars });
    }
  }
}

// ── The switch ─────────────────────────────────────────────────────────────

export const FollowTempoSwitch: React.FC<{ follow: FollowTempo; accent: string; className?: string; /** Can edit the song (add its BPM). */ canEditSong?: boolean }> = ({ follow, accent, className, canEditSong = true }) => {
  const t = useT();
  if (!follow.available) return null;
  const disabled = !follow.canFollow;
  // No lines or chart to light: a switch that can't be used, with no reason beside it, isn't shown.
  if (disabled && !follow.needsBpm) return null;
  const checked = follow.on && !disabled;
  return (
    <span className={cn('flex items-center gap-2 min-w-0', className)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        aria-describedby={disabled && follow.needsBpm ? 'bw-follow-needs-bpm' : undefined}
        onClick={() => {
          haptic.tap();
          follow.setOn(!follow.on);
        }}
        className={cn(
          'flex items-center gap-2 min-h-9 px-3 rounded-full border bw-label-sm whitespace-nowrap shrink-0 disabled:opacity-40',
          checked ? 'border-transparent text-black' : 'border-white/40 text-white',
        )}
        style={checked ? { backgroundColor: accent } : undefined}
      >
        <span aria-hidden className={cn('w-2 h-2 rounded-full shrink-0', checked ? 'bg-black' : 'border border-white')} />
        {/* One name in v1 and v2 (audit 12-15 C-7): next to "Follow leader" a second
            "Follow" pill read as the same switch. It shows or hides the moving highlight. */}
        {t('Moving highlight')}
      </button>
      {disabled && follow.needsBpm && (
        <span id="bw-follow-needs-bpm" className="bw-label-xs normal-case text-white/60 min-w-0">
          {canEditSong ? t('Add a BPM to follow this song') : t('No BPM yet: ask an admin to add it')}
        </span>
      )}
    </span>
  );
};

// ── The strip, with the leader's buttons ───────────────────────────────────

const FollowButton: React.FC<{ onPress: () => void; children: React.ReactNode; tone?: 'accent' | 'plain'; pressed?: boolean; accent: string; big?: boolean; tapTempo?: boolean }> = ({
  onPress,
  children,
  tone = 'plain',
  pressed,
  accent,
  big,
  tapTempo,
}) => (
  <button
    type="button"
    data-tap-tempo={tapTempo ? '' : undefined}
    aria-pressed={pressed}
    onClick={onPress}
    className={cn(
      'flex items-center justify-center rounded-full bw-label-sm whitespace-nowrap shrink-0 border',
      big ? 'min-h-14 px-5' : 'min-h-11 px-4',
      tone === 'accent' ? 'border-transparent text-black' : pressed ? 'border-white bg-white text-black' : 'border-white/40 text-white',
    )}
    style={tone === 'accent' ? { backgroundColor: accent } : undefined}
  >
    {children}
  </button>
);

/** Start · Hold / Let go · Go on · Stop: the leader's, one row. */
export const FollowLeaderButtons: React.FC<{
  follow: FollowTempo;
  accent: string;
  big?: boolean;
  className?: string;
  noStart?: boolean;
  noStop?: boolean;
  /** Live v2 over the song: Tap tempo is in Options. */
  noTap?: boolean;
}> = ({
  follow,
  accent,
  big,
  className,
  noStart,
  noStop,
  noTap,
}) => {
  const t = useT();
  const frame = useFrame(follow);
  if (!follow.leader || !follow.shown) return null;
  const running = follow.active && !!frame && frame.status.kind !== 'end' && frame.status.kind !== 'paused';
  // Paused with Hold on: it can be let go before Resume.
  const held = frame?.status.kind === 'holding' || (frame?.status.kind === 'paused' && !!frame.status.held);
  return (
    <span className={cn('flex items-center gap-2 shrink-0', className)}>
      {!running && !held ? (
        // Live v2: Play (count-in, then the song) is the one start: no second Start here.
        noStart ? null : (
          <FollowButton onPress={follow.start} tone="accent" accent={accent} big={big}>
            {t('Start', { context: 'follow' })}
          </FollowButton>
        )
      ) : frame?.status.kind === 'waiting' ? (
        <FollowButton onPress={follow.goOn} tone="accent" accent={accent} big={big}>
          {t('Go on')}
        </FollowButton>
      ) : (
        <FollowButton onPress={held ? follow.release : follow.hold} pressed={held} accent={accent} big={big}>
          {held ? t('Let go') : t('Hold', { context: 'follow' })}
        </FollowButton>
      )}
      {!noStop && (running || (follow.active && frame?.status.kind === 'end')) && (
        <FollowButton onPress={follow.stop} accent={accent} big={big}>
          {t('Stop', { context: 'follow' })}
        </FollowButton>
      )}
      {follow.v2 && running && !noTap && <TapTempoButton follow={follow} accent={accent} big={big} />}
    </span>
  );
};

/** Live v2, leader: tap four times on the beat; the band's BPM follows (the playhead keeps its place). */
const TapTempoButton: React.FC<{ follow: FollowTempo; accent: string; big?: boolean }> = ({ follow, accent, big }) => {
  const t = useT();
  const [said, setSaid] = React.useState<{ left: number; bpm: number | null } | null>(null);
  useEffect(() => {
    if (!said) return;
    // Back to "Tap tempo" after a pause (the taps start again too).
    const id = window.setTimeout(() => setSaid(null), said.bpm ? 2_500 : TAP_RESET_MS);
    return () => window.clearTimeout(id);
  }, [said]);
  const label = !said ? t('Tap tempo') : said.bpm ? t('{bpm} BPM', { bpm: Math.round(said.bpm) }) : said.left === 1 ? t('Tap 1 more') : t('Tap {n} more', { n: said.left });
  return (
    <FollowButton onPress={() => setSaid(follow.tapTempo())} pressed={!!said && !said.bpm} accent={accent} big={big} tapTempo>
      {label}
    </FollowButton>
  );
};

/** "Next: Bridge in 4 bars": the one line above the song, and the leader's buttons beside it. */
/**
 * `compact` (live v2 with its transport): only while the song runs, without
 * Stop (the transport has it); the idle "Press Play…" is the transport's too.
 */
export const FollowStrip: React.FC<{
  follow: FollowTempo;
  accent: string;
  className?: string;
  noStart?: boolean;
  compact?: boolean;
  /** Live v2 wide layouts: the rail / top deck say where we are; only the leader's buttons here. */
  noStatus?: boolean;
}> = ({ follow, accent, className, noStart, compact, noStatus }) => {
  const t = useT();
  const frame = useFrame(follow);
  // The count-in strip says it is starting; a row here for those beats would push the song up when it goes.
  const stripUp = !!useCountInStrip();
  // The strip goes a moment before the playhead says bar 1 is here: no hint for that moment either.
  const counted = useRef(false);
  if (stripUp) counted.current = true;
  else if (frame && frame.status.kind !== 'starting') counted.current = false;
  const countingIn = stripUp || counted.current;
  if (!follow.shown) return null;
  // Over a live v2 song only what needs a hand: a section being repeated (Let go) or a wait (Go on).
  // Hold and Tap tempo are in Options; where we are is the strip / deck / rail.
  // Nothing while bar 1 is coming: the count comes a moment after the playhead and goes a moment before it, and a row for
  // those moments pushed the words down and up again (Dec 31).
  if (compact && !(follow.active && frame && (frame.status.kind === 'holding' || frame.status.kind === 'waiting' || (frame.status.kind === 'paused' && frame.status.held)))) return null;
  if (noStatus && !follow.leader) return null;
  const text =
    follow.active && frame
      ? statusText(frame.status, t)
      : follow.leader
        ? noStart
          ? t('Press Play: the band is counted in, then the song starts')
          : t('The band follows when you start')
        : t('Starts when the leader starts the song');
  // How to re-align, said while bar 1 is coming (then the song needs the room).
  const hint = follow.leader && follow.active && frame?.status.kind === 'starting' && !countingIn;
  return (
    <div className={cn('flex flex-col gap-1 shrink-0', className)} data-follow-strip>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 min-h-11">
        {noStatus ? (
          <span className="flex-1" />
        ) : (
          <p role="status" aria-live="polite" className="bw-label-md normal-case min-w-0 flex-1" style={follow.active && frame ? { color: accent } : undefined}>
            {text}
          </p>
        )}
        <FollowLeaderButtons follow={follow} accent={accent} noStart={noStart} noStop={compact} noTap={compact} />
      </div>
      {hint && (
        <p className="bw-label-xs normal-case text-white/60">
          {follow.v2 ? t('Long-press a bar, line or section: Sync here moves everyone there, on the beat.') : t('Tap a bar, line or section to move everyone there.')}
        </p>
      )}
    </div>
  );
};

// ── The lit bar / line / section ───────────────────────────────────────────

/** The nearest scrolling box (the song's own column). */
const scroller = (el: Element | null): HTMLElement | null => {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
};

/**
 * The chord being played in a chord chart section (the boxes from the lyrics) taller than
 * half its scrolling box; null for a shorter one, which stays in view as a whole.
 */
const tallSectionChord = (section: Element): Element | null => {
  const now = section.querySelector('[data-follow-chord="now"]');
  const box = now ? scroller(section) : null;
  return box && section.getBoundingClientRect().height > box.clientHeight / 2 ? now : null;
};

/**
 * How much of the scrolling box's top is covered by what is pinned there (a sticky title
 * row, as on the Duo's upright half in Laptop pose): what scrolls under it can't be read.
 */
const pinnedCover = (box: HTMLElement, boxTop: number): number => {
  let cover = 0;
  // Stuck, an element sits at the box's top padding plus its own `top`, not at the box's edge:
  // the Duo's upright half is padded 8 px, its title stuck at 8 (release gate 3, N2).
  const pad = parseFloat(getComputedStyle(box).paddingTop) || 0;
  box.querySelectorAll<HTMLElement>('.sticky').forEach((el) => {
    const cs = getComputedStyle(el);
    if (cs.position !== 'sticky' || el.closest('[data-follow-on]')) return;
    const r = el.getBoundingClientRect();
    const stuckAt = boxTop + pad + (parseFloat(cs.top) || 0);
    if (r.top <= stuckAt + 2 && r.bottom > boxTop) cover = Math.max(cover, r.bottom - boxTop);
  });
  return cover;
};

/**
 * Where the follow scroll puts the song: the sung line a third of the way down what can be
 * read (under anything pinned on top), and, when the chord row looping under the lines sits
 * above it, that row too, as long as the line still fits (release gate 2, N2).
 */
export function followScrollTop(p: { target: number; targetHeight: number; row: number | null; rowHeight?: number; cover: number; height: number; /** How far down what can be read (a third). */ share?: number }): number {
  const readable = p.height - p.cover;
  let y = p.target - p.cover - readable * (p.share ?? 1 / 3);
  /** What the line's start never goes under. */
  let shut = p.cover;
  if (p.row != null && p.row < p.target) {
    const lowest = p.target + p.targetHeight - p.height + 8;
    const withRow = p.row - p.cover - 8;
    if (withRow >= lowest || p.rowHeight == null) y = Math.max(Math.min(y, withRow), lowest);
    else {
      // Row and line don't fit together (a short strip under the Stage manager card, release gate 3,
      // N5): the row pins at the top (sticky, follow.css), so the line goes under it, a third of the
      // way down what is left, and never below the strip's end.
      const under = p.cover + p.rowHeight + 4;
      shut = under;
      y = Math.max(Math.min(p.target - under - (p.height - under) / 3, p.target - under), lowest);
    }
  }
  // Whole while it is lit (largest text): its end in sight, its start never past the top, even taller than the room.
  y = Math.min(Math.max(y, p.target + p.targetHeight + 8 - p.height), p.target - shut);
  return Math.max(0, y);
}

/** The last chord row before a lyric line, in its section (the row looping under it). */
const rowBefore = (line: Element): Element | null => {
  const section = line.closest('section');
  if (!section) return null;
  let found: Element | null = null;
  for (const r of Array.from(section.querySelectorAll('[data-chord-row]'))) {
    if (r.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING) found = r;
  }
  return found;
};

/** Where an element lies in the flow, not where `position: sticky` holds it now. */
const flowTop = (el: HTMLElement): number => {
  const was = el.style.position;
  el.style.position = 'static';
  const top = el.getBoundingClientRect().top;
  el.style.position = was;
  return top;
};

/** The colour behind the song: a pinned row is drawn on it, so the lines scrolling under it don't show through. */
const backdrop = (el: HTMLElement | null): string => {
  for (let p = el; p; p = p.parentElement) {
    const bg = getComputedStyle(p).backgroundColor;
    if (bg && bg !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(bg)) return bg;
  }
  return 'transparent';
};

/** After the player scrolls by hand, the song stays where they put it for a moment. */
const HANDS_OFF_MS = 4000;
/** A line put on screen is looked at again this long after. */
const SETTLED_MS = 900;
/** Live v2: how long the leader holds a bar / line for "Sync here", and how far the finger may wander. */
export const SYNC_PRESS_MS = 550;
/** Live v2: an unanswered "Sync the band here?" goes away after this long (the band stays where it is). Not while paused. */
export const SYNC_CONFIRM_MS = 8_000;
const SYNC_TARGETS = '[data-cell],[data-line],[data-chart-section],[data-lyric-section],[data-structure-section]';
const PRESS_SLOP_PX = 10;

const prefersReducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
/** The song's own page: the lit line a little lower than in Live, 36% down. */
const PAGE_SHARE = 0.36;

/**
 * Wraps the song (SongBody): lights what is being played (data-follow-now),
 * keeps it in view, and takes the leader's taps to re-align. `page`: the song's own page
 * (songs/reading): its place on the screen, no gliding with Reduce motion on, and the top its
 * box says is covered (`scroll-padding-top`, `scroll-padding-bottom`).
 */
export const FollowArea: React.FC<{ follow: FollowTempo; accent: string; children: React.ReactNode; className?: string; page?: boolean }> = ({ follow, accent, children, className, page = false }) => {
  const t = useT();
  const frame = useFrame(follow);
  const ref = useRef<HTMLDivElement | null>(null);
  const touchedAt = useRef(0);
  // At large text the timer and Mark scroll with the words, above this area: a hand on them, or the focus, counts too.
  useEffect(() => {
    const column = ref.current?.closest('[data-live-words]');
    if (!column) return;
    const touched = () => {
      touchedAt.current = Date.now();
    };
    const focused = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) touched();
    };
    column.addEventListener('touchmove', touched, { passive: true });
    column.addEventListener('wheel', touched, { passive: true });
    column.addEventListener('focusin', focused);
    return () => {
      column.removeEventListener('touchmove', touched);
      column.removeEventListener('wheel', touched);
      column.removeEventListener('focusin', focused);
    };
  }, []);
  const lastTarget = useRef<Element | null>(null);
  // Two voices at once: the second line, beside the one the scroll holds on.
  const lastSecond = useRef<Element | null>(null);
  const lastRow = useRef<Element | null>(null);
  // What the last placement used: placed again when the pinned row changes, or when the song's box
  // changes height (Stage's strip under the Regia card is 43 px during the count-in, then 125).
  const placedPin = useRef<Element | null>(null);
  /** When the line lit was last put on screen (0: looked at again since). */
  const placedAt = useRef(0);
  const [, lookAgain] = useState(0);
  const placedBox = useRef<{ box: HTMLElement; ro: ResizeObserver | null; resized: boolean } | null>(null);
  // What is pinned above the row (its `top`): measured again when the box scrolls or something sticky
  // comes or goes, as Stage's sideways head does once the Stage manager card scrolls away (gate 3, N5).
  const pinCover = useRef<{ box: HTMLElement; cover: number; stickies: number; frame: number; off: () => void } | null>(null);
  useEffect(
    () => () => {
      placedBox.current?.ro?.disconnect();
      pinCover.current?.off();
    },
    [],
  );
  // Live v2, leader: a long-press is "Sync here"; the click that ends it is swallowed.
  const press = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  const endPress = () => {
    if (press.current) window.clearTimeout(press.current.timer);
  };

  // The song changed under the finger (a pedal, the setlist): the place held is another song's now.
  useEffect(() => () => window.clearTimeout(press.current?.timer), [follow.songId]);

  /** A score's bars come a moment after the page: looked for again. */
  const [, drawnAgain] = useReducer((n: number) => n + 1, 0);

  const on = follow.active && !!frame;
  // Placing a note (Options, Add note): the line is for the note, held or tapped.
  const noting = !!usePersonalScope()?.picking;
  const longPress = follow.v2 && follow.leader && on && !noting;
  // Live v2, leader: the long-pressed place waits for "Sync the band here" (an accidental press moves nobody).
  const [pending, setPending] = useState<{ at: number; el: Element | null } | null>(null);
  useEffect(() => {
    if (!pending) return;
    if (!longPress) {
      setPending(null);
      return;
    }
    pending.el?.setAttribute('data-sync-pending', '');
    // Paused, "Resume from here?" waits for its answer: gone by itself, a late tap would land on From the top, right under it.
    const timer = follow.paused ? undefined : window.setTimeout(() => setPending(null), SYNC_CONFIRM_MS);
    return () => {
      window.clearTimeout(timer);
      pending.el?.removeAttribute('data-sync-pending');
    };
  }, [pending, longPress, follow.paused]);
  // The pause is over, or it's another song's: the question goes with it.
  useEffect(() => {
    if (follow.paused) return () => setPending(null);
  }, [follow.paused, follow.songId]);
  /** Asks "Sync the band here?" for the place held; false when it can't move the band. */
  const askAt = (target: EventTarget | null) => {
    const at = longPress ? follow.syncPoint(target) : null;
    if (at == null) return false;
    if (press.current) {
      window.clearTimeout(press.current.timer);
      press.current.fired = true;
    }
    haptic.tap();
    setPending({ at, el: target instanceof Element ? target.closest(SYNC_TARGETS) : null });
    return true;
  };
  const askAtRef = useRef(askAt);
  askAtRef.current = askAt;
  // A line with My notes has a hold of its own, a moment shorter: it asks here first.
  // A digital score's "Take everyone to" (ScoreJump).
  const syncCellRef = useRef(follow.syncCell);
  syncCellRef.current = follow.syncCell;
  const jump = useMemo(() => (longPress ? (cell: string) => syncCellRef.current(cell) : null), [longPress]);
  const takesHold = useCallback((target: EventTarget | null) => askAtRef.current(target), []);

  // "Simplified chords" (owner 12-16): the passing chords' tokens are marked, follow.css hides
  // them (a chord over a word keeps its word). Marked again whenever the song's content changes
  // (another view, another song, the text size).
  const passing = follow.passing;
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const clear = () => root.querySelectorAll('[data-chord-passing]').forEach((el) => el.removeAttribute('data-chord-passing'));
    if (!passing) {
      clear();
      return;
    }
    const markAll = () => {
      clear();
      for (const key of passing.chart) {
        const [sec, bar, i] = key.split(':');
        root.querySelectorAll(`:is([data-cell="${sec}:${bar}"], [data-cell^="${sec}:${bar}:"]) [data-chord="${i}"]`).forEach((el) => el.setAttribute('data-chord-passing', 'token'));
      }
      for (const key of passing.lyric) {
        const [sec, line, i] = key.split(':');
        root.querySelectorAll(`[data-line="${sec}:${line}"] [data-chord="${i}"]`).forEach((el) =>
          el.setAttribute('data-chord-passing', el.querySelector('.bw-chord-word') ? 'word' : 'token'),
        );
      }
    };
    markAll();
    const mo = typeof MutationObserver === 'undefined' ? null : new MutationObserver(markAll);
    mo?.observe(root, { childList: true, subtree: true });
    return () => {
      mo?.disconnect();
      clear();
    };
  }, [passing]);

  // Before paint: the lime in the song changes in the same frame as the NOW box (live v2 deck / rail).
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    root.querySelectorAll('[data-follow-now]').forEach((el) => el.removeAttribute('data-follow-now'));
    root.querySelectorAll('[data-follow-chord]').forEach((el) => el.removeAttribute('data-follow-chord'));
    root.querySelectorAll('[data-follow-row]').forEach((el) => el.removeAttribute('data-follow-row'));
    root.querySelectorAll('[data-follow-pin]').forEach((el) => el.removeAttribute('data-follow-pin'));
    if (!on || !frame) {
      lastTarget.current = null;
      lastSecond.current = null;
      lastRow.current = null;
      root.style.paddingBottom = '';
      return;
    }
    const markIt = (el: Element | null) => {
      el?.setAttribute('data-follow-now', '');
      return el;
    };
    const mark = (sel: string) => markIt(root.querySelector(sel));
    // The same bar, whether the chart keeps its repeat signs or is written out in full.
    const played = follow.ctx?.timeline;
    const drawn = (name: string, way?: 1 | -1) => drawnCell(root, (played && playedCell(played, frame.bar, way && name, way)) ?? name);
    // A song with words and no chart, read on its score: the bar by its place.
    const cell = markIt(frame.cell ? drawn(frame.cell) : drawnCell(root, atBar(frame.bar)));
    const chartPart = cell?.closest('[data-chart-section]') ?? null;
    if (chartPart) markIt(chartPart);
    else if (frame.chartSection != null) mark(`[data-chart-section="${frame.chartSection}"]`);
    if (frame.lyricSection != null) mark(`[data-structure-section="${frame.lyricSection}"]`);
    const line = frame.line ? mark(`[data-line="${frame.line}"]`) : null;
    // Two voices at once: the line before is still being sung.
    const heldLine = frame.held ? mark(`[data-line="${frame.held}"]`) : null;
    let row: Element | null = null;
    let pin: HTMLElement | null = null;
    // Live v2: the chord to play now (strong) and, inside the anticipation window, the next one (soft).
    if (frame.chords) {
      const chord = (key: string | null | undefined, kind: 'now' | 'next', where: 'chart' | 'lyric' | 'box') => {
        if (!key) return;
        const p = key.split(':');
        const el =
          where === 'chart'
            ? p.length === 3 ? drawn(`${p[0]}:${p[1]}`, kind === 'now' ? -1 : 1)?.querySelector(`[data-chord="${p[2]}"]`) : null
            : root.querySelector(where === 'lyric' ? `[data-line="${p[0]}:${p[1]}"] [data-chord="${p[2]}"]` : `[data-structure-section="${p[0]}"] [data-chord="${p[1]}"]`);
        // "now" wins when the next chord is drawn in the same place (a repeat sign).
        if (el && !(kind === 'next' && el.getAttribute('data-follow-chord') === 'now')) el.setAttribute('data-follow-chord', kind);
      };
      const { chart, lyric, held } = frame.chords;
      // Live-ready songs (§3): a chord row looping under the sung lines stays softly lit while it plays.
      const rowLine = lyric.now?.key ? lyric.now.key.split(':').slice(0, 2).join(':') : null;
      if (rowLine && rowLine !== frame.line && rowLine !== frame.held) {
        row = root.querySelector(`[data-line="${rowLine}"]`);
        row?.setAttribute('data-follow-row', '');
      }
      // It pins (sticky, follow.css) atop its section while the section's lines go by, just under
      // what is already pinned atop the song's box, on the song's own colour (release gate 3, N5).
      // Between its chords (the pickup before line 1, the song's last held chord) the sung line's
      // section keeps its row pinned: the last chord row before the line.
      // The lit line leads its downbeat (playhead.ts LINE_LEAD_MS) while the chord played is still the
      // last one of the section before: the row that pins is then the lit line's own section's, not
      // the one scrolling away (it would sit over the box's top edge: stage-live N6, CI 12-16).
      // Two lines lit: the first one's row, as before the second one started (the text stays still).
      const by = (line && heldLine) || line;
      const ownRow = row && (!by || (by === line && row.closest('section') === by.closest('section'))) ? row : null;
      const pinRow = ownRow ?? (by ? rowBefore(by) : row);
      if (pinRow) {
        // The box that pins is the row's outermost wrapper that holds nothing else: sticky stays
        // inside its parent, and the section is the parent that holds the lines.
        pin = pinRow as HTMLElement;
        while (pin.parentElement && pin.parentElement !== root && pin.parentElement.childElementCount === 1) pin = pin.parentElement;
        pin.setAttribute('data-follow-pin', '');
        const fit = (box: HTMLElement, el: HTMLElement) => {
          const cover = pinnedCover(box, box.getBoundingClientRect().top);
          const pad = parseFloat(getComputedStyle(box).paddingTop) || 0;
          el.style.top = `${Math.max(0, cover - pad)}px`;
          return cover;
        };
        if (pin !== lastRow.current) {
          const box = scroller(pin);
          if (box) {
            if (pinCover.current?.box !== box) {
              pinCover.current?.off();
              const watch = { box, cover: 0, stickies: 0, frame: 0, off: () => {} };
              const onScroll = () => {
                if (watch.frame) return;
                watch.frame = requestAnimationFrame(() => {
                  watch.frame = 0;
                  const now = lastRow.current as HTMLElement | null;
                  if (!now?.isConnected) return;
                  const cover = fit(box, now);
                  if (Math.abs(cover - watch.cover) > 1 && placedBox.current) placedBox.current.resized = true;
                  watch.cover = cover;
                });
              };
              box.addEventListener('scroll', onScroll, { passive: true });
              watch.off = () => {
                box.removeEventListener('scroll', onScroll);
                if (watch.frame) cancelAnimationFrame(watch.frame);
              };
              pinCover.current = watch;
            }
            pinCover.current.cover = fit(box, pin);
            pinCover.current.stickies = box.querySelectorAll('.sticky').length;
            root.style.setProperty('--bw-follow-bg', backdrop(box));
          }
        } else if (pinCover.current?.box.isConnected) {
          // Something sticky came or went (no layout read unless it did).
          const watch = pinCover.current;
          const stickies = watch.box.querySelectorAll('.sticky').length;
          if (stickies !== watch.stickies) {
            watch.stickies = stickies;
            const cover = fit(watch.box, pin);
            if (Math.abs(cover - watch.cover) > 1 && placedBox.current) placedBox.current.resized = true;
            watch.cover = cover;
          }
        }
      }
      lastRow.current = pin;
      chord(chart.now?.key, 'now', 'chart');
      chord(lyric.now?.key, 'now', 'lyric');
      chord(held?.now?.key, 'now', 'lyric');
      chord(lyric.now?.box, 'now', 'box');
      // The outline is NEXT: the next chord with another name, inside the anticipation window
      // (a repeat of the chord playing now is no change, it is not outlined).
      if (chart.anticipateChange) chord(chart.change?.key, 'next', 'chart');
      if (lyric.anticipateChange) {
        chord(lyric.change?.key, 'next', 'lyric');
        chord(lyric.change?.box, 'next', 'box');
      }
      if (held?.anticipateChange) chord(held.change?.key, 'next', 'lyric');
    }
    const structure = frame.lyricSection != null ? root.querySelector(`[data-structure-section="${frame.lyricSection}"]`) : null;
    // A section taller than half the screen (a long run of chord boxes): the chord being played,
    // so its last rows come into view too (Codex 12-18 #9).
    const structureChord = structure && !line && !cell ? tallSectionChord(structure) : null;
    // Keep it in view: the line when the lyrics show, else the bar, else the section. Two lines lit:
    // the first one, so the text stays still until it goes off.
    const second = heldLine && line ? line : null;
    const target = (second && heldLine) ?? line ?? cell ?? structureChord ?? structure;
    if (!target) return;
    /** Once, a moment after it was placed: what is over the words settled since (the count's strip, the buttons), or the
     *  scroll was cut short on a slow phone, and the line lit is not whole on screen. Not after a hand on the words. */
    let looked = false;
    const covered = (box: HTMLElement) =>
      // While the band is counted in, the strip on top covers it too.
      Math.max(pinnedCover(box, box.getBoundingClientRect().top), countInCover(box), page ? parseFloat(getComputedStyle(box).scrollPaddingTop) || 0 : 0);
    const outOfSight = (lit: Element) => {
      const placed = placedAt.current;
      if (!placed || Date.now() - placed < SETTLED_MS) return false;
      placedAt.current = 0;
      const box = placedBox.current?.box;
      if (!box?.isConnected || touchedAt.current > placed) return false;
      const [r, b, over] = [lit.getBoundingClientRect(), box.getBoundingClientRect(), covered(box)];
      looked = true;
      return r.height > 0 && r.height <= box.clientHeight - over && (r.top < b.top + over - 2 || r.bottom > b.top + box.clientHeight + 2);
    };
    /** The song starts here (nothing of it followed yet). */
    const begins = !lastTarget.current?.isConnected;
    const joined = !!second && target === lastTarget.current && pin === placedPin.current && !placedBox.current?.resized;
    if (target !== lastTarget.current) {
      // Its box, watched for a change of height (no layout read on every frame).
      const box = scroller(target);
      if (placedBox.current?.box !== box) {
        placedBox.current?.ro?.disconnect();
        const watch: { box: HTMLElement; ro: ResizeObserver | null; resized: boolean } | null = box ? { box, ro: null, resized: false } : null;
        if (watch && typeof ResizeObserver !== 'undefined') {
          let first = true;
          watch.ro = new ResizeObserver(() => {
            if (!first) {
              watch.resized = true;
              // Now, not at the next bar: while the band is counted in the next one is seconds away.
              lookAgain((n) => n + 1);
            }
            first = false;
          });
          watch.ro.observe(watch.box);
        }
        placedBox.current = watch;
      }
    } else if (second === lastSecond.current && pin === placedPin.current && !placedBox.current?.resized && !outOfSight(second ?? target)) return;
    lastTarget.current = target;
    lastSecond.current = second;
    placedPin.current = pin;
    if (placedBox.current) placedBox.current.resized = false;
    placedAt.current = 0;
    if (Date.now() - touchedAt.current < HANDS_OFF_MS) return;
    placedAt.current = looked ? 0 : Date.now();
    const box = placedBox.current?.box;
    if (!box || !box.isConnected) return;
    const boxTop = box.getBoundingClientRect().top;
    const at = (el: Element) => el.getBoundingClientRect().top - boxTop + box.scrollTop;
    const cover = covered(box);
    const pinAbove = !!pin && !!(pin.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING);
    const pinAt = pin && (target === line || (second && pinAbove)) ? flowTop(pin) - boxTop + box.scrollTop : null;
    const pinHeight = pin ? pin.getBoundingClientRect().height : 0;
    if (begins && !page && !second) {
      // The count starts: where the first line can be read, with room for the one after it, nothing moves under who reads.
      const r = target.getBoundingClientRect();
      const y = r.top - boxTop;
      if (r.height > 0 && y >= cover + (pinAbove && y < cover + pinHeight ? pinHeight : 0) && y + 2 * r.height <= box.clientHeight) return;
    }
    // A third of the way down what can be read: what comes next stays readable.
    let top = followScrollTop({
      target: at(target),
      targetHeight: target.getBoundingClientRect().height,
      row: pinAt,
      rowHeight: pin ? pinHeight : undefined,
      cover,
      height: box.clientHeight,
      ...(page ? { share: PAGE_SHARE } : {}),
    });
    if (second) {
      // The second line on screen too: no more scroll than it needs. No room for both: the second one.
      const bottom = at(second) + second.getBoundingClientRect().height + 8;
      if (bottom - top > box.clientHeight) {
        top = bottom - box.clientHeight;
        const under = cover + (pinAbove ? pinHeight : 0);
        if (at(target) - top < under)
          top = followScrollTop({ target: at(second), targetHeight: second.getBoundingClientRect().height, row: null, cover: under, height: box.clientHeight });
      } else if (joined && at(target) >= box.scrollTop + cover - 1 && bottom - 8 <= box.scrollTop + box.clientHeight) {
        // Both can be read as it is (not scrolled away by hand): the text stays still.
        return;
      }
    }
    // The song's page: a line on many rows (large text on a small phone) goes up until its last row is in sight, over
    // what the edge takes (`scroll-padding-bottom`), never past the top.
    const foot = page ? parseFloat(getComputedStyle(box).scrollPaddingBottom) || 0 : 0;
    if (foot > 0) {
      const lowest = second ?? target;
      top = Math.max(top, Math.min(at(target) - cover, at(lowest) + lowest.getBoundingClientRect().height - (box.clientHeight - foot)));
    }
    // The row pinned (its place in the flow is above the box's top): no line may show cut in half under
    // it. A line its bottom edge would cross goes under it whole (gate 3, N5: half-glyphs peeked out).
    if (pin && pinAt != null && pinAt - top < cover) {
      const edge = cover + pinHeight;
      for (const l of Array.from(pin.parentElement?.querySelectorAll('[data-line]') ?? [])) {
        if (pin.contains(l) || l === target || !(l.compareDocumentPosition(target) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
        const lt = at(l) - top;
        const lb = lt + l.getBoundingClientRect().height;
        if (lt < edge - 1 && lb > edge + 1) top += lb - edge;
      }
      // The song's last section: room under its end, so the scroll can go that far (else it stops
      // short and the line before shows cut under the row; gate 3, N5, the last chorus line).
      const room = top - (box.scrollHeight - box.clientHeight);
      if (room > 0) root.style.paddingBottom = `${Math.ceil((parseFloat(root.style.paddingBottom) || 0) + room)}px`;
    }
    box.scrollTo?.({ top: Math.max(0, top), behavior: page && prefersReducedMotion() ? 'auto' : 'smooth' });
  });

  // Counting in: the song starts under the strip, its first line lit (after Follow's own marks above).
  // Resumed from the middle: where it goes on from, never the song's first line.
  const resumedAt = follow.fromBar && follow.ctx ? followFrame(follow.ctx, pausedPosition(follow.ctx.timeline, { bpm: follow.fromBpm ?? 120, bar: follow.fromBar }), { hold: null }) : null;
  const firstPlayed = follow.ctx?.timeline.cues[0]?.line;
  const firstLine = firstPlayed != null ? follow.ctx?.lines[firstPlayed] : undefined;
  const firstBar = follow.ctx?.timeline.source === 'chart' ? follow.ctx.timeline.bars[0] : undefined;
  useCountInRoom(ref, {
    songId: follow.songId,
    running: follow.running,
    // "Hide moving highlight" on this phone (new Live): no light here either.
    light: !follow.v2 || follow.on,
    firstLine: follow.fromBar === null ? null : resumedAt ? resumedAt.line : firstLine ? `${firstLine.section}:${firstLine.line}` : null,
    firstCell: follow.fromBar === null ? null : resumedAt ? (resumedAt.cell ? playedCell(follow.ctx!.timeline, resumedAt.bar) : atBar(resumedAt.bar)) : firstBar ? `${firstBar.section}:${firstBar.bar}` : null,
    resumed: follow.fromBar === null || !!resumedAt,
  });

  return (
    <>
    <div
      ref={ref}
      data-follow-on={on ? '' : undefined}
      data-follow-chords={on && follow.chords ? '' : undefined}
      className={className}
      style={{ ['--bw-follow' as string]: accent }}
      onTouchMove={() => (touchedAt.current = Date.now())}
      onWheel={() => (touchedAt.current = Date.now())}
      onPointerDown={
        longPress
          ? (e) => {
              endPress();
              const target = e.target;
              const p = { timer: 0, x: e.clientX, y: e.clientY, fired: false };
              p.timer = window.setTimeout(() => !isPinching() && askAtRef.current(target), SYNC_PRESS_MS);
              press.current = p;
            }
          : () => {
              // A new touch: a hold that ended without a click (the phone took it over) swallows nothing now.
              press.current = null;
            }
      }
      onPointerMove={
        longPress
          ? (e) => {
              const p = press.current;
              if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > PRESS_SLOP_PX) endPress();
            }
          : undefined
      }
      onPointerUp={longPress ? endPress : undefined}
      onPointerCancel={longPress ? endPress : undefined}
      onClickCapture={(e) => {
        // The click at the end of a long-press that synced: nothing else happens (no note sheet, no link).
        if (press.current?.fired) {
          press.current = null;
          e.stopPropagation();
          e.preventDefault();
        }
      }}
      onClick={(e) => {
        if (follow.tap(e.target)) e.stopPropagation();
      }}
    >
      <LineHoldFirst.Provider value={takesHold}>
        <BarsDrawnContext.Provider value={drawnAgain}>
          <ScoreJumpContext.Provider value={jump}>{children}</ScoreJumpContext.Provider>
        </BarsDrawnContext.Provider>
      </LineHoldFirst.Provider>
    </div>
    {/* Outside the song's div: its clicks never reach the long-press handlers. */}
    {pending &&
      typeof document !== 'undefined' &&
      createPortal(
        <SyncConfirm
          accent={accent}
          resumeAt={follow.paused && follow.ctx ? placeText(follow.ctx.timeline, Math.floor(pending.at + 1e-9), t) : undefined}
          onSync={() => {
            follow.syncTo(pending.at);
            setPending(null);
          }}
          onCancel={() => setPending(null)}
        />,
        document.body,
      )}
    </>
  );
};

/**
 * "Sync the band here?": the leader's explicit go after a long-press (live v2). Over the transport, thumb height.
 * `resumeAt`: the band is paused; the place becomes the one it resumes from.
 */
const SyncConfirm: React.FC<{ accent: string; resumeAt?: string; onSync: () => void; onCancel: () => void }> = ({ accent, resumeAt, onSync, onCancel }) => {
  const lockOk = useLockOk();
  const t = useT();
  const title = resumeAt ? t('Resume from here?') : t('Sync the band here?');
  return (
    <div {...lockOk}
      role="alertdialog"
      aria-label={title}
      data-sync-confirm
      className="dark fixed inset-x-0 bottom-0 z-[130] px-4 pt-3 rounded-t-[28px] bg-[#0E0E0E] border-t border-white/15 text-white"
      style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}
    >
      <div className="mx-auto max-w-[640px] flex flex-col gap-3">
        <div>
          <p className="text-lg font-semibold">{title}</p>
          <p className="bw-body-sm text-white/70">{resumeAt ? t('{place}. The band stays paused until you tap Resume.', { place: resumeAt }) : t('Everyone jumps to this point, on the nearest beat.')}</p>
        </div>
        <div className="flex gap-3">
          <button type="button" onClick={onCancel} className="flex-1 min-h-14 rounded-full border border-white/25 text-base font-semibold">
            {t('Cancel')}
          </button>
          <button type="button" onClick={onSync} className="flex-[2] min-h-14 rounded-full text-black text-base font-semibold" style={{ backgroundColor: accent }}>
            {resumeAt ? t('Yes, from here') : t('Sync the band here')}
          </button>
        </div>
      </div>
    </div>
  );
};

// ── Now / Next chord (live v2) ─────────────────────────────────────────────

/**
 * Big chords: the chord's size from its length, so one chord fills the
 * readout's width on one line ("F" up to 180px, "Bbmaj7/F" smaller) and never
 * breaks across lines. In container units: the readout may sit in one pane.
 */
export const readoutFontSize = (label: string): string => {
  const cqw = Math.round((95 / (Math.max(2, label.length) * 0.62)) * 10) / 10;
  return `max(48px, min(180px, ${cqw}cqw))`;
};

/**
 * For players who only want chords: the chord to play now, big, and the next
 * one with the beats left ("G in 2"). Mounted by the new live screen (plan
 * part D); transposed for this reader like the song. `size="big"` is the
 * song body's Big chords view: the chord alone fills the width, the next
 * change is a line under it (owner 12-02: both were giant, and "No chord"
 * broke letter by letter).
 */
export const FollowChordReadout: React.FC<{ follow: FollowTempo; accent: string; className?: string; size?: 'inline' | 'big' }> = ({
  follow,
  accent,
  className,
  size = 'inline',
}) => {
  const t = useT();
  const frame = useFrame(follow);
  const { semitones, flats } = useTranspose();
  if (!follow.active || !follow.chords || !frame?.chords) return null;
  // The chart when there is one, else the lyrics' chords.
  const c = follow.ctx?.timeline.source === 'chart' && (frame.chords.chart.now || frame.chords.chart.change) ? frame.chords.chart : frame.chords.lyric;
  const show = (chord: string) => (chord === 'N.C.' ? t('No chord') : transposeChord(chord, semitones, flats));
  if (!c.now && !c.change) return null;
  const nextText = (() => {
    if (!c.change) return null;
    const chord = show(c.change.chord);
    // During the count-in the first chord is 0 beats away: just its name (gate 12-03).
    if (c.change.beatsLeft < 1) return t('Next: {chord}', { chord });
    if (c.change.beatsLeft === 1) return t('Next: {chord} in 1 beat', { chord });
    return t('Next: {chord} in {n} beats', { chord, n: c.change.beatsLeft });
  })();
  const nowLabel = c.now ? t('Now: {chord}', { chord: show(c.now.chord) }) : undefined;
  if (size === 'big') {
    // Big: the symbol, not words ("N.C." fits; "No chord" at 180px doesn't).
    const glyph = c.now ? (c.now.chord === 'N.C.' ? 'N.C.' : transposeChord(c.now.chord, semitones, flats)) : '–';
    return (
      <div className={cn('flex flex-col gap-4 min-w-0 w-full', className)} style={{ containerType: 'inline-size' }} data-follow-chord-readout>
        <p className="font-semibold leading-none whitespace-nowrap" style={{ color: accent, ['--chord-size' as string]: readoutFontSize(glyph), fontSize: 'var(--chord-size)' }} aria-label={nowLabel}>
          {glyph}
        </p>
        {nextText && <p className={cn('bw-body-lg font-semibold text-white/70', c.change!.beatsLeft <= 1 && 'text-white')}>{nextText}</p>}
      </div>
    );
  }
  return (
    <div className={cn('flex items-baseline gap-4 min-w-0', className)} data-follow-chord-readout>
      <p className="bw-display-xl normal-case font-semibold leading-none [overflow-wrap:anywhere]" style={{ color: accent, fontSize: 'clamp(40px, 9vw, 88px)' }} aria-label={nowLabel}>
        {c.now ? show(c.now.chord) : '–'}
      </p>
      {nextText && <p className={cn('bw-label-md normal-case text-white/70', c.change!.beatsLeft <= 1 && 'text-white')}>{nextText}</p>}
    </div>
  );
};

// ── The floor wedge's countdown ────────────────────────────────────────────

/** Duo Laptop pose: "Chorus in 4", read from the floor, instead of the lyrics. */
export const FollowCountdown: React.FC<{ follow: FollowTempo; className?: string }> = ({ follow, className }) => {
  const t = useT();
  const frame = useFrame(follow);
  if (!follow.active || !frame) return null;
  const s = frame.status;
  const now = nameOf(frame.label, t);
  let big: string;
  let small: string | null = now ? t('Now: {section}', { section: now }) : null;
  if (s.kind === 'next') {
    const name = nameOf(s.label, t) ?? t('Next section');
    big = t('{section} in {n}', { section: name, n: s.bars });
  } else if (s.kind === 'last') {
    big = now ?? t('Last section');
    small = t('Last section');
  } else if (s.kind === 'holding') {
    big = now ? t('Repeating {section}', { section: now }) : t('Repeating this section');
    small = t('Until the leader lets go');
  } else {
    big = statusText(s, t);
    small = null;
  }
  return (
    <div className={cn('flex flex-col justify-center gap-2 min-h-0', className)} data-follow-countdown>
      {small && <p className="bw-label-md uppercase text-white/60">{small}</p>}
      <p role="status" aria-live="polite" className="bw-display-xl text-accent [overflow-wrap:anywhere]" style={{ fontSize: 'clamp(44px, 10vw, 96px)', lineHeight: 1.05 }}>
        <NoteText text={big} />
      </p>
    </div>
  );
};
