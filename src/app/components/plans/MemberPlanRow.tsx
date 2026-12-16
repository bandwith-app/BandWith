import React from 'react';
import { Crown } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { usePlan } from '@/lib/usePlan';
import { planName } from '@/lib/planText';
import type { Entitlements } from '@/lib/plans';
import { useT } from '@/lib/i18n';
import { CARD, IconTile, ROW, RowText } from '@/app/components/settings/rows';

/**
 * A member's view of the band's plan (UX audit 12-15, E-4 + W-5): one plain
 * line, not a button. The plan page only repeated the same card for them;
 * nothing there is theirs to change, and they never pay for the band.
 * A member who pays (a Bandleader plan of theirs covers this band) keeps the
 * plan card, which opens the page with Manage subscription.
 */
export function memberPlanRowShown(ent: Entitlements | null | undefined): boolean {
  return !!ent && !ent.isAdmin && !ent.isPayer;
}

export const MemberPlanRow: React.FC<{ bandId: string; bandName: string; className?: string }> = ({ bandId, bandName, className }) => {
  const t = useT();
  const ent = usePlan(bandId);
  return (
    <div data-testid="member-plan-row" className={cn(CARD, ROW, className)}>
      <IconTile>
        <Crown />
      </IconTile>
      <RowText
        title={t('{band} is on {plan}', { band: bandName, plan: planName(ent) })}
        hint={t('Your admin manages the plan; you never pay for the band.')}
      />
    </div>
  );
};
