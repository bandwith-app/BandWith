import React from 'react';
import { WifiOff } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useOfflineMark } from '@/lib/offlineMark';
import { useT } from '@/lib/i18n';

/** The mark itself, on the lower corner of a button (the bell's number has the upper one). It takes no room. */
export const OfflineDot: React.FC<{ className?: string }> = ({ className }) => (
  <span
    aria-hidden
    data-testid="offline-mark"
    className={cn('absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center bg-foreground text-background ring-2 ring-background pointer-events-none', className)}
  >
    <WifiOff className="w-3 h-3" />
  </span>
);

/** For the button that carries it: its name says it too ("Back, offline"). */
export function useOfflineNamed(name: string, carries = true): { name: string; off: boolean } {
  const t = useT();
  const off = useOfflineMark() && carries;
  return { name: off ? t('{name}, offline', { name }) : name, off };
}
