/**
 * Who a lineup saved offline takes off is told once it is saved, as online: the
 * people it added had their queued invite, the ones it removed heard nothing.
 * The notification ids are fixed, so a second run adds nothing.
 */
import { supabase } from '@/lib/supabase';
import { isSurelyOver } from '@/lib/gigTiming';
import { notifyEventMembersRemoved } from '@/lib/services/notifications';
import { newLocalId } from '@/lib/sessionUser';

export interface QueuedRemoval {
  bandId: string;
  eventType: string;
  actorId: string;
  actorName: string;
  /** Who is to be told: found on the lineup before they are taken off (not the admin who edits, not who had declined). */
  ids: string[];
  /** This edit's: fixes the notifications' ids. */
  noticeId: string;
}

export const newQueuedRemoval = (removal: Omit<QueuedRemoval, 'noticeId' | 'ids'> & { ids?: string[]; noticeId?: string }): QueuedRemoval => ({
  ids: [],
  ...removal,
  noticeId: removal.noticeId ?? newLocalId(),
});

export async function sendQueuedRemoval(eventId: string, removal: QueuedRemoval): Promise<void> {
  if (removal.ids.length === 0) return;
  const { data: row, error } = await supabase.from('events').select('title, band_id, event_date, start_time, end_time, is_recurring').eq('id', eventId).maybeSingle();
  if (error) throw error;
  if (!row) return;
  const ev = row as { title?: string | null; band_id?: string | null; event_date: string; start_time?: string | null; end_time?: string | null; is_recurring?: boolean | null };
  if (!ev.is_recurring && isSurelyOver({ date: ev.event_date, start: ev.start_time, end: ev.end_time, band: ev.band_id ?? removal.bandId })) return;
  const { data, error: lineupError } = await supabase.from('event_members').select('user_id').eq('event_id', eventId);
  if (lineupError) throw lineupError;
  // Put back since, or never taken off.
  const on = new Set(((data || []) as { user_id: string }[]).map((r) => r.user_id));
  const to = removal.ids.filter((id) => !on.has(id));
  if (to.length === 0) return;
  const sent = await notifyEventMembersRemoved(removal.bandId, eventId, ev.title || 'Event', ev.event_date, removal.eventType, removal.actorId, removal.actorName, to, removal.noticeId);
  if (sent?.error) throw sent.error;
}
