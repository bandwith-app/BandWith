/**
 * The invitation an answer given on a row is for (Home, the inbox, the Calendar). The unread
 * notice of that event; without one (cleared, read before, never sent), the event itself, with
 * its band: that band's admins are the ones to tell.
 */
import type { EventItem } from '@/app/data/events';
import type { Notification } from '@/lib/services/notifications';
import { isResidencyInvite } from '@/lib/inviteWhen';
import type { QueuedRsvp } from '@/lib/offline/syncQueue';

/** What an answer is about, as the notices name it. */
export const eventTypeOf = (ev: { status?: string }): QueuedRsvp['eventType'] =>
  ev.status === "REHEARSAL" ? "rehearsal" : ev.status === "QUOTE" || ev.status === "QUOTED" ? "quote" : "gig";

export function rowInviteOf(eventId: string, notices: readonly Notification[] | null | undefined, events: readonly EventItem[]): Notification {
  const own = (notices || []).filter((n) => n.type === 'event_invite' && n.data?.event_id === eventId && !isResidencyInvite(n.data));
  const notice = own.find((n) => !n.read) ?? own[0];
  const ev = events.find((e) => e.eventId === eventId);
  if (notice) return notice.band_id || !ev?.band_id ? notice : { ...notice, band_id: ev.band_id };
  return {
    id: '', type: 'event_invite', title: ev?.title ?? '', body: '', band_id: ev?.band_id, read: true, created_at: '',
    data: { event_id: eventId, event_title: ev?.title, event_type: ev ? eventTypeOf(ev) : 'gig', event_date: ev?.date },
  } as unknown as Notification;
}
