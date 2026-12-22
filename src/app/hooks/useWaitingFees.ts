import { useEffect, useRef, useState } from 'react';
import { subscribeToSyncQueue, waitingFees } from '@/lib/offline/syncQueue';
import type { WaitingFees } from '@/lib/services/eventFees';

/**
 * The fees this person's own changes of the gig, still in the queue, will leave (null: none waits).
 * The server doesn't know them yet: the fee and lineup sheets start from them, so what a second
 * edit shows is what it replaces and saves (282). `onSent`: they left the queue; read the fees again.
 */
export function useWaitingFees(eventId: string | null | undefined, onSent?: () => void): WaitingFees | null {
  const [waiting, setWaiting] = useState<WaitingFees | null>(null);
  const had = useRef(false);
  const sent = useRef(onSent);
  sent.current = onSent;
  useEffect(() => {
    had.current = false;
    setWaiting(null);
    if (!eventId) return;
    let gone = false;
    let turn = 0;
    const read = () => {
      const mine = ++turn;
      waitingFees(eventId)
        .then((next) => {
          if (gone || mine !== turn) return;
          if (had.current && !next) sent.current?.();
          had.current = !!next;
          setWaiting(next);
        })
        .catch(() => {});
    };
    const stop = subscribeToSyncQueue(read);
    // The queue tells only the tab that changed it.
    window.addEventListener('focus', read);
    return () => {
      gone = true;
      window.removeEventListener('focus', read);
      stop();
    };
  }, [eventId]);
  return waiting;
}
