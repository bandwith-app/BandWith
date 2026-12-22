import { useCallback, useEffect, useRef, useState } from 'react';
import { getQuoteAnswerState, type QuoteAnswerState } from '@/lib/services/quoteLinks';
import { dbQuoteToAppQuote, getQuote } from '@/lib/services/quotes';
import type { Quote } from '@/app/data/quotes';

/** Case 145: the client answered (picked an option and accepted, or declined) while the quote was open. */
export interface ClientAnswer {
  kind: 'accepted' | 'declined';
  client: string;
  /** The option the client picked, when the quote offered options. */
  option: string | null;
  total: number;
  currency: string;
  /** Review L7: someone in the band marked it (the client's page did not). */
  byBand: boolean;
  /** The quote as saved now, to reload the wizard with. */
  quote: Quote;
}

/** How often the open quote checks for the client's answer (and on window focus). */
export const CLIENT_ANSWER_CHECK_MS = 30_000;

const signature = (state: QuoteAnswerState) => `${state.link?.responded_at || ''}|${state.latest?.id || ''}`;
const isAnswered = (state: QuoteAnswerState) =>
  !!state.latest && (state.link?.status === 'accepted' || state.link?.status === 'declined');

/**
 * Watches a saved quote open in the wizard: every 30 s and when the window
 * gets focus, it reads the quote's latest answer (the link's answer columns
 * and the newest accepted/declined row, never the whole timeline) and, once
 * the answer differs from when the quote was opened, returns it with the
 * quote as saved now. `dismiss` keeps editing (the answer seen is the new
 * starting point).
 *
 * `openedAnswered`: the quote was already accepted or declined when it was
 * opened. If not, an answer found by the first read that works is news (a
 * first read that failed never makes a later answer the starting point).
 */
export function useClientAnswerWatch(quoteId: string | null | undefined, enabled: boolean, openedAnswered = false) {
  const [answer, setAnswer] = useState<ClientAnswer | null>(null);
  const baseline = useRef<string | null>(null);
  const seen = useRef<string | null>(null);
  const busy = useRef(false);

  const check = useCallback(async () => {
    if (!quoteId || busy.current) return;
    busy.current = true;
    try {
      const { data } = await getQuoteAnswerState(quoteId);
      if (!data) return;
      const sig = signature(data);
      if (baseline.current === null) {
        if (!(isAnswered(data) && !openedAnswered)) {
          baseline.current = sig;
          return;
        }
        // Opened before the answer, first read after it: it is news.
        baseline.current = '';
      } else if (sig === baseline.current || sig === seen.current) return;
      const last = data.latest;
      if (!last) return;
      const { data: row } = await getQuote(quoteId);
      if (!row) return;
      const quote = dbQuoteToAppQuote(row);
      const option = quote.acceptedOptionId ? quote.quoteOptions?.find((o) => o.id === quote.acceptedOptionId) : undefined;
      seen.current = sig;
      setAnswer({
        kind: last.kind,
        client: (data.link?.accepted_name || quote.clientName || '').trim(),
        option: option ? option.name || option.label || null : null,
        total: Number(quote.total) || 0,
        currency: String(quote.currency || ''),
        byBand: last.byBand,
        quote,
      });
    } catch {
      // Offline or not reachable: the next check tries again.
    } finally {
      busy.current = false;
    }
  }, [quoteId, openedAnswered]);

  useEffect(() => {
    if (!enabled || !quoteId) return;
    void check();
    const id = window.setInterval(() => void check(), CLIENT_ANSWER_CHECK_MS);
    const onFocus = () => void check();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [enabled, quoteId, check]);

  const dismiss = useCallback(() => setAnswer(null), []);
  return { answer, dismiss };
}
