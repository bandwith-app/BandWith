import { useEffect, useState } from 'react';
import type { GigLike, QuoteTerms } from '@/lib/contractForm';
import { linkedGig } from '@/lib/services/contracts';
import { quoteTermsByGig } from '@/lib/services/contractStart';

/** The gig behind the document on the screen, as it is now. `terms` undefined: its quote wasn't read. */
export interface GigNow {
  id: string;
  gig: GigLike | null;
  terms?: QuoteTerms | null;
}

/**
 * Read each time a document (or the way to send it) opens, so what changed on the gig meanwhile is said
 * before it goes to the client. Not read (no signal): nothing is claimed.
 */
export const useGigNow = (bandId: string, eventId: string | null, openedAs: string | null): GigNow | null => {
  const [now, setNow] = useState<GigNow | null>(null);
  useEffect(() => {
    if (!eventId || !openedAs) return;
    let alive = true;
    void Promise.all([
      linkedGig(eventId),
      quoteTermsByGig(bandId).then(
        (all) => all[eventId] ?? null,
        () => undefined,
      ),
    ]).then(([gig, terms]) => alive && setNow({ id: eventId, gig, terms }));
    return () => {
      alive = false;
    };
  }, [bandId, eventId, openedAs]);
  return now && now.id === eventId ? now : null;
};
