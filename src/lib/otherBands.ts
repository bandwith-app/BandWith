/**
 * What the person's other bands ask, for Home's "Your turn" (2.0). An invitation or a
 * rehearsal poll of a band that isn't on screen used to come up as a pop-up only; now it
 * is a row like the others, with that band's name. The events are the calendar's own
 * (it has every band's), the polls the ones the notices speak of.
 */
import { occurrenceOn } from '@/lib/recurrenceSkips';
import { notificationBandId } from '@/lib/notificationRouting';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';

export interface OtherBandsAsk<E, P> {
  events: Array<E & { bandName: string }>;
  polls: Array<P & { bandName: string }>;
}

interface BandEvent {
  id: string;
  band_id?: string | null;
  event_type?: string | null;
  status?: string | null;
  event_date?: string | null;
  is_recurring?: boolean | null;
  recurrence_rule?: unknown;
}

/** The confirmed gigs and rehearsals of the other bands; a repeating one on its next date. A possible gig has its own row (date holds). */
export function otherBandEvents<E extends BandEvent>(events: readonly E[], bandId: string | null | undefined, names: Record<string, string>, today: string): Array<E & { bandName: string }> {
  if (!bandId) return [];
  const out: Array<E & { bandName: string }> = [];
  for (const e of events) {
    if (!e.band_id || e.band_id === bandId || !names[e.band_id]) continue;
    const status = (e.status || '').toLowerCase();
    const rehearsal = (e.event_type || '').toLowerCase() === 'rehearsal' || status === 'rehearsal';
    if (status === 'cancelled' || (!rehearsal && status !== 'confirmed' && status !== 'completed')) continue;
    const next = e.is_recurring ? occurrenceOn({ date: e.event_date ?? '', is_recurring: true, recurrence_rule: e.recurrence_rule }, null, today)?.date : null;
    out.push({ ...e, ...(next ? { event_date: next } : {}), bandName: names[e.band_id] });
  }
  return out;
}

interface PollNotice {
  type: string;
  read?: boolean | null;
  band_id?: string | null;
  data?: Record<string, unknown> | null;
}

/** The polls the other bands' unread notices speak of: poll id → band id. */
export function otherBandPolls(notices: readonly PollNotice[] | null | undefined, bandId: string | null | undefined): Record<string, string> {
  const of: Record<string, string> = {};
  if (!bandId) return of;
  for (const n of notices ?? []) {
    const band = notificationBandId(n as never);
    const poll = n.type === 'rehearsal_poll' && !n.read ? n.data?.poll_id : null;
    if (poll && band && band !== bandId) of[String(poll)] = band;
  }
  return of;
}

export type OtherBands = OtherBandsAsk<Record<string, any> & BandEvent, RehearsalPoll>;
