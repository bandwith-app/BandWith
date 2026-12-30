import React from 'react';
import { useBePlaying } from '@/lib/onStage';
import { createPortal } from 'react-dom';
import { StageClickFrame } from '@/app/components/dashboard/StageClick';
import { useFollowTempo, type FollowTempo, type StageFollowPlayhead } from '@/app/components/dashboard/StageFollow';
import { usePracticeSong } from '@/app/components/ui/usePracticeSong';
import { useFlag } from '@/lib/appFlags';
import { holdPlayer, onPlayerChange, onPlayerEnded, pausePlayer, playerClock, playerState, playTrack, primePlayer, rewindPlayer, seekTo, stopPlayer, togglePlay } from '@/lib/audioPlayer';
import { countInPlan, type CountInState, tickHushed, type CountFile } from '@/lib/countIn';
import { barForCell, barForLine, barForSection } from '@/lib/followTempo';
import { haptic } from '@/lib/haptics';
import type { SongChart } from '@/lib/ireal';
import { unlockAudio } from '@/lib/liveAudio';
import { useHoldSound } from '@/lib/liveMode';
import { songMeter } from '@/lib/meter';
import { useOnline } from '@/lib/offline/useOnline';
import { barStarts, movePause, pausePlayhead, playheadAt, startPlayhead, type PlayheadState, type Timeline } from '@/lib/playhead';
import { planPlay, planResume } from '@/lib/playSequence';
import { onOutsideStop } from '@/lib/outsideSound';
import { drumsBeforeBar1 } from '@/lib/track/plan';
import type { PreviousWhy } from '@/lib/previousRecording';
import { practiceBars, setPracticeCountIn, usePracticeCountIn } from '@/lib/practiceCountIn';
import { barPlace, PRACTICE_CLIENT, practiceSongOf, recordingPlayhead, songEndsAt, waitingPlayhead } from '@/lib/practiceFollow';
import type { Song } from '@/lib/services/songs';
import { clickForSong, nowMs, START_LEAD_MS, type ClickState } from '@/lib/stageClick';
import { nextSeq } from '@/lib/stageLive';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { firstBarBpm, saidBpm } from '@/lib/tempoMap';
import { countRight, readyCount } from '@/lib/track/countRight';
import { followStartOutput, startLead } from '@/lib/trackLead';
import { setTrackClock } from '@/lib/trackStatus';
import { lazyScreen } from '@/app/components/ui/lazyLayer';
import { leadOf, startsLate } from '@/lib/trackStart';
import { clickLevel } from '@/lib/track/playing';
import { useSongOnScreen } from '@/lib/songPage/onScreen';
import { isFile, isOutside, songFor, sourcesOf, type PlaySource } from '@/lib/songPage/sources';
import { useOutsidePlayer, type OutsidePlayer } from './useOutsidePlayer';

/** Try-out builds only (lib/trackStatus). */
const TrackStatusLine = import.meta.env.VITE_TRACK_STATUS === '1' ? lazyScreen(() => import('@/app/components/dashboard/TrackStatusLine')) : null;

/** The lit line and chord. */
export const FOLLOW_ACCENT = 'var(--accent)';
/** With no BPM the song is counted at this one; it is never written in the song. */
export const NO_BPM = 120;
/** How often the file's place is read (seeks also come with the player's own updates). */
const READ_MS = 250;
/** A file still on its way this long after Play: the count starts anyway, the file joins when it comes. */
const FILE_WAIT_MS = 2500;
/** Asked to start, the file is not moving yet: not shown as paused meanwhile. */
const STARTING_MS = 2000;
/** A second tap this soon is the same tap: it never undoes the first. */
const SAME_TAP_MS = 400;

/** `loading`: the file is on its way. `error`: it can't play (`error` says why). */
export type PlayPhase = 'stopped' | 'loading' | 'counting' | 'playing' | 'paused' | 'error';

/** The player without its ticking position: the page isn't drawn again four times a second. */
interface Steps {
  id: string | null;
  ref: string | null;
  status: ReturnType<typeof playerState>['status'];
  duration: number;
  error: string | null;
  link: string | null;
  retry: boolean;
  other?: { label: string; play: () => void } | null;
  previous: PreviousWhy | null;
  otherwise: boolean;
  /** Where it rests, while it doesn't play (seconds). */
  rest: number;
}
let last: Steps | null = null;
// The song and the file of who has left: read again from the player, which is stopped for them.
onDeviceAccountLeaves(() => {
  last = null;
});
const steps = (): Steps => {
  const p = playerState();
  const next: Steps = { id: p.track?.id ?? null, ref: p.ref ?? null, status: p.status, duration: p.duration, error: p.error, link: p.sourceUrl, retry: !!p.retry, other: p.other, previous: p.previous ?? null, otherwise: !!p.otherwise, rest: p.status === 'playing' ? 0 : p.position };
  if (last && (Object.keys(next) as (keyof Steps)[]).every((k) => last![k] === next[k])) return last;
  return (last = next);
};
const usePlayerSteps = () => React.useSyncExternalStore(onPlayerChange, steps, steps);

