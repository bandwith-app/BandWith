/**
 * 2.0: the quote as it is saved against the version the client has.
 *
 * The published summary is made on the admin's phone, after the save: an app closed in
 * between leaves the client with the old version, and nothing in the history says so. So
 * "Changed, client not told" is worked out from the two themselves, on any device.
 *
 * A quote nobody touched must never read "Changed": the same content key is the same quote
 * (buildClientQuoteSnapshot keeps it stable), what the summary took from the price list (a
 * tax rate, a deposit, a band size the quote doesn't say) is not compared, and neither is
 * what an older summary didn't have.
 */
import { clockRange } from '@/lib/clock';
import { currencySymbol } from '@/lib/currency';
import { parseLocalDate } from '@/lib/dates';
import { dayIn } from '@/lib/dayName';
import { intlLocale, loadLocale, translate, type Locale } from '@/lib/i18n';
import { chosenOption, isDayTitle, quoteOccasion } from '@/lib/quoteFacts';
import { formatQuoteMoney } from '@/lib/services/quoteMath';
import { buildClientQuoteSnapshot, type ClientQuoteSnapshot } from '@/lib/services/quoteLinks';
import { isTbdVenue } from '@/lib/venueTbd';
import type { Quote } from '@/app/data/quotes';

export type QuoteFact = 'day' | 'hours' | 'place' | 'city' | 'lineup' | 'sets' | 'price' | 'included' | 'deposit' | 'validUntil' | 'guests' | 'title' | 'terms' | 'notes'
  // The conditions, one by one, and what the page doesn't have (lib/acceptedAs).
  | 'cancellation' | 'payment' | 'hotel' | 'address' | 'tax' | 'travel' | 'client' | 'event' | 'requests' | 'description' | 'other';

/** One fact that is not the same: what the client has, what the quote says. Null: that side has none. Dates and hours are raw. */
export interface QuoteDifference {
  fact: QuoteFact;
  client: string | null;
  quote: string | null;
  /** Said by its name: the page has no words for it, or they are the client's and long. */
  named?: true;
}

/** The client's side, as it was published (or accepted). */
export interface ClientVersion {
  snapshot?: Partial<ClientQuoteSnapshot> | null;
  lang?: string | null;
}

const text = (v: unknown): string | null => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return s || null;
};
const place = (v: unknown): string | null => (isTbdVenue(text(v)) ? null : text(v));
const same = (a: string | null, b: string | null) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase();
const cents = (v: unknown) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 100));
const sizeSaid = (q: Partial<Quote>) =>
  !!Number(chosenOption(q)?.musiciansCount) || !!q.musicians?.length || typeof q.musicianCount === 'number';

/** Same key, or the older key of a quote whose conditions are the same (keyAgainstPublished). */
const sameKey = (had: Partial<ClientQuoteSnapshot>, now: ClientQuoteSnapshot) =>
  !!had.contentKey &&
  (had.contentKey === now.contentKey || (had.contentKey === now.keyBase && (had.conditionsSig == null || had.conditionsSig === now.conditionsSig)));

/** The rows of the conditions, by the label the client reads, and the choice every quote starts with. */
const CONDITIONS: { fact: QuoteFact; label: string; usual: (q: Partial<Quote>) => boolean }[] = [
  { fact: 'cancellation', label: 'Cancellation', usual: (q) => (q.cancellationPolicy ?? 'moderate') === 'moderate' },
  { fact: 'payment', label: 'How to pay', usual: (q) => (q.paymentMethods ?? []).every((m) => m === 'bank_transfer') },
  { fact: 'hotel', label: 'Hotel', usual: (q) => ['included', 'none'].includes(q.accommodationMode ?? (q.accommodationNeeded ? 'separate' : 'included')) },
];

/**
 * What differs, in the order the client reads it. The words of the client's language must be
 * loaded (clientVersionDifferences does).
 */
export const quoteDifferences = (quote: Partial<Quote>, version: ClientVersion): QuoteDifference[] => compareWithPage(quote, version).differences;

