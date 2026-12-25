/** The key a song has in one setlist only (migration 330): admins write it, null goes back to the song's own. */
import { supabase } from '@/lib/supabase';

export async function saveSetlistKey(rowId: string, key: string | null): Promise<{ error: unknown }> {
  const { data, error } = await supabase.from('setlist_songs').update({ key }).eq('id', rowId).select('id');
  if (error) return { error };
  // No row written: taken out of the setlist meanwhile, or not this person's to change. Never a "saved".
  return { error: Array.isArray(data) && data.length > 0 ? null : Object.assign(new Error('The song is no longer in this setlist.'), { code: 'PGRST116' }) };
}
