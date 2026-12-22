/**
 * Dec 22: what the client gets with a contract (fee, date, venue, email), and what changed on its gig or
 * quote since the text was written. Pure rules, tested on their own. Nothing here writes a document.
 */
import { t } from '@/lib/i18n';
import { moveDateInTextChecked, shortDate, type GigFill, type GigLike, type QuoteTerms } from '@/lib/contractForm';

/** What a text was written over. A field left out isn't known, so nothing is claimed about it. */
export interface GigFacts {
  date?: string;
  venue?: string;
  client?: string;
  email?: string;
}

export const factsOfGig = (gig: GigLike): Required<GigFacts> => ({
  date: gig.event_date?.slice(0, 10) ?? '',
  venue: (gig.venue_name ?? '').trim(),
  client: (gig.client_name ?? '').trim(),
  email: (gig.client_email ?? '').trim(),
});

export type GigChange = { what: keyof GigFacts; was: string; now: string };

const norm = (v: string) => v.replace(/\s+/g, ' ').trim().toLowerCase();

/** What the gig says now and didn't when the text was written. Emptied on the gig: nothing to put in its place. */
export const gigChanges = (was: GigFacts | null, now: GigFacts | null): GigChange[] => {
  if (!was || !now) return [];
  return (['date', 'venue', 'client', 'email'] as const)
    // "Pier 17 Loft, Manhattan" is the gig's "Pier 17 Loft".
    .filter((k) => was[k] !== undefined && !!now[k] && (k === 'venue' ? !saysPlace(was[k]!, now[k]!) : norm(was[k]!) !== norm(now[k]!)))
    .map((what) => ({ what, was: was[what]!, now: now[what]! }));
};

/** The app's own "When and where: {details}." in each of its languages (a test keeps it equal to the locales). */
export const PLACE_LINE = ['When and where: ', 'Quando e dove: ', 'Cuándo y dónde: ', 'Wann und wo: ', 'Quand et où : ', 'Quando e onde: '];
/** What that line says; null when the text has none. */
export const placeIn = (text: string): string | null => {
  for (const paragraph of text.split('\n')) {
    const line = paragraph.replace(/[\u00a0\u202f]/g, ' ').trim();
    const start = PLACE_LINE.find((p) => line.startsWith(p));
    if (start) return line.slice(start.length).replace(/\.$/, '');
  }
  return null;
};

export const saysPlace = (text: string, place: string): boolean => !!place.trim() && norm(text).includes(norm(place));

const digits = (v: string) => v.replace(/([.,]\d{2})(?!\d)/g, (m) => (/^[.,]00$/.test(m) ? '' : m)).replace(/\D/g, '');
/** Numbers of the text as plain digits, however the language groups them: $3,600, 3.600 €, 3 600 $. */
const numbersIn = (text: string): Set<string> =>
  new Set([...(text.match(/\d(?:[\d.,\s\u00a0\u202f']*\d)?/g) ?? []), ...(text.match(/\d(?:[\d.,']*\d)?/g) ?? [])].map(digits));
/** The text states this amount. */
export const saysAmount = (text: string, amount: string): boolean => {
  const d = digits(amount);
  return !!d && numbersIn(text).has(d);
};
/** The same money, whatever the language it was written in. */
export const sameMoney = (a: Pick<QuoteTerms, 'fee' | 'deposit'>, b: Pick<QuoteTerms, 'fee' | 'deposit'>): boolean =>
  digits(a.fee) === digits(b.fee) && digits(a.deposit) === digits(b.deposit);
/** Some amount of money is written in it. */
export const saysSomeAmount = (text: string): boolean => /[$€£]\s?\d|\d[\s\u00a0\u202f]?[$€£]|\d\s?(?:USD|EUR|GBP|CHF|BRL|CAD|AUD)\b|\b(?:USD|EUR|GBP|CHF|BRL|CAD|AUD|R\$)\s?\d/.test(text);

/** "7:00 – 10:00 PM", "19:00–22:00": a part of the line that is the time, not the place. */
const isTime = (part: string): boolean => /^\d{1,2}(?:[:.h]\d{2})?(?:\s?[ap]\.?m\.?)?(?:\s?[–-]\s?\d.*)?$/i.test(part.trim());
/** The place that line names; '' when it names none. */
const venueOf = (details: string): string => {
  const parts = details.split(' · ');
  const last = parts[parts.length - 1];
  return parts.length > 1 && !isTime(last) ? last : '';
};
/** The place the text names in the app's own line, if any. */
export const placeNamed = (text: string): string => venueOf(placeIn(text) ?? '');

/** The app's line for this date and place. */
export const placeLine = (date: string, time: string, venue: string): string => {
  const details = [shortDate(date), time, venue].filter(Boolean).join(' · ');
  return details ? t('When and where: {details}.', { details }) : '';
};

/** The quote's terms with the gig's date and place as they are now: the quote keeps the ones it was accepted with. */
export const termsAt = (terms: QuoteTerms, gig: GigFacts | null): QuoteTerms => {
  if (!gig || (!gig.date && !gig.venue)) return terms;
  const parts = terms.whenWhere.split(' · ');
  const time = parts.find(isTime) ?? '';
  const oldVenue = venueOf(terms.whenWhere);
  const venue = gig.venue && !saysPlace(oldVenue, gig.venue) ? gig.venue : oldVenue;
  const date = gig.date ? shortDate(gig.date) : parts[0];
  const whenWhere = [date, time, venue].filter(Boolean).join(' · ');
  if (whenWhere === terms.whenWhere) return terms;
  const line = t('When and where: {details}.', { details: whenWhere });
  const rest = terms.notes.split('\n\n').filter((p) => placeIn(p) === null);
  return { ...terms, whenWhere, notes: [line, ...rest].join('\n\n') };
};

/**
 * A saved draft keeps its date, client and email in its own columns; its venue only in the text, in the
 * app's "When and where" line. Without that line the venue isn't known, and nothing is said about it.
 */
export const factsOfDocument = (doc: { date: string; client: string; email: string; text: string }, now: GigFacts | null): GigFacts => {
  const place = placeIn(doc.text);
  const venue = place === null ? undefined : now?.venue && saysPlace(place, now.venue) ? now.venue : venueOf(place);
  return { date: doc.date, client: doc.client.trim(), email: doc.email.trim(), ...(venue === undefined ? {} : { venue }) };
};

export interface DraftText {
  fill: GigFill;
  notes: string;
}

/**
 * The draft with what changed put in, and every other word left as it is: the fields the gig had filled,
 * the date and the venue where the text says them.
 */
export const updateDraft = (draft: DraftText, changes: GigChange[]): DraftText => {
  const fill = { ...draft.fill };
  let notes = draft.notes;
  for (const { what, was, now } of changes) {
    if (what === 'date') {
      fill.eventDate = now;
      if (was) notes = moveDateInTextChecked(notes, was, now).text ?? notes;
    } else if (what === 'venue') {
      if (was) notes = notes.split(was).join(now);
    } else if (what === 'client') fill.clientName = now;
    else fill.clientEmail = now;
  }
  return { fill, notes };
};

/** "When and where: Jan 16 · Glenwood Manor." first, for a text that doesn't say it. */
export const withPlace = (notes: string, line: string): string => [line, notes.trim()].filter(Boolean).join('\n\n');