/** The bar `ms` after bar 1 falls in (a hair ahead: a seek may land just short of its bar). */
const barAtMs = (timeline: Timeline, bpm: number, ms: number): number => {
  const starts = barStarts(timeline, bpm);
  let at = 0;
  for (let i = 1; i < timeline.bars.length && starts[i] <= ms + 30; i++) at = i;
  return at;
};

/** A count on its way: to this bar, starting (and the file starting) at these moments. */
interface Run {
  count: CountInState;
  bar: number;
  startAt: number;
  fileAt: number | null;
}

export interface SongPlace {
  label: string | null;
  bar: number;
}

export interface SongPlay {
  phase: PlayPhase;
  /** The song's own sources, in order; `source`: the one Play uses now. */
  sources: PlaySource[];
  source: PlaySource;
  pick: (s: PlaySource) => void;
  /** Chosen and played, from the start. */
  playWith: (s: PlaySource) => void;
  online: boolean;
  follow: FollowTempo;
  timeline: Timeline | null;
  /** The bar being played, or the one Play starts from. Read when asked: it moves by itself. */
  barNow: () => number;
  /** Seconds in, and how long it is (0: not known). */
  clock: () => { at: number; of: number };
  /** The count (null: the file is still on its way). */
  count: CountInState | null;
  countBpm: number;
  /** The song says no tempo (nor its chart): 120 is counted, and said to be ours, not the song's (walk D4). */
  noTempo: boolean;
  /** The count-in can be chosen: the app has it, and something here is counted. */
  /** What this phone knows of the recording (a quiet count). */
  countFile: CountFile;
  canCount: boolean;
  bars: 0 | 1 | 2;
  setBars: (n: 0 | 1 | 2) => void;
  /** The track is playing on the left, its click on the right. */
  split: boolean;
  /** Back to stereo, from the label beside Play. */
  stereo?: () => void;
  /** Back to stereo was asked while this file sounds: it starts so from the next Play. */
  stereoNext?: boolean;
  /** Play, Pause or stop the count: the one button. */
  press: () => void;
  /** Back to the start of the song. */
  stop: () => void;
  /** To a bar: at once while it plays; else where Play starts from. */
  toBar: (bar: number) => void;
  /** To a second of the file, for a song with no BPM. */
  toSecond: (s: number) => void;
  /** "Play from here", for a line ("section:line"), a bar ("section:bar") or a part drawn on the page; null: it can't. */
  from: (at: { line?: string; cell?: string; section?: number }) => { place: SongPlace; go: () => void } | null;
  playBar: (bar: number) => void;
  /** The song's file, asked for by name (its row in Files): with two, which one. */
  playFile: (which?: 'recording' | 'track') => void;
  outside: OutsidePlayer;
  /** `retry`: its link doesn't answer; Play asks again. */
  /** other: a second way on (play the file as it is, when it couldn't be prepared). */
  error: { text: string | null; link: string | null; retry: boolean; other?: { label: string; play: () => void } } | null;
  /** It is the song's previous recording that plays: why the new one doesn't. */
  previous: PreviousWhy | null;
  /** Over everything: the beat light. */
  layer: React.ReactNode;
}

export interface SongPlayArgs {
  song: Song;
  /** As drawn (normalizeLyrics). */
  lyrics: string;
  chart: SongChart | null;
  form: SongChart | null;
  /** The page is there to play on (off: another page, the editor in its place). */
  on: boolean;
  /** Played to its end with no file of its own (a file's end is the app's player's to say). */
  onEnd?: () => void;
  /** In a setlist that goes on by itself: a phone locked for a while doesn't end it. */
  goesOn?: boolean;
  /** The track goes left and its click right, for the person who runs it: the count is heard on the right. */
  split?: boolean;
  onStereo?: () => void;
  /** The key of the setlist the page was opened from. */
  setKey?: string | null;
}

/** Away for longer than this, nothing starts by itself when the page is seen again. */
export const AWAY_MS = 5 * 60_000;

/**
 * Playing in the song's page (Repertoire 2.0, block 2): one engine for its file, for the song's BPM
 * when it has none, and for YouTube's and Spotify's players. It stands on what Practice used: the
 * app's audio player, Live's follow, count-in and playhead, the song's own meter and tempo changes.
 *
 * What is on screen is what is happening: with a file, the audio itself says whether it plays (a
 * call or another app that takes it leaves the page paused on that bar).
 */
