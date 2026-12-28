import React, { useState } from 'react';
import { ArrowUpRight } from '@/app/components/icons';
import { billingDoor, boughtElsewhere, openBilling } from '@/lib/billingDoor';
import { formatList, useT } from '@/lib/i18n';
import { useMySubscriptions, type MySubscription } from '@/lib/mySubscriptions';
import { subscriptionLine } from '@/lib/planText';

/** Not told by any band's own page: every band of it was left, or its payment needs a hand. */
const toTell = (s: MySubscription, bandId: string | null) =>
  !s.bands.some((b) => b.id === bandId) && (s.bands.every((b) => !b.member) || (s.state !== 'active' && s.state !== 'cancelled'));

/**
 * Settings › Plan (walk 12-28, G2): what the reader pays for a band this page is not about. Whoever leaves a band keeps
 * paying its plan until they cancel it, and had no page left to do it from.
 */
export const OtherSubscriptions: React.FC<{ bandId: string | null }> = ({ bandId }) => {
  const t = useT();
  const subs = useMySubscriptions(bandId).filter((s) => toTell(s, bandId));
  const [failed, setFailed] = useState(false);
  if (subs.length === 0) return null;
  const open = async (s: MySubscription) => {
    setFailed(false);
    if (!(await openBilling(s.source, s.bands[0]?.id ?? bandId ?? ''))) setFailed(true);
  };
  return (
    <section className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-3" data-testid="plan-other-subscriptions" aria-labelledby="plan-other-h">
      <h3 id="plan-other-h" className="bw-label-md">
        {t('You also pay for')}
      </h3>
      <ul className="flex flex-col gap-4">
        {subs.map((s) => (
          <li key={`${s.plan}:${s.source}:${s.bands.map((b) => b.id).join()}`} className="flex flex-col items-start gap-1">
            <span className="bw-label-md [overflow-wrap:anywhere]">
              {[s.plan === 'pro' ? 'Pro' : 'Bandleader', formatList(s.bands.map((b) => b.name))].filter(Boolean).join(' · ')}
            </span>
            <span className="bw-body-sm">{[subscriptionLine(s), boughtElsewhere(s.source)].filter(Boolean).join(' ')}</span>
            {billingDoor(s.source) && (
              <button type="button" onClick={() => void open(s)} className="min-h-11 inline-flex items-center gap-1.5 bw-label-sm underline underline-offset-2">
                {billingDoor(s.source) === 'portal' ? t('Manage billing') : t('Manage subscription')}
                <ArrowUpRight aria-hidden className="w-4 h-4 shrink-0" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {failed && (
        <p role="alert" className="bw-body-sm text-destructive">
          {t('Could not open the billing page. Try again.')}
        </p>
      )}
    </section>
  );
};

export default OtherSubscriptions;
