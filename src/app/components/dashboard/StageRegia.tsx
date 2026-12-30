import { RegiaMixNotice } from './RegiaMixNotice';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ChevronRight, Loader2, Maximize, Play, Power, RotateCw, Search, Square, Volume2, X } from '@/app/components/icons';
import { haptic } from '@/lib/haptics';
import { previousRecordingText } from '@/app/components/ui/PreviousRecording';
import { cn } from '@/app/components/ui/utils';
import { SongWords } from '@/app/components/strong/SongRows';
import { useT } from '@/lib/i18n';
import { formatClock, regiaPosition } from '@/lib/stageRegia';
import { nowMs } from '@/lib/stageClick';
import { getSongs } from '@/lib/services/songs';
import { useSystemBack } from '@/lib/backStack';
import type { PlayFailure, SongAudio, StageRegia } from '@/app/components/event/useStageRegia';
import { audioReasonText } from '@/app/components/event/audioReason';
import { useMediaQuery } from '@/app/hooks/useMediaQuery';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { QuietLiveRow, useQuietReminder, useQuietSays } from './QuietLive';
import { intoMixer } from '@/lib/quietLive';
import { NoMatch } from '@/app/components/ui/EmptyState';
import { OPTIONS_ROW, OptionsSwitch, OptionsWords } from './StageV2';
import { useNoStrayTaps } from './useNoStrayTaps';
import { useLockOk } from '@/lib/liveLockLayer';

/**
 * Stage manager mode ("Regia") in Stage mode. The Regia's bar (an admin's
 * device wired to the mixer: play, pause, hold to stop, a song off the
 * setlist) and the musicians' "Now playing" strip.
 * See useStageRegia and docs/plans/stage-manager-mode.md.
 */

const MONO: React.CSSProperties = { fontFamily: 'var(--font-mono)' };
/** Stop needs a hold this long (no song cut off by a stray tap on stage). */
const HOLD_MS = 700;

/** Re-renders every `ms` while `on` (a running clock on screen). */
const useTick = (on: boolean, ms = 500) => {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!on) return;
    const id = window.setInterval(() => setN((n) => n + 1), ms);
    return () => window.clearInterval(id);
  }, [on, ms]);
};

/** Where the recording is: the time, the line, how long it is. */
export const TrackTime: React.FC<{ positionMs: number; durationMs: number | null; length?: string | null; accent: string; className?: string }> = ({ positionMs, durationMs, length, accent, className }) => (
  <div data-track-time className={cn('flex items-center gap-3 shrink-0 bw-label-xs text-white/70', className)} style={MONO}>
    <span className="shrink-0">{formatClock(positionMs)}</span>
    <span aria-hidden className="flex-1 h-1 rounded-full bg-white/15 overflow-hidden">
      <span className="block h-full rounded-full" style={{ width: `${durationMs ? Math.min(100, (positionMs / durationMs) * 100) : 0}%`, backgroundColor: accent }} />
    </span>
    <span className="shrink-0">{durationMs ? formatClock(durationMs) : length ?? '–'}</span>
  </div>
);

const BACK_MS = 2000;
/** …and how long a tap on what must be held is answered. */
const TOLD_MS = 2000;
/** The sound is back: for a moment the big button only says so, and Pause and Stop stay where they were. */
export function useJustBack(regia: Pick<StageRegia, 'silenced' | 'status'>): boolean {
  const silent = !!regia.silenced;
  const [was, setWas] = useState(silent);
  const [back, setBack] = useState(false);
  if (was !== silent) {
    setWas(silent);
    setBack(was && regia.status === 'playing');
  }
  useEffect(() => {
    if (!back) return;
    const id = window.setTimeout(() => setBack(false), BACK_MS);
    return () => window.clearTimeout(id);
  }, [back]);
  return back && !silent && regia.status === 'playing';
}
/**
 * A button that acts only once held down for HOLD_MS, by a finger or a key: a tap, or a pedal's Space, is harmless. A click
 * with no press behind it (`detail` 0: a screen reader's, Voice Control's, Switch Control's) acts; some of those
 * press as a finger does, so what is held here has a way with a tap too (Stop: in Options).
 */
