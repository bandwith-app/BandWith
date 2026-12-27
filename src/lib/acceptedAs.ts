/**
 * 2.0: what an accepted quote said when the client said yes, for each term changed since.
 *
 * The page they accepted (quote_links.accepted_snapshot) doesn't have everything the PDF and the contract
 * say: no street, no reversed tax, and once they picked an option its own lineup, sets and rows. A change
 * there was found by nobody. So a save over their yes keeps, in `quotes.presentation`, the value it takes
 * away; put back, it goes. An app before 2.0 leaves no trace: for those the page alone is compared.
 */
import { isTbdVenue } from '@/lib/venueTbd';
import type { Quote } from '@/app/data/quotes';
import type { QuoteFact } from '@/lib/services/quoteVersion';

export interface AcceptedAs {
  /** The yes it belongs to (quotes.responded_at): after another one it says nothing. */
  at: string | null;
  /** Column, or key of `presentation`, with its value then. */
  was: Record<string, unknown>;
}

/**
 * The band's own: the client sees it nowhere (page, PDF, contract, emails), or it isn't a term they accepted.
 * How to reach the client is theirs: a corrected phone or email asks them nothing. The last ones are how the
 * form counts (what they read is the date and the price), and the marks of the yes itself.
 */
const OURS = new Set(['internal_notes', 'indoor_outdoor', 'edit_base_at', 'client_phone', 'client_email', 'validityDays', 'musicianFeesTyped', 'acceptedOptionId', 'acceptedAs']);

/**
 * A term: what the client calls it, the field to write back (none: never), and whether the page they accepted has
 * words for it. Where it has, they win, always: this trace is what the quote said before a save, and the quote may
 * have been changed before their yes, or by an app that leaves no trace. `words`: the page has them, and
 * compareWithPage doesn't name them.
 */
interface Term {
  fact: QuoteFact;
  field?: keyof Quote;
  onPage?: true | 'words';
}
const term = (fact: QuoteFact, field?: keyof Quote, onPage?: true | 'words'): Term => ({ fact, ...(field ? { field } : {}), ...(onPage ? { onPage } : {}) });
const TERMS: Record<string, Term> = {
  event_date: term('day', undefined, true),
  event_time_start: term('hours', undefined, true),
  event_time_end: term('hours', undefined, true),
  venue_name: term('place', undefined, true),
  venue_city: term('city', undefined, true),
  venue_address: term('address', 'venueAddress'),
  venue_country: term('address', 'venueCountry'),
  valid_until: term('validUntil', 'validUntil', true),
  client_notes: term('notes', 'clientNotes', true),
  special_terms: term('terms', 'specialTerms', true),
  customDisclaimer: term('terms', 'customDisclaimer'),
  guest_count: term('guests', 'guestCount', true),
  event_name: term('title', 'eventName', true),
  event_type: term('event', 'eventType', 'words'),
  client_name: term('client', 'clientName'),
  client_company: term('client', 'clientCompany'),
  number_of_sets: term('sets', 'numberOfSets', true),
  set_duration_minutes: term('sets', 'setDuration', true),
  break_duration_minutes: term('sets', 'breakDuration'),
  musicianCount: term('lineup', undefined, true),
  performance_type: term('lineup'),
  musicians: term('lineup'),
  cancellation_policy: term('cancellation', 'cancellationPolicy', true),
  cancellation_terms: term('cancellation', 'cancellationTerms', true),
  payment_methods: term('payment', 'paymentMethods', true),
  // The page doesn't say these, and nobody knows they were read: named, never put back as if they had been.
  balance_due_date: term('payment'),
  paymentTermsText: term('payment'),
  showBankDetailsOnPdf: term('payment'),
  accommodation_needed: term('hotel', undefined, true),
  accommodation_fee: term('hotel', undefined, true),
  accommodationMode: term('hotel', undefined, true),
  accommodationRooms: term('hotel', undefined, true),
  accommodationNights: term('hotel', undefined, true),
  vat_rate: term('tax', undefined, 'words'),
  vat_exempt: term('tax', undefined, 'words'),
  reverse_charge: term('tax', undefined, 'words'),
  vat_number: term('tax'),
  fiscal_code: term('tax'),
  billing_country: term('tax'),
  billing_address: term('tax'),
  deposit_required: term('deposit', undefined, true),
  deposit_percentage: term('deposit', undefined, true),
  deposit_due_date: term('deposit'),
  travel_included: term('travel'),
  travel_fee: term('travel'),
  travel_distance_km: term('travel'),
  travelMode: term('travel'),
  currency: term('included', undefined, true),
  base_fee: term('included', undefined, true),
  discount_type: term('included', undefined, true),
  discount_value: term('included', undefined, true),
  discount_reason: term('included'),
  sound_included: term('included'),
  sound_fee: term('included', undefined, true),
  lights_included: term('included'),
  lights_fee: term('included', undefined, true),
  backline_included: term('included'),
  backline_fee: term('included', undefined, true),
  meals_included: term('included'),
  meals_fee: term('included', undefined, true),
  mealsMode: term('included'),
  custom_items: term('included', undefined, 'words'),
  options: term('included', undefined, 'words'),
  includeProposalSummary: term('included'),
  productionTier: term('included'),
  productionBullets: term('included'),
  selectedMoments: term('included'),
  special_requests: term('requests', 'specialRequests'),
  quoteDescription: term('description', 'quoteDescription'),
  genres: term('other', 'genres'),
};
/** A column nobody told this file about is still something they accepted. */
export const termOf = (key: string): Term => TERMS[key] ?? { fact: 'other' };

