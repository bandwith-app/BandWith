import { dateName } from '@/lib/i18n';

type T = (key: string, vars?: Record<string, string | number>) => string;

/**
 * The title over a rehearsal's songs names its day: "Songs for tonight" only on the day itself (from
 * 5 PM on; earlier it is "today"), then tomorrow, the weekday within the week, the date after that.
 * Null (no date, or over): just "Songs". `date` is YYYY-MM-DD, `time` HH:MM.
 */
export function rehearsalSongsTitle(date: string | null, time: string | null | undefined, t: T, now: Date = new Date()): string {
  const [y, m, d] = (date ?? '').split('-').map(Number);
  if (!y || !m || !d) return t('SONGS');
  const day = new Date(y, m - 1, d);
  const away = Math.round((day.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000);
  if (away < 0) return t('SONGS');
  if (away === 0) return Number(time?.slice(0, 2)) >= 17 ? t('SONGS FOR TONIGHT') : t('SONGS FOR TODAY');
  if (away === 1) return t('SONGS FOR TOMORROW');
  if (away < 7) return t('SONGS FOR {day}', { day: dateName(day, { weekday: 'long' }).toUpperCase() });
  return t('SONGS FOR {date}', { date: dateName(day, { month: 'short', day: 'numeric' }).toUpperCase() });
}
