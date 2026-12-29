/**
 * The invites of a lineup saved offline (#742 R4): sent by the sync, after
 * the lineup, from what is on the server then. Kept in the queue with the
 * other extras, so closing the app does not lose them; the notification ids
 * are fixed (inviteIds), so a second run adds nothing.
 */
import { supabase } from '@/lib/supabase';
import { showAppToast } from '@/lib/appToast';
import { t } from '@/lib/i18n';
import { isSurelyOver } from '@/lib/gigTiming';
import { inviteFees, readFees } from '@/lib/eventInvites';
import { saveEventLineup, type LineupRow } from '@/lib/services/eventMemberMoney';
import { notifyEventMembersCreated } from '@/lib/services/notifications';

export interface QueuedInvite {
  bandId: string;
  eventType: string;
  actorId: string;
  actorName: string;
  /** An edit: only those it added. Missing: everyone on the lineup still to answer. */
  ids?: string[];
  /** A rehearsal for the whole band, with no lineup. */
  wholeBand?: boolean;
  memberFees?: Record<string, number>;
  feeTbd?: boolean;
}

/**
 * A new gig's lineup that may never have been written (the app closed right after the gig was made):
 * written while nobody but its maker is on it. With anyone on it, it was, or someone chose since.
 */
export async function saveQueuedLineup(eventId: string, rows: LineupRow[], actorId?: string): Promise<void> {
  const { data: row, error } = await supabase.from('events').select('status').eq('id', eventId).maybeSingle();
  if (error) throw error;
  if (!row || (row as { status?: string | null }).status === 'cancelled') return;
  const { data, error: readError } = await supabase.from('event_members').select('user_id').eq('event_id', eventId);
  if (readError) throw readError;
  if (((data || []) as { user_id: string }[]).some((r) => r.user_id !== actorId)) return;
  const { error: saveError } = await saveEventLineup(eventId, rows);
  if (saveError) throw saveError;
}

/** What was written with no signal and only went out once its day was gone: nobody is notified of it, and that is said. */
export const tellNobodyTold = (title: string | null | undefined): void => {
  showAppToast(t('Nobody was notified about "{title}": its date has passed.', { title: title || t('Untitled event') }), 'error');
};

export async function sendQueuedInvite(eventId: string, invite: QueuedInvite): Promise<void> {
  const { data: row, error } = await supabase
    .from('events')
    .select('title, band_id, event_date, start_time, end_time, venue_name, status, is_recurring')
    .eq('id', eventId)
    .maybeSingle();
  if (error) throw error;
  if (!row) return;
  const ev = row as { title?: string | null; band_id?: string | null; event_date: string; start_time?: string | null; end_time?: string | null; venue_name?: string | null; status?: string | null; is_recurring?: boolean | null };
  // Never for one cancelled or a draft.
  if (ev.status === 'cancelled' || ev.status === 'draft') return;
  const { data, error: lineupError } = await supabase.from('event_members').select('user_id, status').eq('event_id', eventId);
  if (lineupError) throw lineupError;
  const lineup = (data || []) as { user_id: string; status?: string | null }[];
  const to = lineup
    .filter((r) => (r.status || 'pending') === 'pending' && r.user_id !== invite.actorId && (!invite.ids || invite.ids.includes(r.user_id)))
    .map((r) => r.user_id);
  // An empty list is the whole band to the notifier.
  if (to.length === 0 && !(invite.wholeBand && lineup.length === 0)) return;
  // Nor for one over (on its band's clock): it was written in time and went too late, so who wrote it is told.
  if (!ev.is_recurring && isSurelyOver({ date: ev.event_date, start: ev.start_time, end: ev.end_time, band: ev.band_id ?? invite.bandId })) return tellNobodyTold(ev.title);
  // The fees as they are now: one changed since would contradict "Your fee changed" (#742 T3).
  const fees = await readFees(eventId);
  const sent = await notifyEventMembersCreated(
    invite.bandId,
    eventId,
    ev.title || 'Event',
    ev.event_date,
    ev.start_time ? ev.start_time.slice(0, 5) : null,
    invite.eventType,
    invite.actorId,
    invite.actorName,
    to,
    { venue: ev.venue_name || undefined, ...inviteFees(invite.memberFees ?? {}, !!invite.feeTbd, { fees }), once: true },
  );
  if (sent?.error) throw sent.error;
}
