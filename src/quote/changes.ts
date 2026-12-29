/**
 * 352: what changes between the page the client accepted and the one they are asked about, in the order they read it.
 * Raw values (a day, "20:30-23:30", a number): the app and the client's page each say them in their own words.
 * Pure, with no app code behind it: quote.html uses it too.
 */
import type { ClientQuoteSnapshot } from './types';

export type ChangedFact =
  | 'day' | 'hours' | 'place' | 'city' | 'lineup' | 'sets' | 'included' | 'tax' | 'price' | 'deposit' | 'validUntil' | 'guests' | 'title' | 'conditions' | 'terms' | 'notes';

export interface PageChange {
  fact: ChangedFact;
  /** Null: that side has none. Both null: too long to say here, only that it changed. */
  was: string | number | null;
  now: string | number | null;
}

type Page = Partial<ClientQuoteSnapshot>;
const text = (v: unknown): string | null => String(v ?? '').replace(/\s+/g, ' ').trim() || null;
const cents = (v: unknown) => Math.round((Number(v) || 0) * 100);

export function pageChanges(was: Page, now: Page): PageChange[] {
  const out: PageChange[] = [];
  const say = (fact: ChangedFact, a: string | number | null, b: string | number | null) => {
    if (a !== b) out.push({ fact, was: a, now: b });
  };
  const named = (fact: ChangedFact, a: unknown, b: unknown) => {
    if (JSON.stringify(a) !== JSON.stringify(b)) out.push({ fact, was: null, now: null });
  };
  const hours = (p: Page) => (p.start || p.end ? `${p.start ?? ''}-${p.end ?? ''}` : null);
  say('day', text(was.date)?.slice(0, 10) ?? null, text(now.date)?.slice(0, 10) ?? null);
  say('hours', hours(was), hours(now));
  say('place', text(was.venue), text(now.venue));
  say('city', text(was.city), text(now.city));
  say('lineup', text(was.lineup), text(now.lineup));
  say('sets', text(was.sets), text(now.sets));
  const rows = (p: Page) => [(p.items ?? []).map((i) => [text(i.label), text(i.detail), i.amount == null ? null : cents(i.amount)]), cents(p.discount), text(p.discountNote)];
  named('included', rows(was), rows(now));
  const sameSum = cents(was.total) === cents(now.total) && was.currency === now.currency;
  if (sameSum) named('tax', [text(was.vatLabel), cents(was.vat)], [text(now.vatLabel), cents(now.vat)]);
  else out.push({ fact: 'price', was: Number(was.total) || 0, now: Number(now.total) || 0 });
  const deposit = (p: Page) => (p.deposit && p.deposit.amount > 0 ? p.deposit.amount : null);
  if (cents(deposit(was)) !== cents(deposit(now))) out.push({ fact: 'deposit', was: deposit(was), now: deposit(now) });
  else named('deposit', text(was.deposit?.dueDate), text(now.deposit?.dueDate));
  say('validUntil', text(was.validUntil)?.slice(0, 10) ?? null, text(now.validUntil)?.slice(0, 10) ?? null);
  say('guests', Number(was.guests) || null, Number(now.guests) || null);
  // An event with no name has its day for a title: that is said already.
  const dayName = (p: Page) => !!p.date && !!text(p.title)?.includes(String(Number(p.date.slice(8, 10))));
  if (!(was.date !== now.date && dayName(was) && dayName(now))) say('title', text(was.title), text(now.title));
  const conditions = (p: Page) => (p.conditions ?? []).map((c) => [text(c.label), text(c.value)]);
  named('conditions', conditions(was), conditions(now));
  named('terms', text(was.terms), text(now.terms));
  named('notes', text(was.notes), text(now.notes));
  return out;
}
