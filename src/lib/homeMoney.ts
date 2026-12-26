/**
 * The money tiles on Home (UX audit 12-15, A-1 · A-7 · D-2).
 *
 * Admin: CONFIRMED GIGS and REVENUE are the band's: gigs of this band only.
 * A personal gig (band_id null, logged by the admin for themselves) never
 * goes into them; its money is counted apart (`personalRevenue`), so Home
 * can show it on its own line.
 *
 * Member: PAY COMING UP (their own fee on confirmed gigs ahead) and
 * PLAYED · {year} (their own fee on gigs already played this year, paid or
 * not), the same number My money shows as "Gigs played · {year}". Only
 * gigs of this band (no band: the personal gigs of a solo account), only
 * their own fee from the line-up (event_members.fee), never the gig's fee.
 *
 * Currency (Codex delta 12-17 M1): a band gig in another currency than the
 * band's (a EUR gig of a USD band) is never added to the totals; its money is
 * kept per currency apart (`otherRevenue`, `otherPay`) for Home to show on its
 * own line. A personal gig is counted as before (its currency column can be
 * the old EUR default).
 */

import { nextNight, type NightRow } from './nextNight';

export interface MoneyEvent extends NightRow {
  id?: string | null;
  band_id?: string | null;
  status?: string | null;
  event_type?: string | null;
  event_date?: string | null;
  fee?: number | string | null;
  created_by?: string | null;
  currency?: string | null;
}

export interface LineupEntry {
  userId?: string | null;
  status?: string | null;
  fee?: number | null;
}

