import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Clock, WifiOff, Wifi, RefreshCw } from '@/app/components/icons';
import { cn } from './utils';
import { setStatusBarTone, toneForForeground } from '@/lib/systemBars';
import { useT } from '@/lib/i18n';
import { sendWaitingNow, useWaitingChanges } from '@/app/hooks/useLiveOutbox';
import { useOwedCount } from '@/app/components/money/useMarkPaid';
import { settleOwed } from '@/lib/services/gigPayment';
import { updatedWhen, useLastSynced } from '@/lib/lastSynced';
import { useHeldForPage } from '@/lib/stageSong';
import { publishOfflineMark } from '@/lib/offlineMark';
import { retryingLater } from '@/lib/liveOutbox';
import { oneWent, useSending, whileSending } from '@/lib/sendingNow';
import { useTextScale } from '@/lib/textScale';
import { WaitingOnPhoneSheet } from './WaitingOnPhoneSheet';
import { watchSize } from '@/lib/watchSize';

interface OfflineBannerProps {
  isOnline: boolean;
  wasOffline: boolean;
  pendingCount?: number;
  /** Of pendingCount, the ones waiting for their retry time (not sent right now). */
  retryLaterCount?: number;
  /** Sends what waits; until its promise is over, it is being sent. */
  onSyncNow?: () => unknown;
  /** When this phone last heard from the band's data (lastSynced.ts); the offline words say it. */
  lastSyncedAt?: number | null;
  /** The words open what waits on this phone (C-18); absent: plain words. */
  onOpenWaiting?: () => void;
  /** The page on screen: the bar, which pushes it down, comes and goes with the next one. */
  page?: string;
  /** What the queue just sent ("Back online · 1 change sent"), and when. */
  sent?: { words: string; at: number } | null;
  /** The words, said over the page while the bar waits for the next one; null: the bar says them now. */
  onSay?: (words: string | null) => void;
}

/** Back online for this long and still not sent: said until they are. */
const NOT_LEAVING_MS = 30_000;
/** With the signal back, what waits goes by itself: the first moments, before its first change is on its way. */
const STARTS_MS = 1_500;
/** A tap on Send now is seen, even when the answer comes at once. */
const TAPPED_MS = 600;

/** Back in front of the app, for this long "no signal" isn't believed yet. */
const JUST_BACK_MS = 3000;

/**
 * Whether to say there is no signal. A phone cuts an app's network while it is behind others, and gives it back a
 * moment after it is in front again: that is no news (Antonio's Samsung, 12-29: "Back online" each time, the phone
 * never off). Lost while the app was away, or just as it came back: said only if it is still so a little later.
 */
function useOnlineToSay(isOnline: boolean): boolean {
  const back = useRef(-Infinity);
  const [was, setWas] = useState(isOnline);
  const [unsure, setUnsure] = useState(false);
  let doubt = unsure;
  if (was !== isOnline) {
    setWas(isOnline);
    setUnsure((doubt = !isOnline && (document.visibilityState === 'hidden' || performance.now() - back.current < JUST_BACK_MS)));
  }
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = () => {
      clearTimeout(timer);
      if (document.visibilityState === 'hidden') return;
      timer = setTimeout(() => setUnsure(false), JUST_BACK_MS);
    };
    const seen = () => {
      if (document.visibilityState !== 'hidden') back.current = performance.now();
      if (unsure) look();
    };
    if (unsure) look();
    document.addEventListener('visibilitychange', seen);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', seen);
    };
  }, [unsure]);
  return isOnline || doubt;
}

