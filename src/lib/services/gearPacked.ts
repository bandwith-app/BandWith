import { supabase } from '../supabase';

/**
 * What is packed for a gig (310): one row per gig and item, whoever on the lineup or among the
 * admins ticked it. On a database without 310 nobody may tick, and the kit shows as before.
 */
export interface PackedRow {
  inventory_id: string;
  packed: boolean;
  /** Who said it last, and when. */
  changed_by: string;
  by_name: string | null;
  changed_at: string;
  /** The count of that person's tap (PackTick.tap). */
  tap?: number;
}

export interface GigPacked {
  /** The caller may tick (the gig's lineup and the band's admins). */
  may: boolean;
  rows: PackedRow[];
}

/** A tick as it is sent, or kept on the phone until there is signal. */
export interface PackTick {
  gigId: string;
  itemId: string;
  packed: boolean;
  /** When it was tapped, by this phone's clock (ms). */
  at: number;
  /**
   * Grows with each tap of an item, past the one the row shows: how long a tick was on its way is not
   * known, so the same person's taps go by this. (None: kept by an older build.)
   */
  tap?: number;
}

export const NOBODY_PACKS: GigPacked = { may: false, rows: [] };

/** Database before 310. */
const isMissingRpc = (err: { code?: string; message?: string } | null): boolean =>
  !!err && (err.code === 'PGRST202' || err.code === '42883' || /could not find the function/i.test(err.message || ''));

export async function loadGigPacked(eventId: string): Promise<{ data: GigPacked | null; error: unknown }> {
  const { data, error } = await supabase.rpc('bw_gear_packed', { p_event_id: eventId });
  if (isMissingRpc(error)) return { data: NOBODY_PACKS, error: null };
  if (error) return { data: null, error };
  const d = data as Partial<GigPacked> | null;
  return { data: { may: !!d?.may, rows: Array.isArray(d?.rows) ? d.rows : [] }, error: null };
}

/**
 * The tick, on the server: the latest tap wins, whoever made it. How long ago it was made is sent
 * instead of the time, so a phone whose clock is wrong does no harm. Gives back the row as it is now.
 */
export async function packGear({ gigId, itemId, packed, at, tap }: PackTick): Promise<{ data: PackedRow | null; error: unknown }> {
  const { data, error } = await supabase.rpc('bw_pack_gear', {
    p_event_id: gigId,
    p_inventory_id: itemId,
    p_packed: packed,
    p_ago_ms: Math.max(0, Math.round(Date.now() - at)),
    p_tap: tap ?? 0,
  });
  return { data: error ? null : (data as PackedRow | null), error };
}