const day = (d?: string | null) => (!d ? '' : d.includes('T') ? d.split('T')[0] : d);
const isGig = (e: MoneyEvent) => (e.event_type || '').toLowerCase() !== 'rehearsal';
const isBooked = (e: MoneyEvent) => ['confirmed', 'completed'].includes((e.status || '').toLowerCase());
const cents = (n: unknown) => Math.round((Number(n) || 0) * 100);
const iso = (c?: string | null) => {
  const v = String(c || '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(v) ? v : null;
};
/** The currency a band gig's fee is in, to write one amount of it. Null (the band's): none saved, or a personal gig, whose column can be the old EUR default. */
export const feeCurrency = (e: Pick<MoneyEvent, 'band_id' | 'currency'>): string | null => (e.band_id ? iso(e.currency) : null);
/** The band gig's currency when it is not the band's (both known); else null. */
const otherCurrency = (e: MoneyEvent, bandCurrency?: string | null) => {
  const band = iso(bandCurrency);
  const own = iso(e.currency);
  return band && own && own !== band ? own : null;
};
const addTo = (m: Record<string, number>, cur: string, c: number) => {
  m[cur] = (m[cur] || 0) + c;
};
const fromCents = (m: Record<string, number>) =>
  Object.fromEntries(Object.entries(m).filter(([, c]) => c !== 0).map(([k, c]) => [k, c / 100]));

/**
 * Fees in the band's currency (summed) and the others apart, per currency
 * (Codex delta 12-17 M1, rev 2 #6: the dashboard's own sums too).
 */
export function feesByCurrency(
  events: Array<{ fee?: number | null; currency?: string | null }>,
  bandCurrency?: string | null,
): { total: number; other: Record<string, number> } {
  let total = 0;
  const other: Record<string, number> = {};
  for (const e of events) {
    const cur = otherCurrency(e as MoneyEvent, bandCurrency);
    if (cur) addTo(other, cur, cents(e.fee));
    else total += cents(e.fee);
  }
  return { total: total / 100, other: fromCents(other) };
}

/**
 * Codex r3 #6: Home's fallback to the dashboard's own sums (event list empty
 * or not loaded): only sums made in the band's currency of now. A cache from
 * before (no currency) or from another currency (the band changed it), or
 * sums made without knowing the currency, show nothing rather than a total
 * that mixes or relabels currencies.
 */
export function dashboardRevenueFallback(
  stats: { totalRevenue?: number | null; otherRevenue?: Record<string, number> | null; currency?: string | null } | null | undefined,
  currency: string | null | undefined,
): { totalRevenue: number; otherRevenue: Record<string, number> } {
  const made = iso(stats?.currency);
  if (!stats || !made || made !== iso(currency)) return { totalRevenue: 0, otherRevenue: {} };
  return { totalRevenue: Number(stats.totalRevenue) || 0, otherRevenue: stats.otherRevenue || {} };
}

export interface BandMoneyStats {
  /** Confirmed gigs of the band from today on. */
  confirmedGigs: number;
  /** This year's fees of the band's confirmed and completed gigs. */
  revenue: number;
  /** This year's fees of the viewer's own personal gigs (never in `revenue`). */
  personalRevenue: number;
  personalGigs: number;
  /** This year's fees of the band's gigs in other currencies, per currency (never in `revenue`). */
  otherRevenue: Record<string, number>;
}

export function bandMoneyStats(
  events: MoneyEvent[],
  opts: { bandId: string | null | undefined; userId?: string | null; today: string; currency?: string | null },
): BandMoneyStats {
  const year = opts.today.slice(0, 4);
  let confirmedGigs = 0;
  let revenue = 0;
  let personal = 0;
  let personalGigs = 0;
  const other: Record<string, number> = {};
  for (const e of events) {
    if (!isGig(e) || !isBooked(e)) continue;
    const d = day(e.event_date);
    const thisYear = d.slice(0, 4) === year;
    if (!e.band_id) {
      // A personal gig: the viewer's own, apart from the band.
      if (opts.userId && e.created_by && e.created_by !== opts.userId) continue;
      if (thisYear) {
        personal += cents(e.fee);
        personalGigs++;
      }
      continue;
    }
    if (opts.bandId && e.band_id !== opts.bandId) continue;
    if (d && nextNight(e, opts.today)) confirmedGigs++;
    if (!thisYear) continue;
    const cur = otherCurrency(e, opts.currency);
    if (cur) addTo(other, cur, cents(e.fee));
    else revenue += cents(e.fee);
  }
  return { confirmedGigs, revenue: revenue / 100, personalRevenue: personal / 100, personalGigs, otherRevenue: fromCents(other) };
}

export interface MemberPayStats {
  /** Own fee on confirmed gigs from today on. */
  comingUp: number;
  comingUpCount: number;
  /** Own fee on gigs played this year (paid or not): My money's "Gigs played". */
  played: number;
  /** Own fee on gigs still waiting for the member's yes. */
  pending: number;
  year: number;
  /** Own fee coming up and played this year on the band's gigs in other currencies, per currency (never in the totals). */
  otherPay: Record<string, number>;
  /** The part of `otherPay` played this year: `played`'s other currencies (Analytics' "Total earned", review M3). */
  otherPlayed: Record<string, number>;
}

export function memberPayStats(
  events: MoneyEvent[],
  lineups: Record<string, LineupEntry[] | undefined>,
  opts: { bandId: string | null | undefined; userId: string; today: string; currency?: string | null },
): MemberPayStats {
  const year = opts.today.slice(0, 4);
  let comingUp = 0;
  let comingUpCount = 0;
  let played = 0;
  let pending = 0;
  const other: Record<string, number> = {};
  const otherPlayed: Record<string, number> = {};
  for (const e of events) {
    if (!isGig(e) || !isBooked(e)) continue;
    // This band's gigs; with no band (solo account) the personal ones.
    if (opts.bandId ? e.band_id !== opts.bandId : !!e.band_id) continue;
    const d = day(e.event_date);
    if (!d) continue;
    const me = (lineups[e.id || ''] || []).find((m) => m.userId === opts.userId);
    let fee = 0;
    let status = '';
    if (me) {
      fee = Number(me.fee) || 0;
      status = (me.status || '').toLowerCase();
    } else if (!e.band_id && e.created_by === opts.userId) {
      // A personal gig before its line-up row is loaded: the fee is theirs.
      fee = Number(e.fee) || 0;
      status = 'confirmed';
    }
    // One that repeats is still to come; its fee is the row's, on its own day.
    if (status === 'confirmed' && nextNight(e, opts.today)) comingUpCount++;
    const cur = e.band_id ? otherCurrency(e, opts.currency) : null;
    if (cur) {
      // Its money apart, the gig itself still counted (Codex rev 2 #9).
      if (status === 'confirmed' && (d >= opts.today || d.slice(0, 4) === year)) addTo(other, cur, cents(fee));
      if (status === 'confirmed' && d < opts.today && d.slice(0, 4) === year) addTo(otherPlayed, cur, cents(fee));
    } else if (status === 'pending') {
      pending += cents(fee);
    } else if (status === 'confirmed') {
      if (d >= opts.today) {
        comingUp += cents(fee);
      } else if (d.slice(0, 4) === year) {
        played += cents(fee);
      }
    }
  }
  return { comingUp: comingUp / 100, comingUpCount, played: played / 100, pending: pending / 100, year: Number(year), otherPay: fromCents(other), otherPlayed: fromCents(otherPlayed) };
}
