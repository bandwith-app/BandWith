/**
 * Money overview (plan F6, migration 212): Booked · Collected · To collect ·
 * Musicians · Expenses · Expected profit, profit per gig, clients who owe and
 * the musicians' year totals.
 *
 * ONE module for every number (plan risk 6.3). It works in cents and gives
 * back amounts with two decimals, and it uses the gig card's own rules:
 *   - a gig counts when it is booked (confirmed or completed), not a
 *     rehearsal or a quote;
 *   - musicians = the fees of everyone on the gig who did not decline (the
 *     gig card's "payouts");
 *   - profit of a gig = fee − musicians − its expenses = the gig card's
 *     band fund (gigBandFund);
 *   - collected = the whole fee once the gig is marked paid, else the
 *     deposit recorded as received.
 * Money that moved for a gig cancelled later (a deposit the band kept, a
 * musician already paid) is real money: it counts on cash basis, on the day
 * it moved, and nowhere else (a cancelled gig is not booked and owes nothing).
 * What its musicians were paid is in Musicians, their totals and the profit too,
 * in the year it was paid: the same money as in the payouts export and the year-end pack.
 * The tiles are on booked basis (the gigs dated in the year); what came in and
 * went out, by the day it moved, is moneyFlow.ts.
 *
 * Admins only: the rows come from bw_money_overview, which refuses anyone
 * else. Everything here is pure.
 *
 * One total per currency (case 180, feedback 12-20): given the band's
 * currency, a gig saved in another one (a EUR gig of a USD band) never goes
 * into the six numbers; its money is counted apart, per
 * currency (`otherTotals`), and its lines say the currency they are in. A gig
 * with no currency recorded is in the band's (as Home does, homeMoney.ts).
 */
import { payoutDay, payoutState } from '@/lib/payouts';
import type { ClientInvoice } from '@/quote/types';
import { readClientInvoice } from '@/lib/invoice';
import { isCancelledStatus } from '@/lib/eventStatus';
import { feeState, type FeeState } from '@/lib/feeSet';
import { inHandCents, moneyByMoment, paidCents, paidGap, readAmount, type PaidGig } from '@/lib/paidAmount';

export interface OverviewGig extends Pick<PaidGig, 'paidAmount' | 'paidLaterAmount' | 'keptAmount'> {
  id: string;
  title: string;
  /** YYYY-MM-DD */
  date: string;
  status: string;
  type: string;
  venue: string | null;
  currency: string | null;
  fee: number;
  depositAmount: number;
  depositPaid: boolean;
  /** What the band recorded as received (183); null when no amount was typed. */
  depositReceivedAmount: number | null;
  depositPaidOn: string | null;
  paymentStatus: string;
  paidOn: string | null;
  /** The day of the part that came later (338). */
  paidLaterOn?: string | null;
  quoteId: string | null;
  clientName: string | null;
  /** The balance the client was sent, if any. */
  balance: { amount: number; dueDate: string | null; invoice: ClientInvoice | null; sentAt: string | null; paidAt: string | null; /** What they paid besides the deposit (352), and the day it was recorded. */ other?: number; otherOn?: string | null } | null;
}

export interface OverviewPayout {
  eventId: string;
  userId: string;
  name: string | null;
  status: string;
  fee: number;
  paidAt: string | null;
  paidOn: string | null;
  method: string | null;
  /**
   * When the member confirmed the payout (M1, 221); null: sent, not
   * confirmed. Absent (rows without receipts, a database before 221): a
   * paid payout is paid, as it was.
   */
  receivedAt?: string | null;
  /** Closed by an admin with no "Received" from the musician: money out, never "received". */
  closedByAdmin?: boolean;
}

/**
 * Paid = confirmed by who received it (M1), or closed by an admin: what every total, month and
 * export of the band's money counts as paid out.
 */
export const isPaidOut = (p: Pick<OverviewPayout, 'paidAt' | 'receivedAt'>): boolean => !!p.paidAt && payoutState(p) === 'paid';
/** Of those, the ones an admin closed: said apart wherever "Received" is said. */
export const isClosedByAdmin = (p: Pick<OverviewPayout, 'paidAt' | 'receivedAt' | 'closedByAdmin'>): boolean => isPaidOut(p) && !!p.closedByAdmin;
/** Sent by the band, still waiting for the member's "Received". */
export const isSentUnconfirmed = (p: Pick<OverviewPayout, 'paidAt' | 'receivedAt'>): boolean => payoutState(p) === 'sent';

