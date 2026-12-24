/**
 * Follow the tempo in Practice (the lyrics reader opened by a song's
 * Practice): the line being sung and the chord being played light up and
 * stay in view, as in Stage.
 *
 * - With the song's recording in the mini player, the recording is the
 *   clock (practiceFollow.recordingPlayhead): play, pause and seeks there
 *   move the follow with them; another song, a pause or the reader closing
 *   stop it.
 * - With no recording, and a BPM: Play counts in (Stage's count-in, this
 *   phone's sound and vibration) and runs the follow at the song's tempo with
 *   the beat light, until Pause or the song's end. Paused, the line stays
 *   lit; Resume counts in again and starts at the beginning of that bar.
 *
 * It is Stage's own engine (StageFollow.useFollowTempo, FollowArea,
 * StageCountIn, StageClick) fed a playhead of this phone's own: nothing is
 * sent to the band, nothing is saved. The switch is Stage's "Moving
 * highlight" (one choice per device, on by default). The follow_tempo and
 * count_in kill switches apply as in Stage.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { Pause, Play, Square } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw/Form';
import { IconButton } from '@/app/components/bw/Screen';
import { StageClickFrame } from '@/app/components/dashboard/StageClick';
import { useBandCountInStyle, useCountInUi, type CountInSong, type StageCountInControls } from '@/app/components/dashboard/StageCountIn';
import { PracticeCountInStrip } from './PracticeCountIn';
import { practiceBars, setPracticeCountIn, usePracticeCountIn } from '@/lib/practiceCountIn';
import { useFollowTempo, type FollowSong, type FollowTempo, type StageFollowPlayhead } from '@/app/components/dashboard/StageFollow';
import { pausePlayer, playerClock, usePlayer } from '@/lib/audioPlayer';
import { stopCountIn, type CountInState } from '@/lib/countIn';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { unlockAudio } from '@/lib/liveAudio';
import type { SongChart } from '@/lib/ireal';
import type { LyricsDoc } from '@/lib/lyrics';
import { songMeter, type Meter } from '@/lib/meter';
import { pausePlayhead, startPlayhead, stopPlayhead, type PlayheadState } from '@/lib/playhead';
import { planResume } from '@/lib/playSequence';
import { barPlace, downbeatFor, PRACTICE_CLIENT, playableChart, recordingPlayhead, songEndsAt, timingForShown, waitingPlayhead } from '@/lib/practiceFollow';
import { loadPracticeTiming, type PracticeTiming } from '@/lib/services/practiceTiming';
import { useOptionalAuth } from '@/lib/AuthContext';
import { clickForSong, nowMs, START_LEAD_MS, type ClickState } from '@/lib/stageClick';
import { sectionLabel } from '@/lib/songFormat';
import { nextSeq } from '@/lib/stageLive';
import { firstBarBpm } from '@/lib/tempoMap';
import { cn } from './utils';

/** The lit line and chord: Stage's accent. */
export const PRACTICE_ACCENT = 'var(--accent-gig, #D5FB46)';
/** How often the recording's place is read (seeks also come with the player's own updates). */
const READ_MS = 250;

export interface PracticeFollow {
  /** Stage's follow: wrap the song in <FollowArea follow={…}>. */
  follow: FollowTempo;
  /** 'recording': this song's recording is in the mini player; 'tempo': Play at the song's BPM is offered. */
  mode: 'recording' | 'tempo' | null;
  /** The switch belongs in the reader (a Practice song the follow can run on, or one missing its BPM). */
  showSwitch: boolean;
  /** Tempo mode: counting in or playing. */
  running: boolean;
  /** Tempo mode: counting in (the strip is up; the first line is lit before bar 1). */
  counting: boolean;
  /** The count-in strip (case 48), for the top of the reader: null when not counting. */
  strip: React.ReactNode;
  /** Tempo mode, counting in again to where it was paused (its line is lit already). */
  resuming: boolean;
  /** Tempo mode, paused: where Resume starts from. */
  paused: { label: string | null; bar: number } | null;
  bpm: number | null;
  /** From the top. */
  start: () => void;
  /** The header's button: Play, Stop while it counts, Pause or Resume. */
  press: () => void;
  stop: () => void;
  /** The count-in and the beat light, portalled to <body>. */
  layers: React.ReactNode;
}