export function useSongPlay({ song, lyrics, chart: rawChart, form, on, onEnd, goesOn = false, split = false, onStereo, setKey }: SongPlayArgs): SongPlay {
  const online = useOnline();
  const own = React.useMemo(() => sourcesOf(song), [song]);
  const [picked, setPicked] = React.useState<PlaySource | null>(null);
  // "Play over it": the band's own way of playing it.
  const first = (song.backing_track && own.includes('track') ? 'track' : own[0]) ?? 'none';
  // Only links, and no internet: the song still plays, without sound.
  const source: PlaySource = picked && (picked === 'none' || own.includes(picked)) ? picked : isOutside(first) && !online ? 'none' : first;
  const fileMode = isFile(source);
  const outsideMode = isOutside(source);
  const sounding = React.useMemo(() => songFor(song, source), [song, source]);
  const file = sounding.audio_url || null;

  const player = usePlayerSteps();
  const mine = on && !!file && player.id === song.id && (player.ref ?? file) === file;
  // What sounds is another of its files (a track added while the recording played): the page is on that
  // one, where its Pause is.
  const sounds = on && player.id === song.id && !mine && (player.status === 'playing' || player.status === 'loading') ? (own.find((s) => isFile(s) && songFor(song, s).audio_url === player.ref) ?? null) : null;
  React.useLayoutEffect(() => {
    if (sounds) setPicked(sounds);
  }, [sounds]);
  const songBpm = song.bpm && song.bpm > 0 ? song.bpm : null;
  // A file at an unknown tempo isn't followed: any other BPM would light the wrong line.
  const bpm = songBpm ?? (fileMode ? null : NO_BPM);
  const ps = React.useMemo(() => practiceSongOf(sounding), [sounding]);
  const { followSong, chart, downbeat, tempoMap } = usePracticeSong({
    songId: on ? song.id : null,
    ps,
    chart: rawChart,
    form,
    lyrics,
    rawLyrics: song.lyrics ?? '',
    recording: fileMode,
    fileDuration: mine ? player.duration : 0,
    bpm,
  });

  // ── What is happening ──
  /** The file is on its way: the count starts when it is here. */
  const [ask, setAsk] = React.useState<{ bar: number; at: number } | null>(null);
  const [run, setRun] = React.useState<Run | null>(null);
  /** The file was told to go, and isn't moving yet. */
  const [going, setGoing] = React.useState(false);
  /** Paused on purpose, also at the very start (a file at 0 is otherwise just stopped). */
  const [parked, setParked] = React.useState(false);
  /** The file's place as a playhead, while it plays. */
  const [rec, setRec] = React.useState<PlayheadState | null>(null);
  /** Without a file: the song's BPM is the clock. */
  const [tempo, setTempo] = React.useState<PlayheadState | null>(null);
  const [click, setClick] = React.useState<ClickState | null>(null);
  const outside = useOutsidePlayer(outsideMode && on ? source : null, source === 'spotify' ? song.spotify_id : song.youtube_url, onEnd);
  useHoldSound(outside.playing);
  const end = React.useRef(onEnd);
  end.current = onEnd;

  const phase: PlayPhase = !on
    ? 'stopped'
    : outsideMode
      ? outside.playing
        ? 'playing'
        : outside.waiting
          ? 'loading'
          : 'stopped'
      : ask
        ? 'loading'
        : run
          ? 'counting'
          : !fileMode
            ? tempo?.on
              ? 'playing'
              : tempo?.paused
                ? 'paused'
                : 'stopped'
            : !mine
              ? 'stopped'
              : player.status === 'error' || player.status === 'loading' || player.status === 'playing'
                ? player.status
                : going
                  ? 'playing'
                  : parked || player.rest > 0.05
                    ? 'paused'
                    : 'stopped';
  // Playing in front: what can wait does (lib/onStage).
  useBePlaying(phase === 'playing' || phase === 'counting');

  // ── The song as it is played ──
  const countFlag = useFlag('count_in');
  const prefs = usePracticeCountIn();
  // A backing track usually counts itself in: no count over it, unless asked for here or, with its click, on this song.
  const [trackBars, setTrackBars] = React.useState<0 | 1 | 2 | null>(null);
  const ownBars = !split ? 0 : song.count_in_bars === 2 ? 2 : song.count_in_bars === 0 ? 0 : 1;
  const bars = !countFlag ? 0 : source === 'track' ? (trackBars ?? ownBars) : practiceBars(prefs, song.count_in_bars);
  const followRef = React.useRef<Timeline | null>(null);

  const heldBar = ask ? ask.bar : run ? run.bar : phase === 'paused' ? (fileMode ? null : (tempo?.bar ?? 0)) : null;
  // The bar a paused file is on: it needs the timeline, which needs the playhead: read after both.
  const [fileBar, setFileBar] = React.useState(0);
  const waitBar = heldBar ?? (phase === 'paused' ? fileBar : null);
  const waiting = React.useMemo(() => (waitBar != null && bpm ? waitingPlayhead(song.id, bpm, waitBar) : null), [waitBar, song.id, bpm]);
  const playhead = React.useMemo<StageFollowPlayhead>(
    () => ({ state: waiting ?? (phase !== 'playing' || outsideMode ? null : fileMode ? rec : tempo), mine: true, offset: 0, set: setTempo, clientId: PRACTICE_CLIENT }),
    [waiting, phase, outsideMode, fileMode, rec, tempo],
  );
  // Nobody taps Continue here: a fermata or an ad lib bar doesn't wait.
  const follow = useFollowTempo({ playhead, song: followSong, isLeader: false, chords: true, holds: false });
  const timeline = outsideMode ? null : (follow.ctx?.timeline ?? null);
  followRef.current = timeline;

  const secondsOf = (bar: number) => (bar > 0 && timeline && bpm ? ((downbeat ?? 0) + barStarts(timeline, bpm)[Math.min(bar, timeline.bars.length - 1)]) / 1000 : 0);
  const fileBarAt = (s: number) => (timeline && bpm ? barAtMs(timeline, bpm, s * 1000 - (downbeat ?? 0)) : 0);
  const restNow = mine && fileMode && phase === 'paused' ? fileBarAt(player.rest) : 0;
  React.useLayoutEffect(() => setFileBar(restNow), [restNow]);
  const barNow = () => {
    if (heldBar != null) return heldBar;
    if (!timeline || !bpm) return 0;
    if (fileMode) return fileBarAt(mine ? (phase === 'playing' ? (playerClock()?.position ?? 0) : player.rest) : 0);
    if (!tempo?.on) return tempo?.bar ?? 0;
    return playheadAt(timeline, tempo, nowMs(), 0).bar;
  };

  // ── The file as the clock ──
  const reading = fileMode && mine && player.status === 'playing' && !run;
  const read = () => {
    const c = playerClock();
    setRec((prev) => (reading && c && c.trackId === song.id ? recordingPlayhead(prev, { songId: song.id, bpm, position: c.position, playing: c.playing, stalled: c.stalled, firstDownbeatMs: downbeat }, nowMs()) : null));
  };
  const readRef = React.useRef(read);
  readRef.current = read;
  React.useLayoutEffect(() => {
    readRef.current();
    if (!reading) return;
    const id = window.setInterval(() => readRef.current(), READ_MS);
    return () => window.clearInterval(id);
  }, [reading, bpm, downbeat]);
  React.useEffect(() => {
    if (!going) return;
    if (player.status !== 'paused') {
      setGoing(false);
      return;
    }
    const id = window.setTimeout(() => setGoing(false), STARTING_MS);
    return () => window.clearTimeout(id);
  }, [going, player.status]);

  // ── Starting ──
  const countSong = React.useMemo(
    () => ({
      bpm,
      timeSignature: song.time_signature ?? null,
      chart,
      ...(fileMode ? { tempoMap, audio: file, firstDownbeatMs: downbeat } : { arrangement: ps.arrangement ?? null }),
    }),
    [bpm, song.time_signature, ps.arrangement, chart, fileMode, tempoMap, file, downbeat],
  );
  /** The tempo and the time it is counted in at: those of the bar it leads to. */
  const countAt = (bar: number) => {
    const b = bar > 0 ? timeline?.bars[bar] : null;
    return b ? { bpm: (bpm ?? NO_BPM) * (b.tempo ?? 1), meter: b.meter } : { bpm: firstBarBpm(countSong, { marks: true }) ?? bpm ?? NO_BPM, meter: songMeter(countSong) };
  };
  const seq = React.useRef(0);
  const planOf = (bar: number, n: 0 | 1 | 2) => {
    const now = nowMs();
    const prev = { countIn: { seq: seq.current } };
    const at = { ...startPlayhead({ from: PRACTICE_CLIENT, songId: song.id, bpm: bpm ?? NO_BPM, startAt: now, bar }), on: false, paused: true as const };
    const later = bar > 0 && timeline ? planResume({ from: PRACTICE_CLIENT, state: at, timeline, countInBars: n, now, prev }) : null;
    if (later) {
      seq.current = later.countIn.seq;
      return { count: later.countIn, playhead: later.playhead, startAt: later.startAt };
    }
    const top = countAt(0);
    const plan = planPlay({
      from: PRACTICE_CLIENT,
      song: { id: song.id, bpm: bpm ?? NO_BPM, meter: top.meter, countInBars: n, pickupBeats: song.pickup_beats ?? null, countInBpm: top.bpm },
      now,
      prev,
    });
    seq.current = plan.countIn.seq;
    // From the top, over a file whose own drums play before bar 1: the numbers, no click of ours.
    // (Heard from its own start: a count longer than what comes before bar 1 clicks until then.)
    const count: CountInState =
      fileMode && drumsBeforeBar1(song.track_plan, file, song)
        ? { ...plan.countIn, quiet: true, quietFrom: Math.max(0, Math.round(countInPlan(plan.countIn).endAt - (downbeat ?? 0))) }
        : plan.countIn;
    return { count, playhead: plan.playhead, startAt: plan.bar1At };
  };
  const light = (startAt: number, bar: number) => {
    const at = countAt(bar);
    const c = clickForSong(at.bpm, at.meter);
    setClick((prev) => ({ seq: nextSeq(prev?.seq), from: PRACTICE_CLIENT, on: true, bpm: c.bpm, beats: c.beats, ...(c.groups ? { groups: c.groups } : {}), bars: null, startAt, songId: song.id }));
  };
  const clear = () => {
    setAsk(null);
    setRun(null);
    setGoing(false);
    setParked(false);
    setTempo(null);
    setClick(null);
  };
  // This page's own count on the right: never another screen's (Live can be open over this page).
  const countStop = React.useRef<(() => void) | null>(null);
  const endCount = () => {
    countStop.current?.();
    countStop.current = null;
  };
  /** What a quiet count may rely on: this song's own recording, loaded here as asked (RegiaState.holds, on one phone). */
  const countFile = (): CountFile => {
    const p = playerState();
    if (p.track?.id !== song.id || (p.ref ?? file) !== file || p.previous || p.otherwise || p.status === 'error' || p.status === 'loading') return 'none';
    return p.status === 'playing' ? 'playing' : p.duration > 0 ? 'ready' : 'none';
  };
  const relayCount = React.useRef<(() => void) | null>(null);
  /** The count on the click's side. `bar1At`: when it is over. */
  const countOnRight = (count: CountInState, bar1At: number) => {
    const level = clickLevel(file);
    if (level == null) return;
    const { events, endAt } = countInPlan(count);
    endCount();
    let said = '';
    let stop: (() => void) | undefined;
    // Laid again whenever what the file is doing changes which of the beats still to come are ours.
    const lay = () => {
      const file = countFile();
      const ours = events
        .filter((e) => !e.go && !tickHushed(count, e.at, file))
        .map((e) => ({ at: e.at, inMs: bar1At - endAt + e.at - nowMs(), one: e.downbeat }))
        .filter((b) => b.inMs >= 0);
      const these = ours.map((b) => b.at).join();
      if (stop && these === said) return;
      said = these;
      stop?.();
      stop = countRight(ours, level);
    };
    lay();
    relayCount.current = count.quiet ? lay : null;
    countStop.current = () => {
      relayCount.current = null;
      stop?.();
    };
  };
  React.useEffect(() => relayCount.current?.(), [player.status, player.previous, player.duration, mine]);
  // Try-out builds: the file against our clock, from the moment it was counted for.
  const countedAt = React.useRef<number | null>(null);
  if (import.meta.env.VITE_TRACK_STATUS === '1') {
    setTrackClock(() => {
      const c = playerClock();
      return c?.playing && countedAt.current != null ? { position: c.position * 1000, want: nowMs() - countedAt.current } : null;
    });
  }
  /** The file, loaded and where it starts: counted in, or at once. */
  const goFile = (bar: number) => {
    const plan = bars > 0 && bpm ? planOf(bar, bars) : null;
    const fileAt = plan ? plan.startAt - (bar > 0 ? 0 : (downbeat ?? 0)) : 0;
    // What the file plays before bar 1 is longer than the count: it is the count.
    if (!plan || fileAt < nowMs() + 100) {
      // Told now: on Android it is heard a moment later, and the count with it.
      const lead = plan && startsLate() ? (leadOf() ?? 0) : undefined;
      if (plan && split && source === 'track' && bar === 0) countOnRight(plan.count, nowMs() + (lead ?? 0) + (downbeat ?? 0));
      setGoing(true);
      countedAt.current = nowMs() + (lead ?? 0);
      if (lead == null) togglePlay(true);
      else togglePlay(true, lead);
      return;
    }
    if (split && source === 'track') countOnRight(plan.count, plan.startAt);
    setRun({ count: plan.count, bar, startAt: plan.startAt, fileAt });
  };
  const goFileRef = React.useRef(goFile);
  goFileRef.current = goFile;
  const begin = (bar: number) => {
    if (outsideMode) {
      pausePlayer();
      outside.play();
      return;
    }
    haptic.medium();
    unlockAudio();
    if (split) readyCount();
    clear();
    if (fileMode && file) {
      const s = secondsOf(bar);
      // One that sounds otherwise from now on is read again.
      if (mine && player.duration > 0 && player.status !== 'error' && player.status !== 'loading' && !playerState().otherwise) {
        if (player.status === 'playing') holdPlayer();
        if (Math.abs((playerClock()?.position ?? 0) - s) > 0.01) seekTo(s);
        goFile(bar);
        return;
      }
      // In the tap itself: a phone lets the page start the sound later, after the count, only so.
      primePlayer();
      void playTrack({ id: song.id, title: song.title, artist: song.artist, lyrics: song.lyrics, bandId: song.band_id, song: sounding, setKey }, file, s);
      holdPlayer();
      setAsk({ bar, at: nowMs() });
      return;
    }
    pausePlayer();
    if (bars > 0) {
      const plan = planOf(bar, bars);
      setRun({ count: plan.count, bar, startAt: plan.startAt, fileAt: null });
      setTempo(plan.playhead);
      light(plan.count.startAt, bar);
      return;
    }
    const startAt = nowMs() + START_LEAD_MS;
    setTempo(startPlayhead({ from: PRACTICE_CLIENT, songId: song.id, bpm: bpm ?? NO_BPM, startAt, bar }));
    light(startAt, bar);
  };
  React.useEffect(followStartOutput, []);
  // Stopped any other way (the phone's own controls, another song, the page left): the count stops too.
  React.useEffect(() => endCount, [song.id]);
  React.useEffect(() => {
    if (!run && player.status !== 'playing' && !going) endCount();
  }, [run, going, player.status]);
  const beginRef = React.useRef(begin);
  beginRef.current = begin;

  // The file is here (or late: then it joins when it comes). Told to play once: its length comes before its
  // sound, and the page is drawn again in between.
  const told = React.useRef<typeof ask>(null);
  React.useEffect(() => {
    if (!ask || told.current === ask) return;
    if (!mine || player.status === 'error' || player.status === 'playing') {
      setAsk(null);
      return;
    }
    const start = () => {
      told.current = ask;
      setAsk(null);
      goFileRef.current(ask.bar);
    };
    if (player.duration > 0) {
      start();
      return;
    }
    const id = window.setTimeout(start, Math.max(0, ask.at + FILE_WAIT_MS - nowMs()));
    return () => window.clearTimeout(id);
  }, [ask, mine, player.status, player.duration]);

  // The count: the file starts so that its bar falls on the count's end, then the count goes.
  const fileStarted = React.useRef(false);
  React.useEffect(() => {
    if (!run) return;
    fileStarted.current = false;
    // Android: how long before its moment the file is told to play (lib/trackStart).
    let lead: number | undefined;
    let over = false;
    const go = () => {
      if (run.fileAt == null || fileStarted.current) return;
      fileStarted.current = true;
      countedAt.current = run.fileAt - (run.bar > 0 ? secondsOf(run.bar) * 1000 : 0);
      setGoing(true);
      if (lead == null) togglePlay(true);
      // By what is left, whatever it was told to be: known late, or going with a count that is.
      else togglePlay(true, Math.min(lead, run.fileAt - nowMs()));
    };
    const now = nowMs();
    let a: number | undefined;
    const end = () => setRun((r) => (r === run ? null : r));
    const arm = () => {
      if (run.fileAt == null) return;
      const at = run.fileAt - (lead ?? 0);
      a = window.setTimeout(() => {
        go();
        if (at >= run.startAt) end();
      }, Math.max(0, at - nowMs()));
    };
    if (run.fileAt != null && startsLate()) {
      void startLead(run.fileAt - nowMs()).then((ms) => {
        if (over) return;
        lead = ms;
        arm();
      });
    } else arm();
    // Both at the same moment, when the song starts with its file: whichever timer comes first, the count
    // never goes before the file was told to play (its going takes the file's timer with it).
    // But a file that goes with a count heard late waits for its own moment, and the count with it.
    const b = window.setTimeout(() => {
      if (run.fileAt != null && !fileStarted.current && lead != null && lead < 0) return;
      go();
      end();
    }, Math.max(0, run.startAt - now));
    return () => {
      over = true;
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, [run]);
  // Started from the phone's own controls during the count: it plays, nothing is counted.
  React.useEffect(() => {
    if (run?.fileAt != null && (!mine || player.status === 'error' || (player.status === 'playing' && !fileStarted.current))) setRun(null);
  }, [run, mine, player.status]);

  // Live opens, or counts the band in, beside this page: two counts would be heard at once.
  const counting = !!run || (!fileMode && !!tempo?.on);
  const stopCounting = React.useRef<() => void>(() => undefined);
  stopCounting.current = () => {
    endCount();
    clear();
  };
  React.useEffect(() => (counting ? onOutsideStop(() => stopCounting.current()) : undefined), [counting]);

  // ── One sound at a time ──
  const heardElsewhere = player.status === 'playing' || (player.status === 'loading' && !!player.id);
  const outsidePause = outside.pause;
  const silentOn = !fileMode && !outsideMode && (!!tempo?.on || !!run);
  const pauseSilent = () => {
    const at = run ? run.bar : null;
    setRun(null);
    setClick(null);
    setTempo((s) => {
      if (at != null) return at > 0 && s ? { ...s, on: false, bar: at, paused: true } : null;
      if (!s?.on) return s;
      if (!followRef.current) return null;
      const held = pausePlayhead(s, nowMs(), followRef.current);
      return held.paused ? held : null;
    });
  };
  React.useEffect(() => {
    if (!on || !heardElsewhere) return;
    if (outsideMode) {
      outsidePause();
      // This song's own file, started from the list or the mini player: the page goes with it.
      if (player.id === song.id && isFile(first)) setPicked(null);
    } else if (!fileMode) {
      if (silentOn) pauseSilent();
      if (player.id === song.id && isFile(first)) setPicked(null);
    }
  }, [heardElsewhere, on]); // eslint-disable-line react-hooks/exhaustive-deps

  const pause = () => {
    haptic.tap();
    endCount();
    if (outsideMode) return outside.pause();
    if (!fileMode) return pauseSilent();
    const back = run?.bar ?? ask?.bar ?? barNow();
    const fresh = !!ask || !!run;
    setAsk(null);
    setRun(null);
    setGoing(false);
    if (!mine) return;
    holdPlayer();
    // From the start of the bar: it is where Play goes on from.
    if (fresh && back === 0) rewindPlayer();
    else {
      setParked(true);
      if (timeline) seekTo(secondsOf(back));
    }
  };
  const stop = () => {
    haptic.tap();
    if (outsideMode) return outside.pause();
    clear();
    if (fileMode && mine) rewindPlayer();
  };

  // Another app in front (or a call): with no sound of its own there is nothing to go on with, and a
  // count nobody sees starts nothing. A file goes on, as today.
  // In a setlist nobody presses Play again: its file starts without the count, and without one the song
  // is counted in again, from the same bar, once somebody is there to read it.
  const left = React.useRef<{ bar: number; at: number } | null>(null);
  const hidden = React.useRef<() => void>(() => undefined);
  hidden.current = () => {
    left.current = null;
    if (!silentOn && !run && !ask) return;
    if (goesOn && run && fileMode && mine) {
      setRun(null);
      if (fileStarted.current) return;
      setGoing(true);
      togglePlay();
      return;
    }
    if (goesOn) left.current = { bar: barNow(), at: Date.now() };
    pause();
  };
  const seen = React.useRef<() => void>(() => undefined);
  seen.current = () => {
    const from = left.current;
    left.current = null;
    if (from && goesOn && (phase === 'paused' || phase === 'stopped') && Date.now() - from.at <= AWAY_MS) begin(from.bar);
  };
  React.useEffect(() => {
    if (!on) return;
    const see = () => (document.visibilityState === 'hidden' ? hidden.current() : seen.current());
    document.addEventListener('visibilitychange', see);
    return () => document.removeEventListener('visibilitychange', see);
  }, [on]);

  // Left, or the editor is in its place: what was only being counted never starts.
  const pending = React.useRef(false);
  // Nor does a stopped one, or one that can't play, stay behind as a player over another song. (In a setlist that goes on, the next file follows it.)
  const atRest = fileMode && mine && (phase === 'stopped' || phase === 'error') && !goesOn;
  pending.current = !!ask || (run?.fileAt != null && !fileStarted.current) || atRest;
  const other = useSongOnScreen();
  const covered = atRest && !!other && other.id !== song.id;
  React.useLayoutEffect(() => {
    if (covered) stopPlayer();
  }, [covered]);
  React.useEffect(() => {
    if (!on) return;
    return () => {
      if (pending.current) stopPlayer();
      setAsk(null);
      setRun(null);
      setTempo(null);
      setClick(null);
      setParked(false);
    };
  }, [on, song.id]);

  // The end: back to the start, the file by itself, the song's BPM a second after its last bar.
  React.useEffect(
    () =>
      onPlayerEnded((id) => {
        if (id === song.id) setParked(false);
      }),
    [song.id],
  );
  React.useEffect(() => {
    if (!tempo?.on || !timeline) return;
    const id = window.setTimeout(() => {
      setTempo(null);
      setClick(null);
      end.current?.();
    }, Math.max(0, songEndsAt(timeline, tempo) - nowMs()) + 1000);
    return () => window.clearTimeout(id);
  }, [tempo, timeline]);

  const toBar = (bar: number) => {
    if (!timeline || !bpm) return;
    const at = Math.max(0, Math.min(timeline.bars.length - 1, Math.round(bar)));
    if (fileMode) {
      if (!mine) return;
      if (phase !== 'playing') setParked(true);
      seekTo(secondsOf(at));
      return;
    }
    if (tempo?.on) {
      setTempo(startPlayhead({ from: PRACTICE_CLIENT, songId: song.id, bpm, startAt: nowMs(), bar: at, prev: tempo }));
    } else setTempo((s) => (s ? movePause(s, at, timeline) : s));
  };
  const playBar = (bar: number) => {
    if (phase === 'playing') toBar(bar);
    else beginRef.current(bar);
  };

  const tapped = React.useRef({ on: '', at: -Infinity });
  const tap = (on: 'play' | 'stop', go: () => void) => {
    const at = performance.now();
    if (tapped.current.on === on && at - tapped.current.at < SAME_TAP_MS) return;
    tapped.current = { on, at };
    go();
  };

  const pick = (s: PlaySource) => {
    if (s === source) return;
    if (outsideMode) outside.pause();
    clear();
    // The file goes with its source: nothing of it left to start from a phone's own controls.
    if (mine) stopPlayer();
    else pausePlayer();
    setPicked(s);
  };
  const bring = outside.bring;
  React.useEffect(() => {
    // Chosen by hand: its player is there at once. Only a link in the song: with the first Play.
    if (picked && isOutside(source)) bring();
  }, [picked, source]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Asked to play from another source: once it is the source. */
  const [want, setWant] = React.useState<PlaySource | null>(null);
  React.useEffect(() => {
    if (!want || want !== source) return;
    setWant(null);
    beginRef.current(0);
  }, [want, source]);
  const playWith = (s: PlaySource) => {
    // In the tap itself: a phone lets the sound start later only so.
    if (isFile(s)) primePlayer();
    unlockAudio();
    pick(s);
    setWant(s);
  };

  const silentFollow = React.useMemo(() => (timeline && tempo ? { timeline, playhead: tempo, offset: 0 } : null), [timeline, tempo]);
  return {
    phase,
    sources: own,
    source,
    pick,
    playWith,
    online,
    follow,
    timeline,
    barNow,
    clock: () => {
      if (fileMode) return { at: mine ? (playerClock()?.position ?? player.rest) : 0, of: mine ? player.duration : 0 };
      if (!timeline || !bpm) return { at: 0, of: 0 };
      const starts = barStarts(timeline, bpm);
      const of = starts[starts.length - 1] / 1000;
      const bar = barNow();
      const at = tempo?.on && !run ? Math.max(starts[tempo.bar] ?? 0, (starts[tempo.bar] ?? 0) + nowMs() - tempo.startAt) : (starts[bar] ?? 0);
      return { at: Math.min(of, at / 1000), of };
    },
    count: run?.count ?? null,
    countBpm: saidBpm(run?.count.bpm ?? countAt(0).bpm, songBpm),
    noTempo: !songBpm && !outsideMode && firstBarBpm({ ...countSong, bpm: null }, { marks: true }) == null,
    countFile: countFile(),
    canCount: countFlag && !outsideMode && (!fileMode || !!bpm),
    bars,
    split: split && source === 'track',
    // The count stays as it is: only where the click goes changes.
    stereo: onStereo && (() => {
      if (source === 'track') setTrackBars(trackBars ?? ownBars);
      onStereo();
    }),
    stereoNext: mine && player.otherwise && (phase === 'playing' || phase === 'counting' || phase === 'paused'),
    setBars: (n) => (source === 'track' ? setTrackBars(n) : setPracticeCountIn({ bars: n })),
    press: () => tap('play', phase === 'playing' || phase === 'counting' || phase === 'loading' ? pause : () => begin(phase === 'paused' ? barNow() : 0)),
    stop: () => tap('stop', stop),
    toBar,
    toSecond: (s) => {
      if (!fileMode || !mine) return;
      if (phase !== 'playing') setParked(true);
      seekTo(s);
    },
    from: (at) => {
      const ctx = follow.ctx;
      if (!on || outsideMode || !ctx || !bpm) return null;
      const near = phase === 'stopped' ? 0 : barNow();
      let bar: number | null = null;
      if (at.line) bar = barForLine(ctx, at.line, near);
      if (bar == null && at.section != null) bar = barForSection(ctx, { lyric: at.section }, near);
      else if (bar == null && at.cell && ctx.timeline.source === 'chart') {
        const [s, b, n] = at.cell.split(':').map(Number);
        bar = barForCell(ctx, s, b, near, n);
      } else if (bar == null && at.cell?.startsWith('@')) {
        // A score on a song with no chart: the bar by its place.
        const i = Number(at.cell.slice(1));
        bar = i < ctx.timeline.bars.length ? i : null;
      }
      if (bar == null) return null;
      const to = bar;
      return { place: barPlace(ctx.timeline, to), go: () => playBar(to) };
    },
    playBar,
    playFile: (which) => {
      if (fileMode && (!which || which === source || !own.includes(which))) return tap('play', phase === 'playing' || phase === 'counting' || phase === 'loading' ? pause : () => begin(phase === 'paused' ? barNow() : 0));
      const s = which && own.includes(which) ? which : own.find(isFile);
      if (s) playWith(s);
    },
    outside,
    error: fileMode && phase === 'error' ? { text: player.error, link: player.link, retry: player.retry, other: player.other ?? undefined } : null,
    previous: fileMode && mine ? player.previous : null,
    layer: (
      <>
        {silentOn && click?.on && typeof document !== 'undefined'
          ? // Over the page, never taking a tap.
            createPortal(<StageClickFrame state={click} offset={0} accent={FOLLOW_ACCENT} zIndex={160} width={10} follow={silentFollow} />, document.body)
          : null}
        {TrackStatusLine && fileMode && (
          <React.Suspense fallback={null}>
            <TrackStatusLine />
          </React.Suspense>
        )}
      </>
    ),
  };
}