/**
 * Puts the members' receipts (bw_payout_receipts) on the overview's
 * payouts. `receipts` null: the database has none yet (before 221) and the
 * rows are left as they are, paid as before.
 */
export function withReceipts(rows: OverviewRows, receipts: { event_id: string; user_id: string; received_at: string; by_admin?: boolean }[] | null): OverviewRows {
  if (!receipts) return rows;
  const at = new Map(receipts.map((r) => [`${r.event_id}:${r.user_id}`, r]));
  return {
    ...rows,
    payouts: rows.payouts.map((p) => {
      const got = p.paidAt ? at.get(`${p.eventId}:${p.userId}`) : undefined;
      return { ...p, receivedAt: got?.received_at ?? null, ...(got?.by_admin ? { closedByAdmin: true } : {}) };
    }),
  };
}

export interface OverviewDeputy {
  eventId: string;
  deputyId: string | null;
  name: string;
  fee: number;
}

export interface OverviewExpense {
  id: string;
  eventId: string | null;
  /** YYYY-MM-DD */
  date: string;
  title: string;
  category: string | null;
  amount: number;
  distance: number | null;
  distanceUnit: string | null;
  distanceRate: number | null;
}

export interface OverviewRows {
  gigs: OverviewGig[];
  payouts: OverviewPayout[];
  deputies: OverviewDeputy[];
  expenses: OverviewExpense[];
  /** The income typed in Money flow in the same days (not in bw_money_overview: read with it). */
  income?: TypedMoney[];
}

/** An income or expense typed by someone (a row of `transactions`). */
export interface TypedMoney {
  id: string;
  type: 'income' | 'expense';
  eventId: string | null;
  /** YYYY-MM-DD */
  date: string;
  title: string;
  category: string | null;
  amount: number;
  /** Its gig's currency; null: the band's. */
  currency: string | null;
}

/** Years before this one read with this year's, and for the payments typed again later. */
export const OWING_YEARS_BACK = 2;

/**
 * The days read for what is owed and what is coming, which no year cuts: this year with the two before
 * (`main`, the one the year's figures come from), the three before those and the three ahead. One read
 * of bw_money_overview is three years long at most.
 */
export const OVERVIEW_SPANS = (year: number): { main: [string, string]; others: [string, string][] } => ({
  main: [`${year - OWING_YEARS_BACK}-01-01`, `${year}-12-31`],
  others: [
    [`${year - OWING_YEARS_BACK - 3}-01-01`, `${year - OWING_YEARS_BACK - 1}-12-31`],
    [`${year + 1}-01-01`, `${year + 3}-12-31`],
  ],
});

/** The first day anything owed is looked for. */
export const owedSince = (year: number): string => OVERVIEW_SPANS(year).others[0][0];

/** Several reads as one: a gig, a payout or an expense that is in two of them once. */
export function joinOverviewRows(list: OverviewRows[]): OverviewRows {
  const once = <T,>(all: T[], key: (x: T) => string): T[] => [...new Map(all.map((x) => [key(x), x])).values()];
  const income = list.flatMap((r) => r.income ?? []);
  return {
    gigs: once(list.flatMap((r) => r.gigs), (g) => g.id),
    payouts: once(list.flatMap((r) => r.payouts), (p) => `${p.eventId}:${p.userId}`),
    deputies: once(list.flatMap((r) => r.deputies), (d) => `${d.eventId}:${d.deputyId ?? d.name}`),
    expenses: once(list.flatMap((r) => r.expenses), (e) => e.id),
    ...(list.some((r) => r.income) ? { income: once(income, (i) => i.id) } : {}),
  };
}

// ------------------------------------------------------------------ reading

const YMD = /^\d{4}-\d{2}-\d{2}/;
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
const day = (v: unknown): string | null => (typeof v === 'string' && YMD.test(v) ? v.slice(0, 10) : null);
const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : 0;
};
const numOrNull = (v: unknown): number | null => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? (v.filter((x) => x && typeof x === 'object' && !Array.isArray(x)) as Record<string, unknown>[]) : [];
/** To cents, half away from zero, without float noise (1.005 → 101). */
const cents = (v: number): number => {
  const n = Number(v) || 0;
  return Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-7);
};
const money = (c: number): number => c / 100;

/** The balance's own currency, when it isn't the gig's: its sums can't be put together with the gig's. */
const sameCurrency = (balance: unknown, gig: unknown): boolean => !str(balance) || !str(gig) || str(balance)!.toUpperCase() === str(gig)!.toUpperCase();