const nothing = () => undefined;
/** A second tap this soon is the same tap: it never undoes the first. */
const SAME_TAP_MS = 400;

/**
 * The reader's follow for `doc` (null: closed). `lyrics` is the song as the
 * reader draws it (normalizeLyrics), so the line keys match the screen.
 */
export function usePracticeFollow(doc: LyricsDoc | null, lyrics: string, opts: { big?: boolean; onEnded?: () => void; form?: SongChart | null } = {}): PracticeFollow {
  const songId = doc?.songId ?? null;
  const ps = songId ? (doc?.practice ?? null) : null;
  const bpm = ps?.bpm && ps.bpm > 0 ? ps.bpm : null;
  const player = usePlayer();
  const audio = ps?.audio ?? null;
  // This song's recording is in the player (loading, playing or paused; an error is no recording),
  // the file the song has now (not one replaced since it was loaded).
  const recording =
    !!audio && !!songId && player.track?.id === songId && (player.ref ?? audio) === audio && (player.status === 'loading' || player.status === 'playing' || player.status === 'paused');
  const userId = useOptionalAuth()?.user?.id ?? null;

  // The tempo map and bar 1 (not in the song row: up to 32 KB, songs.ts), and the line timing
  // and track sections as saved now; offline, from a Live pack on this device.
  const [timing, setTiming] = React.useState<{ key: string; t: PracticeTiming | null } | null>(null);
  const timingKey = songId && ps ? `${songId}|${audio ?? ''}` : null;
  React.useEffect(() => {
    if (!songId || !timingKey) return;
    let live = true;
    loadPracticeTiming({ songId, audio, userId })
      .then((t) => {
        if (live) setTiming({ key: timingKey, t });
      })
      // Nothing more: the song row's own timing, at one tempo.
      .catch(nothing);
    return () => {
      live = false;
    };
  }, [songId, audio, userId, timingKey]);
  const loaded = timing && timing.key === timingKey ? timing.t : null;
  // Bar 1 as saved, unless it was set on a recording replaced since (its tempo map names another file).
  // Once loaded (the server, or offline the newest Live pack with this recording), its bar 1 is the one,
  // none included (a pack leaves out a bar 1 at the start): the song list's may be older.
  const savedBar1 = loaded ? (loaded.firstDownbeatMs ?? null) : (ps?.firstDownbeatMs ?? null);
  const downbeat = downbeatFor({ tempoMap: loaded?.tempoMap, audio, firstDownbeatMs: savedBar1 });
  // Synced on the lyrics as stored; the reader shows them merged (a chord row into its line).
  const rawLyrics = doc?.lyrics ?? '';
  const storedTiming = loaded?.fresh ? loaded.lineTiming : ps?.lineTiming;
  const lineTiming = React.useMemo(() => timingForShown(storedTiming, rawLyrics, lyrics), [storedTiming, rawLyrics, lyrics]);
  const trackArrangement = loaded?.fresh ? loaded.trackArrangement : ps?.trackArrangement;
  // A stored chart with broken bars isn't followed (the lyrics are): it would throw while drawing.
  const chart = React.useMemo(() => playableChart(doc?.chart), [doc?.chart]);

  // With the recording, a lyrics-only song with no length of its own is stretched to the file's.
  const fileSeconds = recording && player.duration > 0 ? Math.round(player.duration - (downbeat ?? 0) / 1000) : null;
  const followSong = React.useMemo<FollowSong | null>(() => {
    if (!songId || !ps) return null;
    const base = {
      id: songId,
      bpm: ps.bpm ?? null,
      chart,
      form: opts.form,
      lyrics,
      timeSignature: ps.timeSignature ?? null,
      lineTiming: lineTiming ?? null,
      duration: ps.durationSeconds ?? (fileSeconds && fileSeconds > 0 ? fileSeconds : null),
    };
    // The recording plays as it is: its own order (a cut's sections), its tempo map. Without it, the band's order.
    return recording
      ? { ...base, backingTrack: true, audio, tempoMap: loaded?.tempoMap ?? null, firstDownbeatMs: downbeat, trackArrangement: trackArrangement ?? null }
      : { ...base, arrangement: ps.arrangement ?? null };
  }, [songId, ps, chart, opts.form, lyrics, lineTiming, fileSeconds, recording, audio, loaded?.tempoMap, downbeat, trackArrangement]);

  // ── The recording as the clock ──
  const [recState, setRecState] = React.useState<PlayheadState | null>(null);
  const read = React.useRef<() => void>(nothing);
  read.current = () => {
    const c = playerClock();
    setRecState((prev) =>
      recording && songId && c && c.trackId === songId
        ? recordingPlayhead(prev, { songId, bpm, position: c.position, playing: c.playing, stalled: c.stalled, firstDownbeatMs: downbeat }, nowMs())
        : null,
    );
  };
  // Read while it plays (a pause, the end: the player's own update below).
  const reading = recording && player.status === 'playing';
  React.useEffect(() => {
    read.current();
    if (!reading) return;
    const id = window.setInterval(() => read.current(), READ_MS);
    return () => window.clearInterval(id);
  }, [reading, songId, bpm, downbeat]);
  // Play, pause, a seek, the end: the player tells at once.
  React.useEffect(() => read.current(), [player.status, player.position]);

  // ── The song's BPM as the clock (no recording) ──
  const [tempoState, setTempoState] = React.useState<PlayheadState | null>(null);
  const [countState, setCountState] = React.useState<CountInState | null>(null);
  const [clickState, setClickState] = React.useState<ClickState | null>(null);
  // Bars (off, 1, 2) and sound chosen in the strip, on this device (case 48).
  const countPrefs = usePracticeCountIn();
  const bars = practiceBars(countPrefs, ps?.countInBars);
  // The order played: an intro with its own tempo left out of it doesn't set the count-in's (case 68).
  const countSong = React.useMemo<CountInSong | null>(
    () =>
      songId && ps
        ? {
            id: songId,
            title: doc?.title,
            bpm,
            timeSignature: ps.timeSignature ?? null,
            chart,
            countInBars: bars || 1,
            pickupBeats: ps.pickupBeats ?? null,
            arrangement: ps.arrangement ?? null,
          }
        : null,
    [songId, ps, doc?.title, chart, bpm, bars],
  );
  /** The beat light from `startAt` (the count-in's first beat), at the tempo of the bar it leads to (bar 1's). */
  const startClick = React.useCallback(
    (startAt: number, at?: { bpm: number; meter: Meter }) => {
      if (!countSong?.bpm) return;
      const meter = at?.meter ?? songMeter(countSong);
      const c = clickForSong(at?.bpm ?? firstBarBpm(countSong, { marks: true }) ?? countSong.bpm, meter);
      setClickState((prev) => ({ seq: nextSeq(prev?.seq), from: PRACTICE_CLIENT, on: true, bpm: c.bpm, beats: c.beats, ...(c.groups ? { groups: c.groups } : {}), bars: null, startAt, songId }));
    },
    [countSong, songId],
  );
  /** The bar it is paused on. */
  const pausedOn = tempoState?.paused ? tempoState.bar : null;
  const waiting = React.useMemo(() => (pausedOn != null && songId && bpm ? waitingPlayhead(songId, bpm, pausedOn) : null), [pausedOn, songId, bpm]);
  const playhead = React.useMemo<StageFollowPlayhead | undefined>(
    () => (ps && songId ? { state: recording ? recState : (waiting ?? tempoState), mine: true, offset: 0, set: setTempoState, clientId: PRACTICE_CLIENT } : undefined),
    [ps, songId, recording, recState, tempoState, waiting],
  );
  const countIn = React.useMemo<StageCountInControls>(
    () => ({
      state: countState,
      mine: true,
      offset: 0,
      set: (next) => {
        setCountState(next);
        if (next.on) startClick(next.startAt);
      },
    }),
    [countState, startClick],
  );

  // No leader to tap Continue: a fermata or an ad lib bar doesn't wait (the recording goes on).
  const follow = useFollowTempo({ playhead, song: followSong, isLeader: false, chords: true, holds: false });
  const tempoOffered = !!ps && !recording && !!bpm && follow.available && follow.canFollow;
  const [style] = useBandCountInStyle(tempoOffered ? (doc?.bandId ?? undefined) : undefined);
  const countUi = useCountInUi({ countIn: tempoOffered ? countIn : undefined, playhead, song: countSong, isLeader: true, style, v2: true });

  const timeline = follow.ctx?.timeline ?? null;
  const stop = React.useCallback(() => {
    setCountState((s) => (s?.on ? stopCountIn(s) : s));
    setTempoState((s) => (s?.on || s?.paused ? stopPlayhead(s) : s));
    setClickState((s) => (s?.on ? { ...s, seq: nextSeq(s.seq), on: false } : s));
  }, []);
  /** Another song's recording in the mini player (this one's would be the clock): it pauses, not two
      songs at once; one asked to resume and still buffering too ("paused" until it plays). */
  const begin = (n: 0 | 1 | 2) => {
    if (!tempoOffered || !songId || !bpm) return;
    pausePlayer();
    if (n > 0 && countUi.forceable && countSong) {
      countUi.startFor({ ...countSong, countInBars: n });
      return;
    }
    // No count-in chosen here, or switched off (app_flags count_in): the song starts at once, with the beat light.
    setCountState((s) => (s?.on ? stopCountIn(s) : s));
    haptic.medium();
    const startAt = nowMs() + START_LEAD_MS;
    setTempoState((prev) => startPlayhead({ from: PRACTICE_CLIENT, songId, bpm, startAt, prev }));
    startClick(startAt);
  };
  const start = () => begin(bars);
  /** From the start of the bar it was paused in, after the count of that bar (its time, its tempo). */
  const goOn = (n: 0 | 1 | 2, state: PlayheadState | null) => {
    if (!tempoOffered || !bpm || !timeline || !state?.paused) return;
    // The first bar: the count-in the song starts with, its pickup too.
    if (state.bar === 0) return begin(n);
    // The song's BPM may have been changed meanwhile.
    const plan = planResume({ from: PRACTICE_CLIENT, state: { ...state, bpm }, timeline, countInBars: n, style, now: nowMs(), prev: { countIn: countState } });
    if (!plan) return;
    pausePlayer();
    unlockAudio();
    haptic.medium();
    const at = { bpm: plan.countIn.bpm, meter: timeline.bars[plan.playhead.bar].meter };
    if (n > 0 && countUi.forceable) {
      setCountState(plan.countIn);
      setTempoState(plan.playhead);
      startClick(plan.countIn.startAt, at);
      return;
    }
    setCountState((s) => (s?.on ? stopCountIn(s) : s));
    const startAt = nowMs() + START_LEAD_MS;
    setTempoState({ ...plan.playhead, startAt });
    startClick(startAt, at);
  };
  const pause = () => {
    haptic.tap();
    const held = timeline && tempoState?.on ? pausePlayhead(tempoState, nowMs(), timeline) : null;
    stop();
    if (held) setTempoState(held);
    return held;
  };
  const resume = () => goOn(bars, tempoState);

  // Another song, the reader closed or opened without Practice (the mini player's Lyrics): the tempo
  // run stops. So it does when it isn't offered any more: the recording starts playing, or the
  // follow is switched off for the app (follow_tempo) while it runs.
  const practising = !!ps;
  // (The same song twice in a row in a setlist is another song too.)
  const queueAt = doc?.queue?.index;
  React.useEffect(() => stop, [songId, queueAt, practising, stop]);
  React.useEffect(() => {
    if (!tempoOffered) stop();
  }, [tempoOffered, stop]);
  // The song's end: the click and the follow stop (a second after its last bar).
  // Practising a setlist, the next song starts by itself (case 52).
  const onEnded = React.useRef(opts.onEnded);
  onEnded.current = opts.onEnded;
  React.useEffect(() => {
    if (!tempoState?.on || !timeline) return;
    const id = window.setTimeout(() => {
      stop();
      onEnded.current?.();
    }, Math.max(0, songEndsAt(timeline, tempoState) - nowMs()) + 1000);
    return () => window.clearTimeout(id);
  }, [tempoState, timeline, stop]);

  const counting = !!countState?.on && countUi.counting;
  const running = !recording && (!!tempoState?.on || counting);
  const clickFollow = React.useMemo(() => (timeline && tempoState ? { timeline, playhead: tempoState, offset: 0 } : null), [timeline, tempoState]);
  const layers =
    typeof document === 'undefined' ? null : (
      <>
        {tempoOffered &&
          clickState?.on &&
          // Over the reader (z 150), under the count-in (186); never takes a tap.
          createPortal(<StageClickFrame state={clickState} offset={0} accent={PRACTICE_ACCENT} zIndex={160} follow={clickFollow} />, document.body)}
      </>
    );

  const resuming = counting && (tempoState?.bar ?? 0) > 0;
  const paused = tempoOffered && pausedOn != null && timeline ? barPlace(timeline, Math.min(pausedOn, timeline.bars.length - 1)) : null;
  // The count-in's own tempo: bar 1's, or that of the bar it comes back on.
  const backBpm = pausedOn && timeline && bpm ? bpm * (timeline.bars[Math.min(pausedOn, timeline.bars.length - 1)]?.tempo ?? 1) : null;
  const countBpm = (resuming && countState?.bpm) || backBpm || (countSong && firstBarBpm(countSong, { marks: true })) || bpm || 0;
  // One guard for all of them: Pause, Resume, Stop and From the top take each other's place on the screen.
  const tapped = React.useRef(-Infinity);
  const tap = (run: () => void) => {
    const at = performance.now();
    if (at - tapped.current < SAME_TAP_MS) return;
    tapped.current = at;
    run();
  };
  // The strip goes with its button: the focus moves to the one in the header, which goes on from there.
  const toHeader = () => document.querySelector<HTMLElement>('[data-practice-tempo]')?.focus();
  const choices =
    tempoOffered && ((countState?.on && counting) || (bars === 0 && !running)) ? (
      <PracticeCountInStrip
        state={countState?.on && counting ? countState : null}
        bpm={countBpm}
        bars={bars}
        accent={PRACTICE_ACCENT}
        onStop={() =>
          tap(() => {
            toHeader();
            pause();
          })
        }
        onBars={(n) => {
          setPracticeCountIn({ bars: n });
          // Counting: restart it at the new length. At rest (count-in off) it only sets the choice.
          if (resuming) goOn(n, pause());
          else if (counting) begin(n);
        }}
      />
    ) : null;
  const strip = paused ? (
    <>
      <PracticePausedStrip
        place={paused}
        onTop={() =>
          tap(() => {
            toHeader();
            start();
          })
        }
      />
      {choices}
    </>
  ) : (
    choices
  );

  return {
    follow,
    counting: tempoOffered && counting,
    strip,
    mode: recording ? 'recording' : tempoOffered ? 'tempo' : null,
    showSwitch: !!ps && follow.available && (follow.canFollow ? recording || tempoOffered : follow.needsBpm && (!!ps.audio || !!lyrics.trim() || !!doc?.chart)),
    running,
    resuming,
    paused,
    bpm,
    start,
    press: () => tap(paused ? resume : running ? pause : start),
    stop,
    layers,
  };
}

