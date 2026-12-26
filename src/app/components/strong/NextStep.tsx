import React, { useEffect, useState } from 'react';
import { Check } from '@/app/components/icons';
import { DotText } from '@/app/components/bw/DotText';
import { FitText } from '@/app/components/bw/FitText';
import { cn } from '@/app/components/ui/utils';
import { timeTileParts } from '@/app/components/event/format';
import { clockLabel } from '@/lib/clock';
import { durationLabel } from '@/lib/gigDuration';
import { dayMoment, type DayStep } from '@/lib/gigDaySteps';
import { useT } from '@/lib/i18n';

/** A time of the day, large: its digits in dots, beside them what it is and in how long. */
export const StepHead: React.FC<{ says: string; time: string; aside?: string; size?: number }> = ({ says, time, aside, size = 66 }) => {
  const [digits, suffix] = timeTileParts(time);
  return (
    <span className="flex items-stretch gap-3.5">
      <DotText text={digits} size={size} label={`${says} ${time}`} />
      <span className="flex-1 min-w-0 flex flex-col justify-between">
        <FitText aria-hidden as="span" text={says} sizes={[28, 24, 20, 17, 14]} maxLines={2} wholeWords className="bw-display !leading-[0.95]" />
        <span className="flex flex-wrap items-baseline gap-x-2 bw-label-md">
          {suffix && <span aria-hidden>{suffix}</span>}
          {aside && <span className="whitespace-nowrap">{aside}</span>}
        </span>
      </span>
    </span>
  );
};

/**
 * The day of an event, on Home: the time that comes next in large dots and in
 * how long, then the day's times in order with the ones gone by. Only times
 * somebody set.
 */
export const NextStep: React.FC<{ steps: DayStep[]; rehearsal?: boolean; personal?: boolean }> = ({ steps, rehearsal, personal }) => {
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
  const moment = dayMoment(steps, now);
  if (!moment) return null;
  const label: Record<DayStep['key'], string> = {
    loadIn: personal ? t('CALL') : t('Load-in'),
    soundcheck: t('Soundcheck'),
    show: rehearsal || personal ? t('Start') : t('Show'),
    end: t('End'),
  };
  const big = moment.kind === 'on' ? moment.until ?? steps.find((s) => s.key === 'show')! : moment.step;
  const says = moment.kind === 'next' ? label[big.key] : moment.kind === 'on' ? t('On stage now') : label[big.key];
  const aside = moment.kind === 'next' ? t('in {time}', { time: durationLabel(moment.minutes, t) }) : moment.kind === 'on' && moment.until ? t('Until {time}', { time: clockLabel(moment.until.time) }) : '';
  return (
    <span className="flex flex-col gap-3">
      <StepHead says={says} time={clockLabel(big.time) || ''} aside={aside} />
      {steps.length > 1 && (
        <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
          {steps.map((s) => {
            const past = s.at <= now;
            const next = moment.kind === 'next' && s.key === moment.step.key;
            return (
              <li key={s.key} aria-current={next ? 'step' : undefined} className={cn('flex flex-col gap-1 pt-1.5 border-t-[3px] min-w-0', past || next ? 'border-current' : 'border-[color:color-mix(in_srgb,currentColor_25%,transparent)]')}>
                <span className="bw-label-xs truncate">{label[s.key]}</span>
                <span className="bw-label-sm inline-flex items-center gap-1 whitespace-nowrap">
                  {clockLabel(s.time)}
                  {past && <Check className="w-3 h-3 shrink-0" aria-label={t('Done')} />}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </span>
  );
};