export const HoldButton: React.FC<{
  label: string;
  hint?: string;
  onHold: () => void;
  /** Now a tap is enough. */
  tap?: boolean;
  /** A press too short to act says how it works: `hint`, for a moment, in the button itself (never over the song's words). */
  tells?: boolean;
  /** The room those words take (default: two lines, on one where the bar is wide). */
  toldClassName?: string;
  /** The words are over the button and what is on its left, for the moment: nothing moves, whatever they are as wide as. (A phone in large text: the button takes what they need.) Its class says the color and the shape. */
  still?: string;
  'data-count-stop'?: string;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
  /** The hold's progress fill (default: light, for dark buttons). */
  fillClassName?: string;
}> = ({
  label,
  hint,
  onHold,
  disabled,
  children,
  className,
  fillClassName,
  tap,
  tells,
  toldClassName = '-mx-1.5 w-[8.9em] @min-[440px]:mx-0 @min-[440px]:w-auto',
  still,
  'data-count-stop': countStop,
}) => {
  const timer = useRef<number | undefined>(undefined);
  /** When a finger or a mouse last pressed it: some browsers give the click of a tap `detail` 0 too. */
  const pressed = useRef(-Infinity);
  /** What holds it now (this finger, this key), and since when by its own event: on a busy phone the lift comes before the timer has its turn. */
  const held = useRef<{ by: number | string; at: number } | null>(null);
  const changed = useRef(-Infinity);
  const [holding, setHolding] = useState(false);
  const [told, setTold] = useState(false);
  const cancel = () => {
    window.clearTimeout(timer.current);
    held.current = null;
    setHolding(false);
  };
  useEffect(() => {
    // Not under a finger: a browser takes what goes away from under it for the finger leaving, and the hold would be lost.
    if (!told || holding) return;
    const id = window.setTimeout(() => setTold(false), TOLD_MS);
    return () => window.clearTimeout(id);
  }, [told, holding]);
  // What it holds for has changed under the finger, or it is off now.
  useEffect(
    () => () => {
      cancel();
      setTold(false);
      changed.current = performance.now();
    },
    [label, disabled],
  );
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const act = () => {
    cancel();
    setTold(false);
    haptic.medium();
    onHold();
  };
  const start = (by: number | string, at: number) => {
    // (Two at once, a finger and a key: one hold.)
    window.clearTimeout(timer.current);
    held.current = null;
    if (disabled || tap) return;
    held.current = { by, at: Math.max(at, changed.current) };
    setHolding(true);
    timer.current = window.setTimeout(act, HOLD_MS);
  };
  const lift = (by: number | string, at: number) => {
    const h = held.current;
    if (h && h.by === by && at - h.at >= HOLD_MS && !disabled && !tap) return act();
    if (h && h.by === by && tells) setTold(true);
    cancel();
  };
  const fill = (
    <span
      aria-hidden
      className={cn('absolute inset-y-0 left-0 pointer-events-none', fillClassName ?? 'bg-white/25')}
      style={{ width: holding ? '100%' : '0%', transition: holding ? `width ${HOLD_MS}ms linear` : 'none' }}
    />
  );
  return (
    <button
      type="button"
      disabled={disabled}
      data-count-stop={countStop}
      aria-label={hint ? `${label} · ${hint}` : label}
      title={hint}
      onClick={(e) => {
        if (!tap && (e.detail !== 0 || performance.now() - pressed.current < HOLD_MS)) return;
        act();
      }}
      onPointerDown={(e) => {
        pressed.current = performance.now();
        start(e.pointerId, e.nativeEvent.timeStamp);
      }}
      onPointerUp={(e) => {
        pressed.current = performance.now();
        lift(e.pointerId, e.nativeEvent.timeStamp);
      }}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onBlur={cancel}
      // (Neither ends in a click of the browser's: that would act at once, and again for a key still held, as the one
      // that pressed Play when the focus came here. Where a tap is enough, a new press is the click.)
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        if (e.repeat) return;
        if (tap) e.currentTarget.click();
        else start(e.key, e.nativeEvent.timeStamp);
      }}
      onKeyUp={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        lift(e.key, e.nativeEvent.timeStamp);
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={cn('relative overflow-hidden touch-none', className, still && told && 'overflow-visible z-10 @max-[440px]:[.bw-large-text_&]:overflow-hidden @max-[440px]:[.bw-large-text_&]:z-auto')}
    >
      <span className={cn('contents', still && told && 'hidden @max-[440px]:[.bw-large-text_&]:contents')}>{fill}</span>
      <span className={cn('relative flex items-center justify-center gap-2', still && told && 'static @max-[440px]:[.bw-large-text_&]:relative')}>
        {told ? (
          // Two lines in every language.
          <>
            {still && <span aria-hidden className="flex items-center gap-2 invisible @max-[440px]:[.bw-large-text_&]:hidden">{children}</span>}
            {still ? (
              <span className={cn('absolute overflow-hidden inset-y-0 right-0 min-w-full w-max max-w-[146px] [.bw-large-text_&]:max-w-none shadow-[-8px_0_0_#000] px-3 flex items-center justify-center @max-[440px]:[.bw-large-text_&]:static @max-[440px]:[.bw-large-text_&]:overflow-visible @max-[440px]:[.bw-large-text_&]:w-auto @max-[440px]:[.bw-large-text_&]:shadow-none @max-[440px]:[.bw-large-text_&]:px-0 @max-[440px]:[.bw-large-text_&]:bg-transparent', still)}>
                {/* Over the button's own, so it fills here too. (A phone in large text: they are in the button, and its own is seen.) */}
                <span className="contents @max-[440px]:[.bw-large-text_&]:hidden">{fill}</span>
                <span data-told className={cn('relative bw-label-xs text-center text-balance [overflow-wrap:anywhere]', '[.bw-large-text_&]:max-w-[10.2em] @max-[440px]:[.bw-large-text_&]:-mx-1.5 @max-[440px]:[.bw-large-text_&]:w-[8.9em]')} style={MONO}>{hint}</span>
              </span>
            ) : (
              <span data-told className={cn('bw-label-xs text-center text-balance', toldClassName)} style={MONO}>{hint}</span>
            )}
          </>
        ) : (
          children
        )}
      </span>
    </button>
  );
};

/** Full screen beside Turn off: on a phone, while that one says how it works, it gives it its place, so the card's words don't move (large text has its room already). */
const LEAVES_ROOM = '@max-[340px]:[[data-regia-head]:has([data-told])>&]:hidden [.bw-large-text_&]:[[data-regia-head]:has([data-told])>&]:flex';

/**
 * Turn off, beside the stage manager's full screen. While a song plays to the mixer it must be
 * held, like Stop (12-20 feedback, case 242: one tap by mistake, 12 px from Full screen, cut the
 * song mid-set); stopped, paused or loading, one tap is enough.
 */
const RegiaTurnOff: React.FC<{ regia: StageRegia }> = ({ regia }) => {
  const t = useT();
  // A phone: its icon, the words for screen readers, so the card's name and what it says are never cut.
  const shape = 'min-h-11 px-3 rounded-full bw-label-xs whitespace-nowrap shrink-0 @max-[340px]:w-11 @max-[340px]:px-0 [.bw-large-text_&]:w-11 [.bw-large-text_&]:px-0';
  const grows = '@max-[340px]:has-[[data-told]]:w-auto @max-[340px]:has-[[data-told]]:px-3 [.bw-large-text_&]:has-[[data-told]]:w-auto [.bw-large-text_&]:has-[[data-told]]:px-1';
  const says = (words: string) => (
    <>
      <Power className="w-5 h-5 hidden @max-[340px]:block [.bw-large-text_&]:block" aria-hidden />
      <span className="@max-[340px]:sr-only [.bw-large-text_&]:sr-only">{words}</span>
    </>
  );
  if (regia.status === 'playing')
    return (
      <HoldButton
        label={t('Turn off')}
        hint={t('Hold to turn off')}
        onHold={() => regia.turnOff()}
        className={cn(shape, grows, 'bg-white/10 text-white')}
        // The icon says it for a moment, in two lines; where the words are already there, nothing moves.
        tells
        toldClassName="@max-[340px]:w-[10em] @max-[340px]:-mx-1.5 @max-[340px]:whitespace-normal [.bw-large-text_&]:w-[10em] [.bw-large-text_&]:whitespace-normal [.bw-large-text_&]:[font-size:calc(12px*min(1,1.3/var(--bw-text-scale)))]"
      >
        {says(t('Hold to turn off'))}
      </HoldButton>
    );
  return (
    <button
      type="button"
      onClick={() => {
        haptic.tap();
        regia.turnOff();
      }}
      aria-label={t('Turn off')}
      className={cn(shape, 'flex items-center justify-center border border-white/30 text-white/80')}
    >
      {says(t('Turn off'))}
    </button>
  );
};

/** "Audio ready 10/10", or how far the download is. */
export const regiaReady = (regia: StageRegia, t: ReturnType<typeof useT>): string => {
  const { readiness, downloading, failed } = regia;
  return regia.checking
    ? t('Checking the audio…')
    : downloading
      ? t('Downloading {done}/{total} · {pct}%', { done: Math.min(downloading.total, downloading.done + 1), total: downloading.total, pct: Math.round(downloading.progress * 100) })
      : readiness.withAudio === 0
        ? t('No song in this setlist has audio')
        : readiness.missing > 0 && failed.length === 0
          ? t('Audio ready {ready}/{total} · {missing} need internet', { ready: readiness.ready, total: readiness.withAudio, missing: readiness.missing })
          : regia.tracksDontFit
            ? t('Audio ready {ready}/{total} · not all tracks fit at once', { ready: readiness.ready, total: readiness.withAudio })
            : t('Audio ready {ready}/{total}', { ready: readiness.ready, total: readiness.withAudio });
};

