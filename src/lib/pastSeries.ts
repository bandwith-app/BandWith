import { isSeries, type SeriesSource } from './series';
import { daysOf, isSkippedOccurrence, occurrenceOn } from './recurrenceSkips';
import { addDaysLocal } from './assetStatus';
import { isOver } from './upcomingList';
import { parseLocalDate, showsYear, toLocalDateString } from '@/lib/dates';

/**
 * Past dates with each repeating series once (fourth walk U2, U4). Its nights gone by are those of its rule and
 * those changed or moved on their own (one-off rows of it), latest first; with one night only, that night is an
 * ordinary row. A night taken out of the series, its first too, is never listed as the series'.
 */
export interface PastSeries<T> {
  row: T;
  nights: T[];
}

type Past = SeriesSource & { date: string };
/** A stored or written date as YYYY-MM-DD. */
export const normalizeDateStr = (rawDate: string | undefined): string | null => {
  if (!rawDate) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return rawDate;
  if (rawDate.includes('T')) return rawDate.split('T')[0];
  const parsed = parseLocalDate(rawDate);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return rawDate;
};

const dayOf = (s?: string | null) => (s || '').slice(0, 10);

/** `now`: a night still on (past midnight, or on its band's clock) isn't past yet. */
export function groupPastSeries<T extends Past>(events: readonly T[], todayYmd: string, now?: Date): { singles: T[]; series: PastSeries<T>[] } {
  const yesterday = addDaysLocal(todayYmd, -1);
  const over = (e: T) => !now || isOver(e, now);
  const past = (e: T) => !!dayOf(e.date) && dayOf(e.date) <= yesterday && over(e);
  const singles: T[] = [];
  const series: PastSeries<T>[] = [];
  const taken = new Set<T>();
  const rows = new Set<T>();
  for (const row of events) {
    // A series called off stays one row, as it was.
    if (!isSeries(row) || /^cancel+ed$/i.test(String(row.status ?? '').trim())) continue;
    rows.add(row);
    const own = events.filter((c) => !!row.eventId && c.parentEventId === row.eventId && past(c));
    const ruled = daysOf(row, dayOf(row.date), yesterday).map((d) => occurrenceOn(row, d) as T).filter(over);
    const nights = [...ruled, ...own].sort((a, b) => dayOf(b.date).localeCompare(dayOf(a.date)));
    own.forEach((c) => taken.add(c));
    if (nights.length === 1) singles.push(nights[0]);
    else if (nights.length) series.push({ row, nights });
  }
  for (const e of events) if (!rows.has(e) && !taken.has(e) && past(e) && !isSkippedOccurrence(e, e.date)) singles.push(e);
  return { singles, series };
}

/**
 * What the Past events page lists, and so what the Calendar's "N past events" counts: members never see a
 * quote, each series once. `date` comes back as YYYY-MM-DD.
 */
export function pastPage<T extends SeriesSource & { date?: string; eventType?: string }>(events: readonly T[], isAdmin: boolean, todayYmd: string, now?: Date) {
  const quote = (e: T) => /^quot(e|ed)$/i.test(String(e.status ?? '')) || e.eventType === 'quote';
  const visible = isAdmin ? events : events.filter((e) => !quote(e));
  return groupPastSeries(visible.map((e) => ({ ...e, date: normalizeDateStr(e.date) ?? '' })), todayYmd, now);
}
