import { useCallback, useEffect, useRef, useState } from 'react';
import { onDeviceAccountLeaves, sameAccount } from '@/lib/deviceAccount';
import { getQuoteSignals } from '@/lib/services/quoteSignals';
import type { QuoteSignals } from '@/lib/quoteTurn';
import { DATE_HOLDS_CHANGED } from '@/lib/dateHolds';
import { QUOTE_SENDS_FINISHED } from '@/lib/unfinishedSends';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';
import { QUOTE_CHANGED } from '@/lib/quoteChanged';
import { onAppResume } from '@/lib/appResume';

/** The last answer of each band, so the list opens in its groups at once and is read again behind. */
const last = new Map<string, Record<string, QuoteSignals>>();
onDeviceAccountLeaves(() => {
  last.clear();
});

/** The steps of one action come within this. */
const SETTLE_MS = 150;
/** Going back and forth between two apps does not read everything each time. */
export const BACK_MS = 10_000;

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
  const readAt = useRef(0);
  const missed = useRef(false);
  const read = useCallback(async () => {
    if (!bandId || !quotesRef.current.length) return;
    const mine = ++seq.current;
    readAt.current = Date.now();
    missed.current = false;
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
    let soon: ReturnType<typeof setTimeout> | undefined;
    // One action can say it more than once (the send, then its money): one read, once it is over.
    const again = () => {
      clearTimeout(soon);
      soon = setTimeout(() => {
        // Sent through another app, this one is behind it now: read on the way back, however soon that is.
        if (document.hidden) missed.current = true;
        else void read();
      }, SETTLE_MS);
    };
    // Back in front: another admin may have asked, or marked it paid, meanwhile. Not at each look away.
    const back = () => {
      if (missed.current || Date.now() - readAt.current >= BACK_MS) again();
    };
    // A send finished behind the app's back, a date answered or confirmed, a payment and anything done to a quote change it.
    const when = ['online', QUOTE_SENDS_FINISHED, DATE_HOLDS_CHANGED, PAYOUTS_CHANGED, QUOTE_CHANGED];
    when.forEach((e) => window.addEventListener(e, again));
    // On a phone it is the app that comes back, not always the page's focus (appResume); a computer's window gets only the focus.
    window.addEventListener('focus', back);
    const offResume = onAppResume(back);
    return () => {
      clearTimeout(soon);
      when.forEach((e) => window.removeEventListener(e, again));
      window.removeEventListener('focus', back);
      offResume();
    };
  }, [read]);
  return { signals: state.bandId === bandId ? state.signals : null, failed: state.failed, reload: read };
}
