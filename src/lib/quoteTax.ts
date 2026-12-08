// The tax line of a client quote (page, PDF, summary), in the client's
// language. A US band bills sales tax, not VAT: "Sales tax (exempt)",
// "Sales tax 8.875%". Every other country keeps the VAT wording (IVA, TVA…
// come from the translations). An empty string means: no tax line.
import { translate, type Locale } from '@/lib/i18n';

export function quoteTaxLabel(
  lang: Locale,
  q: { vatExempt?: boolean | null; reverseCharge?: boolean | null; vatRate?: number | null },
  country?: string | null,
): string {
  const tr = (s: string, vars?: Record<string, string | number>) => translate(lang, s, vars);
  const rate = Number(q.vatRate) || 0;
  if (String(country || '').toUpperCase() === 'US') {
    return q.vatExempt || q.reverseCharge || rate <= 0 ? tr('Sales tax (exempt)') : tr('Sales tax {rate}%', { rate });
  }
  // No tax, no exemption, no reverse charge: nothing to tell the client, no line
  // (a "VAT 0%" row is noise). Callers skip the row when this is empty.
  if (!q.vatExempt && !q.reverseCharge && rate <= 0) return '';
  const label = q.vatExempt ? tr('VAT (Exempt):') : q.reverseCharge ? tr('VAT (Reverse Charge 0%):') : tr('VAT {rate}%:', { rate });
  return label.replace(/\s*:\s*$/, '');
}
