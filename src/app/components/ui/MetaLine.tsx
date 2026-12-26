import React from 'react';
import { cn } from '@/app/components/ui/utils';

/**
 * The room of " · " between two facts. Not in characters: a phone's large text
 * grows the words and not the box they are in, and half of a dot that should be
 * out of the line came into view (2.0 browser tests, 200% text).
 */
export const DOT_GAP = 'calc(22px * var(--bw-text-scale, 1))';

/** The dot before a fact: drawn, and " · " for who reads or copies the line. */
export const GapDot: React.FC = () => (
  <>
    <span className="sr-only">{' · '}</span>
    {/* The empty character makes it one line high, whatever the size of the words. */}
    <span aria-hidden className="absolute left-0 top-0 flex items-center justify-center before:content-['\200b']" style={{ width: DOT_GAP }}>
      <span className="w-[0.2em] h-[0.2em] min-w-[2px] min-h-[2px] rounded-full bg-current" />
    </span>
  </>
);

/**
 * "Mon, Nov 30 · 10 PM–1 AM · Blue Lantern", on as many lines as it takes.
 * A line breaks between two facts, never inside one that fits, and never leaves
 * a "·" alone at its end: each dot sits in the space before its fact, and the
 * one that would open a line is out of the box. Read and copied as one line.
 */
export const MetaLine: React.FC<{ text: string; className?: string; /** Counted by its longest word where a row asks how much room it needs: a button goes under it, instead of splitting it. */ wholeWords?: boolean } & React.HTMLAttributes<HTMLSpanElement>> = ({ text, className, wholeWords, ...rest }) => (
  <span {...rest} className={cn('block min-w-0 overflow-hidden', className)}>
    <span className="flex flex-wrap" style={{ marginLeft: `calc(-1 * ${DOT_GAP})` }}>
      {text.split(' · ').map((fact, i) => (
        <span key={i} className={cn('relative min-w-0 max-w-full', wholeWords ? '[overflow-wrap:break-word]' : '[overflow-wrap:anywhere]')} style={{ paddingLeft: DOT_GAP }}>
          {i > 0 && <GapDot />}
          {fact}
        </span>
      ))}
    </span>
  </span>
);
