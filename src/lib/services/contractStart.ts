/**
 * Dec 22: a new contract starts from its gig. What the accepted quote agreed (fee, deposit, place,
 * cancellation) is read here for every gig at once, so the picker can say which gigs have one.
 */
import { quoteContractTerms, type QuoteTerms } from '@/lib/contractForm';
import { depositToCount } from '@/lib/paidAmount';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { acceptedView, readAcceptedVersions } from '@/lib/services/acceptedVersion';
import type { ClientVersion, QuoteDifference } from '@/lib/services/quoteVersion';
import { dbQuoteToAppQuote, getQuotes } from '@/lib/services/quotes';
import type { Quote } from '@/app/data/quotes';

/** What a contract, or the terms it stands on, says of a quote. */
const IN_CONTRACT = new Set<QuoteDifference['fact']>(['price', 'deposit', 'tax', 'cancellation', 'payment', 'hotel', 'terms', 'day', 'hours', 'place', 'city', 'address', 'client']);

/**
 * A contract's terms from an accepted quote: what the client accepted, with the quote's own sums, and which of
 * those are not the ones they accepted. `recorded`: the deposit already received, a fact and no longer a term.
 * Throws when what they accepted can't be read.
 */
export async function acceptedTerms(quote: Partial<Quote>, recorded: number | null, read?: ClientVersion | null): Promise<QuoteTerms> {
  const { patch, apart } = await acceptedView(quote, read);
  // The contract doesn't list what's included, who plays or who comes.
  const lines = apart.filter((d) => IN_CONTRACT.has(d.fact) && (d.fact !== 'deposit' || recorded == null));
  return { ...quoteContractTerms({ ...quote, ...patch }, recorded), ...(lines.length && quote.id ? { apart: { quoteId: String(quote.id), lines } } : {}) };
}

/**
 * The accepted quotes' terms by gig id, the newest quote of each gig. Throws when they could not be
 * read: a contract with standard terms is never written for a gig whose quote says something else.
 */
export async function quoteTermsByGig(bandId: string): Promise<Record<string, QuoteTerms>> {
  const { data, error } = await getQuotes(bandId, { status: 'accepted' });
  if (error || !data) throw error ?? new Error('quotes not read');
  // Newest first: the first one of a gig is the one that counts.
  const byGig = new Map<string, (typeof data)[number]>();
  for (const q of data) if (q.converted_to_event_id && !byGig.has(q.converted_to_event_id)) byGig.set(q.converted_to_event_id, q);
  if (!byGig.size) return {};
  // A deposit already recorded on the gig is the one the contract states; not read: the quote's own.
  const recorded: Record<string, number> = {};
  try {
    const { data: rows } = await getEventPrivate([...byGig.keys()]);
    for (const row of rows) {
      const p = row.private;
      // What came in of it, when an admin said less.
      const came = p?.deposit_paid === true ? depositToCount(Number(p.deposit_amount), p) : 0;
      if (came > 0) recorded[row.event_id] = came;
    }
  } catch {
    /* the quotes' own deposits */
  }
  // What the client accepted, when the quote says something else now (2.0).
  const accepted = await readAcceptedVersions([...byGig.values()].map((q) => q.id));
  const terms = await Promise.all([...byGig].map(async ([gig, q]) => [gig, await acceptedTerms(dbQuoteToAppQuote(q), recorded[gig] ?? null, accepted[q.id] ?? null)] as const));
  return Object.fromEntries(terms);
}
