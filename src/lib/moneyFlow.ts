/**
 * Money in, money out, left (hub, Dec 22): what came in, what went out and what is left, by the
 * day the money moved. ONE calculation for the two screens that show it, Money flow and the
 * "Money in and out" card of Analytics.
 *
 *   In   = what clients paid on the gigs (deposits and balances) + the other income typed in Money flow
 *   Out  = what was sent to musicians, confirmed by them or not yet (`sent`) + the expenses
 *   Left = in − out
 *
 * The exports and year-end papers keep their own rule (a payout counts once confirmed, M1): see
 * moneyExports.ts. Nothing here is stored.
 *
 * Counted once. Someone may have typed by hand a payment the gig already has:
 *   - typed on that gig, same direction and amount: it is that payment;
 *   - on no gig, same direction, currency and amount, within 14 days, and only one recorded payment
 *     it could be: it is that one;
 *   - more than one it could be, or that one already taken: added, and listed in `check`.
 * One recorded payment never cancels two typed entries. An entry whose category says what it was
 * for (a van, merchandise) is never taken for a musician's pay or a client's payment. The category
 * the form puts on an expense by itself says nothing: such an entry is added, and in `check` when
 * it could be a pay.
 */
import { parseLocalDate } from '@/lib/dates';
import { dateName, t } from '@/lib/i18n';
import { payoutDay } from '@/lib/payouts';
import { clientPayments, countsAsMusician, countsInCash, gigOtherCurrency, isPaidOut, isSentUnconfirmed, type OverviewRows, type TypedMoney } from '@/lib/moneyOverview';

/** The recorded payment a typed entry was taken for. */
export interface CountedOnce {
  /** The gig's title. */
  gig: string;
  /** Who was paid; null for a client's payment, or when more than one musician got that amount on the gig. */
  musician: string | null;
  /** The day of the recorded payment. */
  date: string;
}

/** A client's payment, or what was sent to a gig's musicians on one day: a line of Money flow. */
export interface GigMoney {
  id: string;
  type: 'income' | 'expense';
  eventId: string;
  gig: string;
  date: string;
  /** No day recorded: its gig's. */
  approx: boolean;
  amount: number;
  /** Null: the band's. */
  currency: string | null;
  /** A client's payment someone typed too: that entry says it is this one, and one line is enough. */
  typed?: string;
}

export interface MoneyFlowTotals {
  in: number;
  out: number;
  left: number;
  /** The part of `out` sent to musicians who have not confirmed it yet. */
  sent: number;
}

export interface MoneyFlow extends MoneyFlowTotals {
  year: number;
  /** Per month ("YYYY-MM"), of every year in the rows. */
  months: Record<string, { in: number; out: number; approx: boolean }>;
  /** A payment of the year has no recorded day: its gig's date is used. */
  approx: boolean;
  /** Money moved in other currencies in the year, each apart (180). */
  others: (MoneyFlowTotals & { currency: string })[];
  /** Typed entries not added, because the payment is already on a gig: by entry id. */
  once: Record<string, CountedOnce>;
  /** What is recorded on the gigs in the year, newest first: a line each in Recent activity (F3). Absent in a copy saved before it. */
  moved?: GigMoney[];
  /** Typed entries of the year that were added but may be a payment already on a gig. */
  check: { id: string; title: string; date: string; amount: number; type: 'income' | 'expense'; currency: string | null }[];
}

export const SAME_PAYMENT_DAYS = 14;

/** Window event: Money flow read other numbers than before (an entry added or deleted), so Analytics, open under it, reads again. */
export const MONEY_FLOW_CHANGED = 'bw:money-flow-changed';

const cents = (v: number): number => Math.round((Number(v) || 0) * 100);
const dayNumber = (ymd: string): number => Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10))) / 86_400_000;

/** Categories that say the entry was for something else than a client's payment or a musician's pay. */
export const OTHER_THINGS = new Set([
  'MERCHANDISE', 'ROYALTIES', 'REHEARSAL',
  'EQUIPMENT', 'TRAVEL', 'STUDIO', 'MARKETING', 'RENTAL', 'COMMISSION', 'PARKING', 'FOOD',
]);

/** The category an expense starts with in Money flow (FinanceExpanded), and on a gig (GigExpenseSheet). */
export const FIRST_EXPENSE_CATEGORY = 'EQUIPMENT';
export const FIRST_GIG_EXPENSE_CATEGORY = 'TRAVEL';

interface Moved {
  type: 'income' | 'expense';
  eventId: string;
  gig: string;
  musician: string | null;
  date: string;
  approx: boolean;
  cents: number;
  /** Null: the band's. */
  currency: string | null;
  sent: boolean;
}

