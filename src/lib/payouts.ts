/**
 * Payouts: how and when a musician was paid (plan F3, migration 207), and
 * the statement that adds up one musician's gigs for a period. BandWith
 * records the payment; it never moves money.
 *
 * Privacy: a member only ever gets their own rows (bw_event_member_payouts,
 * bw_member_statement); admins get every musician of their band.
 */
import { toLocalDateString } from '@/lib/dates';

/** The methods event_members.paid_method accepts (207). */
export const PAYOUT_METHODS = ['zelle', 'venmo', 'paypal', 'cash', 'check', 'bank'] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];
export const PAYOUT_NOTE_MAX = 120;

export const asPayoutMethod = (v: unknown): PayoutMethod | null =>
  typeof v === 'string' && (PAYOUT_METHODS as readonly string[]).includes(v) ? (v as PayoutMethod) : null;

/** Trimmed, cut to 120 characters; nothing left is no note. */
export const cleanPayoutNote = (v?: string | null): string | null => (v || '').trim().slice(0, PAYOUT_NOTE_MAX).trim() || null;

/** What the admin enters when marking paid. */
export interface PayoutDetails {
  method: PayoutMethod | null;
  /** YYYY-MM-DD, the day the money was sent. */
  paidOn: string | null;
  note: string | null;
}

interface PaidLike {
  paidAt?: string | null;
  paidOn?: string | null;
  method?: PayoutMethod | null;
}

/**
 * The day a payout counts on: the date the admin entered, or (marked by an
 * app from before 207) the local day the box was ticked. Not paid: none.
 */
export const payoutDay = (p: PaidLike): string | null => {
  if (!p.paidAt) return null;
  if (p.paidOn) return p.paidOn;
  const at = new Date(p.paidAt);
  return Number.isNaN(at.getTime()) ? null : toLocalDateString(at);
};

/** "Paid · Zelle · Dec 6": the line under a paid musician. Not paid: ''. */
export const paidSummary = (
  p: PaidLike,
  words: { paid: string; methods: Record<PayoutMethod, string>; day: (isoDay: string) => string },
): string => {
  if (!p.paidAt) return '';
  const on = payoutDay(p);
  return [words.paid, p.method ? words.methods[p.method] : null, on ? words.day(on) : null].filter(Boolean).join(' · ');
};

/** One gig on a musician's statement (bw_member_statement). */
export interface StatementRow {
  eventId: string;
  title: string;
  /** The gig's date, YYYY-MM-DD. */
  date: string;
  venue: string | null;
  fee: number;
  paidAt: string | null;
  method: PayoutMethod | null;
  paidOn: string | null;
  note: string | null;
}

export type StatementStatus = 'paid' | 'due' | 'upcoming';

/** Paid; due once the gig was played (as bw_member_stats counts "earned"); else coming up. */
export const statementStatus = (r: Pick<StatementRow, 'paidAt' | 'date'>, today: string): StatementStatus =>
  r.paidAt ? 'paid' : r.date < today ? 'due' : 'upcoming';

export interface StatementTotals {
  gigs: number;
  paid: number;
  due: number;
  upcoming: number;
  total: number;
}

/** Sums in cents, so 250.10 + 250.20 is 500.30. */
export function statementTotals(rows: StatementRow[], today: string): StatementTotals {
  const cents: Record<StatementStatus, number> = { paid: 0, due: 0, upcoming: 0 };
  for (const r of rows) cents[statementStatus(r, today)] += Math.round((Number(r.fee) || 0) * 100);
  return {
    gigs: rows.length,
    paid: cents.paid / 100,
    due: cents.due / 100,
    upcoming: cents.upcoming / 100,
    total: (cents.paid + cents.due + cents.upcoming) / 100,
  };
}

export type StatementPeriod = 'this_year' | 'last_year' | 'custom';

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The dates of a period; a custom range must be two days in order. */
export function statementRange(
  period: StatementPeriod,
  today: string,
  custom?: { from: string; to: string },
): { from: string; to: string } | null {
  const year = Number(today.slice(0, 4));
  if (period === 'this_year') return { from: `${year}-01-01`, to: `${year}-12-31` };
  if (period === 'last_year') return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
  if (!custom || !ISO_DAY.test(custom.from) || !ISO_DAY.test(custom.to) || custom.from > custom.to) return null;
  return { from: custom.from, to: custom.to };
}