interface BarProps {
  regia: StageRegia;
  /** The setlist in its live order (titles for the "next" button, which songs have audio). */
  songs: { id?: string; title: string; audio?: string | null }[];
  currentIndex: number;
  /** Opens the stage manager's full screen (StageRegiaFull). */
  onFullScreen?: () => void;
  /** The show is under way: nothing in the card gives its room back until the next song. */
  started?: boolean;
  /** The step to silence the device, among the messages (a small screen, where its own row took a song's place). */
  quiet?: boolean;
  accent: string;
  className?: string;
}

type CardSong = { id?: string; title: string; audio?: string | null };

/** The song the card is on, and whether it can play here. */
function cardSong(regia: StageRegia, songs: readonly CardSong[], currentIndex: number) {
  const loadedIndex = songs.findIndex((s) => s.id === regia.loadedId);
  const shown = songs[loadedIndex >= 0 ? loadedIndex : currentIndex] as CardSong | undefined;
  const playing = regia.status === 'playing';
  // No audio, or its link already failed (and it isn't on the device).
  const shownAudio = shown?.audio ? regia.audio[shown.audio] : undefined;
  const shownFailed = !!shown?.audio && shownAudio?.state === 'failed' && !regia.cached.has(shown.audio) ? shownAudio.reason : null;
  const loadFailed = regia.error?.kind === 'load' && regia.loadedId === shown?.id;
  const cantPlay = !!shown && !playing && (!shown.audio || !!shownFailed || loadFailed);
  return { shown, playing, shownFailed, cantPlay };
}

/** What a setlist row says about its song's audio, before the artist: only when there is something to know. */
export const rowSays = (regia: StageRegia, song: { title: string; audio?: string | null }, t: ReturnType<typeof useT>): string | null => {
  if (!song.audio) return t('No audio');
  if (regia.cached.has(song.audio)) return null;
  const a = regia.audio[song.audio];
  return a?.state === 'downloading'
    ? a.progress != null ? t('Downloading · {pct}%', { pct: Math.round(a.progress * 100) }) : t('Downloading…')
    : a?.state === 'queued'
      ? t('Waiting to download')
      : null;
};

/** Why a row's song can't play here; null when it can (also when its file is on the device all the same). */
export const rowFailure = (regia: StageRegia, song: { title: string; audio?: string | null }): { title: string; reason: PlayFailure } | null => {
  const a = song.audio && !regia.cached.has(song.audio) ? regia.audio[song.audio] : undefined;
  return a?.state === 'failed' ? { title: song.title, reason: a.reason } : null;
};

/** What the stage manager's screens have to say. `short`: for a small screen, the rest one tap away. */
export interface RegiaSays {
  /** Two or three words, for a small phone at large text (else `short`). */
  brief?: string;
  short: string;
  full: string;
  /** Something to do about it: the warning sign, and said as it comes. */
  alert?: boolean;
  /** Said as it comes, with nothing wrong. */
  status?: boolean;
  /** In the sheet, with its own buttons. */
  row?: React.ReactNode;
}

export const outputSays = (warning: NonNullable<StageRegia['outputWarning']>, t: ReturnType<typeof useT>): RegiaSays =>
  warning === 'speaker'
    ? { alert: true, brief: t('Plug in the mixer'), short: t('Sound from this device. Plug in the mixer.'), full: t('The sound is coming from this device’s speaker. Plug in the cable to the mixer.') }
    : { alert: true, brief: t('Use a cable'), short: t('Bluetooth sound is late. Use a cable.'), full: t('The sound goes over Bluetooth: it arrives late and can drop out. Use a cable to the mixer.') };

/** The song plays for the band and this device is silent: a call, another app, the cable. "Back in sync" is the button beside it; `weak`: why it can't. */
export const silencedSays = (t: ReturnType<typeof useT>, weak = false): RegiaSays =>
  weak
    ? {
        alert: true,
        brief: t('Weak signal'),
        short: t('Signal too weak for the track.'),
        full: t('The signal is too weak: the track can’t catch up with the song. Try again in a moment, or once the song is on this device.'),
      }
    : {
        alert: true,
        brief: t('No sound'),
        short: t('No sound here. The song goes on.'),
        full: t('No sound here: maybe a call, the cable or a weak signal. The song goes on for the band.'),
      };

/** A phone, or the Duo closed, held either way. */
export const SMALL_STAGE = '(max-width: 599px), (max-height: 520px)';
/** Where the card says it in short words: those, and the Duo half open either way (the setlist is under the card). */
export function useSmallCard(): boolean {
  const small = useMediaQuery('(max-width: 599px), (max-height: 700px)');
  return useLaptopPose() || small;
}

/**
 * The messages, always whole: every one where there is room; on a small screen the first `lines`, in short
 * words, and a tap opens them all. Never in lime: lime is what to press.
 */
export const RegiaMessages: React.FC<{ says: RegiaSays[]; small: boolean; /** In two or three words. */ brief?: boolean; lines?: number; onOpen: () => void; accent: string }> = ({ says, small, brief, lines = 1, onOpen, accent }) => {
  const t = useT();
  const shown = small ? says.slice(0, lines) : says;
  const more = says.length - shown.length;
  return (
    <>
      {shown.map((m) => {
        const words = (
          <>
            {m.alert && <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden />}
            <span className="flex-1 min-w-0 [overflow-wrap:anywhere]">{brief ? m.brief ?? m.short : small ? m.short : m.full}</span>
            {/* How many more are behind the tap. */}
            {more > 0 && m === shown[shown.length - 1] && (
              <span className="shrink-0 text-white">
                {' '}
                <span aria-hidden className="bw-label-xs" style={MONO}>+{more}</span>
                <span className="sr-only">{t('+{n} more', { n: more })}</span>
              </span>
            )}
          </>
        );
        const look = cn('w-full flex items-center gap-2 bw-body-sm text-left', m.alert ? 'text-white' : 'text-white/70');
        return (
          <div key={m.full} role={m.alert ? 'alert' : m.status ? 'status' : undefined} data-regia-says className="shrink-0 min-w-0">
            {small && (brief || m.short !== m.full || m.row || says.length > shown.length) ? (
              // 28 px to see, 44 to touch: the setlist's rows need the room.
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => {
                  haptic.tap();
                  onOpen();
                }}
                className={cn(look, "relative min-h-7 before:absolute before:-inset-y-2 before:inset-x-0 before:content-['']")}
              >
                {words}
                <ChevronRight className="w-4 h-4 shrink-0" aria-hidden />
              </button>
            ) : (
              <p className={look}>{words}</p>
            )}
          </div>
        );
      })}
    </>
  );
};

