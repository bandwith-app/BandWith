import React from 'react';
import { ChevronRight, Repeat } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT, dateName } from '@/lib/i18n';
import { parseLocalDate } from '@/lib/dates';
import type { EventKind } from '@/app/components/bw/EventMark';
import { longestWord } from '@/lib/textScale';
import { MetaLine } from '@/app/components/ui/MetaLine';
import { ROW_TITLE } from './HomeLabel';
import { BandDot } from '@/app/components/bw/BandDot';
import type { BandMark } from '@/lib/bandColor';

/**
 * Part U · Home A rev 2: "Coming up", the events after Next up as compact
 * rows: weekday + day, the event's colour bar, title, a mono line, chevron.
 * Every list of dates that is not the Calendar uses it (Coming up, Drafts, Past events).
 */
export interface ComingUpItem {
  key: string;
  kind: EventKind | 'personal';
  title: string;
  meta?: string;
  /** Right-hand value (fee, time). */
  value?: string;
  date?: string;
  onOpen: () => void;
  /** People in several bands: whose event it is. */
  band?: BandMark;
  /** Not the band of this page: its name is written, not only its dot. */
  nameBand?: boolean;
  /** 250: a night of a residency (the repeat icon before the line). */
  repeat?: boolean;
  /** One more fact on its own line ("● Client paid"). */
  note?: React.ReactNode;
  /** Open beside the list. */
  open?: boolean;
}

const BAR: Record<string, string> = {
  gig: 'bg-accent-gig',
  rehearsal: 'bg-accent-rehearsal',
  quote: 'bg-accent-quote',
  personal: 'bg-accent-personal',
  past: 'bg-accent-past',
};

export const ComingUpList: React.FC<{
  items: ComingUpItem[];
  className?: string;
  /** Bands are mixed on this page: the name is written beside its mark. */
  bandNames?: boolean;
  'data-testid'?: string;
}> = ({ items, className, bandNames, 'data-testid': testId = 'coming-up' }) => {
  const t = useT();
  return (
    <ul className={cn('@container rounded-[24px] bg-card text-card-foreground overflow-hidden divide-y divide-border', className)} data-testid={testId}>
      {items.map((it) => {
        const d = it.date ? parseLocalDate(it.date) : null;
        const named = bandNames || it.nameBand;
        const ok = !!d && !isNaN(d.getTime());
        return (
          <li key={it.key} className={it.open ? 'bw-row-open' : undefined} data-coming-up-row data-date={it.date ? String(it.date).slice(0, 10) : undefined}>
            <button
              type="button"
              onClick={it.onOpen}
              aria-current={it.open ? 'true' : undefined}
              className="w-full min-h-[72px] flex items-center gap-4 @max-[300px]:gap-2.5 px-4 py-3 text-left transition-transform active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-foreground"
            >
              <span data-part="date" className="w-10 shrink-0 flex flex-col items-center leading-none">
                <span className="bw-label-xs text-muted-foreground">{ok ? dateName(d!, { weekday: 'short' }) : t('TBD')}</span>
                <span className="[font-family:var(--font-display)] font-bold text-[26px] leading-none tabular-nums">{ok ? String(d!.getDate()).padStart(2, '0') : '–'}</span>
              </span>
              <span aria-hidden data-part="bar" data-kind={it.kind} className={cn('w-1 self-stretch rounded-full shrink-0', BAR[it.kind] ?? BAR.gig)} />
              <span data-part="words" className="flex-1 min-w-0 flex flex-col gap-1">
                <span data-part="title" className={cn(ROW_TITLE, '[overflow-wrap:break-word]')} style={{ '--longest': longestWord(it.title) } as React.CSSProperties}>{it.title}</span>
                {(it.band || it.meta) && (
                  <span className="flex items-start gap-1.5 min-w-0 bw-label-sm [&>:not([data-part])]:mt-[0.25em]">
                    {it.band && <BandDot color={it.band.color} size={8} />}
                    {it.repeat && <Repeat data-testid="coming-up-repeat" className="w-3 h-3 shrink-0 text-muted-foreground" aria-hidden />}
                    {/* Home lists the active band's events, named in the header: the dot is enough to see, the name is read. */}
                    {it.band && !named && <span className="sr-only">{it.band.name}{it.meta ? ' · ' : ''}</span>}
                    {(it.meta || (it.band && named)) && <MetaLine data-part="meta" className="text-muted-foreground" text={[named && it.band?.name, it.meta].filter(Boolean).join(' · ').replace(/(\d) ([AP]M)\b/g, '$1\u00a0$2')} />}
                  </span>
                )}
                {it.note && <span className="flex items-center gap-1.5 bw-label-xs">{it.note}</span>}
              </span>
              {it.value && <span data-part="value" className="bw-label-sm shrink-0">{it.value}</span>}
              <ChevronRight data-part="arrow" className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  );
};
