/**
 * The rows of the money overview (plan F6, migration 212), for the band's
 * admins: bw_money_overview refuses anyone else. A database before 212 has
 * no such function: `missing` is true and Analytics keeps its older cards.
 */
import { supabase } from '@/lib/supabase';
import { parseOverviewRows, type OverviewRows } from '@/lib/moneyOverview';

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
    return { data: parseOverviewRows(data), missing: false, error: null };
  } catch (e) {
    return { data: null, missing: false, error: e instanceof Error ? e : new Error('Could not load the money overview') };
  }
}
