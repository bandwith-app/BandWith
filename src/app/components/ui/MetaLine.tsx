import React from 'react';
import { cn } from '@/app/components/ui/utils';

/** Between two facts of a mono line: " · " is three characters (and their 0.02em each). */
const GAP = 'calc(3ch + 0.06em)';

/**
 * "Mon, Nov 30 · 10 PM–1 AM · Blue Lantern", on as many lines as it takes.
 * A line breaks between two facts, never inside one that fits, and never leaves
 * a "·" alone at its end: each dot sits in the space before its fact, and the
 * one that would open a line is out of the box. Read and copied as one line.
 */
export const MetaLine: React.FC<{ text: string; className?: string } & React.HTMLAttributes<HTMLSpanElement>> = ({ text, className, ...rest }) => (
  <span {...rest} className={cn('block min-w-0 overflow-hidden', className)}>
    <span className="flex flex-wrap" style={{ marginLeft: `calc(-1 * ${GAP})` }}>
      {text.split(' · ').map((fact, i) => (
        <span key={i} className="relative min-w-0 max-w-full [overflow-wrap:anywhere]" style={{ paddingLeft: GAP }}>
          {i > 0 && <span className="absolute left-0 top-0 whitespace-pre">{' · '}</span>}
          {fact}
        </span>
      ))}
    </span>
  </span>
);
