import React from 'react';
import { ArrowUpRight } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';

/**
 * Part U · Home A rev 2 type: section names are small mono labels
 * ("NEXT UP", "COMING UP") with an optional quiet link on the right
 * ("CALENDAR ↗"); row titles are the display face in mixed case.
 */
export const ROW_TITLE = 'bw-row-title [font-family:var(--font-display)] font-bold text-[19px] leading-[1.1] tracking-[-0.02em] [overflow-wrap:anywhere]';

/** A name in a list: two lines, then a cut (the page it opens has it whole). The padding keeps a "g" whole. */
export const LIST_TITLE = `${ROW_TITLE} line-clamp-2 pb-[0.12em] -mb-[0.12em]`;

/** A person's name in a row with their picture and their part (lineup, subs, votes): the same everywhere, never small capitals. */
export const PERSON_NAME = 'bw-row-title [font-family:var(--font-display)] font-bold text-[17px] leading-[1.15] tracking-[-0.02em] [overflow-wrap:anywhere] line-clamp-2 pb-[0.12em] -mb-[0.12em]';

export const HomeLabel: React.FC<{
  children: React.ReactNode;
  id?: string;
  /** A lime dot before the name: something is the viewer's turn. */
  turn?: boolean;
  link?: { label: string; onClick: () => void };
  /** Quiet words on the right ("Ready 5/7"). */
  meta?: string;
  /** Inside another section: h3. */
  as?: 'h2' | 'h3';
  className?: string;
}> = ({ children, id, turn, link, meta, as: Heading = 'h2', className }) => (
  <div className={cn('flex items-center gap-3', link && 'min-h-11', className)}>
    <Heading id={id} className="flex-1 min-w-0 flex items-center gap-2 bw-label-md text-foreground">
      {turn && <span aria-hidden className="w-2 h-2 rounded-full bg-accent shrink-0" />}
      {children}
    </Heading>
    {meta && <span className="bw-label-sm text-muted-foreground">{meta}</span>}
    {link && (
      <button
        type="button"
        onClick={link.onClick}
        // "Calendar: Next up", like SectionHeader's "See all: Upcoming".
        aria-label={typeof children === 'string' ? `${link.label}: ${children}` : undefined}
        className="min-h-11 -mr-1 px-1 flex items-center gap-1.5 bw-label-sm text-muted-foreground hover:text-foreground"
      >
        {link.label}
        <ArrowUpRight className="w-4 h-4" aria-hidden />
      </button>
    )}
  </div>
);
