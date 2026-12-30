/**
 * Live asked back by the lock opens from what the phone kept. Is that gig still mine to play? Asked of the server,
 * whatever the lists still say: the app's own rule for who sees a gig.
 */
import { isCancelledStatus } from '@/lib/eventStatus';
import { isSkippedOccurrence } from '@/lib/recurrenceSkips';
import { findTodoOn } from '@/lib/services/myTodos';
import { supabase } from '@/lib/supabase';

/** 'unknown': no signal, or not answered: what the phone kept stands. */
export type StillMine = 'yes' | 'no' | 'unknown';

export async function stillMine(eventId: string, date: string | undefined, userId: string | undefined): Promise<StillMine> {
  if (!userId || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 'unknown';
  try {
    const gig = await supabase.from('events').select('id, band_id, status, created_by, recurrence_rule').eq('id', eventId).maybeSingle();
    if (gig.error) return 'unknown';
    // Deleted, or no longer readable (out of the band).
    const row = gig.data as { band_id: string | null; status: string | null; created_by: string | null; recurrence_rule: unknown } | null;
    if (!row || isCancelledStatus(row.status) || isSkippedOccurrence(row, date)) return 'no';
    if (!row.band_id) return row.created_by === userId ? 'yes' : 'no';
    const [band, lineup] = await Promise.all([
      supabase.from('band_members').select('role').eq('band_id', row.band_id).eq('user_id', userId).maybeSingle(),
      supabase.from('event_members').select('status').eq('event_id', eventId).eq('user_id', userId).maybeSingle(),
    ]);
    if (band.error || lineup.error) return 'unknown';
    if (!band.data) return 'no';
    if ((band.data as { role: string }).role === 'admin') return 'yes';
    const mine = lineup.data as { status: string | null } | null;
    if (mine) return mine.status === 'declined' ? 'no' : 'yes';
    return (await findTodoOn(userId, eventId)) ? 'yes' : 'no';
  } catch {
    return 'unknown';
  }
}
