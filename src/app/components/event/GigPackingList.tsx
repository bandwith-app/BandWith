/**
 * One kit of a gig, ticked off while loading (owner, Dec 22): what needs a look first, then what
 * is still to pack, then what is in the van. Everyone on the gig sees and makes the same ticks;
 * whoever may not tick reads the kit as before.
 */
import React, { useRef, useState } from 'react';
import { cn } from '@/app/components/ui/utils';
import { DotCheckbox } from '@/app/components/ui/DotCheckbox';
import { GearRowText, KitItemRow, KitReadyMeter, kitCountsLine } from '@/app/components/gear/KitParts';
import { isItemReady, type KitSummary } from '@/lib/gearKits';
import type { InventoryItem } from '@/lib/services/inventory';
import { intlLocale, useT } from '@/lib/i18n';
import type { GigPackedControls, PackedMark } from './useGigPacked';

/** Rows before "+ 7 more items". */
const SHOWN = 6;

/** "4:12 PM", with the day when it wasn't today. */
const tickTime = (at: number): string => {
  const d = new Date(at);
  const today = d.toDateString() === new Date().toDateString();
  return d.toLocaleString(intlLocale(), { ...(today ? {} : { weekday: 'short' }), hour: 'numeric', minute: '2-digit' });
};

export const GigPackingList: React.FC<{ name: string; summary: KitSummary; packing: GigPackedControls;
  /** On the day: whose gear comes first; the rest of the kit is one tap away. Null: the kit as it is. */
  mineFirst?: string | null;
}> = ({ name, summary, packing, mineFirst }) => {
  const t = useT();
  const [expanded, setExpanded] = useState(false);
  const { items, total, ready } = summary;
  const { loaded, may, markOf, toggle } = packing;
  const needs = total - ready;
  const done = items.filter((i) => markOf(i.id).packed).length;

  // Each row keeps its place while it is on screen: a row that moved away as it was ticked would
  // put another one under the thumb. The order is taken when the list opens and at Show more or less.
  const places = useRef(new Map<string, number>());
  const placeOf = (i: InventoryItem) => {
    if (!loaded) return isItemReady(i.status) ? 1 : 0;
    const kept = places.current.get(i.id);
    if (kept !== undefined) return kept;
    const place = !isItemReady(i.status) ? 0 : markOf(i.id).packed ? 2 : 1;
    places.current.set(i.id, place);
    return place;
  };
  const sorted = items.map((i) => ({ i, place: placeOf(i) })).sort((a, b) => a.place - b.place).map((x) => x.i);
  const mine = mineFirst ? sorted.filter((i) => i.owner_id === mineFirst) : [];
  const ordered = mine.length > 0 ? [...mine, ...sorted.filter((i) => i.owner_id !== mineFirst)] : sorted;
  const folded = mine.length > 0 ? mine.length : SHOWN;
  const shown = expanded ? ordered : ordered.slice(0, folded);

  const saidOf = (item: InventoryItem, mark: PackedMark): string => {
    if (!mark.packed) return item.location?.trim() ?? '';
    const who = mark.by === 'me' ? t('You') : mark.by;
    return [
      isItemReady(item.status) ? t('Packed') : t('Packed anyway'),
      who,
      mark.at && tickTime(mark.at),
      mark.waiting && t('Waiting for signal'),
    ]
      .filter(Boolean)
      .join(' · ');
  };

  return (
    <div className="bg-card rounded-[16px] p-4 flex flex-col gap-3" data-testid="gig-packing">
      <div className="flex items-center gap-x-2 gap-y-1 flex-wrap">
        <span className="inline-flex items-center min-h-7 px-3 py-1 rounded-full bg-foreground text-background bw-label-xs max-w-full [overflow-wrap:anywhere]">{name}</span>
        <span className={cn('bw-label-xs', needs > 0 ? 'text-destructive' : 'text-muted-foreground')}>
          {needs === 0 ? t('All ready') : needs === 1 ? t('1 needs a look') : t('{count} need a look', { count: needs })}
        </span>
        <span className="flex-1" />
        {may && total > 0 ? (
          <span role="status" className="bw-label-xs">
            {done === total && total > 1 ? t('All {count} packed', { count: total }) : t('{done} of {total} packed', { done, total })}
          </span>
        ) : (
          <span className="bw-label-xs text-muted-foreground">{kitCountsLine(summary)}</span>
        )}
      </div>
      {!may && <KitReadyMeter items={items} ready={ready} total={total} />}
      {total > 0 && (
        <ul className="flex flex-col divide-y divide-border">
          {shown.map((item) => {
            if (!may) return <KitItemRow key={item.id} item={item} compact />;
            const mark = markOf(item.id);
            const said = saidOf(item, mark);
            return (
              <li key={item.id}>
                <button type="button" role="checkbox" aria-checked={mark.packed} onClick={() => toggle(item.id)} className="w-full min-h-14 flex items-center gap-3 py-2.5 text-left">
                  <DotCheckbox checked={mark.packed} activeColor="var(--surface-inverse)" inactiveColor="var(--muted-fg)" />
                  <GearRowText status={item.status}>
                    <span className={cn('bw-body-md font-semibold leading-tight [overflow-wrap:anywhere]', mark.packed && 'text-muted-foreground')}>
                      {item.name}
                      {Number(item.quantity) > 1 && <span className="font-normal"> ×{item.quantity}</span>}
                    </span>
                    {said && <span className="bw-label-xs text-muted-foreground [overflow-wrap:anywhere]">{said}</span>}
                  </GearRowText>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {total > folded && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => {
            places.current.clear();
            setExpanded((v) => !v);
          }}
          className="self-start min-h-11 bw-button-sm text-muted-foreground hover:text-foreground"
        >
          {expanded ? t('Show less') : t('+ {count} MORE ITEMS', { count: total - folded })}
        </button>
      )}
    </div>
  );
};