/** The same, with the facts the page could be compared on: of the others it says nothing, changed or not. */
export function compareWithPage(quote: Partial<Quote>, version: ClientVersion): { differences: QuoteDifference[]; compared: Set<QuoteFact>; now?: ClientQuoteSnapshot } {
  const had = version.snapshot;
  const compared = new Set<QuoteFact>();
  if (!had || typeof had !== 'object') return { differences: [], compared };
  const lang = (version.lang || 'en') as Locale;
  // What the quote leaves to the price list is taken from what the client has: never a change.
  const now = buildClientQuoteSnapshot(
    {
      ...quote,
      vatRate: quote.vatRate ?? had.vatRate,
      ...(quote.depositPercentage == null && had.deposit ? { depositPercentage: had.deposit.percent } : {}),
    } as Partial<Quote>,
    lang,
  );
  const out: QuoteDifference[] = [];
  const has = (k: keyof ClientQuoteSnapshot) => had[k] !== undefined;
  const add = (fact: QuoteFact, client: string | null, mine: string | null) => {
    compared.add(fact);
    if (!same(client, mine)) out.push({ fact, client, quote: mine });
  };
  if (has('date')) add('day', text(had.date), text(now.date));
  if (has('start') || has('end')) {
    const hours = (s: Partial<ClientQuoteSnapshot>) => (s.start || s.end ? `${s.start ?? ''}-${s.end ?? ''}` : null);
    add('hours', hours(had), hours(now));
  }
  if (has('venue')) add('place', place(had.venue), place(quote.venueName));
  if (has('city')) add('city', text(had.city), text(now.city));
  // The option the client picked made its own lineup, sets and rows.
  const picked = !!had.chosenOption;
  const size = sizeSaid(quote);
  if (!picked && size && has('lineup')) add('lineup', text(had.lineup), text(now.lineup));
  if (!picked && quote.numberOfSets && quote.setDuration && has('sets')) add('sets', text(had.sets), text(now.sets));
  if (has('total')) {
    compared.add('price');
    const money = (s: Partial<ClientQuoteSnapshot>) => formatQuoteMoney(Number(s.total) || 0, currencySymbol(s.currency || now.currency), intlLocale());
    const currency = (s: Partial<ClientQuoteSnapshot>) => String(s.currency || now.currency).toUpperCase();
    if (cents(had.total) !== cents(now.total) || currency(had) !== currency(now)) out.push({ fact: 'price', client: money(had), quote: money(now) });
  }
  if (!picked && Array.isArray(had.items)) {
    // The rows' own words: a detail that names the band's size only when the quote says it.
    const rows = (s: Partial<ClientQuoteSnapshot>) =>
      JSON.stringify([
        (s.items ?? []).map((i) => [text(i.label)?.toLowerCase(), cents(i.amount)]),
        cents(s.discount),
        (s.options ?? []).map((o) => [text(o.label)?.toLowerCase(), cents(o.total)]),
      ]);
    compared.add('included');
    if (rows(had) !== rows(now)) out.push({ fact: 'included', client: null, quote: null });
  }
  // The conditions are the quote's own, option or not. An option picked before they were on the page: nothing to compare.
  if (Array.isArray(had.conditions) || (!picked && Array.isArray(had.items))) {
    const list = (s: Partial<ClientQuoteSnapshot>) => (Array.isArray(s.conditions) ? s.conditions : []);
    let named = false;
    for (const { fact, label, usual } of CONDITIONS) {
      const row = (s: Partial<ClientQuoteSnapshot>) => text(list(s).find((c) => c.label === translate(lang, label))?.value);
      const [theirs, mine] = [row(had), row(now)];
      // The quote's old column was empty, or the page had no conditions yet: the usual choice is no change.
      if (!theirs && mine && usual(quote) && (picked || !Array.isArray(had.conditions))) {
        named = true;
        continue;
      }
      compared.add(fact);
      if (theirs === mine) continue;
      // The words are the client's own, for the question: the admin reads the name.
      const none = translate(lang, 'none');
      out.push({ fact, client: theirs ?? none, quote: mine ?? none, named: true });
      named = true;
    }
    // A page written with other labels.
    const rows = (s: Partial<ClientQuoteSnapshot>) => JSON.stringify(list(s).map((c) => [text(c.label), text(c.value)]));
    if (!named && !picked && rows(had) !== rows(now) && !out.some((d) => d.fact === 'included')) out.push({ fact: 'included', client: null, quote: null });
  }
  if (has('deposit')) {
    compared.add('deposit');
    const deposit = (s: Partial<ClientQuoteSnapshot>) =>
      s.deposit && s.deposit.amount > 0 ? formatQuoteMoney(s.deposit.amount, currencySymbol(s.currency || now.currency), intlLocale()) : null;
    const due = (s: Partial<ClientQuoteSnapshot>) => (s.deposit?.dueDate ? String(s.deposit.dueDate) : null);
    // A deposit that only follows the new total is said with the price.
    const followsPrice = out.some((d) => d.fact === 'price') && had.deposit?.percent === now.deposit?.percent;
    if (!same(due(had), due(now)) || (!same(deposit(had), deposit(now)) && !followsPrice)) out.push({ fact: 'deposit', client: deposit(had), quote: deposit(now) });
  }
  if (has('validUntil')) add('validUntil', text(had.validUntil)?.slice(0, 10) ?? null, text(now.validUntil)?.slice(0, 10) ?? null);
  if (has('guests')) add('guests', text(had.guests), text(now.guests));
  // Kept under its client's name, it has no title: the page says the day, then and now.
  if (has('title') && text(quote.eventName) && !(quoteOccasion(quote, lang).isDate && isDayTitle(had.title, had.date))) add('title', text(had.title), text(quote.eventName)?.slice(0, 160) ?? null);
  if (has('terms')) add('terms', text(had.terms), text(now.terms));
  if (has('notes')) add('notes', text(had.notes), text(now.notes));
  return { differences: sameKey(had, now) ? [] : out, compared, now };
}

