/**
 * 2.0: the client accepted a version behind the quote (its place, lineup, sets, notes, terms or
 * validity had changed since, and the new version was not out yet), or the quote was changed after
 * their yes. Nobody is refused for that: what they accepted is what they saw, and it is what the contract and the PDF say. Here: which
 * version it is, the quote as accepted, and "Keep what the client accepted". The price, the
 * deposit and the option are the band's sums: never written back by themselves, so the contract
 * and the PDF have the quote's, and it is said before either leaves (`apart`).
 */
import { supabase } from '@/lib/supabase';
import { lineupName } from '@/lib/clientText';
import { translate, loadLocale, type Locale } from '@/lib/i18n';
import { quoteConditionRows } from '@/lib/quoteConditions';
import { isTbdVenue } from '@/lib/venueTbd';
import { chosenOption, isDayTitle, quoteBandSize } from '@/lib/quoteFacts';
import type { ClientQuoteSnapshot } from '@/lib/services/quoteLinks';
import { acceptedStreet, streetIsTheirs, termOf, termsApart, withoutTerms } from '@/lib/acceptedAs';
import { compareWithPage, pageWords, type ClientVersion, type QuoteDifference } from '@/lib/services/quoteVersion';
import { quoteUpdateRecord, termColumns, termsOfSave, updateQuote } from '@/lib/services/quotes';
import type { PaymentMethod, Quote } from '@/app/data/quotes';

/** Not agreements: the name of the party and how many come are said nowhere as "accepted". */
const UNSAID = new Set<QuoteDifference['fact']>(['title', 'guests']);

/**
 * What the client accepted on their page, by quote. None for a quote with no yes yet, or with one the
 * admin recorded (a yes to the quote as it is). Throws when it can't be read.
 */
export async function readAcceptedVersions(quoteIds: readonly string[]): Promise<Record<string, ClientVersion>> {
  const out: Record<string, ClientVersion> = {};
  for (let i = 0; i < quoteIds.length; i += 50) {
    const ids = quoteIds.slice(i, i + 50);
    const { data: links, error } = await supabase.from('quote_links').select('quote_id, lang, accepted_snapshot').in('quote_id', ids).eq('status', 'accepted');
    if (error) throw error;
    const rows = ((links ?? []) as { quote_id: string; lang?: string | null; accepted_snapshot?: Partial<ClientQuoteSnapshot> | null }[])
      .filter((l) => l.accepted_snapshot && typeof l.accepted_snapshot === 'object');
    if (!rows.length) continue;
    const { data: yeses, error: yesError } = await supabase
      .from('quote_activity').select('quote_id, actor_id, created_at').in('quote_id', rows.map((l) => l.quote_id)).eq('kind', 'accepted').order('created_at', { ascending: false });
    if (yesError) throw yesError;
    // The last yes is the one that counts.
    const by = new Map<string, string | null>();
    for (const y of (yeses ?? []) as { quote_id: string; actor_id?: string | null }[]) if (!by.has(y.quote_id)) by.set(y.quote_id, y.actor_id ?? null);
    for (const l of rows) if (!by.get(l.quote_id)) out[l.quote_id] = { snapshot: l.accepted_snapshot, lang: l.lang ?? null };
  }
  return out;
}

export const readAcceptedVersion = async (quoteId: string): Promise<ClientVersion | null> => (await readAcceptedVersions([quoteId]))[quoteId] ?? null;

/** What is said already with another line: the street with the place, the rows with the price. */
const SAID_WITH: Partial<Record<QuoteDifference['fact'], QuoteDifference['fact'][]>> = {
  address: ['place', 'city'],
  included: ['price'],
  travel: ['price', 'included'],
};

const text = (v: unknown): string | null => String(v ?? '').trim() || null;

const CONDITION = new Set<QuoteDifference['fact']>(['cancellation', 'payment', 'hotel']);

const streetOf = (quote: Partial<Quote>) => ({ venue: quote.venueName, trace: quote.acceptedAs, respondedAt: quote.respondedAt });
/** What a save changed after their yes. The street of a place they never read is nobody's: not even a line. */
const traced = (quote: Partial<Quote>, had: Partial<ClientQuoteSnapshot>): string[] => {
  const keys = termsApart(quote.acceptedAs, quote.respondedAt, termColumns(quote));
  return keys.length && !streetIsTheirs(streetOf(quote), had.venue) ? keys.filter((k) => termOf(k).fact !== 'address') : keys;
};

