import React from 'react';
import { DotText } from '@/app/components/bw/DotText';
import { useWordFit } from '@/app/components/bw/useWordFit';
import { cn } from '@/app/components/ui/utils';
import { dateName, useT } from '@/lib/i18n';
import { parseLocalDate, showsYear } from '@/lib/dates';
import { daysFromToday, relativeDays } from '@/app/components/duo/modes/shared';
import { gigNow } from '@/lib/gigTiming';

/** The words end where the number does: the line's own room over and under capital letters, taken away; the second keeps its own, or at the phone's largest text the two touch. */
const WORD = '!leading-[0.9] [margin-block:-0.09em_-0.1em] [&:nth-child(2)]:mt-[0.04em]';

/** Everything that says how the day reads: its number in dots, the weekday over the month beside it, as tall as it, and how far off it is. */
export const BigDate: React.FC<{
  date?: string | null;
  /** Height of the number, px. */
  size?: number;
  /** "Friday, November 20, 2026", for screen readers. */
  label?: string;
  /** Only the weekday and the month beside it: how far off it is, is said elsewhere or not at all. */
  plain?: boolean;
  /** A gig's own times and band: how far off it is goes by its clock (gigNow). */
  of?: { start?: string | null; end?: string | null; band?: string | null };
  className?: string;
}> = ({ date, size = 124, label, plain, of, className }) => {
  const t = useT();
  const d = date ? parseLocalDate(date) : null;
  const ok = !!d && !isNaN(d.getTime());
  const day = String(date ?? '').slice(0, 10);
  const when = ok ? relativeDays(daysFromToday(day, of ? gigNow({ ...of, date: day }) : undefined)) : null;
  const sizes = plain ? [32, 28, 24, 20] : size < 90 ? [30, 26, 22, 18] : [44, 36, 28, 22];
  // Told only when the day and month could be another year's.
  const year = ok && showsYear(d!) ? String(d!.getFullYear()) : '';
  // The weekday and the month are one title: one size for both, the one at which the longer of the two is whole.
  const words = React.useRef<HTMLDivElement>(null);
  const fitted = useWordFit(words, sizes, '--big-word') ?? sizes[0];
  const month = ok ? dateName(d!, { month: 'short' }) : '';
  return (
    <div data-big-date data-one-row className={cn('flex items-stretch', size < 90 ? 'gap-4' : 'gap-5', className)} style={{ '--dot-off': 'color-mix(in srgb, currentColor 10%, transparent)' } as React.CSSProperties}>
      <DotText text={ok ? String(d!.getDate()).padStart(2, '0') : '--'} size={size} air={2} showGrid label={label ?? (ok ? dateName(d!, { weekday: 'long', month: 'long', day: 'numeric' }) : t('Date TBD'))} />
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div
          ref={words}
          data-big-words
          aria-hidden
          className="bw-display [font-size:var(--big-word)] [overflow-wrap:anywhere] grow min-w-0 flex flex-col justify-between gap-1"
          style={{ '--big-word': `${fitted}px` } as React.CSSProperties}
        >
          {[ok ? dateName(d!, { weekday: 'short' }) : t('TBD'), plain && year ? `${month}\u00a0${year}` : month].filter(Boolean).map((x, i) => (
            <span key={i} data-big-word className={WORD}>{x}</span>
          ))}
        </div>
        {/* As much air over it as between the two words. */}
        {!plain && when && <span className="grow flex items-end bw-label-md !leading-none"><span>{year ? `${year} · ` : ''}{when}</span></span>}
      </div>
    </div>
  );
};
