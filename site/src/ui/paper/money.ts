/**
 * Amounts as people type them, in whole cents. "2.400", "2,400" and "2 400" are
 * two thousand four hundred in every language: three figures after a separator
 * are thousands, one or two are cents. What can be read two ways, or not at
 * all, is null and the form says so: never a wrong number.
 */
import { INTL_LOCALE, type Lang } from '../../i18n/langs';

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'CHF', 'MXN', 'ARS', 'COP', 'PEN'];
export const currencyIn = (lang: Lang) => (lang === 'en' ? 'USD' : 'EUR');

const MONEY = /^(?:[A-Z]{1,3}(?=[$\u20ac£\s]))?\s*[$\u20ac£]?\s*|\s*(?:[$\u20ac£]|[A-Z]{3}|euros?|dollars?|dollari|dólares)$/g;
const PLAIN = /^(\d+)(?:[.,](\d{0,2}))?$/, CENTS = /^()[.,](\d{1,2})$/, GROUPS = /^([1-9]\d{0,2}(?:([.,’' ])\d{3})(?:\2\d{3})*)(?:(?!\2)[.,](\d{0,2}))?$/;
const MINUS = /^[-−–—]\s*/;
/** The most a price and a quantity can be, in hundredths: thirty lines of them, taxed whole, are still an exact number. */
const MOST = { money: 9_999_999_999, qty: 1_000_000 };
/** Hundredths of whatever is written there, or null when it isn't a figure. */
function read(typed: string): number | null {
  const s = typed.trim().replace(MINUS, ''), a = s.replace(MONEY, '').replace(/\s/g, ' ').trim();
  const v = s === typed.trim() ? a.replace(MINUS, '') : a, minus = s !== typed.trim() || v !== a; // -$600 and $-600
  const m = PLAIN.exec(v) ?? CENTS.exec(v), g = m ? null : GROUPS.exec(v);
  if (!m && !g) return null;
  const whole = (m ? m[1] : g![1].replace(/\D/g, '')) || '0', cents = ((m ? m[2] : g![3]) ?? '').padEnd(2, '0');
  if (whole.replace(/^0+/, '').length > 13) return null;
  const n = Number(whole) * 100 + Number(cents);
  return minus && n ? -n : n;
}
/** Cents, or null when it isn't an amount under a hundred million. */
export function parseMoney(typed: string): number | null {
  const n = read(typed);
  return n == null || Math.abs(n) > MOST.money ? null : n;
}
/** What was already paid: "-600" is six hundred paid, not six hundred more to pay. */
export const parsePaid = (typed: string) => { const n = parseMoney(typed); return n == null ? null : Math.abs(n); };
/** Something is written there, and it isn't an amount. */
export const bad = (typed: string) => !!typed.trim() && parseMoney(typed) == null;

/** A percentage in thousandths: "8.875" is eight and a bit, not a thousand. */
export function parseRate(typed: string): number | null {
  const m = /^(\d{1,3})(?:[.,](\d{0,3}))?\s*%?$/.exec(typed.trim());
  const n = m ? Number(m[1]) * 1000 + Number((m[2] ?? '').padEnd(3, '0')) : NaN;
  return n <= 100000 ? n : null;
}

/** Italian groups from four figures (2.400), Spanish from five (2400, 12.500), as the rest of the site does (i18n/translate.ts). */
const two = (cents: number, o: Intl.NumberFormatOptions, lang: Lang) => new Intl.NumberFormat(INTL_LOCALE[lang], { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: (lang === 'it' ? 'always' : 'auto') as unknown as boolean, ...o }).format(cents / 100);
export const money = (cents: number, currency: string, lang: Lang) => two(cents, { style: 'currency', currency: CURRENCIES.includes(currency) ? currency : currencyIn(lang) }, lang);
/** Without the currency, for a field: "2,400", "600.50". */
export const plain = (cents: number, lang: Lang) => two(cents, cents % 100 ? {} : { minimumFractionDigits: 0 }, lang);
/** A quantity as it was read: "1.500" is written 1,500, "1.5" stays one and a half. */
export const count = (typed: string, lang: Lang) => { const n = read(typed); return n == null ? typed.trim() : two(n, { minimumFractionDigits: 0 }, lang); };

/** Why a figure can't go in the sums: not a figure, under zero (a deposit may be, see parsePaid), or too big to add up. */
export type Flaw = '' | 'bad' | 'minus' | 'big';
export function flaw(kind: 'money' | 'qty' | 'rate', typed: string, paid = false): Flaw {
  if (!typed.trim()) return '';
  if (kind === 'rate') return parseRate(typed) == null ? 'bad' : '';
  const n = read(typed);
  return n == null ? 'bad' : n < 0 && !paid ? 'minus' : Math.abs(n) > MOST[kind] ? 'big' : '';
}

/** a × b ÷ d, rounded to the nearest, a half away from zero: in whole numbers, so nothing slips. */
function share(a: number, b: number, d: number) {
  const p = BigInt(a) * BigInt(b), up = p < 0n ? -p : p, D = BigInt(d);
  const r = Number((up * 2n + D) / (D * 2n));
  return p < 0n ? -r : r;
}
export type Item = { what?: string; qty?: string; price?: string };
export type Sums = { lines: (number | null)[]; subtotal: number; tax: number | null; total: number; deposit: number; due: number; ok: boolean };
/** Quantity × price a line, the tax on all of them, the deposit off the total. `ok` false: something typed can't go in a sum (flaw), so no sum is right. */
export function invoiceSums(items: Item[], rate: string, paid: string): Sums {
  let ok = !flaw('money', paid, true) && !flaw('rate', rate);
  const lines = items.map(({ qty = '', price = '' }) => {
    if (flaw('qty', qty) || flaw('money', price)) { ok = false; return null; }
    const p = parseMoney(price), q = qty.trim() ? parseMoney(qty) : 100;
    return p == null || q == null ? null : share(p, q, 100);
  });
  const subtotal = lines.reduce<number>((t, l) => t + (l ?? 0), 0), pct = parseRate(rate);
  const tax = pct == null ? null : share(subtotal, pct, 100000), total = subtotal + (tax ?? 0), deposit = parsePaid(paid) ?? 0;
  return { lines, subtotal, tax, total, deposit, due: total - deposit, ok };
}
