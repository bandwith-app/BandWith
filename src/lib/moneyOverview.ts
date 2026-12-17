/**
 * Money overview (plan F6, migration 212): Booked · Collected · To collect ·
 * Musicians · Expenses · Net, the month chart on cash basis, profit per gig,
 * clients who owe and the musicians' year totals.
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
 * The tiles are on booked basis (the gigs dated in the year); the month
 * chart is on cash basis (the day money was recorded in or out).
 *
 * Admins only: the rows come from bw_money_overview, which refuses anyone
 * else. Everything here is pure.
 */
import { payoutDay, payoutState } from '@/lib/payouts';
import type { ClientInvoice } from '@/quote/types';
import { readClientInvoice } from '@/lib/invoice';

export interface OverviewGig {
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
  quoteId: string | null;
  clientName: string | null;
  /** The balance the client was sent, if any. */
  balance: { amount: number; dueDate: string | null; invoice: ClientInvoice | null; sentAt: string | null; paidAt: string | null } | null;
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
}

/**
 * Paid = confirmed by who received it (M1): what every total, month and
 * export of the band's money counts as paid out.
 */
export const isPaidOut = (p: Pick<OverviewPayout, 'paidAt' | 'receivedAt'>): boolean => !!p.paidAt && payoutState(p) === 'paid';
/** Sent by the band, still waiting for the member's "Received". */
export const isSentUnconfirmed = (p: Pick<OverviewPayout, 'paidAt' | 'receivedAt'>): boolean => payoutState(p) === 'sent';

/**
 * Puts the members' receipts (bw_payout_receipts) on the overview's
 * payouts. `receipts` null: the database has none yet (before 221) and the
 * rows are left as they are, paid as before.
 */
