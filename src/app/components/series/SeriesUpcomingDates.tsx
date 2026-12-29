/**
 * The dates of a repeating event, on its page (owner request Dec 15): the
 * Calendar shows the series once, so its page lists what is coming. The next
 * 8, then Show more. Each date opens on its own; managers can move or cancel
 * one date alone, or edit the whole series.
 *
 * Kind-agnostic, like SeriesCard: rehearsals now, resident gigs later.
 */
import { clockLabel } from '@/lib/clock';
import React, { useState } from 'react';
import { Calendar, ChevronRight, MoreHorizontal, Pencil, XCircle } from '@/app/components/icons';
import { t } from '@/lib/i18n';
import { ActionSheet } from '@/app/components/bw/Sheets';
import { seriesDayLabel } from './SeriesCard';
import type { MovedNight } from '@/lib/series';
import { cn } from '@/app/components/ui/utils';

const PAGE = 8;

export interface SeriesUpcomingDatesProps {
  /** The series' dates from today on (YYYY-MM-DD), soonest first. */
  dates: string[];
  /** Dates with a gig of their own that day (a new time, third walk Q1): its time, and it opens that gig. */
  own?: Record<string, { eventId: string; time?: string; endTime?: string }>;
  /** Its nights moved to another day, each beside the series' own dates (that day can be one of them too). */
  moved?: MovedNight[];
  onOpenOwn?: (eventId: string) => void;
  /** A night of its own that isn't mine to open reads as a plain line. */
  mayOpenOwn?: (eventId: string) => boolean;
  /** Those I can't make, in for the others (355). */
  cant?: readonly string[];
  /** The date this page is open on, marked in the list. */
  currentDate?: string;
  /** "7 PM–10 PM". */
  timeLabel?: string;
  /** Who manages the series: move / cancel a date, edit the whole series. */
  canManage: boolean;
  onOpenDate: (date: string) => void;
  onMoveDate?: (date: string) => void;
  onCancelDate?: (date: string) => void;
  onEditSeries?: () => void;
  /** The same two for a date with a night of its own: they act on that night. */
  onMoveNight?: (eventId: string) => void;
  onCancelNight?: (eventId: string) => void;
  className?: string;
}

