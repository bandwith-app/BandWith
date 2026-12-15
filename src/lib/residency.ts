/**
 * Gig residencies (migration 250): the same venue, for a long period, the
 * same lineup ("every Friday and Saturday at the Blue Note, Dec 19 – Mar 27").
 *
 * Every night is a real gig row linked to a `gig_series`, made by
 * bw_create_gig_series in one call. The dates follow one rule, here and in
 * the database (bw_gig_series_dates): every chosen weekday from the first day,
 * until the last day (included) or for N nights; at most 104 nights, and a
 * window of two years at most. The form uses this copy for its live summary,
 * so what it says is what the database makes.
 */
import { formatList, intlLocale, shortWeekday, t } from '@/lib/i18n';

/** Most nights one residency (or one extension) makes. */
export const RESIDENCY_MAX_NIGHTS = 104;
/** Longest window, in days, from the first day. */
export const RESIDENCY_MAX_DAYS = 730;

export type ResidencyDatesError = 'weekdays' | 'until' | 'too_many' | 'no_nights';

export interface ResidencyPattern {
  /** 0 = Sunday … 6 = Saturday (Date#getDay). */
  weekdays: number[];
  /** First day, YYYY-MM-DD. */
  startDate: string;
  /** Last day, YYYY-MM-DD, included. Exactly one of endDate / count. */
  endDate?: string | null;
  /** "After N nights". */
  count?: number | null;
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const utc = (s: string) => new Date(`${s}T00:00:00Z`);
const addDays = (s: string, n: number) => {
  const d = utc(s);
  d.setUTCDate(d.getUTCDate() + n);
  return ymd(d);
};

/** The nights of a pattern (YYYY-MM-DD, in order), or why there are none. */
export function residencyDates(p: ResidencyPattern): { dates: string[]; error: ResidencyDatesError | null } {
  const days = [...new Set((p.weekdays || []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))];
  if (days.length === 0) return { dates: [], error: 'weekdays' };
  const hasEnd = !!p.endDate;
  const hasCount = p.count != null && Number.isFinite(p.count);
  if (!p.startDate || !YMD.test(p.startDate) || hasEnd === hasCount) return { dates: [], error: 'until' };
  if (hasEnd && (!YMD.test(String(p.endDate)) || String(p.endDate) < p.startDate || String(p.endDate) > addDays(p.startDate, RESIDENCY_MAX_DAYS))) {
    return { dates: [], error: 'until' };
  }
  if (hasCount && (Number(p.count) < 1 || Number(p.count) > RESIDENCY_MAX_NIGHTS || !Number.isInteger(Number(p.count)))) {
    return { dates: [], error: 'too_many' };
  }
  const last = hasEnd ? String(p.endDate) : addDays(p.startDate, RESIDENCY_MAX_DAYS);
  const limit = hasCount ? Number(p.count) : RESIDENCY_MAX_NIGHTS + 1;
  const dates: string[] = [];
  for (let d = utc(p.startDate); ymd(d) <= last && dates.length < limit; d.setUTCDate(d.getUTCDate() + 1)) {
    if (days.includes(d.getUTCDay())) dates.push(ymd(d));
  }
  if (dates.length === 0) return { dates, error: 'no_nights' };
  if (dates.length > RESIDENCY_MAX_NIGHTS) return { dates: [], error: 'too_many' };
  return { dates, error: null };
}

/** Weekdays Monday first ("Fri & Sat", "Mon, Wed and Fri"). */
export function residencyDaysText(weekdays: number[]): string {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const names = order.filter((d) => weekdays.includes(d)).map((d) => shortWeekday(d));
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return formatList(names);
}

/** "Dec 19" in the app's language. */
export function residencyDayText(day: string): string {
  return utc(day).toLocaleDateString(intlLocale(), { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** "29 nights · every Fri & Sat · Dec 19 – Mar 27 · Blue Note" (the venue when there is one). */
export function residencySummary(dates: string[], weekdays: number[], venue?: string | null): string {
  if (dates.length === 0) return '';
  const parts = [
    dates.length === 1 ? t('1 night') : t('{n} nights', { n: dates.length }),
    t('every {days}', { days: residencyDaysText(weekdays) }),
    dates.length === 1 ? residencyDayText(dates[0]) : `${residencyDayText(dates[0])} – ${residencyDayText(dates[dates.length - 1])}`,
  ];
  const v = String(venue || '').trim();
  if (v) parts.push(v);
  return parts.join(' · ');
}

/** What to tell the person for a refused pattern (the form's and the RPC's codes). */
export function residencyErrorText(code: string | null | undefined): string {
  const c = String(code || '');
  if (/weekdays/.test(c)) return t('Pick at least one day of the week.');
  if (/too_many/.test(c)) return t('A residency can have up to {n} nights. Pick a shorter period, or extend it later.', { n: RESIDENCY_MAX_NIGHTS });
  if (/no_nights/.test(c)) return t('None of the chosen days falls in this period.');
  if (/until/.test(c)) return t('Choose when it ends: a last date (within two years) or a number of nights.');
  if (/lineup_not_member/.test(c)) return t('Everyone on the lineup must be in the band.');
  if (/admins_only/.test(c)) return t('Only band admins can do this.');
  return t('Something went wrong. Please try again.');
}
