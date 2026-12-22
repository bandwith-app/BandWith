/**
 * Links a setlist to a gig only while it has none (#742 R3): checked by the
 * write itself, so one saved by hand meanwhile is never replaced.
 */
import { supabase } from '@/lib/supabase';

export async function linkSetlistIfNone(eventId: string, setlistId: string): Promise<'linked' | 'taken' | 'failed'> {
  const { data, error } = await supabase.from('events').update({ setlist_id: setlistId }).eq('id', eventId).is('setlist_id', null).select('id');
  if (error) return 'failed';
  if (Array.isArray(data) && data.length > 0) return 'linked';
  // No row written: it has one (ours, if an answer was lost), or the write was refused.
  const { data: row, error: readError } = await supabase.from('events').select('setlist_id').eq('id', eventId).maybeSingle();
  const now = (row as { setlist_id?: string | null } | null)?.setlist_id;
  if (readError || !now) return 'failed';
  return now === setlistId ? 'linked' : 'taken';
}
