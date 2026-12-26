import React from 'react';
import { DotText } from '@/app/components/bw/DotText';
import { FitText } from '@/app/components/bw/FitText';
import { cn } from '@/app/components/ui/utils';
import { dateName, useT } from '@/lib/i18n';
import { parseLocalDate, showsYear } from '@/lib/dates';
import { daysFromToday, relativeDays } from '@/app/components/duo/modes/shared';

/** Everything that says how the day reads: its number in dots, the weekday and month big beside it, how far off it is. */
export const BigDate: React.FC<{
  date?: string | null;
  /** Height of the number, px. */
  size?: number;
  /** "Friday, November 20, 2026", for screen readers. */
  label?: string;
  grid?: boolean;
  /** Over the day and month, which then stand on one line. */
  top?: React.ReactNode;
  /** Under them, instead of how far off it is. */
  under?: React.ReactNode;
  className?: string;
}> = ({ date, size = 124, label, grid = true, top, under, className }) => {
  const t = useT();
  const d = date ? parseLocalDate(date) : null;
  const ok = !!d && !isNaN(d.getTime());
  const when = ok ? relativeDays(daysFromToday(String(date).slice(0, 10))) : null;
  const small = size < 90;
  // Told only when the day and month could be another year's.
  const year = ok && showsYear(d!) ? String(d!.getFullYear()) : '';
  return (
    <div className={cn('flex items-stretch', small ? 'gap-3' : 'gap-4', className)} style={{ '--dot-off': 'color-mix(in srgb, currentColor 10%, transparent)' } as React.CSSProperties}>
      <DotText text={ok ? String(d!.getDate()).padStart(2, '0') : '--'} size={size} showGrid={grid} label={label ?? (ok ? dateName(d!, { weekday: 'long', month: 'long', day: 'numeric' }) : t('Date TBD'))} />
      <div className="flex-1 min-w-0 flex flex-col justify-between gap-1">
        {top}
        <span aria-hidden className={cn('flex', top ? 'gap-2' : 'flex-col')}>
          {[ok ? dateName(d!, { weekday: 'short' }) : t('TBD'), ok ? dateName(d!, { month: 'short' }) : '', top ? year : ''].filter(Boolean).map((x) => (
            top ? <span key={x} className="bw-display !text-[30px] !leading-[0.9]">{x}</span> : <FitText key={x} text={x} sizes={small ? [26, 22, 18] : [44, 36, 28, 22]} maxLines={1} className="bw-display !leading-[0.9]" />
          ))}
        </span>
        {under ?? (when && <span className="bw-label-md">{!top && year ? `${year} · ` : ''}{when}</span>)}
      </div>
    </div>
  );
};
