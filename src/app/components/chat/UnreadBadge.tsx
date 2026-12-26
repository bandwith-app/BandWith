import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { badgeText } from '@/lib/a11yNames';

/** How many messages are new: red, the one color for what is new (the Chat tab, a filter, a chat's row). */
export const UnreadBadge: React.FC<{ count: number; large?: boolean }> = ({ count, large }) => (
  <span
    data-unread=""
    data-held-size
    style={{ '--held-size': large ? '11px' : '10px' } as React.CSSProperties}
    className={cn(
      'rounded-full bg-destructive-solid text-white font-semibold tabular-nums inline-flex items-center justify-center shrink-0 leading-none',
      large ? 'h-5 min-w-5 px-1.5 text-[11px]' : 'h-4 min-w-4 px-1 text-[10px]',
    )}
  >
    {badgeText(count)}
  </span>
);
