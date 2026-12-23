/**
 * What the next gig starts with (events.not_needed, 307): as the band's last
 * gig with a choice had it, the rider and the contract only. The gig form shows
 * it before Create; a gig made any other way (a quote, a residency's nights, an
 * older app) starts with nobody's choice, so everything is asked.
 */
import { supabase } from '@/lib/supabase';
import { notNeededOf, type ReadinessKey } from '@/lib/readiness';

/** What the gig form asks about. The setlist and its lyrics are about one gig: left out on its own page. */
export const FORM_NEEDS: readonly ReadinessKey[] = ['rider', 'contract'];
const forNext = (v: unknown): ReadinessKey[] => notNeededOf(v).filter((k) => FORM_NEEDS.includes(k));

const key = (bandId: string) => `bw_gig_needs_${bandId}`;

/** The last one known on this device: shown at once, and with no signal. */
export function knownNotNeeded(bandId: string | null | undefined): ReadinessKey[] {
  if (!bandId) return [];
  try {
    return forNext(JSON.parse(localStorage.getItem(key(bandId)) || '[]'));
  } catch {
    return [];
  }
}

export function rememberNotNeeded(bandId: string | null | undefined, keys: unknown): void {
  if (!bandId) return;
  try {
    localStorage.setItem(key(bandId), JSON.stringify(forNext(keys)));
  } catch {
    /* storage full or off: read from the server next time */
  }
}

/** The band's last gig with a choice; null when it can't be read. */
export async function lastNotNeeded(bandId: string): Promise<ReadinessKey[] | null> {
  const { data, error } = await supabase
    .from('events')
    .select('not_needed')
    .eq('band_id', bandId)
    .neq('event_type', 'rehearsal')
    .not('not_needed', 'is', null)
    .order('created_at', { ascending: false })
    .limit(1);
  if (error || !Array.isArray(data)) return null;
  const keys = forNext((data[0] as { not_needed?: unknown } | undefined)?.not_needed);
  rememberNotNeeded(bandId, keys);
  return keys;
}
