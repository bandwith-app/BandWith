/** What the three papers have in common: fields, lists, the example, what is missing, what this browser may give back. */
import type { Lang } from '../../i18n/langs';
import type { Say } from '../maker/about';
import { CURRENCIES, flaw, money, parseMoney, parsePaid } from './money';
import type { Doc } from './doc';

export type Row = Record<string, string>;
export type Values = Record<string, string | Row[]>;
/** area: several lines. date: as the browser's calendar gives it, year first. pick: the currency. paid: money already received, where a minus changes nothing. */
export type Kind = 'area' | 'money' | 'qty' | 'rate' | 'date' | 'pick';
export type Field = { k: string; l: string; kind?: Kind; hint?: string; max?: number; must?: boolean; wide?: boolean; rows?: number; paid?: boolean };
export type Rows = { k: string; one: string; add: string; cols: Field[]; max: number; labels?: boolean };
export type Group = { name: string; note?: string; fields?: Field[]; rows?: Rows };
export type Ctx = { say: Say; lang: Lang; blank?: boolean };
export type Paper = {
  id: 'rider' | 'contract' | 'invoice';
  /** Whose name goes in the file's name. */
  who: string;
  title: string;
  /** The start of the file's name, when it isn't the title. */
  file?: (say: Say, lang: Lang) => string;
  groups: Group[];
  example: (say: Say, lang: Lang) => Values;
  doc: (v: Values, c: Ctx) => Doc;
  missing: (v: Values) => string[];
  /** The figure worth seeing while you type, and what is wrong with it. */
  sums?: (v: Values, c: Ctx) => { label: string; value: string; warn: string };
  /** The fields that keep the figures blank ("items.0.price"), in the order of the form. */
  stop?: (v: Values) => string[];
};

export const maxOf = (f: Field) => f.max ?? (f.kind === 'area' ? 1200 : 80);
export const str = (v: Values, k: string) => (typeof v[k] === 'string' ? (v[k] as string).trim() : '');
export const list = (v: Values, k: string): Row[] => (Array.isArray(v[k]) ? (v[k] as Row[]) : []);
/** The rows with something written in them. */
export const filled = (rows: Row[]) => rows.filter((r) => Object.values(r).some((c) => c.trim()));

export const emptyValues = (p: Paper): Values => Object.fromEntries(p.groups.flatMap((g): [string, string | Row[]][] => [
  ...(g.fields ?? []).map((f): [string, string] => [f.k, '']), ...(g.rows ? [[g.rows.k, []] as [string, Row[]]] : []),
]));
export const missingIn = (p: Paper, v: Values) => p.groups.flatMap((g) => (g.fields ?? []).filter((f) => f.must && !str(v, f.k)).map((f) => f.l));

/** The figures that can't go in a sum, by the name of their field. */
export const flawed = (p: Paper, v: Values) => p.groups.flatMap((g) => {
  const no = (f: Field, x: string) => (f.kind === 'money' || f.kind === 'qty' || f.kind === 'rate') && !!flaw(f.kind, x, f.paid);
  return [...(g.fields ?? []).filter((f) => no(f, str(v, f.k))).map((f) => f.k),
    ...(g.rows ? list(v, g.rows.k).flatMap((r, i) => g.rows!.cols.filter((f) => no(f, r[f.k] ?? '')).map((f) => `${g.rows!.k}.${i}.${f.k}`)) : [])];
});

/** Control and invisible direction characters out: they break the PDF and the page. */
const ODD = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g;
const tidy = (x: unknown, f: Field) => {
  if (typeof x !== 'string') return '';
  if (f.kind === 'date') return /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : '';
  if (f.kind === 'pick') return CURRENCIES.includes(x) ? x : '';
  const s = x.replace(/\r\n?/g, '\n').replace(/\t/g, ' ').replace(ODD, '');
  return (f.kind === 'area' ? s : s.replace(/\n/g, ' ')).slice(0, maxOf(f));
};
export { tidy };
/** What the browser kept, made safe; null when it isn't a paper. */
export function clean(p: Paper, x: unknown): Values | null {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>, v = emptyValues(p);
  for (const g of p.groups) {
    for (const f of g.fields ?? []) v[f.k] = tidy(o[f.k], f);
    const r = g.rows, rows = r && o[r.k];
    if (r && Array.isArray(rows)) v[r.k] = rows.slice(0, r.max).map((it) => Object.fromEntries(r.cols.map((f) => [f.k, tidy((it as Row | null)?.[f.k], f)])));
  }
  return v;
}

/** Names into a sentence, all at once: what somebody typed is never read as another place to fill. */
export const fill = (s: string, names: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k: string) => names[k] ?? m);

/** The day in words, so nobody mixes up month and day (a bare ISO day is read as UTC). */
export const dayText = (iso: string, locale: string) => {
  const d = new Date(iso);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(+d) ? new Intl.DateTimeFormat(locale, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(d) : '';
};
/** An amount as it goes on paper. What can't be read stays as it was typed. */
export const amount = (typed: string, currency: string, lang: Lang, paid = false) => { const c = paid ? parsePaid(typed) : parseMoney(typed); return c == null ? typed.trim() : money(c, currency, lang); };
/** Several lines, each translated on its own. */
export const lines = (say: Say, ...l: string[]) => l.map(say).join('\n');