/** The payments recorded on the gigs: the clients' and the musicians'. */
function recorded(rows: OverviewRows, bandCurrency: string | null | undefined): Moved[] {
  const gigs = new Map(rows.gigs.map((g) => [g.id, g]));
  const currencyOf = (id: string) => {
    const g = gigs.get(id);
    return g ? gigOtherCurrency(g, bandCurrency) : null;
  };
  const out: Moved[] = clientPayments(rows).map((p) => ({
    type: 'income', eventId: p.eventId, gig: p.title, musician: null, date: p.date, approx: p.approx, cents: cents(p.amount), currency: currencyOf(p.eventId), sent: false,
  }));
  for (const p of rows.payouts) {
    const g = gigs.get(p.eventId);
    const sent = isSentUnconfirmed(p);
    if (!g || !countsInCash(g) || !countsAsMusician(p) || !(sent || isPaidOut(p)) || cents(p.fee) <= 0) continue;
    const date = payoutDay({ paidAt: p.paidAt, paidOn: p.paidOn });
    if (!date) continue;
    out.push({ type: 'expense', eventId: p.eventId, gig: g.title, musician: p.name, date, approx: false, cents: cents(p.fee), currency: currencyOf(p.eventId), sent });
  }
  return out;
}

/** Everything typed by hand: the income, and the expenses each in its gig's currency. */
function typedMoney(rows: OverviewRows): TypedMoney[] {
  const currencyOf = new Map(rows.gigs.map((g) => [g.id, g.currency]));
  return [
    ...(rows.income ?? []),
    ...rows.expenses.map((e): TypedMoney => ({
      id: e.id, type: 'expense', eventId: e.eventId, date: e.date, title: e.title, category: e.category, amount: e.amount,
      currency: e.eventId ? currencyOf.get(e.eventId) ?? null : null,
    })),
  ];
}

/** A line per client payment; the musicians of a gig paid on the same day are one, without a pay typed by hand (that entry is its line). */
function gigMoney(moved: Moved[], typedFor: Map<Moved, string>): GigMoney[] {
  const lines = new Map<string, GigMoney & { cents: number }>();
  moved.forEach((m, i) => {
    if (m.type === 'expense' && typedFor.has(m)) return;
    const id = m.type === 'income' ? `in:${m.eventId}:${m.date}:${i}` : `out:${m.eventId}:${m.date}`;
    const line = lines.get(id) ?? { id, type: m.type, eventId: m.eventId, gig: m.gig, date: m.date, approx: m.approx, amount: 0, currency: m.currency, cents: 0 };
    line.cents += m.cents;
    line.amount = line.cents / 100;
    const typed = typedFor.get(m);
    if (typed) line.typed = typed;
    lines.set(id, line);
  });
  return [...lines.values()].map(({ cents: _cents, ...line }) => line).sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

export function moneyFlow(rows: OverviewRows, opts: { year: number; currency?: string | null }): MoneyFlow {
  const typed = typedMoney(rows);
  const moved = recorded(rows, opts.currency);
  const taken = new Set<Moved>();
  const once: Record<string, CountedOnce> = {};
  const typedFor = new Map<Moved, string>();
  const unsure = new Set<string>();
  const own = (t: TypedMoney) => gigOtherCurrency({ currency: t.currency }, opts.currency);
  const same = (t: TypedMoney, m: Moved) => m.type === t.type && m.cents === cents(t.amount) && m.currency === own(t);
  const category = (t: TypedMoney) => String(t.category ?? '').trim().toUpperCase();
  const maybe = [...typed]
    .filter((t) => cents(t.amount) > 0 && !OTHER_THINGS.has(category(t)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  // Typed on the gig that has the payment.
  for (const t of maybe) {
    if (!t.eventId) continue;
    const all = moved.filter((m) => m.eventId === t.eventId && same(t, m));
    if (all.length === 0) continue;
    const free = all.find((m) => !taken.has(m));
    if (!free) {
      unsure.add(t.id);
      continue;
    }
    taken.add(free);
    typedFor.set(free, t.id);
    once[t.id] = { gig: free.gig, musician: all.length === 1 ? free.musician : null, date: free.date };
  }

  // Typed on no gig: only when one payment, and one entry, can be meant. The nearest day goes first.
  const apart = (t: TypedMoney, m: Moved) => Math.abs(dayNumber(t.date) - dayNumber(m.date));
  const loose = maybe
    .filter((t) => !t.eventId)
    .map((t) => {
      const near = moved.filter((m) => same(t, m) && apart(t, m) <= SAME_PAYMENT_DAYS);
      const free = near.filter((m) => !taken.has(m));
      // Only one taken by an entry on its gig: that entry is it, and this one is to check.
      return { t, could: free.length > 0 ? free : near };
    })
    .filter((x) => x.could.length > 0)
    .sort((a, b) => apart(a.t, a.could[0]) - apart(b.t, b.could[0]) || a.t.date.localeCompare(b.t.date) || a.t.id.localeCompare(b.t.id));
  for (const { t, could } of loose) {
    if (could.length > 1 || taken.has(could[0])) {
      unsure.add(t.id);
      continue;
    }
    taken.add(could[0]);
    typedFor.set(could[0], t.id);
    once[t.id] = { gig: could[0].gig, musician: could[0].musician, date: could[0].date };
  }

  // Left on the category an expense starts with: nobody said what it was for.
  for (const t of typed) {
    if (t.type !== 'expense' || cents(t.amount) <= 0 || category(t) !== (t.eventId ? FIRST_GIG_EXPENSE_CATEGORY : FIRST_EXPENSE_CATEGORY)) continue;
    if (moved.some((m) => same(t, m) && (t.eventId ? m.eventId === t.eventId : apart(t, m) <= SAME_PAYMENT_DAYS))) unsure.add(t.id);
  }

  // The sums, in cents: per month in the band's currency, per currency for the year.
  const inYear = (d: string) => d.startsWith(`${opts.year}-`);
  const months = new Map<string, { in: number; out: number; approx: boolean }>();
  const totals = new Map<string, { in: number; out: number; sent: number }>();
  let approx = false;
  const add = (m: { type: 'income' | 'expense'; date: string; cents: number; currency: string | null; approx?: boolean; sent?: boolean }) => {
    const side = m.type === 'income' ? 'in' : 'out';
    if (!m.currency) {
      const month = months.get(m.date.slice(0, 7)) ?? { in: 0, out: 0, approx: false };
      month[side] += m.cents;
      if (m.approx) month.approx = true;
      months.set(m.date.slice(0, 7), month);
    }
    if (!inYear(m.date)) return;
    const sum = totals.get(m.currency ?? '') ?? { in: 0, out: 0, sent: 0 };
    sum[side] += m.cents;
    if (m.sent) sum.sent += m.cents;
    totals.set(m.currency ?? '', sum);
    if (m.approx && !m.currency) approx = true;
  };
  for (const m of moved) add(m);
  for (const t of typed) if (!once[t.id]) add({ type: t.type, date: t.date, cents: cents(t.amount), currency: own(t) });

  const asMoney = (s: { in: number; out: number; sent: number } | undefined): MoneyFlowTotals => {
    const { in: i, out: o, sent } = s ?? { in: 0, out: 0, sent: 0 };
    return { in: i / 100, out: o / 100, left: (i - o) / 100, sent: sent / 100 };
  };
  return {
    year: opts.year,
    ...asMoney(totals.get('')),
    months: Object.fromEntries([...months].map(([k, m]) => [k, { in: m.in / 100, out: m.out / 100, approx: m.approx }])),
    approx,
    others: [...totals]
      .filter(([k]) => k !== '')
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, s]) => ({ currency, ...asMoney(s) })),
    once,
    moved: gigMoney(moved.filter((m) => inYear(m.date)), typedFor),
    check: typed
      .filter((t) => unsure.has(t.id) && inYear(t.date))
      .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
      .map((t) => ({ id: t.id, title: t.title, date: t.date, amount: t.amount, type: t.type, currency: own(t) })),
  };
}

