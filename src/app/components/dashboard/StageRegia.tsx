import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, ChevronRight, Loader2, Maximize, Pause, Play, Plus, Power, RotateCw, Search, Square, Volume2, X } from '@/app/components/icons';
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

const Progress: React.FC<{ positionMs: number; durationMs: number | null; accent: string }> = ({ positionMs, durationMs, accent }) => {
  const pct = durationMs ? Math.min(100, (positionMs / durationMs) * 100) : 0;
  return (
    <span aria-hidden className="block h-1 w-full shrink-0 rounded-full bg-white/15 overflow-hidden">
      <span className="block h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: accent }} />
    </span>
  );
};

/** A tap this soon after a button changed was meant for the one before. */
export const STRAY_MS = 500;
/**
 * A row of buttons that change under the finger (a call takes the sound, the song ends, a tap lands): for STRAY_MS
 * after `now` changes no tap on the row counts, so the second tap of a double one never pauses or stops the band.
 */
export function useNoStrayTaps(now: string) {
  const changed = useRef({ now, at: -Infinity });
  useLayoutEffect(() => {
    if (changed.current.now !== now) changed.current = { now, at: performance.now() };
  }, [now]);
  return useCallback((e: React.MouseEvent) => {
    if (performance.now() - changed.current.at >= STRAY_MS) return;
    e.preventDefault();
    e.stopPropagation();
  }, []);
}

const BACK_MS = 2000;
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
/** In the big button's place, for that moment. */
export const BackNow: React.FC<{ className?: string }> = ({ className }) => {
  const t = useT();
  return (
    <span role="status" className={cn('flex-1 min-w-0 min-h-14 flex items-center justify-center gap-2 px-2 bw-button-sm text-white', className)}>
      <Check className="w-6 h-6 shrink-0" aria-hidden />
      <span className="min-w-0">{t('In sync')}</span>
    </span>
  );
};

/** A button that acts only once held down for HOLD_MS. */
export const HoldButton: React.FC<{
  label: string;
  hint: string;
  onHold: () => void;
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
}) => {
  const timer = useRef<number | undefined>(undefined);
  const [holding, setHolding] = useState(false);
  const cancel = () => {
    window.clearTimeout(timer.current);
    setHolding(false);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const start = () => {
    if (disabled) return;
    setHolding(true);
    timer.current = window.setTimeout(() => {
      setHolding(false);
      haptic.medium();
      onHold();
    }, HOLD_MS);
  };
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={`${label} · ${hint}`}
      title={hint}
      onPointerDown={start}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      // Keyboard and screen readers: Enter / Space act at once (no hold possible).
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onHold();
        }
      }}
      onContextMenu={(e) => e.preventDefault()}
      className={cn('relative overflow-hidden touch-none', className)}
    >
      <span
        aria-hidden
        className={cn('absolute inset-y-0 left-0', fillClassName ?? 'bg-white/25')}
        style={{ width: holding ? '100%' : '0%', transition: holding ? `width ${HOLD_MS}ms linear` : 'none' }}
      />
      <span className="relative flex items-center justify-center gap-2">{children}</span>
    </button>
  );
};

/**
 * Turn off, beside the stage manager's full screen. While a song plays to the mixer it must be
 * held, like Stop (12-20 feedback, case 242: one tap by mistake, 12 px from Full screen, cut the
 * song mid-set); stopped, paused or loading, one tap is enough.
 */
