import React from 'react';
import { cn } from '@/app/components/ui/utils';

/** Compact numeric pill (44 / 36pt) used inside the quote wizard's cards. */
export const MiniNumber: React.FC<
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'prefix' | 'size'> & {
    label: string;
    prefix?: React.ReactNode;
    suffix?: React.ReactNode;
    size?: 'md' | 'sm';
  }
> = ({ label, prefix, suffix, size = 'md', className, ...rest }) => (
  <label
    className={cn(
      'flex items-center gap-1 rounded-full bg-field border border-border px-3 text-foreground focus-within:border-foreground',
      size === 'md' ? 'h-11' : 'h-9',
      className,
    )}
  >
    <span className="sr-only">{label}</span>
    {prefix != null && <span className="bw-body-sm text-muted-foreground shrink-0">{prefix}</span>}
    <input
      type="number"
      className={cn('flex-1 min-w-0 w-full bg-transparent outline-none text-right tabular-nums', size === 'md' ? 'bw-body-lg' : 'bw-body-sm font-medium')}
      {...rest}
    />
    {suffix != null && <span className="bw-label-sm text-muted-foreground shrink-0">{suffix}</span>}
  </label>
);