/** The order the lines are said in, after the page's own. */
const ORDER: QuoteFact[] = ['cancellation', 'payment', 'hotel', 'address', 'lineup', 'sets', 'included', 'travel', 'tax', 'deposit', 'terms', 'notes', 'client', 'title', 'event', 'guests', 'requests', 'description'];
const rank = (fact: QuoteFact) => (ORDER.includes(fact) ? ORDER.indexOf(fact) : ORDER.length);

/** One value in one shape: the database keeps an object's keys in its own order. */
const canon = (v: unknown): string =>
  JSON.stringify(v ?? null, (_k, x) =>
    x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
  );
/** A quote's columns with the keys of its `presentation` beside them. */
const flat = (record: Record<string, unknown>): Record<string, unknown> => {
  const { presentation, ...columns } = record;
  return { ...columns, ...((presentation as Record<string, unknown> | null | undefined) ?? {}) };
};
const sameYes = (a: string | null | undefined, b: string | null | undefined) => (a ? Date.parse(a) : 0) === (b ? Date.parse(b) : 0);

/** What of `record` a save changes that the client may have seen; `lineup`: who plays, before and after. */
export function termsChanged(before: Record<string, unknown>, after: Record<string, unknown>, lineup?: { before: unknown; after: unknown } | null): string[] {
  const [b, a] = [flat(before), flat(after)];
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter((k) => !OURS.has(k) && canon(b[k]) !== canon(a[k]));
  return lineup && canon(lineup.before) !== canon(lineup.after) ? [...keys, 'musicians'] : keys;
}

/** The trace after a save over their yes: the first value taken away stays; one put back goes. */
export function nextAcceptedAs(
  prev: AcceptedAs | null | undefined,
  at: string | null | undefined,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  lineup?: { before: unknown; after: unknown } | null,
): AcceptedAs | undefined {
  const b = { ...flat(before), musicians: lineup?.before };
  const a: Record<string, unknown> = { ...flat(after), musicians: lineup?.after };
  const was: Record<string, unknown> = prev?.was && sameYes(prev.at, at) ? { ...prev.was } : {};
  for (const key of termsChanged(before, after, lineup)) {
    if (!(key in was)) was[key] = b[key as keyof typeof b] ?? null;
    else if (canon(was[key]) === canon(a[key])) delete was[key];
  }
  return Object.keys(was).length ? { at: at ?? null, was } : undefined;
}

/** The terms that aren't as they were at the yes. The lineup is a table of its own: its trace is the word. */
export function termsApart(trace: AcceptedAs | null | undefined, at: string | null | undefined, now: Record<string, unknown>): string[] {
  if (!trace?.was || !sameYes(trace.at, at)) return [];
  const n = flat(now);
  return Object.keys(trace.was)
    .filter((k) => k === 'musicians' || canon(trace.was[k]) !== canon(n[k]))
    .sort((a, b) => rank(termOf(a).fact) - rank(termOf(b).fact));
}

const venue = (v: unknown): string => {
  const words = String(v ?? '').replace(/\s+/g, ' ').trim();
  return isTbdVenue(words) ? '' : words.toLowerCase();
};
/** What the quote said at their yes, of a value a save has changed since. */
const wasThen = (trace: AcceptedAs | null | undefined, at: string | null | undefined, key: string, now: unknown): unknown =>
  trace?.was && sameYes(trace.at, at) && key in trace.was ? trace.was[key] : now;

export interface StreetNow {
  venue: unknown;
  trace?: AcceptedAs | null;
  respondedAt?: string | null;
}
/** The venue the quote had at their yes is the one on their page: its street then is the street of it. Its city alone may have been put right. */
export const streetIsTheirs = (q: StreetNow, pageVenue: unknown): boolean =>
  pageVenue === undefined || venue(wasThen(q.trace, q.respondedAt, 'venue_name', q.venue)) === venue(pageVenue);
/**
 * The street that goes with the place on their page, which has none on it. A string or null: that one.
 * Undefined: the quote's stays. Another venue's street is never put beside theirs.
 */
export const acceptedStreet = (q: StreetNow, pageVenue: unknown): string | null | undefined => {
  if (!streetIsTheirs(q, pageVenue)) return venue(q.venue) === venue(pageVenue) ? undefined : null;
  const then = wasThen(q.trace, q.respondedAt, 'venue_address', undefined);
  return then === undefined ? undefined : String(then ?? '').trim() || null;
};

/** The trace once `keys` are back as they were. */
export const withoutTerms = (trace: AcceptedAs | null | undefined, left: readonly string[]): AcceptedAs | undefined =>
  trace && left.length ? { ...trace, was: Object.fromEntries(left.map((k) => [k, trace.was[k]])) } : undefined;
