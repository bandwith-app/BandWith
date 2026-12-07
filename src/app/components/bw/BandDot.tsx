import React from 'react';
import { cn } from '@/app/components/ui/utils';
import type { BandColor } from '@/lib/bandColor';

export interface BandDotProps {
  color: BandColor;
  /** Outer diameter in px, ring included. */
  size?: number;
  className?: string;
}

/**
 * A band's mark for people who play in several bands: a dot in the band's
 * color (lib/bandColor), ringed with the text color of the surface it sits
 * on. The ring is what keeps it readable on every surface (each band color
 * is 3:1 against black and against white), so place it where the text is the
 * surface's own foreground, not muted. Decorative: the band's name is written
 * or read next to it.
 */
export const BandDot: React.FC<BandDotProps> = ({ color, size = 10, className }) => (
  <span
    aria-hidden="true"
    data-band-dot={color.key}
    className={cn('inline-block rounded-full shrink-0 border-current box-border', className)}
    style={{ width: size, height: size, backgroundColor: color.hex, borderWidth: size >= 10 ? 1.5 : 1, borderStyle: 'solid' }}
  />
);
