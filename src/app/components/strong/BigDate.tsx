import React from 'react';
import { DotText } from '@/app/components/bw/DotText';
import { FitText } from '@/app/components/bw/FitText';
import { cn } from '@/app/components/ui/utils';
import { dateName, useT } from '@/lib/i18n';
import { parseLocalDate, showsYear } from '@/lib/dates';
import { daysFromToday, relativeDays } from '@/app/components/duo/modes/shared';

/** The words end where the number does: the line's own room over and under capital letters, taken away; the second keeps its own, or at the phone's largest text the two touch. */
const WORD = 'bw-display !leading-[0.9] [margin-block:-0.09em_-0.1em] [&:nth-child(2)]:mt-[0.04em]';

/** Everything that says how the day reads: its number in dots, the weekday over the month beside it, as tall as it, and how far off it is. */
export const BigDate: React.FC<{
  date?: string | null;
  /** Height of the number, px. */
  size?: number;
  /** "Friday, November 20, 2026", for screen readers. */
  label?: string;
  /** Only the weekday and the month beside it: how far off it is, is said elsewhere or not at all. */
  plain?: boolean;
  className?: string;
}> = ({ date, size = 124, label, plain, className }) => {
  const t = useT();
  const d = date ? parseLocalDate(date) : null;
  const ok = !!d && !isNaN(d.getTime());
  const when = ok ? relativeDays(daysFromToday(String(date).slice(0, 10))) : null;
  const sizes = plain ? [32, 28, 24, 20] : size < 90 ? [30, 26, 22, 18] : [44, 36, 28, 22];
  // Told only when the day and month could be another year's.
  const year = ok && showsYear(d!) ? String(d!.getFullYear()) : '';
  const month = ok ? dateName(d!, { month: 'short' }) : '';
  return (
    <div data-big-date className={cn('flex items-stretch', size < 90 ? 'gap-4' : 'gap-5', className)} style={{ '--dot-off': 'color-mix(in srgb, currentColor 10%, transparent)' } as React.CSSProperties}>
      <DotText text={ok ? String(d!.getDate()).padStart(2, '0') : '--'} size={size} air={2} showGrid label={label ?? (ok ? dateName(d!, { weekday: 'long', month: 'long', day: 'numeric' }) : t('Date TBD'))} />
      <div className="flex-1 min-w-0 flex flex-col justify-between gap-1">
        {[ok ? dateName(d!, { weekday: 'short' }) : t('TBD'), plain && year ? `${month} ${year}` : month].filter(Boolean).map((x) => (
          <FitText key={x} data-big-word aria-hidden text={x} sizes={sizes} maxLines={1} className={WORD} style={{ '--big-word': `${plain && year ? sizes[2] : sizes[0]}px` } as React.CSSProperties} />
        ))}
        {!plain && when && <span className="bw-label-md !leading-none">{year ? `${year} · ` : ''}{when}</span>}
      </div>
    </div>
  );
};