/** "Chorus · Bar 3", as Live says it. */
const usePlaceName = () => {
  const t = useT();
  return (place: { label: string | null; bar: number }) =>
    place.label ? t('{section} · Bar {n}', { section: sectionLabel(place.label, t), n: place.bar }) : t('Bar {n}', { n: place.bar });
};

/**
 * Tempo mode, in the reader's header, always the same button: Play (count-in, then the song at its BPM),
 * Stop while it counts, Pause, and Resume from there.
 */
export const PracticeTempoButton: React.FC<{ practice: PracticeFollow }> = ({ practice }) => {
  const t = useT();
  const placeName = usePlaceName();
  if (practice.mode !== 'tempo') return null;
  const now = practice.paused
    ? { is: 'resume', label: t('Resume'), icon: <Play /> }
    : !practice.running
      ? { is: 'play', label: t('Play at {bpm} BPM, after a count-in', { bpm: practice.bpm ?? 0 }), icon: <Play /> }
      : practice.counting
        ? { is: 'stop', label: t('Stop'), icon: <Square /> }
        : { is: 'pause', label: t('Pause'), icon: <Pause /> };
  return (
    <>
      <IconButton
        label={now.label}
        variant="filled"
        size="sm"
        icon={now.icon}
        data-practice-tempo={now.is}
        onClick={practice.press}
      />
      {/* Said once it is paused: the focus stays on the button, whose name alone doesn't tell where. */}
      <span role="status" className="sr-only">
        {practice.paused ? `${t('Paused')}. ${placeName(practice.paused)}` : ''}
      </span>
    </>
  );
};

