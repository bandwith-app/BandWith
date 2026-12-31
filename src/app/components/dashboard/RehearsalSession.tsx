import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Pause, Play, WifiOff } from '@/app/components/icons';
import { haptic } from '@/lib/haptics';
import { durationLabel } from '@/lib/gigDuration';
import { useT } from '@/lib/i18n';
import { useOnline } from '@/lib/offline/useOnline';
import { cn } from '@/app/components/ui/utils';
import { durations, easings } from '@/styles/motion';
import {
  buildSummary,
  elapsedSeconds,
  formatClock,
  spanParts,
  type SessionState,
  type SessionStatus,
  type SessionSummary,
} from '@/lib/rehearsalSession';
import type { RehearsalSessionControls } from '@/app/components/event/useRehearsalSession';

const MONO: React.CSSProperties = { fontFamily: 'var(--font-mono)' };

/** Seconds rehearsed, ticking once a second while the session runs. */
export function useSessionSeconds(state: SessionState | null, status: SessionStatus): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (status !== 'live') return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [status, state]);
  return state ? elapsedSeconds(state, now) : 0;
}

/** A save on its way takes a second or two: said only with no internet, or once it is clearly not going through. */
const SAVE_MS = 6000;
function useWaitsToSave(unsaved: boolean): boolean {
  const online = useOnline();
  const [long, setLong] = useState(false);
  useEffect(() => {
    setLong(false);
    if (!unsaved) return;
    const id = window.setTimeout(() => setLong(true), SAVE_MS);
    return () => window.clearTimeout(id);
  }, [unsaved]);
  return unsaved && (!online || long);
}

/** "1 h 52 min", "45 min". */
export const formatSpan = (sec: number, t: ReturnType<typeof useT>) => {
  const { h, m } = spanParts(sec);
  return durationLabel(h * 60 + m, t);
};

/** The words of a Start button: a second line where they don't fit (French on a 360 phone lost both ends). */
const START_WRAPS = 'whitespace-normal leading-tight';
const StartWords: React.FC<{ children: React.ReactNode }> = ({ children }) => <span className="min-w-0 text-center text-balance">{children}</span>;

const statusLabel = (status: SessionStatus, t: ReturnType<typeof useT>) =>
  status === 'live' ? t('Rehearsing') : status === 'paused' ? t('Paused') : status === 'ended' ? t('Ended') : t('Not started');

/** What is said now, in the room of what it says the other time too: nothing under it moves as the timer stops and goes. */
const InRoomOf: React.FC<{ other: string; children: string; /** A sign after the words, with its room kept while it isn't there. */ sign?: boolean }> = ({ other, children, sign }) => (
  <span className="grid min-w-0">
    <span aria-hidden data-room={other} className="[grid-area:1/1] invisible before:content-[attr(data-room)]">{sign !== undefined && <span className="inline-block w-5 h-3" />}</span>
    <span className="[grid-area:1/1]">
      {children}
      {sign !== undefined && <span aria-hidden className="inline-block w-5 h-3">{sign && <WifiOff data-waits="" className="w-3.5 h-3.5 ml-1.5" />}</span>}
    </span>
  </span>
);

/**
 * Live mode on a rehearsal: the session timer (plan A1b). The admin starts,
 * pauses and ends it; members see the same clock. Ending shows the summary.
 */
