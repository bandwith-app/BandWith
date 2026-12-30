import { useEffect, useMemo, useState } from 'react';
import { useAutoTurn } from '@/lib/autoOpen';
import { reviewDue, type ReviewEvent } from '@/lib/reviewAsk';
import { isLiveLocked, useLiveLocked } from '@/lib/liveLock';
import { onStageNow, useStageBusy } from '@/lib/onStage';
import { noteAsk, noteSeen, readReviewMemory } from '@/lib/reviewMemory';
import { askStoreForReview, reviewApp } from '@/lib/storeReview';

/** On Home, the app in front, and nothing touched for this long: "doing nothing". */
export const REVIEW_IDLE_MS = 5000;
const TOUCHED = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll', 'visibilitychange'];
const idleMs = (): number => (globalThis as { __bwReviewIdle?: number }).__bwReviewIdle ?? REVIEW_IDLE_MS;

function useLeftAlone(on: boolean): boolean {
  const [alone, setAlone] = useState(false);
  useEffect(() => {
    if (!on) return;
    let timer: ReturnType<typeof setTimeout>;
    const again = () => {
      setAlone(false);
      clearTimeout(timer);
      if (document.visibilityState !== 'hidden') timer = setTimeout(() => setAlone(true), idleMs());
    };
    again();
    TOUCHED.forEach((e) => document.addEventListener(e, again, { capture: true, passive: true }));
    return () => {
      clearTimeout(timer);
      setAlone(false);
      TOUCHED.forEach((e) => document.removeEventListener(e, again, { capture: true }));
    };
  }, [on]);
  return on && alone;
}

/**
 * The day after a gig or a rehearsal, Home left alone: the store's own star card is asked for. The
 * rules are lib/reviewAsk; it waits behind everything else that opens by itself (lib/autoOpen), and
 * nothing of ours is drawn or written.
 */
export function useReviewAsk(p: {
  userId: string | null | undefined;
  accountCreatedAt: string | null | undefined;
  events: readonly ReviewEvent[];
  /** The dates and who is on them have been read. */
  ready: boolean;
  onHome: boolean;
  /** A question, the tour, an offer or a page is up or on its way. */
  blocked: boolean;
}): void {
  const { userId, accountCreatedAt, events, ready, onHome, blocked } = p;
  const [app] = useState(reviewApp);
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    void app.version().then((v) => {
      if (alive) setVersion(v);
    });
    return () => {
      alive = false;
    };
  }, [app]);
  useEffect(() => {
    if (userId) noteSeen(userId);
  }, [userId]);

  // Never over Live or a song being played, nor with the lock up: the store's card is no part of our page, so
  // nothing else would keep it off.
  const stage = useStageBusy();
  const locked = useLiveLocked();
  const alone = useLeftAlone(onHome && ready && !blocked && !stage && !locked);
  const due = useMemo(() => {
    const isDue = () => {
      const memory = readReviewMemory();
      return !!memory && !onStageNow() && !isLiveLocked() && reviewDue({
        now: new Date(), userId, accountCreatedAt, events, version, memory,
        platform: app.platform, fromStore: app.fromStore, demo: app.demo, online: navigator.onLine,
      });
    };
    // Read each time Home is left alone again: a new day, an error meanwhile.
    return alone && isDue() ? isDue : null;
  }, [alone, userId, accountCreatedAt, events, version, app]);
  // Asked: the line is let go, so nothing that arrives later waits behind it.
  const [done, setDone] = useState(false);
  const turn = useAutoTurn('review', 'review', !done && !!due, { gate: onHome });

  useEffect(() => {
    if (!turn || !due?.() || !userId || !version) return;
    const takeBack = noteAsk(userId, version);
    if (!takeBack) return;
    setDone(true);
    void askStoreForReview().then((asked) => {
      if (!asked) takeBack();
    });
    // Once a turn: what it was decided on is read again above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [turn]);
}
