import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';

/* ── Settings building blocks (Figma: Card / Icon tile) ── */

export const IconTile: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <span
    aria-hidden
    className={cn(
      'size-10 rounded-full bg-foreground/[0.08] flex items-center justify-center text-foreground shrink-0 [&>svg]:size-[18px]',
      className,
    )}
  >
    {children}
  </span>
);

export const RowText: React.FC<{ title: React.ReactNode; hint?: React.ReactNode; titleClassName?: string }> = ({ title, hint, titleClassName }) => (
  <span className="flex flex-col gap-1 min-w-0 flex-1">
    <span className={cn(ROW_TITLE, 'text-foreground', titleClassName)}>{title}</span>
    {hint && <span className="bw-body-sm text-muted-foreground">{hint}</span>}
  </span>
);

export const CARD = 'bg-card text-card-foreground rounded-[24px]';
/** Rows of one kind, together in one card with a line between them, as on the Band page. */
export const GROUP = 'flex flex-col bg-card text-card-foreground rounded-[24px] overflow-hidden divide-y divide-border [&>*]:rounded-none';
export const ROW = 'p-4 flex items-center gap-3 w-full text-left';
export const PRESSABLE =
  'transition-colors hover:bg-foreground/[0.03] active:bg-foreground/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';
