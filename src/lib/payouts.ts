/**
 * Payouts: how and when a musician was paid (plan F3, migration 207), and
 * the statement that adds up one musician's gigs for a period. BandWith
 * records the payment; it never moves money.
 *
 * Privacy: a member only ever gets their own rows (bw_event_member_payouts,
 * bw_member_statement); admins get every musician of their band.
 */
import { toLocalDateString } from '@/lib/dates';
import { currencySymbol } from '@/lib/currency';
import { moneyWithCents } from '@/lib/gigExpenses';
import { intlLocale } from '@/lib/i18n';

/**
 * The methods event_members.paid_method accepts (207, widened by 221), by
 * where they are used: the US and Canada, Europe, Australia, India, then the
 * ones marked by hand and "Other". None is tied to one country in the app:
 * a band picks what its musicians use.
 */
export const PAYOUT_METHODS = [
  'zelle', 'venmo', 'cashapp', 'paypal', 'interac',
  'bank', 'bizum', 'satispay', 'revolut', 'wise',
  'payid', 'upi',
  'cash', 'check', 'other',
] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];
/** The six a database before 221 accepts (207). */
export const PAYOUT_METHODS_207: readonly PayoutMethod[] = ['zelle', 'venmo', 'paypal', 'cash', 'check', 'bank'];
export const PAYOUT_NOTE_MAX = 120;

/**
 * The methods shown first in "How I get paid", by the band's currency (UX
 * audit 12-15 D-8); the others wait behind "More methods".
 */
export function payoutShortList(currency: string): PayoutMethod[] {
  switch (currency) {
    case 'EUR':
      return ['bank', 'paypal', 'revolut', 'wise', 'bizum', 'satispay', 'cash'];
    case 'GBP':
    case 'CHF':
      return ['bank', 'paypal', 'revolut', 'wise', 'cash'];
    default:
      return ['zelle', 'venmo', 'cashapp', 'paypal', 'cash', 'check', 'bank'];
  }
}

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
 * Where a payout stands (M1, migration 221). The admin's tick only says the
 * money was SENT; the payout is PAID (closed) when the member taps
 * "Received". Payouts marked before 221 carry a receipt of their own and
 * are paid, as they were.
 */
export type PayoutState = 'due' | 'sent' | 'paid';
/**
 * `receivedAt` null: sent and known not to be confirmed. Absent (rows read
 * without receipts, a database before 221): paid, as it always was.
 */
export const payoutState = (p: { paidAt?: string | null; receivedAt?: string | null }): PayoutState =>
  !p.paidAt ? 'due' : p.receivedAt === null ? 'sent' : 'paid';

/** A payout sent this many days ago and still not confirmed is chased, on both sides. */
export const RECEIPT_REMINDER_DAYS = 3;
export const receiptOverdue = (p: { paidAt?: string | null; receivedAt?: string | null }, now: Date): boolean => {
  if (payoutState(p) !== 'sent') return false;
  const sent = new Date(p.paidAt as string).getTime();
  return !Number.isNaN(sent) && now.getTime() - sent >= RECEIPT_REMINDER_DAYS * 86_400_000;
};

/**
 * A payout sent this many days ago that the musician never confirmed can be
 * closed by an admin (owner, 2026-12-06). The record keeps that an admin
 * closed it, not the musician. The server decides (bw_close_unconfirmed_payout,
 * 221, from the moment the payout was marked); this only shows the button.
 */
export const PAYOUT_CLOSE_AFTER_DAYS = 30;
export const canCloseUnconfirmed = (p: { paidAt?: string | null; receivedAt?: string | null }, now: Date): boolean => {
  if (payoutState(p) !== 'sent') return false;
  const sent = new Date(p.paidAt as string).getTime();
  return !Number.isNaN(sent) && now.getTime() - sent >= PAYOUT_CLOSE_AFTER_DAYS * 86_400_000;
};

/**
 * The musicians' shares stay locked until the client has paid the gig in
 * full (bw_event_shares_locked, 221): a band gig with a fee to collect whose
 * payment is not "paid". A gig with nothing to collect is never locked.
 * Only who manages the gig is ever told: a member never learns whether the
 * client has paid.
 */
export const sharesLocked = (gig: { bandGig: boolean; fee?: number | string | null; paymentStatus?: string | null }): boolean =>
  gig.bandGig && Number(gig.fee) > 0 && (gig.paymentStatus || '').toLowerCase() !== 'paid';

/**
 * The day a payout counts on: the date the admin entered, or (marked by an
 * app from before 207) the local day the box was ticked. Not paid: none.
 */
export const payoutDay = (p: Pick<PaidLike, 'paidAt' | 'paidOn'>): string | null => {
  if (!p.paidAt) return null;
  if (p.paidOn) return p.paidOn;
  const at = new Date(p.paidAt);
  return Number.isNaN(at.getTime()) ? null : toLocalDateString(at);
};

/**
 * "Received · Zelle · Dec 6": the line under a musician whose money arrived. Sent and not
 * confirmed yet (221): "Sent · Zelle · Dec 6", when `words.sent` is given. Closed by an admin, who
 * never says it arrived: `words.closed`.
 * Not paid: ''.
 */
