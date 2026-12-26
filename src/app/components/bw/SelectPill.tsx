import React from 'react';
import { ChevronDown } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';

/**
 * Native select styled as a pill, with our own chevron (WebKit otherwise draws
 * square corners). "md" is the size of the form fields; "sm" the compact one.
 */
export const SelectPill = React.forwardRef<HTMLSelectElement, Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'size'> & { size?: 'sm' | 'md' }>(({
  className,
  children,
  size = 'sm',
  ...rest
}, ref) => (
  <div className={cn('relative', className)}>
    <select
      ref={ref}
      className={cn(
        'w-full min-w-0 pl-4 pr-10 rounded-full bg-field border border-border text-foreground outline-none focus:border-foreground appearance-none truncate',
        size === 'md' ? 'h-12 bw-body-md' : 'h-11 bw-body-sm font-medium',
      )}
      {...rest}
    >
      {children}
    </select>
    <ChevronDown aria-hidden className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
  </div>
));
SelectPill.displayName = 'SelectPill';
