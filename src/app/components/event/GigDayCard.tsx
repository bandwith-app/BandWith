import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Check, Clock, Pencil } from '@/app/components/icons';
import { StepHead } from '@/app/components/strong/NextStep';
import { FitText } from '@/app/components/bw/FitText';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { dayMoment, daySteps, type DayStep } from '@/lib/gigDaySteps';
import { durationLabel } from '@/lib/gigDuration';
import { useT } from '@/lib/i18n';
import { spot } from '@/lib/spotlight';

const EDIT = 'w-11 h-11 rounded-full inline-flex items-center justify-center cursor-pointer text-muted-foreground active:opacity-70';
const TITLE_SIZES = [36, 30, 24] as const;

/**
 * The gig on its day (2.0): the next step big and in how long, the day's
 * times under it, then where it is with the way there. Only times somebody
 * set are here; admins change them and the place with the pencils.
 */
export const GigDayCard: React.FC<{
  date?: string;
  times: { loadIn?: string | null; soundcheck?: string | null; show?: string | null; end?: string | null };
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
  /** strong_look: the time that comes next in large dots. */
  strong?: boolean;
}> = ({ date, times, formatTime, personal, venue, onDirections, onEditTimes, onEditVenue, bare, strong }) => {
  const t = useT();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const tick = () => setNow(new Date());
    const id = window.setInterval(tick, 30_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const label: Record<DayStep['key'], string> = {
    loadIn: personal ? t('CALL') : t('LOAD-IN'),
    soundcheck: t('SOUNDCHECK'),
    show: personal ? t('START') : t('SHOW'),
    end: t('END'),
  };
  const steps = daySteps(date, times);
  const moment = dayMoment(steps, now);
  const inTime = (minutes: number) => t('in {time}', { time: durationLabel(minutes, t) });
  const overline = !moment
    ? t('Today')
    : moment.kind === 'next'
      ? `${t('Next step')} · ${inTime(moment.minutes)}`
      : moment.kind === 'on'
        ? t('On stage now')
        : t('Today');
  const title = !moment
    ? t('No times yet')
    : moment.kind === 'next'
      ? `${label[moment.step.key]} ${formatTime(moment.step.time)}`
      : moment.kind === 'on'
        ? moment.until
          ? t('Until {time}', { time: formatTime(moment.until.time) })
          : `${label.show} ${formatTime(steps.find((s) => s.key === 'show')!.time)}`
        : t('Ended at {time}', { time: formatTime(moment.step.time) });
  // A long name or address gets the whole line, with the way there under it.
  const long = !!venue && (venue.name.length > 26 || (venue.address?.length ?? 0) > 44);
  const nextKey = moment?.kind === 'next' ? moment.step.key : null;

  return (
    <section
      {...spot('details')}
      data-spot-around
      data-testid="gig-day-card"
      aria-label={t('Today')}
      className={cn('flex flex-col', !bare && 'bg-card text-card-foreground rounded-[16px]')}
    >
      <div className={cn('pb-3 flex flex-col gap-3', !bare && 'px-4 pt-4')}>
        <div className="relative flex flex-col gap-1.5">
          {strong && moment?.kind === 'next' ? (
            <h2 className="pr-8">
              <StepHead says={label[moment.step.key]} time={formatTime(moment.step.time)} aside={inTime(moment.minutes)} />
            </h2>
          ) : (
            <>
              <span className="bw-label-sm text-muted-foreground pr-10">{overline}</span>
              <FitText as="h2" text={title} sizes={TITLE_SIZES} maxLines={2} wholeWords className="bw-display" />
            </>
          )}
          {onEditTimes && moment && (
            <button type="button" onClick={onEditTimes} aria-label={t('Edit date & times')} title={t('Edit date & times')} className={cn(EDIT, 'absolute -top-3.5 -right-3')}>
              <Pencil className="w-4 h-4" aria-hidden />
            </button>
          )}
        </div>
        {!moment && onEditTimes && (
          <PillButton size="sm" fullWidth={false} variant="outline" className="self-start" icon={<Clock className="w-3.5 h-3.5" />} onClick={onEditTimes} data-testid="ed-set-time">
            {t('Set the time')}
          </PillButton>
        )}
        {steps.length > 1 && (
          <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
            {steps.map((s) => {
              const past = s.at <= now;
              return (
                <li
                  key={s.key}
                  {...(s.key === 'loadIn' || s.key === 'soundcheck' ? spot('details', null, 'load-in / soundcheck') : s.key === 'show' ? spot('details', null, 'time') : {})}
                  aria-current={s.key === nextKey ? 'step' : undefined}
                  className={cn('flex flex-col gap-1 pt-2 border-t-2 min-w-0', s.key === nextKey ? 'border-foreground' : 'border-border', past && 'text-muted-foreground')}
                >
                  <span className="bw-label-xs text-muted-foreground [overflow-wrap:anywhere]">{label[s.key]}</span>
                  <span className="bw-label-md inline-flex items-center gap-1 whitespace-nowrap">
                    {formatTime(s.time)}
                    {past && <Check className="w-3 h-3 shrink-0" aria-label={t('Done')} />}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </div>
      <div {...spot('details', null, 'venue')} data-spot-around className={cn('border-t border-border py-3 flex items-center gap-3', long && 'flex-wrap', !bare && 'mx-4')}>
        <span className="flex-1 min-w-0 flex flex-col gap-1">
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
        {venue ? (
          <PillButton size="md" fullWidth={false} variant="dark" className={cn('shrink-0 min-h-11', long && 'basis-full')} onClick={onDirections}>
            {t('Directions')}
            <ArrowUpRight className="w-4 h-4" aria-hidden />
          </PillButton>
        ) : onEditVenue ? (
          <PillButton size="md" fullWidth={false} variant="dark" className="shrink-0 min-h-11" onClick={onEditVenue}>
            {t('Add a venue')}
          </PillButton>
        ) : null}
      </div>
    </section>
  );
};