/**
 * The gig's own page: which of its expenses are a musician's pay it already counts. The same count as Money
 * flow's, on this gig's rows alone: an expense typed on a gig is only ever compared with that gig's payments.
 */
export function onceOnGig(
  gig: { id: string; title: string; date: string; status: string; type: string },
  musicians: { userId?: string; name: string; status: string; fee: number; paidAt?: string | null; paidOn?: string | null; receivedAt?: string | null }[],
  expenses: { id: string; title: string; date: string; category?: string | null; amount: number }[],
): Record<string, CountedOnce> {
  const rows: OverviewRows = {
    gigs: [{
      ...gig, venue: null, currency: null, fee: 0, depositAmount: 0, depositPaid: false, depositReceivedAmount: null, depositPaidOn: null,
      paymentStatus: '', paidOn: null, quoteId: null, clientName: null, balance: null,
    }],
    payouts: musicians.map((m) => ({
      eventId: gig.id, userId: m.userId ?? '', name: m.name, status: m.status, fee: Number(m.fee) || 0, paidAt: m.paidAt ?? null, paidOn: m.paidOn ?? null, method: null,
      ...(m.receivedAt === undefined ? {} : { receivedAt: m.receivedAt }),
    })),
    deputies: [],
    expenses: expenses.map((e) => ({ id: e.id, eventId: gig.id, date: e.date.slice(0, 10), title: e.title, category: e.category ?? null, amount: Number(e.amount) || 0, distance: null, distanceUnit: null, distanceRate: null })),
  };
  return moneyFlow(rows, { year: Number(gig.date.slice(0, 4)) || 0 }).once;
}

/** Why a typed entry isn't added: the payment is already on a gig. Said the same on Money flow and on the gig. */
export function onceWords(type: 'income' | 'expense', m: CountedOnce): string {
  const gig = m.gig || t('Untitled');
  const date = dateName(parseLocalDate(m.date), { month: 'short', day: 'numeric' });
  if (type === 'income') return t('Counted once: it’s the client’s payment for {gig}, {date}.', { gig, date });
  return m.musician
    ? t('Counted once: it’s {name}’s pay for {gig}, {date}.', { name: m.musician, gig, date })
    : t('Counted once: it’s a musician’s pay for {gig}, {date}.', { gig, date });
}

/** The rows for the booked numbers: an expense that is a musician's pay typed again is already in "Musicians". */
export const withoutTwice = (rows: OverviewRows, flow: MoneyFlow): OverviewRows => ({ ...rows, expenses: rows.expenses.filter((e) => !flow.once[e.id]) });