/** The answer of bw_money_overview, read defensively (numeric columns may arrive as text). */
export function parseOverviewRows(raw: unknown): OverviewRows {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const gigs: OverviewGig[] = [];
  for (const g of list(r.gigs)) {
    const id = str(g.id);
    const date = day(g.event_date);
    if (!id || !date) continue;
    const b = g.balance && typeof g.balance === 'object' ? (g.balance as Record<string, unknown>) : null;
    gigs.push({
      id,
      title: str(g.title) ?? '',
      date,
      status: (str(g.status) ?? '').toLowerCase(),
      type: (str(g.event_type) ?? '').toLowerCase(),
      venue: str(g.venue),
      currency: str(g.currency)?.toUpperCase() ?? null,
      fee: Math.max(0, num(g.fee)),
      depositAmount: Math.max(0, num(g.deposit_amount)),
      depositPaid: g.deposit_paid === true,
      depositReceivedAmount: numOrNull(g.deposit_received_amount),
      depositPaidOn: day(g.deposit_paid_on),
      paymentStatus: (str(g.payment_status) ?? '').toLowerCase(),
      paidOn: day(g.paid_on),
      paidAmount: readAmount(g.paid_amount) ?? null,
      paidLaterAmount: readAmount(g.paid_later_amount) ?? null,
      paidLaterOn: day(g.paid_later_on),
      keptAmount: readAmount(g.kept_amount) ?? null,
      quoteId: str(g.quote_id),
      clientName: str(g.client_name),
      balance: b
        ? { amount: Math.max(0, num(b.amount)), dueDate: day(b.due_date), invoice: readClientInvoice(b.invoice), sentAt: str(b.sent_at), paidAt: str(b.paid_at), ...(num(b.other) > 0 && sameCurrency(b.currency, g.currency) ? { other: num(b.other), otherOn: day(b.other_on) } : {}) }
        : null,
    });
  }
  const payouts: OverviewPayout[] = [];
  for (const p of list(r.payouts)) {
    const eventId = str(p.event_id);
    const userId = str(p.user_id);
    if (!eventId || !userId) continue;
    payouts.push({
      eventId,
      userId,
      name: str(p.name),
      status: (str(p.status) ?? '').toLowerCase(),
      fee: Math.max(0, num(p.fee)),
      paidAt: str(p.paid_at),
      paidOn: day(p.paid_on),
      method: str(p.paid_method),
      // Only when the answer carries it (the demo's does); the app adds the receipts with withReceipts.
      ...('received_at' in p ? { receivedAt: str(p.received_at) } : {}),
    });
  }
  const deputies: OverviewDeputy[] = [];
  for (const d of list(r.deputies)) {
    const eventId = str(d.event_id);
    const name = str(d.name);
    if (!eventId || !name) continue;
    deputies.push({ eventId, deputyId: str(d.deputy_id), name, fee: Math.max(0, num(d.fee)) });
  }
  const expenses: OverviewExpense[] = [];
  for (const e of list(r.expenses)) {
    const id = str(e.id);
    const date = day(e.date);
    if (!id || !date) continue;
    expenses.push({
      id,
      eventId: str(e.event_id),
      date,
      title: str(e.title) ?? '',
      category: str(e.category),
      amount: Math.max(0, num(e.amount)),
      distance: numOrNull(e.distance),
      distanceUnit: str(e.distance_unit),
      distanceRate: numOrNull(e.distance_rate),
    });
  }
  return { gigs, payouts, deputies, expenses };
}

// ------------------------------------------------------------------ rules

const NOT_GIG = new Set(['rehearsal', 'quote']);
const BOOKED = new Set(['confirmed', 'completed']);

/** A gig the band is playing or played: the ones money is counted for. */
export const isBookedGig = (g: Pick<OverviewGig, 'status' | 'type'>): boolean => BOOKED.has(g.status) && !NOT_GIG.has(g.type);

/** The gigs whose money counts on cash basis: the booked ones, and the cancelled ones for what moved before they were cancelled. */
export const countsInCash = (g: Pick<OverviewGig, 'status' | 'type'>): boolean => isBookedGig(g) || (isCancelledStatus(g.status) && !NOT_GIG.has(g.type));

/** The gig card's "payouts": everyone on the gig who did not decline. */
export const countsAsMusician = (p: Pick<OverviewPayout, 'status'>): boolean => p.status !== 'declined';

const asPaid = (g: OverviewGig): PaidGig => ({ ...g, cancelled: isCancelledStatus(g.status), deposit: g.depositPaid ? g.depositReceivedAmount ?? g.depositAmount : null });

