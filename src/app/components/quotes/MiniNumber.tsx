import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { NumberPickButton } from '@/app/components/ui/NumberPicker';

/** Likely values offered by a field's picker; typing stays possible. */
export interface MiniNumberPick {
  options: readonly number[];
  onPick: (value: number) => void;
  /** How a value reads on its tile ("10%", "15 mi"); a plain number by default. */
  format?: (value: number) => string;
}

/** Compact numeric pill (44 / 36pt) used inside the quote wizard's cards. */
export const MiniNumber: React.FC<
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'prefix' | 'size'> & {
    label: string;
    prefix?: React.ReactNode;
    suffix?: React.ReactNode;
    size?: 'md' | 'sm';
    /** A chevron at the end opens the app's number picker (owner, Dec 15). */
    pick?: MiniNumberPick;
  }
> = ({ label, prefix, suffix, size = 'md', pick, className, ...rest }) => {
  const raw = rest.value == null || rest.value === '' ? null : Number(rest.value);
  return (
    <label
      className={cn(
        'flex items-center gap-1 rounded-full bg-field border border-border px-3 text-foreground focus-within:border-foreground',
        size === 'md' ? 'min-h-11' : 'min-h-9',
        className,
      )}
    >
      {prefix != null && <span className="bw-body-sm text-muted-foreground shrink-0">{prefix}</span>}
      <input
        type="number"
        // The field's name is its label alone, not the "%" / "$" around it or the picker's chevron.
        aria-label={label}
        className={cn('flex-1 min-w-0 w-full bg-transparent outline-none text-right tabular-nums', size === 'md' ? 'bw-body-lg' : 'bw-body-sm font-medium')}
        {...rest}
      />
      {suffix != null && <span className="bw-label-sm text-muted-foreground shrink-0">{suffix}</span>}
      {pick && (
        <NumberPickButton
          label={label}
          value={raw != null && Number.isFinite(raw) ? raw : null}
          options={pick.options}
          format={pick.format}
          onPick={pick.onPick}
          size={size}
          disabled={rest.disabled}
        />
      )}
    </label>
  );
};
