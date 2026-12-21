/** "Cancel gig" and "Put the gig back" (Dec 20 feedback #75). */
import { supabase } from '@/lib/supabase';

/** done; already: it is that way already; refused: not allowed (or not found). */
export type GigStatusChange = 'done' | 'already' | 'refused';

export async function changeGigStatus(eventId: string, to: 'confirmed' | 'cancelled'): Promise<GigStatusChange> {
  const base = supabase.from('events').update({ status: to }).eq('id', eventId);
  const { data, error } = await (to === 'confirmed' ? base.eq('status', 'cancelled') : base.neq('status', 'cancelled')).select('id');
  if (error) throw error;
  if (data?.length) return 'done';
  // Review L6: another admin already did it: said so, not "Only band admins".
  const { data: cur } = await supabase.from('events').select('status').eq('id', eventId).maybeSingle();
  const now = cur ? String((cur as { status?: string }).status ?? '').toLowerCase() : null;
  if (to === 'confirmed' && now !== null && now !== 'cancelled') return 'already';
  if (to === 'cancelled' && now === 'cancelled') return 'already';
  return 'refused';
}
