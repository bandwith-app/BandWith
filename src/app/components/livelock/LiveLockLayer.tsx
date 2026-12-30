/**
 * The lock in Live, over the whole app (lib/liveLock.ts): the wall around what stays open, "BandWith is locked",
 * the repertoire to read, and the way back to Live after the app was closed.
 */
import React from 'react';
import { Capacitor } from '@capacitor/core';
import { useAuth } from '@/lib/AuthContext';
import { isAppLockedNow } from '@/lib/appLock';
import { handleBackFromStack, setLockBack } from '@/lib/backStack';
import { stillMine } from '@/lib/liveLockStillMine';
import { backToLive, dismissAsk, isLiveLocked, lockGate, placeGone, useLiveLock } from '@/lib/liveLock';
import { raiseWall } from '@/lib/liveLockWall';
import { lazyScreen } from '@/app/components/ui/lazyLayer';
import { LockScreen } from './LockScreen';

const LockedRepertoire = lazyScreen(() => import('./LockedRepertoire').then((m) => ({ default: m.LockedRepertoire })));

/** Asked of the signed-in app: open Live of this gig again (after the app was closed or reloaded). */
export const REOPEN_LIVE_EVENT = 'bw:reopen-live';
/** The gig is not mine any more: its page, and the Live on it, close. */
export const REOPEN_GONE_EVENT = 'bw:reopen-live-gone';
/** The lock stops asking: whatever is still on its way must not open Live. */
export const REOPEN_OFF_EVENT = 'bw:reopen-live-off';
const REOPEN_EVERY_MS = 1500;
const REOPEN_TRIES = 8;

const liveThere = () => !!document.querySelector('[data-bw-live-root]');

export const LiveLockLayer: React.FC = () => {
  const lock = useLiveLock();
  const { isAuthenticated } = useAuth();
  // The app lock's own screen proves more: it comes first.
  const active = lock.locked && isAuthenticated && !isAppLockedNow();
  const [live, setLive] = React.useState(liveThere);
  // Read off the page too: at the first lock the state has not heard of Live yet, and nothing may flash over it.
  const there = live || (active && liveThere());
  const screen = active && (lock.asked || (!there && !lock.repertoire));
  // The repertoire stays under the lock screen: its place, and a song playing from it.
  const rep = active && lock.repertoire;

  React.useLayoutEffect(() => {
    if (!active) return;
    const allowed = screen ? '[data-bw-lock-screen]' : rep ? '[data-bw-lock-rep]' : '[data-bw-lock-ok], [data-bw-lock-screen], [data-bw-lock-rep]';
    setLive(liveThere());
    return raiseWall(allowed, () => setLive(liveThere()));
  }, [active, screen, rep]);

  /** True: an earlier ask is still on its way (a slow network), and was left alone. */
  const reopen = React.useCallback(() => {
    if (!lock.place || !lock.current || liveThere()) return false;
    const detail = { eventId: lock.place.eventId, date: lock.place.date, waiting: false };
    window.dispatchEvent(new CustomEvent(REOPEN_LIVE_EVENT, { detail }));
    return detail.waiting;
  }, [lock.place, lock.current]);

  // Locked with no Live on screen (the app was closed or reloaded): back to it by itself, as soon as the app can.
  const reopenRef = React.useRef(reopen);
  reopenRef.current = reopen;
  const eventId = active && !live && lock.current ? lock.place?.eventId : undefined;
  React.useEffect(() => {
    if (!eventId) return;
    let tries = 0;
    const id = window.setInterval(() => {
      if (liveThere()) setLive(true);
      else if (tries < REOPEN_TRIES) {
        if (!reopenRef.current()) tries++;
      } else {
        window.clearInterval(id);
        window.dispatchEvent(new CustomEvent(REOPEN_OFF_EVENT));
        placeGone();
      }
    }, REOPEN_EVERY_MS);
    return () => window.clearInterval(id);
  }, [eventId]);

  // The kept lists open it at once, stale or not: the server is asked too, and its no closes it, whichever came first.
  const [askedBack, setAskedBack] = React.useState<string>();
  if (eventId && askedBack !== eventId) setAskedBack(eventId);
  // Unlocked, or another gig by now: the old question is over, and its "no" is about nothing on screen.
  if (askedBack && !eventId && (!active || lock.place?.eventId !== askedBack)) setAskedBack(undefined);
  React.useEffect(() => {
    if (!active || !askedBack) return;
    let alive = true;
    const ask = () =>
      void stillMine(askedBack, lock.place?.date, lock.place?.userId ?? undefined).then((mine) => {
        if (!alive || mine !== 'no') return;
        window.dispatchEvent(new CustomEvent(REOPEN_GONE_EVENT, { detail: { eventId: askedBack } }));
        placeGone();
      });
    ask();
    window.addEventListener('online', ask);
    return () => {
      alive = false;
      window.removeEventListener('online', ask);
    };
  }, [active, askedBack, lock.place?.date, lock.place?.userId]);

  // Back, Android's or Escape, never goes past what is open.
  React.useEffect(
    () =>
      setLockBack(() => {
        if (!isLiveLocked() || isAppLockedNow()) return false;
        if (document.querySelector('[data-bw-lock-screen]')) {
          if (document.querySelector('[data-bw-lock-rep]')) dismissAsk();
          else if (liveThere()) backToLive();
          else if (Capacitor.getPlatform() === 'android') void import('@capacitor/app').then(({ App }) => App.minimizeApp());
          return true;
        }
        handleBackFromStack();
        return true;
      }),
    [],
  );

  // A link, a file, a text to look up: nothing leaves the app from here.
  React.useEffect(() => {
    if (!active) return;
    const stop = (e: Event) => {
      const el = e.target as HTMLElement | null;
      if (!el?.closest?.('a[href], input[type="file"]') && e.type !== 'contextmenu') return;
      e.preventDefault();
      e.stopPropagation();
      if (e.type !== 'contextmenu') lockGate();
    };
    document.addEventListener('click', stop, true);
    document.addEventListener('contextmenu', stop, true);
    return () => {
      document.removeEventListener('click', stop, true);
      document.removeEventListener('contextmenu', stop, true);
    };
  }, [active]);

  React.useEffect(() => {
    document.documentElement.toggleAttribute('data-bw-live-locked', active);
    return () => document.documentElement.removeAttribute('data-bw-live-locked');
  }, [active]);

  if (!active) return null;
  return (
    <>
      {rep && lock.place && (
        <React.Suspense fallback={null}>
          <LockedRepertoire place={lock.place} />
        </React.Suspense>
      )}
      {screen && (
        <LockScreen
          canGoBack={there || lock.current}
          onBack={() => {
            backToLive();
            reopen();
          }}
        />
      )}
    </>
  );
};
