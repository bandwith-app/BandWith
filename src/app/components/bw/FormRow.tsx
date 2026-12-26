import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { HintField } from '@/app/components/bw/HintField';
import { ChevronDown, Edit3 } from '@/app/components/icons';

/**
 * 2.0: one line of a form, written like the pages it makes: what it is, small,
 * and its value, big. Rows stand in one card (FormCard), so a whole gig or quote
 * reads at a glance while it is being typed.
 */
export const FormCard: React.FC<{ children: React.ReactNode; testId?: string; className?: string }> = ({ children, testId, className }) => (
  <div data-testid={testId} className={cn('rounded-[24px] bg-card text-card-foreground flex flex-col divide-y divide-border min-w-0', className)}>
    {children}
  </div>
);

/**
 * `cue`: how the row changes, seen before touching it: a value picked from a list or a
 * calendar has the arrow of the folded rows, words that are typed have the pencil.
 */
export const FormRow: React.FC<{ label: string; htmlFor?: string; side?: React.ReactNode; cue?: 'pick' | 'type'; children: React.ReactNode; className?: string; testId?: string }> = ({ label, htmlFor, side, cue, children, className, testId }) => (
  <div data-testid={testId} className={cn('px-4 pt-3 pb-2 flex flex-col min-w-0', className)}>
    <div className="flex items-center justify-between gap-2 min-w-0">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="bw-label-sm text-muted-foreground">{label}</label>
      ) : (
        <span className="bw-label-sm text-muted-foreground">{label}</span>
      )}
      {side}
    </div>
    {cue ? (
      <div className={cn('relative min-w-0', cue === 'pick' ? '[&>button]:pr-8' : '[&_input:not([type=number])]:pr-8 [&_[data-field-hint]]:pr-8')}>
        {children}
        <span aria-hidden className="absolute right-0 top-0 h-11 flex items-center pointer-events-none text-muted-foreground [&_svg]:w-5 [&_svg]:h-5">
          {cue === 'pick' ? <ChevronDown /> : <Edit3 />}
        </span>
      </div>
    ) : (
      children
    )}
  </div>
);

/** A field standing in a FormRow: no box of its own, the value in the row's big type. */
export const ROW_FIELD = cn(
  ROW_TITLE,
  'h-11 min-h-11 w-full min-w-0 px-0 pb-0 gap-2 rounded-[12px] bg-transparent border-0 text-left text-foreground placeholder:text-muted-foreground hover:border-0 focus:border-0 focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
);

/** The value a page is about (a gig's or a rehearsal's day): the first thing read. */
export const ROW_LEAD = 'text-[30px] leading-[1.05] h-auto min-h-[52px]';

/** One line typed in a row. */
export const RowInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => (
  <HintField hint={props.placeholder}>
    <input ref={ref} type="text" autoComplete="off" {...props} className={cn(ROW_FIELD, className)} />
  </HintField>
));
RowInput.displayName = 'RowInput';