/** All the page says of a fact, letter by letter. Undefined: it has no words for it. */
export function pageWords(page: Partial<ClientQuoteSnapshot>, fact: QuoteFact, lang: Locale): string | null | undefined {
  const condition = CONDITIONS.find((c) => c.fact === fact);
  if (condition) {
    if (!Array.isArray(page.conditions)) return undefined;
    return page.conditions.find((c) => c.label === translate(lang, condition.label))?.value ?? null;
  }
  const word = (v: unknown) => (v === undefined ? undefined : v === null || v === '' ? null : String(v));
  switch (fact) {
    case 'title': return word(page.title);
    case 'event': return word(page.eventType);
    case 'guests': return word(page.guests);
    case 'notes': return word(page.notes);
    case 'terms': return word(page.terms);
    case 'lineup': return word(page.lineup);
    case 'sets': return word(page.sets);
    case 'validUntil': return word(page.validUntil)?.slice(0, 10);
    case 'tax': return page.vatRate === undefined ? undefined : JSON.stringify([page.vatLabel ?? null, page.vatRate]);
    case 'included':
      return Array.isArray(page.items)
        ? JSON.stringify([
            page.lineup ?? null, page.sets ?? null, page.discount ?? 0,
            page.items.map((i) => [i.label, i.detail ?? null, i.amount]),
            (page.options ?? []).map((o) => [o.label, o.detail ?? null, o.total, o.choice?.lineup ?? null, o.choice?.sets ?? null, (o.choice?.items ?? []).map((i) => [i.label, i.detail ?? null, i.amount])]),
          ])
        : undefined;
    default: return undefined;
  }
}

/** quoteDifferences once the client's language is in (the summary's rows are written in it). */
export async function clientVersionDifferences(quote: Partial<Quote>, version: ClientVersion): Promise<QuoteDifference[]> {
  if (!version.snapshot) return [];
  await loadLocale((version.lang || 'en') as Locale).catch(() => undefined);
  return quoteDifferences(quote, version);
}

/** A page the client can still answer: only there is a change news to them. */
export const LIVE_LINKS = ['sent', 'viewed', 'discussing'];

/** What the client has not been given yet: nothing for a draft, an answered quote or a page turned off. */
export async function untoldDifferences(
  quote: Partial<Quote>,
  link: (ClientVersion & { status?: string | null; revoked_at?: string | null }) | null | undefined,
): Promise<QuoteDifference[]> {
  if (!link || link.revoked_at || !LIVE_LINKS.includes(String(link.status))) return [];
  return clientVersionDifferences(quote, link);
}

type T = (s: string, vars?: Record<string, string | number>) => string;

/** The value as a person reads it. */
export const said = (fact: QuoteFact, v: string | null, t: T, tag: string = intlLocale()): string => {
  if (!v) return ['place', 'day', 'hours'].includes(fact) ? t('TBD') : t('none');
  if (fact === 'day' || fact === 'validUntil') {
    const d = parseLocalDate(v);
    if (isNaN(d.getTime())) return v;
    const day = dayIn(tag, d, { weekday: 'short', month: 'short', day: 'numeric' });
    return fact === 'day' ? day : t('valid until {date}', { date: dayIn(tag, d, { month: 'short', day: 'numeric' }) });
  }
  if (fact === 'hours') {
    const [a, b] = v.split('-');
    return clockRange(a || null, b || null);
  }
  if (fact === 'guests') return Number(v) === 1 ? t('1 guest') : t('{count} guests', { count: v });
  if (fact === 'deposit') return t('{amount} deposit', { amount: v });
  return v;
};