export const SeriesUpcomingDates: React.FC<SeriesUpcomingDatesProps> = ({
  dates: series,
  own = {},
  moved = [],
  onOpenOwn,
  mayOpenOwn,
  cant,
  currentDate,
  timeLabel,
  canManage,
  onOpenDate,
  onMoveDate,
  onCancelDate,
  onEditSeries,
  onMoveNight,
  onCancelNight,
  className,
}) => {
  const [shown, setShown] = useState(PAGE);
  type Row = { day: string; night?: { eventId: string; time?: string; endTime?: string; from?: string } };
  const [menuFor, setMenuFor] = useState<Row | null>(null);
  const close = () => setMenuFor(null);
  const moveIt = menuFor?.night ? onMoveNight && (() => onMoveNight(menuFor.night!.eventId)) : onMoveDate && menuFor ? () => onMoveDate(menuFor.day) : undefined;
  const cancelIt = menuFor?.night ? onCancelNight && (() => onCancelNight(menuFor.night!.eventId)) : onCancelDate && menuFor ? () => onCancelDate(menuFor.day) : undefined;
  const dates: Row[] = [
    ...[...new Set([...series, ...Object.keys(own)])].map((day): Row => ({ day, night: own[day] })),
    // One on a canceled date of the series is that day's own night already.
    ...moved.filter((m) => own[m.date]?.eventId !== m.eventId).map((m): Row => ({ day: m.date, night: m })),
  ].sort((a, b) => a.day.localeCompare(b.day));
  if (!dates.length) return null;
  const list = dates.slice(0, shown);
  return (
    <section data-testid="series-upcoming-dates" className={cn('flex flex-col gap-3', className)} aria-labelledby="series-upcoming-title">
      <h2 id="series-upcoming-title" className="bw-label-sm">{t('UPCOMING DATES')}</h2>
      <ul className="flex flex-col divide-y divide-border rounded-[16px] border border-border">
        {list.map(({ day, night }) => {
          const label = seriesDayLabel(day);
          const here = !night?.from && day === currentDate;
          const time = night?.time ? [night.time, night.endTime].filter((x): x is string => !!x).map((x) => clockLabel(x)).join('–') : timeLabel;
          const from = night?.from ?? moved.find((m) => m.eventId === night?.eventId)?.from;
          const out = !night && !!cant?.includes(day) ? t("You can't make it") : '';
          const plain = !!night && !!mayOpenOwn && !mayOpenOwn(night.eventId);
          const Line = plain ? 'div' : 'button';
          return (
            <li key={night?.eventId ?? day} className="flex items-center gap-1 min-h-12">
              <Line
                className={cn('flex-1 min-w-0 flex items-center gap-3 px-4 py-3 text-left', !plain && 'cursor-pointer')}
                {...(plain
                  ? {}
                  : {
                      type: 'button' as const,
                      'aria-current': here ? ('date' as const) : undefined,
                      'aria-label': [here ? t('{date}, open now', { date: label }) : t('Open {date}', { date: label }), out].filter(Boolean).join(', '),
                      onClick: () => !here && (night ? onOpenOwn?.(night.eventId) : onOpenDate(day)),
                    })}
              >
                {/* The whole time, always: under the date when both don't fit. */}
                <span className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3">
                  <span className={cn('bw-body-sm whitespace-nowrap', here && 'font-semibold')}>{label}</span>
                  {time && <span className="bw-label-xs text-muted-foreground whitespace-nowrap">{time}</span>}
                  {out && <span className="bw-label-xs">{out}</span>}
                  {from && <span className="bw-label-xs text-muted-foreground whitespace-nowrap">{t('Moved from {date}', { date: seriesDayLabel(from) })}</span>}
                </span>
                {here ? (
                  <span className="shrink-0 bw-label-xs text-muted-foreground whitespace-nowrap">{t('OPEN NOW')}</span>
                ) : (
                  !plain && <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
                )}
              </Line>
              {canManage && !plain && (night ? onMoveNight || onCancelNight : onMoveDate || onCancelDate) && (
                <button
                  type="button"
                  className="relative w-10 h-10 mr-1 rounded-full flex items-center justify-center shrink-0 cursor-pointer hover:bg-muted after:absolute after:-inset-1 after:content-['']"
                  aria-label={t('Options for {date}', { date: label })}
                  onClick={() => setMenuFor({ day, night })}
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex items-center justify-between gap-3 flex-wrap">
        {dates.length > shown ? (
          <button type="button" className="bw-label-sm underline underline-offset-4 cursor-pointer min-h-11" onClick={() => setShown((n) => n + PAGE)}>
            {t('SHOW MORE')}
          </button>
        ) : (
          <span />
        )}
        {canManage && onEditSeries && (
          <button type="button" className="bw-label-sm inline-flex items-center gap-1.5 underline underline-offset-4 cursor-pointer min-h-11" onClick={onEditSeries}>
            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            {t('EDIT THE WHOLE SERIES')}
          </button>
        )}
      </div>
      <ActionSheet
        open={!!menuFor}
        onClose={close}
        overline={menuFor ? seriesDayLabel(menuFor.day) : undefined}
        title={t('Only this date')}
        zIndex={120}
        actions={[
          ...(moveIt
            ? [{ key: 'move', label: t('Move this date'), icon: <Calendar />, onSelect: () => { close(); moveIt(); } }]
            : []),
          ...(cancelIt
            ? [{ key: 'cancel', label: t('Cancel this date'), icon: <XCircle />, danger: true, onSelect: () => { close(); cancelIt(); } }]
            : []),
        ]}
      >
        <p className="bw-body-md text-sheet-foreground/80 mb-4">{t('The other dates stay as they are.')}</p>
      </ActionSheet>
    </section>
  );
};
