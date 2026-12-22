import { intlLocale } from '@/lib/i18n';

/** "Tue, Jan 12" for a poll's date (YYYY-MM-DD). */
export const shortDay = (iso: string): string => {
  const day = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
  return Number.isNaN(day.getTime()) ? '' : day.toLocaleDateString(intlLocale(), { weekday: 'short', month: 'short', day: 'numeric' });
};
