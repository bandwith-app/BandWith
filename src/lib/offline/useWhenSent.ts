import { useEffect, useRef } from 'react';
import { getPendingMutations, realEventId, subscribeToSyncQueue, tempIdsOf, type OfflineMutation } from './syncQueue';

/** Whether a waiting change is this gig's: its making, or anything on it. */
export const ofGig = (eventId: string) => (m: OfflineMutation): boolean => {
  const gig = realEventId(eventId);
  const ids = m.type === 'create_event' ? tempIdsOf(m) : [m.payload?.eventId];
  return ids.some((id) => typeof id === 'string' && (id === eventId || realEventId(id) === gig));
};

/**
 * Reads again once the queue has sent (or given up) what concerns this part of a page. A read made as
 * the signal comes back is answered before the queue has written, and nothing else asks again (walk 4-W
 * W1: "Lineup: Nobody yet" on a gig made with no signal, after it was sent).
 */
export function useWhenSent(eventId: string | null | undefined, again: () => unknown): void {
  const run = useRef(again);
  run.current = again;
  useEffect(() => {
    if (!eventId) return;
    let alive = true;
    let waiting = 0;
    const look = () =>
      void getPendingMutations()
        .then((all) => {
          if (!alive) return;
          const now = all.filter(ofGig(eventId)).length;
          const sent = now < waiting;
          waiting = now;
          if (sent) void run.current();
        })
        .catch(() => {});
    look();
    const stop = subscribeToSyncQueue(look);
    return () => {
      alive = false;
      stop();
    };
  }, [eventId]);
}
