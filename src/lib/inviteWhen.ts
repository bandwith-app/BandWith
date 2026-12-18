import { occurrenceOn, occursOn } from '@/lib/recurrenceSkips';

/**
 * The day and start time an invite sheet shows, and the answer is given for (Codex delta 12-17
 * H12, M4; Codex rev2 of #703 #1 #2).
 *
 * The invite notification keeps the date it was sent with: after the admin moves the gig, it
 * still says Friday. One version, shown and answered for: the event as the member's calendar has
 * it (refreshed from the server), else as read from the server; the notification's copy only
 * when neither is there, to show, never to answer for (`source: 'notification'`): the server
 * writes an answer only for the day and time read from the event (265).
 *
 * `time` null: the event has no start time. A repeating rehearsal is shown, and answered, on one
 * of its dates: the invitation's if it still is one, else the next one from today.
 */
export interface InviteWhen {
  date?: string;
  time?: string | null;
  source: 'event' | 'notification' | 'none';
}

type EventLike = {
  date?: string | null;
  time?: string | null;
  timeSet?: boolean;
  is_recurring?: boolean | null;
  recurrence_rule?: unknown;
};

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The date of the event the member is asked about: a repeating one's invited date, or its next one. */
const dayOf = (ev: EventLike, wanted: string | undefined, today: string): string | undefined => {
  const base = ev.date ? String(ev.date).slice(0, 10) : undefined;
  if (!base || !ev.is_recurring || !ev.recurrence_rule) return base;
  const asked = { date: base, is_recurring: ev.is_recurring, recurrence_rule: ev.recurrence_rule };
  if (wanted && occursOn(asked, wanted)) return wanted.slice(0, 10);
  return occurrenceOn(asked, undefined, today)?.date?.slice(0, 10) ?? base;
};

export const inviteWhen = (
  data: Record<string, unknown> | null | undefined,
  live?: EventLike | null,
  fetched?: EventLike | null,
  today: string = ymd(new Date()),
): InviteWhen => {
  const wanted = typeof data?.event_date === 'string' && data.event_date ? data.event_date : undefined;
  if (live?.date) return { date: dayOf(live, wanted, today), time: live.timeSet === false ? null : live.time || null, source: 'event' };
  if (fetched?.date) return { date: dayOf(fetched, wanted, today), time: fetched.time || null, source: 'event' };
  const time = typeof data?.event_time === 'string' && data.event_time ? data.event_time : data?.event_time === null ? null : undefined;
  return wanted ? { date: wanted, time, source: 'notification' } : { time, source: 'none' };
};

/**
 * An event row's start time as the server reads it, coalesce(start_time, "time") (Codex rev2 of
 * #703 #12: older rows have only "time"; the calendar showed them with no time and the answer was
 * checked against none). null: none set.
 */
export const eventStartTime = (e: { start_time?: string | null; time?: string | null }): string | null =>
  e.start_time || e.time || null;

/** The date an answer was given for, to tell the admins (rev2 #11): what the sheet showed, not the invitation's copy. */
export const answeredDate = (shown: InviteWhen | undefined, data: Record<string, unknown> | null | undefined): string | undefined =>
  shown?.date || (typeof data?.event_date === 'string' ? data.event_date : undefined) || undefined;