export const RehearsalSessionBar: React.FC<{
  session: RehearsalSessionControls;
  accentColor: string;
  onShowSummary: () => void;
  className?: string;
}> = ({ session, accentColor, onShowSummary, className }) => {
  const t = useT();
  const { status, state, canControl } = session;
  const seconds = useSessionSeconds(state, status);
  const waits = useWaitsToSave(session.unsaved);
  const [confirmEnd, setConfirmEnd] = useState(false);
  useEffect(() => {
    if (status !== 'live' && status !== 'paused') setConfirmEnd(false);
  }, [status]);

  // Members see nothing until the admin starts it.
  if (status === 'idle' && !canControl) return null;

  const pill = 'flex items-center justify-center gap-2 min-h-11 px-4 rounded-full bw-label-sm whitespace-nowrap';
  const tap = (fn: () => void) => () => {
    haptic.tap();
    fn();
  };

  return (
    <section aria-label={t('Rehearsal timer')} className={cn('@container flex flex-col gap-1 shrink-0', className)}>
      {status === 'idle' ? (
        <button
          type="button"
          onClick={tap(session.start)}
          // Not before the saved session has been read: it may already exist (audit 06 #4).
          disabled={!session.ready}
          aria-busy={!session.ready}
          className={cn(pill, START_WRAPS, 'gap-1.5 px-3 w-full min-w-0 min-h-12 text-black disabled:opacity-60')}
          style={{ backgroundColor: accentColor }}
        >
          {/* Disabled until the saved rehearsal is read (Claude r8 B1): says why, seen and announced. */}
          <Play className="w-5 h-5 shrink-0 @max-[130px]:hidden" aria-hidden /> <StartWords>{session.ready ? t('Start rehearsal') : t('Loading the rehearsal…')}</StartWords>
        </button>
      ) : (
        // Wraps instead of overlapping: on a narrow screen (Duo closed) the timer keeps
        // its room and "End rehearsal?" with its two buttons moves to the next line.
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0 min-h-12" data-bw-session-bar="">
          <span className="flex flex-col flex-1 min-w-[5.5rem]">
            <span
              role="timer"
              aria-label={t('Rehearsed {time}', { time: formatClock(seconds) })}
              // Past the hour, smaller where the buttons stand close: "1:02:04" went under Pause.
              className={cn('bw-num text-[28px] leading-none font-medium whitespace-nowrap', seconds >= 3600 && '@max-[520px]:text-[20px] @max-[520px]:leading-[28px]')}
              style={{ ...MONO, color: status === 'live' ? accentColor : 'rgba(255,255,255,0.7)' }}
            >
              {formatClock(seconds)}
            </span>
            {/* Not saved yet: a sign after the words under the clock, whose room is always kept (a line of its own pushed the song
                down at the first pause), and in words on a wide bar. (Only its text changes, so screen readers announce it.) */}
            <span className="sr-only" role="status">{waits && canControl ? t('Saved when back online') : ''}</span>
            <span className="bw-label-xs text-white/70 flex gap-1.5" role="status">
              {/* The song has its own Pause (12-22): this one says it is the timer's. */}
              <InRoomOf sign={canControl ? waits : undefined} other={status === 'live' ? t('Timer paused') : statusLabel(status === 'paused' ? 'live' : status, t)}>{status === 'paused' ? t('Timer paused') : statusLabel(status, t)}</InRoomOf>
              {waits && canControl && <span aria-hidden data-room={t('Saved when back online')} className="hidden @min-[900px]:inline [.bw-large-text_&]:hidden whitespace-nowrap before:content-['·_'attr(data-room)]" />}
            </span>
            {/* A Start here met a rehearsal that had already ended (Claude r8 B1b). Always there,
                only its text changes, so screen readers announce it (#296 round 10). */}
            <span className="bw-label-xs text-white" role="status" aria-live="polite" data-bw-ended-notice="">
              {status === 'ended' && session.alreadyEnded
                ? t('This rehearsal had already ended. Any songs you played were added to it.')
                : ''}
            </span>
          </span>
          {/* The question and its two answers never leave the screen: they wrap ("Terminer maintenant" on a phone). */}
          <span className={cn('flex items-center gap-2 ml-auto', canControl && confirmEnd ? 'flex-wrap justify-end min-w-0' : 'shrink-0')}>
            {canControl && confirmEnd ? (
              <>
                <span className="bw-label-xs text-white">{t('End rehearsal?')}</span>
                <button type="button" onClick={tap(() => setConfirmEnd(false))} className={cn(pill, 'border border-white/40 text-white')}>
                  {t('Keep going')}
                </button>
                <button
                  type="button"
                  onClick={tap(() => {
                    setConfirmEnd(false);
                    session.end();
                  })}
                  className={cn(pill, 'bg-white text-black')}
                >
                  {t('End now')}
                </button>
              </>
            ) : canControl && (status === 'live' || status === 'paused') ? (
              <>
                <button
                  type="button"
                  onClick={tap(status === 'live' ? session.pause : session.resume)}
                  className={cn(pill, 'border border-white/40 text-white')}
                >
                  {status === 'live' ? <Pause className="w-4 h-4" aria-hidden /> : <Play className="w-4 h-4" aria-hidden />}
                  <InRoomOf other={status === 'live' ? t('Resume timer') : t('Pause timer')}>{status === 'live' ? t('Pause timer') : t('Resume timer')}</InRoomOf>
                </button>
                <button type="button" onClick={tap(() => setConfirmEnd(true))} className={cn(pill, 'border border-white text-white')}>
                  {t('End', { context: 'session' })}
                </button>
              </>
            ) : status === 'ended' ? (
              <button type="button" onClick={tap(onShowSummary)} className={cn(pill, 'border border-white/40 text-white')}>
                {t('Summary')}
              </button>
            ) : null}
          </span>
        </div>
      )}
    </section>
  );
};

