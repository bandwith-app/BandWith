import { useMemo } from 'react';
import { intlLocale, useLocale, useT } from '@/lib/i18n';
import { dayIn } from '@/lib/dayName';
import { paidSummary, type PayoutMethod } from '@/lib/payouts';
import { payoutMethodLabels } from '@/lib/services/statementPdf';

/** "Dec 6", with the year when it is not this one. */
export const shortDay = (isoDay: string, locale?: string): string => {
  const [y, m, d] = isoDay.split('-').map(Number);
  if (!y || !m || !d) return isoDay;
  const sameYear = y === new Date().getFullYear();
  return dayIn(locale ?? intlLocale(), new Date(y, m - 1, d), sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
};

/** The words of a payout in the app's language: method names and the "Received · Zelle · Dec 6" (or "Sent · …") line. */
export function usePayoutWords() {
  const t = useT();
  const locale = useLocale();
  return useMemo(() => {
    const methods = payoutMethodLabels(t);
    const tag = intlLocale(locale);
    const day = (isoDay: string) => shortDay(isoDay, tag);
    // "Sent · …" while the member has not confirmed (221); "Received · …" once they have.
    const line = (p: { paidAt?: string | null; paidMethod?: PayoutMethod | null; paidOn?: string | null; receivedAt?: string | null; closedByAdmin?: boolean }) =>
      paidSummary({ paidAt: p.paidAt, method: p.paidMethod, paidOn: p.paidOn, receivedAt: p.receivedAt, closedByAdmin: p.closedByAdmin }, { paid: t('Received'), sent: t('Sent', { context: 'payout' }), closed: t('Closed', { context: 'payout' }), methods, day });
    /** Over payouts that could not be read again. */
    const old = t('This may be out of date. Payments are off until it loads again.');
    return { methods, day, line, old };
  }, [t, locale]);
}
