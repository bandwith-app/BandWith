import React from 'react';
import { Wallet as CreditCard } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { ONLINE_DEPOSITS_ENABLED } from '@/lib/services/pricing';
import { useT } from '@/lib/i18n';

/**
 * "Collect the deposit online" with Stripe (card) and PayPal, for the quote and
 * its share sheet. Not finished: while ONLINE_DEPOSITS_ENABLED is off it
 * renders nothing (App Review 2.1: no disabled or "coming" features).
 */
export const OnlineDepositLinks: React.FC<{ amount?: string; tone?: 'sheet' | 'card'; className?: string }> = ({
  amount,
  tone = 'card',
  className,
}) => {
  const t = useT();
  if (!ONLINE_DEPOSITS_ENABLED) return null;
  const sheet = tone === 'sheet';
  const button = cn(
    'flex-1 min-w-0 h-11 rounded-full px-4 flex items-center justify-center gap-2 bw-button-sm border',
    sheet ? 'border-sheet-foreground/25 text-sheet-foreground' : 'border-border text-foreground',
  );
  return (
    <section
      aria-label={t('Online deposit')}
      className={cn('rounded-[24px] p-4 flex flex-col gap-3', sheet ? 'bg-sheet-foreground/[0.08]' : 'bg-card text-card-foreground', className)}
    >
      <span className="flex items-center gap-2 bw-label-sm">
        <CreditCard className="w-4 h-4" aria-hidden />
        {t('Collect the deposit online')}{amount ? ` · ${amount}` : ''}
      </span>
      <div className="flex gap-2">
        <button type="button" className={button}>
          {t('Card · Stripe')}
        </button>
        <button type="button" className={button}>
          PayPal
        </button>
      </div>
    </section>
  );
};