/** Options, while something plays: Stop with a tap, for who can't hold a button. */
export const StopRow: React.FC<{ forAll: boolean; press: () => void }> = ({ forAll, press }) => {
  const t = useT();
  return (
    <button
      type="button"
      onClick={() => {
        haptic.medium();
        press();
      }}
      className={OPTIONS_ROW}
    >
      <OptionsWords name={forAll ? t('Stop the song for everyone') : t('Stop')} />
      <Square className="w-5 h-5 shrink-0" aria-hidden />
    </button>
  );
};

/**
 * The stage manager's rows in Options, on: Turn off, and from its own screen the rarer things (a song asked for from
 * the floor, the recording with no count-in); from Live the way back to that screen (release gate 2: Options had no
 * Regia entry while it was on, so Exit Live was the only way out).
 */
export const RegiaOptionsEntry: React.FC<{ regia: StageRegia; onFullScreen?: () => void; onAddSong?: () => void; onPlayNow?: () => void; /** Something plays: Stop with a tap, for who can't hold a button. */ stop?: { forAll: boolean; press: () => void } }> = ({ regia, onFullScreen, onAddSong, onPlayNow, stop }) => {
  const t = useT();
  if (!regia.available || !regia.on) return null;
  const go = (name: string, says: string | null, press: () => void, spoken?: string) => (
    <button
      type="button"
      onClick={() => {
        haptic.tap();
        press();
      }}
      aria-label={spoken}
      className={OPTIONS_ROW}
    >
      <OptionsWords name={name} says={says} />
      <ChevronRight className="w-5 h-5 shrink-0 text-white/60" aria-hidden />
    </button>
  );
  return (
    <>
      <div className={OPTIONS_ROW}>
        <OptionsWords name={t('Playback')} says={regiaReady(regia, t)} />
        <RegiaTurnOff regia={regia} />
      </div>
      {stop && <StopRow {...stop} />}
      {onFullScreen && go(t('Playback, full screen'), null, onFullScreen)}
      {onPlayNow && go(t('Play without the count-in'), t('The recording starts at once, for everyone'), onPlayNow)}
      {onAddSong && go(t('Play a song not in the setlist'), null, onAddSong)}
    </>
  );
};

/**
 * Who plays the band's audio and doesn't lead it: the switch that in Live is the bar's main button, which here is
 * Play. In Options, on both screens; on their own, the bar says Follow, as for anyone.
 */
export const RegiaFollowRow: React.FC<{ on: boolean; leaderName?: string | null; onChange: (on: boolean) => void; accent: string }> = ({ on, leaderName, onChange, accent }) => {
  const t = useT();
  return (
    <OptionsSwitch
      on={on}
      onChange={() => {
        haptic.tap();
        onChange(!on);
      }}
      label={on ? t('Following the leader. Tap to stay on your own') : t('Follow the leader again')}
      name={on ? t('Following') : t('Follow')}
      says={on ? (leaderName ? t('{name} leads', { name: leaderName }) : t('The leader leads')) : t('Back to the band')}
      accent={accent}
    />
  );
};

/** The admin's Regia: off (turn it on), or on (the player). */
/**
 * The Stage manager card's head, pinned atop a column that scrolls the card away with the song
 * (a phone or the closed Duo on its side): Turn off, its full screen and a way back to the card
 * (warnings, errors, Play/Stop) stay one tap away while the follow scroll runs, and after Stop
 * (release gate 3, D7-follow). It takes no room in the column: shown only while the card is out
 * of view, over what scrolls under it. A `.sticky` box, so the follow scroll keeps the sung line
 * below it (StageFollow's pinnedCover).
 */
export const RegiaPinned: React.FC<{
  regia: StageRegia;
  title: string | null;
  onShowCard: () => void;
  onFullScreen?: () => void;
  accent: string;
}> = ({ regia, title, onShowCard, onFullScreen, accent }) => {
  const t = useT();
  // Something on the card wants reading: the speaker warning, a song that can't play, a failed download.
  const warn = !!regia.mix || regia.silenced || !!regia.outputWarning || !!regia.error || !!regia.previousHeld || regia.failed.length > 0;
  return (
    <div
      data-regia-pinned
      data-regia-head
      className="@container sticky top-0 z-20 h-14 shrink-0 flex items-center gap-2 bg-black border-b px-1"
      // Its own height, given back: the column's content doesn't move when it shows (4 px: the column's gap).
      style={{ marginBottom: 'calc(-3.5rem - 4px)', borderColor: accent }}
    >
      <button
        type="button"
        onClick={() => {
          haptic.tap();
          onShowCard();
        }}
        aria-label={t('Playback')}
        className="flex-1 min-w-0 min-h-11 flex items-center gap-2 text-left"
      >
        {warn ? (
          <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden />
        ) : (
          <Volume2 className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden />
        )}
        {regia.silenced ? (
          // What is wrong, whole; the bar's one lime button brings the sound back.
          <span role="alert" className="flex-1 min-w-0 bw-body-sm leading-tight text-white">
            {silencedSays(t, regia.comeback === 'weak').short}
          </span>
        ) : (
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="bw-label-xs text-white truncate">{t('Playback')}</span>
            <span className="flex items-baseline gap-1.5 min-w-0 bw-body-sm text-white/70" style={MONO}>
              {title && <span className="truncate min-w-0">{title}</span>}
              <span className="shrink-0">{formatClock(regia.positionMs)}</span>
            </span>
          </span>
        )}
      </button>
      {onFullScreen && !regia.silenced && (
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            onFullScreen();
          }}
          aria-label={t('Playback, full screen')}
          title={t('Playback, full screen')}
          className={cn('w-11 h-11 flex items-center justify-center rounded-full border border-white/30 text-white shrink-0', LEAVES_ROOM)}
        >
          <Maximize className="w-5 h-5" aria-hidden />
        </button>
      )}
      {!regia.silenced && <RegiaTurnOff regia={regia} />}
    </div>
  );
};

