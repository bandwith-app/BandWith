/**
 * Gear, first of all (2.0): what goes to the next gig, ticked off while loading, whoever packs it. The kit
 * and the ticks are the gig's own (GigKitSection), the same as on its page. Before the kit, what of it is
 * broken or missing, so nobody finds out at the venue; the rest that is broken comes last.
 */
import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Box, Calendar } from '@/app/components/icons';
import { FitText } from '@/app/components/bw/FitText';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { EmptyState, SkeletonRows } from '@/app/components/ui/EmptyState';
import { BigDate } from '@/app/components/strong/BigDate';
import { PaneHead } from '@/app/components/bw/PaneHead';
import { IconButton } from '@/app/components/bw/Screen';
import { BesidePane } from '@/app/components/bw/BesidePane';
import { HubRow } from '@/app/components/band/hub/HubGroup';
import { HomeLabel } from '@/app/components/home/HomeLabel';
import { useKeptPart } from '@/app/components/bw/keptPart';
import { GigKitSection } from '@/app/components/event/GigKitSection';
import { gearStatusLabel, kitGigDate } from './KitParts';
import type { EventGearKit, GearKitItemLink, KitGig } from '@/lib/gearKits';
import type { InventoryItem } from '@/lib/services/inventory';
import { todayLocal } from '@/lib/dates';
import { daysTo } from '@/lib/bandTodoList';
import { useT } from '@/lib/i18n';

/** The page back to its start: the gig just picked is on top, under a header that stays. */
const toTop = (from: HTMLElement | null) => {
  for (let el = from?.parentElement; el; el = el.parentElement) if (el.scrollTop > 0) el.scrollTop = 0;
};

/** Gigs to pick from, the soonest first. */
const GIGS = 4;
export const comingGearGigs = (gigs: KitGig[]) => gigs.filter((g) => g.date).slice(0, GIGS);

