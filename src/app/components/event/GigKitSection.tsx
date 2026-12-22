/**
 * The gig's gear kit (Figma "Event detail / Gig – Rider & stage": "GEAR KIT ·
 * FROM INVENTORY", the kit chip, how many items need a look, each item's
 * status). Self-contained: loads its own data (migration 094), so the event
 * detail only places it. Admins pick or change the kit here.
 *
 * 12-20 feedback case 264: with no kit in the band yet, admins see a Gear row "No kit yet" with
 * "Make a gear kit" (the new kit goes on this gig); a read that failed says so, with Try again.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Check, Loader2 } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { BwSheet, FormError, PillButton } from '@/app/components/bw';
import { SectionTitle } from './parts';
import { KitItemRow, KitReadyMeter, kitCountsLine } from '@/app/components/gear/KitParts';
import { summarizeKit, type KitSummary } from '@/lib/gearKits';
import { loadGigKits, removeKitFromGig, addKitToGig, createKit, type GigKits } from '@/lib/services/gearKits';
import { KitEditorSheet, type KitEditorValue } from '@/app/components/gear/KitSheets';
import { isRefusal } from '@/lib/saveAction';
import { useT } from '@/lib/i18n';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { userMessage } from '@/lib/userError';

const SHOWN = 6;

export const GigKitSection: React.FC<{ eventId: string; bandId: string; canEdit: boolean }> = ({ eventId, bandId, canEdit }) => {
  const t = useT();
  const [data, setData] = useState<GigKits | null>(null);
  // Dec 20 feedback 263, 316: a failed read keeps the section, in the app's words.
  const [loadError, setLoadError] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [making, setMaking] = useState(false);
  const [makeSaving, setMakeSaving] = useState(false);
  const [makeError, setMakeError] = useState<string | null>(null);
  const [makeRefused, setMakeRefused] = useState(false);
  // A kit made here but not yet put on the gig (the link failed): a retry only links it.
  const madeKitId = useRef<string | null>(null);

  const load = useCallback(async () => {
    const { data: next, error } = await loadGigKits(eventId, bandId);
    if (error) setLoadError(true);
    else {
      setLoadError(false);
      setData(next);
    }
  }, [eventId, bandId]);

  useEffect(() => {
    load();
  }, [load]);

  const inventoryById = useMemo(() => new Map((data?.inventory ?? []).map((i) => [i.id, i])), [data]);
  const summaries = useMemo(() => {
    const m = new Map<string, KitSummary>();
    for (const k of data?.kits ?? []) m.set(k.id, summarizeKit(k.id, data!.links, inventoryById));
    return m;
  }, [data, inventoryById]);
  const linkedIds = useMemo(() => new Set((data?.uses ?? []).map((u) => u.kit_id)), [data]);
  const gigKits = (data?.kits ?? []).filter((k) => linkedIds.has(k.id));

  const toggle = async (kitId: string) => {
    if (busyId) return;
    const linked = linkedIds.has(kitId);
    setBusyId(kitId);
    setPickError(null);
    const { error } = linked ? await removeKitFromGig(kitId, eventId) : await addKitToGig(kitId, eventId);
    setBusyId(null);
    if (error) {
      setPickError(userMessage(error, t('Not saved')));
      return;
    }
    setData((prev) =>
      prev
        ? { ...prev, uses: linked ? prev.uses.filter((u) => u.kit_id !== kitId) : [...prev.uses, { kit_id: kitId, event_id: eventId }] }
        : prev,
    );
  };

  // Case 264: a new kit made from this gig goes on this gig.
  /** True when made and on the gig (the kit sheet's leave question waits for it). */
  const makeKit = async (value: KitEditorValue): Promise<boolean> => {
    setMakeSaving(true);
    setMakeError(null);
    let kitId = madeKitId.current;
    if (!kitId) {
      const made = await createKit(bandId, value.name, value.notes, value.itemIds);
      if (made.error || !made.data) {
        setMakeSaving(false);
        setMakeError(userMessage(made.error, t('Could not save the kit.')));
        setMakeRefused(isRefusal(made.error));
        return false;
      }
      kitId = made.data.id;
      madeKitId.current = kitId;
    }
    const linked = await addKitToGig(kitId, eventId);
    setMakeSaving(false);
    if (linked.error) {
      // The kit exists but isn't on the gig: said in the sheet, which stays open; the list
      // reloads as it closes (then Pick a kit can put it on the gig).
      setMakeError(userMessage(linked.error, t('Could not add the kit to the gig.')));
      return false;
    }
    madeKitId.current = null;
    setMaking(false);
    void load();
    return true;
  };

  // 12-20 feedback 263: the gear didn't load; the section stays and says so, to members too.
  if (loadError) {
    const retry = async () => {
      setRetrying(true);
      await load();
      setRetrying(false);
    };
    return (
      <section className="flex flex-col gap-6" aria-label={t('Gear kit')}>
        <SectionTitle title={t('GEAR KIT')} />
        <LoadFailed compact message={t('Couldn’t load the gear')} onRetry={() => void retry()} retrying={retrying} />
      </section>
    );
  }
  if (!data) return null;
  const noKitYet = canEdit && gigKits.length === 0 && data.kits.length === 0;
  if (noKitYet)
    return (
      <section className="flex flex-col gap-3" aria-label={t('Gear')}>
        <SectionTitle title={t('GEAR KIT')} />
        <div className="rounded-[16px] border-[1.5px] border-dashed border-border p-4 flex items-center gap-3 flex-wrap">
          <Box className="w-5 h-5 shrink-0 text-muted-foreground" />
          <span className="flex-1 min-w-[10rem] flex flex-col gap-1">
            <span className="bw-body-sm text-muted-foreground">{t('No kit yet')}</span>
            {/* No gear in the band yet: a kit would be empty, so it says where to add gear first. */}
            {data.inventory.length === 0 && <span className="bw-body-sm text-muted-foreground">{t('Add your gear in Gear & inventory first, then make a kit here.')}</span>}
          </span>
          {data.inventory.length > 0 && (
            <PillButton size="md" variant="dark" fullWidth={false} onClick={() => setMaking(true)}>
              {t('Make a gear kit')}
            </PillButton>
          )}
        </div>
        <KitEditorSheet
          open={making}
          kit={null}
          initialItemIds={[]}
          inventory={data.inventory}
          saving={makeSaving}
          error={makeError}
          refused={makeRefused}
          zIndex={120}
          onClose={() => {
            setMaking(false);
            madeKitId.current = null;
            if (makeError) void load();
            setMakeError(null);
            setMakeRefused(false);
          }}
          onSave={makeKit}
        />
      </section>
    );
  // Nothing to show: no kit on this gig and no way to add one.
  if (gigKits.length === 0 && (!canEdit || data.kits.length === 0)) return null;

  return (
    <section className="flex flex-col gap-6" aria-label={t('Gear kit')}>
      <SectionTitle
        title={t('GEAR KIT')}
        actionLabel={canEdit ? (gigKits.length > 0 ? t('CHANGE') : t('PICK A KIT')) : undefined}
        onAction={canEdit ? () => setPicking(true) : undefined}
      />

      {gigKits.length === 0 ? (
        <button
          type="button"
          onClick={() => setPicking(true)}
          className="rounded-[16px] border-[1.5px] border-dashed border-border p-4 flex items-center gap-3 text-left text-muted-foreground hover:text-foreground"
        >
          <Box className="w-5 h-5 shrink-0" />
          <span className="bw-body-sm">{t('Pick a kit from your inventory: its items go with the band on this date.')}</span>
        </button>
      ) : (
        gigKits.map((kit) => {
          const s = summaries.get(kit.id)!;
          const needs = s.total - s.ready;
          const items = expanded ? s.items : s.items.slice(0, SHOWN);
          return (
            <div key={kit.id} className="bg-card rounded-[16px] p-4 flex flex-col gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center h-7 px-3 rounded-full bg-foreground text-background bw-label-xs max-w-full truncate">{kit.name}</span>
                <span className={cn('bw-label-xs', needs > 0 ? 'text-destructive' : 'text-muted-foreground')}>
                  {needs === 0 ? t('All ready') : needs === 1 ? t('1 needs a look') : t('{count} need a look', { count: needs })}
                </span>
                <span className="flex-1" />
                <span className="bw-label-xs text-muted-foreground">{kitCountsLine(s)}</span>
              </div>
              <KitReadyMeter items={s.items} ready={s.ready} total={s.total} />
              {s.items.length > 0 && (
                <ul className="flex flex-col divide-y divide-border">
                  {items.map((item) => (
                    <KitItemRow key={item.id} item={item} compact />
                  ))}
                </ul>
              )}
              {s.items.length > SHOWN && (
                <button type="button" onClick={() => setExpanded((v) => !v)} className="self-start h-9 bw-button-sm text-muted-foreground hover:text-foreground">
                  {expanded ? t('Show less') : t('+ {count} MORE ITEMS', { count: s.items.length - SHOWN })}
                </button>
              )}
            </div>
          );
        })
      )}

      <BwSheet
        portal
        open={picking}
        onClose={() => setPicking(false)}
        overline={t('Gear kit')}
        title={t('Kit for this gig')}
        zIndex={120}
        footer={<PillButton variant="white" onClick={() => setPicking(false)}>{t('Done')}</PillButton>}
      >
        <div className="flex flex-col gap-4">
          {pickError && <FormError>{pickError}</FormError>}
          <ul className="flex flex-col rounded-[24px] bg-white/[0.06] px-4 divide-y divide-white/10">
            {(data?.kits ?? []).map((kit) => {
              const on = linkedIds.has(kit.id);
              const s = summaries.get(kit.id)!;
              return (
                <li key={kit.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    disabled={!!busyId}
                    onClick={() => toggle(kit.id)}
                    className="w-full flex items-center gap-3 py-3 text-left disabled:opacity-60"
                  >
                    <span className="flex-1 min-w-0 flex flex-col gap-1">
                      <span className="bw-body-md font-semibold leading-tight truncate">{kit.name}</span>
                      <span className="bw-label-xs opacity-60">{kitCountsLine(s)} · {t('{ready}/{total} ready', { ready: s.ready, total: s.total })}</span>
                    </span>
                    {busyId === kit.id ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <span className={cn('h-8 px-3 rounded-full inline-flex items-center gap-1.5 bw-label-xs shrink-0', on ? 'bg-white text-black' : 'border border-white/40')}>
                        {on && <Check className="w-3.5 h-3.5" />}
                        {on ? t('Kit added') : t('Add kit')}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </BwSheet>
    </section>
  );
};

export default GigKitSection;