export const RegiaBar: React.FC<BarProps> = ({ regia, songs, currentIndex, onFullScreen, accent, started = false, quiet = false, className }) => {
  const t = useT();
  const [asking, setAsking] = useState(false);
  const [showFailed, setShowFailed] = useState(false);
  const [saysOpen, setSaysOpen] = useState(false);
  const small = useSmallCard();
  const short = useMediaQuery('(max-height: 740px)');
  const laptop = useLaptopPose();
  const tight = short || laptop;
  const playing = regia.status === 'playing';
  const remind = useQuietReminder(regia, started || playing);
  const quietSays = useQuietSays({ mixer: regia.on && intoMixer(regia.output), started });
  // What was said keeps its room while the show runs, until the next song: nothing under the card moves.
  const saysRef = useRef<HTMLDivElement>(null);
  const room = useRef<{ song: string | null; px: number }>({ song: null, px: 0 });
  const song = cardSong(regia, songs, currentIndex).shown?.id ?? null;
  const busy = started || playing;
  const roomPx = busy && room.current.song === song ? room.current.px : 0;
  useLayoutEffect(() => {
    const px = saysRef.current?.offsetHeight ?? 0;
    room.current = { song, px: busy && room.current.song === song ? Math.max(room.current.px, px) : px };
  });

  if (!regia.available) return null;

  if (regia.lostTo !== null && !regia.on) {
    return (
      <div className={cn('flex items-center justify-between gap-3 shrink-0 rounded-[16px] border border-white/25 px-4 py-2', className)} role="status">
        <span className="bw-body-sm text-white/80 min-w-0">
          {regia.lostTo ? t('{name} is running playback now. Your audio stopped.', { name: regia.lostTo }) : t('Someone else is running playback now. Your audio stopped.')}
        </span>
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            regia.dismissLost();
          }}
          aria-label={t('Close')}
          className="w-11 h-11 flex items-center justify-center rounded-full border border-white/30 shrink-0"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    );
  }

  if (!regia.on) {
    if (asking && regia.heldBy !== null) {
      return (
        <div className={cn('flex flex-col gap-2 shrink-0 rounded-[16px] border border-white/25 px-4 py-3', className)} role="alertdialog" aria-label={t('Take over playback')}>
          <p className="bw-body-sm text-white">
            {regia.heldBy ? t('{name} is running playback. Take over? Their audio stops.', { name: regia.heldBy }) : t('Playback is on another device. Take over? Its audio stops.')}
          </p>
          <span className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                haptic.medium();
                setAsking(false);
                regia.turnOn();
              }}
              className="min-h-11 px-4 rounded-full text-black bw-label-sm"
              style={{ backgroundColor: accent }}
            >
              {t('Take over')}
            </button>
            <button type="button" onClick={() => setAsking(false)} className="min-h-11 px-4 rounded-full border border-white/40 text-white bw-label-sm">
              {t('Cancel')}
            </button>
          </span>
        </div>
      );
    }
    return (
      <button
        type="button"
        onClick={() => {
          haptic.tap();
          if (regia.heldBy !== null) setAsking(true);
          else regia.turnOn();
        }}
        aria-label={t('Playback: run the tracks from here')}
        className={cn(OPTIONS_ROW, className)}
      >
        <OptionsWords
          name={t('Playback')}
          says={regia.heldBy !== null ? (regia.heldBy ? t('{name} is running it', { name: regia.heldBy }) : t('Running on another device')) : t('Play the band’s audio from this device, by cable to the mixer')}
        />
        <ChevronRight className="w-5 h-5 shrink-0 text-white/60" aria-hidden />
      </button>
    );
  }

  const { shown, shownFailed, cantPlay } = cardSong(regia, songs, currentIndex);
  const loading = regia.status === 'loading';
  const { downloading, failed } = regia;
  const pct = downloading ? Math.round(downloading.progress * 100) : 0;
  const statusText = regiaReady(regia, t);

  // A song just picked that wasn't added.
  const pick = regia.error?.kind === 'insert' ? t('The song couldn’t be added to the setlist.') : regia.error?.kind === 'changed' ? t('The setlist changed meanwhile. Pick the song again.') : null;
  // What the card says about the song shown (after Play, or before it when it is already known).
  const notice =
      regia.error?.kind === 'load'
        ? `${t('“{title}” can’t be played.', { title: regia.error.title })} ${audioReasonText(regia.error.reason, t)}`
        : regia.error?.kind === 'no-audio' || (cantPlay && !shown?.audio)
          ? t('“{title}” has no audio: the band plays it live.', { title: regia.error?.kind === 'no-audio' ? regia.error.title : shown!.title })
          : cantPlay && shownFailed
            ? `${t('“{title}” can’t be played.', { title: shown!.title })} ${audioReasonText(shownFailed, t)}`
            : null;
  const previous = !notice && !pick && regia.loadedId === shown?.id ? regia.previous : null;
  // Ready, not started with the count: said in full, with its own button (Play is the band's).
  const held = !!previous && !!regia.previousHeld;
  const failure = notice
    ? {
        alert: true,
        full: notice,
        short:
          regia.error?.kind === 'load' || (regia.error?.kind !== 'no-audio' && shownFailed)
            ? t('“{title}” can’t be played.', { title: regia.error?.kind === 'load' ? regia.error.title : shown!.title })
            : notice,
      }
    : null;
  const silence = quiet && small ? quietSays : null;
  const outputName = regia.output && !regia.outputWarning ? t('Output: {name}', { name: regia.output.name || outputKindLabel(regia.output.kind, t) }) : null;
  // First what hurts most on stage: a song sounding from the wrong place, one that can't play, then the rest.
  const outWarning = regia.outputWarning ? [outputSays(regia.outputWarning, t)] : [];
  const sounding = playing || loading;
  const says: RegiaSays[] = [
    ...(sounding ? outWarning : []),
    ...(failure ? [failure] : []),
    ...(sounding ? [] : outWarning),
    ...(pick ? [{ alert: true, full: pick, short: pick }] : []),
    ...(silence ? [{ ...silence, row: <QuietLiveRow regia={regia} started={started} /> }] : []),
    ...(regia.tracksDontFit
      ? [{ full: t('This device can’t hold every track at once. The rest are made as the gig goes on: if one isn’t ready, Play waits, or you play it as it is.'), short: t('Tracks are made as the gig goes on') }]
      : []),
    // On a small screen its row says it, and opens it.
    ...(held && !small ? [{ status: true, full: previousRecordingText(previous!, t, true), short: '' }] : []),
    ...(outputName
      ? [remind
          ? { full: `${outputName} · ${t('Turn on Do Not Disturb: notifications come out of the PA too.')}`, short: t('Turn on Do Not Disturb') }
          : { full: outputName, short: outputName }]
      : []),
  ];
  // Held, on a small screen: its row is what matters, after what there is to do (a warning, silencing the device).
  const lines = tight || held ? 1 : 2;
  const shownSays = held && small ? says.filter((m) => m.alert || m.row) : says;
  const songSaid = small && tight && !!failure && shownSays[0] === failure && cantPlay && regia.status !== 'paused';
  const listOpen = showFailed && !downloading && failed.length > 0;

  return (
    <>
      <section
        aria-label={t('Playback')}
        data-regia-card
        // Never squeezed: no min-h-0 / overflow-hidden here (it was once down to its label alone, release
        // gate 2, D7), and nothing in it scrolls: a message is whole, in short words on a small screen.
        // The Duo closed, a phone in landscape: tighter, the setlist's rows need the room.
        className={cn('@container flex flex-col rounded-[20px] bg-[#0E0E0E] px-4', tight ? 'gap-1 py-2' : 'gap-2 py-3', className)}
      >
        {/* Label and status share the Turn off button's height (the setlist below keeps its room on short screens). */}
        <div data-regia-head className="flex items-center gap-3 @max-[340px]:gap-2 min-w-0 shrink-0">
          <Volume2 className="w-4 h-4 shrink-0 @max-[340px]:hidden" style={{ color: accent }} aria-hidden />
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="bw-label-xs text-white [overflow-wrap:anywhere]">{t('Playback')}</span>
            {/* On a short phone what is missing says it in this line's place: a second one took a song's place. */}
            <span className={cn('flex items-center gap-1.5 min-w-0', !downloading && failed.length > 0 && small && tight && 'sr-only')}>
              {downloading && <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin text-white/70" aria-hidden />}
              <span className="bw-body-sm text-white/70 min-w-0 [overflow-wrap:anywhere]" role="status">
                {statusText}
              </span>
            </span>
            {!downloading && failed.length > 0 && (
              // Its own line (only when something failed): the status above never gets cut. The list opens in a sheet.
              <button
                type="button"
                onClick={() => {
                  haptic.tap();
                  setShowFailed((v) => !v);
                }}
                aria-haspopup="dialog"
                aria-label={failed.length === 1 ? t('1 song can’t be downloaded') : t('{n} songs can’t be downloaded', { n: failed.length })}
                className="self-start flex items-center gap-1 min-h-11 -my-2.5 text-white bw-body-sm max-w-full"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden />
                <span className="underline underline-offset-2 truncate">{failed.length === 1 ? t('1 not downloaded') : t('{n} not downloaded', { n: failed.length })}</span>
                <ChevronRight className="w-4 h-4 shrink-0 @max-[340px]:hidden" aria-hidden />
              </button>
            )}
            {downloading && (
              <span
                role="progressbar"
                aria-label={t('Downloading audio')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                className="block h-1 w-full mt-1 rounded-full bg-white/15 overflow-hidden"
              >
                <span className="block h-full rounded-full transition-[width] duration-300" style={{ width: `${pct}%`, backgroundColor: accent }} />
              </span>
            )}
          </span>
          {onFullScreen && (
            <button
              type="button"
              onClick={() => {
                haptic.tap();
                onFullScreen();
              }}
              aria-label={t('Playback, full screen')}
              title={t('Playback, full screen')}
              className={cn('w-11 h-11 flex items-center justify-center rounded-full border border-white/30 text-white shrink-0', LEAVES_ROOM)}
            >
              <Maximize className="w-5 h-5" aria-hidden />
            </button>
          )}
          <RegiaTurnOff regia={regia} />
        </div>
        <RegiaMixNotice regia={regia} />
        {(shownSays.length > 0 || roomPx > 0 || (regia.error?.kind === 'load' && regia.error.reason === 'slow')) && (
          <div ref={saysRef} className={cn('flex flex-col shrink-0', small ? 'gap-0.5' : 'gap-2')} style={roomPx ? { minHeight: roomPx } : undefined} data-testid="regia-messages">
            <RegiaMessages says={shownSays} small={small} lines={lines} onOpen={() => setSaysOpen(true)} accent={accent} />
            {regia.error?.kind === 'load' && regia.error.reason === 'slow' && !(small && tight) && <RegiaTryAgain regia={regia} />}
          </div>
        )}
        {/* Short, and the message above names the song that can't play: its name and an empty line aren't said again. */}
        {held && (
          // Nothing plays: its button in the place of the times and the line, so the setlist keeps its rows.
          <div className={cn('relative flex items-center gap-3 min-w-0 shrink-0', tight ? '-my-1.5' : '-my-1')}>
            {small && (
              <span role="status" className="sr-only">
                {previousRecordingText(previous!, t, true)}
              </span>
            )}
            {small ? (
              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => {
                  haptic.tap();
                  setSaysOpen(true);
                }}
                className="flex-1 min-w-0 min-h-11 flex items-center gap-2 text-left"
              >
                <span className="flex-1 min-w-0 flex flex-col">
                  <span className="bw-label-md normal-case text-white truncate">{shown?.title}</span>
                  <span className="bw-label-xs text-white/80">{t('Previous recording')}</span>
                </span>
                <ChevronRight className="w-4 h-4 shrink-0 text-white" aria-hidden />
              </button>
            ) : (
              <span className="flex-1 min-w-0 bw-label-md normal-case text-white truncate">{shown?.title}</span>
            )}
            <RegiaPlayPrevious regia={regia} />
          </div>
        )}
        <div className={cn('flex items-baseline gap-3 min-w-0 shrink-0', held && 'hidden', songSaid && 'hidden')}>
          {regia.silenced ? (
            // In the title's place: what is read under the card doesn't move.
            <span role="alert" data-regia-silenced className="flex-1 min-w-0 flex items-center gap-2 bw-body-sm text-white">
              <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden />
              <span className="min-w-0 truncate [.bw-large-text_&]:whitespace-normal @2xl:hidden">{silencedSays(t, regia.comeback === 'weak').short}</span>
              <span className="min-w-0 truncate [.bw-large-text_&]:whitespace-normal hidden @2xl:block">{silencedSays(t, regia.comeback === 'weak').full}</span>
            </span>
          ) : (
            <span className="flex-1 min-w-0 bw-body-sm text-white [overflow-wrap:anywhere]">{shown?.title ?? '–'}</span>
          )}
        </div>
        {/* Beside the line, in room it always has: the setlist and the words under the card don't move when it shows. */}
        <div className={cn('@container flex items-center gap-3 shrink-0', held && 'hidden', songSaid && 'hidden')}>
          {previous && !held && (
            <>
              <span aria-hidden className="@lg:hidden shrink-0 bw-label-xs text-white/80">
                {t('Previous recording')}
              </span>
              <span role="status" className="sr-only @lg:not-sr-only @lg:shrink-0 bw-body-sm text-white/80">
                {previousRecordingText(previous, t)}
              </span>
            </>
          )}
          <TrackTime positionMs={regia.positionMs} durationMs={regia.durationMs} accent={accent} className="flex-1 min-w-0" />
        </div>
      </section>
      {saysOpen && (says.length > 0 || held) && (
        <RegiaSheet
          says={held ? [...says, { full: previousRecordingText(previous!, t, true), short: '' }] : says}
          onRetry={regia.error?.kind === 'load' ? () => {
            setSaysOpen(false);
            void regia.tryAgain();
          } : undefined}
          onClose={() => setSaysOpen(false)}
        />
      )}
      {listOpen && (
        <RegiaSheet
          failed={failed}
          onRetry={() => {
            setShowFailed(false);
            void regia.retry();
          }}
          onClose={() => setShowFailed(false)}
        />
      )}
    </>
  );
};

