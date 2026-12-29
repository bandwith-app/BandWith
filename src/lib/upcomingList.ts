/**
 * The rules Home and the Calendar share for "what is still coming up"
 * (Dec 20 feedback, block 4, cases 85 and 89).
 *
 * 85: an event stays until it ends, not until midnight: a show from 10 PM to
 *     1:30 AM is still on at 12:10 AM, with its Live button.
 * 89: one row per event (or per date of a repeating one), never one per
 *     title, day and time: two lessons at 5 PM in two studios are two rows.
 */
import { gigEndsAt, gigNow, isGigOver, runsLate } from './gigTiming';

/** The fields the lists read, in the database shape or the app's (EventItem / EventData). */
export interface UpcomingRow {
  id?: unknown;
  eventId?: unknown;
  occurrence_of?: unknown;
  band_id?: string | null;
  event_date?: string | null;
  date?: string | null;
  start_time?: string | null;
  time?: string | null;
  end_time?: string | null;
  endTime?: string | null;
  title?: string | null;
  load_in_time?: string | null;
  loadInTime?: string | null;
  soundcheck_time?: string | null;
  soundcheckTime?: string | null;
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** "YYYY-MM-DD" of the row ('' without a date). */
export const rowDay = (e: UpcomingRow): string => String(e.event_date || e.date || '').slice(0, 10);

/**
 * Not over: its day is today or later, or it began on an earlier day and has
 * not ended yet (a show past midnight). A row with no date stays, as before.
 * Which night of a repeating event comes next goes by this (lib/nextNight, the
 * server's twin); what Home and the Calendar list goes by stillOn.
 */
export function notOver(e: UpcomingRow, now: Date = new Date()): boolean {
  const day = rowDay(e);
  return !day || day >= ymd(now) || !isGigOver(rowTimes(e), now);
}

/**
 * Still on, for the lists: not over, or running late. As long as its page keeps
 * Live (gigTiming.runsLate), Home and the Calendar keep it too.
 */
export const stillOn = (e: UpcomingRow, now: Date = new Date()): boolean => notOver(e, now) || runsLate(rowTimes(e), now);

/** The row's day, written times and band, for gigTiming. */
export const rowTimes = (e: UpcomingRow) => ({ date: rowDay(e), start: e.start_time ?? e.time ?? null, end: e.end_time ?? e.endTime ?? null, band: e.band_id ?? null });

/** Its day is today: a gig over on the phone's clock and not on the band's is still tonight's. */
export const isToday = (e: UpcomingRow, now: Date = new Date()): boolean => !!rowDay(e) && rowDay(e) === ymd(gigNow(rowTimes(e), now));

/** Its day is gone and it isn't still on. */
export const isOver = (e: UpcomingRow, now: Date = new Date()): boolean => !notOver(e, now);

/** Began on an earlier day and is still on now (after midnight: before its end, or running late). */
export const endsAfterMidnightNow = (e: UpcomingRow, now: Date = new Date()): boolean => {
  const day = rowDay(e);
  return !!day && day < ymd(now) && stillOn(e, now);
};

/** When the band has to be there: load-in, else soundcheck, else the start (B4: a later show hid an earlier load-in). */
export function firstCall(e: UpcomingRow): { at: 'loadIn' | 'soundcheck' | 'start'; time: string } | null {
  const loadIn = e.load_in_time || e.loadInTime;
  if (loadIn) return { at: 'loadIn', time: loadIn };
  const soundcheck = e.soundcheck_time || e.soundcheckTime;
  if (soundcheck) return { at: 'soundcheck', time: soundcheck };
  const start = e.start_time || e.time;
  return start ? { at: 'start', time: start } : null;
}

/** Soonest first: the day, then what has ended already last, then the first call; no time said comes after the times. */
export const byFirstCall = (now: Date = new Date()) => (a: UpcomingRow, b: UpcomingRow): number => {
  const day = (e: UpcomingRow) => rowDay(e) || '9999-99-99';
  const done = (e: UpcomingRow) => {
    const ends = gigEndsAt(rowDay(e), e.start_time ?? e.time, e.end_time ?? e.endTime);
    return ends && gigNow(rowTimes(e), now) >= ends ? 1 : 0;
  };
  const call = (e: UpcomingRow) => firstCall(e)?.time.slice(0, 5).padStart(5, '0') ?? '99:99';
  return day(a).localeCompare(day(b)) || done(a) - done(b) || call(a).localeCompare(call(b));
};

/**
 * One key per event: the event (a repeating one's series) and the date. The
 * same event read twice (its row, its expanded date, the app's item for it)
 * has one key; two events never share one, whatever their title and time.
 */
export function eventKey(e: UpcomingRow): string {
  const id = e.occurrence_of ?? e.eventId ?? e.id;
  if (id == null || id === '') {
    return `~${String(e.title || '').trim().toLowerCase()}::${rowDay(e)}::${String(e.start_time || e.time || '').slice(0, 5)}`;
  }
  return `${String(id)}::${rowDay(e)}`;
}

/** The rows with one per eventKey, first one kept, order kept. */
export function onePerEvent<T extends UpcomingRow>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((e) => {
    const key = eventKey(e);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
