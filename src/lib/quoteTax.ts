// The tax line of a quote (app screens, client page, PDF, summary), in the
// reader's language. A US band bills sales tax, not VAT: "Sales tax 8.875%", or
// "Sales tax (exempt)" when the quote is marked exempt. Every other country keeps the VAT wording (IVA, TVA…
// come from the translations). An empty string means: no tax line.
import { translate, type Locale } from '@/lib/i18n';

type Tr = (s: string, vars?: Record<string, string | number>) => string;
type TaxQuote = { vatExempt?: boolean | null; reverseCharge?: boolean | null; vatRate?: number | null; currency?: string | null };

/**
 * The band's tax country: pricing_settings.country when the band set it,
 * otherwise a dollar quote is read as a US one (the country is admin-only and
 * older bands never picked one). 12-14: the app's quote screens wrote
 * "VAT 0%" on a New York band's quote because they never asked.
 */
export function quoteTaxCountry(country?: string | null, currency?: string | null): string | null {
  if (country) return String(country).toUpperCase();
  return String(currency || '').toUpperCase() === 'USD' ? 'US' : null;
}

/** The tax line's label with a translator of the caller's choice (in the app: `useT()`). */
export function quoteTaxText(tr: Tr, q: TaxQuote, country?: string | null): string {
  const rate = Number(q.vatRate) || 0;
  // The band's country, else the quote's currency (client page, PDF and app screens alike).
  if (quoteTaxCountry(country, q.currency) === 'US') {
    // "(exempt)" only when the band said so: at 0% with nothing said, a line would promise the
    // client that no tax is due (hub, Dec 22). No line then, as for VAT below.
    if (q.vatExempt || q.reverseCharge) return tr('Sales tax (exempt)');
    return rate > 0 ? tr('Sales tax {rate}%', { rate }) : '';
  }
  // No tax, no exemption, no reverse charge: nothing to tell the client, no line
  // (a "VAT 0%" row is noise). Callers skip the row when this is empty.
  if (!q.vatExempt && !q.reverseCharge && rate <= 0) return '';
  const label = q.vatExempt ? tr('VAT (Exempt):') : q.reverseCharge ? tr('VAT (Reverse Charge 0%):') : tr('VAT {rate}%:', { rate });
  return label.replace(/\s*:\s*$/, '');
}

export function quoteTaxLabel(lang: Locale, q: TaxQuote, country?: string | null): string {
  return quoteTaxText((s, vars) => translate(lang, s, vars), q, country);
}

/**
 * The app's VAT wording in neutral words ("Tax"), for the moment the band's
 * country isn't known yet (the quote screens before the band's pricing lands
 * with nothing cached): neither VAT nor sales tax is guessed (Codex, 12-14).
 * Keys are the VAT strings the quote screens pass to their `tax()` helper.
 */
const NEUTRAL_TAX: Record<string, string> = {
  VAT: 'Tax',
  'VAT rate': 'Tax rate',
  'VAT exempt': 'Tax exempt',
  'Quote at 0% VAT': 'Quote at 0% tax',
  'Option {number} · incl. VAT {amount}': 'Option {number} · incl. tax {amount}',
  'incl. VAT {amount}': 'incl. tax {amount}',
  '{rate}% VAT': '{rate}% tax',
  'VAT {rate}': 'Tax {rate}',
  'Billing, discounts, VAT & deposit': 'Billing, discounts, tax & deposit',
  'Net {net} · VAT {rate}% · total {total}': 'Net {net} · Tax {rate}% · total {total}',
  'VAT {rate}% {amount}': 'Tax {rate}% {amount}',
};

export function neutralTaxText(vat: string): string {
  return NEUTRAL_TAX[vat] ?? vat.replace(/\bVAT\b/g, 'tax').replace(/^tax/, 'Tax');
}

/** The tax line in neutral words, while the band's country isn't known yet (in the app: `useT()`). */
export function quoteTaxNeutralText(tr: Tr, q: TaxQuote): string {
  const rate = Number(q.vatRate) || 0;
  if (q.vatExempt || q.reverseCharge) return tr('Tax exempt');
  return rate > 0 ? tr('Tax {rate}%', { rate }) : '';
}

/** The preview's tax line in neutral words, while the band's country isn't known yet. */
export function quoteTaxNeutralLabel(lang: Locale, q: TaxQuote): string {
  return quoteTaxNeutralText((s, vars) => translate(lang, s, vars), q);
}

/** Every VAT string the neutral wording covers (tests check each is translated). */
export const NEUTRAL_TAX_KEYS = Object.freeze({ ...NEUTRAL_TAX });
