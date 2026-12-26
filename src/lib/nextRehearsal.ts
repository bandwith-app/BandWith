/**
 * 2.0: a new rehearsal opens on a real proposal: the next day with nothing in
 * the calendar, at the time and place the band usually rehearses. Read from the
 * calendar already on this phone, so it is there at once and never moves by
 * itself while the page is open.
 */
import { addDaysLocal as addDays } from '@/lib/assetStatus';
import { isCancelledGig } from '@/lib/eventStatus';
import { daysOf } from '@/lib/recurrenceSkips';
import { recentRehearsalPlaces, type PlaceSourceEvent, type RehearsalPlace } from '@/lib/rehearsalPlaces';
import { toMinutes } from '@/lib/freeSlots';

export interface PlannedEvent extends PlaceSourceEvent {
  eventId?: string;
  band_id?: string | null;
  title?: string;
  time?: string;
  endTime?: string;
  cancelled?: boolean;
  is_recurring?: boolean;
  recurrence_rule?: unknown;
}

export interface RehearsalProposal {
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM */
  start: string;
  end: string;
  place: RehearsalPlace | null;
  /** The first day stepped over, and what is on it. */
  over: { day: string; event: PlannedEvent } | null;
}

/** A year ahead: further than anybody plans a rehearsal. */
const LOOK_AHEAD = 366;
/** The rehearsals "usual" is read from. */
const USUAL_FROM = 6;

const isRehearsal = (e: PlannedEvent) => e.eventType === 'rehearsal' || (e.status || '').toUpperCase() === 'REHEARSAL';
const minutesOf = (e: PlannedEvent) => toMinutes(e.time) ?? 24 * 60;

/** Day → what is on it, the earliest first (repeating rehearsals on each of their dates). */
function calendarFrom(events: readonly PlannedEvent[], from: string): Map<string, PlannedEvent> {
  const map = new Map<string, PlannedEvent>();
  const to = addDays(from, LOOK_AHEAD);
  for (const e of events) {
    if (isCancelledGig(e)) continue;
    for (const day of daysOf(e, from, to)) {
      const had = map.get(day);
      if (!had || minutesOf(e) < minutesOf(had)) map.set(day, e);
    }
  }
  return map;
}

/** What the calendar has on `day`, or null. */
export function takenBy(events: readonly PlannedEvent[] | undefined, day: string): PlannedEvent | null {
  if (!day) return null;
  return calendarFrom(events ?? [], day).get(day) ?? null;
}

/** The first day after `after` with nothing on it (and before `before`), or null. */
export function nextFreeDay(events: readonly PlannedEvent[] | undefined, after: string, before?: string | null): string | null {
  const taken = calendarFrom(events ?? [], after);
  for (let i = 1; i <= LOOK_AHEAD; i++) {
    const day = addDays(after, i);
    if (before && day >= before) return null;
    if (!taken.has(day)) return day;
  }
  return null;
}

/** Monday and Sunday of the week `day` is in (as the band's poll shows it). */
export function weekOf(day: string): [string, string] {
  const weekday = new Date(`${day}T12:00:00`).getDay();
  const monday = addDays(day, -((weekday + 6) % 7));
  return [monday, addDays(monday, 6)];
}

/**
 * Fewer than half can come on `date`: the day of the same week most of them can,
 * with nothing on it, the nearest first. Null when that day is no better.
 */
export function betterDay(input: {
  date: string;
  /** YYYY-MM-DD */
  today: string;
  free: ReadonlyMap<string, { free: number; total: number }> | null | undefined;
  events: readonly PlannedEvent[] | undefined;
  /** The gig it prepares: never on its day or after. */
  before?: string | null;
}): { day: string; free: number; total: number } | null {
  const { date, today, free } = input;
  const now = free?.get(date);
  if (!now || now.total === 0 || now.free * 2 >= now.total) return null;
  const [monday] = weekOf(date);
  const before = input.before?.slice(0, 10);
  const far = (d: string) => Math.abs(Date.parse(d) - Date.parse(date));
  let best: { day: string; free: number; total: number } | null = null;
  for (let i = 0; i < 7; i++) {
    const day = addDays(monday, i);
    const count = free?.get(day);
    if (!count || day === date || day < today || (before && day >= before) || count.free <= now.free) continue;
    if (best && (count.free < best.free || (count.free === best.free && far(day) >= far(best.day)))) continue;
    if (takenBy(input.events, day)) continue;
    best = { day, free: count.free, total: count.total };
  }
  return best;
}

const hhmm = (v: string | undefined) => (/^\d{2}:\d{2}/.test(v || '') ? v!.slice(0, 5) : null);

/** The value most of them have; as many of each: the latest one's. */
function mostCommon<T>(list: T[], keyOf: (v: T) => string): T | null {
  const count = new Map<string, number>();
  list.forEach((v) => count.set(keyOf(v), (count.get(keyOf(v)) ?? 0) + 1));
  return list.reduce<T | null>((best, v) => (best === null || count.get(keyOf(v))! > count.get(keyOf(best))! ? v : best), null);
}

/** This band's own rehearsals, latest date first. */
export const bandRehearsals = <E extends PlannedEvent>(events: readonly E[] | undefined, bandId?: string | null): E[] =>
  (events ?? [])
    .filter((e) => isRehearsal(e) && (!bandId || !e.band_id || e.band_id === bandId))
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

export function proposeRehearsal(input: {
  events: readonly PlannedEvent[] | undefined;
  bandId?: string | null;
  /** YYYY-MM-DD */
  today: string;
  /** A day picked before opening the page: kept as it is. */
  day?: string | null;
  /** The gig it prepares: never on its day or after. */
  before?: string | null;
}): RehearsalProposal {
  const { today } = input;
  const events = input.events ?? [];
  const last = bandRehearsals(events, input.bandId).slice(0, USUAL_FROM);
  const times = mostCommon(
    last.flatMap((e) => {
      const start = hhmm(e.time);
      return start ? [{ start, end: hhmm(e.endTime) }] : [];
    }),
    (v) => `${v.start}-${v.end}`,
  );
  const start = times?.start ?? '20:00';
  const plus2 = ((toMinutes(start) ?? 0) + 120) % 1440;
  const end = times?.end ?? `${String(Math.floor(plus2 / 60)).padStart(2, '0')}:${String(plus2 % 60).padStart(2, '0')}`;
  const place = mostCommon(last.flatMap((e) => recentRehearsalPlaces([e], 1)), (p) => p.name.toLowerCase());
  const usual = { start, end, place };

  if (input.day) return { date: input.day, ...usual, over: null };
  const before = input.before && input.before.slice(0, 10) >= today ? input.before.slice(0, 10) : null;
  const date = nextFreeDay(events, today, before) ?? (before && addDays(before, -1) >= today ? addDays(before, -1) : today);
  const tomorrow = addDays(today, 1);
  const on = date > tomorrow ? takenBy(events, tomorrow) : null;
  return { date, ...usual, over: on ? { day: tomorrow, event: on } : null };
}
