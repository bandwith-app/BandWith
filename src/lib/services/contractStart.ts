/**
 * Dec 22: a new contract starts from its gig. What the accepted quote agreed (fee, deposit, place,
 * cancellation) is read here for every gig at once, so the picker can say which gigs have one.
 */
import { quoteContractTerms, type QuoteTerms } from '@/lib/contractForm';
import { quoteMoneyIn } from '@/lib/quoteMoneyIn';
import { calculateDepositAmount, quoteDepositPercent, totalsForQuote } from '@/lib/services/quoteMath';
import { depositToCount } from '@/lib/paidAmount';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { acceptedView, readAcceptedVersions } from '@/lib/services/acceptedVersion';
import type { ClientVersion, QuoteDifference } from '@/lib/services/quoteVersion';
import { dbQuoteToAppQuote, getQuotes } from '@/lib/services/quotes';
import type { Quote } from '@/app/data/quotes';

/** What a contract, or the terms it stands on, says of a quote. */
const IN_CONTRACT = new Set<QuoteDifference['fact']>(['price', 'deposit', 'tax', 'cancellation', 'payment', 'hotel', 'terms', 'day', 'hours', 'place', 'city', 'address', 'client']);

/** What came in on the quote, from the money on its gig: the deposit, or all of it once the gig is paid. */
function cameIn(q: Partial<Quote>, row: Record<string, unknown> | null): number | null {
  if (!row) return null;
  if (String(row.payment_status ?? '').toLowerCase() === 'paid') {
    const total = (q.subtotal || 0) > 0 || (q.lineItems?.length || 0) > 0 ? totalsForQuote(q).total : q.total || 0;
    const m = quoteMoneyIn(total, q.currency || 'USD', calculateDepositAmount(total, quoteDepositPercent(q)), row, null);
    if (m.state !== 'closed') return m.deposit + m.other || null;
  }
  // What came in of the deposit, when an admin said less.
  return row.deposit_paid === true && Number(row.deposit_amount) > 0 ? depositToCount(Number(row.deposit_amount), row) || null : null;
}

/**
 * A contract's terms from an accepted quote: what the client accepted, with the quote's own sums, and which of
 * those are not the ones they accepted. `money`: the gig's private row, for what came in, said beside them.
 * Throws when what they accepted can't be read.
 */
export async function acceptedTerms(quote: Partial<Quote>, money: Record<string, unknown> | null, read?: ClientVersion | null): Promise<QuoteTerms> {
  const { patch, apart } = await acceptedView(quote, read);
  // The contract doesn't list what's included, who plays or who comes.
  const lines = apart.filter((d) => IN_CONTRACT.has(d.fact));
  const agreed = { ...quote, ...patch };
  return { ...quoteContractTerms(agreed, cameIn(agreed, money)), ...(lines.length && quote.id ? { apart: { quoteId: String(quote.id), lines } } : {}) };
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
  // What came in is a line beside the deposit agreed; not read: not said.
  const recorded: Record<string, Record<string, unknown>> = {};
  try {
    const { data: rows } = await getEventPrivate([...byGig.keys()]);
    for (const row of rows) recorded[row.event_id] = row.private;
  } catch {
    /* nothing is said of it */
  }
  // What the client accepted, when the quote says something else now (2.0).
  const accepted = await readAcceptedVersions([...byGig.values()].map((q) => q.id));
  const terms = await Promise.all([...byGig].map(async ([gig, q]) => [gig, await acceptedTerms(dbQuoteToAppQuote(q), recorded[gig] ?? null, accepted[q.id] ?? null)] as const));
  return Object.fromEntries(terms);
}
