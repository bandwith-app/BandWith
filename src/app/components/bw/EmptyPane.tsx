import React from 'react';
import { cn } from '@/app/components/ui/utils';

/**
 * The second page (tablet, computer, Duo open) before anything is open on it: one gray sentence that
 * says what to tap. The same on every page; nothing on it can be touched.
 */
export const EmptyPane: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <div data-empty-pane className={cn('flex-1 min-h-0 flex items-center justify-center p-8 text-center', className)}>
    <p className="bw-body-lg text-muted-foreground max-w-[30ch]">{children}</p>
  </div>
);
