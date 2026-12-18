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
import { StageCountInOverlay, useBandCountInStyle, useCountInUi, type CountInSong, type StageCountInControls } from '@/app/components/dashboard/StageCountIn';
import { useFollowTempo, type FollowSong, type FollowTempo, type StageFollowPlayhead } from '@/app/components/dashboard/StageFollow';
import { playerClock, usePlayer } from '@/lib/audioPlayer';
import { stopCountIn, type CountInState } from '@/lib/countIn';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import type { LyricsDoc } from '@/lib/lyrics';
import { songMeter } from '@/lib/meter';
import { startPlayhead, stopPlayhead, type PlayheadState } from '@/lib/playhead';
import { PRACTICE_CLIENT, recordingPlayhead, songEndsAt } from '@/lib/practiceFollow';
import { loadTempoMap } from '@/lib/services/tempoMaps';
import { clickForSong, nowMs, START_LEAD_MS, type ClickState } from '@/lib/stageClick';
import { nextSeq } from '@/lib/stageLive';
import { firstBarBpm, type TempoMap } from '@/lib/tempoMap';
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
export function usePracticeFollow(doc: LyricsDoc | null, lyrics: string, opts: { big?: boolean } = {}): PracticeFollow {
  const songId = doc?.songId ?? null;
  const ps = songId ? (doc?.practice ?? null) : null;
  const bpm = ps?.bpm && ps.bpm > 0 ? ps.bpm : null;
  const player = usePlayer();
  // This song's recording is in the player (loading, playing or paused; an error is no recording).
  const recording = !!ps?.audio && !!songId && player.track?.id === songId && (player.status === 'loading' || player.status === 'playing' || player.status === 'paused');

  // The recording's tempo map and bar 1 (not in the song row: up to 32 KB, songs.ts).
  const [map, setMap] = React.useState<{ id: string; tempoMap: TempoMap | null; firstDownbeatMs: number | null } | null>(null);
  const audio = ps?.audio ?? null;
  React.useEffect(() => {
    if (!songId || !audio) return;
    let live = true;
    loadTempoMap(songId)
      .then((r) => {
        if (live && !r.error) setMap({ id: songId, tempoMap: r.tempoMap, firstDownbeatMs: r.firstDownbeatMs });
      })
      // Offline: the song's own bar 1, at one tempo.
      .catch(nothing);
    return () => {
      live = false;
    };
  }, [songId, audio]);
  const mapped = map && map.id === songId ? map : null;
  const downbeat = mapped?.firstDownbeatMs ?? ps?.firstDownbeatMs ?? null;

  // With the recording, a lyrics-only song with no length of its own is stretched to the file's.
  const fileSeconds = recording && player.duration > 0 ? Math.round(player.duration - (downbeat ?? 0) / 1000) : null;
  const followSong = React.useMemo<FollowSong | null>(() => {
    if (!songId || !ps) return null;
    const base = {
      id: songId,
      bpm: ps.bpm ?? null,
      chart: doc?.chart ?? null,
      lyrics,
      timeSignature: ps.timeSignature ?? null,
      lineTiming: ps.lineTiming ?? null,
      duration: ps.durationSeconds ?? (fileSeconds && fileSeconds > 0 ? fileSeconds : null),
    };
    // The recording plays as it is: its own order (a cut's sections), its tempo map. Without it, the band's order.
    return recording
      ? { ...base, backingTrack: true, audio: ps.audio ?? null, tempoMap: mapped?.tempoMap ?? null, firstDownbeatMs: downbeat, trackArrangement: ps.trackArrangement ?? null }
      : { ...base, arrangement: ps.arrangement ?? null };
  }, [songId, ps, doc?.chart, lyrics, fileSeconds, recording, mapped?.tempoMap, downbeat]);

  // ── The recording as the clock ──
  const [recState, setRecState] = React.useState<PlayheadState | null>(null);
  const read = React.useRef<() => void>(nothing);
  read.current = () => {
    const c = playerClock();
    setRecState((prev) =>
      recording && songId && c && c.trackId === songId ? recordingPlayhead(prev, { songId, bpm, position: c.position, playing: c.playing, firstDownbeatMs: downbeat }, nowMs()) : null,
    );
  };
  React.useEffect(() => {
    read.current();
    if (!recording) return;
    const id = window.setInterval(() => read.current(), READ_MS);
    return () => window.clearInterval(id);
  }, [recording, songId, bpm, downbeat]);
  // Play, pause, a seek, the end: the player tells at once.
  React.useEffect(() => read.current(), [player.status, player.position]);

  // ── The song's BPM as the clock (no recording) ──
  const [tempoState, setTempoState] = React.useState<PlayheadState | null>(null);
  const [countState, setCountState] = React.useState<CountInState | null>(null);
  const [clickState, setClickState] = React.useState<ClickState | null>(null);
  const countSong = React.useMemo<CountInSong | null>(
    () =>
      songId && ps
        ? { id: songId, title: doc?.title, bpm, timeSignature: ps.timeSignature ?? null, chart: doc?.chart ?? null, countInBars: ps.countInBars ?? null, pickupBeats: ps.pickupBeats ?? null }
        : null,
    [songId, ps, doc?.title, doc?.chart, bpm],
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

  const follow = useFollowTempo({ playhead, song: followSong, isLeader: false, chords: true });
  const tempoOffered = !!ps && !recording && !!bpm && follow.available && follow.canFollow;
  const [style] = useBandCountInStyle(tempoOffered ? (doc?.bandId ?? undefined) : undefined);
  const countUi = useCountInUi({ countIn: tempoOffered ? countIn : undefined, playhead, song: countSong, isLeader: true, style, v2: true });

  const stop = React.useCallback(() => {
    setCountState((s) => (s?.on ? stopCountIn(s) : s));
    setTempoState((s) => (s?.on ? stopPlayhead(s) : s));
    setClickState((s) => (s?.on ? { ...s, seq: nextSeq(s.seq), on: false } : s));
  }, []);
  const start = () => {
    if (!tempoOffered || !songId || !bpm) return;
    if (countUi.forceable) {
      countUi.start();
      return;
    }
    // Count-in switched off (app_flags count_in): the song starts at once, with the beat light.
    haptic.medium();
    const startAt = nowMs() + START_LEAD_MS;
    setTempoState((prev) => startPlayhead({ from: PRACTICE_CLIENT, songId, bpm, startAt, prev }));
    startClick(startAt);
  };

  // Another song, the reader closed, or the recording starts playing: the tempo run stops.
  React.useEffect(() => stop, [songId, stop]);
  React.useEffect(() => {
    if (recording) stop();
  }, [recording, stop]);
  // The song's end: the click and the follow stop (a second after its last bar).
  const timeline = follow.ctx?.timeline ?? null;
  React.useEffect(() => {
    if (!tempoState?.on || !timeline) return;
    const id = window.setTimeout(stop, Math.max(0, songEndsAt(timeline, tempoState) - nowMs()) + 1000);
    return () => window.clearTimeout(id);
  }, [tempoState, timeline, stop]);

  const counting = !!countState?.on && countUi.counting;
  const running = !recording && (!!tempoState?.on || counting);
  const clickFollow = React.useMemo(() => (timeline && tempoState ? { timeline, playhead: tempoState, offset: 0 } : null), [timeline, tempoState]);
  const layers =
    typeof document === 'undefined' ? null : (
      <>
        {countState?.on && !recording && (
          <StageCountInOverlay key={countState.seq} state={countState} offset={0} title={doc?.title} accent={PRACTICE_ACCENT} canStop onStop={stop} big={opts.big} />
        )}
        {clickState?.on &&
          !recording &&
          // Over the reader (z 150), under the count-in (186); never takes a tap.
          createPortal(<StageClickFrame state={clickState} offset={0} accent={PRACTICE_ACCENT} zIndex={160} follow={clickFollow} />, document.body)}
      </>
    );

  return {
    follow,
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
