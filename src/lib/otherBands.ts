/**
 * What the person's other bands ask, for Home's "Your turn" (2.0). An invitation, a
 * rehearsal poll or proposal, or a possible gig of a band that isn't on screen used to come up as a pop-up only; now it
 * is a row like the others, with that band's name. The events are the calendar's own
 * (it has every band's), the polls the ones the notices speak of.
 */
import { occurrenceOn } from '@/lib/recurrenceSkips';
import { isQuoteStageEvent } from '@/lib/dateHoldRules';
import { notificationBandId } from '@/lib/notificationRouting';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';

export interface OtherBandsAsk<E, P> {
  events: Array<E & { bandName: string }>;
  /** `admin`: I'm an admin of that band, so a proposal there is mine to answer. */
  polls: Array<P & { bandName: string; admin?: boolean }>;
  /** The gigs not confirmed yet of the bands I'm an admin of (a member's come as date holds). */
  possible?: Array<E & { bandName: string }>;
}

interface BandEvent {
  id: string;
  band_id?: string | null;
  event_type?: string | null;
  status?: string | null;
  event_date?: string | null;
  is_recurring?: boolean | null;
  recurrence_rule?: unknown;
  quote_id?: string | null;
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

/** The gigs still to be confirmed of the other bands I'm an admin of. */
export function otherBandPossible<E extends BandEvent>(events: readonly E[], bandId: string | null | undefined, names: Record<string, string>, isAdminOf: (bandId: string) => boolean): Array<E & { bandName: string }> {
  if (!bandId) return [];
  return events.flatMap((e) =>
    e.band_id && e.band_id !== bandId && names[e.band_id] && isAdminOf(e.band_id) && (e.status || '').toLowerCase() !== 'draft' && isQuoteStageEvent(e)
      ? [{ ...e, bandName: names[e.band_id] }]
      : [],
  );
}

interface PollNotice {
  type: string;
  read?: boolean | null;
  band_id?: string | null;
  data?: Record<string, unknown> | null;
}

/** The polls the other bands' unread notices speak of, and the proposals where I'm an admin: poll id → band id. */
export function otherBandPolls(notices: readonly PollNotice[] | null | undefined, bandId: string | null | undefined, isAdminOf: (bandId: string) => boolean = () => false): Record<string, string> {
  const of: Record<string, string> = {};
  if (!bandId) return of;
  for (const n of notices ?? []) {
    const band = notificationBandId(n as never);
    const asks = n.type === 'rehearsal_poll' || (n.type === 'rehearsal_proposal' && !!band && isAdminOf(band));
    const poll = asks && !n.read ? n.data?.poll_id : null;
    if (poll && band && band !== bandId) of[String(poll)] = band;
  }
  return of;
}

export type OtherBands = OtherBandsAsk<Record<string, any> & BandEvent, RehearsalPoll>;
