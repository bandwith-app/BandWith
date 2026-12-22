/**
 * An edit never changes a gig's status (follow-up of 12-20 #75). The Edit page
 * sent "confirmed" with every save, so a form left open while another admin
 * cancelled the gig put it back on, and a quote's date confirmed meanwhile
 * became a hold again. The status is not sent any more; a gig cancelled while
 * it was being edited is said, and putting it back on is its own step
 * (gigStatus.ts, "Put the gig back").
 */
import { supabase } from '@/lib/supabase';
import { isCancelledStatus } from '@/lib/eventStatus';

/** What the edit was made on: only a gig can be put back on (a quote's date would become a gig). */
export type EditedAs = 'gig' | 'quote';

/** The code of a queued edit refused because the event was cancelled meanwhile. */
export const EVENT_CANCELLED = 'BW_EVENT_CANCELLED';

/** null: nothing to check (a rehearsal, or it was open as cancelled already). */
export function editedAs(event: { status?: string | null; cancelled?: boolean } | null | undefined): EditedAs | null {
  const status = String(event?.status ?? '').toUpperCase();
  if (!event || event.cancelled || isCancelledStatus(status) || status === 'REHEARSAL') return null;
  return status === 'QUOTE' || status === 'QUOTED' ? 'quote' : 'gig';
}

/** Whether the event is cancelled now. Throws when it can't be read. */
export async function isCancelledNow(eventId: string): Promise<boolean> {
  const { data, error } = await supabase.from('events').select('id, status').eq('id', eventId).maybeSingle();
  if (error) throw error;
  return isCancelledStatus((data as { status?: string | null } | null)?.status);
}
