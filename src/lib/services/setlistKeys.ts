/** The key a song has in one setlist only (migration 330): admins write it, null goes back to the song's own. */
import { supabase } from '@/lib/supabase';

const conflict = (more: { theirs?: string | null } = {}) => Object.assign(new Error('The setlist changed meanwhile.'), { code: 'BW_SETLIST_CONFLICT', ...more });

/**
 * Written only over a key it is known to have had (`from`, the last one the likeliest). Somebody else's
 * meanwhile stays: `theirs` in the error; without it, the song is no longer in the setlist. Already this
 * key: saved (its answer was lost).
 */
export async function saveSetlistKey(rowId: string, key: string | null, from: (string | null)[]): Promise<{ error: unknown }> {
  let over = from[from.length - 1] ?? null;
  for (let time = 0; time < 3; time++) {
    const change = supabase.from('setlist_songs').update({ key }).eq('id', rowId);
    const { data, error } = await (over === null ? change.is('key', null) : change.eq('key', over)).select('id');
    if (error) return { error };
    if (data?.length) return { error: null };
    const now = await supabase.from('setlist_songs').select('key').eq('id', rowId);
    if (now.error) return { error: now.error };
    const row = (now.data as { key?: string | null }[] | null)?.[0];
    if (!row) return { error: conflict() };
    const theirs = row.key ?? null;
    if (theirs === key) return { error: null };
    if (!from.includes(theirs)) return { error: conflict({ theirs }) };
    // It has the key it had, and it wasn't written: not this person's to change.
    if (theirs === over) break;
    over = theirs;
  }
  return { error: Object.assign(new Error('Not allowed to change this setlist.'), { code: '42501' }) };
}