const RegiaTurnOff: React.FC<{ regia: StageRegia }> = ({ regia }) => {
  const t = useT();
  // A phone: its icon, the words for screen readers, so the card's name and what it says are never cut.
  const shape = 'min-h-11 px-3 rounded-full bw-label-xs whitespace-nowrap shrink-0 @max-[340px]:w-11 @max-[340px]:px-0 [.bw-large-text_&]:w-11 [.bw-large-text_&]:px-0';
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
        className={cn(shape, 'bg-white/10 text-white')}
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

interface BarProps {
  regia: StageRegia;
  /** The setlist in its live order (titles for the "next" button, which songs have audio). */
  songs: { id?: string; title: string; audio?: string | null }[];
  currentIndex: number;
  /** A setlist the song off it can be added to. */
  canAddSongs: boolean;
  onAddSong: () => void;
  /** Opens the stage manager's full screen (StageRegiaFull). */
  onFullScreen?: () => void;
  /** Rehearsals, on the band's song: the big button pauses and resumes everyone with the file. */
  band?: { paused?: boolean; press: () => void };
  /** The show is under way: nothing in the card gives its room back until the next song. */
  started?: boolean;
  /** The step to silence the device, among the messages (a small screen, where its own row took a song's place). */
  quiet?: boolean;
  accent: string;
  className?: string;
}

type CardSong = { id?: string; title: string; audio?: string | null };

/** The song the card is on, whether it can play here, and the next one that can. */
function cardSong(regia: StageRegia, songs: readonly CardSong[], currentIndex: number) {
  const loadedIndex = songs.findIndex((s) => s.id === regia.loadedId);
  const shown = songs[loadedIndex >= 0 ? loadedIndex : currentIndex] as CardSong | undefined;
  const playing = regia.status === 'playing';
  const next = regia.nextIndex != null ? songs[regia.nextIndex] : null;
  const ended = regia.status === 'ended';
  // No audio, or its link already failed (and it isn't on the device).
  const shownAudio = shown?.audio ? regia.audio[shown.audio] : undefined;
  const shownFailed = !!shown?.audio && shownAudio?.state === 'failed' && !regia.cached.has(shown.audio) ? shownAudio.reason : null;
  const loadFailed = regia.error?.kind === 'load' && regia.loadedId === shown?.id;
  const cantPlay = !!shown && !playing && (!shown.audio || !!shownFailed || loadFailed);
  const nextOk = regia.nextPlayable != null ? songs[regia.nextPlayable] : null;
  const goesOn = !playing && ((ended && next && regia.nextIndex != null) || (cantPlay && nextOk && regia.nextPlayable != null));
  return { shown, playing, next, ended, shownFailed, cantPlay, nextOk, playNext: !!goesOn };
}

/** The card's Play has a track to play: it is the one thing in lime then, and the band's count stays calm. */
export function regiaHasPlay(regia: StageRegia, songs: readonly CardSong[], currentIndex: number): boolean {
  const { ended, cantPlay } = cardSong(regia, songs, currentIndex);
  // The song shown can't play here: the next one's track is a calm button, or it would take the band past a song still to play.
  return ended || !cantPlay;
}

/** Why a row's song can't play here; null when it can (also when its file is on the device all the same). */
export const rowFailure = (regia: StageRegia, song: { title: string; audio?: string | null }): { title: string; reason: PlayFailure } | null => {
  const a = song.audio && !regia.cached.has(song.audio) ? regia.audio[song.audio] : undefined;
  return a?.state === 'failed' ? { title: song.title, reason: a.reason } : null;
};

/** What the stage manager's screens have to say. `short`: for a small screen, the rest one tap away. */
export interface RegiaSays {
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
    ? { alert: true, short: t('Sound from this device. Plug in the mixer.'), full: t('The sound is coming from this device’s speaker. Plug in the cable to the mixer.') }
    : { alert: true, short: t('Bluetooth sound is late. Use a cable.'), full: t('The sound goes over Bluetooth: it arrives late and can drop out. Use a cable to the mixer.') };

/** The song plays for the band and this device is silent: a call, another app, the cable. "Back in sync" is the button beside it; `weak`: why it can't. */
export const silencedSays = (t: ReturnType<typeof useT>, weak = false): RegiaSays =>
  weak
    ? {
        alert: true,
        short: t('Signal too weak for the track.'),
        full: t('The signal is too weak: the track can’t catch up with the song. Try again in a moment, or once the song is on this device.'),
      }
    : {
        alert: true,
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
export const RegiaMessages: React.FC<{ says: RegiaSays[]; small: boolean; lines?: number; onOpen: () => void; accent: string }> = ({ says, small, lines = 1, onOpen, accent }) => {
  const t = useT();
  const shown = small ? says.slice(0, lines) : says;
  const more = says.length - shown.length;
  return (
    <>
      {shown.map((m) => {
        const words = (
          <>
            {m.alert && <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden />}
            <span className="flex-1 min-w-0 [overflow-wrap:anywhere]">{small ? m.short : m.full}</span>
            {/* How many more are behind the tap. */}
            {more > 0 && m === shown[shown.length - 1] && (
              <span className="shrink-0 text-white">
                {' '}
                <span aria-hidden className="bw-num text-[13px] font-medium" style={MONO}>+{more}</span>
                <span className="sr-only">{t('+{n} more', { n: more })}</span>
              </span>
            )}
          </>
        );
        const look = cn('w-full flex items-center gap-2 bw-body-sm text-left', m.alert ? 'text-white' : 'text-white/70');
        return (
          <div key={m.full} role={m.alert ? 'alert' : m.status ? 'status' : undefined} data-regia-says className="shrink-0 min-w-0">
            {small && (m.short !== m.full || m.row || says.length > shown.length) ? (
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

/**
 * Live v2's Options while this device is the stage manager: the way back to its full
 * screen and Turn off, whatever the layout does with the card (release gate 2: Options
 * had no Regia entry while it was on, so Exit Live was the only way out).
 */
export const RegiaOptionsEntry: React.FC<{ regia: StageRegia; onFullScreen: () => void; accent: string }> = ({ regia, onFullScreen, accent }) => {
  const t = useT();
  if (!regia.available || !regia.on) return null;
  return (
    <div className="flex items-center gap-3 min-w-0">
      <Volume2 className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden />
      <span className="flex-1 min-w-0 bw-label-xs text-white truncate">{t('Stage manager')}</span>
      <button
        type="button"
        onClick={() => {
          haptic.tap();
          onFullScreen();
        }}
        aria-label={t('Stage manager full screen')}
        title={t('Stage manager full screen')}
        className="w-11 h-11 flex items-center justify-center rounded-full border border-white/30 text-white shrink-0"
      >
        <Maximize className="w-5 h-5" aria-hidden />
      </button>
      <RegiaTurnOff regia={regia} />
    </div>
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
  const noStray = useNoStrayTaps(`${regia.silenced}`);
  const warn = regia.silenced || !!regia.outputWarning || !!regia.error || !!regia.previousHeld || regia.failed.length > 0;
  return (
    <div
      data-regia-pinned
      className="@container sticky top-0 z-20 h-14 shrink-0 flex items-center gap-2 bg-black border-b px-1"
      // Its own height, given back: the column's content doesn't move when it shows (4 px: the column's gap).
      style={{ marginBottom: 'calc(-3.5rem - 4px)', borderColor: accent }}
      onClickCapture={noStray}
    >
      <button
        type="button"
        onClick={() => {
          haptic.tap();
          onShowCard();
        }}
        aria-label={t('Stage manager')}
        className="flex-1 min-w-0 min-h-11 flex items-center gap-2 text-left"
      >
        {warn ? (
          <AlertTriangle className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden />
        ) : (
          <Volume2 className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden />
        )}
        {regia.silenced ? (
          // What is wrong, whole, on the bar's two lines; its button beside it (enlarged on a phone, the button alone: the card says it).
          <span role="alert" className="flex-1 min-w-0 bw-body-sm leading-tight line-clamp-2 text-white [.bw-large-text_&]:@max-[340px]:sr-only">
            {silencedSays(t, regia.comeback === 'weak').short}
          </span>
        ) : (
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="bw-label-xs text-white truncate">{t('Stage manager')}</span>
            <span className="flex items-baseline gap-1.5 min-w-0 bw-body-sm text-white/70" style={MONO}>
              {title && <span className="truncate min-w-0">{title}</span>}
              <span className="shrink-0">{formatClock(regia.positionMs)}</span>
            </span>
          </span>
        )}
      </button>
      {regia.silenced && (
        <button
          type="button"
          onClick={() => {
            haptic.medium();
            void regia.toggle();
          }}
          disabled={regia.comeback === 'weak'}
          aria-busy={regia.comeback === 'going' || undefined}
          className="min-h-11 px-3 rounded-full text-black bw-label-xs whitespace-nowrap shrink-0 disabled:opacity-40"
          style={{ backgroundColor: accent }}
        >
          {t('Back in sync')}
        </button>
      )}
      {onFullScreen && !regia.silenced && (
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            onFullScreen();
          }}
          aria-label={t('Stage manager full screen')}
          title={t('Stage manager full screen')}
          className="w-11 h-11 flex items-center justify-center rounded-full border border-white/30 text-white shrink-0"
        >
          <Maximize className="w-5 h-5" aria-hidden />
        </button>
      )}
      {!regia.silenced && <RegiaTurnOff regia={regia} />}
    </div>
  );
};

export const RegiaBar: React.FC<BarProps> = ({ regia, songs, currentIndex, canAddSongs, onAddSong, onFullScreen, accent, band, started = false, quiet = false, className }) => {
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
  const justBack = useJustBack(regia);
  const room = useRef<{ song: string | null; px: number }>({ song: null, px: 0 });
  const song = cardSong(regia, songs, currentIndex).shown?.id ?? null;
  const busy = started || playing;
  const roomPx = busy && room.current.song === song ? room.current.px : 0;
  useLayoutEffect(() => {
    const px = saysRef.current?.offsetHeight ?? 0;
    room.current = { song, px: busy && room.current.song === song ? Math.max(room.current.px, px) : px };
  });

  // What each button of the row is now.
  const { ended: overNow, playNext: nextNow } = cardSong(regia, songs, currentIndex);
  const noStray = useNoStrayTaps([regia.silenced, justBack, regia.status === 'loading', band ? !!band.paused : playing, !band && (overNow || nextNow)].join());

  if (!regia.available) return null;

  if (regia.lostTo !== null && !regia.on) {
    return (
      <div className={cn('flex items-center justify-between gap-3 shrink-0 rounded-[16px] border border-white/25 px-4 py-2', className)} role="status">
        <span className="bw-body-sm text-white/80 min-w-0">
          {regia.lostTo ? t('{name} is now the stage manager. Your audio stopped.', { name: regia.lostTo }) : t('Someone else is now the stage manager. Your audio stopped.')}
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
        <div className={cn('flex flex-col gap-2 shrink-0 rounded-[16px] border border-white/25 px-4 py-3', className)} role="alertdialog" aria-label={t('Take over as stage manager')}>
          <p className="bw-body-sm text-white">
            {regia.heldBy ? t('{name}’s device is the stage manager. Take over? Their audio stops.', { name: regia.heldBy }) : t('Another device is the stage manager. Take over? Its audio stops.')}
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
      <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1.5 shrink-0', className)}>
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            if (regia.heldBy !== null) setAsking(true);
            else regia.turnOn();
          }}
          className="flex items-center gap-2 min-h-11 px-3 py-1 rounded-full border border-white/40 text-white text-left bw-label-xs"
        >
          <Volume2 className="w-4 h-4 shrink-0" aria-hidden />
          {t('Stage manager: play audio here')}
        </button>
        <span className="bw-body-sm text-white/60 min-w-0 [overflow-wrap:anywhere]">
          {regia.heldBy !== null ? (regia.heldBy ? t('Stage manager: {name}', { name: regia.heldBy }) : t('Another device is the stage manager')) : t('Cable to the mixer')}
        </span>
      </div>
    );
  }

  const { shown, next, ended, shownFailed, cantPlay, nextOk, playNext } = cardSong(regia, songs, currentIndex);
  const loading = regia.status === 'loading';
  const { readiness, downloading, failed } = regia;
  const pct = downloading ? Math.round(downloading.progress * 100) : 0;
  const statusText = regia.checking
    ? t('Checking the audio…')
    : downloading
      ? t('Downloading {done}/{total} · {pct}%', { done: Math.min(downloading.total, downloading.done + 1), total: downloading.total, pct })
      : readiness.withAudio === 0
        ? t('No song in this setlist has audio')
        : readiness.missing > 0 && failed.length === 0
          ? t('Audio ready {ready}/{total} · {missing} need internet', { ready: readiness.ready, total: readiness.withAudio, missing: readiness.missing })
          : t('Audio ready {ready}/{total}', { ready: readiness.ready, total: readiness.withAudio });

  // A song just picked that wasn't added.
  const pick = regia.error?.kind === 'insert' ? t('The song couldn’t be added to the setlist.') : regia.error?.kind === 'changed' ? t('The setlist changed meanwhile. Pick the song again.') : null;
  // What the card says about the song shown (after Play, or before it when it is already known).
  const notice =
      regia.error?.kind === 'load'
        ? `${t('“{title}” can’t be played.', { title: regia.error.title })} ${audioReasonText(regia.error.reason, t)}`
        : regia.error?.kind === 'no-audio' || (cantPlay && !shown?.audio && !nextOk)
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
        aria-label={t('Stage manager')}
        data-regia-card
        // Never squeezed: no min-h-0 / overflow-hidden here (it was once down to its label alone, release
        // gate 2, D7), and nothing in it scrolls: a message is whole, in short words on a small screen.
        // The Duo closed, a phone in landscape: tighter, the setlist's rows need the room.
        className={cn('@container flex flex-col rounded-[16px] border px-4', tight ? 'gap-1' : 'gap-2', !tight ? 'py-3' : held ? 'py-1.5' : 'py-2', className)}
        style={{ borderColor: accent }}
      >
        {/* Label and status share the Turn off button's height (the setlist below keeps its room on short screens). */}
        <div className="flex items-center gap-3 @max-[340px]:gap-2 min-w-0 shrink-0">
          <Volume2 className="w-4 h-4 shrink-0 @max-[340px]:hidden" style={{ color: accent }} aria-hidden />
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="bw-label-xs text-white [overflow-wrap:anywhere]">{t('Stage manager')}</span>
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
              aria-label={t('Stage manager full screen')}
              title={t('Stage manager full screen')}
              className="w-11 h-11 flex items-center justify-center rounded-full border border-white/30 text-white shrink-0"
            >
              <Maximize className="w-5 h-5" aria-hidden />
            </button>
          )}
          <RegiaTurnOff regia={regia} />
        </div>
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
            <span className="flex-1 min-w-0 bw-label-md normal-case text-white truncate">{shown?.title ?? '—'}</span>
          )}
          {regia.silenced ? null : cantPlay && !shown?.audio ? (
            // No audio: said here (the band plays it live), Play below offers the next song.
            <span className="bw-label-xs text-white/60 shrink-0">{t('No audio')}</span>
          ) : (
            <span className="bw-num text-[14px] text-white/80 shrink-0" style={MONO}>
              {formatClock(regia.positionMs)}
              {regia.durationMs ? ` / ${formatClock(regia.durationMs)}` : ''}
            </span>
          )}
        </div>
        {/* Beside the line, in room it always has: the setlist and the words under the card don't move when it shows. */}
        <div className={cn('@container shrink-0 h-4 -my-1.5', held && 'hidden', songSaid && 'hidden')}>
          <div className="h-full flex items-center gap-3">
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
            <div className="flex-1 min-w-0">
              <Progress positionMs={regia.positionMs} durationMs={regia.durationMs} accent={accent} />
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0" onClickCapture={noStray}>
          {justBack ? <BackNow /> : <button
            type="button"
            onClick={() => {
              haptic.medium();
              if (loading) return;
              if (regia.silenced) void regia.toggle();
              else if (band) band.press();
              else if (playNext) {
                const i = ended && next && regia.nextIndex != null ? regia.nextIndex : regia.nextPlayable!;
                void regia.play(i);
              } else void regia.toggle();
            }}
            disabled={regia.silenced && regia.comeback === 'weak'}
            aria-busy={loading || regia.comeback === 'going' || undefined}
            className={cn('flex-1 min-w-0 flex items-center justify-center gap-2 min-h-14 px-2 rounded-[20px] bw-button-sm disabled:opacity-40', cantPlay && !ended ? 'bg-white/10 text-white' : 'text-black')}
            // The song shown has no track to play here: the band's Count in is the one in lime.
            style={cantPlay && !ended ? undefined : { backgroundColor: accent }}
          >
            {loading || regia.comeback === 'going' ? (
              <Loader2 className={cn('w-6 h-6 shrink-0 animate-spin', !loading && '@max-[340px]:hidden [.bw-large-text_&]:hidden')} aria-hidden />
            ) : regia.silenced ? (
              <Play className="w-6 h-6 shrink-0 @max-[340px]:hidden [.bw-large-text_&]:hidden" />
            ) : (band ? !band.paused : playing) ? (
              <Pause className="w-6 h-6 shrink-0" />
            ) : (
              <Play className="w-6 h-6 shrink-0" />
            )}
            {/* A narrow card (the Duo closed, on its side): the song's name on a second line, not cut. */}
            <span className={cn('truncate @max-[340px]:whitespace-normal @max-[340px]:line-clamp-2', regia.silenced ? 'text-center' : '@max-[340px]:text-left', '@max-[340px]:leading-tight [.bw-large-text_&]:whitespace-normal [.bw-large-text_&]:line-clamp-3 [.bw-large-text_&]:leading-tight')}>
              {loading
                ? t('Loading…')
                : regia.silenced
                  ? t('Back in sync')
                : band?.paused
                  ? t('Resume')
                : band || playing
                  ? t('Pause')
                  : ended && next
                    ? t('Next: {title}', { title: next.title })
                    : playNext && nextOk
                      ? t('Play next: {title}', { title: nextOk.title })
                      : t('Play')}
            </span>
          </button>}
          <HoldButton
            label={t('Stop')}
            hint={t('Hold to stop')}
            disabled={!['playing', 'paused', 'ended'].includes(regia.status)}
            onHold={() => void regia.stop()}
            className="min-h-14 px-4 rounded-[20px] bg-white/10 text-white bw-button-sm disabled:opacity-40"
          >
            <Square className="w-5 h-5 shrink-0" />
            <span className="@max-[340px]:sr-only [.bw-large-text_&]:sr-only">{t('Stop')}</span>
          </HoldButton>
          {/* The band still plays: Pause stays in reach, in the place of the song to add. */}
          {(regia.silenced && !loading) || justBack ? (
            <button
              type="button"
              onClick={() => {
                haptic.medium();
                if (band && !band.paused) band.press();
                else regia.pause();
              }}
              aria-label={t('Pause')}
              className="w-14 h-14 flex items-center justify-center rounded-[20px] bg-white/10 text-white shrink-0"
            >
              <Pause className="w-6 h-6" aria-hidden />
            </button>
          ) : canAddSongs && (
            <button
              type="button"
              onClick={() => {
                haptic.tap();
                onAddSong();
              }}
              aria-label={t('Play a song not in the setlist')}
              className="w-14 h-14 flex items-center justify-center rounded-[20px] bg-white/10 text-white shrink-0"
            >
              <Plus className="w-6 h-6" />
            </button>
          )}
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

/** The song's link didn't answer: asked again, it may. */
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
export const RegiaPlayPrevious: React.FC<{ regia: StageRegia }> = ({ regia }) => {
  const t = useT();
  return (
    <button
      type="button"
      onClick={() => {
        haptic.medium();
        void regia.toggle();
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
 * The Regia's ▶ on a setlist row (songs with audio only). Its ring shows the
 * song's download: dimmed while waiting, filling up while it comes down, a
 * warning when it can't.
 */
export const RegiaRowPlay: React.FC<{ title: string; playing: boolean; audio?: SongAudio; onPlay: () => void; /** It can't play here: its mark opens the reason. */ onWhy?: () => void; accent: string }> = ({
  title,
  playing,
  audio,
  onPlay,
  onWhy,
  accent,
}) => {
  const t = useT();
  const state = playing ? 'playing' : audio?.state ?? 'ready';
  const progress = audio?.state === 'downloading' ? audio.progress : null;
  const label = playing
    ? t('Playing: {title}', { title })
    : state === 'downloading'
      ? progress != null
        ? t('Play {title} · downloading {pct}%', { title, pct: Math.round(progress * 100) })
        : t('Play {title} · downloading', { title })
      : state === 'queued'
        ? t('Play {title} · waiting to download', { title })
        : state === 'failed'
          ? onWhy
            ? t('Why “{title}” can’t be played', { title })
            : t('Play {title} · can’t be downloaded', { title })
          : t('Play {title}', { title });
  const why = state === 'failed' && !!onWhy;
  // Ring: r=20.5 in a 44 box (stroke 2) → circumference ≈ 128.8.
  const C = 2 * Math.PI * 20.5;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        if (why) {
          haptic.tap();
          onWhy!();
          return;
        }
        haptic.medium();
        onPlay();
      }}
      aria-label={label}
      aria-pressed={why ? undefined : playing}
      aria-haspopup={why ? 'dialog' : undefined}
      className={cn(
        'relative w-11 h-11 flex items-center justify-center rounded-full border',
        playing
          ? 'border-transparent text-black'
          : state === 'downloading'
            ? 'border-white/15 text-white'
            : state === 'queued'
              ? 'border-dashed border-white/30 text-white/50'
              : state === 'failed' && !why
                ? 'border-white/25 text-white/60'
                : 'border-white/40 text-white',
      )}
      style={playing ? { backgroundColor: accent } : undefined}
    >
      {state === 'downloading' && (
        <svg aria-hidden viewBox="0 0 44 44" className={cn('absolute -inset-px w-[calc(100%+2px)] h-[calc(100%+2px)] -rotate-90', progress == null && 'animate-spin')}>
          <circle
            cx="22"
            cy="22"
            r="20.5"
            fill="none"
            stroke={accent}
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={C}
            strokeDashoffset={progress == null ? C * 0.75 : C * (1 - Math.max(0.04, progress))}
            style={{ transition: 'stroke-dashoffset 300ms linear' }}
          />
        </svg>
      )}
      {why ? <AlertTriangle className="w-5 h-5" style={{ color: accent }} aria-hidden /> : <Play className="w-5 h-5" />}
      {state === 'failed' && !why && (
        <span aria-hidden className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-black flex items-center justify-center">
          <AlertTriangle className="w-4 h-4" style={{ color: accent }} />
        </span>
      )}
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
      <span className="bw-num text-[14px] text-white/80 shrink-0" style={MONO}>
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
  const t = useT();
  useSystemBack(true, onClose);
  const title = failed.length === 0 ? t('Stage manager') : failed.length === 1 ? t('1 song can’t be downloaded') : t('{n} songs can’t be downloaded', { n: failed.length });
  // Like the extra-song sheet: it covers Stage (its own pane on the Duo and iPad), not the whole app.
  return (
    <div className="fixed inset-0 z-[130] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={title} style={{ paddingTop: 'calc(var(--safe-top) + 12px)', paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
      <div className="flex flex-col flex-1 min-h-0 w-full max-w-[640px] mx-auto px-4 gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="bw-h2 normal-case text-white">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t('Close')} className="w-11 h-11 flex items-center justify-center rounded-full border border-white shrink-0">
            <X className="w-5 h-5" />
          </button>
        </div>
        <ul className="flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-4 px-4">
          {says.map((m) => (
            <li key={m.full} className="py-3 border-b border-white/15 last:border-b-0 bw-body-md text-white [overflow-wrap:anywhere]">
              {m.row ?? m.full}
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
    </div>
  );
};

/** The repertoire, to play a song that isn't in tonight's setlist. */
export const RegiaExtraSheet: React.FC<ExtraProps> = ({ open, bandId, inSetlist, notice, onPick, onClose, accent }) => {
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
      if (error) setFailed(true);
      setSongs(data ?? []);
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
    <div className="fixed inset-0 z-[130] flex flex-col bg-black text-white" role="dialog" aria-modal="true" aria-label={t('Play a song not in the setlist')} style={{ paddingTop: 'calc(var(--safe-top) + 12px)', paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
      <div className="flex flex-col flex-1 min-h-0 w-full max-w-[640px] mx-auto px-4 gap-3">
        <div className="flex items-center justify-between gap-3">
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
        <ul className="flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-4 px-4">
          {songs === null ? (
            <li className="bw-body-md text-white/70 py-3">…</li>
          ) : failed ? (
            <li className="bw-body-md text-white/70 py-3">{t('Offline: the songs couldn’t be loaded.')}</li>
          ) : list.length === 0 ? (
            <li className="bw-body-md text-white/70 py-3">{t('No songs found')}</li>
          ) : (
            list.map((s) => (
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
            ))
          )}
        </ul>
      </div>
    </div>,
    document.body,
  );
};
