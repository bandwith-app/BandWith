import type { MoneyInLink } from '@/lib/quoteMoneyIn';
import { getBalanceGig, getQuoteLinkState, type BalanceGigRow } from './quoteLinks';

/** What lib/quoteMoneyIn reads. */
export interface QuoteMoneyRows {
  gig: BalanceGigRow | null;
  link: (MoneyInLink & { responded_at?: string | null }) | null;
}

/** The gig and the client's link of an accepted quote. Throws when they can't be read: a paper never asks for money that may have come in. */
export async function readQuoteMoneyRows(quote: { id?: unknown; convertedToEventId?: string | null }): Promise<QuoteMoneyRows> {
  const id = String(quote.id);
  const [gig, state] = await Promise.all([getBalanceGig(id, quote.convertedToEventId), getQuoteLinkState(id)]);
  const error = gig.error ?? state.error;
  if (error) throw error;
  return { gig: gig.data, link: state.data?.link ?? null };
}
