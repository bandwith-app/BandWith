import React from 'react';
import { cn } from '@/app/components/ui/utils';
import type { BandLook } from '@/lib/strongLook';

/** The band's name on its own color (black or white text, 4.5:1). One band, or no color: nothing to tell apart, a quiet chip. */
export const BandChip: React.FC<{ look: BandLook; name?: string; size?: 'xs' | 'sm' | 'md'; quiet?: React.CSSProperties; className?: string }> = ({ look, name, size = 'sm', quiet, className }) => (
  <span
    data-band-chip={look.color?.key ?? ''}
    className={cn(
      'inline-flex items-center rounded-full min-w-0 max-w-full',
      size === 'md' ? 'h-7 px-3 bw-label-sm' : size === 'sm' ? 'h-[18px] px-2 bw-label-xs' : 'h-4 px-1.5 bw-label-xs',
      className,
    )}
    style={look.ink ? { backgroundColor: look.ink.fill, color: look.ink.onFill } : quiet}
  >
    <span className="truncate">{name ?? look.name}</span>
  </span>
);
