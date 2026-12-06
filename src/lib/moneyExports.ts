/**
 * Exports and the year-end pack (plan F7, decision D7).
 *
 * CSV files of the band's money by payment date (income, expenses,
 * payouts) and the year-end totals per musician and deputy. They are built
 * from the rows of the money overview (bw_money_overview, admins only) with
 * its rules (src/lib/moneyOverview.ts), so an export adds up to what the
 * overview shows.
 *
 * US bands also get two helpers, both from dated tables and both "not tax
 * advice": whether the band has the musician's W-9 on file (a yes / no the
 * admin ticks, migration 213) and whether what they were paid in the year
 * reaches the 1099-NEC threshold. Mileage keeps the rate the band recorded;
 * the IRS rate printed next to it comes from the one dated table of the
 * gig expenses (gigExpenses.ts, plan F2). Everything here is pure.
 */
import { distanceUnitFor, irsMileageRate } from '@/lib/gigExpenses';
import { payoutDay, type PayoutMethod } from '@/lib/payouts';
import { clientPayments, countsAsMusician, isBookedGig, isPaidOut, isSentUnconfirmed, type OverviewRows } from '@/lib/moneyOverview';

// ------------------------------------------------------------------ CSV

/** A money cell: always two decimals, a plain point, no symbol (the currency has its own column). */
export interface AmountCell {
  amount: number;
}
export const amount = (v: number): AmountCell => ({ amount: Number(v) || 0 });

export type CsvCell = string | number | null | undefined | AmountCell;

const toCents = (v: number): number => {
  const n = Number(v) || 0;
  return Math.sign(n) * Math.round(Math.abs(n) * 100 + 1e-7);
};
const fixed = (v: number): string => (toCents(v) / 100).toFixed(2);

const cell = (v: CsvCell): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  if (typeof v === 'object') return fixed(v.amount);
  // Text a client or a musician typed must never run as a spreadsheet formula.
  const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** RFC 4180 text: CRLF lines, quoted where needed, a BOM so Excel reads UTF-8. */
