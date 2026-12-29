/**
 * Clock times of a gig on its calendar day. A show often ends after midnight
 * (21:00–02:00): a time earlier than the step before it belongs to the next
 * day, and the gig is not over (nor "past") until it really ends.
 */

const DAY = /^(\d{4})-(\d{2})-(\d{2})/;
const CLOCK = /^(\d{1,2}):(\d{2})/;

/** Local midnight of a YYYY-MM-DD day (new Date('2026-12-12') would be UTC). */
function localDay(date?: string): Date | null {
  const m = date ? DAY.exec(date) : null;
  return m ? new Date(+m[1], +m[2] - 1, +m[3], 0, 0, 0, 0) : null;
}

/**
 * Each "HH:MM" step as a date on the event day, in order. A step earlier than
 * the previous one moves to the next day. Missing or unreadable steps are null.
 */
export function timelineDates(date: string | undefined, times: (string | null | undefined)[]): (Date | null)[] {
  const day = localDay(date);
  let offsetDays = 0;
  let prev: number | null = null;
  return times.map((time) => {
    const m = time ? CLOCK.exec(time) : null;
    if (!day || !m) return null;
    const minutes = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    if (prev != null && minutes < prev) offsetDays += 1;
    prev = minutes;
    const d = new Date(day);
    d.setDate(d.getDate() + offsetDays);
    d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
    return d;
  });
}

/** When the gig ends: its end time, on the next day when it passes midnight. Null without an end time. */
export function gigEndsAt(date: string | undefined, start?: string | null, end?: string | null): Date | null {
  if (!end) return null;
  return timelineDates(date, [start, end])[1];
}

export interface GigTimes {
  date?: string;
  /** Start time; leave out when the gig has none (not an invented default). */
  start?: string | null;
  end?: string | null;
  /** Whose gig it is (band id): it is over only when it is on the band's clock too. */
  band?: string | null;
}

/** The time zone of each of my bands (BandContext, kept offline with them). A band not in it goes by the phone's clock. */
const zones = new Map<string, string>();
export function setBandZones(bands: readonly { id: string; time_zone?: string | null }[]): void {
  zones.clear();
  for (const b of bands) if (b.time_zone) zones.set(b.id, b.time_zone);
}

const DAY_MS = 86_400_000;

/** The time on the band's wall clock; null when its zone isn't known. */
function bandClock(gig: GigTimes, now: Date): Date | null {
  const zone = gig.band ? zones.get(gig.band) : undefined;
  return zone ? clockIn(zone, now) : null;
}

/**
 * Has `moment` (as the gig's clock writes it) come? On the phone's clock AND on the band's: at midnight in
 * Madrid, tonight's gig of a New York band has not begun.
 */
function hasCome(moment: Date, gig: GigTimes, now: Date): boolean {
  if (now < moment) return false;
  // No two zones are farther apart than this.
  if (now.getTime() - moment.getTime() > 1.2 * DAY_MS) return true;
  const there = bandClock(gig, now);
  return !there || there >= moment;
}

/** First moment after the event day. */
function dayAfter(date?: string): Date | null {
  const day = localDay(date);
  if (!day) return null;
  day.setDate(day.getDate() + 1);
  return day;
}

/** Its day's end, or the show's when it runs past midnight. */
function overFrom(gig: GigTimes): Date | null {
  const next = dayAfter(gig.date);
  if (!next) return null;
  const ends = gigEndsAt(gig.date, gig.start, gig.end);
  return ends && ends > next ? ends : next;
}

/**
 * The gig is over: its day has ended and, for a show that runs past midnight,
 * so has the show, on the phone's clock and on the band's. A same-day end time
 * never makes it over before midnight.
 */
export function isGigOver(gig: GigTimes, now: Date = new Date()): boolean {
  const over = overFrom(gig);
  return !!over && hasCome(over, gig, now);
}

