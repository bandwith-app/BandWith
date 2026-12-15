/**
 * Under a residency's next night in the lists: "(repeat icon) Residency · Blue Note ·
 * Fri & Sat", the two nights after it, and a way into the residency's page.
 * One card for the whole residency; the other nights stay off the list unless
 * one needs attention.
 */
import React from 'react';
import { ChevronRight, Repeat } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { dateName, useT } from '@/lib/i18n';
import { parseLocalDate } from '@/lib/dates';
import { residencyDaysText } from '@/lib/residency';

export interface ResidencyStripProps {
  venue: string;
  /** Upcoming nights of the residency (YYYY-MM-DD), the first being the card above. */
  dates: string[];
  onOpen: () => void;
  className?: string;
}

export const ResidencyStrip: React.FC<ResidencyStripProps> = ({ venue, dates, onOpen, className }) => {
  const t = useT();
  const sorted = [...dates].sort();
  const weekdays = [...new Set(sorted.map((d) => parseLocalDate(d).getDay()))].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const then = sorted.slice(1, 3).map((d) => dateName(parseLocalDate(d), { weekday: 'short', month: 'short', day: 'numeric' }));
  const more = Math.max(0, sorted.length - 3);
  return (
    <button
      type="button"
      onClick={onOpen}
      data-testid="residency-strip"
      className={cn(
        '-mt-2 w-full min-h-[56px] flex items-center gap-3 rounded-[20px] bg-card text-card-foreground px-4 py-3 text-left active:scale-[0.99] transition-transform focus-visible:outline-2 focus-visible:outline-foreground',
        className,
      )}
    >
      <Repeat className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="bw-label-md truncate">{[t('Residency'), venue, residencyDaysText(weekdays)].filter(Boolean).join(' · ')}</span>
        {then.length > 0 && (
          <span className="bw-label-sm text-muted-foreground truncate">
            {t('Then {dates}', { dates: then.join(' · ') })}
            {more > 0 ? ` ${t('+{n} more', { n: more })}` : ''}
          </span>
        )}
      </span>
      <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
};
