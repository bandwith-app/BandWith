import React, { useEffect, useState } from 'react';
import { DAY_GRID, dayColumn } from '@/lib/dayColumns';
import { ArrowUpRight, Check, ChevronRight, Clock, Pencil } from '@/app/components/icons';
import { FitText } from '@/app/components/bw/FitText';
import { StepHead } from '@/app/components/strong/NextStep';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { dayMoment, daySteps, withVenueTimes, type DayStep, type DayTime } from '@/lib/gigDaySteps';
import { leaveNow } from '@/lib/leaveBy';
import { durationLabel } from '@/lib/gigDuration';
import { useT } from '@/lib/i18n';
import { spot } from '@/lib/spotlight';

const EDIT = 'w-11 h-11 rounded-full inline-flex items-center justify-center cursor-pointer active:opacity-70';
const TITLE_SIZES = [36, 30, 24] as const;

/**
 * The gig on its day (2.0): the next step big and in how long, the day's
 * times under it, then where it is with the way there. Only times somebody
 * set are here; admins change them and the place with the pencils.
 */
export const GigDayCard: React.FC<{
  date?: string;
  times: { loadIn?: string | null; soundcheck?: string | null; show?: string | null; end?: string | null };
  /** The venue's own, only when somebody wrote them (Day of show). */
  venueTimes?: { doors?: string; curfew?: string };
  /** "5 PM", as everywhere else on the page. */
  formatTime: (time: string) => string;
  /** Personal gigs say Call and Start, a band's gig Load in and Show. */
  personal?: boolean;
  /** Null: no place yet. */
  venue: { name: string; address?: string } | null;
  onDirections: () => void;
  onEditTimes?: () => void;
  onEditVenue?: () => void;
  /** Inside a card already (a sub's gig): no card of its own. */
  bare?: boolean;
  /** Who plays it, with a start of theirs: until this time it is the large one. */
  leave?: { at: Date; step: DayTime; how: string; onOpen: () => void } | null;
  /** The way there is the page's button at the bottom. */
  noDirections?: boolean;
  /** The time its day goes by (gigNow): not the phone's while the gig is still on for its band. */
  clock?: (now: Date) => Date;
}> = ({ date, times, venueTimes, formatTime, personal, venue, onDirections, onEditTimes, onEditVenue, bare, leave, noDirections, clock }) => {
  const t = useT();
  const [phoneNow, setNow] = useState(() => new Date());
  const now = clock ? clock(phoneNow) : phoneNow;
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = window.setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const label: Record<DayTime['key'], string> = {
    doors: t('Doors').toLocaleUpperCase(),
    curfew: t('Curfew').toLocaleUpperCase(),
    loadIn: personal ? t('CALL') : t('LOAD-IN'),
    soundcheck: t('SOUNDCHECK'),
    show: personal ? t('START') : t('SHOW'),
    end: t('END'),
  };
  const steps = daySteps(date, times);
  const listed = withVenueTimes(date, steps, venueTimes ?? {});
  const moment = dayMoment(steps, now);
  // A time stays in one piece: "6:30" and "PM" never on two lines.
  const big = (time: string) => formatTime(time).replace(/ /g, '\u00a0');
  const inTime = (minutes: number) => t('in {time}', { time: durationLabel(minutes, t) });
  /** Large: what the time is, the time, and beside them in how long. The same head as on Home (strong/NextStep). */
  const toLeave = leave ? Math.floor((leave.at.getTime() - now.getTime()) / 60_000) : -1;
  // Gone by and the first time still to come: "Leave now", with what they are late for.
  const late = !!leave && leaveNow(leave, now);
  const leaving = !!leave && (toLeave >= 0 || late);
  const head = late
    ? { says: t('Leave now'), time: leave.step.time, aside: label[leave.step.key] }
    : leaving
    ? { says: t('Leave by'), time: `${String(leave.at.getHours()).padStart(2, '0')}:${String(leave.at.getMinutes()).padStart(2, '0')}`, aside: toLeave > 0 ? inTime(toLeave) : t('Now') }
    : !moment
    ? null
    : moment.kind === 'next'
      ? { says: label[moment.step.key], time: moment.step.time, aside: inTime(moment.minutes) }
      : moment.kind === 'on'
        ? { says: personal ? t('Now') : t('On stage now'), time: (moment.until ?? steps.find((s) => s.key === 'show')!).time, aside: moment.until ? t('Until {time}', { time: formatTime(moment.until.time) }) : '' }
        : { says: moment.step.key === 'end' ? t('Planned end') : label[moment.step.key], time: moment.step.time, aside: '' };
  /** The same in one line of words, for who hears the page. */
  const title = !head
    ? t('No times yet')
    : late
    ? `${head.says}, ${head.aside} ${big(head.time)}`
    : !leaving && moment?.kind === 'on' && moment.until
      ? `${head.says}, ${t('Until {time}', { time: big(moment.until.time) })}`
      : `${head.says} ${big(head.time)}${head.aside ? `, ${head.aside}` : ''}`;
  // A long name or address gets the whole line, with the way there under it.
  const long = !!venue && (venue.name.length > 26 || (venue.address?.length ?? 0) > 44);
  const nextKey = (late || !leaving) && moment?.kind === 'next' ? moment.step.key : null;

  return (
    <section
      {...spot('details')}
      data-spot-around
      data-testid="gig-day-card"
      aria-label={t('Today')}
      className={cn('flex flex-col', !bare && 'bg-card text-card-foreground rounded-[16px]')}
    >
      <div className={cn('pb-2.5 flex flex-col gap-3', !bare && 'px-4 pt-3.5')}>
        {head ? (
          <div className="relative">
            {/* Heard once, as words. */}
            <h2 className="sr-only">{title}</h2>
            <div aria-hidden>
              <StepHead says={head.says} time={formatTime(head.time)} aside={head.aside} />
            </div>
            {onEditTimes && (
              <button type="button" onClick={onEditTimes} aria-label={t('Edit date & times')} title={t('Edit date & times')} className={cn(EDIT, 'absolute bottom-0.5 -right-3')}>
                <Pencil className="w-4 h-4" aria-hidden />
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-1.5">
            <span className="bw-label-sm text-muted-foreground">{t('Today')}</span>
            <FitText as="h2" text={title} sizes={TITLE_SIZES} maxLines={2} wholeWords className="bw-display" />
          </div>
        )}
        {!moment && onEditTimes && (
          <PillButton size="sm" fullWidth={false} variant="outline" className="self-start" icon={<Clock className="w-3.5 h-3.5" />} onClick={onEditTimes} data-testid="ed-set-time">
            {t('Set the time')}
          </PillButton>
        )}
        {leaving && (
          <button type="button" onClick={leave.onOpen} data-testid="leave-how" aria-label={`${leave.how}. ${t('Change how you get there')}`} className="-my-2.5 min-h-11 flex items-center gap-3 text-left cursor-pointer active:opacity-70">
            <span className="flex-1 min-w-0 bw-body-md">{leave.how}</span>
            <ChevronRight className="w-4 h-4 shrink-0" aria-hidden />
          </button>
        )}
        {listed.length > 1 && (
          // The same width each, except a word that needs more ("SOUNDCHECK" on a 360 phone); what doesn't fit whole goes on the next line.
          <ol
            className={cn('gap-x-2 max-[359px]:gap-x-1 gap-y-3', listed.length > 4 ? DAY_GRID : 'flex flex-wrap')}
            style={listed.length > 4 ? ({ '--day-col': `${dayColumn(listed.flatMap((s) => [label[s.key], formatTime(s.time)]))}px` } as React.CSSProperties) : undefined}
          >
            {listed.map((s) => {
              const past = s.at <= now;
              return (
                <li
                  key={s.key}
                  {...(s.key === 'loadIn' || s.key === 'soundcheck' ? spot('details', null, 'load-in / soundcheck') : s.key === 'show' ? spot('details', null, 'time') : {})}
                  aria-current={s.key === nextKey ? 'step' : undefined}
                  className={cn('relative flex-[1_1_0%] min-w-min flex flex-col gap-1 pt-2 border-t-2', s.key === nextKey ? 'border-foreground' : 'border-border', past && 'text-muted-foreground')}
                >
                  <span className="bw-label-xs text-muted-foreground max-[359px]:!tracking-[-0.02em]">{label[s.key]}</span>
                  <span className="bw-label-md whitespace-nowrap">{formatTime(s.time)}</span>
                  {/* On the line, where it takes no room from the time. */}
                  {past && <Check className={cn('absolute -top-[7px] right-0 w-3 h-3', !bare && 'bg-card')} aria-label={t('Done')} />}
                </li>
              );
            })}
          </ol>
        )}
      </div>
      <div {...spot('details', null, 'venue')} data-spot-around className={cn('border-t border-border py-2.5 flex flex-wrap items-center gap-3', !bare && 'mx-4')}>
        {/* The name keeps room for its words; the way there goes under it, on the whole line, when both don't fit. */}
        <span className="flex-[999_1_min(calc(8rem*var(--bw-text-scale,1)),calc(100%-2.5rem))] min-w-0 flex flex-col gap-1">
          <span className="[font-family:var(--font-display)] font-bold text-[19px] leading-[1.1] tracking-[-0.02em] [overflow-wrap:anywhere]">{venue ? venue.name : t('No venue yet')}</span>
          {venue?.address && (
            <span {...spot('details', null, 'address')} className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere] select-text">
              {venue.address}
            </span>
          )}
        </span>
        {onEditVenue && venue && (
          <button
            type="button"
            onClick={onEditVenue}
            aria-label={t('Edit venue')}
            title={t('Edit venue')}
            className={cn(EDIT, '-mx-2 shrink-0')}
          >
            <Pencil className="w-4 h-4" aria-hidden />
          </button>
        )}
        {venue && noDirections ? null : venue ? (
          <PillButton size="md" fullWidth={false} variant="dark" className={cn('grow shrink-0 min-h-11', long && 'basis-full')} onClick={onDirections}>
            {t('Directions')}
            <ArrowUpRight className="w-4 h-4" aria-hidden />
          </PillButton>
        ) : onEditVenue ? (
          <PillButton size="md" fullWidth={false} variant="dark" className="grow shrink-0 min-h-11" onClick={onEditVenue}>
            {t('Add a venue')}
          </PillButton>
        ) : null}
      </div>
    </section>
  );
};
