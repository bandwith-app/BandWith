import type { Quote } from '@/app/data/quotes';
import { quoteLineupKey } from '@/lib/services/quotes';

/**
 * The copy of an edit kept on this device (a quote already saved, edited with no signal
 * or closed by the phone), and how it goes back over the quote as it is saved now.
 *
 * The quote goes by parts, the ones its form is folded in. A part only the person changed
 * comes back as typed; a part changed since on another phone stays as saved, and if the
 * person had changed it too, what they typed is shown, never written over the other one.
 */
export type QuotePart = 'client' | 'date' | 'time' | 'place' | 'lineup' | 'price' | 'tax' | 'deposit' | 'travel' | 'event' | 'terms' | 'notes';

const PARTS: Record<QuotePart, (keyof Quote)[]> = {
  client: ['clientName', 'clientEmail', 'clientPhone', 'clientCompany'],
  date: ['eventDate'],
  time: ['eventTimeStart', 'eventTimeEnd'],
  place: ['venueName', 'venueAddress', 'venueCity', 'venueCountry'],
  lineup: ['performanceType', 'musicians', 'musicianFeesTyped', 'setDuration', 'numberOfSets', 'customItems'],
  price: ['baseFee', 'discountType', 'discountValue'],
  tax: ['vatExempt', 'vatRate'],
  deposit: ['depositRequired', 'depositPercentage', 'showBankDetailsOnPdf'],
  travel: [
    'travelIncluded', 'travelFee', 'travelDistanceKm', 'travelMode', 'soundIncluded', 'soundFee', 'productionTier',
    'accommodationNeeded', 'accommodationFee', 'accommodationMode', 'accommodationRooms', 'accommodationNights',
    'mealsIncluded', 'mealsFee', 'mealsMode',
  ],
  event: ['eventName', 'eventType', 'guestCount', 'indoorOutdoor'],
  terms: ['validityDays', 'paymentMethods', 'cancellationPolicy', 'quoteOptions', 'includeProposalSummary'],
  notes: ['clientNotes', 'internalNotes', 'specialRequests', 'quoteDescription'],
};
const NAMES = Object.keys(PARTS) as QuotePart[];

/** What is kept besides the form's own fields. */
export interface QuoteEditCopy {
  /** The fields the person changed. */
  changed: string[];
  /** The quote as saved when the edit started, only its form's fields. */
  opened: Partial<Quote>;
  /** Parts not put back earlier, with what had been typed. */
  shown?: { part: QuotePart; typed: Partial<Quote> }[];
}

/** The fields that hold a number: only these are compared as numbers (a phone is text, its leading zero counts). */
const NUMBERS = new Set<string>([
  'setDuration', 'numberOfSets', 'baseFee', 'discountValue', 'vatRate', 'depositPercentage', 'travelFee', 'travelDistanceKm', 'soundFee',
  'accommodationFee', 'accommodationRooms', 'accommodationNights', 'mealsFee', 'guestCount', 'validityDays',
] satisfies (keyof Quote)[]);

/** The same value, however it is written: "20:00:00" and "20:00", 250 and "250.00", none and empty. A lineup: the same people, parts and fees. */
export const same = (key: string, a: unknown, b: unknown) => {
  if (key === 'musicians' && Array.isArray(a) && Array.isArray(b)) return quoteLineupKey(a) === quoteLineupKey(b);
  const plain = (v: unknown) => {
    if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) return null;
    if (typeof v !== 'string') return v;
    if (/^\d{2}:\d{2}:\d{2}$/.test(v)) return v.slice(0, 5);
    return NUMBERS.has(key) && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
  };
  return JSON.stringify(plain(a)) === JSON.stringify(plain(b));
};

const pick = (q: Partial<Quote> | undefined, keys: readonly string[]): Partial<Quote> =>
  Object.fromEntries(keys.flatMap((k) => ((q as Record<string, unknown>)?.[k] === undefined ? [] : [[k, (q as Record<string, unknown>)[k]]])));

/** The part of the saved quote the form edits, kept as the version the edit started from. */
export const editedFieldsOf = (q: Partial<Quote> | undefined): Partial<Quote> => pick(q, Object.values(PARTS).flat() as string[]);

/** Fields the form shows as one choice: one typed, all of them are saved. */
const TOGETHER: (keyof Quote)[][] = [
  ['venueName', 'venueAddress', 'venueCity', 'venueCountry'],
  ['setDuration', 'numberOfSets'],
  ['musicians', 'musicianCount'],
  ['discountType', 'discountValue', 'discountReason'],
  ['depositRequired', 'depositPercentage', 'depositAmount'],
  ['travelIncluded', 'travelFee', 'travelDistanceKm', 'travelMode'],
  ['accommodationNeeded', 'accommodationFee', 'accommodationMode', 'accommodationRooms', 'accommodationNights'],
  ['mealsIncluded', 'mealsFee', 'mealsMode'],
  ['soundIncluded', 'soundFee', 'lightsIncluded', 'lightsFee', 'backlineIncluded', 'backlineFee', 'productionTier'],
  ['validityDays', 'validUntil'],
  ['cancellationPolicy', 'cancellationTerms'],
  ['includeProposalSummary', 'quoteOptions'],
];
/** Whose quote it is, and when: never the person's to type. */
const MARKS = new Set(['id', 'quoteNumber', 'status', 'sentAt', 'createdAt', 'updatedAt']);

