/**
 * The rows of the money overview (plan F6, migration 212), for the band's
 * admins: bw_money_overview refuses anyone else. A database before 212 has
 * no such function: `missing` is true and Analytics keeps its older cards.
 */
import { supabase } from '@/lib/supabase';
import { OWING_YEARS_BACK, parseOverviewRows, withReceipts, type OverviewRows, type TypedMoney } from '@/lib/moneyOverview';
import { moneyFlow, type MoneyFlow } from '@/lib/moneyFlow';
import { bandCurrencyIfActive } from '@/lib/currency';
import { getPayoutReceipts } from './payouts';
import { bandPricingCurrency, getTransactions, type Transaction } from './transactions';

export interface OverviewRowsResult {
  data: OverviewRows | null;
  /** The function is not there yet (before 212). */
  missing: boolean;
  error: Error | null;
}

const isMissingRpc = (err: { code?: string; message?: string } | null): boolean =>
  !!err && (err.code === 'PGRST202' || err.code === '42883' || /could not find the function/i.test(err.message || ''));

const typedOf = (r: Transaction): TypedMoney => ({
  id: r.id, type: r.type === 'income' ? 'income' : 'expense', eventId: r.event_id ?? null, date: String(r.date).slice(0, 10), title: r.title ?? '',
  category: r.category ?? null, amount: Math.abs(Number(r.amount) || 0), currency: r.currency ?? null,
});

/**
 * Money flow's numbers for this year (moneyFlow.ts), from the same rows and days as Analytics.
 * Any part that can't be read is an error: never a total made of what is left.
 */
export async function getMoneyFlow(bandId: string): Promise<{ data: MoneyFlow | null; error: Error | null }> {
  try {
    const year = new Date().getFullYear();
    const currency = bandCurrencyIfActive(bandId) ?? (await bandPricingCurrency(bandId));
    const res = await getMoneyOverviewRows(bandId, `${year - OWING_YEARS_BACK}-01-01`, `${year}-12-31`, { typedIncome: true });
    if (res.error || !res.data) return { data: null, error: res.error ?? new Error('Could not load the money overview') };
    return { data: moneyFlow(res.data, { year, currency }), error: null };
  } catch (e) {
    return { data: null, error: e instanceof Error ? e : new Error('Could not load the money flow') };
  }
}

/** `typedIncome`: the income typed in Money flow too, for money in and out. The year-end papers and the past gigs don't use it, so it can't fail them. */
export async function getMoneyOverviewRows(bandId: string, from: string, to: string, opts: { typedIncome?: boolean } = {}): Promise<OverviewRowsResult> {
  try {
    const [{ data, error }, income] = await Promise.all([
      supabase.rpc('bw_money_overview', { p_band_id: bandId, p_from: from, p_to: to }),
      opts.typedIncome ? getTransactions(bandId, { type: 'income', fromDate: from, toDate: to, strictCurrency: true }) : { data: [], error: null },
    ]);
    if (error) {
      return isMissingRpc(error)
        ? { data: null, missing: true, error: null }
        : { data: null, missing: false, error: new Error(error.message || 'Could not load the money overview') };
    }
    if (income.error) return { data: null, missing: false, error: income.error };
    const rows: OverviewRows = { ...parseOverviewRows(data), income: (income.data ?? []).map(typedOf) };
    // Paid = confirmed by the member (M1, 221): the receipts of the gigs with a payout marked.
    const paidGigs = [...new Set(rows.payouts.filter((p) => p.paidAt).map((p) => p.eventId))];
    const receipts = await getPayoutReceipts(paidGigs);
    // A failed lookup must not turn "sent" into "paid" (nor the reverse): no overview rather than a wrong one.
    if (receipts.error) return { data: null, missing: false, error: receipts.error };
    return { data: withReceipts(rows, receipts.supported ? receipts.data : null), missing: false, error: null };
  } catch (e) {
    return { data: null, missing: false, error: e instanceof Error ? e : new Error('Could not load the money overview') };
  }
}
