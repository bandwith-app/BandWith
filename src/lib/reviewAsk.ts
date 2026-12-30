/**
 * When the app may ask the store for its star card (StoreKit, Play In-App Review). The store decides
 * whether anything shows: we never draw stars, never ask a question first, never offer anything, and
 * never learn or write whether it was shown or a review was left.
 *
 * Here: the event, the person, the dates and what this device remembers (`reviewDue`, pure). What is
 * on the screen (a sheet, Live, another card) is the line everything that opens by itself waits in
 * (lib/autoOpen, the last place in it).
 */
import { isCancelledGig } from './eventStatus';
import { eventEndsAt, isTonight } from './livePack';
import { itemOnNight } from './oneNight';
import { isSkippedOccurrence } from './recurrenceSkips';
import { repeatDates } from './recurrence';
import { YEAR_MS, dayKey, whoKey, type ReviewMemory } from './reviewMemory';

/** A date as the lists show it (EventItem): only what the question looks at. */
export interface ReviewEvent {
  status: string;
  eventType?: string;
  date: string;
  time?: string;
  endTime?: string;
  cancelled?: boolean;
  myAnswer?: 'in' | 'out' | 'ask';
  onNight?: Record<string, { myAnswer?: 'in' | 'out' | 'ask'; goingCount: number; bookedUserIds: string[] }>;
  band_id?: string;
  createdBy?: string;
  is_recurring?: boolean;
  recurrence_rule?: unknown;
}

const DAY_MS = 86_400_000;
export const ASKS_A_YEAR = 3;
/** An account younger than this is still finding its way around. */
export const NEW_ACCOUNT_DAYS = 7;
/** The day after starts in the morning, not in the small hours after the gig. */
export const FROM_HOUR = 6;

const daysFrom = (d: Date, n: number): string => dayKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12));

/** The event as it is on `day`, if it happens then (a repeating rehearsal on one of its dates). */
export function eventOn<T extends ReviewEvent>(e: T, day: string): T | null {
  const base = (e.date || '').slice(0, 10);
  if (e.is_recurring && e.recurrence_rule) {
    const rule = e.recurrence_rule as Parameters<typeof repeatDates>[1];
    if (isSkippedOccurrence(e, day)) return null;
    if (base !== day) {
      if (!base || base > day) return null;
      const [y, m, d] = day.split('-').map(Number);
      const next = repeatDates(base, rule, new Date(y, m - 1, d), 1, day)[0];
      if (!next || dayKey(next) !== day) return null;
    }
    return itemOnNight({ ...e, date: day }, day);
  }
  return base === day ? e : null;
}

const times = (e: ReviewEvent) => ({ event_date: e.date.slice(0, 10), start_time: e.time || undefined, end_time: e.endTime || undefined });

const calledOff = (e: ReviewEvent) => !!e.cancelled || isCancelledGig(e);

/** A gig or a rehearsal: never a quote, a draft or a lesson. */
const playing = (e: ReviewEvent) => (e.status === 'CONFIRMED' || e.status === 'REHEARSAL') && e.eventType !== 'other';

const tookPart = (e: ReviewEvent, userId: string) =>
  e.myAnswer === 'in' || (!e.band_id && e.createdBy === userId && e.myAnswer !== 'out');

/** Over: past its end; with no end time, past its day and four hours after it starts. */
function isOver(e: ReviewEvent, now: Date): boolean {
  const t = times(e);
  let end = eventEndsAt(t).getTime();
  if (!t.end_time && t.start_time) {
    const [h, m] = t.start_time.split(':').map(Number);
    const [y, mo, d] = t.event_date.split('-').map(Number);
    end = Math.max(end, new Date(y, mo - 1, d, h + 4, m || 0).getTime());
  }
  return now.getTime() > end;
}

/**
 * Not today: a gig or a rehearsal of any of their bands has the day (confirmed or still open, whoever
 * is on it), one after midnight is within 6 hours, or last night's is still on.
 */
export function dayTaken(events: readonly ReviewEvent[], now: Date): boolean {
  return events.some((e) => {
    const has = (n: number) => {
      const on = eventOn(e, daysFrom(now, n));
      return on && on.eventType !== 'other' && !calledOff(on) ? on : null;
    };
    if (has(0)) return true;
    const next = has(1);
    if (next?.time && isTonight(times(next), now)) return true;
    const last = has(-1);
    return !!last && isTonight(times(last), now);
  });
}

/** Yesterday they played or rehearsed. */
export function playedYesterday(events: readonly ReviewEvent[], userId: string, now: Date): boolean {
  if (now.getHours() < FROM_HOUR) return false;
  const day = daysFrom(now, -1);
  return events.some((e) => {
    const on = eventOn(e, day);
    return !!on && playing(on) && !calledOff(on) && tookPart(on, userId) && isOver(on, now);
  });
}

export interface ReviewInput {
  now: Date;
  userId: string | null | undefined;
  accountCreatedAt: string | null | undefined;
  platform: string;
  /** Android: the Google Play build (a copy from anywhere else never asks). iOS: true. */
  fromStore: boolean;
  /** Null: not read yet, or none (the web). */
  version: string | null;
  demo: boolean;
  online: boolean;
  events: readonly ReviewEvent[];
  memory: ReviewMemory;
}

export function reviewDue(i: ReviewInput): boolean {
  if (i.platform !== 'ios' && i.platform !== 'android') return false;
  if (!i.fromStore || i.demo || !i.online || !i.version || !i.userId) return false;

  const today = dayKey(i.now);
  // Not on the first day this device knows them: a first session, or a reinstall that lost the rest.
  const first = i.memory.first[whoKey(i.userId)];
  if (!first || first >= today) return false;
  const born = Date.parse(i.accountCreatedAt ?? '');
  if (!(i.now.getTime() - born >= NEW_ACCOUNT_DAYS * DAY_MS)) return false;

  if (i.memory.trouble === today) return false;

  // The device's store account is what the store counts, so is this: every person on it together.
  // An ask dated after now means the clock was put back: nothing more until it is past it again.
  const now = i.now.getTime();
  if (i.memory.asks.some((a) => a.at > now || a.version === i.version)) return false;
  if (i.memory.asks.filter((a) => now - a.at < YEAR_MS).length >= ASKS_A_YEAR) return false;

  return !dayTaken(i.events, i.now) && playedYesterday(i.events, i.userId, i.now);
}
