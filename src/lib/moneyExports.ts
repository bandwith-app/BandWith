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
 *
 * One total per currency (block 7 review, case 180): every row is in its
 * gig's own currency (a gig with none saved, and a band expense, in the
 * band's), and each file ends with one total per currency, the band's first,
 * never a sum across currencies. The band-currency totals are the overview's
 * (it leaves the other currencies out the same way, bandCurrencyRows). Only
 * payments in the band's currency count toward the 1099-NEC check.
 */
import { readable } from '@/lib/fileName';
import { bandCountry, irsMileageRate, type BandPlace } from '@/lib/gigExpenses';
import { isAmericanTimeZone } from '@/lib/stageUnits';
import { payoutDay, type PayoutMethod } from '@/lib/payouts';
import { OTHER_THINGS } from '@/lib/moneyFlow';
import { clientPayments, countsAsMusician, countsInCash, gigOtherCurrency, isBookedGig, isClosedByAdmin, isPaidOut, isSentUnconfirmed, type OverviewRows } from '@/lib/moneyOverview';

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
  /** "Received by musicians in {year}" */
  paidInYear: string;
  stillToPay: string;
  /** "Sent, not received yet": the column appears only when a payout is waiting (M1). */
  unconfirmed: string;
  /** "Closed by the admin": the column appears only when a payout was closed without "Received". */
  closed: string;
  agreed: string;
  /** In "agreed", for a sub booked with no fee. */
  noFee: string;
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
/** The currency the gigs are in (the first on record): the band's when the caller does not say; empty when none. */
const currencyOf = (rows: OverviewRows): string => rows.gigs.find((g) => g.currency)?.currency ?? '';
/** The band's currency: the one given, else the gigs' (as before). */
const bandCode = (rows: OverviewRows, currency?: string | null): string => String(currency ?? '').trim().toUpperCase() || currencyOf(rows);
/** Each gig's currency: its own when it is not the band's, else the band's. */
const gigCurrencies = (rows: OverviewRows, band: string): ((eventId: string | null | undefined) => string) => {
  const of = new Map(rows.gigs.map((g) => [g.id, gigOtherCurrency(g, band) ?? band]));
  return (eventId) => (eventId ? of.get(eventId) ?? band : band);
};
/** The band's currency first (always there), then the others by code. */
const byBandFirst = (band: string) => (a: string, b: string): number => (a === band ? -1 : b === band ? 1 : a.localeCompare(b));
/** One total per currency, the band's first (always, 0 when nothing). */
const totalsByCurrency = (items: { currency: string; amount: number }[], band: string): [string, number][] => {
  const acc = new Map<string, number>([[band, 0]]);
  for (const x of items) acc.set(x.currency, (acc.get(x.currency) ?? 0) + toCents(x.amount));
  return [...acc.entries()].sort(([a], [b]) => byBandFirst(band)(a, b)).map(([c, n]) => [c, n / 100]);
};

// ------------------------------------------------------------------ income, expenses, payouts

/** The client payments recorded in `year`, each on the day it was recorded, in its gig's currency. `currency`: the band's. */
export function incomeCsv(rows: OverviewRows, year: number, l: ExportLabels, currency?: string | null): string {
  const band = bandCode(rows, currency);
  const curOf = gigCurrencies(rows, band);
  const list = clientPayments(rows)
    .filter((p) => inYear(p.date, year))
    .map((p) => ({ ...p, currency: curOf(p.eventId) }));
  const kind = { deposit: l.deposit, balance: l.balance, payment: l.payment };
  return csv([
    [l.date, l.gigDate, l.gig, l.client, l.kind, l.amount, l.currency, l.note],
    ...list.map((p): CsvCell[] => [p.date, p.gigDate, p.title || l.untitled, p.client, kind[p.kind], amount(p.amount), p.currency, p.approx ? l.approx : null]),
    ...totalsByCurrency(list, band).map(([c, v]): CsvCell[] => [null, null, null, null, l.total, amount(v), c, null]),
  ]);
}