/** Paused: where Resume starts from, and the other way to go on. Where the count-in's strip is. */
const PracticePausedStrip: React.FC<{ place: { label: string | null; bar: number }; onTop: () => void }> = ({ place, onTop }) => {
  const t = useT();
  const placeName = usePlaceName();
  return (
    <div
      data-testid="practice-paused"
      role="group"
      aria-label={t('Paused')}
      className="shrink-0 mx-4 mb-2 rounded-[20px] bg-card text-card-foreground px-3 py-2 flex flex-wrap items-center gap-x-3 gap-y-2"
      style={{ boxShadow: `inset 4px 0 0 0 ${PRACTICE_ACCENT}` }}
    >
      <span className="flex-1 min-w-[8rem] flex flex-col">
        <span className="bw-label-sm">{t('Paused')}</span>
        <span className="bw-label-xs text-muted-foreground [overflow-wrap:anywhere]">{placeName(place)}</span>
      </span>
      <PillButton
        size="sm"
        variant="outline"
        fullWidth={false}
        onClick={onTop}
      >
        {t('From the top')}
      </PillButton>
    </div>
  );
};

/**
 * Stage's "Moving highlight" switch, in the reader's colours: on (the
 * default), the line and the chord light and the song scrolls with them.
 * Disabled, with what is missing, for a song with no BPM.
 */
