import React from 'react';
import { Check } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { bandleaderBandLine, type BandleaderAdvice, type BandleaderOffer } from '@/lib/bandleader';
import { useT } from '@/lib/i18n';

/**
 * Settings → Plan → Bandleader (paid plans L5, plan §0.2). Admins of two or
 * more bands only: each band they run, who pays for it, and whether one Pro
 * band would cost less. No prices and no buy button (checkout comes in L7).
 */
export const BandleaderCard: React.FC<{ offer: BandleaderOffer; advice: BandleaderAdvice; currentBandId: string }> = ({ offer, advice, currentBandId }) => {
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
      <p className={cn('bw-body-sm rounded-[16px] px-3 py-2', advice.kind === 'pro_cheaper' ? 'bg-accent text-accent-foreground' : 'bg-foreground/[0.05]')} data-advice={advice.kind}>
        {advice.text}
      </p>
      <ul className="flex flex-col" aria-label={t('Bands you run')}>
        {offer.bands.map((b) => (
          <li
            key={b.bandId}
            className="flex items-start gap-3 py-2.5 border-t border-foreground/[0.08] first:border-t-0"
            aria-current={b.bandId === currentBandId ? 'true' : undefined}
          >
            <span aria-hidden className={cn('mt-0.5 w-[18px] h-[18px] shrink-0 grid place-items-center rounded-full', b.covered ? 'bg-accent text-accent-foreground' : 'bg-foreground/[0.08]')}>
              {b.covered && <Check className="w-3 h-3" />}
            </span>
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