/** One line per fact: "The client has Sat, Jan 16. Your quote says Sat, Jan 23." (or "Accepted: …" once accepted). */
export function differenceText(d: QuoteDifference, t: T, accepted = false): string {
  // Long words are named, not quoted.
  if (d.fact === 'included') return accepted ? t('What’s included is not the same as when it was accepted.') : t('What’s included changed.');
  if (d.fact === 'terms') return accepted ? t('Accepted with the terms the client read. Your quote has other terms.') : t('The terms changed.');
  if (d.fact === 'notes') return accepted ? t('Accepted with the notes the client read. Your quote has other notes.') : t('The notes changed.');
  if (d.named) return accepted ? t('Not as the client accepted: {part}.', { part: factName(d.fact, t) }) : t('Changed: {part}.', { part: factName(d.fact, t) });
  const vars = { client: said(d.fact, d.client, t), quote: said(d.fact, d.quote, t) };
  return accepted ? t('Accepted: {client}. Your quote says {quote}.', vars) : t('The client has: {client}. Your quote says {quote}.', vars);
}

/** What the client accepted, in a few words over the button that keeps it: "Accepted: $6,000, Old Mill". */
export function acceptedWords(differences: readonly QuoteDifference[], t: T): string {
  const long: QuoteFact[] = ['included', 'terms', 'notes'];
  const words = differences.map((d) => (d.named || long.includes(d.fact) ? factName(d.fact, t) : said(d.fact, d.client, t)));
  return t('Accepted: {what}', { what: words.length > 2 ? `${words.slice(0, 2).join(', ')} +${words.length - 2}` : words.join(', ') });
}

/** Before a contract or a PDF leaves: what the client accepted and what it says now. */
export function apartText(d: QuoteDifference, t: T, doc: 'contract' | 'pdf'): string {
  // Only the sums name the document: the rest reads as on the quote's page.
  if (d.named || !['price', 'deposit'].includes(d.fact)) return differenceText(d, t, true);
  const vars = { client: d.client ?? '', quote: d.quote ?? '' };
  const pdf = doc === 'pdf';
  if (d.fact === 'price') return pdf ? t('The client accepted {client}. This PDF says {quote}.', vars) : t('The client accepted {client}. This contract says {quote}.', vars);
  if (!d.quote) return pdf ? t('The client accepted a deposit of {client}. This PDF has none.', vars) : t('The client accepted a deposit of {client}. This contract has none.', vars);
  if (!d.client) return pdf ? t('The client accepted no deposit. This PDF asks for {quote}.', vars) : t('The client accepted no deposit. This contract asks for {quote}.', vars);
  // The same amount: only its day moved.
  if (d.client === d.quote) return t('The deposit is due on another day than the client accepted.');
  return pdf ? t('The client accepted a deposit of {client}. This PDF says {quote}.', vars) : t('The client accepted a deposit of {client}. This contract says {quote}.', vars);
}

/** The name of a fact, for a line that only lists them ("Place, Sets"). */
export function factName(fact: QuoteFact, t: T): string {
  switch (fact) {
    case 'day': return t('Date');
    case 'hours': return t('Time');
    case 'place': return t('Place');
    case 'city': return t('City');
    case 'lineup': return t('Lineup');
    case 'sets': return t('Sets');
    case 'price': return t('Price');
    case 'included': return t('What’s included');
    case 'deposit': return t('Deposit');
    case 'validUntil': return t('Valid until');
    case 'guests': return t('Guests');
    case 'title': return t('Title');
    case 'terms': return t('Terms');
    case 'notes': return t('Notes');
    case 'cancellation': return t('Cancellation');
    case 'payment': return t('How to pay');
    case 'hotel': return t('Hotel');
    case 'address': return t('Address');
    case 'tax': return t('Tax');
    case 'travel': return t('Travel');
    case 'client': return t('Client name');
    case 'event': return t('Event type');
    case 'requests': return t('Special requests');
    case 'description': return t('Description');
    case 'other': return t('Other details');
  }
}

/** To the client, in their language: what is not as they accepted it, asked as a question. The admin reads it before it goes. */
export function askAboutChange(differences: readonly QuoteDifference[], lang: Locale): string {
  const tr: T = (s, vars) => translate(lang, s, vars);
  const tag = intlLocale(lang);
  const lines = differences.map((d) => {
    if (d.fact === 'included') return tr('What’s included changed.');
    if (d.fact === 'terms') return tr('The terms changed.');
    if (d.fact === 'notes') return tr('The notes changed.');
    if (d.named) {
      const changed = tr('Changed: {part}.', { part: factName(d.fact, tr) });
      // Their page still shows the condition they accepted: here is the new one.
      return d.quote ? `${changed} ${tr('It would be: {quote}.', { quote: d.quote.replace(/\.$/, '') })}` : changed;
    }
    return tr('You accepted: {client}. It would be: {quote}.', { client: said(d.fact, d.client, tr, tag), quote: said(d.fact, d.quote, tr, tag) });
  });
  return [tr('Something changed after you accepted the quote.'), ...lines, tr('Is that OK for you?')].join('\n');
}
