/**
 * A day I mark as not possible may hold dates I said yes to (walk C2). Marking it tells nobody, so
 * I'm still on for them: each is asked about, and the words after say who hears what.
 */
import { t } from '@/lib/i18n';
import { listWords } from '@/lib/listWords';
import type { DateHold } from '@/lib/dateHolds';
import type { DeputyGig } from '@/lib/services/deputies';
import { subEvents } from '@/lib/subHome';
import { isCancelledGig } from '@/lib/eventStatus';
import { occursOn } from '@/lib/recurrenceSkips';
import { holdDay } from '@/lib/dateHolds';
import { nightAsked, nightKey, type OnNight } from '@/lib/oneNight';
import type { MyAnswer } from '@/app/components/calendar/DateRow';

export interface SaidYes {
  /** The answer's id (rowAnswer): the event's, or `sub-` and the request's. */
  id: string;
  kind: 'event' | 'possible' | 'sub';
  /** The day of those marked it is on (the first). */
  date: string;
  title: string;
  bandId: string | null;
  bandName: string;
  time?: string | null;
  endTime?: string | null;
  /** One answer for all its dates: dropping out is leaving every one of them. */
  repeats?: boolean;
  /** Only that night of one that repeats (its id is the night's): still in for the others. */
  night?: boolean;
}

interface Item {
  eventId?: string;
  title?: string;
  date: string;
  time?: string | null;
  timeSet?: boolean;
  status?: string;
  band_id?: string | null;
  band_name?: string;
  myAnswer?: MyAnswer;
  is_recurring?: boolean | null;
  recurrence_rule?: unknown;
  onNight?: Record<string, OnNight>;
}
/** More nights than these in a time away: dropping out of all its dates is one tap, skipping each would be many. */
const NIGHTS_ASKED = 6;

/** The dates I said yes to on these days, in every band and as a sub, first to last. */
export function saidYesOn(
  days: readonly string[],
  mine: { events?: readonly Item[]; holds?: readonly DateHold[]; subs?: readonly DeputyGig[] },
): SaidYes[] {
  const sorted = [...days].sort();
  const marked = new Set(sorted);
  const events = (mine.events ?? []).flatMap((e): SaidYes[] => {
    if (!e.eventId || !e.band_id || e.myAnswer !== 'in' || isCancelledGig(e) || /^quoted?$/i.test(e.status || '')) return [];
    // One that repeats: each night it has in these days, on its own; a long time away, all of it at once.
    const nights = e.is_recurring ? sorted.filter((d) => occursOn(e, d) && e.onNight?.[d]?.myAnswer !== 'out') : [];
    if (nights.length && nights.length <= NIGHTS_ASKED && nightAsked(e, nights[0], nights[0])) {
      return nights.map((d) => ({ id: nightKey(e.eventId!, d), kind: 'event', date: d, title: e.title || t('Untitled Event'), bandId: e.band_id!, bandName: e.band_name || '', time: e.timeSet === false ? null : e.time, night: true }));
    }
    const on = e.is_recurring ? nights[0] ?? undefined : marked.has(String(e.date).slice(0, 10)) ? String(e.date).slice(0, 10) : undefined;
    if (!on) return [];
    return [{ id: e.eventId, kind: 'event', date: on, title: e.title || t('Untitled Event'), bandId: e.band_id, bandName: e.band_name || '', time: e.timeSet === false ? null : e.time, repeats: !!e.is_recurring }];
  });
  const known = new Set(events.map((e) => e.id));
  const holds = (mine.holds ?? [])
    .filter((h) => h.myAnswer === 'free' && marked.has(h.date) && !known.has(h.eventId))
    .map((h): SaidYes => ({ id: h.eventId, kind: 'possible', date: h.date, title: t('Possible gig'), bandId: h.bandId, bandName: h.bandName, time: h.startTime, endTime: h.endTime }));
  const subs = subEvents(mine.subs)
    .filter((s) => marked.has(s.event_date))
    .map((s): SaidYes => ({ id: s.id, kind: 'sub', date: s.event_date, title: s.title, bandId: null, bandName: s.sub.band.name, time: s.start_time, endTime: s.end_time }));
  return [...events, ...holds, ...subs].sort((a, b) => a.date.localeCompare(b.date) || String(a.time ?? '').localeCompare(String(b.time ?? '')));
}

const names = (rows: readonly SaidYes[]) =>
  rows.length > 3 ? t('{count} dates', { count: rows.length }) : listWords(rows.map((r) => (r.kind === 'possible' ? t('the possible gig on {day}', { day: holdDay(r.date) }) : r.night ? t('{title} on {day}', { title: r.title, day: holdDay(r.date) }) : r.title)));

/** What was done and who hears of it: never "the band was told" when it wasn't. */
export function markedText(days: readonly string[], rows: readonly SaidYes[], dropped: ReadonlySet<string>, isTold: (row: SaidYes) => boolean = () => true): string {
  const sorted = [...days].sort();
  const head = sorted.length > 1 ? t('You’re away from {from} to {to}.', { from: holdDay(sorted[0]), to: holdDay(sorted[sorted.length - 1]) }) : t('Marked busy.');
  if (!rows.length) return `${head} ${t('No one is notified: your bands see it in “Who’s free”.')}`;
  const out = rows.filter((r) => dropped.has(r.id));
  const told = out.filter(isTold);
  const alone = out.filter((r) => !isTold(r));
  const still = rows.filter((r) => !dropped.has(r.id));
  return [
    head,
    told.length > 0 && t('The admins of {bands} will be told you can’t make {dates}.', { bands: listWords([...new Set(told.map((r) => r.bandName).filter(Boolean))]) || t('the band'), dates: names(told) }),
    alone.length > 0 && t('You can’t make {dates}.', { dates: names(alone) }),
    still.length > 0 && t('You’re still on for {dates}.', { dates: names(still) }),
    ...out.filter((r) => r.repeats).map((r) => t('{title} repeats: you’re off all its dates.', { title: r.title })),
    !told.length && t('No one was notified.'),
  ].filter(Boolean).join(' ');
}
