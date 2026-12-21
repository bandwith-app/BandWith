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
 *   the beat light, until Stop or the song's end.
 *
 * It is Stage's own engine (StageFollow.useFollowTempo, FollowArea,
 * StageCountIn, StageClick) fed a playhead of this phone's own: nothing is
 * sent to the band, nothing is saved. The switch is Stage's "Moving
 * highlight" (one choice per device, on by default). The follow_tempo and
 * count_in kill switches apply as in Stage.
 */
import React from 'react';
import { createPortal } from 'react-dom';
import { Play, Square } from '@/app/components/icons';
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
import type { LyricsDoc } from '@/lib/lyrics';
import { songMeter } from '@/lib/meter';
import { startPlayhead, stopPlayhead, type PlayheadState } from '@/lib/playhead';
import { downbeatFor, PRACTICE_CLIENT, playableChart, recordingPlayhead, songEndsAt, timingForShown } from '@/lib/practiceFollow';
import { loadPracticeTiming, type PracticeTiming } from '@/lib/services/practiceTiming';
import { useOptionalAuth } from '@/lib/AuthContext';
import { clickForSong, nowMs, START_LEAD_MS, type ClickState } from '@/lib/stageClick';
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
  bpm: number | null;
  start: () => void;
  stop: () => void;
  /** The count-in and the beat light, portalled to <body>. */
  layers: React.ReactNode;
}

const nothing = () => undefined;

/**
 * The reader's follow for `doc` (null: closed). `lyrics` is the song as the
 * reader draws it (normalizeLyrics), so the line keys match the screen.
 */
export function usePracticeFollow(doc: LyricsDoc | null, lyrics: string, opts: { big?: boolean; onEnded?: () => void } = {}): PracticeFollow {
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
      lyrics,
      timeSignature: ps.timeSignature ?? null,
      lineTiming: lineTiming ?? null,
      duration: ps.durationSeconds ?? (fileSeconds && fileSeconds > 0 ? fileSeconds : null),
    };
    // The recording plays as it is: its own order (a cut's sections), its tempo map. Without it, the band's order.
    return recording
      ? { ...base, backingTrack: true, audio, tempoMap: loaded?.tempoMap ?? null, firstDownbeatMs: downbeat, trackArrangement: trackArrangement ?? null }
      : { ...base, arrangement: ps.arrangement ?? null };
  }, [songId, ps, chart, lyrics, lineTiming, fileSeconds, recording, audio, loaded?.tempoMap, downbeat, trackArrangement]);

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
  /** The beat light from `startAt` (the count-in's first beat), at bar 1's tempo. */
  const startClick = React.useCallback(
    (startAt: number) => {
      if (!countSong?.bpm) return;
      const meter = songMeter(countSong);
      const c = clickForSong(firstBarBpm(countSong, { marks: true }) ?? countSong.bpm, meter);
      setClickState((prev) => ({ seq: nextSeq(prev?.seq), from: PRACTICE_CLIENT, on: true, bpm: c.bpm, beats: c.beats, ...(c.groups ? { groups: c.groups } : {}), bars: null, startAt, songId }));
    },
    [countSong, songId],
  );
  const playhead = React.useMemo<StageFollowPlayhead | undefined>(
    () => (ps && songId ? { state: recording ? recState : tempoState, mine: true, offset: 0, set: setTempoState, clientId: PRACTICE_CLIENT } : undefined),
    [ps, songId, recording, recState, tempoState],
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

  const stop = React.useCallback(() => {
    setCountState((s) => (s?.on ? stopCountIn(s) : s));
    setTempoState((s) => (s?.on ? stopPlayhead(s) : s));
    setClickState((s) => (s?.on ? { ...s, seq: nextSeq(s.seq), on: false } : s));
  }, []);
  const begin = (n: 0 | 1 | 2) => {
    if (!tempoOffered || !songId || !bpm) return;
    // Another song's recording in the mini player (this one's would be the clock): it pauses, not two
    // songs at once; one asked to resume and still buffering too ("paused" until it plays).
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

  // Another song, the reader closed or opened without Practice (the mini player's Lyrics): the tempo
  // run stops. So it does when it isn't offered any more: the recording starts playing, or the
  // follow is switched off for the app (follow_tempo) while it runs.
  const practising = !!ps;
  React.useEffect(() => stop, [songId, practising, stop]);
  React.useEffect(() => {
    if (!tempoOffered) stop();
  }, [tempoOffered, stop]);
  // The song's end: the click and the follow stop (a second after its last bar).
  const timeline = follow.ctx?.timeline ?? null;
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

  const countBpm = (countSong && firstBarBpm(countSong, { marks: true })) ?? bpm ?? 0;
  const strip =
    tempoOffered && ((countState?.on && counting) || (bars === 0 && !running)) ? (
      <PracticeCountInStrip
        state={countState?.on && counting ? countState : null}
        bpm={countBpm}
        bars={bars}
        accent={PRACTICE_ACCENT}
        onStop={stop}
        onBars={(n) => {
          setPracticeCountIn({ bars: n });
          // Counting: restart it at the new length. At rest (count-in off) it only sets the choice.
          if (counting) begin(n);
        }}
      />
    ) : null;

  return {
    follow,
    counting: tempoOffered && counting,
    strip,
    mode: recording ? 'recording' : tempoOffered ? 'tempo' : null,
    showSwitch: !!ps && follow.available && (follow.canFollow ? recording || tempoOffered : follow.needsBpm && (!!ps.audio || !!lyrics.trim() || !!doc?.chart)),
    running,
    bpm,
    start,
    stop,
    layers,
  };
}

/** Tempo mode, in the reader's header: Play (count-in, then the song at its BPM) or Stop. */
export const PracticeTempoButton: React.FC<{ practice: PracticeFollow }> = ({ practice }) => {
  const t = useT();
  if (practice.mode !== 'tempo') return null;
  return practice.running ? (
    <IconButton label={t('Stop')} variant="filled" size="sm" icon={<Square />} onClick={practice.stop} data-practice-tempo="stop" />
  ) : (
    <IconButton
      label={t('Play at {bpm} BPM, after a count-in', { bpm: practice.bpm ?? 0 })}
      variant="filled"
      size="sm"
      icon={<Play />}
      onClick={practice.start}
      data-practice-tempo="play"
    />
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