/** The song's link didn't answer: asked again, it may. (The song Play was asked for: only under a message that names it.) */
export const RegiaTryAgain: React.FC<{ regia: StageRegia }> = ({ regia }) => {
  const t = useT();
  return (
    <button
      type="button"
      onClick={() => {
        haptic.medium();
        void regia.tryAgain();
      }}
      className="self-start shrink-0 min-h-11 px-4 rounded-full border border-white/30 text-white bw-label-xs"
    >
      {t('Try again')}
    </button>
  );
};

/** Only the song's previous recording is here, and the count doesn't start it: by hand, when the stage manager wants it. */
export const RegiaPlayPrevious: React.FC<{ regia: StageRegia; onPlay?: () => void }> = ({ regia, onPlay }) => {
  const t = useT();
  return (
    <button
      type="button"
      onClick={() => {
        haptic.medium();
        void regia.toggle();
        onPlay?.();
      }}
      className="shrink-0 min-h-11 px-4 rounded-full border border-white/30 text-white bw-label-xs"
    >
      {t('Play it by hand')}
    </button>
  );
};

const outputKindLabel = (kind: string, t: ReturnType<typeof useT>) =>
  kind === 'usb' ? t('USB') : kind === 'wired' ? t('Cable') : kind === 'hdmi' ? t('HDMI') : kind === 'speaker' ? t('Speaker') : t('Other');

