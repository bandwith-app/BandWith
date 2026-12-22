/**
 * 12-20 #127: the terms the band chose on a quote (cancellation, how the
 * client can pay, the band's hotel), as the client reads them: one row each,
 * already in the client's language. The client page (snapshot `conditions`)
 * and the PDF print the same rows.
 */
import type { CancellationPolicy, PaymentMethod, Quote } from '@/app/data/quotes';
import { translate, type Locale } from '@/lib/i18n';

export interface QuoteConditionRow {
  label: string;
  value: string;
}

type ConditionsQuote = Partial<
  Pick<
    Quote,
    | 'cancellationPolicy'
    | 'cancellationTerms'
    | 'paymentMethods'
    | 'accommodationMode'
    | 'accommodationNeeded'
    | 'accommodationFee'
    | 'accommodationRooms'
    | 'accommodationNights'
  >
>;

const METHOD_LABEL: Record<PaymentMethod, string> = {
  bank_transfer: 'bank transfer',
  credit_card: 'credit card',
  paypal: 'PayPal',
  cash: 'cash',
};

/** "Bank transfer, PayPal or cash", in `lang`. */
function methodList(methods: PaymentMethod[], lang: Locale): string {
  const items = methods.filter((m) => m in METHOD_LABEL).map((m) => translate(lang, METHOD_LABEL[m]));
  if (!items.length) return '';
  let text: string;
  try {
    const ListFormat = (Intl as unknown as { ListFormat: new (l: string, o: object) => { format: (i: string[]) => string } }).ListFormat;
    text = new ListFormat(lang === 'en' ? 'en-US' : lang, { style: 'long', type: 'disjunction' }).format(items);
  } catch {
    text = items.join(', ');
  }
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The policy as the wizard's chips name it, and what it means for a refund. */
function cancellationText(policy: CancellationPolicy | undefined, custom: string | undefined, lang: Locale): string | null {
  const tr = (s: string) => translate(lang, s);
  switch (policy) {
    case 'flexible':
      return `${tr('Flexible')}: ${tr('full refund up to 30 days before the event, 50% up to 15 days before, 25% after that.')}`;
    case 'moderate':
      return `${tr('Moderate')}: ${tr('full refund up to 60 days before the event, 50% up to 30 days before, no refund after that.')}`;
    case 'strict':
      return `${tr('Strict')}: ${tr('50% refund up to 60 days before the event, no refund after that.')}`;
    case 'custom': {
      const text = (custom || '').trim();
      return text ? text.slice(0, 600) : null;
    }
    default:
      return null;
  }
}

/** The band's hotel: included, a separate charge, booked by the client; nothing when not needed. */
function hotelText(quote: ConditionsQuote, lang: Locale, money: (n: number) => string): string | null {
  const tr = (s: string, vars?: Record<string, string | number>) => translate(lang, s, vars);
  const mode = quote.accommodationMode ?? (quote.accommodationNeeded ? 'separate' : undefined);
  if (mode === 'included') return tr('Included in the price');
  if (mode === 'client_provided') return tr('Booked by the client');
  if (mode !== 'separate') return null;
  const roomsN = Math.max(0, Math.round(Number(quote.accommodationRooms) || 0));
  const nightsN = Math.max(0, Math.round(Number(quote.accommodationNights) || 0));
  const parts = [
    roomsN > 0 ? (roomsN === 1 ? tr('1 room') : tr('{count} rooms', { count: roomsN })) : null,
    nightsN > 0 ? (nightsN === 1 ? tr('1 night') : tr('{count} nights', { count: nightsN })) : null,
  ].filter(Boolean) as string[];
  const fee = Number(quote.accommodationFee) || 0;
  const what = parts.join(', ');
  if (fee > 0) {
    return what
      ? tr('{what}, paid by the client: {amount}', { what, amount: money(fee) })
      : tr('Paid by the client: {amount}', { amount: money(fee) });
  }
  return what ? tr('{what}, paid by the client', { what }) : tr('Paid by the client');
}

/** The rows, in `lang`. Empty when the quote chose nothing the client needs to read. */
export function quoteConditionRows(quote: ConditionsQuote, lang: Locale, money: (n: number) => string): QuoteConditionRow[] {
  const tr = (s: string) => translate(lang, s);
  const rows: QuoteConditionRow[] = [];
  const cancel = cancellationText(quote.cancellationPolicy, quote.cancellationTerms, lang);
  if (cancel) rows.push({ label: tr('Cancellation'), value: cancel });
  const methods = methodList(quote.paymentMethods || [], lang);
  if (methods) rows.push({ label: tr('How to pay'), value: methods });
  const hotel = hotelText(quote, lang, money);
  if (hotel) rows.push({ label: tr('Hotel'), value: hotel });
  return rows;
}

/**
 * The terms as the content key reads them: nothing while they are the ones
 * every quote had before #127 (moderate, bank transfer, hotel included or not
 * needed), so a quote published before keeps its version; any other choice is
 * part of the key, and changing it is a new version for the client.
 */
export function conditionsKey(quote: ConditionsQuote): string | null {
  const policy = quote.cancellationPolicy || 'moderate';
  const methods = [...(quote.paymentMethods || ['bank_transfer'])].sort();
  const mode = quote.accommodationMode ?? (quote.accommodationNeeded ? 'separate' : 'included');
  const usual = policy === 'moderate' && methods.length === 1 && methods[0] === 'bank_transfer' && (mode === 'included' || mode === 'none');
  if (usual) return null;
  return JSON.stringify([
    policy,
    policy === 'custom' ? (quote.cancellationTerms || '').trim() : '',
    methods,
    mode,
    mode === 'separate' ? [Number(quote.accommodationRooms) || 0, Number(quote.accommodationNights) || 0] : [],
  ]);
}
