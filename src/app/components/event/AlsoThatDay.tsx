import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { AlertTriangle } from '@/app/components/icons';
import { clockLabel } from '@/lib/clock';
import { findEventConflicts, type CalendarEventLike } from '@/lib/eventConflicts';
import { useT } from '@/lib/i18n';

/** What else that day has ("Pier Social · 9 PM"), or undefined. */
export const alsoOn = (events: readonly (CalendarEventLike & { title?: string; time?: string | null })[] | undefined | null, target: { eventId?: string | null; date?: string | null }, untitled: string): string | undefined => {
  const other = findEventConflicts(events, target)[0];
  return other && [other.title || untitled, other.time ? clockLabel(other.time) || other.time : ''].filter(Boolean).join(' · ');
};

/** Beside the two answers, wherever they are asked: read before saying yes. */
export const AlsoThatDay: React.FC<{ what?: string; className?: string; testId?: string }> = ({ what, className, testId = 'also-that-day' }) => {
  const t = useT();
  if (!what) return null;
  return (
    <span className={cn('flex items-start gap-1.5 bw-body-sm', className)} data-testid={testId}>
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
      <span className="min-w-0 [overflow-wrap:anywhere]">{t('Also that day: {what}', { what })}</span>
    </span>
  );
};
