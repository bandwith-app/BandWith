/** The small pieces of the Track page. */
import React from 'react';
import { Minus, Plus } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { cn } from '@/app/components/ui/utils';

export const CARD = 'rounded-[16px] bg-card text-card-foreground';

export const Small: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => <p className={cn('bw-body-sm text-muted-foreground', className)}>{children}</p>;
export const Label: React.FC<{ children: React.ReactNode }> = ({ children }) => <span className="bw-label-sm text-muted-foreground">{children}</span>;
export const Head: React.FC<{ title: string; children?: React.ReactNode }> = ({ title, children }) => (
  <div className="flex flex-col gap-1">
    <h2 className="bw-h2">{title}</h2>
    {children && <Small>{children}</Small>}
  </div>
);

/** One value, a step at a time. */
export const Steps: React.FC<{
  what: string;
  /** Under its name. */
  hint?: string;
  value?: React.ReactNode;
  less: string;
  more: string;
  onLess: () => void;
  onMore: () => void;
  atMin?: boolean;
  atMax?: boolean;
}> = ({ what, hint, value, less, more, onLess, onMore, atMin, atMax }) => (
  <div className="flex items-center gap-2 min-h-14 py-1">
    <span className="flex-1 min-w-0 flex flex-col">
      <span className="bw-body-lg">{what}</span>
      {hint && <span className="bw-body-sm text-muted-foreground" aria-live="polite">{hint}</span>}
    </span>
    <IconButton label={less} icon={<Minus />} disabled={atMin} onClick={onLess} />
    {value != null && <span className="min-w-14 text-center bw-body-lg tabular-nums" aria-live="polite">{value}</span>}
    <IconButton label={more} icon={<Plus />} disabled={atMax} onClick={onMore} />
  </div>
);
