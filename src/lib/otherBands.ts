/**
 * What the person's other bands ask, for Home's "Your turn" (2.0). An invitation, a
 * rehearsal poll or proposal, or a possible gig of a band that isn't on screen used to come up as a pop-up only; now it
 * is a row like the others, with that band's name. The events are the calendar's own
 * (it has every band's), the polls the ones the notices speak of.
 */
import { addDaysLocal } from '@/lib/assetStatus';
import { occurrenceOn } from '@/lib/recurrenceSkips';
import { cantOn } from '@/lib/oneNight';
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
    out.push({ ...e, ...(next ? { event_date: next, first_date: e.event_date } : {}), bandName: names[e.band_id] });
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

/** What Home says of a date in another band: never its price, its client, its quote or its notes. */
const SHOWN = ['id', 'band_id', 'series_id', 'event_type', 'status', 'title', 'event_date', 'start_time', 'end_time', 'load_in_time', 'soundcheck_time', 'venue_name', 'venue_city', 'venue_address', 'location', 'currency'] as const;

export type OtherDate = Partial<Record<(typeof SHOWN)[number], any>> & { /** Whose it is: not the band on screen. */ other: string; is_recurring: false; occurrence_of?: string };

/**
 * My own dates among them (walk C3): the ones I said yes to, for Home's two lists. Home is one band's, so tonight's
 * gig in the other band was nowhere on it from the moment it was accepted. What repeats is on its next date only.
 */
export function myOtherDates(events: OtherBandsAsk<Record<string, any> & BandEvent, unknown>['events'], lineups: Record<string, readonly { userId?: string; status?: string | null; cantNights?: readonly string[] }[]> | undefined, userId: string | null | undefined, today: string): OtherDate[] {
  if (!userId) return [];
  // Last night's too: a show past midnight is on until it ends, which the lists know (upcomingList).
  const from = addDaysLocal(today, -1);
  return events.flatMap((e) => {
    if (String(e.event_date ?? '').slice(0, 10) < from) return [];
    if (String(lineups?.[e.id]?.find((m) => m.userId === userId)?.status ?? '').toLowerCase() !== 'confirmed') return [];
    // The first of its nights I can make (355).
    const mine = lineups?.[e.id]?.find((m) => m.userId === userId);
    const series = { date: e.first_date ?? e.event_date, is_recurring: true, recurrence_rule: e.recurrence_rule };
    let day: string | undefined = String(e.event_date ?? '').slice(0, 10);
    while (e.is_recurring && day && cantOn(mine, day)) day = occurrenceOn(series, null, addDaysLocal(day, 1))?.date;
    if (e.is_recurring && !day) return [];
    const row = Object.fromEntries(SHOWN.filter((k) => e[k] != null).map((k) => [k, e[k]]));
    return [{ ...row, ...(e.is_recurring ? { event_date: day } : {}), other: e.bandName, is_recurring: false as const, ...(e.is_recurring ? { occurrence_of: e.id } : {}) }];
  });
}

/**
 * Home stays the home of one band: another band's date is the first only today or tomorrow, or when there is no other;
 * a later one waits its turn among what comes after.
 */
export function homeFirst<T extends { other?: string; event_date?: string | null; date?: string | null }>(rows: readonly T[], today: string): T[] {
  const tomorrow = addDaysLocal(today, 1);
  const i = rows.findIndex((r) => !r.other || String(r.event_date || r.date || '').slice(0, 10) <= tomorrow);
  return i > 0 ? [rows[i], ...rows.slice(0, i), ...rows.slice(i + 1)] : [...rows];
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
