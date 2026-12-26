import React from 'react';
import { cn } from '@/app/components/ui/utils';

/**
 * What a gig is, in words with a dot between them: facts to read, never tags.
 * Each dot goes before its word, in a margin that is cut off at the edge: a
 * line that wraps neither ends nor starts with one. Its children are spans.
 */
export const Facts: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <span className={cn('block overflow-hidden', className)}>
    <span className="flex flex-wrap items-center gap-y-1 -ml-4 [&>span]:relative [&>span]:pl-4 [&>span]:before:content-['·'] [&>span]:before:absolute [&>span]:before:left-0 [&>span]:before:w-4 [&>span]:before:text-center">{children}</span>
  </span>
);
