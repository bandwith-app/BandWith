import React, { useState } from 'react';
import { AlertTriangle, X } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { billingDoor, openBilling } from '@/lib/billingDoor';
import { cardRefused, oneTooMany } from '@/lib/plans';
import { ownPlanLine, planLine } from '@/lib/planText';
import { usePlan } from '@/lib/usePlan';
import { useT } from '@/lib/i18n';
import { useCardOpen } from '@/app/hooks/useCardOpen';

const dismissKey = (bandId: string, until: string | null) => `bw-card-refused:${bandId}:${until ?? ''}`;
const isDismissed = (key: string) => {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
};

/**
 * The payer's card was refused (walk 12-28, G5): at the top of Home, for whoever pays, admin or not, with the last day
 * and the way to the card. It stays while the plan can still be kept; after that day it can be put away. With another admin
 * paying for the band now (347), theirs is one too many: to cancel, never to update. The same for one that was refunded
 * and still runs: it charges again.
 */
export const CardRefusedCard: React.FC<{ bandId: string; onOpenPlan?: () => void }> = ({ bandId, onOpenPlan }) => {
  const t = useT();
  const ent = usePlan(bandId);
  const [hidden, setHidden] = useState(false);
  const [opening, setOpening] = useState(false);
  const card = useCardOpen(onOpenPlan);
  const billing = ent?.enforced ? ent.billing : null;
  const refunded = billing?.state === 'refunded';
  const tooMany = oneTooMany(billing);
  if (!billing || !(cardRefused(billing) || refunded || tooMany)) return null;
  // Somebody can want to keep both: said again when it is charged again.
  const over = billing.state === 'unpaid' || (tooMany && (billing.state === 'active' || billing.state === 'paused'));
  const key = dismissKey(bandId, billing.until ?? billing.renewsAt);
  if (over && (hidden || isDismissed(key))) return null;

  // Where the card can't be changed from this device, the plan's page says where it was bought.
  const door = billingDoor(billing.source);
  const update = async () => {
    if (opening) return;
    setOpening(true);
    const how = await openBilling(billing.source, bandId).catch(() => null);
    setOpening(false);
    if (!how) onOpenPlan?.();
  };
  const dismiss = () => {
    try {
      localStorage.setItem(key, '1');
    } catch {
      /* storage blocked: hidden for this visit */
    }
    setHidden(true);
  };

  return (
    <div {...card} role="note" className="bg-card text-card-foreground rounded-[24px] p-4 flex items-start gap-3" data-testid="plan-card-refused-home">
      <AlertTriangle aria-hidden className="w-[22px] h-[22px] shrink-0 mt-0.5" />
      <div className="flex flex-col items-start gap-3 min-w-0 flex-1">
        <span className="bw-body-md">{ownPlanLine(ent) ?? planLine(ent, new Date())}</span>
        <PillButton size="sm" variant="outline" fullWidth={false} data-card-primary onClick={() => (door ? void update() : onOpenPlan?.())} loading={opening}>
          {!door ? t('See your plan') : tooMany ? t('Cancel yours') : refunded ? t('Cancel plan') : t('Update card')}
        </PillButton>
      </div>
      {over && (
        <button
          type="button"
          onClick={dismiss}
          aria-label={t('Dismiss plan reminder')}
          className="size-11 -m-2 rounded-full flex items-center justify-center shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X aria-hidden className="w-[18px] h-[18px]" />
        </button>
      )}
    </div>
  );
};

export default CardRefusedCard;
