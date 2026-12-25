import { useEffect, useState } from 'react';
import { offeredSiteSetlist, SITE_SETLIST_EVENT, type WaitingSiteSetlist } from '@/lib/siteSetlist';

/** The list from the website waiting on this device for this account, as it is now. */
export function useWaitingSiteSetlist(userId: string | null | undefined): WaitingSiteSetlist | null {
  const [, setChanges] = useState(0);
  useEffect(() => {
    const read = () => setChanges((n) => n + 1);
    read();
    window.addEventListener(SITE_SETLIST_EVENT, read);
    return () => window.removeEventListener(SITE_SETLIST_EVENT, read);
  }, []);
  return userId ? offeredSiteSetlist(userId) : null;
}

/** Closed in this run of the app: not opened by itself again until the next one. */
const closedNow = new Set<string>();
export const siteSetlistClosedNow = (id: string) => void closedNow.add(id);

/** Does its sheet open by itself? With no signal it can't be added, so it doesn't, over a gig maybe. */
export const siteSetlistOpensItself = (entry: WaitingSiteSetlist | null, userId: string, startedOnline: boolean): boolean =>
  startedOnline && !!entry && !entry.later.includes(userId) && !closedNow.has(entry.id);

/**
 * For what else opens by itself (What's new): the list comes first, since the
 * person has just asked for it. `waits` until its sheet has been closed;
 * `seen` from then on: the sheet stays up once the list is added, so the
 * layers on screen need watching.
 */
export function useSiteSetlistFirst(userId: string | null | undefined): { waits: boolean; seen: boolean } {
  const entry = useWaitingSiteSetlist(userId);
  const [startedOnline] = useState(() => typeof navigator === 'undefined' || navigator.onLine !== false);
  const waits = !!userId && siteSetlistOpensItself(entry, userId, startedOnline);
  const [seen, setSeen] = useState(waits);
  if (waits && !seen) setSeen(true);
  return { waits, seen: seen || waits };
}