/**
 * A setlist row's own Play: that song for everyone, now (the row's tap only cues it). Outlined, white: the lime one is
 * the bar's. Its ring fills while the song downloads.
 */
export const RegiaRowPlay: React.FC<{ title: string; audio?: SongAudio; onPlay: () => void; accent: string }> = ({ title, audio, onPlay, accent }) => {
  const t = useT();
  const coming = audio?.state === 'downloading';
  const progress = audio?.state === 'downloading' ? audio.progress : null;
  const waits = audio?.state === 'queued';
  // Ring: r=20.5 in a 44 box (stroke 2) → circumference ≈ 128.8.
  const C = 2 * Math.PI * 20.5;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        haptic.medium();
        onPlay();
      }}
      aria-label={t('Play {title}', { title })}
      className={cn('relative w-12 h-12 shrink-0 flex items-center justify-center rounded-full border text-white', coming ? 'border-white/15' : waits ? 'border-dashed border-white/40' : 'border-white/40')}
    >
      {coming && (
        <svg aria-hidden viewBox="0 0 44 44" className={cn('absolute -inset-px w-[calc(100%+2px)] h-[calc(100%+2px)] -rotate-90', progress == null && 'animate-spin')}>
          <circle cx="22" cy="22" r="20.5" fill="none" stroke={accent} strokeWidth="2" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={progress == null ? C * 0.75 : C * (1 - Math.max(0.04, progress))} style={{ transition: 'stroke-dashoffset 300ms linear' }} />
        </svg>
      )}
      <Play className="w-6 h-6" aria-hidden />
    </button>
  );
};

/** …and in its place, for a song that can't play here: why. */
export const RegiaRowWhy: React.FC<{ title: string; onWhy: () => void; accent: string }> = ({ title, onWhy, accent }) => {
  const t = useT();
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        haptic.tap();
        onWhy();
      }}
      aria-label={t('Why “{title}” can’t be played', { title })}
      aria-haspopup="dialog"
      className="w-12 h-12 shrink-0 flex items-center justify-center rounded-full border border-white/40 text-white"
    >
      <AlertTriangle className="w-5 h-5" style={{ color: accent }} aria-hidden />
    </button>
  );
};

interface StripProps {
  nowPlaying: NonNullable<StageRegia['nowPlaying']>;
  /** The song shown here is the one playing. */
  inView: boolean;
  /** Bring this device to the playing song (a member not following). */
  onGo?: () => void;
  accent: string;
  className?: string;
  /**
   * Live v2: the Regia's clock (the playhead sender's) minus this phone's,
   * when this phone knows it: the time then reads off the shared clock, so
   * every phone shows the same second as the file. Null: as before.
   */
  clockOffset?: number | null;
}

/** Where the Regia's file is, ticking while it plays: "1:12 / 3:58". */
function useTrackClock({ state, receivedAt }: StripProps['nowPlaying'], clockOffset?: number | null): string {
  useTick(state.playing);
  const shared = clockOffset != null && state.zeroAt != null;
  const pos = shared ? regiaPosition(state, receivedAt, nowMs(), clockOffset) : regiaPosition(state, receivedAt, Date.now(), null);
  return `${formatClock(pos)}${state.durationMs ? ` / ${formatClock(state.durationMs)}` : ''}`;
}

/**
 * Live v2, a song open: the same words inside the transport ("Track + band · 1:12 / 3:58"), never a row over
 * the song: it would push the words down as the track starts.
 */
export const TrackHint: React.FC<Pick<StripProps, 'nowPlaying' | 'clockOffset'>> = ({ nowPlaying, clockOffset }) => {
  const t = useT();
  const clock = useTrackClock(nowPlaying, clockOffset);
  return <span data-v2-track>{`${nowPlaying.state.playing ? t('Track + band') : t('Paused')} · ${clock}`}</span>;
};

/** The musicians' "Now playing · 1:12 / 3:58" (from the Regia). */
export const NowPlayingStrip: React.FC<StripProps> = ({ nowPlaying, inView, onGo, accent, className, clockOffset }) => {
  const t = useT();
  const { state } = nowPlaying;
  const clock = useTrackClock(nowPlaying, clockOffset);
  const label = state.playing ? t('Now playing') : t('Paused');
  return (
    <div className={cn('flex items-center gap-3 shrink-0 min-h-11', className)} role="status" aria-live="off">
      <span aria-hidden className="w-2 h-2 rounded-full shrink-0" style={state.playing ? { backgroundColor: accent } : { border: '1px solid rgba(255,255,255,0.6)' }} />
      <span className="flex-1 min-w-0 bw-label-xs text-white truncate">
        {label}
        {!inView && state.title ? ` · ${state.title}` : ''}
      </span>
      <span className="bw-label-xs text-white/80 shrink-0" style={MONO}>
        {clock}
      </span>
      {!inView && onGo && (
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            onGo();
          }}
          className="min-h-11 px-3 rounded-full text-black bw-label-xs shrink-0"
          style={{ backgroundColor: accent }}
        >
          {t('Go')}
        </button>
      )}
    </div>
  );
};