export const csv = (rows: CsvCell[][]): string => `﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

// ------------------------------------------------------------------ labels

/** Every word the files print, already in the admin's language. */
export interface ExportLabels {
  date: string;
  gigDate: string;
  gig: string;
  client: string;
  kind: string;
  amount: string;
  currency: string;
  note: string;
  deposit: string;
  balance: string;
  payment: string;
  approx: string;
  category: string;
  title: string;
  distance: string;
  unit: string;
  rate: string;
  irsRate: string;
  paidOn: string;
  musician: string;
  method: string;
  /** A method with no label prints its own name. */
  methods: Partial<Record<PayoutMethod, string>>;
  name: string;
  type: string;
  member: string;
  deputy: string;
  gigs: string;
  /** "Paid in {year}" */
  paidInYear: string;
  stillToPay: string;
  /** "Sent, not confirmed": the column appears only when a payout is waiting (M1). */
  unconfirmed: string;
  agreed: string;
  w9: string;
  reaches1099: string;
  yes: string;
  no: string;
  total: string;
  /** "1099-NEC threshold for payments made in {year}: {amount}" */
  threshold: string;
  notAdvice: string;
  unknown: string;
  untitled: string;
}

const inYear = (d: string | null | undefined, year: number): boolean => !!d && d.startsWith(`${year}-`);
const sum = (values: number[]): number => values.reduce((n, v) => n + toCents(v), 0) / 100;
/** The currency the gigs are in (the band's); empty when none is on record. */
const currencyOf = (rows: OverviewRows): string => rows.gigs.find((g) => g.currency)?.currency ?? '';

// ------------------------------------------------------------------ income, expenses, payouts

/** The client payments recorded in `year`, each on the day it was recorded. */
export function incomeCsv(rows: OverviewRows, year: number, l: ExportLabels): string {
  const cur = currencyOf(rows);
  const list = clientPayments(rows).filter((p) => inYear(p.date, year));
  const kind = { deposit: l.deposit, balance: l.balance, payment: l.payment };
  return csv([
    [l.date, l.gigDate, l.gig, l.client, l.kind, l.amount, l.currency, l.note],
    ...list.map((p): CsvCell[] => [p.date, p.gigDate, p.title || l.untitled, p.client, kind[p.kind], amount(p.amount), cur, p.approx ? l.approx : null]),
    [null, null, null, null, l.total, amount(sum(list.map((p) => p.amount))), cur, null],
  ]);
}

/** The expenses dated in `year`. `us`: also the IRS mileage rate of that date (the dated table of gigExpenses). */
export function expensesCsv(rows: OverviewRows, year: number, l: ExportLabels, opts: { us: boolean }): string {
  const cur = currencyOf(rows);
  const titleOf = new Map(rows.gigs.map((g) => [g.id, g.title || l.untitled]));
  const list = rows.expenses.filter((e) => inYear(e.date, year)).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const head: CsvCell[] = [l.date, l.category, l.title, l.gig, l.amount, l.currency, l.distance, l.unit, l.rate];
  if (opts.us) head.push(l.irsRate);
  return csv([
    head,
    ...list.map((e) => {
      const row: CsvCell[] = [e.date, e.category, e.title, e.eventId ? titleOf.get(e.eventId) ?? null : null, amount(e.amount), cur, e.distance, e.distanceUnit, e.distanceRate];
      if (opts.us) row.push(e.distance != null && e.distanceUnit === 'mi' ? irsMileageRate(e.date) : null);
      return row;
    }),
    [null, null, null, l.total, amount(sum(list.map((e) => e.amount))), cur, null, null, null, ...(opts.us ? [null] : [])],
  ]);
}

interface PaidPayout {
  day: string;
  userId: string;
  name: string | null;
  eventId: string;
  fee: number;
  method: string | null;
}

/**
 * The payouts paid, with the day each counts on (the admin's date, else the
 * day it was ticked). Paid = confirmed by the member (M1); `sent`: the ones
 * the band sent that are still waiting for "Received" instead.
 */
const paidPayouts = (rows: OverviewRows, sent = false): PaidPayout[] => {
  const booked = new Set(rows.gigs.filter(isBookedGig).map((g) => g.id));
  const out: PaidPayout[] = [];
  for (const p of rows.payouts) {
    if (!(sent ? isSentUnconfirmed(p) : isPaidOut(p)) || !booked.has(p.eventId) || !countsAsMusician(p)) continue;
    const day = payoutDay({ paidAt: p.paidAt, paidOn: p.paidOn });
    if (day) out.push({ day, userId: p.userId, name: p.name, eventId: p.eventId, fee: p.fee, method: p.method });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.eventId.localeCompare(b.eventId) || a.userId.localeCompare(b.userId));
};

/** The payouts paid in `year`, each on the day it was paid. */
export function payoutsCsv(rows: OverviewRows, year: number, l: ExportLabels): string {
  const cur = currencyOf(rows);
  const gigOf = new Map(rows.gigs.map((g) => [g.id, g]));
  const list = paidPayouts(rows).filter((p) => inYear(p.day, year));
  return csv([
    [l.paidOn, l.musician, l.gig, l.gigDate, l.amount, l.currency, l.method],
    ...list.map((p): CsvCell[] => {
      const g = gigOf.get(p.eventId);
      return [p.day, p.name || l.unknown, g?.title || l.untitled, g?.date ?? null, amount(p.fee), cur, p.method ? l.methods[p.method as PayoutMethod] ?? p.method : null];
    }),
    [null, null, null, l.total, amount(sum(list.map((p) => p.fee))), cur, null],
  ]);
}

// ------------------------------------------------------------------ US helpers (dated tables, never tax advice)

/** The band is a US band: the country it invoices from, else its currency (as the mileage unit, plan F2). */
export const isUsBand = (band: { pricing_currency?: string | null; country?: string | null } | null | undefined): boolean =>
  !!band && distanceUnitFor(band) === 'mi';

/**
 * Form 1099-NEC reporting threshold, $ per payee per calendar year, from
 * the year of payment each one applies (irs.gov, "About Form 1099-NEC":
 * $600 for payments made through 2025; $2,000 for payments made in 2026,
 * indexed for inflation after that).
 *
 * ┌──────────────────────────────────────────────────────────────────────┐
 * │ EVERY JANUARY, FROM 2027: look up the year's figure on irs.gov and   │
 * │ add its row below, even when the amount did not move. Until then a   │
 * │ year with no row uses the last known figure, and the year-end pack   │
 * │ says of which year it is. Also on the release checklist (section 6). │
 * └──────────────────────────────────────────────────────────────────────┘
 */
const NEC_1099_THRESHOLDS: [fromYear: number, amount: number][] = [
  [0, 600],
  [2026, 2000],
];

/**
 * The threshold for payments made in `year`. `asOf`: the year the figure
 * is known for (a later year not in the table yet shows the last one, and
 * the pack says of which year it is).
 */
export function nec1099Threshold(year: number): { amount: number; asOf: number } {
  let entry = NEC_1099_THRESHOLDS[0];
  for (const e of NEC_1099_THRESHOLDS) if (year >= e[0]) entry = e;
  const last = NEC_1099_THRESHOLDS[NEC_1099_THRESHOLDS.length - 1][0];
  return { amount: entry[1], asOf: year > last ? last : year };
}

// ------------------------------------------------------------------ year-end pack

export type PayeeKind = 'member' | 'deputy';
export const payeeKey = (kind: PayeeKind, id: string): string => `${kind}:${id}`;

export interface YearEndPayee {
  kind: PayeeKind;
  /** The member's user id, or the deputy's id (band_deputies); a deputy removed since: their name. */
  id: string;
  /** False for a deputy no longer in the band's list: no W-9 flag can be kept for them. */
  flaggable: boolean;
  name: string | null;
  /** Gigs of the year they are on (not declined). */
  gigs: number;
  /** Members: paid in the year, by payment date. */
  paid: number;
  /** Members: fees on the year's gigs not paid yet (not sent). */
  due: number;
  /** Members: sent in the year, not confirmed by them yet. Not counted as paid (M1). */
  unconfirmed: number;
  /** Deputies: the fees agreed for the year's gigs (the app does not mark deputies paid). */
  agreed: number;
  /** US bands only (null elsewhere). */
  w9OnFile: boolean | null;
  /** US bands only: paid (deputies: agreed) is at or over the threshold. */
  reaches1099: boolean | null;
}

export interface YearEndPack {
  year: number;
  us: boolean;
  payees: YearEndPayee[];
  totals: { paid: number; due: number; unconfirmed: number; agreed: number };
  /** US bands only. */
  threshold: { amount: number; asOf: number } | null;
}

/** Totals per musician and deputy for `year`. `w9`: payeeKey of everyone whose W-9 is on file. */
export function yearEndPack(rows: OverviewRows, opts: { year: number; us: boolean; w9?: ReadonlySet<string> }): YearEndPack {
  const { year, us } = opts;
  const threshold = us ? nec1099Threshold(year) : null;
  const yearGigs = new Set(rows.gigs.filter((g) => isBookedGig(g) && inYear(g.date, year)).map((g) => g.id));

  const members = new Map<string, { name: string | null; gigs: number; paid: number; due: number; unconfirmed: number }>();
  const member = (userId: string, name: string | null) => {
    let m = members.get(userId);
    if (!m) members.set(userId, (m = { name: null, gigs: 0, paid: 0, due: 0, unconfirmed: 0 }));
    m.name = m.name ?? name;
    return m;
  };
  for (const p of rows.payouts) {
    if (!yearGigs.has(p.eventId) || !countsAsMusician(p)) continue;
    const m = member(p.userId, p.name);
    m.gigs += 1;
    if (!p.paidAt) m.due += toCents(p.fee);
  }
  // Paid in the year, by payment date: also for a gig of another year.
  for (const p of paidPayouts(rows)) if (inYear(p.day, year)) member(p.userId, p.name).paid += toCents(p.fee);
  // Sent in the year and still waiting for the member's "Received": shown apart, never as paid.
  for (const p of paidPayouts(rows, true)) if (inYear(p.day, year)) member(p.userId, p.name).unconfirmed += toCents(p.fee);

  const deputies = new Map<string, { id: string; flaggable: boolean; name: string; gigs: number; agreed: number }>();
  for (const d of rows.deputies) {
    if (!yearGigs.has(d.eventId)) continue;
    const key = d.deputyId ?? `name:${d.name}`;
    let row = deputies.get(key);
    if (!row) deputies.set(key, (row = { id: d.deputyId ?? d.name, flaggable: !!d.deputyId, name: d.name, gigs: 0, agreed: 0 }));
    row.gigs += 1;
    row.agreed += toCents(d.fee);
  }

  const flag = (kind: PayeeKind, id: string, flaggable: boolean, counted: number): Pick<YearEndPayee, 'w9OnFile' | 'reaches1099'> =>
    us && threshold
      ? { w9OnFile: flaggable && !!opts.w9?.has(payeeKey(kind, id)), reaches1099: counted >= toCents(threshold.amount) }
      : { w9OnFile: null, reaches1099: null };

  const payees: YearEndPayee[] = [
    ...[...members.entries()]
      .filter(([, m]) => m.gigs > 0 || m.paid > 0 || m.unconfirmed > 0)
      .map(([id, m]): YearEndPayee => ({ kind: 'member', id, flaggable: true, name: m.name, gigs: m.gigs, paid: m.paid / 100, due: m.due / 100, unconfirmed: m.unconfirmed / 100, agreed: 0, ...flag('member', id, true, m.paid) }))
      .sort((a, b) => b.paid - a.paid || b.due - a.due || (a.name ?? '').localeCompare(b.name ?? '') || a.id.localeCompare(b.id)),
    ...[...deputies.values()]
      .map((d): YearEndPayee => ({ kind: 'deputy', id: d.id, flaggable: d.flaggable, name: d.name, gigs: d.gigs, paid: 0, due: 0, unconfirmed: 0, agreed: d.agreed / 100, ...flag('deputy', d.id, d.flaggable, d.agreed) }))
      .sort((a, b) => b.agreed - a.agreed || (a.name ?? '').localeCompare(b.name ?? '')),
  ];

  return {
    year,
    us,
    payees,
    totals: { paid: sum(payees.map((p) => p.paid)), due: sum(payees.map((p) => p.due)), unconfirmed: sum(payees.map((p) => p.unconfirmed)), agreed: sum(payees.map((p) => p.agreed)) },
    threshold,
  };
}

/** The pack as a CSV. `formatMoney`: how the threshold line prints its amount (default "$2,000.00"). */
export function yearEndCsv(pack: YearEndPack, l: ExportLabels, currency: string, formatMoney?: (v: number) => string): string {
  const cur = currency || '';
  const yn = (v: boolean | null) => (v === null ? null : v ? l.yes : l.no);
  // "Sent, not confirmed" only when something is waiting: a pack with every payout confirmed keeps its columns.
  const waiting = pack.totals.unconfirmed > 0;
  const head: CsvCell[] = [l.name, l.type, l.gigs, l.paidInYear.replace('{year}', String(pack.year)), l.stillToPay, ...(waiting ? [l.unconfirmed] : []), l.agreed, l.currency];
  if (pack.us) head.push(l.w9, l.reaches1099);
  const body = pack.payees.map((p) => {
    const member = p.kind === 'member';
    const row: CsvCell[] = [p.name || l.unknown, member ? l.member : l.deputy, p.gigs, member ? amount(p.paid) : null, member ? amount(p.due) : null, ...(waiting ? [member ? amount(p.unconfirmed) : null] : []), member ? null : amount(p.agreed), cur];
    if (pack.us) row.push(yn(p.w9OnFile), yn(p.reaches1099));
    return row;
  });
  const total: CsvCell[] = [l.total, null, null, amount(pack.totals.paid), amount(pack.totals.due), ...(waiting ? [amount(pack.totals.unconfirmed)] : []), amount(pack.totals.agreed), cur];
  if (pack.us) total.push(null, null);
  const out: CsvCell[][] = [head, ...body, total];
  if (pack.us && pack.threshold) {
    const money = formatMoney ?? ((v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    out.push([], [l.threshold.replace('{year}', String(pack.threshold.asOf)).replace('{amount}', money(pack.threshold.amount))], [l.notAdvice]);
  }
  return csv(out);
}

/** "Velvet_Static_income_2026.csv" */
export const exportFileName = (bandName: string, what: 'income' | 'expenses' | 'payouts' | 'year_end', year: number): string => {
  const band = bandName.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Band';
  return `${band}_${what}_${year}.csv`;
};
