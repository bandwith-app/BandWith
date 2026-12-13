import React from 'react';
import { ArrowUpRight, ChevronRight, Crown } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { usePlan } from '@/lib/usePlan';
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
  const upgrade = planUpgradeShown(ent);
  return (
    <button
      type="button"
      data-testid="plan-card"
      onClick={onOpen}
      aria-current={selected ? 'page' : undefined}
      className={cn(
        'dark bg-sheet text-sheet-foreground rounded-[24px] p-5 w-full text-left flex flex-col gap-1.5 transition-transform active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        // Dark theme: the other cards are dark too, so a Lime hairline keeps the plan apart.
        selected ? 'ring-[1.5px] ring-inset ring-accent' : '[html.dark_&]:ring-1 [html.dark_&]:ring-inset [html.dark_&]:ring-accent/40',
        className,
      )}
    >
      {/* The label never cuts; a long band name does. */}
      <span className="flex items-baseline gap-1.5 min-w-0 bw-label-sm text-sheet-foreground/70">
        <span className="shrink-0">{t('Your band’s plan')}</span>
        <span aria-hidden className="shrink-0">·</span>
        <span className="truncate">{bandName}</span>
      </span>
      <span className="flex items-center gap-2 min-w-0">
        <Crown aria-hidden className="w-[22px] h-[22px] text-accent shrink-0" />
        <span className="bw-h3 truncate flex-1 min-w-0">{planName(ent)}</span>
        {!upgrade && <ChevronRight aria-hidden className="w-[18px] h-[18px] shrink-0" />}
      </span>
      <span className="bw-body-sm text-sheet-foreground/85">{planLine(ent, new Date())}</span>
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
