/**
 * F1 (second walk): what came in on an accepted quote, for every paper that goes to the client. One reading for the
 * PDF, the message that goes with it and the contract, from the same rows as the balance: the gig's own payments
 * (lib/paidAmount), the deposit the quote recorded, the balance the client was sent.
 */
import type { ClientBalance } from '@/quote/types';
import { balanceDayMoved } from '../../supabase/functions/_shared/quote-money';
import { isCancelledStatus } from './eventStatus';
import { depositCameIn, paidGigOf, receiptMoney, type PaidGig } from './paidAmount';
import { balanceClientHas, previousOtherReceived } from './quoteBalance';
import { roundCents } from './services/quoteMath';

export interface QuoteMoneyIn {
  /**
   * open: nothing came in yet. part: something did, the rest is still to pay. paid: all of it.
   * closed: nothing is asked (the gig is off, or what came in is a question the band hasn't answered).
   */
  state: 'open' | 'part' | 'paid' | 'closed';
  deposit: number;
  /** Everything else they paid. */
  other: number;
  left: number;
  /** YYYY-MM-DD, as the balance they were sent says; null: not asked yet. */
  dueDate: string | null;
  /** The ways the balance they were sent can be paid with; undefined: none was sent. */
  bank?: boolean;
  card?: boolean;
}

export interface MoneyInLink {
  balance?: ClientBalance | null;
  balance_sent?: ClientBalance | null;
  balance_sent_at?: string | null;
  balance_paid_at?: string | null;
  deposit_received_amount?: number | string | null;
  accepted_snapshot?: { date?: string | null } | null;
  change?: { snapshot?: { date?: string | null } | null } | null;
}

/**
 * `total`: what the client accepted, in `currency`; `asked`: its deposit, for a gig that only says "received".
 * `proposed`: `total` is of a change they haven't answered: the balance they were asked has its day only at the same price, and it
 * goes with the gig's when the change moves it.
 */
export function quoteMoneyIn(total: number, currency: string, asked: number, gig: object | null, link: MoneyInLink | null, proposed = false): QuoteMoneyIn {
  const row = (gig ?? {}) as Record<string, unknown>;
  const had = balanceClientHas(link);
  // Asked at another price (352): what was received on it counts, its day and its ways don't.
  const sent = link?.balance_sent_at && !(proposed && roundCents(Number(had?.total) || 0) !== roundCents(total)) ? had : null;
  const day = sent?.dueDate ?? null;
  const [was, next] = [link?.accepted_snapshot?.date, link?.change?.snapshot?.date];
  // As paidAndLeft: from where the gig is now, and only when the change has a new day.
  const dueDate = proposed && next !== was ? balanceDayMoved(sent, (row.event_date as string | null | undefined) ?? was, next).due : day;
  const say = (state: QuoteMoneyIn['state'], deposit = 0, other = 0, left = 0): QuoteMoneyIn => ({ state, deposit: roundCents(deposit), other: roundCents(other), left: roundCents(left), dueDate, ...(sent ? { bank: !!sent.bank?.length, card: !!sent.stripeUrl } : {}) });
  if (isCancelledStatus(row.status as string | null)) return say('closed');
  const g: PaidGig = gig ? paidGigOf(row, link?.deposit_received_amount) : { fee: total, deposit: Number(link?.deposit_received_amount) || null };
  if (gig && row.deposit_paid === true && g.deposit == null) g.deposit = asked;
  const came = depositCameIn(g);
  const same = !row.currency || String(row.currency).toUpperCase() === currency.toUpperCase();
  if (link?.balance_paid_at || String(g.paymentStatus ?? '').toLowerCase() === 'paid') {
    const r = receiptMoney(total, g, same);
    if ('none' in r || r.due === null) return say('closed');
    const deposit = same ? Math.min(came, r.paid) : 0;
    return say(r.due > 0 ? 'part' : 'paid', deposit, r.paid - deposit, r.due);
  }
  // The deposit came in another currency than the quote's: there is no rest to work out.
  if (!same && came > 0) return say('closed');
  const other = previousOtherReceived(had);
  const left = Math.max(0, total - came - other);
  if (came + other <= 0) return say('open', 0, 0, total);
  return say(left > 0 ? 'part' : 'paid', came, other, left);
}
