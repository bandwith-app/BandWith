/**
 * Repeating events shown as ONE series instead of a flood of identical cards
 * (owner request Dec 15: a weekly rehearsal with no end made 24 cards in the
 * Calendar list and filled Home).
 *
 * - `seriesUpcomingDates`: the dates of a series from today on (its first date
 *   included when it is still ahead), deleted dates left out.
 * - `collapseSeries`: the upcoming list with each series once, on its next
 *   date (`seriesNext` = the next dates), plus its exceptions on their own:
 *   a date moved to another day (the one-off carries `parentEventId`, the
 *   series keeps the old date in skip_dates) and a cancelled date (in
 *   skip_dates with no one-off for it).
 *
 * Kind-agnostic: rehearsals today, resident gigs later.
 */
import { repeatDates, type RepeatRule } from './recurrence';
import { isSkippedOccurrence, skippedDates } from './recurrenceSkips';

export interface SeriesSource {
  id: string | number;
  eventId?: string;
  date?: string;
  is_recurring?: boolean;
  recurrence_rule?: (RepeatRule & { count?: number; [key: string]: unknown }) | null;
  /** A one-off made from a series date ("Only this date"): the series' id. */
  parentEventId?: string;
  /** The series date that one-off took the place of (events.moved_from, 357): its own day too, when it only got
   *  a new time or cost (movedFromDay says which are moved). Unknown for one from before 357. */
  movedFrom?: string | null;
  /** Start time (HH:MM...) and status: a one-off back on its own date (re-audit c #7). */
  time?: string;
  endTime?: string;
  status?: string;
  /** The nights somebody can't make, with my answer for each (355, oneNight.ts). */
  onNight?: Record<string, { myAnswer?: string }>;
  /** The app's own rows say it here (their status reads as a draft). */
  cancelled?: boolean;
}

export type SeriesException =
  /** The quiet line on the day a night left: where it went, and the night itself. */
  { kind: 'moved'; fromDate: string; toDate: string; to: unknown } | { kind: 'cancelled' };

export type SeriesEntry<T> = T & {
  /** On a series: its next dates (the first is this entry's date). */
  seriesNext?: string[];
  seriesException?: SeriesException;
  /** A night moved to this day from another one of its series: an ordinary entry, said so. */
  movedNight?: { from?: string };
};

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayOf = (s?: string | null) => (/^\d{4}-\d{2}-\d{2}/.exec(s || '') || [''])[0];

/** True when the event repeats with a rule the app can expand. */
export const isSeries = (ev: SeriesSource): boolean => {
  const rule = ev.recurrence_rule;
  return !!ev.is_recurring && !!rule && !!String(rule.freq || rule.frequency || '');
};

/**
 * The series' dates from `todayYmd` on, soonest first, at most `max`
 * (deleted dates left out). Without an end: two years ahead, as the grid.
 */
export function seriesUpcomingDates(ev: SeriesSource, todayYmd: string, max = 104): string[] {
  const start = dayOf(ev.date);
  if (!start || !isSeries(ev)) return [];
  const rule = ev.recurrence_rule as RepeatRule & { count?: number };
  const skip = new Set(skippedDates(rule));
  // Two years past today, or past the first date for a series that starts later.
  const from = new Date(`${start > todayYmd ? start : todayYmd}T12:00:00`);
  const horizon = new Date(from.getFullYear() + 2, 11, 31);
  const out: string[] = [];
  if (start >= todayYmd && !skip.has(start)) out.push(start);
  // From today (final audit 12-18 #19): a series running for years keeps its next dates.
  for (const d of repeatDates(start, rule, horizon, max, todayYmd)) {
    if (out.length >= max) break;
    const day = ymd(d);
    if (day >= todayYmd && !isSkippedOccurrence(ev, day)) out.push(day);
  }
  return out;
}

const isLive = (ev: SeriesSource) => !ev.cancelled && !['cancelled', 'canceled'].includes(String(ev.status ?? '').trim().toLowerCase());

/** The date of its series a night was moved from: null when that isn't known, or it is on that very day. */
export function movedFromDay(ev: Pick<SeriesSource, 'date' | 'parentEventId' | 'movedFrom'>): string | null {
  const from = dayOf(ev.movedFrom);
  return ev.parentEventId && from && from !== dayOf(ev.date) ? from : null;
}

/** A night I'm not on is plain information: nothing to open. No set: everything opens. */
export const mayOpen = (mine: ReadonlySet<string> | undefined, eventId: string | undefined): boolean => !mine || (!!eventId && mine.has(eventId));

const hours = (c: SeriesSource) => ({ ...(c.time ? { time: c.time } : {}), ...(c.endTime ? { endTime: c.endTime } : {}) });

export interface MovedNight { from: string; date: string; eventId: string; time?: string; endTime?: string }

/** The nights of a series moved to another day, and the date each one left (357). */
export function movedNights(seriesId: string | undefined, events: readonly SeriesSource[] | undefined): MovedNight[] {
  return (events ?? []).flatMap((c) => {
    const from = seriesId && c.parentEventId === seriesId && c.eventId && isLive(c) ? movedFromDay(c) : null;
    return from && dayOf(c.date) ? [{ from, date: dayOf(c.date), eventId: c.eventId!, ...hours(c) }] : [];
  });
}

