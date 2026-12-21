/** "Cancel gig" and "Put the gig back" (Dec 20 feedback #75). */
import { supabase } from '@/lib/supabase';

/** done; already: it is that way already; changed: neither a gig nor cancelled now (a quote again); refused: not allowed (or not found). */
export type GigStatusChange = 'done' | 'already' | 'changed' | 'refused';

/** A gig is a confirmed or completed row; only those are cancelled. */
const GIG = ['confirmed', 'completed'];

export async function changeGigStatus(eventId: string, to: 'confirmed' | 'cancelled'): Promise<GigStatusChange> {
  const base = supabase.from('events').update({ status: to }).eq('id', eventId);
  const { data, error } = await (to === 'confirmed' ? base.eq('status', 'cancelled') : base.in('status', GIG)).select('id');
  if (error) throw error;
  if (data?.length) return 'done';
  // Review L6: another admin already did it: said so, not "Only band admins".
  const { data: cur } = await supabase.from('events').select('status').eq('id', eventId).maybeSingle();
  if (!cur) return 'refused';
  const now = String((cur as { status?: string }).status ?? '').toLowerCase();
  if (to === 'confirmed' ? GIG.includes(now) : now === 'cancelled') return 'already';
  // Still what it was before the write: the write was refused.
  if (to === 'confirmed' ? now === 'cancelled' : GIG.includes(now)) return 'refused';
  return 'changed';
}
