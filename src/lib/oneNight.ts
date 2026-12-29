/**
 * "I can't" on one date of a repeating rehearsal (355). A person has one answer for all of it (their lineup
 * row) and, beside it, the nights they can't make: in for the others. Whoever reads a lineup for a day reads
 * it with `membersOn`; a list of dates reads each with `itemOnNight`.
 */
import { dateName, t } from '@/lib/i18n';
import { bookedUserIds, goingCount } from '@/lib/whoIsFree';
import { addDaysLocal } from '@/lib/assetStatus';
import { parseLocalDate } from '@/lib/dates';
import { occurrenceOn, occursOn } from '@/lib/recurrenceSkips';
import type { CoverableMember } from '@/lib/covers';
import type { GivenAnswer } from '@/lib/rowAnswer';
import type { OnNight } from '@/app/data/events';
import type { MyAnswer } from '@/app/components/calendar/DateRow';

export type { OnNight };

/** A person's answer for one night, as the server has it. */
export interface NightRow {
  event_id: string;
  user_id: string;
  night: string;
  answer: 'declined' | 'confirmed';
  /** The rehearsal's time when it was said: at another time it is another question. */
  start_time: string | null;
}

const hhmm = (time: string | null | undefined): string => String(time ?? '').slice(0, 5);
const dayOf = (day: string | null | undefined): string => String(day ?? '').slice(0, 10);

/** One night of one rehearsal, as an answer's id (rowAnswer). */
export const nightKey = (eventId: string, night: string): string => `${eventId}@${dayOf(night)}`;
export const ofNightKey = (id: string): { eventId: string; night: string } | null => {
  const m = id.match(/^(.+)@(\d{4}-\d{2}-\d{2})$/);
  return m ? { eventId: m[1], night: m[2] } : null;
};
/** The answer given for an event, or for one of its nights: a row that asks shows either. */
export function givenFor(given: Readonly<Record<string, GivenAnswer>>, eventId: string): GivenAnswer | undefined {
  return given[eventId] ?? Object.entries(given).find(([id]) => ofNightKey(id)?.eventId === eventId)?.[1];
}

export interface Nightly {
  /** The nights of a repeating rehearsal they can't make, in for the others. */
  cantNights?: readonly string[];
}
export const cantOn = (m: Nightly | null | undefined, day: string | null | undefined): boolean => !!day && !!m?.cantNights?.includes(dayOf(day));

/** The lineup on that day: who can't make that one night is out of it. */
export function membersOn<T extends Nightly & { status?: string | null }>(members: readonly T[], day: string | null | undefined): T[] {
  return members.some((m) => cantOn(m, day)) ? members.map((m) => (cantOn(m, day) ? { ...m, status: 'declined' } : m)) : (members as T[]);
}

/** The lineups without the noes this person can still take back: until then Home keeps each date, and the row with its Undo, where it was tapped (walk H1). */
export function beforeUndo<T extends Nightly & { userId?: string }>(lineups: Record<string, T[]>, given: Readonly<Record<string, GivenAnswer>>, me: string | null | undefined): Record<string, T[]> {
  const held = Object.entries(given).flatMap(([id, g]) => (g.state === 'sent' || g.answer !== 'no' ? [] : ofNightKey(id) ?? []));
  if (!me || !held.length) return lineups;
  const next = { ...lineups };
  for (const { eventId, night } of held) {
    if (next[eventId]) next[eventId] = next[eventId].map((m) => (m.userId === me && cantOn(m, night) ? { ...m, cantNights: m.cantNights!.filter((n) => n !== night) } : m));
  }
  return next;
}

/** A page's lineup, with who can't make that night, and for how long: it is said beside their name. */
export const cantThatNight = <T extends { userId?: string; status: string; cantNight?: string }>(ids: readonly string[], day: string | null | undefined, lineup: T[]): T[] =>
  !day || !ids.length ? lineup : lineup.map((m) => (m.userId && ids.includes(m.userId) && m.status !== 'declined' ? { ...m, status: 'declined' as const, cantNight: dayOf(day) } : m));

/** The lineups with each person's nights: of the rehearsals that repeat, at the time they are on now. */
export function withNights<T extends Nightly & { userId: string }>(
  lineups: Record<string, T[]>,
  rows: readonly NightRow[],
  startOf: (eventId: string) => string | null | undefined,
): Record<string, T[]> {
  const of = new Map<string, NightRow[]>();
  for (const r of rows) {
    const start = startOf(r.event_id);
    if (r.answer !== 'declined' || start === undefined || hhmm(start) !== hhmm(r.start_time)) continue;
    of.set(r.event_id, [...(of.get(r.event_id) ?? []), r]);
  }
  if (!of.size) return lineups;
  const next = { ...lineups };
  for (const [id, said] of of) {
    if (!next[id]) continue;
    next[id] = next[id].map((m) => {
      const nights = said.filter((r) => r.user_id === m.userId).map((r) => dayOf(r.night)).sort();
      return nights.length ? { ...m, cantNights: nights } : m;
    });
  }
  return next;
}

