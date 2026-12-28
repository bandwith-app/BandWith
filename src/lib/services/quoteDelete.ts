/**
 * What deleting a quote takes with it, read before it is asked: money recorded on it (then it isn't
 * deleted: 352 refuses it too), the client's page, the date it holds in the calendar.
 */
import { supabase } from '@/lib/supabase';
import { errorFrom } from '@/lib/offline/networkErrors';
import { previousOtherReceived } from '@/lib/quoteBalance';
import type { ClientBalance } from '@/quote/types';
import { roundCents } from './quoteMath';
import { depositToCount, paidCents, paidGigOf } from '@/lib/paidAmount';
import { getBalanceGig } from './quoteLinks';

export interface QuoteDeleteFacts {
  /** The client's money recorded on it, on its page or on its gig; null: none. `amount` 0: marked, with no figure. */
  money: { amount: number; currency: string | null } | null;
  /** The client has its page: it stops working. */
  clientHasIt: boolean;
  /** What becomes of its date: held only for it (it goes), a gig of its own (it stays), none. */
  gig: { id: string; stays: boolean } | null;
}

export async function quoteDeleteFacts(quoteId: string): Promise<{ data: QuoteDeleteFacts | null; error: Error | null }> {
  const [link, gig] = await Promise.all([
    supabase.from('quote_links').select('status, revoked_at, deposit_received_amount, deposit_received_currency, balance_paid_at, balance_sent').eq('quote_id', quoteId).maybeSingle(),
    getBalanceGig(quoteId),
  ]);
  if (link.error || gig.error) return { data: null, error: errorFrom((link.error ?? gig.error) as { message?: string }) };
  const l = link.data as {
    status?: string | null; revoked_at?: string | null; deposit_received_amount?: number | string | null; deposit_received_currency?: string | null; balance_paid_at?: string | null; balance_sent?: ClientBalance | null;
  } | null;
  const g = gig.data;
  const onPage = Number(l?.deposit_received_amount) || 0;
  const paid = String(g?.payment_status ?? '').toLowerCase() === 'paid';
  // The rule of 352: given back in full after it was called off is no money any more.
  const onGig = !!g && (g.deposit_paid || paid) && (g.kept_amount ?? 1) > 0;
  const marked = g && paidCents(paidGigOf({ ...g }));
  // As it was recorded, not cut at the price: a deposit typed too high is the one to take back.
  const got = !onGig ? onPage : marked != null ? marked / 100 : depositToCount(onPage || g.deposit_amount || 0, g);
  // Paid besides the deposit: written only on the balance they were sent.
  const other = marked != null ? 0 : previousOtherReceived(l?.balance_sent);
  const has = roundCents((onGig && g.kept_amount != null ? Math.min(got, g.kept_amount) : got) + other);
  return {
    data: {
      money: onGig || onPage > 0 || other > 0 || l?.balance_paid_at ? { amount: has, currency: g?.currency ?? l?.deposit_received_currency ?? null } : null,
      clientHasIt: !!l && !l.revoked_at && !!l.status && l.status !== 'draft',
      gig: g ? { id: g.id, stays: String(g.status ?? '').toLowerCase() !== 'tentative' } : null,
    },
    error: null,
  };
}
