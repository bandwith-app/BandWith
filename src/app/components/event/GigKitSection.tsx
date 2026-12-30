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
import { useWhenSent } from '@/lib/offline/useWhenSent';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, Check, Loader2, Plus } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { BwSheet, FormError, PillButton } from '@/app/components/bw';
import { EditAction, SectionTitle } from './parts';
import { HomeLabel } from '@/app/components/home/HomeLabel';
import { PILL_WRAPS, kitCountsLine } from '@/app/components/gear/KitParts';
import { generateClientId } from '@/lib/offline/syncQueue';
import { useGearForKit } from '@/app/components/gear/useAddGear';
import { countItems, isItemReady, summarizeKit, type KitSummary } from '@/lib/gearKits';
import type { InventoryItem } from '@/lib/services/inventory';
import { useOptionalAuth } from '@/lib/AuthContext';
import { isTransientSyncError } from '@/lib/offline/syncQueue';
import { isOfflineError } from '@/lib/offline/networkErrors';
import { onAppResume } from '@/lib/appResume';
import { getCacheKey, getOfflineItem, setOfflineItem } from '@/lib/offline/storage';
import { useAlive } from '@/lib/useAlive';
import { DetailTile } from './DetailTiles';
import { GigPackingList } from './GigPackingList';
import { useGigPacked } from './useGigPacked';
import { loadGigKits, removeKitFromGig, addKitToGig, createKit, type GigKits } from '@/lib/services/gearKits';
import { KitEditorSheet, type KitEditorValue } from '@/app/components/gear/KitSheets';
import { isRefusal } from '@/lib/saveAction';
import { useT } from '@/lib/i18n';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { userMessage } from '@/lib/userError';
import { EmptyState } from '@/app/components/ui/EmptyState';
import { InPageAction } from '@/app/components/bw/PageAction';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { tickWords } from '@/lib/tickWords';

