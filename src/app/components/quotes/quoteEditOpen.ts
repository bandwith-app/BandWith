import type { Quote } from '@/app/data/quotes';

/**
 * How a saved quote opens in the editor (12-20 #295, #125): an edit that
 * changes no price keeps every price, and the "valid until" date stays the
 * one saved until the user picks another validity.
 */

/** A quote already saved (it has an id or a number): edited, not new. */
export const isSavedQuote = (q: Partial<Quote> | undefined): boolean => Boolean(q?.id || q?.quoteNumber);

const fee = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : Number(v) || 0);

/**
 * 12-20 #295: the charges a saved quote bills on their own. The database
 * counts every stored fee in the total (bw_quote_totals, 183), whatever its
 * "included" flag says, and the editor stores only the fees it bills (0 for
 * one included). A quote saved before the editor kept a production type
 * (older data, the demo's) has "sound included" with a sound fee of $900 in
 * its total: opened as included, the editor billed 0 and the first save
 * dropped it ($4,700 became $3,800). Here a stored fee above 0 opens as
 * billed separately, so the total stays what was quoted.
 */
export const openedCharges = (q: Partial<Quote>): Partial<Quote> => {
  const out: Partial<Quote> = {};
  if (fee(q.soundFee) > 0) {
    out.soundIncluded = false;
    if (q.productionTier === 'none') out.productionTier = 'standard';
  }
  if (fee(q.mealsFee) > 0) out.mealsIncluded = false;
  if (fee(q.lightsFee) > 0) out.lightsIncluded = false;
  if (fee(q.backlineFee) > 0) out.backlineIncluded = false;
  if (fee(q.travelFee) > 0) {
    out.travelIncluded = false;
    out.travelMode = 'separate';
  }
  if (fee(q.accommodationFee) > 0) {
    out.accommodationNeeded = true;
    out.accommodationMode = 'separate';
  }
  return out;
};

/** The quote the editor opens: a saved one with its billed charges as stored. */
export const quoteAsOpened = (q: Partial<Quote> | undefined): Partial<Quote> | undefined =>
  q && isSavedQuote(q) ? { ...q, ...openedCharges(q) } : q;

/** A local calendar date `days` after `from`, as YYYY-MM-DD. */
export const localDatePlus = (from: Date, days: number): string => {
  const d = new Date(from.getTime());
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * 12-20 #125: the "valid until" a save writes. A saved quote keeps its date
 * (an expired offer stays expired, a sent one keeps the date the client
 * read) until the user picks a validity; a new quote, or a validity picked
 * now, counts from today.
 */
export const quoteValidUntil = (opts: {
  saved?: string | null;
  validityChanged: boolean;
  validityDays: number;
  today?: Date;
}): string => {
  const saved = String(opts.saved || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(saved) && !opts.validityChanged) return saved;
  return localDatePlus(opts.today ?? new Date(), opts.validityDays);
};
