import React from 'react';
import { cn } from '@/app/components/ui/utils';

/** `wait`: no answer yet, maybe, sent and not confirmed. `off`: withdrawn, over, not started. */
export type StatusTone = 'yes' | 'wait' | 'no' | 'off';

const LOOK: Record<StatusTone, string> = {
  yes: 'bg-success',
  // Empty, in the color of its words: told apart by its shape, not by a color of its own.
  wait: 'border-[1.5px] border-current',
  no: 'bg-destructive-solid',
  off: 'bg-current opacity-40',
};

/** The dot before a status word ("○ PENDING", "● IN"): one drawing in the whole app, always with its word. */
export const StatusDot: React.FC<{ tone: StatusTone; className?: string }> = ({ tone, className }) => (
  <span aria-hidden data-status={tone} className={cn('inline-block w-2 h-2 rounded-full shrink-0', LOOK[tone], className)} />
);
