import React, { useState } from 'react';
import { Check, ChevronDown } from '@/app/components/icons';
import { PickerSheet } from './DatePicker';
import { cn } from './utils';
import { useT, intlLocale } from '@/lib/i18n';

/**
 * A number to pick without typing (owner, Dec 15): the field's chevron opens
 * the app's picker sheet (the one the date and time pickers use) with the
 * likely values as big tap targets. Typing in the field stays possible.
 *
 * `NumberPickButton` is only the trigger + sheet, for a field that draws its
 * own input (MiniNumber, PillField, a stepper's value); what is typed there
 * is the selection, and a typed value that is not on the list still shows,
 * in order, as the selected tile.
 */
export interface NumberPickButtonProps {
  value: number | null | undefined;
  onPick: (value: number) => void;
  options: readonly number[];
  /** Sheet title, and what the button chooses (its button reads "Pick from the list: Guest count"). */
  label: string;
  /** How a value reads on its tile ("20%", "45 min", "10 mi"); a plain number by default. */
  format?: (value: number) => string;
  className?: string;
  disabled?: boolean;
  /** Size of the chevron. */
  size?: 'sm' | 'md';
  /** A trigger of its own (a stepper's big value) instead of the chevron. */
  children?: React.ReactNode;
}

export const NumberPickButton: React.FC<NumberPickButtonProps> = ({
  value,
  onPick,
  options,
  label,
  format,
  className,
  disabled,
  size = 'md',
  children,
}) => {
  const t = useT();
  const [open, setOpen] = useState(false);
  const show = format ?? ((n: number) => n.toLocaleString(intlLocale()));
  const current = value != null && Number.isFinite(value) ? value : null;
  const values = Array.from(new Set([...options, ...(current != null ? [current] : [])])).sort((a, b) => a - b);
  const trigger = (
    <button
      type="button"
      disabled={disabled}
      aria-label={t('Pick from the list: {label}', { label })}
      aria-haspopup="dialog"
      className={cn(
        'shrink-0 inline-flex items-center justify-center rounded-full cursor-pointer disabled:opacity-40 transition-colors',
        children
          ? 'gap-1 px-1 hover:bg-foreground/[0.06]'
          : cn(
              'relative text-muted-foreground hover:text-foreground hover:bg-foreground/[0.08]',
              // 44pt tap area around the small chevron.
              "after:content-[''] after:absolute after:-inset-2",
              size === 'sm' ? 'w-6 h-6 -mr-1.5' : 'w-8 h-8 -mr-2',
            ),
        className,
      )}
    >
      {children ?? <ChevronDown className={size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} aria-hidden />}
    </button>
  );
  return (
    <PickerSheet open={open} onOpenChange={setOpen} trigger={trigger} overline={t('Pick a number')} title={label}>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-4 gap-2 pb-1">
        {values.map(n => {
          const on = current === n;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => {
                onPick(n);
                setOpen(false);
              }}
              className={cn(
                'relative h-12 min-w-0 px-2 rounded-2xl flex items-center justify-center bw-label-md tabular-nums cursor-pointer transition-[transform,colors] active:scale-[var(--press-scale,0.97)]',
                on ? 'bg-surface-inverse text-surface-inverse-foreground' : 'bg-foreground/[0.08] text-foreground hover:bg-foreground/[0.14]',
              )}
            >
              {/* The check sits in the corner so a long value ("120 min") keeps the whole tile on a narrow screen. */}
              {on && <Check className="absolute top-1.5 right-1.5 w-3 h-3" aria-hidden />}
              <span className="truncate">{show(n)}</span>
            </button>
          );
        })}
      </div>
    </PickerSheet>
  );
};
