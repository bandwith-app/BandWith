/**
 * Dec 22: what the client gets with a contract (fee, date, venue, email), and what changed on its gig or
 * quote since the text was written. Pure rules, tested on their own. Nothing here writes a document.
 */
import { LANGUAGES, t, translate } from '@/lib/i18n';
import { placeIn } from '@/lib/contractPlace';
import { contractClient, gigWithClient, moveDateInTextChecked, fullDate, type GigFill, type GigLike, type QuoteTerms, ASKING } from '@/lib/contractForm';

/** What a text was written over. A field left out isn't known, so nothing is claimed about it. */
export interface GigFacts {
  date?: string;
  venue?: string;
  client?: string;
  /** The person, when `client` is their company: a document may name either. */
  contact?: string;
  email?: string;
}
type Facts = Required<Omit<GigFacts, 'contact'>>;

/**
 * `terms`: its quote's, null when it has none. Undefined, not read (yet): the quote says whose the company is, so
 * nothing is claimed about the client.
 */
export const factsOfGig = (gig: GigLike, terms: Pick<QuoteTerms, 'client'> | null | undefined): GigFacts & Omit<Facts, 'client'> => {
  const full = gigWithClient(gig, terms);
  return {
    date: gig.event_date?.slice(0, 10) ?? '',
    venue: (gig.venue_name ?? '').trim(),
    email: (full.client_email ?? '').trim(),
    ...(terms !== undefined ? { client: contractClient(full), contact: (full.client_name ?? '').trim() } : {}),
  };
};

/** What the gig and its quote said when the text was written. */
export interface WrittenOver extends GigFacts {
  fee?: string;
  deposit?: string;
  /** The gig all this is about. */
  gig?: string | null;
  /** Another gig was picked since, and the text wasn't updated: what it still has of the one before. */
  relinked?: boolean;
  textDate?: string;
  otherFee?: { gig: string | null; fee: string };
}

/** `was`: what the document says. */
export type GigChange = { what: keyof Facts; was: string; now: string };

const norm = (v: string) => v.replace(/\s+/g, ' ').trim().toLowerCase();
/** "Pier 17 Loft, Manhattan" is "Pier 17 Loft"; "Pier 17" is another place. */
export const sameVenue = (a: string, b: string): boolean => {
  const [x, y] = [norm(a), norm(b)];
  return x === y || (!!x && !!y && (x.startsWith(`${y},`) || y.startsWith(`${x},`)));
};

/** `place` as words of its own, written as it is: "Stage" is not in "near the stage". The character before is captured (no lookbehind on older iPhones). */
const placeRe = (place: string, flags: string) =>
  new RegExp(`(^|[^\\p{L}\\p{N}])${place.trim().replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, flags);
export const saysPlace = (text: string, place: string): boolean => !!place.trim() && placeRe(place, 'u').test(text);

/** The date of the gig before, when the text still has it. */
export const olderDateIn = (text: string, was?: WrittenOver | null): string | undefined =>
  was?.textDate && moveDateInTextChecked(text, was.textDate, was.textDate).found ? was.textDate : undefined;
/** The fee of the gig before, when the text still has it and it isn't this gig's too. */
export const otherFeeIn = (text: string, was: WrittenOver | null, gig: string | null, terms?: Pick<QuoteTerms, 'fee'> | null): string | null => {
  const other = was?.otherFee;
  return other && other.gig !== gig && saysAmount(text, other.fee) && !(terms && saysAmount(terms.fee, other.fee)) ? other.fee : null;
};

/** What the document itself says; the venue only when its text names it. */
export const factsOfDocument = (doc: { date: string; client: string; email: string; text: string }, was?: WrittenOver | null): Facts => ({
  date: olderDateIn(doc.text, was) ?? doc.date,
  venue: placeNamed(doc.text) || (was?.venue && saysPlace(doc.text, was.venue) ? was.venue : ''),
  client: doc.client.trim(),
  email: doc.email.trim(),
});

/**
 * Another gig picked for a text already written: the date, the place and the money in it are still the gig's before,
 * however many are picked in a row. `gig` null: none.
 */
export const relinkOver = (
  was: WrittenOver | null,
  before: { gig: string | null; date: string; text: string; fee?: string },
  next: { gig: string | null; date: string; client: string; email: string },
): WrittenOver => {
  const older = olderDateIn(before.text, was) ?? (before.date && moveDateInTextChecked(before.text, before.date, before.date).found ? before.date : undefined);
  const textDate = older && older !== next.date ? older : undefined;
  const { venue } = factsOfDocument({ date: '', client: '', email: '', text: before.text }, was);
  const fee = [before.fee, was?.fee].find((x) => x && saysAmount(before.text, x));
  const otherFee = was?.otherFee && saysAmount(before.text, was.otherFee.fee) ? was.otherFee : fee ? { gig: before.gig, fee } : undefined;
  return { gig: next.gig, relinked: true, ...(next.gig ? { date: textDate ?? next.date, client: next.client, email: next.email } : {}), ...(venue ? { venue } : {}), ...(textDate ? { textDate } : {}), ...(otherFee ? { otherFee } : {}) };
};

/**
 * What changed on the gig since the text was written, and the document doesn't say yet. A value the band chose for
 * this document is no change of the gig. Emptied on the gig: nothing to put in its place. A place the text doesn't
 * name isn't behind either. A client is the company or the person: naming one of them is naming the client.
 */
export const gigChanges = (was: GigFacts | null, now: GigFacts | null, here: Facts): GigChange[] => {
  if (!was || !now) return [];
  return (['date', 'venue', 'client', 'email'] as const)
    .filter((k) => {
      // The document names the person: it is about them, whatever the company was.
      const then = k === 'client' && was.contact && norm(here.client) === norm(was.contact) ? was.contact : was[k];
      const today = now[k];
      if (then === undefined || !today || (k === 'venue' && !here.venue)) return false;
      // The gig had no email when this was written: an address on the document was typed there, and stays.
      if (k === 'email' && !then && here.email) return false;
      const same = k === 'venue' ? sameVenue : (a: string, b: string) => norm(a) === norm(b) || (k === 'client' && !!now.contact && norm(a) === norm(now.contact));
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
/** What of the quote isn't as accepted: a sum only when this text says it (one already put right is no news), a condition always. */
export const apartIn = (text: string, terms: Pick<QuoteTerms, 'apart'> | null | undefined): NonNullable<QuoteTerms['apart']>['lines'] =>
  (terms?.apart?.lines ?? []).filter((d) => !['price', 'deposit'].includes(d.fact) || d.named || (d.quote ? saysAmount(text, d.quote) : !!d.client && !saysAmount(text, d.client)));
/**
 * All of it came in and the text still has the app's sentence that asks for it, whatever the sums and in whichever
 * of the app's languages it was written. A language not loaded yet is asked for, and read on the next drawing.
 */
export const stillAsksPaid = (text: string, terms: Pick<QuoteTerms, 'settled'> | null | undefined): boolean =>
  !!terms?.settled && LANGUAGES.some(({ id }) => ASKING.some((source) => {
    // The sums and the day are whatever they were; a day ending in a dot takes the sentence's own.
    const words = translate(id, source).split(/\{\w+\}\.?/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    return new RegExp(words.join('[^\\n]*?')).test(text);
  }));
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