/**
 * The rehearsal's controls on a deck, where Live's own timer bar lies under the fold split (the
 * Duo folded like a laptop: the floor wedge, Live v2's deck; 12-20 feedback case 245): Pause /
 * Resume and End rehearsal (asked first) for the admin, Summary for everyone once it ended.
 * Starting is over the setlist. `next`: the next song, said while the lyrics fill the display.
 * `clock`: the time rehearsed, for everyone (Live v2's deck; the floor wedge has it on its display).
 */
export const RehearsalDeckControls: React.FC<{
  session?: RehearsalSessionControls;
  onShowSummary?: () => void;
  next?: string | null;
  clock?: boolean;
  className?: string;
}> = ({ session, onShowSummary, next, clock, className }) => {
  const t = useT();
  const status = session?.status ?? 'idle';
  const seconds = useSessionSeconds(session?.state ?? null, status);
  const canControl = !!session?.canControl;
  const waits = useWaitsToSave(!!session?.unsaved);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const running = status === 'live' || status === 'paused';
  useEffect(() => {
    if (!running) setConfirmEnd(false);
  }, [running]);
  // Live folded like a laptop (`clock`): its Start too, the bar with it lies under the two halves.
  const startable = !!clock && !!session?.enabled && canControl && status === 'idle';
  const controls = startable || (!!session?.enabled && ((canControl && running) || (status === 'ended' && !!onShowSummary)));
  const timed = !!clock && !!session?.enabled && status !== 'idle';
  if (!controls && !next && !timed) return null;
  const pill = 'flex items-center justify-center gap-2 min-h-11 px-4 rounded-full bw-label-md uppercase whitespace-nowrap';
  const tap = (fn: () => void) => () => {
    haptic.tap();
    fn();
  };
  return (
    <div role="group" aria-label={t('Rehearsal timer')} data-deck-row="rehearsal" className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0 shrink-0', className)}>
      {next ? <span className="flex-1 min-w-[8rem] bw-label-md normal-case text-white/70 truncate">{t('Next: {title}', { title: next })}</span> : timed ? (
        <span className="flex-1 min-w-[5.5rem] flex flex-col">
          <span role="timer" aria-label={t('Rehearsed {time}', { time: formatClock(seconds) })} className="bw-num text-[20px] leading-none font-medium text-white" style={MONO}>
            {formatClock(seconds)}
          </span>
          <span className="sr-only" role="status">{waits && canControl ? t('Saved when back online') : ''}</span>
          <span className="bw-label-xs text-white/70" role="status">
            <InRoomOf sign={canControl ? waits : undefined} other={status === 'live' ? t('Timer paused') : statusLabel(status === 'paused' ? 'live' : status, t)}>{status === 'paused' ? t('Timer paused') : statusLabel(status, t)}</InRoomOf>
          </span>
        </span>
      ) : startable ? null : <span className="flex-1" />}
      {!controls ? null : startable ? (
        <button type="button" onClick={tap(() => session?.start())} disabled={!session?.ready} aria-busy={!session?.ready} className={cn(pill, START_WRAPS, 'w-full border border-white/40 text-white disabled:opacity-60')}>
          <Play className="w-4 h-4 shrink-0" aria-hidden /> <StartWords>{session?.ready ? t('Start rehearsal') : t('Loading the rehearsal…')}</StartWords>
        </button>
      ) : confirmEnd ? (
        <span className="flex flex-wrap items-center justify-end gap-2 ml-auto">
          <span className="bw-label-md uppercase text-white">{t('End rehearsal?')}</span>
          <button type="button" onClick={tap(() => setConfirmEnd(false))} className={cn(pill, 'border border-white/40 text-white')}>
            {t('Keep going')}
          </button>
          <button
            type="button"
            onClick={tap(() => {
              setConfirmEnd(false);
              session?.end();
            })}
            className={cn(pill, 'bg-white text-black')}
          >
            {t('End now')}
          </button>
        </span>
      ) : running ? (
        <span className="flex items-center gap-2 ml-auto">
          <button type="button" onClick={tap(() => (status === 'live' ? session?.pause() : session?.resume()))} className={cn(pill, 'border border-white/40 text-white')}>
            {status === 'live' ? <Pause className="w-4 h-4" aria-hidden /> : <Play className="w-4 h-4" aria-hidden />}
            <InRoomOf other={status === 'live' ? t('Resume timer') : t('Pause timer')}>{status === 'live' ? t('Pause timer') : t('Resume timer')}</InRoomOf>
          </button>
          <button type="button" onClick={tap(() => setConfirmEnd(true))} aria-label={t('End rehearsal')} className={cn(pill, 'border border-white text-white')}>
            <span className="[.bw-large-text_&]:hidden">{t('End rehearsal')}</span>
            <span className="hidden [.bw-large-text_&]:inline">{t('End', { context: 'session' })}</span>
          </button>
        </span>
      ) : (
        <button type="button" onClick={tap(() => onShowSummary?.())} className={cn(pill, 'ml-auto border border-white/40 text-white')}>
          {t('Summary')}
        </button>
      )}
    </div>
  );
};

