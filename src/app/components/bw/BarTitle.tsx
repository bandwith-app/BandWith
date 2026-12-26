import React from 'react';
import { cn } from '@/app/components/ui/utils';

/**
 * The title of a page beside its Back, always there: two whole lines before anything is cut ("Personal
 * gig bearbeiten", a residency's name), and as many as it takes with the phone's text enlarged
 * (src/styles/large-text.css). Its row is `min-h-14`, never `h-14`. The small name that comes in as the
 * page scrolls is HeadName.
 */
export const BarTitle: React.FC<{ id?: string; as?: 'h1' | 'h2'; className?: string; children: React.ReactNode }> = ({ id, as: Tag = 'h1', className, children }) => (
  <Tag id={id} className={cn('bw-bar-title bw-whole-words bw-h2 flex-1 min-w-0 line-clamp-2 [overflow-wrap:anywhere]', className)}>{children}</Tag>
);