export const paidSummary = (
  p: PaidLike & { receivedAt?: string | null; closedByAdmin?: boolean },
  words: { paid: string; sent?: string; closed?: string; methods: Record<PayoutMethod, string>; day: (isoDay: string) => string },
): string => {
  if (!p.paidAt) return '';
  const on = payoutDay(p);
  const lead = words.sent && payoutState(p) === 'sent' ? words.sent : words.closed && p.closedByAdmin ? words.closed : words.paid;
  return [lead, p.method ? words.methods[p.method] : null, on ? words.day(on) : null].filter(Boolean).join(' · ');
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
  /** The currency the gig's fee is in (events.currency, final total audit #4); absent: not known. */
  currency?: string | null;
  /**
   * When the member confirmed it (221). Absent on rows read without receipts
   * (a database before 221): the payout counts as paid, as it did.
   */
  receivedAt?: string | null;
  /** Closed by an admin after 30 days with no "Received", not by the musician. */
  closedByAdmin?: boolean;
  /** The gig was cancelled after the fee was paid (338): on the statement all the same, and it says so. */
  cancelled?: boolean;
}

export type StatementStatus = 'paid' | 'sent' | 'due' | 'upcoming';

/**
 * Paid (the member confirmed); sent (marked by the admin, not confirmed
 * yet); due once the gig was played (as bw_member_stats counts "earned");
 * else coming up.
 */
export const statementStatus = (r: Pick<StatementRow, 'paidAt' | 'date' | 'receivedAt'>, today: string): StatementStatus =>
  r.paidAt ? payoutState(r) as 'sent' | 'paid' : r.date < today ? 'due' : 'upcoming';

export interface StatementTotals {
  gigs: number;
  /** "Received": only what the musician confirmed. */
  paid: number;
  /** Closed by an admin, never confirmed by the musician: neither received nor owed. */
  closed: number;
  /** Sent by the band, not confirmed by the musician yet. */
  sent: number;
  due: number;
  upcoming: number;
  total: number;
}

/** Sums in cents, so 250.10 + 250.20 is 500.30. */
export function statementTotals(rows: StatementRow[], today: string): StatementTotals {
  const cents = { paid: 0, closed: 0, sent: 0, due: 0, upcoming: 0 };
  for (const r of rows) {
    const status = statementStatus(r, today);
    cents[status === 'paid' && r.closedByAdmin ? 'closed' : status] += Math.round((Number(r.fee) || 0) * 100);
  }
  return {
    gigs: rows.length,
    paid: cents.paid / 100,
    closed: cents.closed / 100,
    sent: cents.sent / 100,
    due: cents.due / 100,
    upcoming: cents.upcoming / 100,
    total: (cents.paid + cents.closed + cents.sent + cents.due + cents.upcoming) / 100,
  };
}

/** What the gigs already played are worth, whatever step each payout is at. */
export const playedTotal = (t: Pick<StatementTotals, 'paid' | 'closed' | 'sent' | 'due'>): number =>
  Math.round((t.paid + t.closed + t.sent + t.due) * 100) / 100;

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

/** A statement's totals in one currency (null: rows with no currency known). */
export interface CurrencyTotals {
  currency: string | null;
  totals: StatementTotals;
}

const currencyKey = (c?: string | null): string => (/^[A-Za-z]{3}$/.test(String(c || '').trim()) ? String(c).trim().toUpperCase() : '');

/**
 * Final total audit #4: a statement's totals per currency, so a €300 gig and
 * a $200 one are never "$500". Most gigs first; no rows: one empty group.
 */
export function statementTotalsByCurrency(rows: StatementRow[], today: string): CurrencyTotals[] {
  const groups = new Map<string, StatementRow[]>();
  for (const r of rows) {
    const k = currencyKey(r.currency);
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  if (groups.size === 0) return [{ currency: null, totals: statementTotals([], today) }];
  return [...groups.entries()]
    .map(([k, rs]) => ({ currency: k || null, totals: statementTotals(rs, today) }))
    .sort((a, b) => b.totals.gigs - a.totals.gigs || String(a.currency ?? '').localeCompare(String(b.currency ?? '')));
}

/** Every day there can be a gig: what is owed or coming is never cut by a year (F2, F7). */
export const EVERY_DAY: [string, string] = ['1900-01-01', '2999-12-31'];

/** What is still open of a member's gigs, whatever the year: `due`, `sent` and `upcoming`, per currency. */
export const openTotals = (rows: StatementRow[], today: string): CurrencyTotals[] => {
  const still = rows.filter((r) => statementStatus(r, today) !== 'paid');
  // Nothing open: a zero in the currency of the gigs there are.
  return still.length > 0 || rows.length === 0 ? statementTotalsByCurrency(still, today) : statementTotalsByCurrency(rows, today).map((g) => ({ ...g, totals: { ...g.totals, due: 0, sent: 0, upcoming: 0 } }));
};

/** The band's format; `cents`: with cents, whole or not (next to one that has them, lib/moneyTogether). */
export type FormatMoney = (n: number, cents?: boolean) => string;

/** An amount in its own currency; none known: the caller's format (the band's). */
export const moneyIn =
  (formatMoney: FormatMoney, currency?: string | null, locale?: string, cents = false) =>
  (n: number): string => {
    const k = currencyKey(currency);
    // Money given back: "−€80", never "€-80".
    return k ? `${Math.round(n * 100) < 0 ? '−' : ''}${moneyWithCents(Math.abs(n), currencySymbol(k), locale ?? intlLocale(), cents)}` : formatMoney(n, cents);
  };

/** "$300 · €300": one total per currency that has some (none anywhere: a zero in the first). */
export function moneyByCurrency(
  groups: CurrencyTotals[],
  pick: (t: StatementTotals) => number,
  formatMoney: FormatMoney,
  locale?: string,
  cents = false,
): string {
  const some = groups.filter((g) => pick(g.totals) !== 0);
  return (some.length ? some : groups.slice(0, 1)).map((g) => moneyIn(formatMoney, g.currency, locale, cents)(pick(g.totals))).join(' · ');
}
