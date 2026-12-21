import { useCallback, useEffect, useRef, useState } from 'react';
import { getQuoteLinkState, type QuoteActivity, type QuoteLinkRow } from '@/lib/services/quoteLinks';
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
  /** The quote as saved now, to reload the wizard with. */
  quote: Quote;
}

/** How often the open quote checks for the client's answer (and on window focus). */
export const CLIENT_ANSWER_CHECK_MS = 30_000;

const answerKinds = new Set(['accepted', 'declined']);
const signature = (link: QuoteLinkRow | null, activity: QuoteActivity[]) => {
  const answers = activity.filter((a) => answerKinds.has(a.kind));
  return `${link?.responded_at || ''}|${answers.length}|${answers[answers.length - 1]?.id || ''}`;
};

/**
 * Watches a saved quote open in the wizard: every 30 s and when the window
 * gets focus, it reads the quote's link state (the same read as the quote
 * list) and, once the client's answer differs from when the quote was
 * opened, returns it with the quote as saved now. `dismiss` keeps editing
 * (the answer seen is the new starting point).
 */
export function useClientAnswerWatch(quoteId: string | null | undefined, enabled: boolean) {
  const [answer, setAnswer] = useState<ClientAnswer | null>(null);
  const baseline = useRef<string | null>(null);
  const seen = useRef<string | null>(null);
  const busy = useRef(false);

  const check = useCallback(async () => {
    if (!quoteId || busy.current) return;
    busy.current = true;
    try {
      const { data } = await getQuoteLinkState(quoteId);
      if (!data) return;
      const sig = signature(data.link, data.activity);
      if (baseline.current === null) {
        baseline.current = sig;
        return;
      }
      if (sig === baseline.current || sig === seen.current) return;
      const last = [...data.activity].reverse().find((a) => answerKinds.has(a.kind));
      if (!last) return;
      const { data: row } = await getQuote(quoteId);
      if (!row) return;
      const quote = dbQuoteToAppQuote(row);
      const option = quote.acceptedOptionId ? quote.quoteOptions?.find((o) => o.id === quote.acceptedOptionId) : undefined;
      seen.current = sig;
      setAnswer({
        kind: last.kind as ClientAnswer['kind'],
        client: (data.link?.accepted_name || quote.clientName || '').trim(),
        option: option ? option.name || option.label || null : null,
        total: Number(quote.total) || 0,
        currency: String(quote.currency || ''),
        quote,
      });
    } catch {
      // Offline or not reachable: the next check tries again.
    } finally {
      busy.current = false;
    }
  }, [quoteId]);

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