interface ExtraProps {
  open: boolean;
  bandId?: string;
  /** songs.id already in tonight's setlist (not offered again). */
  inSetlist: ReadonlySet<string>;
  /** Said at the top (the last pick wasn't added: the setlist changed meanwhile). */
  notice?: string | null;
  onPick: (song: { id: string; title: string; audio?: string | null }) => void;
  onClose: () => void;
  accent: string;
}

/** What the stage manager has to say, whole: its messages, and the songs whose audio didn't download (which, why, what to fix). A sheet over Stage (the card keeps its size). */
export const RegiaSheet: React.FC<{ says?: RegiaSays[]; failed?: { title: string; reason: PlayFailure }[]; onRetry?: () => void; onClose: () => void }> = ({ says = [], failed = [], onRetry, onClose }) => {
  const lockOk = useLockOk();
  const t = useT();
  useSystemBack(true, onClose);
  const title = failed.length === 0 ? t('Playback') : failed.length === 1 ? t('1 song can’t be downloaded') : t('{n} songs can’t be downloaded', { n: failed.length });
  // On <body>, like the extra-song sheet: left inside Stage mode (z 120) it was under what lies over it, the Duo's
  // two halves as a laptop (z 125) and the stage manager's full screen there (z 127).
  return createPortal(
    <div {...lockOk} className="fixed inset-0 z-[130] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={title} style={{ paddingTop: 'calc(var(--safe-top) + 12px)', paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
      <div className="flex flex-col flex-1 min-h-0 w-full max-w-[640px] mx-auto px-4 gap-3">
        <div className="bw-stage-sheet-head flex items-center justify-between gap-3">
          <h2 className="bw-h2 normal-case text-white">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="w-11 h-11 flex items-center justify-center rounded-full border border-white shrink-0">
            <X className="w-5 h-5" />
          </button>
        </div>
        <ul className="flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-4 px-4">
          {says.map((m) => (
            <li key={m.full} className="py-3 border-b border-white/15 last:border-b-0 bw-body-md text-white [overflow-wrap:anywhere]">
              {m.row || m.full}
            </li>
          ))}
          {failed.map((f) => (
            <li key={f.title} className="flex flex-col gap-1 py-3 border-b border-white/15 last:border-b-0 min-w-0">
              <span className="bw-label-md normal-case text-white [overflow-wrap:anywhere]">{f.title}</span>
              <span className="bw-body-sm text-white/70">{audioReasonText(f.reason, t)}</span>
            </li>
          ))}
        </ul>
        {onRetry && (
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            onRetry();
          }}
          className="flex items-center justify-center gap-2 min-h-14 rounded-[20px] border border-white/40 text-white bw-button-sm shrink-0"
        >
          <RotateCw className="w-5 h-5" aria-hidden />
          {t('Try again')}
        </button>
        )}
      </div>
    </div>,
    document.body,
  );
};

/** The repertoire, to play a song that isn't in tonight's setlist. */
export const RegiaExtraSheet: React.FC<ExtraProps> = ({ open, bandId, inSetlist, notice, onPick, onClose, accent }) => {
  const lockOk = useLockOk();
  const t = useT();
  const [query, setQuery] = useState('');
  const [songs, setSongs] = useState<{ id: string; title: string; artist?: string; key?: string; audio_url?: string }[] | null>(null);
  const [failed, setFailed] = useState(false);
  useSystemBack(open, onClose);

  useEffect(() => {
    if (!open || !bandId) return;
    let cancelled = false;
    setFailed(false);
    void getSongs(bandId, { columns: 'list', status: ['ready', 'learning'] }).then(({ data, error }) => {
      if (cancelled) return;
      setFailed(!!error);
      // Not read is not an empty list: opened again, it loads again.
      setSongs(error ? null : data ?? []);
    });
    return () => {
      cancelled = true;
    };
  }, [open, bandId]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (songs ?? [])
      .filter((s) => !inSetlist.has(s.id))
      .filter((s) => !q || s.title.toLowerCase().includes(q) || (s.artist ?? '').toLowerCase().includes(q));
  }, [songs, query, inSetlist]);

  if (!open) return null;
  // On <body>: above the stage manager's full screen (StageRegiaFull, z 126) as well as Stage mode.
  return createPortal(
    <div {...lockOk} className="fixed inset-0 z-[130] flex flex-col bg-black text-white [--bw-pill-ink:#fff]" role="dialog" aria-modal="true" aria-label={t('Play a song not in the setlist')} style={{ paddingTop: 'calc(var(--safe-top) + 12px)', paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
      <div className="flex flex-col flex-1 min-h-0 w-full max-w-[640px] mx-auto px-4 gap-3">
        <div className="bw-stage-sheet-head flex items-center justify-between gap-3">
          <h2 className="bw-h2 normal-case text-white">{t('Play a song not in the setlist')}</h2>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="w-11 h-11 flex items-center justify-center rounded-full border border-white shrink-0">
            <X className="w-5 h-5" />
          </button>
        </div>
        {notice && (
          <p role="status" className="bw-body-md text-white rounded-[16px] border border-white/40 px-3 py-2">
            {notice}
          </p>
        )}
        <p className="bw-body-sm text-white/70">{t('It goes in the setlist right after the current song, and everyone sees it.')}</p>
        <label className="flex items-center gap-2 min-h-11 px-3 rounded-full border border-white/30">
          <Search className="w-4 h-4 text-white/60 shrink-0" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('Search songs')}
            aria-label={t('Search songs')}
            className="flex-1 min-w-0 bg-transparent text-white bw-body-md outline-none placeholder:text-white/40"
          />
        </label>
        <NoMatch
          read={!!songs && !failed}
          when={list.length === 0}
          unread={<p role="status" className="bw-body-md text-white/70 py-3">{failed ? t('Offline: the songs couldn’t be loaded.') : t('Loading')}</p>}
          query={query}
          onClear={() => setQuery('')}
          sheet
        />
        {/* Nothing typed: every song is in the setlist already, or there is none. */}
        {songs && !failed && !query.trim() && list.length === 0 && <p className="bw-body-md text-white/70 py-3">{t('No songs found')}</p>}
        {list.length > 0 && (
          <ul className="flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-4 px-4">
            {list.map((s) => (
              <li key={s.id} className="border-b border-white/15 last:border-b-0">
                <button
                  type="button"
                  onClick={() => {
                    haptic.medium();
                    onPick({ id: s.id, title: s.title, audio: s.audio_url ?? null });
                  }}
                  className="flex w-full min-w-0 items-center gap-3 min-h-14 py-2 text-left"
                >
                  <SongWords on title={s.title} artist={s.artist} songKey={s.key} />
                  <span className="bw-label-xs shrink-0" style={{ color: s.audio_url ? accent : 'rgba(255,255,255,0.5)' }}>
                    {s.audio_url ? t('Play') : t('No audio')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>,
    document.body,
  );
};
