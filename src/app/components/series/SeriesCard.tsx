/**
 * One card for a repeating event (owner request Dec 15): a weekly rehearsal
 * with no end showed 24 identical cards. The series is one card: its cadence
 * (repeat icon, "EVERY TUESDAY · 8 PM–10 PM · Studio X"), the next date big and the two
 * after it small. A date moved or cancelled has its own card
 * (SeriesExceptionCard), so it is never lost in the series.
 *
 * Kind-agnostic: the same card serves rehearsals and, later, resident gigs.
 */
import React from 'react';
import { ArrowUpRight, Repeat } from '@/app/components/icons';
import { t, dateName } from '@/lib/i18n';
import { EventMark, type EventKind } from '@/app/components/bw';
import { FIT, FitText } from '@/app/components/bw/FitText';
import { cn } from '@/app/components/ui/utils';

const toDate = (ymd: string) => new Date(`${ymd.slice(0, 10)}T12:00:00`);
/** "Tue, Dec 22" in the app's language. */
export const seriesDayLabel = (ymd: string) => dateName(toDate(ymd), { weekday: 'short', month: 'short', day: 'numeric' });
/** "Dec 29" in the app's language. */
const shortDay = (ymd: string) => dateName(toDate(ymd), { month: 'short', day: 'numeric' });

export interface SeriesCardProps {
  /** For the color and the mark: 'rehearsal', 'gig'… */
  kind: EventKind;
  /** "REHEARSAL", "GIG". */
  typeLabel: string;
  title: string;
  /** "EVERY TUESDAY", "EVERY OTHER FRIDAY", "MONTHLY". */
  cadenceLabel: string;
  /** "8 PM–10 PM". */
  timeLabel?: string;
  /**
   * The next date's own time, shown under it: a residency's nights can each start at their own
   * time, so one time for all of them would be wrong (sim gate 12-18 #3).
   */
  nextTimeLabel?: string;
  place?: string;
  /** The next dates (YYYY-MM-DD), soonest first: the first is shown big. */
  nextDates: string[];
  /** A chip after the cadence, e.g. the band's name when there are several. */
  extraChip?: React.ReactNode;
  selected?: boolean;
  /** DOM id of the card (its text names the button). */
  domId?: string;
  onOpen: () => void;
}

export const SeriesCard: React.FC<SeriesCardProps> = ({
  kind,
  typeLabel,
  title,
  cadenceLabel,
  timeLabel,
  nextTimeLabel,
  place,
  nextDates,
  extraChip,
  selected,
  domId,
  onOpen,
}) => {
  const fg = `var(--accent-${kind}-fg)`;
  const chipBg = `color-mix(in srgb, ${fg} 12%, transparent)`;
  const [next, ...later] = nextDates;
  const meta = [timeLabel, place].filter(Boolean).join(' · ');
  return (
    <div
      id={domId}
      data-testid="series-card"
      className="relative flex flex-col gap-4 rounded-[24px] p-5 cursor-pointer active:scale-[0.99] transition-transform"
      style={{
        backgroundColor: `var(--accent-${kind})`,
        color: fg,
        ...(selected ? { outline: '2px solid var(--color-foreground)', outlineOffset: 3 } : null),
      }}
      onClick={onOpen}
    >
      <button
        type="button"
        className="absolute inset-0 rounded-[24px] cursor-pointer"
        aria-labelledby={domId}
        aria-current={selected ? 'true' : undefined}
      />
      <div className="flex items-start gap-2">
        <div className="flex-1 min-w-0 flex flex-col gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <EventMark kind={kind} size={20} bare />
            <span className="bw-label-xs h-4 px-1.5 rounded-full inline-flex items-center">{typeLabel}</span>
            <span className="bw-label-xs h-4 px-1.5 rounded-full inline-flex items-center gap-1" style={{ backgroundColor: chipBg }}>
              <Repeat className="w-2.5 h-2.5" aria-hidden="true" />
              {cadenceLabel}
            </span>
            {extraChip}
          </div>
          <FitText as="h3" text={title} sizes={FIT.h1} maxLines={2} className="bw-h1" />
          {meta && <span className="bw-label-md truncate">{meta}</span>}
        </div>
        <span className="w-8 h-8 rounded-full bg-surface-inverse text-surface-inverse-foreground flex items-center justify-center shrink-0" aria-hidden="true">
          <ArrowUpRight className="w-[18px] h-[18px]" />
        </span>
      </div>
      {next && (
        <div className="flex items-end justify-between gap-3 flex-wrap">
          <div className="flex flex-col gap-1 min-w-0">
            <span className="bw-label-xs opacity-85">{t('NEXT')}</span>
            <span className="bw-h2 whitespace-nowrap">{seriesDayLabel(next)}</span>
            {nextTimeLabel && <span className="bw-label-md whitespace-nowrap" data-testid="series-next-time">{nextTimeLabel}</span>}
          </div>
          {later.length > 0 && (
            <span className={cn('bw-label-xs h-5 px-2 rounded-[4px] inline-flex items-center whitespace-nowrap')} style={{ backgroundColor: chipBg }}>
              {t('then {dates}', { dates: later.map(shortDay).join(', ') })}
            </span>
          )}
        </div>
      )}
    </div>
  );
};

export interface SeriesExceptionCardProps {
  kind: EventKind;
  /** 'cancelled': the date is off; 'moved': it went to another day. */
  exception: 'cancelled' | 'moved';
  title: string;
  /** The date shown (the cancelled one, or the new one). */
  date: string;
  /** Moved: the series date it came from. */
  fromDate?: string;
  timeLabel?: string;
  domId?: string;
  /** None: plain information (a night moved to one I'm not on). */
  onOpen?: () => void;
}

/** A date of a series that is not like the others: cancelled, or moved. */
export const SeriesExceptionCard: React.FC<SeriesExceptionCardProps> = ({ kind, exception, title, date, fromDate, timeLabel, domId, onOpen }) => {
  const head = exception === 'cancelled' ? t('DATE CANCELED') : t('MOVED TO {date}', { date: seriesDayLabel(date).toUpperCase() });
  const sub =
    exception === 'cancelled'
      ? seriesDayLabel(date)
      : [fromDate ? t('instead of {date}', { date: seriesDayLabel(fromDate) }) : null, timeLabel].filter(Boolean).join(' · ');
  return (
    <div
      id={domId}
      data-testid={`series-${exception}`}
      className={cn('relative flex items-center gap-3 rounded-[20px] p-4 border-2 border-dashed', onOpen && 'cursor-pointer')}
      style={{ borderColor: `var(--accent-${kind})` }}
      onClick={onOpen}
    >
      {onOpen && <button type="button" className="absolute inset-0 rounded-[20px] cursor-pointer" aria-labelledby={domId} />}
      <EventMark kind={kind} size={20} />
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className={cn('bw-label-xs', exception === 'cancelled' ? 'text-destructive' : 'text-muted-foreground')}>{head}</span>
        <span className={cn('bw-body-md truncate', exception === 'cancelled' && 'line-through text-muted-foreground')}>{title}</span>
        <span className="bw-label-xs text-muted-foreground">
          {sub}
        </span>
      </div>
    </div>
  );
};
