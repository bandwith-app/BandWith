import type { Quote } from '@/app/data/quotes';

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

const same = (a: unknown, b: unknown) => {
  const plain = (v: unknown) => (v === undefined || v === '' ? null : v);
  return JSON.stringify(plain(a)) === JSON.stringify(plain(b));
};

const pick = (q: Partial<Quote> | undefined, keys: readonly string[]): Partial<Quote> =>
  Object.fromEntries(keys.flatMap((k) => ((q as Record<string, unknown>)?.[k] === undefined ? [] : [[k, (q as Record<string, unknown>)[k]]])));

/** The part of the saved quote the form edits, kept as the version the edit started from. */
export const editedFieldsOf = (q: Partial<Quote> | undefined): Partial<Quote> => pick(q, Object.values(PARTS).flat() as string[]);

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
    const moved = keys.some((k) => !same(o[k], s[k]));
    if (moved) theirs.push(part);
    if (!moved) {
      for (const k of mine) quote[k] = v[k];
      changed.push(...mine);
      continue;
    }
    const lost = mine.filter((k) => !same(v[k], s[k]));
    if (lost.length) shown.push({ part, typed: pick(typed, lost) });
  }
  return { quote: quote as Partial<Quote>, changed, theirs, shown };
}