/**
 * Third walk Q1: the dates of a series that have a gig of their own on that very day (one date given a new
 * time or place). Such a date is on: an ordinary card, never "canceled" plus "moved to" the same day.
 */
export function ownNights(seriesId: string | undefined, rule: unknown, events: readonly SeriesSource[] | undefined): Record<string, { eventId: string; time?: string; endTime?: string }> {
  const out: Record<string, { eventId: string; time?: string; endTime?: string }> = {};
  if (!seriesId) return out;
  const skip = new Set(skippedDates(rule as RepeatRule));
  for (const c of events ?? []) {
    const day = dayOf(c.date);
    if (c.parentEventId === seriesId && c.eventId && skip.has(day) && isLive(c)) out[day] = { eventId: c.eventId, ...hours(c) };
  }
  return out;
}

/**
 * Each series once, on its next date; its moved and cancelled dates on their
 * own. Other events pass through untouched. Only entries from `todayYmd` on
 * (undated ones included); the caller sorts and keeps the past apart.
 * `alsoThere`: nights not in the list (I said no to them, or a filter hides
 * them): not shown, but their date isn't canceled.
 */
export function collapseSeries<T extends SeriesSource>(events: T[], todayYmd: string, nextCount = 3, alsoThere: readonly T[] = []): SeriesEntry<T>[] {
  const out: SeriesEntry<T>[] = [];
  const all = alsoThere.length ? [...events, ...alsoThere] : events;
  // Which deleted date a one-off moved before 357 came from is not stored
  // (final audit 12-18 #20), and equal counts prove nothing: a restore after a
  // move and a cancel leaves one moved row and one cancelled date (re-audit
  // #6). So no "instead of" for it, and its old date shows as off, except one
  // a live one-off of the same series sits on: that date is on (re-audit c #7; Q1).
  const own = new Set<T>();
  const nights = new Map<T, Record<string, unknown>>();
  for (const series of events) {
    if (!isSeries(series)) continue;
    const found = ownNights(series.eventId, series.recurrence_rule, all);
    nights.set(series, found);
    for (const c of events) if (c.parentEventId === series.eventId && found[dayOf(c.date)] && !movedFromDay(c)) own.add(c);
  }
  for (const ev of events) {
    const day = dayOf(ev.date);
    if (isSeries(ev)) {
      // My list: after its next date, the ones I can make (walk 9 G1). The rehearsal's own page keeps them all.
      const mine = (d: string, i: number) => i === 0 || ev.onNight?.[d]?.myAnswer !== 'out';
      const next = seriesUpcomingDates(ev, todayYmd, nextCount + Object.keys(ev.onNight ?? {}).length).filter(mine).slice(0, nextCount);
      if (next.length) {
        out.push({
          ...ev,
          id: (next[0] === day ? ev.id : `${ev.id}-occ-${next[0]}`) as T['id'],
          date: next[0],
          seriesNext: next,
        });
      }
      for (const s of skippedDates(ev.recurrence_rule)) {
        if (s < todayYmd || nights.get(ev)?.[s]) continue;
        const to = all.find((c) => c.parentEventId === ev.eventId && movedFromDay(c) === s && isLive(c));
        out.push(to
          ? { ...to, id: `${to.id}-from-${s}` as T['id'], date: s, seriesException: { kind: 'moved', fromDate: s, toDate: dayOf(to.date), to } }
          : { ...ev, id: `${ev.id}-cancelled-${s}` as T['id'], date: s, seriesException: { kind: 'cancelled' } });
      }
      continue;
    }
    if (day && day < todayYmd) continue;
    if (ev.parentEventId && !own.has(ev) && dayOf(ev.movedFrom) !== day) {
      const from = movedFromDay(ev);
      out.push({ ...ev, movedNight: from ? { from } : {} });
      continue;
    }
    out.push(ev);
  }
  return out;
}

/**
 * Series made of real rows (residencies, 250: every night is its own gig with
 * a series id) as ONE entry: the series' next row, carrying its next dates in
 * `seriesNext`. Its later rows drop out unless `keep` says one needs attention
 * (that one then shows on its own); past rows and rows of no series pass
 * through, in order. A sibling of collapseSeries, which expands rules instead.
 */
export function collapseSeriesRows<T extends object>(
  events: T[],
  todayYmd: string,
  opts: { keyOf: (e: T) => string | null | undefined; dateOf: (e: T) => string; keep?: (e: T) => boolean; nextCount?: number },
): SeriesEntry<T>[] {
  const nextCount = opts.nextCount ?? 3;
  const dates = new Map<string, Set<string>>();
  const first = new Map<string, T>();
  const live = (e: T) => {
    const key = opts.keyOf(e);
    const day = dayOf(opts.dateOf(e));
    return key && day && day >= todayYmd ? { key, day } : null;
  };
  for (const e of events) {
    const at = live(e);
    if (!at) continue;
    dates.set(at.key, (dates.get(at.key) ?? new Set()).add(at.day));
    const cur = first.get(at.key);
    if (!cur || at.day < dayOf(opts.dateOf(cur))) first.set(at.key, e);
  }
  const out: SeriesEntry<T>[] = [];
  for (const e of events) {
    const at = live(e);
    if (!at) out.push(e);
    else if (first.get(at.key) === e) out.push({ ...e, seriesNext: [...(dates.get(at.key) ?? [])].sort().slice(0, nextCount) });
    else if (opts.keep?.(e)) out.push(e);
  }
  return out;
}
