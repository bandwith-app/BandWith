/**
 * Kit detail (Figma "Phone Next / Gear / Kit detail – status & Use for a gig",
 * right page of "Duo Next / Gear – kits"): counts, what needs a look, the
 * next gig with this kit, every item with its status, Edit and Use for a gig.
 * A trailing-pane detail: full screen on phones, the right page on the Duo
 * open, beside the list on tablets.
 */
import { LinkedText } from '@/app/components/ui/LinkedText';
import { leftScroll } from '@/app/nav/leftOpen';
import React from 'react';
import { besideList, paneMotion } from '@/lib/restingPane';
import { motion } from 'motion/react';
import { AlertCircle, ArrowUpRight, Calendar, Pencil } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { DotText, PaneHead, PillButton, ScreenHeader } from '@/app/components/bw';
import type { InventoryItem } from '@/lib/services/inventory';
import { attentionItems, type GearKit, type KitSummary } from '@/lib/gearKits';
import { useT } from '@/lib/i18n';
import { useRailLayout } from '@/lib/deviceRegions';
import { useFocusTrap } from '@/lib/focusTrap';
import { KitItemRow, PILL_WRAPS, kitGigLine } from './KitParts';

/** One number in dots, what is in the kit; the others are words beside it. */
const Count: React.FC<{ items: number; ready: number; cases: number }> = ({ items, ready, cases }) => {
  const t = useT();
  return (
    <section aria-label={t('Items')} className="flex flex-col gap-3 p-4 rounded-[24px] bg-card text-card-foreground">
      <span className="bw-label-sm text-muted-foreground">{t('Items')}</span>
      <span className="flex flex-wrap items-end gap-x-4 gap-y-2">
        <DotText text={items} size={56} air={2} label={`${t('Items')}: ${items}`} />
        <span className="flex flex-col gap-1 bw-label-md">
          <span>{`${t('Ready', { context: 'kit' })}: ${ready}`}</span>
          <span>{`${t('Cases')}: ${cases}`}</span>
        </span>
      </span>
    </section>
  );
};

export const KitDetail: React.FC<{
  kit: GearKit;
  summary: KitSummary;
  canEdit: boolean;
  /** None beside the list on two columns: there is nothing to go back to. */
  onBack?: () => void;
  onEdit: () => void;
  onUseForGig: () => void;
  onOpenGig?: (eventId: string) => void;
  /** An item: to change it, or to read where it is. */
  onOpenItem?: (item: InventoryItem) => void;
}> = ({ kit, summary, canEdit, onBack, onEdit, onUseForGig, onOpenGig, onOpenItem }) => {
  const t = useT();
  // One page: it covers the gear hub (a modal dialog). Two pages: it sits
  // beside the kit list, which stays usable (a labelled region).
  const { twoPane } = useRailLayout();
  // A modal page traps focus: in when it opens, back to the kit row on close.
  const pageRef = React.useRef<HTMLDivElement | null>(null);
  useFocusTrap(pageRef, !twoPane);
  const attention = attentionItems(summary.items);
  const needsLook = attention.length;
  const next = summary.nextGig;

  const alertTitle =
    summary.repair > 0 && summary.lost === 0
      ? summary.repair === 1
        ? t('1 item in repair')
        : t('{count} items in repair', { count: summary.repair })
      : needsLook === 1
        ? t('1 item needs a look')
        : t('{count} items need a look', { count: needsLook });
  const names = attention.slice(0, 3).map((i) => i.name).join(', ');
  const alertBody = next ? t('{items} · check it before {gig}.', { items: names, gig: next.title }) : t('{items} · check it before the next gig.', { items: names });

  return (
    <motion.div
      {...paneMotion(!onBack)}
      {...besideList(!onBack)}
      ref={pageRef}
      tabIndex={-1}
      className="bw-pane-detail fixed inset-0 z-[100] bg-background text-foreground flex flex-col outline-none"
      role={twoPane ? 'region' : 'dialog'}
      aria-modal={twoPane ? undefined : 'true'}
      aria-label={kit.name}
    >
      <div {...leftScroll('gear', `kit ${kit.id}`)} className="bw-fold-form flex-1 overflow-y-auto">
        {!onBack && <PaneHead title={kit.name} facts={t('Gear kit')} />}
        {/* On the Duo in Laptop pose the name and the count hold the Display, the rest scrolls on the Deck: no row across the fold. */}
        <div className="bg-background">
          {onBack && <ScreenHeader pane onBack={onBack} backLabel={t('Back to kits')} overline={t('Gear kit')} title={kit.name} titleSize="h1" />}
          <div className="px-4 pt-4 max-w-2xl mx-auto w-full">
            <Count items={summary.total} ready={summary.ready} cases={summary.cases} />
          </div>
        </div>

        <div className="flex flex-col gap-4 px-4 pt-4 pb-6 max-w-2xl mx-auto w-full">
          {needsLook > 0 && (
            <div className="flex gap-3 p-4 rounded-[20px] bg-card text-card-foreground" role="status">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1 min-w-0">
                <span className="bw-label-sm">{alertTitle}</span>
                <span className="bw-body-md [overflow-wrap:anywhere]">{alertBody}</span>
              </div>
            </div>
          )}

          {next && (
            <button
              type="button"
              onClick={onOpenGig ? () => onOpenGig(next.id) : undefined}
              disabled={!onOpenGig}
              className="flex items-center gap-3 p-4 rounded-[20px] bg-card text-card-foreground text-left active:scale-[var(--press-scale,0.98)] transition-transform"
            >
              <Calendar className="w-5 h-5 shrink-0" />
              <span className="flex-1 min-w-0 flex flex-col gap-1">
                <span className="flex items-center gap-2 bw-label-xs text-muted-foreground">
                  <span aria-hidden className="w-2 h-2 rounded-full bg-accent-gig shrink-0" />
                  {t('Next gig with this kit')}
                </span>
                <span className="bw-body-md font-semibold leading-tight [overflow-wrap:anywhere]">{kitGigLine(next)}</span>
              </span>
              {onOpenGig && <ArrowUpRight className="w-5 h-5 shrink-0" />}
            </button>
          )}


          {summary.items.length === 0 ? (
            <p className="bw-body-sm text-muted-foreground px-1">{canEdit ? t('No items in this kit yet. Tap Edit to pick them from your inventory.') : t('No items in this kit yet.')}</p>
          ) : (
            <ul className="flex flex-col rounded-[24px] bg-card text-card-foreground px-4 py-1 divide-y divide-border">
              {[...attention, ...summary.items.filter((i) => !attention.includes(i))].map((item) => (
                <KitItemRow key={item.id} item={item} onOpen={onOpenItem ? () => onOpenItem(item) : undefined} />
              ))}
            </ul>
          )}

          {kit.notes && <p className="bw-body-sm text-muted-foreground whitespace-pre-line [overflow-wrap:anywhere] px-1"><LinkedText text={kit.notes} /></p>}
        </div>
      </div>

      {canEdit && (
        <div className="bw-pane-col shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
          <div className="flex flex-wrap gap-3 max-w-2xl mx-auto w-full">
            <PillButton variant="outline" icon={<Pencil className="w-4 h-4" />} onClick={onEdit} className={cn(PILL_WRAPS, 'flex-1 min-w-fit')}>
              {t('Edit')}
            </PillButton>
            <PillButton spoken={t('Use for a gig')} icon={<Calendar className="w-4 h-4" />} onClick={onUseForGig} className={cn(PILL_WRAPS, 'flex-1 min-w-fit')}>
              {t('Choose gig')}
            </PillButton>
          </div>
        </div>
      )}
    </motion.div>
  );
};