/** The deposit received, in cents: how much of it counts is inHandCents' rule. */
const depositCents = (g: OverviewGig): number => (g.depositPaid ? cents(g.depositReceivedAmount ?? g.depositAmount) : 0);

/**
 * What they paid besides the deposit, in cents: the balance they were asked says it, until the gig is marked paid (then
 * all of it is what was paid). With the deposit it is never more than the price.
 */
const otherCents = (g: OverviewGig): number =>
  paidCents(asPaid(g)) === null && !isCancelledStatus(g.status) ? Math.max(0, Math.min(cents(g.balance?.other ?? 0), cents(g.fee) - inHandCents(asPaid(g), depositCents(g)))) : 0;

/** What the client has paid for this gig and the band still has, in cents: the sum of clientPayments. */
const receivedCents = (g: OverviewGig): number => inHandCents(asPaid(g), depositCents(g)) + otherCents(g);

export interface ClientPayment {
  eventId: string;
  title: string;
  client: string | null;
  /** deposit: recorded ahead; balance: the rest of a gig with a deposit, or what came later; payment: the whole fee at once. */
  kind: 'deposit' | 'balance' | 'payment';
  /** The day it was recorded. */
  date: string;
  /** True when no payment day is on record (recorded before 212): the gig's date is used. */
  approx: boolean;
  amount: number;
  /** The gig's date. */
  gigDate: string;
}

/**
 * The client's payments of every gig in the rows, on the day each was
 * recorded (cash basis): booked gigs, and what came in for a gig cancelled
 * later. Also what the income export lists (F7) and "Received" in Past events.
 */
