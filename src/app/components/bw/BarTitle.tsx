import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { useWordFit, WORD_FIT_STEPS } from './useWordFit';

/**
 * The title of a page beside its Back, always there: two whole lines before anything is cut ("Personal
 * gig bearbeiten", a residency's name), and as many as it takes with the phone's text enlarged
 * (src/styles/large-text.css). Its row is `min-h-14`, never `h-14`. The small name that comes in as the
 * page scrolls is HeadName. A word longer than the line makes it smaller, never goes on in the next one.
 */
export const BarTitle: React.FC<{ id?: string; as?: 'h1' | 'h2'; className?: string; children: React.ReactNode }> = ({ id, as: Tag = 'h1', className, children }) => {
  const ref = React.useRef<HTMLHeadingElement>(null);
  const size = useWordFit(ref, WORD_FIT_STEPS.bar);
  return (
    <Tag ref={ref} id={id} className={cn('bw-bar-title bw-whole-words bw-h2 flex-1 min-w-0 line-clamp-2 [overflow-wrap:anywhere]', className)} style={size ? { fontSize: size } : undefined}>
      {children}
    </Tag>
  );
};