/**
 * The time to read this gig's day by: the phone's; once the gig is over there but not on the band's
 * clock, the band's. So "Today" and what comes next agree with a gig that isn't over.
 */
export function gigNow(gig: GigTimes, now: Date = new Date()): Date {
  const over = overFrom(gig);
  return over && now >= over && !isGigOver(gig, now) ? bandClock(gig, now) ?? now : now;
}

/** A show runs late: Live stays within reach this long after the written end… */
const LATE_HOURS = 3;
/** …and with no end written, until this hour of the next morning. */
const LATE_UNTIL_HOUR = 6;

/**
 * The gig counts as over but its band may still be on stage: nobody is locked
 * out of Live. Only Live reads this; money, lists and the "after" steps go by
 * isGigOver.
 */
export function runsLate(gig: GigTimes, now: Date = new Date()): boolean {
  if (!isGigOver(gig, now)) return false;
  const ends = gigEndsAt(gig.date, gig.start, gig.end);
  const until = ends ? new Date(ends.getTime() + LATE_HOURS * 3_600_000) : dayAfter(gig.date)!;
  if (!ends) until.setHours(LATE_UNTIL_HOUR);
  return !hasCome(until, gig, now);
}

/**
 * From when the show has been played: nobody is asked for its money while the band may still be on stage. Over by
 * its end time (isGigOver); with no times to tell, from noon of the next day. Null without a day.
 */
export function playedFrom(gig: GigTimes): Date | null {
  const next = dayAfter(gig.date);
  if (!next) return null;
  if (!gig.start || !gig.end) {
    next.setHours(12);
    return next;
  }
  const ends = gigEndsAt(gig.date, gig.start, gig.end);
  return ends && ends > next ? ends : next;
}

export function hasPlayed(gig: GigTimes, now: Date = new Date()): boolean {
  const from = playedFrom(gig);
  return !!from && hasCome(from, gig, now);
}

/** The moment hasPlayed turns true, on the phone's clock: later when the band's is behind. */
export function playedAt(gig: GigTimes, now: Date = new Date()): Date | null {
  const from = playedFrom(gig);
  const there = from && bandClock(gig, now);
  return there ? new Date(from.getTime() + Math.max(0, Math.round((now.getTime() - there.getTime()) / 60_000) * 60_000)) : from;
}

/** Gig day: the event's date, and the hours after midnight while the show is still on. */
export function isLiveDay(gig: GigTimes, now: Date = new Date()): boolean {
  const day = localDay(gig.date);
  if (!day) return false;
  return now >= day && !isGigOver(gig, now);
}

/** One reader a zone: making one is slow, and lists ask for every row. Null: a zone this browser doesn't know. */
const readers = new Map<string, Intl.DateTimeFormat | null>();
function readerFor(timeZone: string): Intl.DateTimeFormat | null {
  if (!readers.has(timeZone)) {
    let reader: Intl.DateTimeFormat | null = null;
    try {
      reader = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hourCycle: 'h23' });
    } catch {
      /* unknown here */
    }
    readers.set(timeZone, reader);
  }
  return readers.get(timeZone) ?? null;
}

/** The wall clock in a zone, as a local Date; null when this browser doesn't know the zone. */
function clockIn(timeZone: string, now: Date): Date | null {
  const parts = readerFor(timeZone)?.formatToParts(now);
  if (!parts) return null;
  const at = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return new Date(at('year'), at('month') - 1, at('day'), at('hour'), at('minute'), at('second'));
}

/**
 * The wall clock in a band's time zone, as a local Date, for what the server
 * decides on the band's clock (290 bw_event_over). No zone, or one this browser
 * does not know: New York, as bw_band_time_zone.
 */
export function wallClockIn(timeZone: string | null | undefined, now: Date = new Date()): Date {
  return (timeZone ? clockIn(timeZone, now) : null) ?? clockIn('America/New_York', now) ?? now;
}