/** What this device has said since, over what the server had: the last word of each night. */
export function withMine(rows: readonly NightRow[], mine: readonly NightRow[]): NightRow[] {
  const said = new Map(mine.map((r) => [`${r.user_id}|${nightKey(r.event_id, r.night)}`, r]));
  return said.size ? [...rows.filter((r) => !said.has(`${r.user_id}|${nightKey(r.event_id, r.night)}`)), ...said.values()] : [...rows];
}

export function nightsOf(members: readonly (Nightly & CoverableMember & { userId: string })[], me: string | null | undefined, answerOf: (members: readonly { userId: string; status?: string | null }[], me?: string | null) => MyAnswer | undefined): Record<string, OnNight> | undefined {
  const days = new Set(members.flatMap((m) => m.cantNights ?? []));
  if (!days.size) return undefined;
  return Object.fromEntries([...days].map((day) => {
    const then = membersOn(members, day);
    return [day, { goingCount: goingCount(then), bookedUserIds: bookedUserIds(then), myAnswer: answerOf(then, me) }];
  }));
}

/** The rehearsal as it is on the day it is shown on. */
export function itemOnNight<T extends { date?: string; onNight?: Record<string, OnNight> }>(item: T, day: string | null | undefined = item.date): T {
  const then = day ? item.onNight?.[dayOf(day)] : undefined;
  return then ? { ...item, ...then } : item;
}

type Repeating = { date?: string | null; is_recurring?: boolean | null; recurrence_rule?: unknown };

/** The night an answer is about: the day on screen when it is one still to come, else the next; null when it doesn't repeat, or one date is left (one answer says it all). */
export function nightAsked(event: Repeating | null | undefined, day: string | null | undefined, today: string): string | null {
  if (!event?.is_recurring || !event.recurrence_rule || typeof event.recurrence_rule !== 'object') return null;
  const next = dayOf(occurrenceOn(event, null, today)?.date);
  if (!next || !occurrenceOn(event, null, addDaysLocal(next, 1))) return null;
  const shown = dayOf(day);
  return shown >= today && occursOn(event, shown) ? shown : next;
}

/** The first of its dates from `day` on that this person can make; undefined: none is left. */
export function nextICan(event: Repeating, mine: Nightly | null | undefined, day: string): string | undefined {
  let on: string | undefined = dayOf(occurrenceOn(event, null, day)?.date) || undefined;
  while (on && cantOn(mine, on)) on = dayOf(occurrenceOn(event, null, addDaysLocal(on, 1))?.date) || undefined;
  return on;
}

/** The day a rehearsal has for me, of one shown on `day`: the next I can make, when I can't make that one; undefined: none is left. */
export function myNight(item: (Repeating & { onNight?: Record<string, OnNight> }) | null | undefined, day: string): string | undefined {
  const cantNights = Object.entries(item?.onNight ?? {}).filter(([, on]) => on.myAnswer === 'out').map(([night]) => night);
  return item && cantOn({ cantNights }, day) ? nextICan(item, { cantNights }, day) : day;
}

/** "Mon, Jan 5" in the person's language. */
export const nightName = (night: string): string => dateName(parseLocalDate(dayOf(night)), { weekday: 'short', month: 'short', day: 'numeric' });
/** "Jan 5": beside a name, or on a small button. */
export const shortNight = (night: string): string => dateName(parseLocalDate(dayOf(night)), { month: 'short', day: 'numeric' });
/** Beside somebody who is otherwise in. */
export const cantNightText = (night: string): string => t("Can't on {date}", { date: shortNight(night) });

/** The toast at the tap, before its Undo is over. */
export function nightGivenText(answer: 'yes' | 'no', night: string, at: { told?: boolean; offline?: boolean }): string {
  if (at.offline) return t("Saved on this device. Your answer will be sent when you're back online.");
  const date = nightName(night);
  if (answer === 'yes') return at.told ? t("You're in on {date} too. The band's admins will be told.", { date }) : t("You're in on {date} too", { date });
  return at.told ? t("You can't make {date}, only that date. The band's admins will be told.", { date }) : t("You can't make {date}, only that date", { date });
}
