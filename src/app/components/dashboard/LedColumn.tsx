import React from 'react';
import { cn } from '@/app/components/ui/utils';

export const LED_ROWS = 10;

/**
 * Figma "LED Column": 10 dots of 10pt, 4pt apart, filled from the bottom.
 * `soft` (the money overview's "out" column): the lit dots at half strength,
 * so money in and money out read apart without a second colour.
 */
export const LedColumn: React.FC<{ lit: number; current: boolean; index?: number; soft?: boolean }> = ({ lit, current, index = 0, soft }) => (
  <span className="flex flex-col gap-1" aria-hidden>
    {Array.from({ length: LED_ROWS }).map((_, i) => {
      const fromBottom = LED_ROWS - 1 - i;
      const on = fromBottom < lit;
      return (
        <span
          key={`${i}-${on ? 'on' : 'off'}`}
          className={cn('w-2.5 h-2.5 rounded-full', on && 'bw-dot-rise')}
          style={{
            backgroundColor: on
              ? soft
                ? `color-mix(in srgb, ${current ? 'var(--accent-ink)' : 'var(--dot-on)'} 45%, var(--dot-off))`
                : current
                  ? 'var(--accent-ink)'
                  : 'var(--dot-on)'
              : 'var(--dot-off)',
            ['--d' as string]: `${200 + index * 50 + fromBottom * 30}ms`,
          }}
        />
      );
    })}
  </span>
);

/** How many of the 10 dots a value lights against the tallest one (at least one when above zero). */
export const ledLit = (value: number, max: number): number => (value > 0 && max > 0 ? Math.max(1, Math.round((value / max) * LED_ROWS)) : 0);