/**
 * Which lines of the quote are not the ones they accepted: first what their page says, then what it has no words
 * for and a save changed after their yes (lib/acceptedAs). The client's language must be loaded.
 */
function apartNow(quote: Partial<Quote>, version: ClientVersion): QuoteDifference[] {
  const had = version.snapshot;
  if (!had) return [];
  const lang = (version.lang || 'en') as Locale;
  const { differences, compared, now } = compareWithPage(quote, version);
  const words = (fact: QuoteDifference['fact']) => (now ? pageWords(now, fact, lang) : undefined);
  const since = traced(quote, had).map(termOf);
  const out = differences
    .filter((d) => !UNSAID.has(d.fact) || since.some((x) => x.fact === d.fact))
    // No number of guests then, or none now: its name says it.
    .map((d): QuoteDifference => (UNSAID.has(d.fact) && (!d.client || !d.quote) ? { fact: d.fact, client: null, quote: null, named: true } : d));
  for (const { fact, onPage } of since) {
    const read = pageWords(had, fact, lang);
    // The page has words for it: they are the same, or the difference is among the ones above.
    if (onPage && ((onPage === true && compared.has(fact)) || (read !== undefined && read === (words(fact) ?? null)))) continue;
    if (out.some((d) => d.fact === fact || SAID_WITH[fact]?.includes(d.fact))) continue;
    out.push({ fact, client: null, quote: CONDITION.has(fact) && onPage ? words(fact) ?? null : null, named: true });
  }
  return out;
}
export const acceptedDifferences = async (quote: Partial<Quote>, version: ClientVersion | null): Promise<QuoteDifference[]> => {
  if (!version) return [];
  await loadLocale((version.lang || 'en') as Locale).catch(() => undefined);
  return apartNow(quote, version);
};

/** What this save writes over `now` (the quote as it is on the server) is only the band's own. */
export const onlyOurs = (quote: Partial<Quote>, now: Partial<Quote>): boolean => termsOfSave(quote, now).changed.length === 0;

/** What a quote saved over the client's yes can do: be saved with nothing to say (`same`), ask them, or why they can't be asked. */
export type AskClient = 'ask' | 'same' | 'byBand' | 'linkOff';
/** The rule of the quote's own "Ask the client about the change", before the quote is saved. Throws when it can't be read. */
export async function canAskClient(quote: Partial<Quote>, now: Partial<Quote>): Promise<AskClient> {
  const { changed, trace } = termsOfSave(quote, now);
  if (!changed.length) return 'same';
  const version = await readAcceptedVersion(String(quote.id));
  if (!version) return 'byBand';
  // It goes back to what they accepted.
  if (!(await acceptedDifferences({ ...quote, acceptedAs: trace }, version)).length) return 'same';
  const { data, error } = await supabase.from('quote_links').select('revoked_at').eq('quote_id', String(quote.id)).maybeSingle();
  if (error) throw error;
  return !data || (data as { revoked_at?: string | null }).revoked_at ? 'linkOff' : 'ask';
}

/** "Quartet", "5-piece band" back to its number, in the client's language. */
const sizeOf = (words: string | null, lang: Locale): number | null => {
  if (!words) return null;
  for (let n = 1; n <= 60; n++) if (lineupName(n, lang) === words) return n;
  return null;
};
/** "Includes 3 sets of 45 minutes or equivalent" back to its numbers. */
const setsOf = (words: string | null, lang: Locale): { count: number; minutes: number } | null => {
  const found = (words?.match(/\d+/g) ?? []).map(Number);
  const [count, minutes] = found.length === 2 ? found : found.length === 1 ? [1, found[0]] : found.slice(-2);
  if (!count || !minutes) return null;
  const said = count === 1
    ? translate(lang, '(Includes 1 set of {minutes} minutes or equivalent)', { minutes })
    : translate(lang, '(Includes {count} sets of {minutes} minutes or equivalent)', { count, minutes });
  return said.replace(/^[（(]|[)）]$/g, '').trim() === words?.replace(/^[（(]|[)）]$/g, '').trim() ? { count, minutes } : null;
};

/** Where the page cuts the band's texts (quoteLinks, quoteConditions). */
const CUT = { notes: 1500, terms: 2000, cancellation: 600, title: 160 };
/** The page's words to write back: whole when the page only has the start of one of the band's own texts. */
const whole = (read: unknown, cut: number, ...ours: unknown[]): string | undefined => {
  const start = typeof read === 'string' ? read : '';
  const full = start.length === cut ? ours.map((o) => String(o ?? '').trim()).find((o) => o.startsWith(start)) : undefined;
  return full ?? text(read) ?? undefined;
};

