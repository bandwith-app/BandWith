import { keyboardSafeTap } from '@/lib/keyboardSafeTap';
import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { Check } from '@/app/components/icons';
import { BackButton } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';

/* ─────────────────────────────────────────────────────────────────────────
 * Onboarding wizard chrome (Figma "01 · Auth & Onboarding"): Wizard top bar
 * (back icon button · step indicator · "STEP N OF M"), plus a few small
 * primitives the onboarding screens share (choice pill).
 * ───────────────────────────────────────────────────────────────────────── */

// The step lists and their counts live in onboardingSteps.ts.
export { wizardStep, type WizardScreen } from './onboardingSteps';

/** Figma "Step Indicator": done = fg, current = 40pt lime pill, upcoming = dot-off. */
export const StepIndicator: React.FC<{ step: number; total: number; className?: string }> = ({ step, total, className }) => (
  <div className={cn('flex items-center gap-1', className)} aria-hidden="true">
    {Array.from({ length: total }).map((_, i) => {
      const n = i + 1;
      return (
        <span
          key={i}
          className={cn(
            'h-1.5 rounded-full shrink-0 transition-[width,background-color] duration-300',
            n === step ? 'w-10 bg-foreground' : 'w-4',
            n < step && 'bg-foreground',
            n > step && 'bg-dot-off',
          )}
        />
      );
    })}
  </div>
);

/**
 * iPhone Duo, closed: the clock, battery and Wi-Fi sit in a block at the top
 * right, over the wizard's big title and a sheet's close button. These rows
 * step left of it (the same rule as Check your email); elsewhere no change.
 */
export const CLOCK_CLEAR_END = '[[data-bw-posture=closed][data-bw-status-edge=right]_&]:pe-[max(0px,calc(var(--bw-status-clear-x)-1rem))]';

/** Figma "Wizard top": back · step indicator · step label. Pass to AuthScreen `top`. */
export const WizardTop: React.FC<{
  onBack: () => void;
  step: number;
  total: number;
  backLabel?: string;
  /** A form of its own (Your band): its name in small beside the arrow, as on New band, New gig and New rehearsal. */
  title?: string;
}> = ({ onBack, step, total, backLabel, title }) => {
  const t = useT();
  return (
  <div className="w-full flex items-center justify-between gap-3">
    <BackButton onClick={onBack} label={backLabel} />
    {title ? <h1 className="bw-h2 flex-1 min-w-0 [overflow-wrap:anywhere]">{title}</h1> : <StepIndicator step={step} total={total} />}
    <p className="bw-label-sm text-muted-foreground whitespace-nowrap" aria-label={t('Step {step} of {total}', { step, total })}>
      {t('Step {step} of {total}', { step, total })}
    </p>
  </div>
  );
};

/**
 * Selector pill for inline multi-choices. Part U (U1.4): selected is the
 * inverse surface with a check, never lime (`tone` is kept for callers).
 */
export const ChoicePill: React.FC<{
  selected: boolean;
  onClick: () => void;
  tone?: 'accent' | 'inverse';
  children: React.ReactNode;
  className?: string;
  'aria-label'?: string;
}> = ({ selected, onClick, children, className, ...rest }) => (
  <button
    type="button"
    aria-pressed={selected}
    {...keyboardSafeTap(onClick)}
    aria-label={rest['aria-label']}
    className={cn(
      'inline-flex items-center gap-1.5 h-7 px-3 rounded-full bw-label-sm whitespace-nowrap shrink-0',
      'transition-[transform,background-color,color] active:scale-[var(--press-scale,0.97)]',
      'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground',
      selected ? 'bg-surface-inverse text-surface-inverse-foreground' : 'border border-border text-muted-foreground',
      className,
    )}
  >
    {selected && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden />}
    {children}
  </button>
);