export const PracticeFollowSwitch: React.FC<{ practice: PracticeFollow; canEditSong: boolean; className?: string }> = ({ practice, canEditSong, className }) => {
  const t = useT();
  const { follow } = practice;
  if (!practice.showSwitch) return null;
  const disabled = !follow.canFollow;
  const checked = follow.on && !disabled;
  return (
    <span className={cn('flex items-center gap-2 min-w-0', className)}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        aria-describedby={disabled ? 'bw-practice-needs-bpm' : undefined}
        data-practice-follow-switch=""
        onClick={() => {
          haptic.tap();
          follow.setOn(!follow.on);
        }}
        className={cn(
          'flex items-center gap-2 min-h-9 px-3 rounded-full border bw-label-sm whitespace-nowrap shrink-0 disabled:opacity-40',
          checked ? 'border-transparent bg-foreground text-background' : 'border-border text-foreground',
        )}
      >
        <span aria-hidden className="w-2 h-2 rounded-full shrink-0" style={checked ? { backgroundColor: PRACTICE_ACCENT } : { border: '1px solid currentColor' }} />
        {t('Moving highlight')}
      </button>
      {disabled && (
        <span id="bw-practice-needs-bpm" className="bw-label-xs normal-case text-muted-foreground min-w-0">
          {canEditSong ? t('Add a BPM to follow this song') : t('No BPM yet: ask an admin to add it')}
        </span>
      )}
    </span>
  );
};