export function withReceipts(rows: OverviewRows, receipts: { event_id: string; user_id: string; received_at: string }[] | null): OverviewRows {
  if (!receipts) return rows;
  const at = new Map(receipts.map((r) => [`${r.event_id}:${r.user_id}`, r.received_at]));
  return { ...rows, payouts: rows.payouts.map((p) => ({ ...p, receivedAt: p.paidAt ? at.get(`${p.eventId}:${p.userId}`) ?? null : null })) };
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
      quoteId: str(g.quote_id),
      clientName: str(g.client_name),
      balance: b
        ? { amount: Math.max(0, num(b.amount)), dueDate: day(b.due_date), invoice: readClientInvoice(b.invoice), sentAt: str(b.sent_at), paidAt: str(b.paid_at) }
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

/** The gig card's "payouts": everyone on the gig who did not decline. */
export const countsAsMusician = (p: Pick<OverviewPayout, 'status'>): boolean => p.status !== 'declined';

/** The part of the fee that is the deposit received, in cents (never more than the fee). */
const depositCents = (g: OverviewGig): number =>
  g.depositPaid ? Math.min(cents(g.fee), cents(g.depositReceivedAmount ?? g.depositAmount)) : 0;

/** What the client has paid for this gig, in cents. */
const receivedCents = (g: OverviewGig): number => (g.paymentStatus === 'paid' ? cents(g.fee) : depositCents(g));

export interface ClientPayment {
  eventId: string;
  title: string;
  client: string | null;
  /** deposit: recorded ahead; balance: the rest of a gig with a deposit; payment: the whole fee at once. */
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
 * The client's payments of every booked gig in the rows, on the day each
 * was recorded (cash basis). Also what the income export lists (F7).
 */
export function clientPayments(rows: OverviewRows): ClientPayment[] {
  const out: ClientPayment[] = [];
  for (const g of rows.gigs) {
    if (!isBookedGig(g)) continue;
    const base = { eventId: g.id, title: g.title, client: g.clientName, gigDate: g.date };
    const paid = g.paymentStatus === 'paid';
    // A gig marked paid with no deposit asked is one payment, whatever the deposit flag says.
    const dep = paid && cents(g.depositReceivedAmount ?? g.depositAmount) <= 0 ? 0 : depositCents(g);
    if (dep > 0) out.push({ ...base, kind: 'deposit', date: g.depositPaidOn ?? g.date, approx: !g.depositPaidOn, amount: money(dep) });
    if (paid) {
      const rest = cents(g.fee) - dep;
      if (rest > 0) out.push({ ...base, kind: dep > 0 ? 'balance' : 'payment', date: g.paidOn ?? g.date, approx: !g.paidOn, amount: money(rest) });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.eventId.localeCompare(b.eventId));
}

/**
 * Money in and out per month ("YYYY-MM"), cash basis: client payments on
 * the day they were recorded, payouts on the day they were paid, expenses
 * on their date. `approx`: a payment of that month has no recorded day.
 */
export function cashByMonth(rows: OverviewRows): Map<string, { in: number; out: number; approx: boolean }> {
  const acc = new Map<string, { in: number; out: number; approx: boolean }>();
  const at = (d: string | null) => {
    if (!d || !YMD.test(d)) return null;
    const key = d.slice(0, 7);
    let m = acc.get(key);
    if (!m) acc.set(key, (m = { in: 0, out: 0, approx: false }));
    return m;
  };
  const bookedIds = new Set(rows.gigs.filter(isBookedGig).map((g) => g.id));
  for (const p of clientPayments(rows)) {
    const m = at(p.date);
    if (!m) continue;
    m.in += cents(p.amount);
    if (p.approx) m.approx = true;
  }
  for (const p of rows.payouts) {
    // Paid = confirmed (M1): a payout only sent has not left the books yet.
    if (!isPaidOut(p) || !bookedIds.has(p.eventId) || !countsAsMusician(p)) continue;
    const m = at(payoutDay({ paidAt: p.paidAt, paidOn: p.paidOn }));
    if (m) m.out += cents(p.fee);
  }
  for (const e of rows.expenses) {
    const m = at(e.date);
    if (m) m.out += cents(e.amount);
  }
  for (const m of acc.values()) {
    m.in = money(m.in);
    m.out = money(m.out);
  }
  return acc;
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
  net: number;
}

export interface OverviewGigLine {
  id: string;
  title: string;
  date: string;
  client: string | null;
  fee: number;
  musicians: number;
  expenses: number;
  /** fee − musicians − expenses: the gig card's band fund. */
  profit: number;
  received: number;
  due: number;
}

export interface OwingClient {
  eventId: string;
  quoteId: string | null;
  client: string | null;
  title: string;
  gigDate: string;
  due: number;
  /** The balance's due date when one was sent, else the gig's date. */
  dueDate: string;
  late: boolean;
  daysLate: number;
  /** A balance request was already sent: the next send is a reminder. */
  asked: boolean;
  invoice: ClientInvoice | null;
}

export interface OverviewMonth {
  /** YYYY-MM */
  month: string;
  in: number;
  out: number;
  net: number;
}

export interface MusicianYear {
  userId: string;
  name: string | null;
  gigs: number;
  total: number;
  paid: number;
  due: number;
}

export interface MoneyOverview {
  year: number;
  totals: OverviewTotals;
  /** The year's booked gigs, by date. */
  gigs: OverviewGigLine[];
  owing: OwingClient[];
  /** The twelve months of the year, cash basis. */
  months: OverviewMonth[];
  /** The year on cash basis: the sum of its months. */
  cash: { in: number; out: number; net: number };
  musicians: MusicianYear[];
  /** True when a payment in the chart has no recorded day (the gig's date was used). */
  approxDates: boolean;
}

const daysBetween = (from: string, to: string): number => {
  const [a, b] = [from, to].map((d) => {
    const [y, m, dd] = d.split('-').map(Number);
    return Date.UTC(y, m - 1, dd);
  });
  return Math.round((b - a) / 86_400_000);
};

export function moneyOverview(rows: OverviewRows, opts: { year: number; today: string }): MoneyOverview {
  const { year, today } = opts;
  const inYear = (d: string) => d.startsWith(`${year}-`);
  const booked = rows.gigs.filter(isBookedGig);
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
  const expensesOf = new Map<string, number>();
  let otherExpenses = 0;
  for (const e of rows.expenses) {
    if (e.eventId && yearIds.has(e.eventId)) expensesOf.set(e.eventId, (expensesOf.get(e.eventId) ?? 0) + cents(e.amount));
    // Not tied to a booked gig (the rehearsal room, a cancelled gig's cost): a band expense on its date.
    else if ((!e.eventId || !bookedIds.has(e.eventId)) && inYear(e.date)) otherExpenses += cents(e.amount);
  }

  const t = { booked: 0, collected: 0, musicians: 0, gigExpenses: 0 };
  const gigs: OverviewGigLine[] = [];
  const owing: OwingClient[] = [];
  for (const g of yearGigs) {
    const fee = cents(g.fee);
    const musicians = musiciansOf.get(g.id) ?? 0;
    const expenses = expensesOf.get(g.id) ?? 0;
    const received = receivedCents(g);
    const due = Math.max(0, fee - received);
    t.booked += fee;
    t.collected += received;
    t.musicians += musicians;
    t.gigExpenses += expenses;
    gigs.push({
      id: g.id,
      title: g.title,
      date: g.date,
      client: g.clientName,
      fee: money(fee),
      musicians: money(musicians),
      expenses: money(expenses),
      profit: money(fee - musicians - expenses),
      received: money(received),
      due: money(due),
    });
    if (due > 0) {
      const asked = !!g.balance?.sentAt;
      const dueDate = (asked && g.balance?.dueDate) || g.date;
      const daysLate = Math.max(0, daysBetween(dueDate, today));
      owing.push({
        eventId: g.id,
        quoteId: g.quoteId,
        client: g.clientName,
        title: g.title,
        gigDate: g.date,
        due: money(due),
        dueDate,
        late: daysLate > 0,
        daysLate,
        asked,
        invoice: g.balance?.invoice ?? null,
      });
    }
  }
  owing.sort((a, b) => Number(b.late) - Number(a.late) || a.dueDate.localeCompare(b.dueDate) || a.eventId.localeCompare(b.eventId));

  // Cash basis: money in and out on the day it was recorded.
  const byMonth = cashByMonth(rows);
  const months: OverviewMonth[] = Array.from({ length: 12 }, (_, i) => {
    const key = `${year}-${String(i + 1).padStart(2, '0')}`;
    const m = byMonth.get(key);
    return { month: key, in: m?.in ?? 0, out: m?.out ?? 0, net: money(cents(m?.in ?? 0) - cents(m?.out ?? 0)) };
  });
  const approxDates = [...byMonth.entries()].some(([key, m]) => key.startsWith(`${year}-`) && m.approx);

  // Per musician, on the year's gigs.
  const people = new Map<string, { name: string | null; gigs: number; total: number; paid: number }>();
  for (const p of rows.payouts) {
    if (!yearIds.has(p.eventId) || !countsAsMusician(p)) continue;
    const row = people.get(p.userId) ?? { name: null, gigs: 0, total: 0, paid: 0 };
    row.name = row.name ?? p.name;
    row.gigs += 1;
    row.total += cents(p.fee);
    if (isPaidOut(p)) row.paid += cents(p.fee);
    people.set(p.userId, row);
  }
  const musicians: MusicianYear[] = [...people.entries()]
    .map(([userId, r]) => ({ userId, name: r.name, gigs: r.gigs, total: money(r.total), paid: money(r.paid), due: money(r.total - r.paid) }))
    .sort((a, b) => b.total - a.total || (a.name ?? '').localeCompare(b.name ?? '') || a.userId.localeCompare(b.userId));

  const expenses = t.gigExpenses + otherExpenses;
  const cashIn = months.reduce((n, m) => n + cents(m.in), 0);
  const cashOut = months.reduce((n, m) => n + cents(m.out), 0);
  return {
    year,
    totals: {
      booked: money(t.booked),
      collected: money(t.collected),
      toCollect: money(t.booked - t.collected),
      musicians: money(t.musicians),
      expenses: money(expenses),
      gigExpenses: money(t.gigExpenses),
      otherExpenses: money(otherExpenses),
      net: money(t.booked - t.musicians - expenses),
    },
    gigs,
    owing,
    months,
    cash: { in: money(cashIn), out: money(cashOut), net: money(cashIn - cashOut) },
    musicians,
    approxDates,
  };
}