/** The words of a title or a name, with their capitals, without accents and "'s": "Cash for Màrta's gig" = Cash, for, Marta, gig. */
const wordsOf = (text: string | null | undefined): string[] =>
  (text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[łŁ]/g, (c) => (c === 'ł' ? 'l' : 'L'))
    .replace(/[øØ]/g, (c) => (c === 'ø' ? 'o' : 'O'))
    .replace(/['’]s(?![\p{L}\p{N}])/giu, '')
    .replace(/['’]/g, '')
    .match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];

/** First words of a name that alone don't say who: titles, stage names, everyday words. One or two letters don't either. */
const NOT_ALONE = new Set(['the', 'mrs', 'miss', 'big', 'lil', 'little', 'old', 'kid', 'van', 'bill', 'art']);

/**
 * How surely a title names someone: 2 = the full name, or the first name and an initial ("Marta C."), 1 = the first
 * name, 0 = not at all. Another initial or surname is someone else ("Marta R.", "Marta Ruiz" for Marta C.): after a
 * first name alone only a number or a small word can follow ("Marta pay"), and only where the name has its capital.
 */
function namedIn(typed: string[], name: string[]): 0 | 1 | 2 {
  const title = typed.map((w) => w.toLowerCase());
  const [first, ...rest] = name;
  if (!first) return 0;
  const alone = first.length > 2 && !NOT_ALONE.has(first);
  let sure: 0 | 1 = 0;
  for (let i = 0; i < title.length; i++) {
    if (title[i] !== first) continue;
    const next = title[i + 1];
    if (rest.length > 0 && name.join('').length > 2 && rest.every((w, k) => title[i + 1 + k] === w)) return 2;
    if (!alone) continue;
    if (rest.length > 0 && next && /^\p{L}$/u.test(next)) {
      if (rest.some((w) => w.startsWith(next))) return 2;
      continue;
    }
    if (!next || /^\p{N}/u.test(next) || (/^\p{Lu}/u.test(typed[i]) && /^\p{Ll}/u.test(typed[i + 1]))) sure = 1;
  }
  return sure;
}

/**
 * The expenses of `year` that are surely a pay of the same year's payouts file, typed again (hub, Dec 23): typed on
 * that gig, same amount, no category that says something else, and a title that names that musician and nobody else
 * who plays the gig. In doubt an expense stays: in both files it can be seen, in neither it is lost. So this asks
 * for more than Money flow does, where the row itself says it is counted once.
 */
function paysTypedAgain(rows: OverviewRows, year: number): Set<string> {
  const pays = paidPayouts(rows).filter((p) => inYear(p.day, year));
  const taken = new Set<PaidPayout>();
  const again = new Set<string>();
  const maybe = rows.expenses.flatMap((e) => {
    if (!e.eventId || !inYear(e.date, year) || toCents(e.amount) <= 0 || OTHER_THINGS.has(String(e.category ?? '').trim().toUpperCase())) return [];
    const title = wordsOf(e.title);
    const nameOf = (name: string | null) => wordsOf(name).map((w) => w.toLowerCase());
    const onGig = [
      ...rows.payouts.filter((p) => p.eventId === e.eventId).map((p) => ({ name: nameOf(p.name), userId: p.userId as string | null })),
      // A sub is never in the payouts file.
      ...rows.deputies.filter((d) => d.eventId === e.eventId).map((d) => ({ name: nameOf(d.name), userId: null })),
    ];
    const people = onGig.map((p) => ({ ...p, sure: namedIn(title, p.name) })).filter((p) => p.sure > 0);
    // "Marta C." names Marta C., not Marta R. too.
    const named = people.filter((p) => !people.some((q) => q.name[0] === p.name[0] && q.sure > p.sure));
    // Nobody, or two people: "Marta and Leo", "Marta C. and Marta R.".
    if (named.length === 0 || (named.length > 1 && named[0].sure === 2) || named.some((p) => p.name[0] !== named[0].name[0])) return [];
    // The first name of anyone else on the gig, however short, is someone else: "Marta + Leo", "Marta and Jo".
    const words = title.map((w) => w.toLowerCase());
    if (onGig.some((p) => p.name[0] && p.name[0] !== named[0].name[0] && words.includes(p.name[0]))) return [];
    const theirs = named.map((p) => pays.find((x) => x.eventId === e.eventId && x.userId === p.userId && toCents(x.fee) === toCents(e.amount)));
    return theirs.every((x): x is PaidPayout => !!x) ? [{ e, theirs, sure: named[0].sure }] : [];
  });
  // The one that says more goes first. Each pay is one line, no more.
  maybe.sort((a, b) => b.sure - a.sure || a.e.date.localeCompare(b.e.date) || a.e.id.localeCompare(b.e.id));
  for (const { e, theirs } of maybe) {
    const free = theirs.find((x) => !taken.has(x));
    if (!free) continue;
    taken.add(free);
    again.add(e.id);
  }
  return again;
}

/**
 * The expenses dated in `year`, an expense of a gig in that gig's currency, a band expense in the
 * band's. `us`: also the IRS mileage rate of that date (the dated table of gigExpenses). `currency`: the band's.
 *
 * A musician's pay typed again as an expense is left out only when it is surely one in the same year's payouts file
 * (paysTypedAgain): the two files together count it once.
 */
export function expensesCsv(rows: OverviewRows, year: number, l: ExportLabels, opts: { us: boolean; currency?: string | null }): string {
  const band = bandCode(rows, opts.currency);
  const curOf = gigCurrencies(rows, band);
  const titleOf = new Map(rows.gigs.map((g) => [g.id, g.title || l.untitled]));
  const again = paysTypedAgain(rows, year);
  const list = rows.expenses
    .filter((e) => inYear(e.date, year) && !again.has(e.id))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .map((e) => ({ ...e, currency: curOf(e.eventId) }));
  const head: CsvCell[] = [l.date, l.category, l.title, l.gig, l.amount, l.currency, l.distance, l.unit, l.rate];
  if (opts.us) head.push(l.irsRate);
  return csv([
    head,
    ...list.map((e) => {
      const row: CsvCell[] = [e.date, e.category, e.title, e.eventId ? titleOf.get(e.eventId) ?? null : null, amount(e.amount), e.currency, e.distance, e.distanceUnit, e.distanceRate];
      if (opts.us) row.push(e.distance != null && e.distanceUnit === 'mi' ? irsMileageRate(e.date) : null);
      return row;
    }),
    ...totalsByCurrency(list, band).map(([c, v]): CsvCell[] => [null, null, null, l.total, amount(v), c, null, null, null, ...(opts.us ? [null] : [])]),
  ]);
}

interface PaidPayout {
  day: string;
  userId: string;
  name: string | null;
  eventId: string;
  fee: number;
  method: string | null;
  /** By an admin, without the musician's "Received". */
  closed: boolean;
}

/**
 * The payouts paid, with the day each counts on (the admin's date, else the
 * day it was ticked). Paid = confirmed by the member (M1); `sent`: the ones
 * the band sent that are still waiting for "Received" instead.
 */
const paidPayouts = (rows: OverviewRows, sent = false): PaidPayout[] => {
  // A musician paid for a gig cancelled later was paid all the same.
  const counted = new Set(rows.gigs.filter(countsInCash).map((g) => g.id));
  const out: PaidPayout[] = [];
  for (const p of rows.payouts) {
    if (!(sent ? isSentUnconfirmed(p) : isPaidOut(p)) || !counted.has(p.eventId) || !countsAsMusician(p)) continue;
    const day = payoutDay({ paidAt: p.paidAt, paidOn: p.paidOn });
    if (day) out.push({ day, userId: p.userId, name: p.name, eventId: p.eventId, fee: p.fee, method: p.method, closed: isClosedByAdmin(p) });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.eventId.localeCompare(b.eventId) || a.userId.localeCompare(b.userId));
};

/** The payouts paid in `year`, each on the day it was paid, in its gig's currency. `currency`: the band's. */
export function payoutsCsv(rows: OverviewRows, year: number, l: ExportLabels, currency?: string | null): string {
  const band = bandCode(rows, currency);
  const curOf = gigCurrencies(rows, band);
  const gigOf = new Map(rows.gigs.map((g) => [g.id, g]));
  const list = paidPayouts(rows)
    .filter((p) => inYear(p.day, year))
    .map((p) => ({ ...p, currency: curOf(p.eventId), amount: p.fee }));
  return csv([
    [l.paidOn, l.musician, l.gig, l.gigDate, l.amount, l.currency, l.method],
    ...list.map((p): CsvCell[] => {
      const g = gigOf.get(p.eventId);
      return [p.day, p.name || l.unknown, g?.title || l.untitled, g?.date ?? null, amount(p.fee), p.currency, p.method ? l.methods[p.method as PayoutMethod] ?? p.method : null];
    }),
    ...totalsByCurrency(list, band).map(([c, v]): CsvCell[] => [null, null, null, l.total, amount(v), c, null]),
  ]);
}

// ------------------------------------------------------------------ US helpers (dated tables, never tax advice)

/**
 * Who reads US tax words (IRS rate, W-9, 1099): a band whose country is US, or, with no country, whose
 * time zone is American. Never by currency or by feet: a New Zealand band may use both.
 */
export const isUsBand = (band: (BandPlace & { time_zone?: string | null }) | null | undefined): boolean => {
  const country = bandCountry(band);
  return country ? country === 'US' : isAmericanTimeZone(band?.time_zone);
};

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

/** A payee's money on the year's gigs in one other currency than the band's (180): never in their band-currency figures. */
export interface YearEndOther {
  currency: string;
  /** Their gigs of the year in that currency. */
  gigs: number;
  paid: number;
  due: number;
  unconfirmed: number;
  closed: number;
  agreed: number;
}

export interface YearEndPayee {
  kind: PayeeKind;
  /** The member's user id, or the deputy's id (band_deputies); a deputy removed since: their name. */
  id: string;
  /** False for a deputy no longer in the band's list: no W-9 flag can be kept for them. */
  flaggable: boolean;
  name: string | null;
  /** Gigs of the year they are on (not declined), in every currency. */
  gigs: number;
  /** Members: received (confirmed by them) in the year, by payment date, in the band's currency. */
  paid: number;
  /** Members: fees on the year's gigs already played, not paid yet (not sent), in the band's currency. */
  due: number;
  /** Members: sent in the year, not confirmed by them yet, in the band's currency. Not counted as paid (M1). */
  unconfirmed: number;
  /** Members: closed by an admin in the year, without their "Received", in the band's currency. Never in `paid`. */
  closed: number;
  /** Deputies: the fees agreed for the year's gigs (the app does not mark deputies paid), in the band's currency. */
  agreed: number;
  /** The same figures on gigs in other currencies, one entry per currency, by code (180). */
  other: YearEndOther[];
  /** US bands only (null elsewhere). */
  w9OnFile: boolean | null;
  /** US bands only: paid or closed (deputies: agreed) in the band's currency is at or over the threshold. */
  reaches1099: boolean | null;
}

export interface YearEndPack {
  year: number;
  us: boolean;
  payees: YearEndPayee[];
  /** In the band's currency. */
  totals: { paid: number; due: number; unconfirmed: number; closed: number; agreed: number };
  /** The other currencies' totals, one per currency, by code (180): never in `totals`. */
  otherTotals: { currency: string; paid: number; due: number; unconfirmed: number; closed: number; agreed: number }[];
  /** US bands only. */
  threshold: { amount: number; asOf: number } | null;
}

type Money = { gigs: number; paid: number; due: number; unconfirmed: number; closed: number; agreed: number };
const noMoney = (): Money => ({ gigs: 0, paid: 0, due: 0, unconfirmed: 0, closed: 0, agreed: 0 });

/**
 * Totals per musician and deputy for `year`. `w9`: payeeKey of everyone whose W-9 is on file.
 * `currency`: the band's (else the gigs'); money on a gig in another currency is kept apart, per
 * currency, and never counts toward the 1099-NEC threshold (a threshold in dollars).
 * `today`: a gig from today on isn't owed yet (F14).
 */
export function yearEndPack(rows: OverviewRows, opts: { year: number; us: boolean; w9?: ReadonlySet<string>; currency?: string | null; today?: string }): YearEndPack {
  const { year, us } = opts;
  const threshold = us ? nec1099Threshold(year) : null;
  const band = bandCode(rows, opts.currency);
  const curOf = gigCurrencies(rows, band);
  const yearGigs = new Set(rows.gigs.filter((g) => isBookedGig(g) && inYear(g.date, year)).map((g) => g.id));
  const ahead = new Set(opts.today ? rows.gigs.filter((g) => g.date >= opts.today!).map((g) => g.id) : []);

  // Per payee: the band's currency, and each other one apart (in cents).
  type Row = { name: string | null; money: Map<string, Money> };
  const at = (r: Row, eventId: string): Money => {
    const cur = curOf(eventId);
    let m = r.money.get(cur);
    if (!m) r.money.set(cur, (m = noMoney()));
    return m;
  };
  const members = new Map<string, Row>();
  const member = (userId: string, name: string | null) => {
    let m = members.get(userId);
    if (!m) members.set(userId, (m = { name: null, money: new Map() }));
    m.name = m.name ?? name;
    return m;
  };
  for (const p of rows.payouts) {
    if (!yearGigs.has(p.eventId) || !countsAsMusician(p)) continue;
    const m = at(member(p.userId, p.name), p.eventId);
    m.gigs += 1;
    if (!p.paidAt && p.status === 'confirmed' && !ahead.has(p.eventId)) m.due += toCents(p.fee);
  }
  // Paid in the year, by payment date: also for a gig of another year.
  for (const p of paidPayouts(rows)) if (inYear(p.day, year)) at(member(p.userId, p.name), p.eventId)[p.closed ? 'closed' : 'paid'] += toCents(p.fee);
  // Sent in the year and still waiting for the member's "Received": shown apart, never as paid.
  for (const p of paidPayouts(rows, true)) if (inYear(p.day, year)) at(member(p.userId, p.name), p.eventId).unconfirmed += toCents(p.fee);

  const deputies = new Map<string, Row & { id: string; flaggable: boolean }>();
  for (const d of rows.deputies) {
    if (!yearGigs.has(d.eventId)) continue;
    const key = d.deputyId ?? `name:${d.name}`;
    let row = deputies.get(key);
    if (!row) deputies.set(key, (row = { id: d.deputyId ?? d.name, flaggable: !!d.deputyId, name: d.name, money: new Map() }));
    const m = at(row, d.eventId);
    m.gigs += 1;
    m.agreed += toCents(d.fee);
  }

  const flag = (kind: PayeeKind, id: string, flaggable: boolean, counted: number): Pick<YearEndPayee, 'w9OnFile' | 'reaches1099'> =>
    us && threshold
      ? { w9OnFile: flaggable && !!opts.w9?.has(payeeKey(kind, id)), reaches1099: counted >= toCents(threshold.amount) }
      : { w9OnFile: null, reaches1099: null };
  const others = (r: Row): YearEndOther[] =>
    [...r.money.entries()]
      .filter(([c]) => c !== band)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, m]) => ({ currency, gigs: m.gigs, paid: m.paid / 100, due: m.due / 100, unconfirmed: m.unconfirmed / 100, closed: m.closed / 100, agreed: m.agreed / 100 }));
  const payee = (kind: PayeeKind, id: string, flaggable: boolean, r: Row): YearEndPayee => {
    const own = r.money.get(band) ?? noMoney();
    const other = others(r);
    return {
      kind,
      id,
      flaggable,
      name: r.name,
      gigs: own.gigs + other.reduce((n, o) => n + o.gigs, 0),
      paid: own.paid / 100,
      due: own.due / 100,
      unconfirmed: own.unconfirmed / 100,
      closed: own.closed / 100,
      agreed: own.agreed / 100,
      other,
      // Only the band's currency: the threshold is in it (a euro payout is never "$"). Money an admin closed went out all the same.
      ...flag(kind, id, flaggable, kind === 'member' ? own.paid + own.closed : own.agreed),
    };
  };

  const payees: YearEndPayee[] = [
    ...[...members.entries()]
      .map(([id, m]) => payee('member', id, true, m))
      .filter((p) => p.gigs > 0 || p.paid > 0 || p.unconfirmed > 0 || p.closed > 0 || p.other.some((o) => o.paid > 0 || o.unconfirmed > 0 || o.closed > 0))
      .sort((a, b) => b.paid + b.closed - (a.paid + a.closed) || b.due - a.due || (a.name ?? '').localeCompare(b.name ?? '') || a.id.localeCompare(b.id)),
    ...[...deputies.values()].map((d) => payee('deputy', d.id, d.flaggable, d)).sort((a, b) => b.agreed - a.agreed || (a.name ?? '').localeCompare(b.name ?? '')),
  ];

  const otherTotals = new Map<string, Money>();
  for (const p of payees)
    for (const o of p.other) {
      const t = otherTotals.get(o.currency) ?? noMoney();
      otherTotals.set(o.currency, t);
      t.paid += toCents(o.paid);
      t.due += toCents(o.due);
      t.unconfirmed += toCents(o.unconfirmed);
      t.closed += toCents(o.closed);
      t.agreed += toCents(o.agreed);
    }

  return {
    year,
    us,
    payees,
    totals: { paid: sum(payees.map((p) => p.paid)), due: sum(payees.map((p) => p.due)), unconfirmed: sum(payees.map((p) => p.unconfirmed)), closed: sum(payees.map((p) => p.closed)), agreed: sum(payees.map((p) => p.agreed)) },
    otherTotals: [...otherTotals.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([currency, t]) => ({ currency, paid: t.paid / 100, due: t.due / 100, unconfirmed: t.unconfirmed / 100, closed: t.closed / 100, agreed: t.agreed / 100 })),
    threshold,
  };
}

