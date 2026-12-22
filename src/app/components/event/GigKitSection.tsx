/**
 * The gig's gear kit (Figma "Event detail / Gig – Rider & stage": "GEAR KIT ·
 * FROM INVENTORY", the kit chip, how many items need a look, each item's
 * status). Self-contained: loads its own data (migration 094), so the event
 * detail only places it. Admins pick or change the kit here.
 *
 * 12-20 feedback case 264: with no kit in the band yet, admins see a Gear row "No kit yet" with
 * "Make a gear kit" (the new kit goes on this gig); a read that failed says so, with Try again.
 *
 * Owner, Dec 22: whoever is on the gig ticks the kit off while loading the van (GigPackingList).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Check, Loader2 } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { BwSheet, FormError, PillButton } from '@/app/components/bw';
import { SectionTitle } from './parts';
import { kitCountsLine } from '@/app/components/gear/KitParts';
import { useGearForKit } from '@/app/components/gear/useAddGear';
import { summarizeKit, type GearKit, type KitSummary } from '@/lib/gearKits';
import { useOptionalAuth } from '@/lib/AuthContext';
import { isTransientSyncError } from '@/lib/offline/syncQueue';
import { isOfflineError } from '@/lib/offline/networkErrors';
import { onAppResume } from '@/lib/appResume';
import { getCacheKey, getOfflineItem, setOfflineItem } from '@/lib/offline/storage';
import { useAlive } from '@/lib/useAlive';
import { GigPackingList } from './GigPackingList';
import { useGigPacked } from './useGigPacked';
import { loadGigKits, removeKitFromGig, addKitToGig, createKit, updateKit, type GigKits } from '@/lib/services/gearKits';
import { KitEditorSheet, type KitEditorValue } from '@/app/components/gear/KitSheets';
import { isRefusal } from '@/lib/saveAction';
import { useT } from '@/lib/i18n';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { userMessage } from '@/lib/userError';

export const GigKitSection: React.FC<{ eventId: string; bandId: string; canEdit: boolean }> = ({ eventId, bandId, canEdit }) => {
  const t = useT();
  const [data, setData] = useState<GigKits | null>(null);
  // Dec 20 feedback 263, 316: a failed read keeps the section, in the app's words.
  const [loadError, setLoadError] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [makeSaving, setMakeSaving] = useState(false);
  const [makeError, setMakeError] = useState<string | null>(null);
  const [makeRefused, setMakeRefused] = useState(false);
  // A kit made here but without its items, or not yet on the gig: a retry goes on from there, never makes another.
  // `itemIds` null: how many of them went in isn't known, so the kit is read first.
  const made = useRef<{ kit: GearKit; itemIds: string[] | null; saved: string } | null>(null);

  const alive = useAlive();
  const myId = useOptionalAuth()?.user?.id ?? null;
  const packing = useGigPacked(eventId, bandId, myId);
  const kept = getCacheKey(myId, bandId, `gig-kit:${eventId}`);
  /** The reads asked, the newest one shown, how many have no answer yet, and what is on screen. */
  const now = useRef({ asked: 0, shown: 0, open: 0, data: null as GigKits | null });
  /** On screen, and on the phone for when there is no signal. */
  const keep = useCallback(
    (next: GigKits) => {
      now.current.data = next;
      setData(next);
      void setOfflineItem(kept, next);
    },
    [kept],
  );

  const load = useCallback(async () => {
    const gig = now.current;
    const turn = ++gig.asked;
    gig.open += 1;
    const asking = loadGigKits(eventId, bandId);
    // The van is often loaded where the signal is weak or gone: the kit as this device last saw it,
    // until the server answers.
    const before = await getOfflineItem<GigKits>(kept);
    if (before && alive.current && gig === now.current && !gig.data) {
      gig.data = before;
      setData(before);
      setLoadError(false);
    }
    const { data: next, error } = await asking;
    gig.open -= 1;
    // An older read that comes back late says nothing.
    if (!alive.current || gig !== now.current || turn < gig.shown) return;
    setLoadError(!next && !(before && (isOfflineError(error) || isTransientSyncError(error))));
    if (next) {
      gig.shown = turn;
      keep(next);
    }
  }, [eventId, bandId, kept, keep, alive]);
  /** Changed from here and saved: a read asked before knows nothing of it, and is asked again. */
  const change = (f: (d: GigKits) => GigKits) => {
    const gig = now.current;
    if (!gig.data) return;
    gig.shown = ++gig.asked;
    keep(f(gig.data));
    if (gig.open > 0) void load();
  };
  const addForKit = useGearForKit(bandId, data?.inventory ?? [], (item) => change((d) => ({ ...d, inventory: [...d.inventory.filter((i) => i.id !== item.id), item] })));

  useEffect(() => {
    now.current = { asked: 0, shown: 0, open: 0, data: null };
    setData(null);
    void load();
    // The kit may have changed while the phone was in a pocket or had no signal.
    const again = () => void load();
    const stop = onAppResume(again);
    window.addEventListener('online', again);
    return () => {
      stop();
      window.removeEventListener('online', again);
    };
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
    change((d) => ({ ...d, uses: linked ? d.uses.filter((u) => u.kit_id !== kitId) : [...d.uses, { kit_id: kitId, event_id: eventId }] }));
  };

  // Case 264: a new kit made from this gig goes on this gig.
  /** True when made and on the gig (the kit sheet's leave question waits for it). */
  const makeKit = async (value: KitEditorValue): Promise<boolean> => {
    setMakeSaving(true);
    setMakeError(null);
    const before = made.current;
    const asked = JSON.stringify(value);
    if (before?.saved !== asked) {
      if (before && !before.itemIds) await load();
      const inKit = () => (now.current.data?.links ?? []).filter((l) => l.kit_id === before!.kit.id).sort((a, b) => a.position - b.position).map((l) => l.inventory_id);
      const res = before
        ? await updateKit(before.kit, value.name, value.notes, before.itemIds ?? inKit(), value.itemIds)
        : await createKit(bandId, value.name, value.notes, value.itemIds);
      if (res.data) made.current = { kit: res.data, itemIds: res.error ? null : value.itemIds, saved: res.error ? '' : asked };
      if (res.error || !res.data) {
        setMakeSaving(false);
        setMakeError(userMessage(res.error, t('Could not save the kit.')));
        setMakeRefused(isRefusal(res.error));
        if (before && made.current === before) made.current = { ...before, itemIds: null, saved: '' };
        return false;
      }
    }
    const linked = await addKitToGig(made.current!.kit.id, eventId);
    setMakeSaving(false);
    if (linked.error) {
      // The kit exists but isn't on the gig: said in the sheet, which stays open; the list
      // reloads as it closes (then Pick a kit can put it on the gig).
      setMakeError(userMessage(linked.error, t('Could not add the kit to the gig.')));
      return false;
    }
    made.current = null;
    setMaking(false);
    void load();
    return true;
  };

  // 12-20 feedback 263: the gear didn't load; the section stays and says so, to members too.
  if (loadError && !making) {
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
  // The kit being made stays open, also once a read finds it (or another admin's) in the band.
  if (noKitYet || making)
    return (
      <section className="flex flex-col gap-3" aria-label={t('Gear')}>
        <SectionTitle title={t('GEAR KIT')} />
        <div className="rounded-[16px] border-[1.5px] border-dashed border-border p-4 flex items-center gap-3 flex-wrap">
          <Box className="w-5 h-5 shrink-0 text-muted-foreground" />
          <span className="flex-1 min-w-[10rem] flex flex-col gap-1">
            <span className="bw-body-sm text-muted-foreground">{t('No kit yet')}</span>
            {/* Also with no gear in the band yet: it is typed in the kit. */}
            <span className="bw-body-sm text-muted-foreground">{t('List what you take, and this gig shows what to pack.')}</span>
          </span>
          <PillButton size="md" variant="dark" fullWidth={false} onClick={() => setMaking(true)}>
            {t('Make a gear kit')}
          </PillButton>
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
            made.current = null;
            if (makeError) void load();
            setMakeError(null);
            setMakeRefused(false);
          }}
          onSave={makeKit}
          onAddNew={addForKit.add}
          onForgetNew={addForKit.forget}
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
        gigKits.map((kit) => <GigPackingList key={kit.id} name={kit.name} summary={summaries.get(kit.id)!} packing={packing} />)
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
