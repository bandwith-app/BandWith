import { supabase } from '@/lib/supabase';
import { NotSavedError, requireWritten } from '@/lib/saveAction';
import { UserError } from '@/lib/userError';

/**
 * Deletes one row only a band admin may delete. 0 rows is a refusal (219), or
 * a delete that went through before, its reply lost, and is being tried
 * again: the row is read again. Gone (to someone who is still an admin, so
 * not merely hidden): deleted. Still there: refused. Not readable: said.
 */
export async function deleteBandRow(o: {
  table: 'band_members' | 'band_deputies';
  id: string;
  /** Without it, "gone" can't be told from "hidden": 0 rows stays a refusal. */
  bandId?: string;
  refused: string;
  couldNotCheck: string;
}): Promise<void> {
  const res = await supabase.from(o.table).delete().eq('id', o.id).select('id');
  if (res.error || !o.bandId || (res.data?.length ?? 0) > 0) {
    requireWritten(res, o.refused);
    return;
  }
  const unchecked = () => new UserError(o.couldNotCheck);
  const row = await supabase.from(o.table).select('id').eq('id', o.id).maybeSingle();
  if (row.error) throw unchecked();
  if (row.data) throw new NotSavedError(o.refused);
  const { data: auth } = await supabase.auth.getSession();
  const me = auth.session?.user.id;
  if (!me) throw unchecked();
  const mine = await supabase.from('band_members').select('role').eq('band_id', o.bandId).eq('user_id', me).maybeSingle();
  if (mine.error) throw unchecked();
  if ((mine.data as { role?: string } | null)?.role !== 'admin') throw new NotSavedError(o.refused);
}