/**
 * The form with only what the person typed: every other field as saved. The form shows a choice of its own where an
 * older quote has none (two sets, bank transfer): saved over the client's yes, it would be a term nobody agreed to.
 */
export function onlyTyped(form: Partial<Quote>, saved: Partial<Quote>, typed: ReadonlySet<string>): Partial<Quote> {
  const all = new Set<string>([...typed, ...TOGETHER.filter((keys) => keys.some((k) => typed.has(k))).flat()]);
  return Object.fromEntries(
    Object.entries(form).map(([k, v]) => [k, all.has(k) || MARKS.has(k) ? v : (saved as Record<string, unknown>)[k]]),
  ) as Partial<Quote>;
}

/** What was typed in the fields `changed`, part by part. */
export const typedByPart = (typed: Partial<Quote>, changed: readonly string[]): { part: QuotePart; typed: Partial<Quote> }[] =>
  NAMES.flatMap((part) => {
    const mine = pick(typed, (PARTS[part] as string[]).filter((k) => changed.includes(k)));
    return Object.keys(mine).length ? [{ part, typed: mine }] : [];
  });

const answerOf = (q: Partial<Quote>): 'ACCEPTED' | 'DECLINED' | null => {
  const status = String(q.status || '').toUpperCase();
  return status === 'ACCEPTED' || status === 'DECLINED' ? status : null;
};

export function putEditBack(saved: Partial<Quote>, typed: Partial<Quote>, copy: QuoteEditCopy) {
  const s = saved as Record<string, unknown>;
  const o = copy.opened as Record<string, unknown>;
  const v = typed as Record<string, unknown>;
  const quote: Record<string, unknown> = { ...saved };
  const changed: string[] = [];
  const theirs: QuotePart[] = [];
  const shown = [...(copy.shown ?? [])];
  for (const part of NAMES) {
    const keys = PARTS[part] as string[];
    const mine = keys.filter((k) => copy.changed.includes(k));
    const moved = keys.some((k) => !same(k, o[k], s[k]));
    if (moved) theirs.push(part);
    if (!moved) {
      for (const k of mine) quote[k] = v[k];
      changed.push(...mine);
      continue;
    }
    const lost = mine.filter((k) => !same(k, v[k], s[k]));
    if (lost.length) shown.push({ part, typed: pick(typed, lost) });
  }
  return { quote: quote as Partial<Quote>, changed, theirs, shown };
}

/**
 * An edit about to be saved on a quote changed since it was opened. `quote`: the edit on top of the quote
 * as it is now, only what the person's screen changed and nobody else did. `ask`: nothing to save before the
 * person has seen it. That is `parts` (a part both changed, or the client is another one) or `answered` (the
 * quote was accepted or declined since: the edit would give the client's yes another price). The band's own
 * notes alone change nothing the client answered to.
 *
 * `opened`: the quote the editor opened on; `seen`: a newer one the person chose to go on over (the client's
 * answer, "Keep editing").
 */
export function editOnTop(now: Partial<Quote>, typed: Partial<Quote>, opened: Partial<Quote>, copy: QuoteEditCopy, seen: Partial<Quote> = opened) {
  const [n, v, o, w] = [now, typed, opened, seen] as Record<string, unknown>[];
  const back = putEditBack(now, typed, { ...copy, opened: editedFieldsOf(seen), shown: [] });
  const partOf = new Map(NAMES.flatMap((part) => PARTS[part].map((k) => [k as string, part] as const)));
  const quote: Record<string, unknown> = { ...now };
  for (const k of Object.keys(v)) {
    if (same(k, v[k], o[k]) || !same(k, n[k], w[k]) || back.theirs.includes(partOf.get(k)!)) continue;
    quote[k] = v[k];
  }
  const otherClient = PARTS.client.some((k) => !same(k, n[k], w[k]) && !same(k, n[k], v[k]));
  const parts = otherClient || back.shown.length > 0;
  const onlyOurNotes = copy.changed.length > 0 && copy.changed.every((k) => k === 'internalNotes');
  const answered = answerOf(now) !== answerOf(seen) && !onlyOurNotes ? answerOf(now) : null;
  return { quote: quote as Partial<Quote>, ask: parts || !!answered, parts, answered };
}