/** The cancellation they accepted, as the quote keeps it: one of the band's policies, else the band's own words. */
const cancellationOf = (had: Partial<ClientQuoteSnapshot>, lang: Locale, ...ours: unknown[]): Partial<Quote> => {
  const label = translate(lang, 'Cancellation');
  const value = had.conditions?.find((c) => c.label === label)?.value;
  if (!value) return {};
  const policy = (['flexible', 'moderate', 'strict'] as const).find((p) => quoteConditionRows({ cancellationPolicy: p }, lang, String)[0]?.value === value);
  return policy ? { cancellationPolicy: policy } : { cancellationPolicy: 'custom', cancellationTerms: whole(value, CUT.cancellation, ...ours) };
};

const METHODS: PaymentMethod[] = ['bank_transfer', 'credit_card', 'paypal', 'cash'];
/** Every way to choose some of them, in every order. */
const choices = (left: PaymentMethod[]): PaymentMethod[][] => [[], ...left.flatMap((m) => choices(left.filter((x) => x !== m)).map((rest) => [m, ...rest]))];
/** "PayPal or cash" back to the ways to pay; no row, none. Words this app doesn't write: not known. */
const paymentOf = (had: Partial<ClientQuoteSnapshot>, lang: Locale): Partial<Quote> => {
  const read = pageWords(had, 'payment', lang);
  if (read === undefined) return {};
  const found = choices(METHODS).find((paymentMethods) => (quoteConditionRows({ paymentMethods }, lang, String)[0]?.value ?? null) === read);
  return found ? { paymentMethods: found } : {};
};

/**
 * The fields of the quote as they were accepted, only the ones that are not the same. The client's
 * language must be loaded. Day, hours and money can't be behind when they say yes (the server refuses
 * those, 266), but the quote can be changed after it: a price is not in here, see acceptedView's `apart`.
 */
export function acceptedFields(quote: Partial<Quote>, version: ClientVersion, differences: readonly QuoteDifference[]): Partial<Quote> {
  const had = version.snapshot;
  if (!had) return {};
  const lang = (version.lang || 'en') as Locale;
  const differs = (...facts: QuoteDifference['fact'][]) => differences.some((d) => facts.includes(d.fact));
  const out: Partial<Quote> = {};
  const trace = quote.acceptedAs;
  const since = traced(quote, had);
  if (differs('place', 'city')) {
    if (had.venue !== undefined) out.venueName = isTbdVenue(text(had.venue)) ? undefined : text(had.venue) ?? undefined;
    if (had.city !== undefined) out.venueCity = text(had.city) ?? undefined;
    const street = acceptedStreet(streetOf(quote), had.venue);
    if (street !== undefined) out.venueAddress = street ?? undefined;
    if (since.includes('venue_country')) out.venueCountry = text(trace!.was.venue_country) ?? undefined;
  }
  const option = chosenOption(quote);
  const size = differs('lineup') && !option ? sizeOf(text(had.lineup), lang) : null;
  if (size) out.musicianCount = size;
  // An option with sets of its own says them for the quote.
  const sets = differs('sets') && !option?.setsCount && !option?.setDurationMinutes ? setsOf(text(had.sets), lang) : null;
  if (sets) Object.assign(out, { numberOfSets: sets.count, setDuration: sets.minutes });
  if (differs('notes')) out.clientNotes = whole(had.notes, CUT.notes, quote.clientNotes, trace?.was.client_notes);
  if (differs('terms')) {
    out.specialTerms = whole(had.terms, CUT.terms, quote.specialTerms, quote.cancellationTerms, trace?.was.special_terms, trace?.was.cancellation_terms);
    // With no terms of their own, the client would read the cancellation text as the terms (a custom one has its own row).
    if (!text(had.terms) && quote.cancellationPolicy !== 'custom') out.cancellationTerms = undefined;
  }
  if (differs('cancellation')) Object.assign(out, cancellationOf(had, lang, quote.cancellationTerms, trace?.was.cancellation_terms));
  if (differs('validUntil')) out.validUntil = text(had.validUntil)?.slice(0, 10) ?? undefined;
  if (differs('payment')) Object.assign(out, paymentOf(had, lang));
  if (differs('guests')) out.guestCount = Number(had.guests) || undefined;
  // With no name of its own, the page's title is its day or the kind of event: never the quote's name.
  if (differs('title') && had.title !== undefined) out.eventName = had.title === had.eventType || isDayTitle(had.title, had.date) ? undefined : whole(had.title, CUT.title, quote.eventName, trace?.was.event_name);
  // What the page has no words for goes back to what the quote said then. A sum, a tax, a hotel or a player never does.
  const then = (keys: string[]) => Object.fromEntries(keys.map((k) => [termOf(k).field!, trace!.was[k] ?? undefined])) as Partial<Quote>;
  const back = since.filter((k) => termOf(k).field && differs(termOf(k).fact));
  Object.assign(out, then(back.filter((k) => !termOf(k).onPage)));
  // What the page has words for is the page's: the trace only when it says exactly them (whole, where the page cut it).
  const onPage = back.filter((k) => termOf(k).onPage);
  for (const fact of new Set(onPage.map((k) => termOf(k).fact))) {
    const fields = then(onPage.filter((k) => termOf(k).fact === fact));
    const { now } = compareWithPage({ ...quote, ...out, ...fields }, version);
    const read = pageWords(had, fact, lang);
    if (now && read !== undefined && read === (pageWords(now, fact, lang) ?? null)) Object.assign(out, fields);
  }
  return out;
}