export const NextGigGear: React.FC<{
  bandId: string;
  canEdit: boolean;
  gigs: KitGig[];
  uses: EventGearKit[];
  links: GearKitItemLink[];
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  /** A kit went on a gig, or off it: read again. */
  onKits: () => void;
  /** In repair or missing, wherever they go. */
  needsLook: InventoryItem[];
  ownerName: (id: string) => string;
  onOpenItem: (item: InventoryItem) => void;
  onOpenGig?: (eventId: string) => void;
  /** iPhone Duo as a laptop: the gig's name goes up on the Display, its kit stays under the thumbs. */
  display?: HTMLElement | null;
  /** The bar at the page's foot: "Pick a kit" goes there while the gig has none. On two columns it is the gig's own, beside the list. */
  foot: HTMLElement | null;
  /** Two columns: the gigs are the list, the one picked and what goes with it stand beside it. */
  beside?: boolean;
  /** No coming gig is said on the right (HubLayout's start), not here. */
  quiet?: boolean;
  /** The item open there instead (one of the broken ones): its row is the lit one. */
  openItemId?: string | null;
  /** Another gig is picked: what is open over it closes first (`pick` runs when it may). */
  onPickGig?: (pick: () => void) => void;
}> = ({ bandId, canEdit, gigs, uses, links, loading, failed, onRetry, onKits, needsLook, ownerName, onOpenItem, onOpenGig, display, foot, beside = false, quiet = false, openItemId = null, onPickGig }) => {
  const t = useT();
  const [picked, setPicked] = useState<string | null>(null);
  const [besideFoot, setBesideFoot] = useState<HTMLElement | null>(null);
  const head = useRef<HTMLElement>(null);
  const kit = useKeptPart();
  const today = todayLocal();
  const near = comingGearGigs(gigs);
  const gig = near.find((g) => g.id === picked) ?? near[0] ?? null;
  const day = (g: KitGig) => {
    const n = daysTo(g.date, today);
    return n === 0 ? t('Today') : n === 1 ? t('Tomorrow') : kitGigDate(g.date);
  };
  const kitIds = new Set(uses.filter((u) => u.event_id === gig?.id).map((u) => u.kit_id));
  const hasKit = kitIds.size > 0;
  const goes = new Set(links.filter((l) => kitIds.has(l.kit_id)).map((l) => l.inventory_id));
  const inKit = needsLook.filter((i) => goes.has(i.id));
  const others = needsLook.filter((i) => !goes.has(i.id));
  const rows = (list: InventoryItem[]) => (
    <ul className="flex flex-col rounded-[24px] overflow-hidden bg-card divide-y divide-border">
      {list.map((i) => (
        <HubRow
          key={i.id}
          icon={<Box />}
          title={i.name}
          attention
          line={[gearStatusLabel(i.status), i.owner_id ? ownerName(i.owner_id) : t('The band’s'), i.location?.trim()].filter(Boolean).join(' · ')}
          open={beside && openItemId === i.id}
          onClick={() => onOpenItem(i)}
        />
      ))}
    </ul>
  );
  const name = gig && (
    <button
      type="button"
      onClick={() => onOpenGig?.(gig.id)}
      disabled={!onOpenGig}
      data-hub-row
      className="w-full flex items-start justify-between gap-3 text-left rounded-[8px] focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {/* The gig as on Home and in Calendar: its day in dots, then its name. */}
      <span className="flex-1 min-w-0 flex flex-col gap-3">
        <BigDate date={gig.date} size={56} plain />
        <FitText as="span" text={gig.title} sizes={display ? [32, 28, 24, 20] : [28, 24, 20]} maxLines={2} wholeWords className="bw-display !leading-[0.95]" />
      </span>
      {onOpenGig && <ArrowUpRight className="w-6 h-6 shrink-0 mt-1" aria-hidden />}
    </button>
  );
  const besideHead = gig && (
    <PaneHead
      title={gig.title}
      facts={day(gig)}
      leading={<BigDate date={gig.date} size={56} plain />}
      stacks
      actions={onOpenGig && <IconButton label={t('Open gig')} icon={<ArrowUpRight />} onClick={() => onOpenGig(gig.id)} />}
    />
  );
  /** The gig on top and what goes to it. */
  const taken = gig && (
    <section ref={head} className="flex flex-col gap-4" aria-label={t('For the next gig')} data-testid="next-gig-gear">
      {beside ? null : display ? createPortal(name, display) : name}
      {inKit.length > 0 && (
        <div role="group" aria-label={t('Fix before this gig')} className="flex flex-col gap-3 py-2" data-testid="kit-needs-look">
          <HomeLabel meta={String(inKit.length)}>{t('Fix before this gig')}</HomeLabel>
          {rows(inKit)}
        </div>
      )}
      <div ref={kit.slot} className="contents" />
      {!hasKit && !canEdit && !failed && (
        <EmptyState>{t('No kit for this gig yet. The admins choose what goes.')}</EmptyState>
      )}
    </section>
  );
  return (
    <div className="flex flex-col gap-8 pb-4">
      {/* Beside the list or in it: the same one, with the new kit being written in it. */}
      {gig && !loading && kit.keep(<GigKitSection key={gig.id} eventId={gig.id} bandId={bandId} canEdit={canEdit} onKits={onKits} small foot={beside ? besideFoot : foot} />)}
      {loading ? (
        <SkeletonRows lead="box" />
      ) : !gig ? (
        failed ? (
          <LoadFailed message={t('Couldn’t load your gigs')} onRetry={onRetry} />
        ) : (
          quiet ? null : <EmptyState title={t('No gigs coming up')}>{t('When there is one, what to take shows here.')}</EmptyState>
        )
      ) : (
        beside ? <BesidePane label={gig.title} head={besideHead} foot={setBesideFoot}>{taken}</BesidePane> : taken
      )}
      {/* One gig at a time is on top; the others are rows to open, as in Riders & stage. */}
      {!loading && (near.length > 1 || (beside && near.length > 0)) && (
        <section aria-label={t('Coming gigs')} className="flex flex-col gap-3">
          <HomeLabel>{t('Coming gigs')}</HomeLabel>
          <ul className="flex flex-col rounded-[24px] overflow-hidden bg-card divide-y divide-border">
            {near.filter((g) => beside || g !== gig).map((g) => (
              <HubRow
                key={g.id}
                icon={<Calendar />}
                title={g.title}
                line={day(g)}
                open={beside && !openItemId && g === gig}
                onClick={() => {
                  const pick = () => {
                    setPicked(g.id);
                    toTop(head.current);
                  };
                  if (onPickGig) onPickGig(pick);
                  else pick();
                }}
              />
            ))}
          </ul>
        </section>
      )}
      {!loading && others.length > 0 && (
        <section aria-label={inKit.length > 0 ? t('Also broken or missing') : t('Broken or missing')} className="flex flex-col gap-3">
          <HomeLabel meta={String(others.length)}>{inKit.length > 0 ? t('Also broken or missing') : t('Broken or missing')}</HomeLabel>
          {rows(others)}
        </section>
      )}
    </div>
  );
};
