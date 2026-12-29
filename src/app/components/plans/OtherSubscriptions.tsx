import React, { useState } from 'react';
import { ArrowUpRight } from '@/app/components/icons';
import { billingDoor, boughtElsewhere, openBilling } from '@/lib/billingDoor';
import { formatList, useT } from '@/lib/i18n';
import { useMySubscriptions, type MySubscription } from '@/lib/mySubscriptions';
import { subscriptionLine } from '@/lib/planText';

/** It takes money, or tries to. */
const charges = (s: MySubscription) => s.state !== 'cancelled' && s.state !== 'paused' && !s.test;

/** Not told by any band's own page: every band of it was left, or its payment needs a hand. */
const toTell = (s: MySubscription, bandId: string | null) =>
  !s.bands.some((b) => b.id === bandId) && (s.bands.every((b) => !b.member) || (s.state !== 'active' && s.state !== 'cancelled') || !!s.otherPays);

/**
 * Settings › Plan (walk 12-28, G2): what the reader pays for a band this page is not about. Whoever leaves a band keeps
 * paying its plan until they cancel it, and had no page left to do it from. Two of theirs on this same band are both
 * here, each with its way to cancel: the page above shows one. `standing` changes when that one does: asked again.
 */
export const OtherSubscriptions: React.FC<{ bandId: string | null; standing?: string }> = ({ bandId, standing = '' }) => {
  const t = useT();
  const all = useMySubscriptions(`${bandId ?? ''}|${standing}`);
  const here = bandId ? all.filter((s) => !s.test && s.bands.some((b) => b.id === bandId)) : [];
  const subs = all.filter((s) => toTell(s, bandId));
  const [failed, setFailed] = useState(false);
  if (subs.length === 0 && here.length < 2) return null;
  const twice = here.filter(charges).length > 1;
  const open = async (s: MySubscription) => {
    setFailed(false);
    if (!(await openBilling(s.source, s.bands[0]?.id ?? bandId ?? ''))) setFailed(true);
  };
  const list = (rows: MySubscription[]) => (
    <ul className="flex flex-col gap-4">
      {rows.map((s, i) => (
        <li key={s.id ?? `${s.plan}:${s.source}:${i}`} className="flex flex-col items-start gap-1">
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
  );
  const wrong = failed && (
    <p role="alert" className="bw-body-sm text-destructive">
      {t('Could not open the billing page. Try again.')}
    </p>
  );
  return (
    <>
      {here.length > 1 && (
        <section className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-3" data-testid="plan-two-subscriptions" aria-labelledby="plan-two-h">
          <div className="flex flex-col gap-1">
            <h3 id="plan-two-h" className="bw-label-md">
              {twice ? t('You pay twice for this band') : t('Your subscriptions for this band')}
            </h3>
            {twice && <p className="bw-body-sm">{t('Keep one and cancel the others.')}</p>}
          </div>
          {list(here)}
          {wrong}
        </section>
      )}
      {subs.length > 0 && (
        <section className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-3" data-testid="plan-other-subscriptions" aria-labelledby="plan-other-h">
          <h3 id="plan-other-h" className="bw-label-md">
            {t('You also pay for')}
          </h3>
          {list(subs)}
          {here.length < 2 && wrong}
        </section>
      )}
    </>
  );
};

export default OtherSubscriptions;
