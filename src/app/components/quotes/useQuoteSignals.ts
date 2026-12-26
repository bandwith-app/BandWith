import { useCallback, useEffect, useRef, useState } from 'react';
import { onDeviceAccountLeaves, sameAccount } from '@/lib/deviceAccount';
import { getQuoteSignals } from '@/lib/services/quoteSignals';
import type { QuoteSignals } from '@/lib/quoteTurn';
import { DATE_HOLDS_CHANGED } from '@/lib/dateHolds';
import { QUOTE_SENDS_FINISHED } from '@/lib/unfinishedSends';

/** The last answer of each band, so the list opens in its groups at once and is read again behind. */
const last = new Map<string, Record<string, QuoteSignals>>();
onDeviceAccountLeaves(() => {
  last.clear();
});

type Ref = Parameters<typeof getQuoteSignals>[1][number];
/** What a client reads first: a quote saved with another of these is asked about again at once. */
const facts = (q: Ref) => [q.eventDate, q.eventTimeStart, q.eventTimeEnd, q.venueName, q.venueCity, q.total, q.validUntil, q.numberOfSets, q.specialTerms, q.clientNotes].join(':');

/**
 * Where each quote stands with the client and its gig (lib/services/quoteSignals), for the Quotes list and Home alike,
 * read again when a quote changes, `refresh` changes, or the app comes back in front.
 * `failed`: this read did not go through; what was read before stays.
 */
export function useQuoteSignals(bandId: string | null, quotes: readonly Ref[], refresh: unknown) {
  const [state, setState] = useState<{ bandId: string | null; signals: Record<string, QuoteSignals> | null; failed: boolean }>(() => ({
    bandId,
    signals: (bandId && last.get(bandId)) || null,
    failed: false,
  }));
  const quotesRef = useRef(quotes);
  quotesRef.current = quotes;
  const seq = useRef(0);
  const read = useCallback(async () => {
    if (!bandId || !quotesRef.current.length) return;
    const mine = ++seq.current;
    const same = sameAccount();
    const got = await getQuoteSignals(bandId, quotesRef.current);
    if (mine !== seq.current || !same()) return;
    if (got) last.set(bandId, got);
    setState({ bandId, signals: got ?? last.get(bandId) ?? null, failed: !got });
  }, [bandId]);
  const key = quotes.map((q) => `${q.id}:${q.status}:${q.convertedToEventId ?? ''}:${facts(q)}`).join('|');
  useEffect(() => {
    void read();
    return () => {
      seq.current++;
    };
  }, [read, key, refresh]);
  useEffect(() => {
    const again = () => {
      if (!document.hidden) void read();
    };
    // A send finished behind the app's back and a date answered or confirmed change it too.
    const when = ['focus', 'online', QUOTE_SENDS_FINISHED, DATE_HOLDS_CHANGED];
    when.forEach((e) => window.addEventListener(e, again));
    return () => when.forEach((e) => window.removeEventListener(e, again));
  }, [read]);
  return { signals: state.bandId === bandId ? state.signals : null, failed: state.failed, reload: read };
}
