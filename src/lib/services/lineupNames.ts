/**
 * Names of people on a lineup who are not on the band's roster any more
 * (former members on past gigs), for lineups and member stats.
 *
 * Migration 231 (privacy review 12-13, P3/P6) closed former members'
 * profiles to the band: a lineup row alone no longer opens anyone's e-mail or
 * phone. bw_lineup_names() gives the name and nothing else, for people on the
 * lineup of a band gig the caller can see. Before 231 the function is
 * missing: the old profiles read still works there.
 */
import { supabase } from '@/lib/supabase';
import { personName } from '@/lib/personName';
import { isMissingRpc } from '@/lib/services/eventMemberMoney';

export async function lineupNames(userIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(userIds.filter(Boolean))];
  const names = new Map<string, string>();
  if (ids.length === 0) return names;
  const { data, error } = await supabase.rpc('bw_lineup_names', { p_user_ids: ids });
  if (!error) {
    for (const r of (data || []) as { user_id: string; full_name: string | null }[]) {
      const n = personName({ full_name: r.full_name }, '');
      if (n) names.set(r.user_id, n);
    }
    return names;
  }
  if (!isMissingRpc(error)) return names;
  const { data: profiles } = await supabase.from('profiles').select('id, full_name, email').in('id', ids);
  for (const p of (profiles || []) as { id: string; full_name?: string | null; email?: string | null }[]) {
    const n = personName(p, '');
    if (n) names.set(p.id, n);
  }
  return names;
}
