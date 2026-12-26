/**
 * When a series ends (owner request Dec 15): "Ends: never / on a date /
 * after N times". A new series ends after 3 months unless the admin picks
 * otherwise; a series saved without an end keeps repeating as before.
 *
 * Stored in the same recurrence_rule the app, the calendar feeds (182) and
 * the SQL already read: `until` (last day, included) and `count` (repeats
 * AFTER the first date, as COUNT=count+1 in the calendar file). "After N
 * times" writes both, so every reader stops on the same date.
 */
import { monthlyOccurrence, repeatDates, type RepeatRule } from './recurrence';
import { isSkippedOccurrence } from './recurrenceSkips';

export type SeriesEnd = { mode: 'never' } | { mode: 'on'; until: string } | { mode: 'after'; times: number };

type Rule = RepeatRule & { count?: number | null; [key: string]: unknown };

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The most repeats a series may have (the calendar feed's cap). */
export const MAX_TIMES = 500;

/** How a stored rule ends. */
export function readSeriesEnd(rule: Rule | null | undefined): SeriesEnd {
  const count = Number(rule?.count);
  if (Number.isInteger(count) && count >= 1) return { mode: 'after', times: count + 1 };
  const until = String(rule?.until || '').slice(0, 10);
  if (DAY.test(until)) return { mode: 'on', until };
  return { mode: 'never' };
}

/**
 * A new series: 3 months from its first date (owner request Dec 15). With its
 * rhythm, the end is the last date itself: every line then says the same day.
 */
export function defaultSeriesEnd(startYmd: string, rule?: Rule | null): SeriesEnd {
  const until = monthlyOccurrence(startYmd.slice(0, 10), 3);
  if (!until) return { mode: 'never' };
  return { mode: 'on', until: (rule && seriesSpan(startYmd, { ...rule, until, count: null })?.last) || until };
}

/** The rule with this end: `until` / `count` set or taken out, the rest kept. */
export function withSeriesEnd<T extends Rule>(rule: T, end: SeriesEnd, startYmd: string): T {
  const { until: _u, count: _c, ...rest } = rule;
  void _u;
  void _c;
  // until / count null = none: updateEvent then takes a stored end out (mergeRecurrenceRule).
  if (end.mode === 'on' && DAY.test(end.until)) return { ...rest, until: end.until, count: null } as T;
  if (end.mode === 'after') {
    const times = Math.min(Math.max(Math.round(end.times), 2), MAX_TIMES);
    const repeats = repeatDates(startYmd.slice(0, 10), { ...rest, skip_dates: [] }, new Date(9999, 0, 1), times - 1);
    const last = repeats.length ? ymd(repeats[repeats.length - 1]) : startYmd.slice(0, 10);
    return { ...rest, count: times - 1, until: last } as T;
  }
  return { ...rest, until: null, count: null } as T;
}

/** Every date of a series that ends (deleted dates left out); null when it never ends. */
export function seriesAllDates(startYmd: string, rule: Rule | null | undefined): string[] | null {
  if (!rule || readSeriesEnd(rule).mode === 'never') return null;
  const start = startYmd.slice(0, 10);
  const repeats = repeatDates(start, rule, new Date(9999, 0, 1), Number(rule.count) >= 1 ? Number(rule.count) : MAX_TIMES).map(ymd);
  const ev = { recurrence_rule: rule };
  return [start, ...repeats].filter((d) => !isSkippedOccurrence(ev, d));
}

/**
 * The summary line's numbers: how many dates, the first and the last
 * ("13 rehearsals, every Tuesday, Dec 22 – Mar 16"). Null when it never ends.
 */
export function seriesSpan(startYmd: string, rule: Rule | null | undefined): { count: number; first: string; last: string } | null {
  const all = seriesAllDates(startYmd, rule);
  if (!all?.length) return null;
  return { count: all.length, first: all[0], last: all[all.length - 1] };
}

/**
 * A series ending in the next two weeks: its last date, for the admins'
 * "This series ends in 2 weeks: extend?" card. Null otherwise (no end, ends
 * later, or already over).
 */
export function seriesEndingSoon(startYmd: string, rule: Rule | null | undefined, todayYmd: string, days = 14): string | null {
  const span = seriesSpan(startYmd, rule);
  if (!span || span.last < todayYmd) return null;
  const limit = new Date(`${todayYmd}T12:00:00`);
  limit.setDate(limit.getDate() + days);
  return span.last <= ymd(limit) ? span.last : null;
}

/** "Extend": the same end type, 3 more months past the current last date. */
export function extendedSeriesEnd(startYmd: string, rule: Rule): SeriesEnd {
  const end = readSeriesEnd(rule);
  const span = seriesSpan(startYmd, rule);
  const from = span?.last || startYmd.slice(0, 10);
  const until = monthlyOccurrence(from, 3) || from;
  if (end.mode === 'after') {
    const more = repeatDates(startYmd.slice(0, 10), { ...rule, until, count: undefined, skip_dates: [] } as Rule, new Date(9999, 0, 1), MAX_TIMES).length + 1;
    return { mode: 'after', times: Math.min(more, MAX_TIMES) };
  }
  return { mode: 'on', until };
}

