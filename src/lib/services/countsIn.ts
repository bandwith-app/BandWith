/**
 * Who counts the band in (bands.count_in_by, migration 363): 'app' (the
 * default) or 'band', when it is the drummer or whoever leads. Then Play is
 * pressed on the one, and the song starts there.
 *
 * Read and written on its own, so the rest of the band's columns (grant 080)
 * don't depend on 363 being applied: before it, reads give null and the
 * choice isn't saved.
 */
import { supabase } from '@/lib/supabase';

export type CountsIn = 'app' | 'band';

/** Null: not known now (no signal). */
export async function getCountsIn(bandId: string): Promise<CountsIn | null> {
  try {
    const { data, error } = await supabase.from('bands').select('count_in_by').eq('id', bandId).maybeSingle();
    if (error || !data) return null;
    return (data as { count_in_by?: string }).count_in_by === 'band' ? 'band' : 'app';
  } catch {
    return null;
  }
}

export async function setCountsIn(bandId: string, by: CountsIn): Promise<{ error: Error | null }> {
  try {
    const { error } = await supabase.from('bands').update({ count_in_by: by }).eq('id', bandId);
    return { error: error ? new Error(error.message) : null };
  } catch (e) {
    return { error: e as Error };
  }
}
