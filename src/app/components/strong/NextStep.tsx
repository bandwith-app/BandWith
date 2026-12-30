import React, { useEffect, useState } from 'react';
import { MetaLine } from '@/app/components/ui/MetaLine';
import { DotText } from '@/app/components/bw/DotText';
import { FitText } from '@/app/components/bw/FitText';
import { timeTileParts } from '@/app/components/event/format';
import { clockLabel, clockRange } from '@/lib/clock';
import { durationLabel } from '@/lib/gigDuration';
import { dayMoment, type DayStep } from '@/lib/gigDaySteps';
import { useT } from '@/lib/i18n';

/**
 * A time of the day, large: what it is and in how long on one line, under it
 * the digits in dots with their AM or PM. Read out once, as words.
 */
export const StepHead: React.FC<{ says: string; time: string; aside?: string; size?: number }> = ({ says, time, aside, size = 48 }) => {
  const [digits, suffix] = timeTileParts(time);
  return (
    <span className="flex flex-col gap-3">
      {/* "In 1 h 8 min" goes under when the step's name wouldn't be whole beside it (the phone's text enlarged). */}
      <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <FitText as="span" text={says} sizes={[26, 22, 19, 16]} maxLines={1} className="grow shrink min-w-0 bw-display" style={{ flexBasis: `min(100%, calc(${Math.round(says.length * 10.4)}px * var(--bw-text-scale, 1)))` }} />
        {aside && <span className="shrink-0 bw-label-md whitespace-nowrap">{aside}</span>}
      </span>
      <span className="flex items-end gap-2">
        <DotText text={digits} size={size} air={2} label={time} />
        {suffix && <span aria-hidden className="bw-display !text-[20px] !leading-none">{suffix}</span>}
      </span>
    </span>
  );
};

/**
 * The day of an event, on Home: the time that comes next in large dots and in
 * how long, then what comes after it. Only times
 * somebody set.
 */
export const NextStep: React.FC<{ steps: DayStep[]; rehearsal?: boolean; personal?: boolean; /** The time its day goes by (gigNow). */ clock?: (now: Date) => Date }> = ({ steps, rehearsal, personal, clock }) => {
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
  const moment = dayMoment(steps, clock ? clock(now) : now);
  if (!moment) return null;
  const label: Record<DayStep['key'], string> = {
    loadIn: personal ? t('CALL') : t('Load-in'),
    soundcheck: t('Soundcheck'),
    show: rehearsal || personal ? t('Start') : t('Show'),
    end: t('End'),
  };
  const big = moment.kind === 'on' ? moment.until ?? steps.find((s) => s.key === 'show')! : moment.step;
  const says = moment.kind === 'next' ? label[big.key] : moment.kind === 'on' ? (rehearsal ? t('Rehearsing') : personal ? t('Now') : t('On stage now')) : big.key === 'end' ? t('Planned end') : label[big.key];
  const aside = moment.kind === 'next' ? t('in {time}', { time: durationLabel(moment.minutes, t) }) : moment.kind === 'on' && moment.until ? t('Until {time}', { time: clockLabel(moment.until.time) }) : '';
  // What is still to come after it, the end with the show it closes.
  const after = steps.filter((x) => x.at > big.at);
  const rest = after
    .filter((x) => x.key !== 'end' || !after.some((y) => y.key === 'show'))
    .map((x) => {
      const end = x.key === 'show' ? after.find((y) => y.key === 'end') : undefined;
      return `${label[x.key]} ${clockRange(x.time, end?.time)}`;
    })
    .join(' · ');
  return (
    <span className="flex flex-col gap-3">
      <StepHead says={says} time={clockLabel(big.time) || ''} aside={aside} />
      {rest && <MetaLine text={rest} className="bw-label-sm" />}
    </span>
  );
};