export const OfflineBanner: React.FC<OfflineBannerProps> = ({
  isOnline,
  wasOffline,
  pendingCount = 0,
  retryLaterCount = 0,
  onSyncNow,
  lastSyncedAt = null,
  onOpenWaiting,
  page,
  onSay,
  sent = null,
}) => {
  const t = useT();
  const [showReconnected, setShowReconnected] = useState(false);

  const online = useOnlineToSay(isOnline);
  // Back is news only to who was told it had gone.
  const toldGone = useRef(!online);
  useEffect(() => {
    if (!online) toldGone.current = true;
    else if (wasOffline && toldGone.current) {
      toldGone.current = false;
      setShowReconnected(true);
      const timer = setTimeout(() => {
        setShowReconnected(false);
      }, 3500);
      return () => clearTimeout(timer);
    }
  }, [online, wasOffline]);

  // What the queue just sent is this bar's news, in place of "up to date" (walk 3-T: it said both, the
  // second in a message over the answers).
  useEffect(() => {
    if (!sent) return;
    setShowReconnected(true);
    const timer = setTimeout(() => setShowReconnected(false), 3500);
    return () => clearTimeout(timer);
  }, [sent]);

  // Online, and what waits stays (the server refuses it for now, or this device's storage is broken):
  // never a silent wait.
  const [stuck, setStuck] = useState(false);
  const held = isOnline && pendingCount > 0;
  // One of them went: they are leaving, the wait starts again.
  const [went, setWent] = useState(0);
  const before = useRef(pendingCount);
  useEffect(() => {
    if (pendingCount < before.current) {
      setWent((n) => n + 1);
      oneWent();
    }
    before.current = pendingCount;
  }, [pendingCount]);
  useEffect(() => {
    if (!held) return;
    const timer = setTimeout(() => setStuck(true), NOT_LEAVING_MS);
    return () => {
      clearTimeout(timer);
      setStuck(false);
    };
  }, [held, went]);
  const notLeaving = held && stuck && !showReconnected;

  // Being sent right now: what goes by itself with the signal back, or after a tap.
  const sending = useSending();
  const [starting, setStarting] = useState(false);
  const [tapped, setTapped] = useState(false);
  // Said once as not sent, the bar stays that one until all of it is (its button and its color don't come and go).
  const [waited, setWaited] = useState(false);
  const [wasOnline, setWasOnline] = useState(isOnline);
  let starts = starting;
  if (wasOnline !== isOnline) {
    setWasOnline(isOnline);
    setStarting((starts = isOnline));
  }
  useEffect(() => {
    if (!starting) return;
    const timer = setTimeout(() => setStarting(false), STARTS_MS);
    return () => clearTimeout(timer);
  }, [starting]);
  const leaving = tapped || sending || (starts && pendingCount > retryLaterCount);
  const waiting = held && (waited || notLeaving || !leaving);
  if (waited !== waiting) setWaited(waiting);
  const sendNow = () => {
    setTapped(true);
    setTimeout(() => setTapped(false), TAPPED_MS);
    void whileSending(Promise.allSettled([onSyncNow?.()]));
  };

  // It comes and goes with the next page (in Live, once it closes): nothing moves under a finger
  // or under who is playing. "Back online" alone never brings it: where it is not, it is said.
  const { shown: visible, inLive } = useHeldForPage(!online || notLeaving || (showReconnected && page === undefined), page);
  // Its words over the page are gone after a few seconds: a still mark stays (offlineMark.ts).
  const markIt = !online && !visible && !inLive;
  useEffect(() => {
    publishOfflineMark(markIt);
    return () => publishOfflineMark(false);
  }, [markIt]);
  const bannerRef = useRef<HTMLDivElement>(null);
  const waits = !online || waiting;

  // The black bar runs under the phone's clock, over whatever page is open: light icons on it.
  // On the iPhone Duo's two pages it covers only one, so the page keeps the icons.
  useEffect(() => {
    const el = bannerRef.current;
    if (!visible || !el || el.getBoundingClientRect().left > 0) return;
    return setStatusBarTone(toneForForeground(getComputedStyle(el).color), true);
  }, [visible, waits]);

  // While the banner shows, publish the height of its strip below the status
  // bar as --offline-h. theme.css adds it to --safe-top, so top bars and back
  // buttons step below the banner instead of sitting under it. The banner
  // itself pads by --safe-top-inset (the real status-bar inset), so it never
  // reacts to its own value.
  const textScale = useTextScale();
  useEffect(() => {
    const root = document.documentElement;
    const el = bannerRef.current;
    if (!visible || !el) {
      root.style.removeProperty('--offline-h');
      return;
    }
    let width: string | null = null;
    const measure = () => {
      const now = getComputedStyle(el);
      // Other room for the words: as high as they need there.
      if (now.width !== width) el.style.minHeight = '';
      width = now.width;
      const pt = parseFloat(now.paddingTop) || 0;
      // paddingTop = inset + 12px; keep the 12px and everything below it.
      root.style.setProperty('--offline-h', `${Math.max(0, Math.round(el.offsetHeight - (pt - 12)))}px`);
      // While it shows, never lower again: a signal that comes and goes changes its words (one line or
      // two), and the page under it would jump each time. The words' own height: the bar is content-box.
      // Never from the rounded number above: with an inset of 36.5 the bar would grow by a pixel at each look.
      el.style.minHeight = `${Math.max(0, el.offsetHeight - pt - (parseFloat(now.paddingBottom) || 0))}px`;
    };
    // The words wrap, so the bar can grow ("1 change" → "2 changes").
    const stop = watchSize(el, measure);
    return () => {
      stop();
      root.style.removeProperty('--offline-h');
    };
  }, [visible, textScale]);

  const changesOf = (count: number) => (count === 1 ? t('{count} change', { count }) : t('{count} changes', { count }));
  const changes = changesOf(pendingCount);
  // Back online: only what goes now is "sending"; a change the server
  // rejected waits for its retry time.
  const later = Math.min(Math.max(0, retryLaterCount), pendingCount);
  const sendingNow = pendingCount - later;

  const offlineWords =
    pendingCount > 0
      ? t('You’re offline · {changes} waiting for signal', { changes })
      : lastSyncedAt
        ? // The device is connected, to a Wi-Fi with nothing behind it: that is what to look at.
          t(navigator.onLine === false ? 'Offline · updated {when}' : 'No internet · updated {when}', { when: updatedWhen(lastSyncedAt) })
        : t('You’re offline · showing saved info');
  const onlineWords =
    sendingNow > 0
      ? t('Back online · sending {changes}', { changes: changesOf(sendingNow) })
      : later > 0
        ? t('Back online · {changes} will be sent shortly', { changes: changesOf(later) })
        : (sent?.words ?? t('Back online · up to date'));

  // The bar waits for the next page: its words are said now, over this one (Live says them itself).
  const state = !online ? 'offline' : notLeaving ? 'stuck' : showReconnected ? 'online' : null;
  const words = state === 'offline' ? offlineWords : state === 'stuck' ? t('Not sent yet: {changes}', { changes }) : onlineWords;
  const say = useRef<(over: boolean) => void>(() => {});
  say.current = (over) => onSay?.(over ? words : null);
  // Each news once: by the bar, by Live or over the page.
  const said = useRef<{ state: typeof state; over: boolean; sent?: number }>({ state: null, over: false });
  useEffect(() => {
    const was = said.current;
    if (visible || inLive) {
      if (was.over) say.current(false);
      said.current = { state, over: false };
    } else if (state !== was.state || (state === 'online' && sent?.at !== was.sent)) {
      if (state) say.current(true);
      said.current = { state, over: !!state, sent: sent?.at };
    }
  }, [visible, inLive, state, sent]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="offline-banner"
          ref={bannerRef}
          initial={{ y: '-100%' }}
          animate={{ y: 0 }}
          exit={{ y: '-100%' }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          role="status"
          aria-live="polite"
          className={cn(
            // Figma "State / Offline + toast" → Offline banner: full-width strip under the status bar.
            // iPhone Duo open: only on the trailing page (bw-pane-trailing-bar).
            // bw-offline-bar: Stage mode keeps it above its own layers (src/styles/stage.css).
            'bw-offline-bar bw-rail-clear bw-pane-trailing-bar fixed inset-x-0 top-0 z-[120] flex flex-wrap items-center gap-3 px-4 pb-3 bw-status-clear',
            waits ? 'bg-black text-white' : 'bg-success text-success-foreground'
          )}
          style={{ paddingTop: 'calc(var(--safe-top-inset, 0px) + 12px)', boxSizing: 'content-box' }}
        >
          {!online ? (
            <>
              <WifiOff className="w-[18px] h-[18px] shrink-0" aria-hidden />
              {pendingCount > 0 && onOpenWaiting ? (
                // "3 changes waiting": which ones? A tap lists them, with Send now (audit 12-15 C-18).
                // py-4 -my-4: a 44 px tap, the same line height as the words, so the tap adds no height
                // to the bar (its height is published below, the next frame).
                <button
                  type="button"
                  onClick={onOpenWaiting}
                  className="flex-1 min-w-0 bw-label-sm text-left underline underline-offset-2 decoration-current/40 py-4 -my-4"
                >
                  {offlineWords}
                </button>
              ) : (
                <span className="flex-1 min-w-0 bw-label-sm">{offlineWords}</span>
              )}
              {onSyncNow ? (
                // A hung request can leave the app "offline" on a working
                // connection: this asks the server again (Codex review 12-13 A4).
                <button
                  type="button"
                  onClick={onSyncNow}
                  aria-label={t('Try again')}
                  className="relative -m-3.5 p-3.5 shrink-0 rounded-full active:scale-[var(--press-scale,0.97)] transition-transform"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden />
                </button>
              ) : (
                <RefreshCw className="w-4 h-4 shrink-0" aria-hidden />
              )}
            </>
          ) : waiting ? (
            <>
              <Clock className="w-[18px] h-[18px] shrink-0" aria-hidden />
              {/* min-w-min: in large text a long word and Send now don't fit side by side, so the button goes under it. */}
              <button
                type="button"
                onClick={onOpenWaiting}
                className="flex-1 min-w-min bw-label-sm text-left underline underline-offset-2 decoration-current/40 py-4 -my-4"
              >
                {t('Not sent yet: {changes}', { changes })}
              </button>
              {onSyncNow && (
                // While it is being sent, its place shows that, and there is nothing to tap: the words don't move.
                <span className="relative shrink-0 ml-auto -my-4">
                  <button
                    type="button"
                    onClick={sendNow}
                    className={cn('min-w-11 py-4 bw-label-sm active:scale-[var(--press-scale,0.97)] transition-transform', leaving && 'invisible')}
                  >
                    {t('Send now')}
                  </button>
                  {leaving && (
                    <span className="absolute inset-0 flex items-center justify-end">
                      <RefreshCw className="w-4 h-4 animate-spin" role="img" aria-label={t('Sending…')} />
                    </span>
                  )}
                </span>
              )}
            </>
          ) : (
            <>
              <Wifi className="w-[18px] h-[18px] shrink-0" aria-hidden />
              <span className="flex-1 min-w-0 bw-label-sm">{onlineWords}</span>
              {pendingCount > 0 && <RefreshCw className="w-4 h-4 shrink-0 animate-spin" aria-hidden />}
            </>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

/**
 * The app's bar, counting every change that waits on this phone: the offline
 * queue (gigs and rehearsals created, edited or deleted: `pendingCount`) and
 * the live outboxes (my notes, suggestions and the leader's order from Stage
 * mode, rehearsal notes: the count of the "waiting" tag), and what an admin
 * said a client paid (gigPayment). "Send now" sends them all. Chat messages are
 * not counted: each one says "Waiting for connection" in its own chat.
 */
export const AppOfflineBanner: React.FC<OfflineBannerProps & { userId?: string | null }> = ({
  userId,
  pendingCount = 0,
  retryLaterCount = 0,
  onSyncNow,
  ...rest
}) => {
  const live = useWaitingChanges(userId);
  const owed = useOwedCount();
  const lastSyncedAt = useLastSynced();
  const sendNow =
    onSyncNow || owed > 0 || (userId && live > 0)
      ? () => Promise.allSettled([onSyncNow?.(), settleOwed(), userId ? sendWaitingNow(userId) : undefined])
      : undefined;
  const [waitingOpen, setWaitingOpen] = useState(false);
  return (
    <>
      <OfflineBanner
        {...rest}
        pendingCount={pendingCount + live + owed}
        retryLaterCount={retryLaterCount + (userId ? retryingLater(userId) : 0)}
        onSyncNow={sendNow}
        lastSyncedAt={lastSyncedAt}
        onOpenWaiting={() => setWaitingOpen(true)}
      />
      <WaitingOnPhoneSheet open={waitingOpen} onClose={() => setWaitingOpen(false)} userId={userId} online={rest.isOnline} onSendNow={sendNow} />
    </>
  );
};
