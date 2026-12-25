import React from 'react';
import { cn } from './utils';
import { useT } from '@/lib/i18n';

/**
 * Home while its dates are read for the first time, in the shape it will have
 * (2.0): what needs the person, each row with its two answers, then the dates.
 *
 * Pulse is dropped under prefers-reduced-motion (motion-reduce:animate-none),
 * on top of the global reduced-motion rule in styles/index.css.
 */
const Bar: React.FC<{ className?: string }> = ({ className }) => (
  <div
    aria-hidden="true"
    className={cn('bg-muted rounded-full animate-pulse motion-reduce:animate-none', className)}
  />
);

const RowSkeleton: React.FC<{ titleWidth: string; answers?: boolean }> = ({ titleWidth, answers }) => (
  <div className="p-4 flex flex-col gap-4 [&+&]:border-t [&+&]:border-border">
    <div className="flex items-start gap-3">
      <Bar className="w-11 h-11 shrink-0" />
      <div className="flex-1 min-w-0 flex flex-col gap-2 pt-0.5">
        <Bar className="h-3 w-24" />
        <Bar className={cn('h-5', titleWidth)} />
        <Bar className="h-3 w-1/2" />
      </div>
    </div>
    {answers && (
      <div className="grid grid-cols-2 gap-2">
        <Bar className="h-11" />
        <Bar className="h-11" />
      </div>
    )}
  </div>
);

export const HomeSkeleton: React.FC = () => {
  const tr = useT();
  return (
    <div className="flex flex-col gap-8 relative z-10" aria-busy="true" aria-label={tr('Loading dashboard')} role="status">
      <div className="flex flex-col gap-3">
        <Bar className="h-3.5 w-28" />
        <div className="bg-card rounded-[24px]">
          <RowSkeleton titleWidth="w-3/4" answers />
          <RowSkeleton titleWidth="w-2/3" />
        </div>
      </div>
      <div className="flex flex-col gap-3">
        <Bar className="h-3.5 w-20" />
        <div className="bg-card rounded-[24px]">
          <RowSkeleton titleWidth="w-2/3" />
          <RowSkeleton titleWidth="w-1/2" />
        </div>
      </div>
    </div>
  );
};