/** The songs played and how long, from a session (live) or what was saved. */
export const summaryOf = (state: SessionState | null, total: number): SessionSummary | null =>
  state ? buildSummary(state, total, Date.now()) : null;

/**
 * End of the rehearsal: how long the band rehearsed (pauses left out) and the
 * songs played. Saved with the session; the rehearsal's page shows it too.
 */
export const RehearsalSummaryDialog: React.FC<{
  summary: SessionSummary;
  accentColor: string;
  /** The admin can go on rehearsing (the gap counts as a pause). */
  onResume?: () => void;
  onClose: () => void;
  /** Marks still to write (plan A2): a button opens the notes. */
  marks?: number;
  onWriteMarks?: () => void;
}> = ({ summary, accentColor, onResume, onClose, marks = 0, onWriteMarks }) => {
  const t = useT();
  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={t('Rehearsal summary')}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: durations.normal, ease: easings.standard }}
      className="absolute inset-0 z-10 flex flex-col bg-black text-white"
      style={{ paddingTop: 'calc(var(--safe-top) + 12px)', paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
    >
      <div className="flex flex-col flex-1 min-h-0 w-full max-w-[640px] mx-auto px-4 gap-6">
        <div className="flex flex-col gap-2 shrink-0 bw-status-clear-shift">
          <span className="flex items-center gap-2 bw-label-sm text-white">
            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: accentColor }} />
            {t('Rehearsal summary')}
          </span>
          <span className="bw-display-lg" style={{ color: accentColor }}>
            {formatSpan(summary.durationS, t)}
          </span>
          <span className="bw-label-md text-white/80">
            {summary.total === 1 ? t('{played} of {total} song played', { played: summary.played.length, total: 1 }) : t('{played} of {total} songs played', { played: summary.played.length, total: summary.total })}
          </span>
        </div>
        <ol aria-label={t('Songs played')} className="flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-4 px-4">
          {summary.played.length === 0 ? (
            <li className="bw-body-md text-white/70">{t('No songs played at this rehearsal.')}</li>
          ) : (
            summary.played.map((song, i) => (
              <li key={song.id} className="flex items-center gap-3 min-h-11 border-b border-white/15 last:border-b-0">
                <span className="bw-num text-[16px] font-medium w-7 shrink-0 text-white/50" style={MONO}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span className="flex-1 min-w-0 bw-h2 normal-case leading-[1.15] truncate">{song.title}</span>
              </li>
            ))
          )}
        </ol>
        {onWriteMarks && marks > 0 && (
          <button
            type="button"
            onClick={() => {
              haptic.tap();
              onWriteMarks();
            }}
            className="min-h-14 rounded-[20px] border border-white text-white bw-button-sm shrink-0"
          >
            {t('Marks to write: {count}', { count: marks })}
          </button>
        )}
        <div className={cn('grid gap-3 shrink-0', onResume ? 'grid-cols-2' : 'grid-cols-1')}>
          {onResume && (
            <button
              type="button"
              onClick={() => {
                haptic.tap();
                onResume();
              }}
              className="min-h-14 rounded-[20px] bg-white/10 text-white bw-button-sm"
            >
              {t('Resume rehearsal')}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              haptic.tap();
              onClose();
            }}
            className="min-h-14 rounded-[20px] text-black bw-button-sm"
            style={{ backgroundColor: accentColor }}
          >
            {t('Done')}
          </button>
        </div>
      </div>
    </motion.div>
  );
};

/** The rehearsal's page: the saved session, once there is one. */
export const RehearsalSessionCard: React.FC<{ state: SessionState; status: SessionStatus; total: number }> = ({ state, status, total }) => {
  const t = useT();
  const seconds = useSessionSeconds(state, status);
  const summary = buildSummary(state, total, Date.now());
  return (
    <div className="bg-card rounded-[16px] p-4 flex flex-col gap-2" role="group" aria-label={t('Rehearsal session')}>
      <span className="flex items-baseline justify-between gap-3">
        <span className="bw-h2 normal-case">{formatSpan(seconds, t)}</span>
        <span className="bw-label-sm text-muted-foreground">{statusLabel(status, t)}</span>
      </span>
      <span className="bw-body-sm text-muted-foreground">
        {summary.total === 1 ? t('{played} of {total} song played', { played: summary.played.length, total: 1 }) : t('{played} of {total} songs played', { played: summary.played.length, total: summary.total })}
        {summary.played.length > 0 ? ` · ${summary.played.map((s) => s.title).join(', ')}` : ''}
      </span>
    </div>
  );
};
