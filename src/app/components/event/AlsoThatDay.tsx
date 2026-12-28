import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { AlertTriangle } from '@/app/components/icons';
import { clockLabel } from '@/lib/clock';
import { findEventConflicts, type CalendarEventLike } from '@/lib/eventConflicts';
import { useT } from '@/lib/i18n';
import { holdDay } from '@/lib/dateHolds';
import { useAwayDays, useTakenDates } from './takenDates';

export type TakenDate = CalendarEventLike;
/** The date being answered, and the band asking: the other one is named only when it is another. */
interface AnsweredDate { eventId?: string | null; date?: string | null; bandId?: string | null; bandName?: string | null }

/** The band to name beside a date of that day; none for a personal gig, or the band that asks. */
export const otherBandOf = (other: TakenDate, asking: { bandId?: string | null; bandName?: string | null }): string =>
  !other.band_id || !other.band_name || other.band_id === asking.bandId || other.band_name === asking.bandName ? '' : other.band_name;

/** What else that day has ("Pier Social · Velvet Static · 9 PM"), or undefined. */
export const alsoOn = (events: readonly TakenDate[] | undefined | null, target: AnsweredDate, untitled: string): string | undefined => {
  const [other, ...more] = findEventConflicts(events, target);
  if (!other) return undefined;
  const line = [other.title || untitled, otherBandOf(other, target), other.time ? clockLabel(other.time) || other.time : ''].filter(Boolean).join(' · ');
  return more.length ? `${line} +${more.length}` : line;
};

/** Beside the two answers, wherever they are asked: read before saying yes. */
export const AlsoThatDay: React.FC<{ what?: string; /** The day being answered: said too when I marked myself away. */ date?: string | null; className?: string; testId?: string }> = ({ what, date, className, testId = 'also-that-day' }) => {
  const t = useT();
  const days = useAwayDays();
  const away = !!date && days.has(String(date).slice(0, 10));
  if (!what && !away) return null;
  return (
    <span className={cn('flex items-start gap-1.5 bw-body-sm', className)} data-testid={testId}>
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
      <span className="min-w-0 flex flex-col [overflow-wrap:anywhere]">
        {away && <span>{t('You’re away that day')}</span>}
        {what && <span>{t('Also that day: {what}', { what })}</span>}
      </span>
    </span>
  );
};

/** A poll's dates that fall in my days away, said under its pads. */
export const AwayOnDates: React.FC<{ dates: readonly string[]; className?: string }> = ({ dates, className }) => {
  const t = useT();
  const days = useAwayDays();
  const mine = [...new Set(dates.map((d) => d.slice(0, 10)))].filter((d) => days.has(d)).sort();
  if (!mine.length) return null;
  return (
    <span className={cn('flex items-start gap-1.5 bw-body-sm', className)} data-testid="away-on-dates">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
      <span className="min-w-0">{t('You’re away: {days}', { days: mine.map((d) => holdDay(d)).join('; ') })}</span>
    </span>
  );
};

/** The same line for a date asked anywhere in the app, from the dates the app holds. */
export const AlsoOn: React.FC<AnsweredDate & { /** Where the app's dates aren't given (a sub with no band). */ among?: readonly TakenDate[]; className?: string }> = ({ among, className, ...date }) => {
  const t = useT();
  const taken = useTakenDates() ?? among;
  return <AlsoThatDay what={alsoOn(taken, date, t('Event'))} date={date.date} className={className} />;
};
