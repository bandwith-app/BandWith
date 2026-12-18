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
}

export type SeriesException = { kind: 'moved'; fromDate?: string } | { kind: 'cancelled' };

export type SeriesEntry<T> = T & {
  /** On a series: its next dates (the first is this entry's date). */
  seriesNext?: string[];
  seriesException?: SeriesException;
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

/**
 * Each series once, on its next date; its moved and cancelled dates on their
 * own. Other events pass through untouched. Only entries from `todayYmd` on
 * (undated ones included); the caller sorts and keeps the past apart.
 */
export function collapseSeries<T extends SeriesSource>(events: T[], todayYmd: string, nextCount = 3): SeriesEntry<T>[] {
  const out: SeriesEntry<T>[] = [];
  // One-offs moved out of a series, by the series' id.
  const movedBySeries = new Map<string, T[]>();
  for (const ev of events) {
    if (ev.parentEventId) {
      const list = movedBySeries.get(ev.parentEventId) || [];
      list.push(ev);
      movedBySeries.set(ev.parentEventId, list);
    }
  }
  // Which deleted date each moved one-off came from. The row keeps no
  // original date (final audit 12-18 #20), so only what is certain: when
  // every deleted date was moved, none shows as cancelled, and a single move
  // names its date. With a cancelled date among them, which one moved can't
  // be told: no "instead of", and every deleted date shows as off.
  const movedFrom = new Map<T, string>();
  const pairedSkips = new Map<string, Set<string>>();
  for (const ev of events) {
    if (!isSeries(ev) || !ev.eventId) continue;
    const skips = [...skippedDates(ev.recurrence_rule)];
    const children = (movedBySeries.get(ev.eventId) || []).filter((child) => !!dayOf(child.date));
    const used = new Set<string>();
    if (children.length && children.length === skips.length) {
      for (const s of skips) used.add(s);
      if (children.length === 1) movedFrom.set(children[0], skips[0]);
    }
    pairedSkips.set(ev.eventId, used);
  }

  for (const ev of events) {
    const day = dayOf(ev.date);
    if (isSeries(ev)) {
      const next = seriesUpcomingDates(ev, todayYmd, nextCount);
      if (next.length) {
        out.push({
          ...ev,
          id: (next[0] === day ? ev.id : `${ev.id}-occ-${next[0]}`) as T['id'],
          date: next[0],
          seriesNext: next,
        });
      }
      const used = (ev.eventId && pairedSkips.get(ev.eventId)) || new Set<string>();
      for (const s of skippedDates(ev.recurrence_rule)) {
        if (s < todayYmd || used.has(s)) continue;
        out.push({ ...ev, id: `${ev.id}-cancelled-${s}` as T['id'], date: s, seriesException: { kind: 'cancelled' } });
      }
      continue;
    }
    if (day && day < todayYmd) continue;
    if (ev.parentEventId) {
      out.push({ ...ev, seriesException: { kind: 'moved', fromDate: movedFrom.get(ev) } });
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
