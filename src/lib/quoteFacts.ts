/**
 * The facts of a quote its client reads in more than one place: the page
 * (quoteLinks.ts), the PDF (quotePdf.ts), the message that goes with it and
 * the app's own quote screens. Decided here once, so they never disagree
 * (a quote for six said "4-piece band" in its PDF).
 */
import type { Quote, QuotePackageOption } from '@/app/data/quotes';
import { getEventTypeLabel } from '@/app/data/quotes';
import { lineupName } from '@/lib/clientText';
import { parseLocalDate } from '@/lib/dates';
import { intlLocale, translate, type Locale } from '@/lib/i18n';
import { DEFAULT_SET_MINUTES, DEFAULT_SETS } from '@/lib/services/quoteMath';

type Q = Partial<Quote>;

/** The option the client accepted (245): the quote's money is already its. */
export const chosenOption = (quote: Q): QuotePackageOption | undefined =>
  quote.acceptedOptionId ? quote.quoteOptions?.find((o) => o.id === quote.acceptedOptionId) : undefined;

/**
 * How many musicians play: the option's (the one shown, or the one chosen),
 * else the count saved with the quote or those named on it, whichever is more
 * (a package for five with one person named is five, never "Solo"), else the
 * band's usual size, else 6. A count saved as 0 with nobody named is "nobody said" (2.0): 0, and no size is told.
 */
export const quoteBandSize = (quote: Q, usualSize?: number | null, option: QuotePackageOption | undefined = chosenOption(quote)): number =>
  Number(option?.musiciansCount)
  || Math.max(quote.musicians?.length || 0, Number(quote.musicianCount) || 0)
  || (quote.musicianCount === 0 ? 0 : usualSize || 6);

const dayTitle = (date: string, lang: Locale) => parseLocalDate(date).toLocaleDateString(intlLocale(lang), { day: 'numeric', month: 'long', year: 'numeric' });
/** A page's title that is only its day: the quote had no name of its own. */
export const isDayTitle = (title: unknown, date: string | null | undefined): boolean => {
  const plain = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim();
  return !!date && (['en', 'it', 'es', 'fr', 'de', 'pt'] as const).some((lang) => plain(dayTitle(date, lang)) === plain(title));
};
/**
 * What the quote is for, as its client reads it: the title the band gave. A quote nobody titled is kept
 * under its client's name (the band finds it by that); to the client that is no title: the day then.
 */
export const quoteOccasion = (quote: Q, lang: Locale): { text: string; isDate: boolean } => {
  const title = (quote.eventName || quote.eventTitle || '').trim();
  const own = !!title && title.toLowerCase() !== (quote.clientName || '').trim().toLowerCase();
  if (!own && quote.eventDate) {
    return { text: dayTitle(quote.eventDate, lang), isDate: true };
  }
  return { text: title || translate(lang, getEventTypeLabel(quote.eventType)), isDate: false };
};

const sizeWords = (size: number, lang: Locale) => (size ? lineupName(size, lang) : '');

/** That size in words (none known: none said). An option's own words win, unless they are the app's "6 Musicians" (never translated). */
export const quoteLineupText = (quote: Q, lang: Locale, usualSize?: number | null, option: QuotePackageOption | undefined = chosenOption(quote)): string => {
  const words = option?.lineupLabel?.trim();
  return words && !/^\d+ Musicians$/.test(words) ? words : sizeWords(quoteBandSize(quote, usualSize, option), lang);
};

/** The sets the client hears: the option's, else the quote's. */
export const quoteSets = (quote: Q, option: QuotePackageOption | undefined = chosenOption(quote)): { count: number; minutes: number } => ({
  count: Number(option?.setsCount) || quote.numberOfSets || DEFAULT_SETS,
  minutes: Number(option?.setDurationMinutes) || quote.setDuration || DEFAULT_SET_MINUTES,
});

/** Production is a line of the quote when it is included, or priced. */
export const hasProductionLine = (quote: Q): boolean =>
  (quote.productionTier || 'standard') !== 'none' && (quote.soundIncluded !== false || (quote.soundFee || 0) > 0 || (quote.lightsFee || 0) > 0);

/** The options the client can choose among: one alone is no choice, the quote itself is what they accept. */
export const offersOptions = (quote: Q): boolean => !!quote.includeProposalSummary && (quote.quoteOptions?.length ?? 0) > 1;
