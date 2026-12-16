import { keyboardSafeTap } from '@/lib/keyboardSafeTap';
import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { Check } from '@/app/components/icons';
import { BackButton } from '@/app/components/bw/Form';
import { useT } from '@/lib/i18n';

/* ─────────────────────────────────────────────────────────────────────────
 * Onboarding wizard chrome (Figma "01 · Auth & Onboarding"): Wizard top bar
 * (back icon button · step indicator · "STEP N OF M"), plus a few small
 * primitives the onboarding screens share (choice pill, dot-matrix radio,
 * bottom sheet).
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
export const WizardTop: React.FC<{ onBack: () => void; step: number; total: number; backLabel?: string }> = ({
  onBack,
  step,
  total,
  backLabel,
}) => {
  const t = useT();
  return (
  <div className="w-full flex items-center justify-between gap-3">
    <BackButton onClick={onBack} label={backLabel} />
    <StepIndicator step={step} total={total} />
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

/**
 * Figma "Control / Radio": 4×4 dot matrix on a 6pt pitch with the corner dots
 * dropped. Off = outline ring in dot-mid; checked = every dot filled.
 */
export const DotMatrixRadio: React.FC<{ checked: boolean; className?: string }> = ({ checked, className }) => {
  const dots: React.ReactNode[] = [];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const corner = (r === 0 || r === 3) && (c === 0 || c === 3);
      const inner = r > 0 && r < 3 && c > 0 && c < 3;
      dots.push(
        <span
          key={`${r}-${c}`}
          className="w-1 h-1 rounded-full"
          style={{
            backgroundColor: corner || (inner && !checked) ? 'transparent' : checked ? 'var(--dot-on)' : 'var(--dot-mid)',
          }}
        />,
      );
    }
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid grid-cols-4 gap-0.5 place-items-center w-6 h-6 p-[3px] rounded-[6px] shrink-0',
        checked && 'ring-[1.5px] ring-inset ring-foreground',
        className,
      )}
    >
      {dots}
    </span>
  );
};

/**
 * Dark bottom sheet used by the onboarding add/invite dialogs. Scopes the dark
 * theme so tokens (fields, borders, dots) read correctly on the sheet.
 */
export const OnboardingSheet: React.FC<{
  title: React.ReactNode;
  overline?: React.ReactNode;
  onClose: () => void;
  children: React.ReactNode;
  closeLabel?: string;
  labelledBy?: string;
  closeIcon: React.ReactNode;
  /** Pointer handlers that start a swipe-down (useSheetDrag's `handle`). */
  handleProps?: React.HTMLAttributes<HTMLDivElement>;
}> = ({ title, overline, onClose, children, closeLabel, labelledBy, closeIcon, handleProps }) => {
  const t = useT();
  return (
  <div
    role="dialog"
    aria-modal="true"
    aria-labelledby={labelledBy}
    className="dark relative w-full max-w-md bg-sheet text-foreground rounded-t-[24px] px-4 pt-2 max-h-[85vh] overflow-y-auto"
    style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
  >
    <div {...handleProps}>
    <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-white/40" aria-hidden />
    <div className={cn('flex items-start justify-between gap-3 mb-5', CLOCK_CLEAR_END)}>
      <div className="flex flex-col gap-1 min-w-0">
        {overline && <p className="bw-label-sm text-muted-foreground truncate">{overline}</p>}
        <h3 id={labelledBy} className="bw-h2">
          {title}
        </h3>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={closeLabel ?? t('Close')}
        className="-m-1 p-1 rounded-full shrink-0 active:scale-[var(--press-scale,0.97)] transition-transform"
      >
        <span className="flex items-center justify-center w-9 h-9 rounded-full border-[1.5px] border-foreground">{closeIcon}</span>
      </button>
    </div>
    </div>
    {children}
  </div>
  );
};
