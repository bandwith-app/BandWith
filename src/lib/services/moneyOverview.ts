/**
 * The rows of the money overview (plan F6, migration 212), for the band's
 * admins: bw_money_overview refuses anyone else. A database before 212 has
 * no such function: `missing` is true and Analytics keeps its older cards.
 */
import { supabase } from '@/lib/supabase';
import { parseOverviewRows, withReceipts, type OverviewRows } from '@/lib/moneyOverview';
import { getPayoutReceipts } from './payouts';

export interface OverviewRowsResult {
  data: OverviewRows | null;
  /** The function is not there yet (before 212). */
  missing: boolean;
  error: Error | null;
}

const isMissingRpc = (err: { code?: string; message?: string } | null): boolean =>
  !!err && (err.code === 'PGRST202' || err.code === '42883' || /could not find the function/i.test(err.message || ''));

export async function getMoneyOverviewRows(bandId: string, from: string, to: string): Promise<OverviewRowsResult> {
  try {
    const { data, error } = await supabase.rpc('bw_money_overview', { p_band_id: bandId, p_from: from, p_to: to });
    if (error) {
      return isMissingRpc(error)
        ? { data: null, missing: true, error: null }
        : { data: null, missing: false, error: new Error(error.message || 'Could not load the money overview') };
    }
    const rows = parseOverviewRows(data);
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
