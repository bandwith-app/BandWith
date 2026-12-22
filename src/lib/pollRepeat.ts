/**
 * A poll for a rehearsal that repeats (audit of #760): the poll, the vote
 * sheet and the lock-in notice say so. A vote answers for the date voted only;
 * for the series everyone is asked once, when a date is locked in.
 */
import { englishDay } from '@/lib/noticeText';
import { dateName } from '@/lib/i18n';
import type { PollCarry } from '@/lib/services/rehearsalPolls';

type T = (key: string, vars?: Record<string, string | number>) => string;
export type PollCadence = 'weekly' | 'biweekly' | 'monthly';

/** What the notice's row carries, so the database can say it in the reader's language (288). */
export interface PollRepeat {
  every: PollCadence;
  until?: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}/;
const cadenceOf = (recurrence: unknown): PollCadence | null =>
  recurrence === 'weekly' || recurrence === 'biweekly' || recurrence === 'monthly' ? recurrence : null;

/** "Repeats every week until Mar 16", as the poll was set; null when it is one rehearsal. */
export function pollRepeatText(t: T, carry: PollCarry | null | undefined): string | null {
  const cadence = cadenceOf(carry?.recurrence);
  if (!cadence) return null;
  const every = cadence === 'weekly' ? t('every week') : cadence === 'biweekly' ? t('every 2 weeks') : t('every month');
  const end = carry?.seriesEnd;
  if (end?.mode === 'on' && DAY.test(end.until)) {
    const day = new Date(`${end.until.slice(0, 10)}T12:00:00`);
    const otherYear = day.getFullYear() !== new Date().getFullYear();
    return t('Repeats {every} until {date}', { every, date: dateName(day, { day: 'numeric', month: 'short', ...(otherYear ? { year: 'numeric' } : {}) }) });
  }
  if (end?.mode === 'after') return t('Repeats {every}, {count} times in all', { every, count: end.times });
  return t('Repeats {every}', { every });
}

/** The repeat of the rehearsal made from it; null when the end leaves only the date picked. */
export function lockedInRepeat(carry: PollCarry | null | undefined, rule: Record<string, unknown> | null, date: string): PollRepeat | null {
  const every = cadenceOf(carry?.recurrence);
  if (!every || !rule) return null;
  const until = typeof rule.until === 'string' && DAY.test(rule.until) ? rule.until.slice(0, 10) : undefined;
  if (until && until <= date.slice(0, 10)) return null;
  return { every, ...(until ? { until } : {}) };
}

/** The end of the lock-in notice, in English (the database rewrites it, 288). */
export function repeatNoticeText(repeat: PollRepeat): string {
  const every = { weekly: 'every week', biweekly: 'every 2 weeks', monthly: 'every month' }[repeat.every];
  return ` Repeats ${every}${repeat.until ? ` until ${englishDay(repeat.until)}` : ''}. Can you make it?`;
}
