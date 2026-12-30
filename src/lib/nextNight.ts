/**
 * What is still to come, and on which day: the one rule for every list of gigs and rehearsals to come.
 *
 * What repeats is ONE row, dated on its first night: read by that date it is gone once that night has
 * passed. So a list asks the server with `toCome` (the rows that repeat are read too) and keeps the rows
 * that still have a night, on that night.
 */
import { toLocalDateString } from './dates';
import { occurrenceOn, occursOn } from './recurrenceSkips';
import { notOver, rowDay, stillOn, type UpcomingRow } from './upcomingList';

export interface NightRow extends UpcomingRow {
  is_recurring?: boolean | null;
  recurrence_rule?: unknown;
}

/** What nextNight reads (the band for its clock, gigTiming). */
export const NIGHT_COLUMNS = 'band_id, event_date, start_time, end_time, is_recurring, recurrence_rule';

/** A day alone ("2027-01-09") is that day at noon. */
const asNow = (at: Date | string): Date => (typeof at === 'string' ? new Date(`${at.slice(0, 10)}T12:00:00`) : at);
/** Last night's day. */
const dayBefore = (d: Date) => toLocalDateString(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1));

/** From here on: a night still on past midnight is yesterday's and, with a phone 22 hours or more ahead of the band, one of two days ago. */
export const earliestOn = (d: Date) => toLocalDateString(new Date(d.getFullYear(), d.getMonth(), d.getDate() - 2));

/**
 * The night an event counts on: its own, or the next of its repeats still on (a night called off is left
 * out); last night's while it is still on past midnight. '' without a day yet; null when it is over.
 */
export function nextNight(e: NightRow, at: Date | string = new Date()): string | null {
  const first = rowDay(e);
  if (!first) return '';
  const now = asNow(at);
  const today = toLocalDateString(now);
  const from = (day: string) => occurrenceOn({ date: first, is_recurring: e.is_recurring, recurrence_rule: e.recurrence_rule }, null, day)?.date ?? null;
  for (const since of [earliestOn(now), dayBefore(now)]) {
    const last = from(since);
    if (last && (last >= today || notOver({ ...e, event_date: last }, now))) return last;
  }
  const next = from(today);
  return next && next >= today ? next : null;
}

/** What played last night, on that night: what repeats too, whose own date is its first. And one of the night before still on (earliestOn). */
export function lastNights<T extends NightRow>(rows: T[], at: Date | string = new Date()): T[] {
  const now = asNow(at);
  const on = (night: string) =>
    rows
      .filter((e) => occursOn({ date: rowDay(e), is_recurring: e.is_recurring, recurrence_rule: e.recurrence_rule }, night))
      .map((e) => (rowDay(e) === night ? e : { ...e, event_date: night }));
  return [...on(dayBefore(now)), ...on(earliestOn(now)).filter((e) => stillOn(e, now))];
}

/** For `.or()` on events: every row nextNight may keep (those with no day yet left out). */
export const toCome = (at: Date | string = new Date()): string => `event_date.gte.${earliestOn(asNow(at))},is_recurring.eq.true`;

/** The rows still to come, each with its `night`, soonest first. */
export function byNextNight<T extends NightRow>(rows: T[], at: Date | string = new Date()): (T & { night: string })[] {
  return rows
    .map((e) => ({ ...e, night: nextNight(e, at) }))
    .filter((e): e is T & { night: string } => e.night !== null)
    .sort((a, b) => (a.night || '9999').localeCompare(b.night || '9999'));
}
