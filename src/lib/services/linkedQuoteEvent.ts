import { supabase } from '@/lib/supabase';
import { updateEvent } from '@/lib/services/events';

/**
 * The event of a quote edited from it (AuthenticatedApp's linked-quote save).
 * Title, place, client and fee always follow the quote; the day and start
 * time only while the gig is still on hold (tentative). A gig another admin
 * confirmed meanwhile keeps them: moving it would ask everyone's yes again
 * (258). Third review of 5363f52c3: the app only knew of a confirmation when
 * the lineup changed too. The status check is in the update itself, so a
 * confirmation between a read and a write cannot slip through.
 */
export async function updateLinkedQuoteEvent(
  eventId: string,
  fields: Record<string, unknown>,
  when: { event_date: string | null | undefined; start_time: string | null },
): Promise<{ error: Error | null }> {
  const { error } = await updateEvent(eventId, fields as never);
  if (error) return { error };
  const { error: whenErr } = await supabase
    .from('events')
    .update({ ...(when.event_date ? { event_date: when.event_date } : {}), start_time: when.start_time })
    .eq('id', eventId)
    .eq('status', 'tentative');
  return { error: (whenErr as Error | null) ?? null };
}
