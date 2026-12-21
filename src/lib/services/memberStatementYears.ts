import { supabase } from '@/lib/supabase';

const day = (v: unknown): string | null => (typeof v === 'string' && v ? v.slice(0, 10) : null);

/**
 * The years a musician has gigs in, in a band (case 187: "My money" offers
 * every one of them). The same statement read over all time (207), only its
 * dates kept: no receipts, no currencies, no fee leaves this function.
 */
export async function getMemberStatementYears(bandId: string, userId: string): Promise<{ years: number[]; error: Error | null }> {
  try {
    const { data, error } = await supabase.rpc('bw_member_statement', { p_band_id: bandId, p_user_id: userId, p_from: '1900-01-01', p_to: '2999-12-31' });
    if (error) return { years: [], error: new Error(error.message) };
    const years = new Set<number>();
    for (const r of Array.isArray(data) ? (data as { event_date?: unknown }[]) : []) {
      const y = Number(day(r?.event_date)?.slice(0, 4));
      if (Number.isInteger(y) && y > 1900) years.add(y);
    }
    return { years: [...years].sort((a, b) => b - a), error: null };
  } catch (e) {
    return { years: [], error: e instanceof Error ? e : new Error(String(e)) };
  }
}