export function clientPayments(rows: OverviewRows): ClientPayment[] {
  const out: ClientPayment[] = [];
  for (const g of rows.gigs) {
    if (!countsInCash(g)) continue;
    const base = { eventId: g.id, title: g.title, client: g.clientName, gigDate: g.date };
    const paid = g.paymentStatus === 'paid';
    // A gig marked paid with no deposit asked is one payment, whatever the deposit flag says.
    const dep = paid && cents(g.depositReceivedAmount ?? g.depositAmount) <= 0 ? 0 : depositCents(g);
    const came = moneyByMoment(asPaid(g), dep);
    if (came.deposit > 0) out.push({ ...base, kind: 'deposit', date: g.depositPaidOn ?? g.date, approx: !g.depositPaidOn, amount: money(came.deposit) });
    const other = otherCents(g);
    if (other > 0) out.push({ ...base, kind: 'balance', date: g.balance?.otherOn ?? g.date, approx: !g.balance?.otherOn, amount: money(other) });
    if (came.rest > 0) out.push({ ...base, kind: came.deposit > 0 ? 'balance' : 'payment', date: g.paidOn ?? g.date, approx: !g.paidOn, amount: money(came.rest) });
    const laterOn = g.paidLaterOn ?? g.paidOn;
    if (came.later > 0) out.push({ ...base, kind: 'balance', date: laterOn ?? g.date, approx: !laterOn, amount: money(came.later) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.eventId.localeCompare(b.eventId));
}

/**
 * What the clients paid in `year`, per currency (a gig with none saved in the
 * band's; '' when neither is known): the year's "Money in" and the total of
 * the income export, which Past events shows as "Received".
 */
export function receivedInYear(rows: OverviewRows, year: string, bandCurrency: string | null | undefined): Record<string, number> {
  const curOf = new Map(rows.gigs.map((g) => [g.id, isoCode(g.currency) ?? isoCode(bandCurrency) ?? '']));
  const out: Record<string, number> = {};
  for (const p of clientPayments(rows)) {
    if (!p.date.startsWith(`${year}-`)) continue;
    const cur = curOf.get(p.eventId) ?? '';
    out[cur] = (out[cur] ?? 0) + cents(p.amount);
  }
  return Object.fromEntries(Object.entries(out).map(([k, c]) => [k, money(c)]));
}

/**
 * The rows a plan with an analytics window may show (paid plans §4.3): the
 * gigs and expenses dated from `start` on. A view window, like the rest of
 * Analytics; null = everything.
 */
export function limitOverviewRows(rows: OverviewRows, start: string | null): OverviewRows {
  if (!start) return rows;
  const gigs = rows.gigs.filter((g) => g.date >= start);
  const ids = new Set(gigs.map((g) => g.id));
  return {
    gigs,
    payouts: rows.payouts.filter((p) => ids.has(p.eventId)),
    deputies: rows.deputies.filter((d) => ids.has(d.eventId)),
    expenses: rows.expenses.filter((e) => e.date >= start && (!e.eventId || ids.has(e.eventId) || !rows.gigs.some((g) => g.id === e.eventId))),
  };
}

const isoCode = (c: string | null | undefined): string | null => {
  const v = String(c ?? '').trim().toUpperCase();
  return /^[A-Z]{3}$/.test(v) ? v : null;
};

/** The gig's currency when it is not the band's (both known); else null: the band's. */
export const gigOtherCurrency = (g: Pick<OverviewGig, 'currency'>, bandCurrency: string | null | undefined): string | null => {
  const band = isoCode(bandCurrency);
  const own = isoCode(g.currency);
  return band && own && own !== band ? own : null;
};

/**
 * The rows in the band's currency (180): the gigs saved in another currency
 * left out, with their payouts, subs and expenses. No currency known: all.
 */
export function bandCurrencyRows(rows: OverviewRows, bandCurrency: string | null | undefined): OverviewRows {
  const other = new Set(rows.gigs.filter((g) => gigOtherCurrency(g, bandCurrency)).map((g) => g.id));
  if (other.size === 0) return rows;
  return {
    gigs: rows.gigs.filter((g) => !other.has(g.id)),
    payouts: rows.payouts.filter((p) => !other.has(p.eventId)),
    deputies: rows.deputies.filter((d) => !other.has(d.eventId)),
    expenses: rows.expenses.filter((e) => !e.eventId || !other.has(e.eventId)),
  };
}

// ------------------------------------------------------------------ the overview

export interface OverviewTotals {
  booked: number;
  collected: number;
  toCollect: number;
  musicians: number;
  /** gigExpenses + otherExpenses. */
  expenses: number;
  /** Expenses recorded on the year's gigs. */
  gigExpenses: number;
  /** Band expenses not tied to a booked gig, dated in the year. */
  otherExpenses: number;
  /** Kept from the clients of cancelled gigs, by the day it came in: in the profit, never in booked or collected. */
  kept: number;
  net: number;
}

export interface OverviewGigLine {
  id: string;
  /** The gig's currency when it is not the band's (180); null: the band's. */
  currency: string | null;
  title: string;
  date: string;
  client: string | null;
  fee: number;
  /** Not 'set': no fee was ever entered (or it is to be discussed), and there is no profit to tell. */
  feeState: FeeState;
  musicians: number;
  expenses: number;
  /** fee − musicians − expenses: the gig card's band fund. */
  profit: number;
  received: number;
  due: number;
}

/**
 * Where a client's money stands, one rule for Home, Money and the reminder (Dec 26):
 *   late     a due date the client was sent has passed. Only then is anyone late;
 *   collect  the gig has passed and no due date is running: still to collect;
 *   notYet   the gig, or the due date sent, is still ahead.
 */
export type OwingState = 'late' | 'collect' | 'notYet';

export interface OwingClient {
  eventId: string;
  /** The gig's currency when it is not the band's (180); null: the band's. */
  currency: string | null;
  quoteId: string | null;
  client: string | null;
  title: string;
  gigDate: string;
  due: number;
  /** The due date the client was sent; null: none was. */
  dueDate: string | null;
  state: OwingState;
  /** Marked paid, then the price went up: only the difference is open, and the balance once sent is closed. */
  rest?: boolean;
  /** state === 'late'. */
  late: boolean;
  /** Waiting from this day: the due date when late, else the gig's. */
  since: string;
  /** From the due date; 0 unless late. */
  daysLate: number;
  /** A balance request was already sent: the next send is a reminder. */
  asked: boolean;
  invoice: ClientInvoice | null;
}

/** A gig marked paid whose price is lower now: how much the client paid isn't said yet, and its price is what counts. */
export interface UnsettledGig {
  eventId: string;
  title: string;
  client: string | null;
  currency: string | null;
  /** What was marked as paid. */
  paid: number;
  price: number;
}

export interface MusicianYear {
  userId: string;
  name: string | null;
  gigs: number;
  total: number;
  /** Confirmed by them (M1). */
  paid: number;
  /** Closed by an admin without their "Received": not in `paid`, and nothing left to pay. */
  closed: number;
  /** Sent, not confirmed yet, whatever the gig's year: not in `paid`, and nothing left to pay. */
  sent: number;
  /** The part of `sent` for gigs of other years. */
  sentOther: number;
  /** Owed for the gigs played, whatever their year: the sum "You owe musicians" and their own My money say (F2, F14). */
  due: number;
  /** The part of `due` for gigs of the years before. */
  dueBefore: number;
  /** Their fees on the gigs still ahead, whatever the year: not owed yet. */
  comingUp: number;
  /** The part of `comingUp` for gigs after the year. */
  comingAfter: number;
  /** In `total`, and nothing owed: their fees on the year's gigs they never said yes to. */
  unanswered: number;
  /** Their fees on gigs in other currencies, per currency (180): never in `total`. */
  other: Record<string, number>;
}

/** What is open of the year alone (walk 9 G2): with `paid`, `closed` and `unanswered` it adds up to `total`. */
export const yearParts = (m: MusicianYear): { sent: number; due: number; comingUp: number } => ({
  sent: money(cents(m.sent) - cents(m.sentOther)),
  due: money(cents(m.due) - cents(m.dueBefore)),
  comingUp: money(cents(m.comingUp) - cents(m.comingAfter)),
});

/** The year's numbers of the gigs in one other currency (180). */
export interface OtherCurrencyTotals {
  currency: string;
  booked: number;
  collected: number;
  toCollect: number;
  musicians: number;
  /** The expenses recorded on those gigs. */
  expenses: number;
  /** Kept from the clients of cancelled gigs, as in OverviewTotals. */
  kept: number;
  net: number;
}

export interface MoneyOverview {
  year: number;
  /** In the band's currency. */
  totals: OverviewTotals;
  /** The gigs in other currencies, one entry per currency (180), by code. */
  otherTotals: OtherCurrencyTotals[];
  /** How many of the year's gigs in the band's currency have no fee yet: the profit is short of it. */
  noFee: number;
  /** The year's booked gigs, by date. */
  gigs: OverviewGigLine[];
  /** Every booked gig in the rows with something still due, of any year, past or ahead (review M6). */
  owing: OwingClient[];
  /** The booked gigs, of any year, where what was paid isn't settled (338). */
  unsettled: UnsettledGig[];
  musicians: MusicianYear[];
}

const daysBetween = (from: string, to: string): number => {
  const [a, b] = [from, to].map((d) => {
    const [y, m, dd] = d.split('-').map(Number);
    return Date.UTC(y, m - 1, dd);
  });
  return Math.round((b - a) / 86_400_000);
};

export function moneyOverview(rows: OverviewRows, opts: { year: number; today: string; currency?: string | null }): MoneyOverview {
  const { year, today } = opts;
  const otherOf = (g: OverviewGig) => gigOtherCurrency(g, opts.currency);
  const inYear = (d: string) => d.startsWith(`${year}-`);
  const booked = rows.gigs.filter(isBookedGig);
  const byId = new Map(rows.gigs.map((g) => [g.id, g]));
  const bookedIds = new Set(booked.map((g) => g.id));
  const yearGigs = booked.filter((g) => inYear(g.date)).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const yearIds = new Set(yearGigs.map((g) => g.id));

  // Musicians and expenses per gig, in cents.
  const musiciansOf = new Map<string, number>();
  for (const p of rows.payouts) {
    if (!yearIds.has(p.eventId) || !countsAsMusician(p)) continue;
    musiciansOf.set(p.eventId, (musiciansOf.get(p.eventId) ?? 0) + cents(p.fee));
  }
  // Audit 12-15 D-15: the sub booked for a gig is paid too (their offered
  // fee); the member they replace declined, so is not counted above.
  for (const d of rows.deputies) {
    if (!yearIds.has(d.eventId)) continue;
    musiciansOf.set(d.eventId, (musiciansOf.get(d.eventId) ?? 0) + cents(d.fee));
  }
  // Paid (or sent) for a gig cancelled later: money out all the same, in the year it went out.
  const gone = new Map(rows.gigs.filter((g) => countsInCash(g) && !isBookedGig(g)).map((g) => [g.id, g]));
  const paidForGone = rows.payouts.flatMap((p) => {
    const g = gone.get(p.eventId);
    return g && p.paidAt && countsAsMusician(p) && inYear(payoutDay(p) ?? '') ? [{ p, currency: otherOf(g) }] : [];
  });
  const t = { booked: 0, collected: 0, due: 0, musicians: 0, gigExpenses: 0, kept: 0 };
  const others = new Map<string, { booked: number; collected: number; due: number; musicians: number; expenses: number; kept: number }>();
  const other = (currency: string) => {
    const o = others.get(currency) ?? { booked: 0, collected: 0, due: 0, musicians: 0, expenses: 0, kept: 0 };
    others.set(currency, o);
    return o;
  };
  const expensesOf = new Map<string, number>();
  let otherExpenses = 0;
  for (const e of rows.expenses) {
    if (e.eventId && yearIds.has(e.eventId)) expensesOf.set(e.eventId, (expensesOf.get(e.eventId) ?? 0) + cents(e.amount));
    // Not tied to a booked gig (the rehearsal room, a cancelled gig's cost): a band expense on its date.
    else if ((!e.eventId || !bookedIds.has(e.eventId)) && inYear(e.date)) {
      const g = e.eventId ? byId.get(e.eventId) : undefined;
      const currency = g ? otherOf(g) : null;
      if (currency) other(currency).expenses += cents(e.amount);
      else otherExpenses += cents(e.amount);
    }
  }

  const gigs: OverviewGigLine[] = [];
  for (const g of yearGigs) {
    const fee = cents(g.fee);
    const musicians = musiciansOf.get(g.id) ?? 0;
    const expenses = expensesOf.get(g.id) ?? 0;
    const received = receivedCents(g);
    // On its own: more than the price paid on one gig doesn't pay for another.
    const due = Math.max(0, fee - received);
    // Over the price and said to be so: the band's, as in "Money in and out".
    const more = Math.max(0, received - fee);
    const currency = otherOf(g);
    (currency ? other(currency) : t).kept += more;
    if (currency) {
      const o = other(currency);
      o.booked += fee;
      o.collected += received;
      o.due += due;
      o.musicians += musicians;
      o.expenses += expenses;
    } else {
      t.booked += fee;
      t.collected += received;
      t.due += due;
      t.musicians += musicians;
      t.gigExpenses += expenses;
    }
    gigs.push({
      id: g.id,
      currency,
      title: g.title,
      date: g.date,
      client: g.clientName,
      fee: money(fee),
      feeState: feeState(g.fee, g.paymentStatus),
      musicians: money(musicians),
      expenses: money(expenses),
      profit: money(fee + more - musicians - expenses),
      received: money(received),
      due: money(due),
    });
  }
  for (const { p, currency } of paidForGone) {
    (currency ? other(currency) : t).musicians += cents(p.fee);
  }
  // What their clients paid and the band kept: money in, as in "Money in and out" (moneyFlow).
  for (const p of clientPayments({ ...rows, gigs: [...gone.values()] })) {
    if (!inYear(p.date)) continue;
    const currency = otherOf(gone.get(p.eventId)!);
    (currency ? other(currency) : t).kept += cents(p.amount);
  }
  // Clients who owe (review M6): every booked gig with something still due, whatever its year,
  // so in January December's unpaid balances are still there. Each in its gig's currency (180).
  const owing: OwingClient[] = [];
  for (const g of booked) {
    const due = Math.max(0, cents(g.fee) - receivedCents(g));
    if (due <= 0) continue;
    const rest = paidCents(g) !== null;
    const asked = !rest && !!g.balance?.sentAt;
    const dueDate = (asked && g.balance?.dueDate) || null;
    const state: OwingState = dueDate ? (dueDate < today ? 'late' : 'notYet') : g.date < today ? 'collect' : 'notYet';
    owing.push({
      eventId: g.id,
      currency: otherOf(g),
      quoteId: g.quoteId,
      client: g.clientName,
      title: g.title,
      gigDate: g.date,
      due: money(due),
      dueDate,
      state,
      ...(rest ? { rest } : {}),
      late: state === 'late',
      since: state === 'late' ? dueDate! : g.date,
      daysLate: state === 'late' ? daysBetween(dueDate!, today) : 0,
      asked,
      invoice: rest ? null : g.balance?.invoice ?? null,
    });
  }
  const unsettled: UnsettledGig[] = booked.flatMap((g) => {
    const gap = paidGap(asPaid(g));
    return gap?.unsettled ? [{ eventId: g.id, title: g.title, client: g.clientName, currency: otherOf(g), paid: gap.paid, price: gap.price }] : [];
  });
  // The longest waiting first, late or only to collect; what is not due yet after them, by its day.
  const from = (c: OwingClient) => (c.state === 'notYet' ? c.dueDate ?? c.gigDate : c.since);
  owing.sort((a, b) => Number(a.state === 'notYet') - Number(b.state === 'notYet') || from(a).localeCompare(from(b)) || a.eventId.localeCompare(b.eventId));

  // Per musician, on the year's gigs; their fees in other currencies apart (180).
  const currencyOfGig = new Map(yearGigs.map((g) => [g.id, otherOf(g)]));
  const people = new Map<string, { name: string | null; gigs: number; total: number; paid: number; closed: number; sent: number; sentOther: number; due: number; dueBefore: number; comingUp: number; comingAfter: number; unanswered: number; other: Record<string, number> }>();
  const person = (p: OverviewPayout) => {
    const row = people.get(p.userId) ?? { name: null, gigs: 0, total: 0, paid: 0, closed: 0, sent: 0, sentOther: 0, due: 0, dueBefore: 0, comingUp: 0, comingAfter: 0, unanswered: 0, other: {} };
    row.name = row.name ?? p.name;
    people.set(p.userId, row);
    return row;
  };
  const theirs = [
    ...rows.payouts.filter((p) => yearIds.has(p.eventId) && countsAsMusician(p)).map((p) => ({ p, currency: currencyOfGig.get(p.eventId), played: 1 })),
    // Not a gig they play: only the money, as in the year-end pack.
    ...paidForGone.map((x) => ({ ...x, played: 0 })),
  ];
  for (const { p, currency: cur, played } of theirs) {
    const row = person(p);
    row.gigs += played;
    if (cur) row.other[cur] = (row.other[cur] ?? 0) + cents(p.fee);
    else {
      row.total += cents(p.fee);
      if (isClosedByAdmin(p)) row.closed += cents(p.fee);
      else if (isPaidOut(p)) row.paid += cents(p.fee);
      else if (isSentUnconfirmed(p)) row.sent += cents(p.fee);
      else if (p.status !== 'confirmed') row.unanswered += cents(p.fee);
    }
  }
  // What is open is never cut by a year: owed for any gig played, coming up for any gig ahead, sent and not confirmed.
  for (const p of rows.payouts) {
    const g = bookedIds.has(p.eventId) ? byId.get(p.eventId)! : null;
    if (!g || otherOf(g) || !countsAsMusician(p) || cents(p.fee) <= 0) continue;
    if (!p.paidAt) {
      // Their yes first: nobody is owed for a gig they never said yes to (isOwedPayout).
      if (p.status !== 'confirmed') continue;
      if (g.date >= today) {
        // Someone only on next year's gigs is not in this year's list.
        const row = people.get(p.userId);
        if (row) {
          row.comingUp += cents(p.fee);
          if (g.date > `${year}-12-31`) row.comingAfter += cents(p.fee);
        }
        continue;
      }
      const row = person(p);
      row.due += cents(p.fee);
      if (g.date < `${year}-01-01`) row.dueBefore += cents(p.fee);
    } else if (!yearIds.has(g.id) && isSentUnconfirmed(p)) {
      const row = person(p);
      row.sent += cents(p.fee);
      row.sentOther += cents(p.fee);
    }
  }
  const musicians: MusicianYear[] = [...people.entries()]
    .map(([userId, r]) => ({
      userId,
      name: r.name,
      gigs: r.gigs,
      total: money(r.total),
      paid: money(r.paid),
      closed: money(r.closed),
      sent: money(r.sent),
      sentOther: money(r.sentOther),
      due: money(r.due),
      dueBefore: money(r.dueBefore),
      comingUp: money(r.comingUp),
      comingAfter: money(r.comingAfter),
      unanswered: money(r.unanswered),
      other: Object.fromEntries(Object.entries(r.other).map(([k, c]) => [k, money(c)])),
    }))
    .sort((a, b) => b.total - a.total || (a.name ?? '').localeCompare(b.name ?? '') || a.userId.localeCompare(b.userId));

  const expenses = t.gigExpenses + otherExpenses;
  return {
    year,
    totals: {
      booked: money(t.booked),
      collected: money(t.collected),
      toCollect: money(t.due),
      musicians: money(t.musicians),
      expenses: money(expenses),
      gigExpenses: money(t.gigExpenses),
      otherExpenses: money(otherExpenses),
      kept: money(t.kept),
      net: money(t.booked + t.kept - t.musicians - expenses),
    },
    otherTotals: [...others.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, o]) => ({
        currency,
        booked: money(o.booked),
        collected: money(o.collected),
        toCollect: money(o.due),
        musicians: money(o.musicians),
        expenses: money(o.expenses),
        kept: money(o.kept),
        net: money(o.booked + o.kept - o.musicians - o.expenses),
      })),
    noFee: gigs.filter((g) => !g.currency && g.feeState !== 'set').length,
    gigs,
    owing,
    unsettled,
    musicians,
  };
}
