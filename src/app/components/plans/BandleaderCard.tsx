import React from 'react';
import { cn } from '@/app/components/ui/utils';
import { bandleaderBandLine, type BandleaderAdvice, type BandleaderOffer } from '@/lib/bandleader';
import { useT } from '@/lib/i18n';

/**
 * Settings → Plan → Bandleader (paid plans L5, plan §0.2). Admins of two or
 * more bands only: each band they run, who pays for it, and whether one Pro
 * band would cost less. No prices here: Choose Bandleader is in the checkout
 * card of PlanSection (L7, L7b).
 */
export const BandleaderCard: React.FC<{ offer: BandleaderOffer; advice: BandleaderAdvice; currentBandId: string; steps?: readonly string[] | null }> = ({ offer, advice, currentBandId, steps }) => {
  const t = useT();
  const now = new Date();
  return (
    <section className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-3" data-testid="plan-bandleader" aria-labelledby="plan-bandleader-h">
      <div className="flex flex-col gap-1">
        <h3 id="plan-bandleader-h" className="bw-label-md">
          Bandleader
        </h3>
        <p className="bw-body-sm text-muted-foreground">{t('One plan for the person who runs two or more bands: Pro on each of them.')}</p>
      </div>
      <p className={cn('bw-body-sm', advice.kind === 'pro_cheaper' && 'font-medium')} data-advice={advice.kind}>
        {advice.text}
      </p>
      {/* Walk 12-28, G10: who pays Pro already found no button here and no word about how to change. */}
      {steps && (
        <ol className="bw-body-sm list-decimal pl-5 flex flex-col gap-1" data-testid="plan-bandleader-steps">
          {steps.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      )}
      <ul className="flex flex-col" aria-label={t('Bands you run')}>
        {offer.bands.map((b) => (
          <li
            key={b.bandId}
            className="flex py-2.5 border-t border-foreground/[0.08] first:border-t-0"
            aria-current={b.bandId === currentBandId ? 'true' : undefined}
          >
            <span className="flex flex-col min-w-0 flex-1">
              <span className="bw-label-md truncate">
                {b.name}
                {b.bandId === currentBandId && <span className="bw-label-sm text-muted-foreground"> · {t('this band')}</span>}
              </span>
              <span className="bw-body-sm text-muted-foreground">{bandleaderBandLine(b, now)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
};

export default BandleaderCard;
