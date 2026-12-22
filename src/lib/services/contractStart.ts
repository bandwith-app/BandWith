/**
 * Dec 22: a new contract starts from its gig. What the accepted quote agreed (fee, deposit, place,
 * cancellation) is read here for every gig at once, so the picker can say which gigs have one.
 */
import { quoteContractTerms, type QuoteTerms } from '@/lib/contractForm';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { dbQuoteToAppQuote, getQuotes } from '@/lib/services/quotes';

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
      if (p?.deposit_paid === true && Number(p.deposit_amount) > 0) recorded[row.event_id] = Number(p.deposit_amount);
    }
  } catch {
    /* the quotes' own deposits */
  }
  return Object.fromEntries([...byGig].map(([gig, q]) => [gig, quoteContractTerms(dbQuoteToAppQuote(q), recorded[gig] ?? null)]));
}
