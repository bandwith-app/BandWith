import { useMemo } from 'react';
import { intlLocale, useLocale, useT } from '@/lib/i18n';
import { paidSummary, type PayoutMethod } from '@/lib/payouts';
import { payoutMethodLabels } from '@/lib/services/statementPdf';

/** "Dec 6", with the year when it is not this one. */
export const shortDay = (isoDay: string, locale?: string): string => {
  const [y, m, d] = isoDay.split('-').map(Number);
  if (!y || !m || !d) return isoDay;
  const sameYear = y === new Date().getFullYear();
  return new Date(y, m - 1, d).toLocaleDateString(locale, sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
};

/** The words of a payout in the app's language: method names and the "Paid · Zelle · Dec 6" line. */
export function usePayoutWords() {
  const t = useT();
  const locale = useLocale();
  return useMemo(() => {
    const methods = payoutMethodLabels(t);
    const tag = intlLocale('en-US', locale);
    const day = (isoDay: string) => shortDay(isoDay, tag);
    const line = (p: { paidAt?: string | null; paidMethod?: PayoutMethod | null; paidOn?: string | null }) =>
      paidSummary({ paidAt: p.paidAt, method: p.paidMethod, paidOn: p.paidOn }, { paid: t('Paid'), methods, day });
    return { methods, day, line };
  }, [t, locale]);
}
