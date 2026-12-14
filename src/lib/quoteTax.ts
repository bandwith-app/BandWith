// The tax line of a quote (app screens, client page, PDF, summary), in the
// reader's language. A US band bills sales tax, not VAT: "Sales tax (exempt)",
// "Sales tax 8.875%". Every other country keeps the VAT wording (IVA, TVA…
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
    return q.vatExempt || q.reverseCharge || rate <= 0 ? tr('Sales tax (exempt)') : tr('Sales tax {rate}%', { rate });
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