export const GigKitSection: React.FC<{
  eventId: string;
  bandId: string;
  canEdit: boolean;
  /** A kit went on this gig, or off it. */
  onKits?: () => void;
  /** On the Gear page, under the gig's name: the title is a small label, like the others there. */
  small?: boolean;
  /** The Gear page's bar at its foot: with no kit yet, choosing it is the page's main button and goes there (null: not drawn yet). */
  foot?: HTMLElement | null;
  /** On the day of the gig: one line when no kit was picked. */
  day?: boolean;
  /** Phones: one of the page's detail tiles; a tap opens the whole kit in a sheet. */
  tile?: boolean;
  /** Played already, or canceled: what there is, not how much of it is packed. */
  over?: boolean;
  /** The tile: what is already at the venue, in words ("PA, drum kit"). */
  there?: string;
}> = ({ eventId, bandId, canEdit, day, tile, over, there, onKits, small, foot }) => {
  const t = useT();
  const [data, setData] = useState<GigKits | null>(null);
  // Dec 20 feedback 263, 316: a failed read keeps the section, in the app's words.
  const [loadError, setLoadError] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [making, setMaking] = useState(false);
  const [makeSaving, setMakeSaving] = useState(false);
  const [makeError, setMakeError] = useState<string | null>(null);
  const [makeRefused, setMakeRefused] = useState(false);
  /** The kit being made keeps its id at every try, so it is never made twice. */
  const newKitId = useRef<string | null>(null);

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

  useWhenSent(eventId, load);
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
    onKits?.();
  };

  // Case 264: a new kit made from this gig goes on this gig.
  /** True when made and on the gig (the kit sheet's leave question waits for it). */
  const makeKit = async (value: KitEditorValue): Promise<boolean> => {
    setMakeSaving(true);
    setMakeError(null);
    const res = await createKit(bandId, value.name, value.notes, value.itemIds, (newKitId.current ??= generateClientId()));
    if (res.data) newKitId.current = res.data.id;
    if (res.error || !res.data) {
      setMakeSaving(false);
      setMakeError(userMessage(res.error, t('Could not save the kit.')));
      setMakeRefused(isRefusal(res.error));
      return false;
    }
    const linked = await addKitToGig(res.data.id, eventId);
    setMakeSaving(false);
    if (linked.error) {
      // The kit exists but isn't on the gig: said in the sheet, which stays open; the list
      // reloads as it closes (then Pick a kit can put it on the gig).
      setMakeError(userMessage(linked.error, t('Could not add the kit to the gig.')));
      return false;
    }
    newKitId.current = null;
    setMaking(false);
    void load();
    onKits?.();
    return true;
  };

  const retry = async () => {
    setRetrying(true);
    await load();
    setRetrying(false);
  };
  const failed = <LoadFailed compact message={t('Couldn’t load the gear')} onRetry={() => void retry()} retrying={retrying} />;
  const heading = (title: string, onChange?: () => void) =>
    small ? (
      <div className="flex items-center gap-3 -mb-2">
        <HomeLabel as="h3" className="flex-1 min-w-0">{title}</HomeLabel>
        {onChange && <EditAction ariaLabel={`${t('EDIT')}: ${title}`} onClick={onChange} />}
      </div>
    ) : (
      <SectionTitle title={title} actionLabel={onChange && t('EDIT')} onAction={onChange} action="edit" />
    );
  // 12-20 feedback 263: the gear didn't load; the section stays and says so, to members too.
  if (loadError && !making && !tile) {
    return (
      <section className={cn('flex flex-col', small ? 'gap-3' : 'gap-6')} aria-label={t('Gear kit')}>
        {heading(t('GEAR KIT'))}
        {failed}
      </section>
    );
  }
  if (!data)
    // Reading it: an admin always has this tile, so it keeps its place; a member's waits for a kit. What is already
    // at the venue came with the gig: said whatever becomes of the kit.
    return !tile ? null : (
      // The kit's tile and its sheet first and flat, as in the tile once read: the same elements go on.
      <>
        {(canEdit || loadError) && <DetailTile testId="tile-kit" label={t('Gear kit')} value={loadError ? t('Not loaded') : null} warn={loadError} onOpen={() => setOpen(true)} />}
        {(canEdit || loadError) && (
          <BwSheet portal open={open && loadError} onClose={() => setOpen(false)} title={t('Gear kit')} zIndex={110}>
            {failed}
          </BwSheet>
        )}
        {there && <DetailTile testId="tile-there" label={t('Already there')} value={there} />}
      </>
    );
  // Every day the same: "You bring" is my own gear only (an item once, whichever kit it is in); everything
  // else of the kits is "The band brings".
  const isMine = (i: InventoryItem) => !!myId && i.owner_id === myId;
  const mine = [...new Map(gigKits.flatMap((k) => (summaries.get(k.id)?.items ?? []).filter(isMine)).map((i) => [i.id, i])).values()];
  const iBring = mine.length > 0;
  const bandKits = gigKits
    .map((kit) => ({ kit, summary: iBring ? countItems(summaries.get(kit.id)!.items.filter((i) => !isMine(i))) : summaries.get(kit.id)! }))
    .filter(({ summary }) => !iBring || summary.total > 0);
  // Only an admin can sort out the band's broken gear: their tile is then of the whole kit, not of what they bring.
  const whole = !!tile && canEdit && iBring && bandKits.some(({ summary }) => summary.ready < summary.total);
  const pickSheet = (
    <BwSheet
      portal
      open={picking}
      onClose={() => setPicking(false)}
      overline={t('Gear kit')}
      title={t('Kit for this gig')}
      zIndex={120}
      footer={<PillButton variant="dark" onClick={() => setPicking(false)}>{t('Done')}</PillButton>}
    >
      <div className="flex flex-col gap-4">
        {pickError && <FormError>{pickError}</FormError>}
        <ul className="flex flex-col rounded-[24px] bg-sheet-foreground/[0.08] px-4 divide-y divide-border">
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
                  className="w-full flex flex-wrap items-center gap-x-3 gap-y-2 py-3 text-left disabled:opacity-60"
                >
                  <span className={cn('grow basis-[9rem] min-w-0 flex flex-col gap-1', tickWords(on))}>
                    <span className="bw-body-md font-semibold leading-tight [overflow-wrap:anywhere]">{kit.name}</span>
                    <span className="bw-label-xs opacity-60">{kitCountsLine(s)} · {t('{ready}/{total} ready', { ready: s.ready, total: s.total })}</span>
                  </span>
                  {busyId === kit.id ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <span className={cn('min-h-8 px-3 py-1 rounded-full inline-flex items-center gap-1.5 bw-label-xs shrink-0', on ? 'bg-foreground text-background' : 'border border-foreground/40')}>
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
  );
  const editor = (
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
        newKitId.current = null;
        if (makeError) void load();
        setMakeError(null);
        setMakeRefused(false);
      }}
      onSave={makeKit}
      onAddNew={addForKit.add}
      onForgetNew={addForKit.forget}
    />
  );
  const lists = (
    <>
      {whole && <span className="bw-label-sm text-muted-foreground -mb-2">{t('You bring')}</span>}
      {iBring && <GigPackingList summary={countItems(mine)} packing={packing} all />}
      {bandKits.length > 0 && (
        <div className="flex flex-col gap-2" role={iBring ? 'group' : undefined} aria-label={iBring ? t('The band brings') : undefined}>
          {iBring && <span className="bw-label-sm text-muted-foreground">{t('The band brings')}</span>}
          {bandKits.map(({ kit, summary }) => (
            <GigPackingList key={kit.id} name={kit.name} summary={summary} packing={packing} folded={iBring} />
          ))}
        </div>
      )}
    </>
  );
  if (tile) {
    if (gigKits.length === 0 && !canEdit) return there ? <DetailTile testId="tile-there" label={t('Already there')} value={there} /> : null;
    const name = gigKits.length === 0 || whole ? t('Gear kit') : iBring ? t('You bring') : t('The band brings');
    const counted = iBring && !whole ? mine : [...new Map(gigKits.flatMap((k) => summaries.get(k.id)?.items ?? []).map((i) => [i.id, i])).values()];
    const done = counted.filter((i) => packing.markOf(i.id).packed).length;
    // What needs a look comes first, as in the list it opens; taken anyway, it is packed like the rest.
    const look = over ? 0 : counted.filter((i) => !isItemReady(i.status) && !packing.markOf(i.id).packed).length;
    const value =
      gigKits.length === 0
        ? t('None yet', { context: 'kit' })
        : look > 0
          ? look === 1 ? t('1 needs a look') : t('{count} need a look', { count: look })
        : packing.may && !over
          ? t('{done} of {total} packed', { done, total: counted.length })
          : counted.length === 1 ? t('1 item') : t('{count} items', { count: counted.length });
    return (
      <>
        <DetailTile
          testId="tile-kit"
          label={name}
          value={value}
          sub={there ? t('There: {what}', { what: there }) : undefined}
          warn={look > 0}
          onOpen={() => (gigKits.length > 0 ? setOpen(true) : data.kits.length > 0 ? setPicking(true) : setMaking(true))}
        />
        <BwSheet
          portal
          open={open}
          onClose={() => setOpen(false)}
          title={name}
          zIndex={110}
          footer={canEdit ? <PillButton variant="outline" onClick={() => setPicking(true)}>{t('Change the kit')}</PillButton> : undefined}
        >
          <div className="flex flex-col gap-4">{gigKits.length > 0 ? lists : <p className="bw-body-md text-muted-foreground">{t('No gear kit on this gig')}</p>}
            {there && (
              <div className="flex flex-col gap-1">
                <span className="bw-label-sm text-muted-foreground">{t('Already there')}</span>
                <span className="bw-body-md [overflow-wrap:anywhere]">{there}</span>
              </div>
            )}
          </div>
        </BwSheet>
        {pickSheet}
        {editor}
      </>
    );
  }
  // The day of the gig is late to plan the gear: the way to add a kit is one line.
  if (day && !making && gigKits.length === 0) {
    if (!canEdit) return null;
    return (
      <section aria-label={t('Gear kit')}>
        {/* What it says is to read; its button is a button. */}
        <div className="min-h-14 bg-card text-card-foreground rounded-[24px] pl-4 pr-2 py-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          <Box className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
          <span className="flex-1 min-w-[9rem] bw-body-md text-muted-foreground">{t('No gear kit on this gig')}</span>
          <PillButton size="md" variant="outline" fullWidth={false} className={cn(PILL_WRAPS, 'min-h-11')} icon={data.kits.length > 0 ? undefined : <Plus className="w-4 h-4 shrink-0" />} onClick={() => (data.kits.length > 0 ? setPicking(true) : setMaking(true))}>
            {data.kits.length > 0 ? t('Pick a kit') : t('Make a gear kit')}
          </PillButton>
        </div>
        {pickSheet}
      </section>
    );
  }
  /** The Gear page's main button, in its bar. */
  const main = (words: string, spoken: string | undefined, icon: React.ReactNode, onClick: () => void) =>
    foot ? <InPageAction slot={foot}><BottomAction words={words} spoken={spoken} icon={icon} onClick={onClick} /></InPageAction> : null;
  const noKitYet = canEdit && gigKits.length === 0 && data.kits.length === 0;
  // The kit being made stays open, also once a read finds it (or another admin's) in the band.
  if ((noKitYet || making) && small)
    return (
      <section className="flex flex-col gap-3" aria-label={t('Gear')}>
        <EmptyState title={t('No kit yet')}>{t('List what you take, and this gig shows what to pack.')}</EmptyState>
        {main(t('New kit'), t('Make a gear kit'), <Plus className="w-5 h-5" />, () => setMaking(true))}
        {editor}
      </section>
    );
  if (noKitYet || making)
    return (
      <section className="flex flex-col gap-3" aria-label={t('Gear')}>
        {heading(t('GEAR KIT'))}
        <div className="rounded-[16px] border-[1.5px] border-dashed border-border p-4 flex items-center gap-3 flex-wrap">
          <Box className="w-5 h-5 shrink-0 text-muted-foreground" />
          <span className="flex-1 min-w-[10rem] flex flex-col gap-1">
            <span className="bw-body-sm text-muted-foreground">{t('No kit yet')}</span>
            {/* Also with no gear in the band yet: it is typed in the kit. */}
            <span className="bw-body-sm text-muted-foreground">{t('List what you take, and this gig shows what to pack.')}</span>
          </span>
          <PillButton size="md" variant="dark" fullWidth={false} className={cn(PILL_WRAPS, 'min-h-11')} onClick={() => setMaking(true)}>
            {t('Make a gear kit')}
          </PillButton>
        </div>
        {editor}
      </section>
    );
  // Nothing to show: no kit on this gig and no way to add one.
  if (gigKits.length === 0 && (!canEdit || data.kits.length === 0)) return null;

  return (
    <section className={cn('flex flex-col', small ? 'gap-3' : 'gap-6')} aria-label={t('Gear kit')}>
      {/* With no kit yet the one button is in the card below. */}
      {heading(
        gigKits.length === 0 ? t('GEAR KIT') : iBring ? t('YOU BRING') : t('THE BAND BRINGS'),
        canEdit && gigKits.length > 0 ? () => setPicking(true) : undefined,
      )}

      {gigKits.length === 0 ? (
        // On the Gear page picking the kit is the one thing to do, at its foot; on the gig's page it is one of many.
        <EmptyState actions={small ? undefined : [{ label: t('Pick a kit'), onClick: () => setPicking(true) }]}>
          {t('No gear chosen for this gig yet. Its kit is the list to pack.')}
        </EmptyState>
      ) : (
        lists
      )}
      {small && gigKits.length === 0 && main(t('Pick a kit'), undefined, <Box className="w-5 h-5" />, () => setPicking(true))}

      {pickSheet}
    </section>
  );
};

export default GigKitSection;
