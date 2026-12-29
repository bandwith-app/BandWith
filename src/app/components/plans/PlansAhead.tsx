import React from 'react';
import { ArrowUpRight } from '@/app/components/icons';
import type { PaidPlan } from '@/lib/checkout';
import { freeLimitRows, planWillInclude } from '@/lib/planText';
import type { StorePrices } from '@/lib/storePurchase';
import { useT } from '@/lib/i18n';

/**
 * Settings → Plan before the plans start (owner, Dec 23): what Free is limited to and what Pro and
 * Bandleader include, for every admin, one band or more. Nothing is sold here:
 * no button. In the phone and tablet apps the price is the store's own string
 * (none = no price line); the web links to the pricing page, the app itself
 * never writes an amount.
 */
export const PlansAhead: React.FC<{
  plans: readonly PaidPlan[];
  prices: Partial<Record<PaidPlan, StorePrices | null>>;
  onOpenPricing?: () => void;
}> = ({ plans, prices, onOpenPricing }) => {
  const t = useT();
  if (plans.length === 0) return null;
  return (
    <section className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-4" data-testid="plans-ahead" aria-label={t('Plans')}>
      {/* Walk 12-28, G12: what Free will be, before what costs. */}
      <div className="flex flex-col gap-1">
        <h3 className="bw-label-md">Free</h3>
        <p className="bw-body-sm">{t('Everything you need to play, for every member, with these limits:')}</p>
        <dl className="bw-body-sm flex flex-col gap-1 pt-1" data-testid="plans-ahead-free">
          {freeLimitRows().map((r) => (
            <div key={r.label} className="flex items-baseline gap-3">
              <dt className="flex-1 min-w-0">{r.label}</dt>
              <dd className="bw-label-sm shrink-0">{r.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      {plans.map((plan) => {
        const { month, year } = prices[plan] ?? {};
        return (
          <div key={plan} className="flex flex-col gap-1" data-plan={plan}>
            <h3 className="bw-label-md">{plan === 'pro' ? 'Pro' : 'Bandleader'}</h3>
            <p className="bw-body-sm text-muted-foreground">
              {plan === 'pro' ? t('For one band that works with clients every month.') : t('For people who run two or more bands.')}
            </p>
            <p className="bw-body-sm">{planWillInclude(plan)}</p>
            {(month || year) && (
              <p className="bw-label-sm" data-testid="plans-ahead-price">
                {[month && t('{price} a month', { price: month }), year && t('{price} a year', { price: year })].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
        );
      })}
      {onOpenPricing && (
        <button
          type="button"
          onClick={onOpenPricing}
          className="flex items-center gap-2 min-h-11 -my-2 text-left rounded-[12px] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="bw-label-md">{t('See the prices')}</span>
          <ArrowUpRight aria-hidden className="w-[18px] h-[18px] shrink-0" />
        </button>
      )}
    </section>
  );
};

export default PlansAhead;
