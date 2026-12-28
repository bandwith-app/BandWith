/**
 * Walk H2 / C1: the bands the signed-in user has left, with their own pay there
 * (353, bw_my_former_band_money: own rows only). A database without it: none.
 */
import { supabase } from '@/lib/supabase';

export interface FormerBandGig {
  bandId: string;
  eventId: string;
  currency: string;
  cancelled: boolean;
}

export interface FormerBand {
  id: string;
  name: string;
  currency: string;
  former: true;
  /** A gig already played is still unpaid. */
  owed: boolean;
}

export async function getFormerBandMoney(): Promise<{ bands: FormerBand[]; gigs: FormerBandGig[]; error: Error | null }> {
  try {
    const { data, error } = await supabase.rpc('bw_my_former_band_money');
    if (error) return { bands: [], gigs: [], error: new Error(error.message) };
    const rows = Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
    const bands = new Map<string, FormerBand>();
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    for (const r of rows) {
      const id = String(r.band_id);
      if (!bands.has(id)) bands.set(id, { id, name: String(r.band_name ?? ''), currency: String(r.currency ?? ''), former: true, owed: false });
      if (!r.paid_at && !r.cancelled && String(r.event_date ?? '').slice(0, 10) < today) bands.get(id)!.owed = true;
    }
    return {
      bands: [...bands.values()],
      gigs: rows.map((r) => ({ bandId: String(r.band_id), eventId: String(r.event_id), currency: String(r.currency ?? ''), cancelled: !!r.cancelled })),
      error: null,
    };
  } catch (e) {
    return { bands: [], gigs: [], error: e instanceof Error ? e : new Error(String(e)) };
  }
}
