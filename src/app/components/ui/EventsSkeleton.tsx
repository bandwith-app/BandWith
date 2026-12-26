import React from 'react';
import { Skeleton } from './skeleton';
import { useT } from '@/lib/i18n';

/** The next dates while they load, in the shape of their rows (DateRow): nothing moves when they arrive. */
export const EventsSkeleton: React.FC = () => {
  const tr = useT();
  return (
    <div className="flex flex-col gap-2 relative z-10 animate-fade-in" aria-busy="true" aria-label={tr('Loading events')}>
      {[1, 2, 3, 4].map((i) => (
        <div key={i} className="flex gap-3 px-4 py-3 rounded-[24px] bg-card">
          <div className="w-10 shrink-0 flex flex-col items-center gap-1.5 pt-0.5">
            <Skeleton className="h-3 w-7 bg-foreground/10" />
            <Skeleton className="h-6 w-8 bg-foreground/10" />
          </div>
          <div className="flex-1 min-w-0 flex flex-col gap-2">
            <Skeleton className="h-5 w-1/2 bg-foreground/10" />
            <Skeleton className="h-3 w-3/4 bg-foreground/10" />
            <Skeleton className="h-5 w-2/3 rounded-full bg-foreground/10" />
          </div>
        </div>
      ))}
    </div>
  );
};
