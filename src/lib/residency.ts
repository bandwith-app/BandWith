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

/**
 * The band's today (YYYY-MM-DD) in its time zone, as 263's
 * bw_series_band_today: New York when the zone is missing or not a zone (216).
 * Codex round 4 (#701): the residency page counts from it, not the phone's
 * date (an admin abroad is a day ahead or behind).
 */
export function bandToday(timeZone: string | null | undefined, now: Date = new Date()): string {
  const fmt = (tz: string) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  try {
    return fmt(timeZone || 'America/New_York');
  } catch {
    return fmt('America/New_York');
  }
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
  if (/invite_gone/.test(c)) return t('This invite has no nights left to answer: they were cancelled or changed.');
  if (/plan_changed/.test(c)) return t('Something changed meanwhile. Check the nights again.');
  return t('Something went wrong. Please try again.');
}

// ── Nights of a residency: status, months, lists ────────────────────────────

export interface ResidencyNightInput {
  id: string;
  date: string;
  status?: string | null;
  setlistId?: string | null;
  /** The lineup's answers (event_members.status). */
  lineup: { userId: string; status?: string | null }[];
  /** Deputies who said yes, by the member they replace. */
  deputiesFor?: string[];
  /** Admins only: the venue's fee and whether it was paid. */
  fee?: number | null;
  paid?: boolean | null;
}

export interface ResidencyNightState {
  cancelled: boolean;
  /** Members out with no deputy yet. */
  missing: number;
  /** Members who haven't answered. */
  waiting: number;
  complete: boolean;
  setlistReady: boolean;
  paid: boolean | null;
}

const isCancelled = (s?: string | null) => ['cancelled', 'canceled'].includes(String(s || '').toLowerCase());

export function residencyNightState(n: ResidencyNightInput): ResidencyNightState {
  const out = n.lineup.filter((m) => String(m.status || '').toLowerCase() === 'declined');
  const covered = new Set(n.deputiesFor || []);
  const missing = out.filter((m) => !covered.has(m.userId)).length;
  const waiting = n.lineup.filter((m) => ['pending', 'invited', 'tentative', 'maybe', ''].includes(String(m.status || '').toLowerCase())).length;
  return {
    cancelled: isCancelled(n.status),
    missing,
    waiting,
    complete: missing === 0 && waiting === 0,
    setlistReady: !!n.setlistId,
    paid: n.paid == null ? null : !!n.paid,
  };
}

/** A night that needs attention: someone out with no sub, or cancelled. */
export const residencyNightHasProblem = (s: ResidencyNightState): boolean => s.cancelled || s.missing > 0;

export interface ResidencyMonth<T> {
  /** YYYY-MM */
  month: string;
  nights: T[];
  /** Admins: sum of the venue's fee over nights not cancelled. */
  total: number;
  paidCount: number;
  /** Nights not cancelled. */
  count: number;
}

/** Nights grouped by month, in date order, with the admins' totals. */
export function residencyMonths<T extends { date: string; fee?: number | null; paid?: boolean | null; status?: string | null }>(nights: T[]): ResidencyMonth<T>[] {
  const by = new Map<string, ResidencyMonth<T>>();
  for (const n of [...nights].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    const key = n.date.slice(0, 7);
    const m = by.get(key) ?? { month: key, nights: [], total: 0, paidCount: 0, count: 0 };
    m.nights.push(n);
    if (!isCancelled(n.status)) {
      m.count++;
      m.total += Number(n.fee) || 0;
      if (n.paid) m.paidCount++;
    }
    by.set(key, m);
  }
  return [...by.values()];
}

/**
 * The chronological lists and Home show one night per residency: the next one
 * (today included), plus any night with a problem on its own. Past nights stay
 * as they are (lists of past gigs show every night). `seriesOf` reads a list
 * item's series id; `problem` says whether that night needs attention.
 */
export function collapseResidencyNights<T>(
  items: T[],
  opts: { seriesOf: (x: T) => string | null | undefined; dateOf: (x: T) => string; today: string; problem?: (x: T) => boolean },
): T[] {
  const nextBySeries = new Map<string, T>();
  for (const x of items) {
    const sid = opts.seriesOf(x);
    const d = opts.dateOf(x);
    if (!sid || d < opts.today) continue;
    const cur = nextBySeries.get(sid);
    if (!cur || d < opts.dateOf(cur)) nextBySeries.set(sid, x);
  }
  return items.filter((x) => {
    const sid = opts.seriesOf(x);
    if (!sid || opts.dateOf(x) < opts.today) return true;
    return nextBySeries.get(sid) === x || !!opts.problem?.(x);
  });
}

/** Days from `today` to the residency's last night (both YYYY-MM-DD). */
export const daysUntil = (today: string, last: string): number => Math.round((utc(last).getTime() - utc(today).getTime()) / 86_400_000);

/** "This residency ends in 2 weeks: extend?" shows for admins from 14 days before the last night until it. */
export const residencyEndsSoon = (today: string, last: string | null | undefined, status?: string | null): boolean =>
  !!last && status !== 'ended' && daysUntil(today, last) >= 0 && daysUntil(today, last) <= 14;

/** The nights an extension makes: same weekdays, from the day after the last night (or today, if later). */
export function residencyExtensionDates(weekdays: number[], lastNight: string, today: string, until: { endDate?: string | null; count?: number | null }) {
  const after = addDays(lastNight, 1);
  return residencyDates({ weekdays, startDate: after > today ? after : today, endDate: until.endDate ?? null, count: until.count ?? null });
}

/**
 * Codex audit 12-17 #2: a residency sends one invite for all its nights
 * (250's bw_series_invite: data.residency, series_id, event_ids). Answered from
 * the inbox it goes through the series answer: Going is in for the invite's
 * nights, Can't make it is out for them. Null for any other invite.
 * Codex delta 12-17 H10: only the invite's own nights (`eventIds`, sent to
 * 263's bw_answer_gig_series_invite): declining "2 more nights" no longer
 * confirms the earlier nights, and accepting never takes nights added later.
 */
export function residencyInviteAnswer(
  data: Record<string, unknown> | null | undefined,
  status: 'confirmed' | 'declined',
): { seriesId: string; eventIds: string[]; cant: string[] } | null {
  const seriesId = typeof data?.series_id === 'string' ? data.series_id : '';
  if (!data?.residency || !seriesId) return null;
  const ids = Array.isArray(data.event_ids) ? data.event_ids.filter((x): x is string => typeof x === 'string') : [];
  const first = typeof data.event_id === 'string' ? data.event_id : '';
  const eventIds = ids.length ? ids : first ? [first] : [];
  return { seriesId, eventIds, cant: status === 'declined' ? eventIds : [] };
}

/**
 * Codex delta 12-17 H11: a residency invite can't be answered without signal.
 * The phone keeps an answer by one event, and a residency's answer is for all
 * the invite's nights at once (one server call), so it would reach only the
 * first night. The sheet says why instead of "Saved on this device". Null for
 * any other invite.
 */
export function residencyOfflineRefusal(data: Record<string, unknown> | null | undefined): string | null {
  if (!residencyInviteAnswer(data, 'confirmed')) return null;
  return t("No signal. Answer this residency when you're back online: it covers all its nights at once.");
}
