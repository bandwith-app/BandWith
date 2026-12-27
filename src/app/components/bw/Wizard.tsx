import React from 'react';
import { ArrowUpRight, Check, X } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { IconButton } from './Screen';
import { SheetTitle } from './SheetTitle';
import { PillButton } from './Form';

/* ─────────────────────────────────────────────────────────────────────────
 * Part U (U1.7): one wizard frame for every multi-step composer.
 *   WizardHeader · X top-right (leave), the title in full (it wraps, never
 *                  "New reh…"), "Step 2 of 3" + one bar per step.
 *   WizardFooter · Back on the left, the step's primary on the right
 *                  ("Next" with ↗, the last step's worded action with ✓).
 * Back is only in the footer, so the header never has two ways back.
 * ───────────────────────────────────────────────────────────────────────── */

export interface WizardHeaderProps {
  title: React.ReactNode;
  /** 0-based. */
  step: number;
  total: number;
  onClose: () => void;
  closeLabel?: string;
  /** Step names, read out with the progress ("Step 2 of 3: Lineup"). */
  stepNames?: string[];
  /** The bars' colour for the current and past steps (the event's colour). */
  accent?: string;
  className?: string;
}

export const WizardHeader: React.FC<WizardHeaderProps> = ({ title, step, total, onClose, closeLabel, stepNames, accent, className }) => {
  const t = useT();
  const current = Math.min(Math.max(step, 0), Math.max(total - 1, 0));
  const name = stepNames?.[current];
  const progress = t('Step {n} of {total}', { n: current + 1, total });
  return (
    <header
      className={cn('shrink-0 px-4 pb-3 flex flex-col gap-3 bg-background', className)}
      style={{ paddingTop: 'var(--wizard-header-pt, calc(var(--safe-top) + 8px))' }}
    >
      <div className="flex items-start gap-3 min-h-11">
        <div className="flex-1 min-w-0 flex flex-col gap-1 pt-1">
          <p className="bw-label-sm text-muted-foreground">
            {progress}
            {name && <span aria-hidden> · {name}</span>}
          </p>
          <SheetTitle>{title}</SheetTitle>
        </div>
        <IconButton label={closeLabel ?? t('Close')} icon={<X />} onClick={onClose} />
      </div>
      <div
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={current + 1}
        aria-valuetext={name ? `${progress}: ${name}` : progress}
        className="flex gap-1.5"
      >
        {Array.from({ length: total }, (_, i) => (
          <span
            key={i}
            className={cn('h-1 flex-1 rounded-full transition-colors', i <= current ? (accent ? '' : 'bg-foreground') : 'bg-foreground/15')}
            style={i <= current && accent ? { background: accent } : undefined}
          />
        ))}
      </div>
    </header>
  );
};

export interface WizardFooterProps {
  /** Omit on the first step: the header's X leaves. */
  onBack?: () => void;
  onNext: () => void;
  /** Worded action of the last step ("Create gig"); otherwise "Next". */
  nextLabel?: React.ReactNode;
  last?: boolean;
  canNext?: boolean;
  loading?: boolean;
  className?: string;
}

export const WizardFooter: React.FC<WizardFooterProps> = ({ onBack, onNext, nextLabel, last = false, canNext = true, loading = false, className }) => {
  const t = useT();
  return (
    <div
      className={cn('shrink-0 px-4 pt-3 bg-background', className)}
      style={{ paddingBottom: 'var(--wizard-cta-pb, calc(var(--safe-bottom) + 16px))' }}
    >
      <div className={cn('grid gap-3', onBack ? 'grid-cols-[2fr_3fr]' : 'grid-cols-1')}>
        {onBack && (
          <PillButton variant="outline" onClick={onBack} disabled={loading}>
            {t('Back')}
          </PillButton>
        )}
        <PillButton
          onClick={onNext}
          disabled={!canNext}
          loading={last && loading}
          icon={last ? <Check className="w-5 h-5" /> : undefined}
          trailingIcon={last ? undefined : <ArrowUpRight className="w-5 h-5" />}
        >
          {nextLabel ?? t('Next')}
        </PillButton>
      </div>
    </div>
  );
};
