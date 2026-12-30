/**
 * Live asked back by the lock opens from what the phone kept. Is that gig still mine to play? Asked of the server,
 * whatever the lists still say: the app's own rule for who sees a gig.
 */
import { isCancelledStatus } from '@/lib/eventStatus';
import { isSkippedOccurrence } from '@/lib/recurrenceSkips';
import { knowsTodoOn } from '@/lib/services/myTodos';
import { supabase } from '@/lib/supabase';

/** 'unknown': no signal, or not answered: what the phone kept stands. */
export type StillMine = 'yes' | 'no' | 'unknown';

export async function stillMine(eventId: string, date: string | undefined, userId: string | undefined): Promise<StillMine> {
  if (!userId || (typeof navigator !== 'undefined' && navigator.onLine === false)) return 'unknown';
  try {
    const gig = await supabase.from('events').select('id, band_id, status, created_by, recurrence_rule').eq('id', eventId).maybeSingle();
    if (gig.error) return 'unknown';
    // Deleted, or no longer readable (out of the band).
    let row = gig.data as { band_id: string | null; status: string | null; created_by: string | null; recurrence_rule: unknown } | null;
    if (!row || isCancelledStatus(row.status)) return 'no';
    let id = eventId;
    if (isSkippedOccurrence(row, date)) {
      // Taken out of the series, or moved: a moved night is a gig of its own that says which date it took (357).
      const moved = await supabase.from('events').select('id, band_id, status, created_by').eq('parent_event_id', eventId).eq('moved_from', date!.slice(0, 10)).limit(1);
      if (moved.error) return 'unknown';
      const night = (moved.data as ({ id: string } & NonNullable<typeof row>)[] | null)?.[0];
      if (!night || isCancelledStatus(night.status)) return 'no';
      [row, id] = [night, night.id];
    }
    if (!row.band_id) return row.created_by === userId ? 'yes' : 'no';
    const [band, lineup] = await Promise.all([
      supabase.from('band_members').select('role').eq('band_id', row.band_id).eq('user_id', userId).maybeSingle(),
      supabase.from('event_members').select('status').eq('event_id', id).eq('user_id', userId).maybeSingle(),
    ]);
    if (band.error || lineup.error) return 'unknown';
    if (!band.data) return 'no';
    if ((band.data as { role: string }).role === 'admin') return 'yes';
    const mine = lineup.data as { status: string | null } | null;
    if (mine) return mine.status === 'declined' ? 'no' : 'yes';
    const todo = await knowsTodoOn(userId, id);
    return todo === null ? 'unknown' : todo ? 'yes' : 'no';
  } catch {
    return 'unknown';
  }
}
