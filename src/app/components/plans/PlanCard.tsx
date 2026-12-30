import React from 'react';
import { ArrowUpRight, Check, ChevronRight, Crown } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { usePlan } from '@/lib/usePlan';
import { usePaymentOnItsWay } from '@/lib/planArrival';
import { planLine, planName, planUpgradeShown } from '@/lib/planText';
import { useT } from '@/lib/i18n';

interface PlanCardProps {
  bandId: string;
  bandName: string;
  /** Opens Settings → Plan (the plan, its meters and, for admins, the ways to pay). */
  onOpen: () => void;
  /** The open section of a two-pane Settings (Duo open, book). */
  selected?: boolean;
  className?: string;
}

/**
 * The band's plan on the first level of the settings (owner, 12-13): the top
 * of the Account hub and of App settings, set apart from the plain rows like
 * the plan card of other apps. The Ink card of Settings → Plan, with the
 * plan's name and its line; an admin of a Free band gets the Lime Upgrade
 * call under the text once the plans are on. Members see the plan only, never billing. The
 * whole card is one button: buying and managing stay on Settings → Plan,
 * which keeps the store and web rules (no prices here, no web link on iOS).
 */
export const PlanCard: React.FC<PlanCardProps> = ({ bandId, bandName, onOpen, selected = false, className }) => {
  const t = useT();
  const ent = usePlan(bandId);
  // Just paid: the plan is on its way, so nothing here sells one (walk 12-28, G3).
  const { payment } = usePaymentOnItsWay(ent?.isAdmin ? bandId : null);
  // Nor beside the page it would open (tablet, Duo): that one has the lime button.
  const upgrade = planUpgradeShown(ent) && !payment && !selected;
  return (
    <button
      type="button"
      data-testid="plan-card"
      onClick={onOpen}
      aria-current={selected ? 'page' : undefined}
      className={cn(
        'bg-card text-card-foreground rounded-[24px] p-5 w-full text-left flex flex-col gap-1.5 transition-transform active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        // 2.0 (ASPETTO): black is the music's. The plan is a card like the others; Upgrade is its lime call.
        // Open beside its list: lit as every row is.
        selected && 'bw-row-open',
        className,
      )}
    >
      {/* Whole, on as many lines as the band's name takes. */}
      <span className="bw-label-sm text-muted-foreground [overflow-wrap:anywhere]">
        {t('Your band’s plan')} · {bandName}
      </span>
      <span className="flex items-center gap-2 min-w-0">
        <Crown aria-hidden className="w-[22px] h-[22px] shrink-0" />
        <span className="bw-h3 flex-1 min-w-0 [overflow-wrap:anywhere]">{planName(ent)}</span>
        {selected ? <Check aria-hidden className="w-5 h-5 shrink-0" /> : !upgrade && <ChevronRight aria-hidden className="w-[18px] h-[18px] shrink-0" />}
      </span>
      <span className="bw-body-sm text-muted-foreground">{payment ? (payment.mine ? t('Payment received, turning your plan on') : t('A payment for this plan is on its way')) : planLine(ent, new Date())}</span>
      {/* Owner 12-13: the call under the text, so the card reads top to bottom. */}
      {upgrade && (
        <span
          data-testid="plan-card-upgrade"
          className="mt-2 h-11 px-5 rounded-full bg-accent text-accent-foreground bw-button-sm flex items-center justify-center gap-1.5 w-full"
        >
          {t('Upgrade')}
          <ArrowUpRight aria-hidden className="w-4 h-4" />
        </span>
      )}
    </button>
  );
};

export default PlanCard;
