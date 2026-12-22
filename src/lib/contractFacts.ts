/**
 * Dec 22: what the client gets with a contract (fee, date, venue, email), and what changed on its gig or
 * quote since the text was written. Pure rules, tested on their own. Nothing here writes a document.
 */
import { t } from '@/lib/i18n';
import { placeIn } from '@/lib/contractPlace';
import { moveDateInTextChecked, fullDate, type GigFill, type GigLike, type QuoteTerms } from '@/lib/contractForm';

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

/** What the gig and its quote said when the text was written. */
export interface WrittenOver extends GigFacts {
  fee?: string;
  deposit?: string;
  /** Another gig was picked since: the date its text still has. */
  textDate?: string;
}

/** `was`: what the document says. */
export type GigChange = { what: keyof GigFacts; was: string; now: string };

const norm = (v: string) => v.replace(/\s+/g, ' ').trim().toLowerCase();
/** "Pier 17 Loft, Manhattan" is "Pier 17 Loft"; "Pier 17" is another place. */
export const sameVenue = (a: string, b: string): boolean => {
  const [x, y] = [norm(a), norm(b)];
  return x === y || (!!x && !!y && (x.startsWith(`${y},`) || y.startsWith(`${x},`)));
};

/** `place` as words of its own, written as it is: "Stage" is not in "near the stage". The character before is captured (no lookbehind on older iPhones). */
const placeRe = (place: string, flags: string) =>
  new RegExp(`(^|[^\\p{L}\\p{N}])${place.trim().replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, flags);
export const saysPlace = (text: string, place: string): boolean => !!place.trim() && placeRe(place, 'u').test(text);

/** What the document itself says; the venue only when its text names it. */
export const factsOfDocument = (doc: { date: string; client: string; email: string; text: string }, was?: GigFacts | null): Required<GigFacts> => ({
  date: doc.date,
  venue: placeNamed(doc.text) || (was?.venue && saysPlace(doc.text, was.venue) ? was.venue : ''),
  client: doc.client.trim(),
  email: doc.email.trim(),
});

/**
 * What changed on the gig since the text was written, and the document doesn't say yet. A value the band chose for
 * this document is no change of the gig. Emptied on the gig: nothing to put in its place. A place the text doesn't
 * name isn't behind either.
 */
export const gigChanges = (was: GigFacts | null, now: GigFacts | null, here: Required<GigFacts>): GigChange[] => {
  if (!was || !now) return [];
  return (['date', 'venue', 'client', 'email'] as const)
    .filter((k) => {
      const then = was[k];
      const today = now[k];
      if (then === undefined || !today || (k === 'venue' && !here.venue)) return false;
      const same = k === 'venue' ? sameVenue : (a: string, b: string) => norm(a) === norm(b);
      return !same(then, today) && !same(here[k], today);
    })
    .map((what) => ({ what, was: here[what], now: now[what]! }));
};

const digits = (v: string) => v.replace(/([.,]\d{2})(?!\d)/g, (m) => (/^[.,]00$/.test(m) ? '' : m)).replace(/\D/g, '');
/** Numbers of the text as plain digits, however the language groups them: $3,600, 3.600 €, 3 600 $. */
const numbersIn = (text: string): Set<string> =>
  new Set([...(text.match(/\d(?:[\d.,\s\u00a0\u202f']*\d)?/g) ?? []), ...(text.match(/\d(?:[\d.,']*\d)?/g) ?? [])].map(digits));
/** The text states this amount. */
export const saysAmount = (text: string, amount: string): boolean => {
  const d = digits(amount);
  return !!d && numbersIn(text).has(d);
};
/** The amount in "30% · $1,080"; '' when there is no deposit. */
const depositAmount = (deposit: string): string => (/\d/.test(deposit) ? deposit.split(' · ').pop()! : '');
export const saysDeposit = (text: string, deposit: string): boolean => !depositAmount(deposit) || saysAmount(text, depositAmount(deposit));
/** The same money, whatever the language it was written in. */
export const sameMoney = (a: Pick<QuoteTerms, 'fee' | 'deposit'>, b: Pick<QuoteTerms, 'fee' | 'deposit'>): boolean =>
  digits(a.fee) === digits(b.fee) && digits(a.deposit) === digits(b.deposit);
/** Some amount of money is written in it. */
export const saysSomeAmount = (text: string): boolean =>
  /\d\s?(?:dollar|dólar|dolar|euro|pound|sterlin|libra|livre|pfund|fran[ck]|real\b|reais|peso)/i.test(text) ||
  /[$€£]\s?\d|\d[\s\u00a0\u202f]?[$€£]|\d\s?(?:USD|EUR|GBP|CHF|BRL|CAD|AUD)\b|\b(?:USD|EUR|GBP|CHF|BRL|CAD|AUD|R\$)\s?\d/.test(text);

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
  const details = [fullDate(date), time, venue].filter(Boolean).join(' · ');
  return details ? t('When and where: {details}.', { details }) : '';
};

/** The quote's terms with the gig's date and place as they are now: the quote keeps the ones it was accepted with. */
export const termsAt = (terms: QuoteTerms, gig: GigFacts | null): QuoteTerms => {
  if (!gig || (!gig.date && !gig.venue)) return terms;
  const parts = terms.whenWhere.split(' · ');
  const time = parts.find(isTime) ?? '';
  const oldVenue = venueOf(terms.whenWhere);
  const venue = gig.venue && !sameVenue(oldVenue, gig.venue) ? gig.venue : oldVenue;
  const date = gig.date ? fullDate(gig.date) : parts[0];
  const whenWhere = [date, time, venue].filter(Boolean).join(' · ');
  if (whenWhere === terms.whenWhere) return terms;
  const line = t('When and where: {details}.', { details: whenWhere });
  const rest = terms.notes.split('\n\n').filter((p) => placeIn(p) === null);
  return { ...terms, whenWhere, notes: [line, ...rest].join('\n\n') };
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
      if (was) notes = notes.replace(placeRe(was, 'gu'), (_, before: string) => before + now);
    } else if (what === 'client') fill.clientName = now;
    else fill.clientEmail = now;
  }
  return { fill, notes };
};

/** "When and where: Jan 16 · Glenwood Manor." first, for a text that doesn't say it. */
export const withPlace = (notes: string, line: string): string => [line, notes.trim()].filter(Boolean).join('\n\n');
