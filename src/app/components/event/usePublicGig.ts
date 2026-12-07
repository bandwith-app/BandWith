import { useCallback, useEffect, useState } from 'react';
import { readPublicGig, type PublicGig, type PublicGigRead } from '@/lib/publicGig';

/**
 * The gig's public link (226), read once `enabled`: `read` is null while it
 * loads. A database without the table, or no connection, reads as
 * 'unavailable': the card can still be shared, without a public page.
 */
export function usePublicGig(eventId: string | undefined, enabled: boolean) {
  const [read, setRead] = useState<PublicGigRead | null>(null);
  useEffect(() => {
    setRead(null);
    if (!enabled || !eventId) return;
    let live = true;
    readPublicGig(eventId)
      .then((r) => live && setRead(r))
      .catch(() => live && setRead({ state: 'unavailable' }));
    return () => {
      live = false;
    };
  }, [eventId, enabled]);
  const setLink = useCallback((link: PublicGig) => setRead({ state: 'ready', link }), []);
  return { read, setLink };
}