/**
 * The pack as a CSV, one row per payee and currency (the band's first) and one total per currency.
 * `currency`: the band's. `formatMoney`: how the threshold line prints its amount (default "$2,000.00").
 */
export function yearEndCsv(pack: YearEndPack, l: ExportLabels, currency: string, formatMoney?: (v: number) => string): string {
  const cur = currency || '';
  const yn = (v: boolean | null) => (v === null ? null : v ? l.yes : l.no);
  // "Sent, not received yet" only when something is waiting: a pack with every payout confirmed keeps its columns.
  const waiting = pack.totals.unconfirmed > 0 || (pack.otherTotals ?? []).some((o) => o.unconfirmed > 0);
  // The same for what an admin closed.
  const closed = pack.totals.closed > 0 || (pack.otherTotals ?? []).some((o) => o.closed > 0);
  const head: CsvCell[] = [l.name, l.type, l.gigs, l.paidInYear.replace('{year}', String(pack.year)), l.stillToPay, ...(waiting ? [l.unconfirmed] : []), ...(closed ? [l.closed] : []), l.agreed, l.currency];
  if (pack.us) head.push(l.w9, l.reaches1099);
  const line = (member: boolean, first: CsvCell[], m: { paid: number; due: number; unconfirmed: number; closed: number; agreed: number }, code: string): CsvCell[] => [
    ...first,
    member ? amount(m.paid) : null,
    member ? amount(m.due) : null,
    ...(waiting ? [member ? amount(m.unconfirmed) : null] : []),
    ...(closed ? [member ? amount(m.closed) : null] : []),
    member ? null : m.agreed > 0 ? amount(m.agreed) : l.noFee,
    code,
  ];
  const body = pack.payees.flatMap((p) => {
    const member = p.kind === 'member';
    const other = p.other ?? [];
    const otherGigs = other.reduce((n, o) => n + o.gigs, 0);
    const name = p.name || l.unknown;
    const type = member ? l.member : l.deputy;
    const out: CsvCell[][] = [];
    // The band's currency row; left out for someone only on gigs in other currencies.
    if (other.length === 0 || p.gigs > otherGigs || p.paid > 0 || p.due > 0 || p.unconfirmed > 0 || p.closed > 0 || p.agreed > 0) {
      const row = line(member, [name, type, p.gigs - otherGigs], p, cur);
      if (pack.us) row.push(yn(p.w9OnFile), yn(p.reaches1099));
      out.push(row);
    }
    for (const o of other) {
      // The 1099 check is in the band's currency only: no Yes/No on another currency's row.
      const row = line(member, [name, type, o.gigs], o, o.currency);
      if (pack.us) row.push(null, null);
      out.push(row);
    }
    return out;
  });
  const totals: CsvCell[][] = [{ currency: cur, ...pack.totals }, ...(pack.otherTotals ?? [])].map((t) => {
    const row: CsvCell[] = [l.total, null, null, amount(t.paid), amount(t.due), ...(waiting ? [amount(t.unconfirmed)] : []), ...(closed ? [amount(t.closed)] : []), amount(t.agreed), t.currency];
    if (pack.us) row.push(null, null);
    return row;
  });
  const out: CsvCell[][] = [head, ...body, ...totals];
  if (pack.us && pack.threshold) {
    const money = formatMoney ?? ((v: number) => `$${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
    out.push([], [l.threshold.replace('{year}', String(pack.threshold.asOf)).replace('{amount}', money(pack.threshold.amount))], [l.notAdvice]);
  }
  return csv(out);
}

/** "Velvet_Static_income_2026.csv" */
export const exportFileName = (bandName: string, what: 'income' | 'expenses' | 'payouts' | 'year_end', year: number): string => {
  const band = readable(bandName).replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'Band';
  return `${band}_${what}_${year}.csv`;
};
