import { DEFAULT_VAT_RATE, roundPercent } from '@/lib/services/quoteMath';
import { quoteTaxCountry } from '@/lib/quoteTax';

type Tr = (s: string, vars?: Record<string, string | number>) => string;
type TaxQuote = { vatExempt?: boolean | null; reverseCharge?: boolean | null; vatRate?: number | null; currency?: string | null };

/**
 * The total line of the message to the client, with its tax said the band's
 * way: a US band says sales tax (and nothing when it charges none), the rest
 * VAT; a quote with no tax says no tax (12-14: "incl. 0% VAT" to a New York
 * client).
 */
export const shareTotalLine = (
  tr: Tr,
  quote: TaxQuote,
  settings: { country?: string | null; default_vat_rate?: number | null },
  amount: string,
): string => {
  const us = quoteTaxCountry(settings.country, quote.currency) === 'US';
  // Codex r8 #10: the rate as kept (3 decimals), as the PDF and the client's page print it.
  const rate = quote.reverseCharge ? 0 : roundPercent(Number(quote.vatRate ?? settings.default_vat_rate ?? DEFAULT_VAT_RATE) || 0, 3);
  if (!us && quote.vatExempt) return tr('• Total Proposal: {amount} (VAT Exempt)', { amount });
  if (!us && quote.reverseCharge) return tr('• Total Proposal: {amount} (VAT reverse charge)', { amount });
  if (quote.vatExempt || rate <= 0) return tr('• Total Proposal: {amount}', { amount });
  return us
    ? tr('• Total Proposal: {amount} (incl. {rate}% sales tax)', { amount, rate })
    : tr('• Total Proposal: {amount} (incl. {rate}% VAT)', { amount, rate });
};