/** Who and what the quote is for: a name put right is said before a document leaves, never undone in it by itself. */
const DETAILS = new Set<QuoteDifference['fact']>(['address', 'client', 'title', 'event', 'guests', 'requests', 'description', 'other']);

export interface AcceptedView {
  /** What to lay over the quote so it says what the client accepted; empty when it already does. */
  patch: Partial<Quote>;
  /** What is still not as they accepted it then: a price, a deposit, an option, a condition that can't be put back. */
  apart: QuoteDifference[];
}

/** An accepted quote as its contract and its PDF say it. Throws when what they accepted can't be read. */
export async function acceptedView(quote: Partial<Quote>, read?: ClientVersion | null): Promise<AcceptedView> {
  const version = String(quote.status || '').toUpperCase() !== 'ACCEPTED' || !quote.id ? null : read !== undefined ? read : await readAcceptedVersion(String(quote.id));
  if (!version) return { patch: {}, apart: [] };
  const differences = await acceptedDifferences(quote, version);
  if (!differences.length) return { patch: {}, apart: [] };
  await loadLocale((version.lang || 'en') as Locale).catch(() => undefined);
  const fields = acceptedFields(quote, version, differences.filter((d) => !DETAILS.has(d.fact)));
  // Names beyond the accepted lineup stay on the quote: only the number is said.
  const patch = { ...fields, ...(fields.musicianCount && quoteBandSize({ ...quote, ...fields }) !== fields.musicianCount ? { musicians: [] } : {}) };
  return { patch, apart: apartNow({ ...quote, ...patch }, version) };
}

export const acceptedPatch = async (quote: Partial<Quote>, read?: ClientVersion | null): Promise<Partial<Quote>> => (await acceptedView(quote, read)).patch;

/**
 * "Keep what the client accepted": the quote goes back to it. Only while it is still the one that was read: what
 * another admin saved since is never taken with it (isQuoteMovedError, nothing written).
 */
export async function keepAccepted(quote: Partial<Quote>, version: ClientVersion, differences: readonly QuoteDifference[]): Promise<{ error: Error | null }> {
  await loadLocale((version.lang || 'en') as Locale).catch(() => undefined);
  const fields = acceptedFields(quote, version, differences);
  if (!Object.keys(fields).length) return { error: null };
  // The trace of what goes back goes with it; the lines put back from the page alone leave none.
  const after = { ...quote, ...fields };
  const still = new Set(apartNow(after, version).map((d) => d.fact));
  const settled = new Set(differences.map((d) => d.fact).filter((f) => !still.has(f)));
  if (settled.has('place') || settled.has('city')) settled.add('place').add('city').add('address');
  const trace = withoutTerms(quote.acceptedAs, termsApart(quote.acceptedAs, quote.respondedAt, termColumns(after)).filter((k) => !settled.has(termOf(k).fact)));
  // Only what changes is written; the band is never part of an edit.
  const { error } = await updateQuote(String(quote.id), quoteUpdateRecord(fields, '', quote, { trace }), quote.updatedAt);
  return { error };
}

/**
 * Whether "Keep" makes the quote say all they accepted. Not when a price, an extra or a chosen option
 * is not the same: those are the band's sums, never written back by themselves.
 */
export const canKeep = (quote: Partial<Quote>, version: ClientVersion, differences: readonly QuoteDifference[]): boolean => {
  const fields = acceptedFields(quote, version, differences);
  return Object.keys(fields).length > 0 && apartNow({ ...quote, ...fields }, version).length === 0;
};
