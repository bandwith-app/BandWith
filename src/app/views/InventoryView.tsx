import { changeCopy, keptRead } from '@/lib/offline/keptCopy';
import { useCopyAsShown } from '@/lib/offline/useCopyAsShown';
import { useBackOnline } from '@/app/hooks/useBackOnline';
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Package, Loader2, Plus, Trash2, MoreHorizontal, Check, Pencil, Music, Mic, Link, Box, Sun, Briefcase, Info, Volume2, Lock } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { ScreenHeader, IconButton, SearchField, Card, BwSheet } from '@/app/components/bw/Screen';
import { OptionsSheet } from '@/app/components/bw/Sheets';
import { PillButton, PillField, Selector, FormError } from '@/app/components/bw/Form';
import { DetailsRow } from '@/app/components/bw/QuickAdd';
import {
  canEditInventoryItem,
  canonicalCategory,
  customCategories,
  sameCategory,
  deleteInventoryItem,
  listInventory,
  updateInventoryItem,
  type InventoryInput,
  type InventoryItem,
} from '@/lib/services/inventory';
import { useT } from '@/lib/i18n';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useSystemBack } from '@/lib/backStack';
import { useRailLayout } from '@/lib/deviceRegions';
import { todayLocal } from '@/lib/dates';
import { addDaysLocal } from '@/lib/assetStatus';
import { isItemReady, summarizeKit, type EventGearKit, type GearKit, type GearKitItemLink, type KitGig } from '@/lib/gearKits';
import { createKit, deleteKit, listBandKits, listKitGigs, removeKitFromGig, updateKit, addKitToGig } from '@/lib/services/gearKits';
import { GearStatus, KitCard, PILL_WRAPS, gearCategoryLabel, gearStatusLabel, kitGigDate } from '@/app/components/gear/KitParts';
import { BUILT_IN_CATEGORIES, GearFields, GearStatusField, type SetGearField } from '@/app/components/gear/GearFields';
import { generateClientId } from '@/lib/offline/syncQueue';
import { EMPTY_GEAR, useAddGear, useGearForKit } from '@/app/components/gear/useAddGear';
import { HubLayout, useHubShell } from '@/app/components/bw/HubLayout';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { NextGigGear } from '@/app/components/gear/NextGigGear';
import { KitDetail } from '@/app/components/gear/KitDetail';
import { KitEditorSheet, UseKitSheet, type KitEditorValue } from '@/app/components/gear/KitSheets';
import { flushDeletes, isDeleting, scheduleDelete } from '@/lib/deferredDelete';
import { gearDeleteText, gearUpcomingGigs, needsDeleteConfirm, type ImpactGig } from '@/lib/deleteImpact';
import { DeleteChatSheet } from '@/app/components/chat/DeleteChatSheet';
import { showAppToast } from '@/lib/appToast';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { useAlive } from '@/lib/useAlive';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { LoadFailed, SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { SaveStatus } from '@/app/components/bw/SaveStatus';
import { isRefusal, useSaveAction } from '@/lib/saveAction';
import { userMessage } from '@/lib/userError';

interface InventoryViewProps {
  onBack: () => void;
  bandId: string;
  /** Band admin: may create, edit and use kits and all gear (RLS has the last word).
   *  Members add their own personal gear and change only that. */
  canEdit?: boolean;
  /** user id → name, for "Personal · Name" on members' own gear. */
  ownerNames?: Record<string, string>;
  /** Opens a gig from a kit's "Next gig" card. */
  onOpenEvent?: (eventId: string) => void;
  /**
   * A gig opened from a kit is in front (12-20 case 10): the kit waits,
   * not drawn over it, and is there again when the gig closes.
   */
  detailInFront?: boolean;
}

/** 'next' (2.0): what goes to the next gig, first. */
type GearTab = 'next' | 'items' | 'kits';

const CATEGORY_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  Instruments: Music,
  Microphones: Mic,
  Speakers: Volume2,
  Cables: Link,
  Stands: Box,
  Lighting: Sun,
  Cases: Briefcase,
};

const byName = (a: InventoryItem, b: InventoryItem) => a.name.localeCompare(b.name);

const formFromItem = (item: InventoryItem): InventoryInput => ({
  name: item.name ?? '',
  category: canonicalCategory(item.category),
  quantity: Number(item.quantity) || 0,
  status: item.status || 'available',
  location: item.location ?? '',
  notes: item.notes ?? '',
  serialNumber: item.serial_number ?? '',
  purchaseDate: item.purchase_date ?? '',
  purchasePrice: item.purchase_price != null && item.purchase_price !== '' ? String(item.purchase_price) : '',
  ownerId: item.owner_id ?? null,
});

export const InventoryView: React.FC<InventoryViewProps> = ({ onBack, bandId, canEdit = true, ownerNames, onOpenEvent, detailInFront = false }) => {
  const t = useT();
  const myId = useOptionalAuth()?.user?.id ?? null;
  const mayEdit = (item: InventoryItem) => canEditInventoryItem(item, myId, canEdit);
  const ownerName = (id: string) => (id === myId ? t('You') : ownerNames?.[id]?.split(' ')[0] || t('A member'));
  const { wide, twoPane } = useRailLayout();
  // Part U · U1.5 (c): on a tablet the hub shell (rail or top tabs, Items and
  // Kits as tabs, the kit beside the list). Phones and the Duo keep this page.
  const hubShell = useHubShell();
  const [tab, setTab] = useState<GearTab>('next');
  /** Picked by hand: it stays. Opened by itself, with no gig coming the list comes first. */
  const tabPicked = useRef(false);

  // Kits (migration 094)
  const [kits, setKits] = useState<GearKit[]>([]);
  const [links, setLinks] = useState<GearKitItemLink[]>([]);
  const [uses, setUses] = useState<EventGearKit[]>([]);
  const [gigs, setGigs] = useState<KitGig[] | null>(null);
  /** The upcoming gigs couldn't be loaded: a delete can't tell what it affects. */
  const [gigsFailed, setGigsFailed] = useState(false);
  // Dec 20 feedback 316: a failed read says so in the app's words, never the server's.
  const [kitsError, setKitsError] = useState(false);
  const [kitsLoading, setKitsLoading] = useState(true);
  const [openKitId, setOpenKitId] = useState<string | null>(null);
  const [kitEditor, setKitEditor] = useState<GearKit | 'new' | null>(null);
  // The kit being made keeps its id at every try, so it is never made twice.
  const newKitId = useRef<string | null>(null);
  useEffect(() => {
    if (kitEditor !== 'new') newKitId.current = null;
  }, [kitEditor]);
  const [kitSaving, setKitSaving] = useState(false);
  const [kitRefused, setKitRefused] = useState(false);
  const [kitFormError, setKitFormError] = useState<string | null>(null);
  const [usingKitId, setUsingKitId] = useState<string | null>(null);
  const [useBusyId, setUseBusyId] = useState<string | null>(null);
  const [useError, setUseError] = useState<string | null>(null);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  // Add / edit sheet: `editing` null = closed, 'new' = add, item = edit.
  const [editing, setEditing] = useState<InventoryItem | 'new' | null>(null);
  const [form, setForm] = useState<InventoryInput>(EMPTY_GEAR);
  /** The form as it was opened: changes ask before they are lost (Dec 20 feedback 23, 267). */
  const [initialForm, setInitialForm] = useState<InventoryInput>(EMPTY_GEAR);
  /** The row whose Options ("…") are open. */
  const [rowOptions, setRowOptions] = useState<InventoryItem | null>(null);
  /** Gear in a kit for an upcoming gig asks first, naming the gigs (U2.5). */
  const [pendingDelete, setPendingDelete] = useState<{ item: InventoryItem; gigs: ImpactGig[] | null } | null>(null);
  const [deleting, setDeleting] = useState(false);
  /** 12-20 feedback case 266: a row the user can't change, opened to read (where, notes). */
  const [viewing, setViewing] = useState<InventoryItem | null>(null);
  /** Case 265: the item just added, shown and selected (the filter that hid it is cleared). */
  const [justAdded, setJustAdded] = useState<string | null>(null);
  /** Case 268: "Delete {kit}?" naming the upcoming gigs that use it (null: they couldn't be read). */
  const [pendingKitDelete, setPendingKitDelete] = useState<{ kit: GearKit; gigs: KitGig[] | null } | null>(null);

  const isNew = editing === 'new';
  /** The item's Details row is open. */
  const [more, setMore] = useState(false);
  /** Only what is in repair or missing. */
  const [lookOnly, setLookOnly] = useState(false);
  // Purchase data is shown and saved only when it was loaded (115): every
  // item for admins, a member's own gear. Otherwise a save keeps what is stored.
  const showPrivate = !!editing && editing !== 'new' && editing.private_loaded !== false;
  const showKits = tab === 'kits';
  const showNext = tab === 'next';
  const laptop = useLaptopPose();
  /** iPhone Duo as a laptop: where the next gig's name goes, on the Display. */
  const [display, setDisplay] = useState<HTMLElement | null>(null);
  // Part U · U1.1: the one primary (New kit / Add gear) is pinned at the bottom.
  // Dec 20 feedback 313: no New kit while the gear itself didn't load.
  const gearCta = showKits ? canEdit && !kitsError && !loadError : !loading && !loadError;
  // A list that didn't load has no count: "Items 0" read as an empty one (313).
  const tabCount = {
    items: loadError && items.length === 0 ? undefined : items.length,
    kits: kitsError && kits.length === 0 ? undefined : kits.length,
  };
  const set: SetGearField = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const alive = useAlive();
  /** The gear on screen is the copy kept on this device, from then (no signal). */
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const freshFor = useRef<string | null>(null);
  useCopyAsShown('gear', bandId, items, { fresh: () => freshFor.current === bandId, keep: (was, now) => [...now, ...was.filter((i) => isDeleting(`gear:${i.id}`) && !now.some((n) => n.id === i.id))] });
  const fetchItems = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    const { data, error, savedAt: at } = await keptRead('gear', bandId, () => listInventory(bandId), () => freshFor.current === bandId);
    if (!alive.current) return;
    if (error) setLoadError(true);
    else {
      if (!at) freshFor.current = bandId;
      setSavedAt(at ?? null);
      setItems(data || []);
    }
    setLoading(false);
  }, [bandId]);

  // U2.5: deletes still waiting for their Undo run as the screen closes.
  useEffect(() => () => void flushDeletes(), []);
  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const kitsFor = useRef<string | null>(null);
  const kitsShown = useMemo(() => ({ kits, links, uses }), [kits, links, uses]);
  useCopyAsShown('kits', bandId, kitsShown, {
    fresh: () => kitsFor.current === bandId,
    keep: (was, now) => {
      const going = (id: string) => isDeleting(`kit:${id}`) && !now.kits.some((k) => k.id === id);
      return {
        kits: [...now.kits, ...was.kits.filter((k) => going(k.id))],
        links: [...now.links, ...was.links.filter((l) => going(l.kit_id))],
        uses: [...now.uses, ...was.uses.filter((u) => going(u.kit_id))],
      };
    },
  });
  const fetchKits = useCallback(async () => {
    setKitsLoading(true);
    setKitsError(false);
    const [{ data, error, savedAt: kitsFrom }, gigRes] = await Promise.all([keptRead('kits', bandId, () => listBandKits(bandId), () => kitsFor.current === bandId), keptRead('kit-gigs', bandId, () => listKitGigs(bandId))]);
    if (!alive.current) return;
    if (error) setKitsError(true);
    else if (data) {
      if (!kitsFrom) kitsFor.current = bandId;
      setKits(data.kits);
      setLinks(data.links);
      setUses(data.uses);
    }
    setGigs(gigRes.data ?? []);
    // A copy can't tell what a delete affects.
    setGigsFailed(!!gigRes.error || !!gigRes.savedAt);
    setKitsLoading(false);
  }, [bandId]);

  useEffect(() => {
    fetchKits();
  }, [fetchKits]);
  useBackOnline(() => {
    void fetchItems();
    void fetchKits();
  }, savedAt !== null || loadError || kitsError);

  useEffect(() => {
    if (!tabPicked.current && gigs !== null && !gigs.some((g) => g.date)) setTab('items');
  }, [gigs]);
  // A kit put on a gig there is read again for the other two.
  const lastTab = useRef(tab);
  useEffect(() => {
    if (lastTab.current === 'next' && tab !== 'next' && tabPicked.current) void fetchKits();
    lastTab.current = tab;
  }, [tab, fetchKits]);

  const today = todayLocal();
  const inventoryById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const kitSummaries = useMemo(
    () => new Map(kits.map((k) => [k.id, summarizeKit(k.id, links, inventoryById, uses, gigs ?? [], today)])),
    [kits, links, inventoryById, uses, gigs, today],
  );
  const openKit = kits.find((k) => k.id === openKitId) ?? null;
  const openSummary = openKit ? kitSummaries.get(openKit.id) : undefined;
  const kitItemIds = (kitId: string) => links.filter((l) => l.kit_id === kitId).sort((a, b) => a.position - b.position).map((l) => l.inventory_id).filter((id) => inventoryById.has(id));

  // iPhone Duo open (Figma "Duo Next / Gear – kits"): kits on the left, the
  // first kit's detail on the right.
  useEffect(() => {
    if (tab === 'kits' && twoPane && !wide && !openKitId && kits.length > 0 && !loadError) setOpenKitId(kits[0].id);
  }, [tab, twoPane, wide, openKitId, kits, loadError]);
  // Android Back and Escape close a kit first, then Inventory (not on the open
  // Duo, where a kit is always shown beside the list).
  useSystemBack(!!openKitId && !detailInFront && !(twoPane && !wide), () => setOpenKitId(null));
  // On a tablet the item's edit is a pane (the sheet handles its own Back).
  useSystemBack(!!hubShell && !!editing && !detailInFront, () => requestClose());
  useSystemBack(!!hubShell && !!viewing && !detailInFront, () => setViewing(null));

  const openKitEditor = (kit: GearKit | 'new') => {
    setKitFormError(null);
    setKitRefused(false);
    setKitEditor(kit);
  };

  /** True when saved (the kit sheet's leave question waits for it). */
  const saveKit = async ({ name, notes, itemIds }: KitEditorValue): Promise<boolean> => {
    if (!kitEditor || kitSaving) return false;
    setKitSaving(true);
    setKitFormError(null);
    const res = kitEditor === 'new'
      ? await createKit(bandId, name, notes, itemIds, (newKitId.current ??= generateClientId()))
      : await updateKit(kitEditor, name, notes, kitItemIds(kitEditor.id), itemIds);
    setKitSaving(false);
    if (res.data && kitEditor === 'new') newKitId.current = res.data.id;
    if (res.data) setKits((prev) => [...prev.filter((k) => k.id !== res.data!.id), res.data!].sort((a, b) => a.name.localeCompare(b.name)));
    if (res.error) {
      setKitFormError(userMessage(res.error, t('Not saved')));
      setKitRefused(isRefusal(res.error));
      if (res.data) fetchKits();
      return false;
    }
    const kitId = res.data!.id;
    setLinks((prev) => [...prev.filter((l) => l.kit_id !== kitId), ...itemIds.map((inventory_id, position) => ({ kit_id: kitId, inventory_id, position }))]);
    setKitEditor(null);
    tabPicked.current = true;
    setTab('kits');
    setOpenKitId(kitId);
    showAppToast(t('Saved'), 'success');
    return true;
  };

  /**
   * Case 268: deleting a kit names the upcoming gigs that use it first (Delete / Keep), or asks
   * when they couldn't be read; then it leaves at once, with Undo (U2.5) before it is deleted.
   */
  const removeKit = () => {
    if (!kitEditor || kitEditor === 'new') return;
    const kit = kitEditor;
    const gigsHit =
      kitsError || gigsFailed ? null : (gigs ?? []).filter((g) => uses.some((u) => u.kit_id === kit.id && u.event_id === g.id));
    if (needsDeleteConfirm(gigsHit)) {
      setPendingKitDelete({ kit, gigs: gigsHit });
      return;
    }
    deleteKitWithUndo(kit);
  };

  const deleteKitWithUndo = (kit: GearKit) => {
    const kitLinks = links.filter((l) => l.kit_id === kit.id);
    const kitUses = uses.filter((u) => u.kit_id === kit.id);
    setPendingKitDelete(null);
    setKitFormError(null);
    setKits((prev) => prev.filter((k) => k.id !== kit.id));
    setLinks((prev) => prev.filter((l) => l.kit_id !== kit.id));
    setUses((prev) => prev.filter((u) => u.kit_id !== kit.id));
    setKitEditor(null);
    setOpenKitId(null);
    scheduleDelete({
      key: `kit:${kit.id}`,
      label: kit.name,
      // The page may have closed by the time it is deleted.
      run: async () => {
        const out = await deleteKit(kit.id);
        if (!out.error) void changeCopy<typeof kitsShown>('kits', bandId, (was) => ({ kits: was.kits.filter((k) => k.id !== kit.id), links: was.links.filter((l) => l.kit_id !== kit.id), uses: was.uses.filter((u) => u.kit_id !== kit.id) }));
        return out;
      },
      restore: () => {
        setKits((prev) => (prev.some((k) => k.id === kit.id) ? prev : [...prev, kit].sort((a, b) => a.name.localeCompare(b.name))));
        setLinks((prev) => [...prev.filter((l) => l.kit_id !== kit.id), ...kitLinks]);
        setUses((prev) => [...prev.filter((u) => u.kit_id !== kit.id), ...kitUses]);
      },
    });
  };

  const toggleKitGig = async (gig: KitGig) => {
    if (!usingKitId || useBusyId) return;
    const kitId = usingKitId;
    const linked = uses.some((u) => u.kit_id === kitId && u.event_id === gig.id);
    setUseBusyId(gig.id);
    setUseError(null);
    const { error } = linked ? await removeKitFromGig(kitId, gig.id) : await addKitToGig(kitId, gig.id);
    setUseBusyId(null);
    if (error) {
      setUseError(userMessage(error, t('Not saved')));
      return;
    }
    setUses((prev) => (linked ? prev.filter((u) => !(u.kit_id === kitId && u.event_id === gig.id)) : [...prev, { kit_id: kitId, event_id: gig.id }]));
  };

  /**
   * Dec 20 feedback 270, 316: the save throws when nothing was saved (the
   * services answer a quiet refusal with an error too), and does not close
   * the form: the button closes it on success, the leave question proceeds.
   */
  const writeItem = async (): Promise<void> => {
    if (!editing || editing === 'new') return;
    const { data, error } = await updateInventoryItem(editing.id, form, showPrivate);
    if (error || !data) throw error ?? new Error('Not saved');
    setItems((prev) => prev.map((i) => (i.id === data.id ? { ...i, ...data } : i)).sort(byName));
  };
  const saySaved = () => showAppToast(t('Saved'), 'success');
  // Said as the app toast as the form closes; a refusal stays by the button, with Try again.
  const persist = useSaveAction(writeItem, {
    fallback: t('Not saved'),
    saved: false,
    onSaved: () => {
      saySaved();
      setEditing(null);
    },
  });
  /** In the list, or back in it. */
  const putItems = (more: InventoryItem[]) => setItems((prev) => [...prev.filter((i) => !more.some((m) => m.id === i.id)), ...more].sort(byName));
  const add = useAddGear({
    bandId,
    items,
    canEdit,
    myId,
    ownerLabel: (id) => (id ? ownerName(id) : t('The band')),
    // Case 265: a filter or search that would hide the new item is cleared, and the item is marked in the list.
    onAdded: (made) => {
      putItems(made);
      if (made.some((i) => !isShown(i))) {
        setSelectedCategory('All');
        setSearchQuery('');
        setLookOnly(false);
      }
      setJustAdded(made[0].id);
    },
    onRemoved: (item) => setItems((prev) => prev.filter((i) => i.id !== item.id)),
    onDone: () => setEditing(null),
  });
  const addForKit = useGearForKit(bandId, items, (item) => putItems([item]));
  const saving = isNew ? add.saving : persist.saving;
  const forgetNew = useRef(add.forget);
  forgetNew.current = add.forget;
  // As the form closes, also with the page.
  useEffect(() => (isNew ? () => forgetNew.current() : undefined), [isNew]);

  const formValid = !!form.name.trim() && !!form.category.trim();
  // 219: refused for good (the item is no longer theirs to change): the saved values, read-only.
  const refused = persist.refused;
  useEffect(() => {
    if (refused && !isNew) setForm(initialForm);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the refusal comes
  }, [refused]);
  const dirty = isNew ? add.dirty : !!editing && !refused && JSON.stringify(form) !== JSON.stringify(initialForm);
  // Dec 20 feedback 23, 267: every way out of the item form (X, a tap outside,
  // Back, another row or kit beside it) asks first when something changed.
  const guard = useLeaveGuard({
    dirty,
    // Review: while the form's own Save runs, a way out waits for it (no second write).
    busy: saving,
    saveError: isNew ? add.error : persist.error,
    onSave: isNew ? add.save : formValid
      ? async () => {
          try {
            await writeItem();
            saySaved();
          } catch (e) {
            // The question goes with nothing left to save: the reason stays by the form.
            if (isRefusal(e)) persist.fail(e);
            throw e;
          }
        }
      : undefined,
    title: editing && editing !== 'new' ? t('Save {name}?', { name: editing.name }) : undefined,
    onLeave: () => setEditing(null),
  });

  const openAdd = () => {
    setViewing(null);
    // Case 265: what the app can't tell from the name goes in the category the list is filtered by.
    add.begin(activeCategory === 'All' ? null : activeCategory);
    setEditing('new');
  };

  const openEdit = (item: InventoryItem) => {
    if (!mayEdit(item)) return;
    setJustAdded(null);
    setViewing(null);
    const next = formFromItem(item);
    setForm(next);
    setInitialForm(next);
    setMore(false);
    persist.reset();
    setEditing(item);
  };

  // Case 265: the new item comes into view once, as the list shows it.
  const scrollToJustAdded = useCallback((el: HTMLLIElement | null) => {
    el?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }, []);

  const closeSheet = () => {
    if (saving) return;
    setEditing(null);
  };
  /** Closing the form, asking first when something changed. */
  const requestClose = () => guard.leave(closeSheet);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (formValid && !saving) void persist.run();
  };

  /**
   * U2.5 · Undo instead of "Are you sure?": the item leaves the list now and
   * is deleted after 10 s (or as the screen closes / the app goes to the
   * background). Undo, or a delete that fails, puts it back. In a kit for an
   * upcoming gig (or when that can't be told): asks first, naming the gigs.
   */
  const requestDeleteItem = (item: InventoryItem) => {
    const gigsHit = kitsError || gigsFailed ? null : gearUpcomingGigs(item.id, links, uses, gigs);
    if (needsDeleteConfirm(gigsHit)) {
      setRowOptions(null);
      setPendingDelete({ item, gigs: gigsHit });
      return;
    }
    deleteItemWithUndo(item);
  };

  /** After "Delete" in the confirm: deleted now. */
  const confirmDeleteItem = async () => {
    if (!pendingDelete || deleting) return;
    const { item } = pendingDelete;
    setDeleting(true);
    const { error } = await deleteInventoryItem(item.id);
    setDeleting(false);
    setPendingDelete(null);
    if (error) {
      setListError(userMessage(error, t('Could not delete the item.')));
      return;
    }
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    setEditing((cur) => (cur && (cur as InventoryItem).id === item.id ? null : cur));
  };

  const deleteItemWithUndo = (item: InventoryItem) => {
    setRowOptions(null);
    // Another one open beside the list, or gear being added, stays as it is.
    setEditing((cur) => (cur && cur !== 'new' && cur.id === item.id ? null : cur));
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    scheduleDelete({
      key: `gear:${item.id}`,
      label: item.name,
      // The page may have closed by the time it is deleted.
      run: async () => {
        const out = await deleteInventoryItem(item.id);
        if (!out.error) void changeCopy<InventoryItem[]>('gear', bandId, (was) => was.filter((i) => i.id !== item.id));
        return out;
      },
      restore: () =>
        setItems((prev) =>
          prev.some((i) => i.id === item.id) ? prev : [...prev, item].sort((a, b) => a.name.localeCompare(b.name)),
        ),
    });
  };


  // Keyed in lower case: the band's own categories match whatever their case.
  const categoryCounts = items.reduce<Record<string, number>>((acc, item) => {
    const cat = canonicalCategory(item.category).toLowerCase();
    acc[cat] = (acc[cat] || 0) + 1;
    return acc;
  }, {});
  // Only the categories the band has something in.
  const categories = [...BUILT_IN_CATEGORIES, ...customCategories(items), 'Other'].filter((c) => categoryCounts[c.toLowerCase()]);
  const needsLook = items.filter((i) => !isItemReady(i.status)).length;
  // A filter whose last item is gone has no chip to turn it off: everything shows.
  const lookingOnly = lookOnly && needsLook > 0;
  const activeCategory = categoryCounts[selectedCategory.toLowerCase()] ? selectedCategory : 'All';
  /** By name, category or place ("Alex's van"). */
  const isShown = (item: InventoryItem) => {
    const q = searchQuery.trim().toLowerCase();
    return (
      (!q || [item.name, gearCategoryLabel(item.category), item.location].some((x) => x?.toLowerCase().includes(q))) &&
      (activeCategory === 'All' || sameCategory(item.category, activeCategory)) &&
      (!lookingOnly || !isItemReady(item.status))
    );
  };
  const filteredItems = items.filter(isShown);

  const searchField = (
    <SearchField value={searchQuery} onChange={setSearchQuery} label={t('Search equipment')} placeholder={t('Search')} />
  );
  /* Category filter: one row that scrolls sideways (Part U · U1.3), so the gear
     starts above the fold; in the tablet rail the chips wrap. py-1: room for the 44 px tap. */
  const categoryChips = (wrap: boolean) => {
    const chip = (key: string, label: string, count: number, selected: boolean, pick: () => void, look = false) => (
      <Selector
        key={key}
        size={wrap ? 'sm' : 'md'}
        selected={selected}
        count={count || undefined}
        onClick={() => {
          setJustAdded(null);
          setLookOnly(look);
          pick();
        }}
      >
        {label}
      </Selector>
    );
    return (
    <div
      role="group"
      aria-label={t('Category')}
      className={wrap ? 'flex flex-wrap gap-2' : 'flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 py-1 -my-1'}
    >
      {chip('All', t('All'), items.length, !lookingOnly && activeCategory === 'All', () => setSelectedCategory('All'))}
      {needsLook > 0 && chip('look', t('Needs a look'), needsLook, lookingOnly, () => setSelectedCategory('All'), !lookingOnly)}
      {categories.map((c) => chip(c, gearCategoryLabel(c), categoryCounts[c.toLowerCase()], !lookingOnly && activeCategory === c, () => setSelectedCategory(c)))}
    </div>
    );
  };
  /* Add / edit item: the dark sheet on phones and the Duo, a light detail on a
     tablet, where it opens beside the list like a kit (Part U · U1.5 c). */
  const itemForm = (light: boolean) => {
    if (isNew) return add.body(light);
    const tone = light ? 'default' : 'sheet';
    const summary = [
      form.ownerId ? ownerName(form.ownerId) : t('The band'),
      form.category.trim() && gearCategoryLabel(form.category),
      form.quantity !== 1 && t('Quantity {count}', { count: form.quantity }),
      form.location?.trim(),
    ]
      .filter(Boolean)
      .join(' · ');
    return (
      <form id={light ? 'gear-form-pane' : 'gear-form'} onSubmit={handleSubmit} className="flex flex-col gap-6">
        <fieldset disabled={refused} className="contents">
          <PillField tone={tone} label={t('Item name', { context: 'inventory' })} required value={form.name} onChange={(e) => set('name', e.target.value)} />
          <GearStatusField light={light} value={form.status} onChange={(s) => set('status', s)} />
        </fieldset>
        <DetailsRow label={t('Details')} summary={summary} open={more} onToggle={() => setMore((v) => !v)} tone={tone}>
          <fieldset disabled={refused} className="contents">
            <GearFields
              light={light}
              form={form}
              set={set}
              items={items}
              canEdit={canEdit}
              myId={myId}
              otherOwner={editing?.owner_id && editing.owner_id !== myId ? { id: editing.owner_id, name: ownerName(editing.owner_id) } : null}
              minQuantity={0}
              showPrivate={showPrivate}
            />
          </fieldset>
        </DetailsRow>
      </form>
    );
  };
  const itemActions = (light: boolean) =>
    isNew ? (
      add.actions
    ) : (
      <div className="flex flex-col gap-2">
        <SaveStatus save={persist} />
        {!refused && (
          <>
            <PillButton className={PILL_WRAPS} type="submit" form={light ? 'gear-form-pane' : 'gear-form'} loading={saving} disabled={!formValid}>
              {t('Save changes')}
            </PillButton>
            <PillButton
              className={PILL_WRAPS}
              variant="danger"
              icon={<Trash2 className="w-[18px] h-[18px] shrink-0" />}
              disabled={saving}
              onClick={() => editing && requestDeleteItem(editing)}
            >
              {t('Delete item')}
            </PillButton>
          </>
        )}
      </div>
    );
  const addTitle = canEdit ? t('Add gear') : t('Add my gear');
  const formTitle = isNew ? addTitle : (editing as InventoryItem | null)?.name || t('Edit equipment');
  const itemDetail =
    hubShell &&
    createPortal(
      <AnimatePresence>
        {/* A gig opened from a notification is in front: the item waits beneath, as it was. */}
        {editing && !detailInFront && (
          <motion.div
            key={editing === 'new' ? 'new' : editing.id}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
            // Above an open kit (z-100), which it can be opened from.
            className="bw-pane-detail bw-gear-item-detail fixed inset-0 z-[102] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
            style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
            role="dialog"
            aria-label={formTitle}
            data-testid="gear-item-detail"
          >
            <ScreenHeader pane onBack={requestClose} overline={t('Gear & inventory')} title={formTitle} titleSize="h1" />
            <div className="flex-1 px-4 pt-5 pb-4 w-full">{itemForm(true)}</div>
            <div className="bw-sticky-cta sticky bottom-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
              {itemActions(true)}
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
    );
  /** Case 266: what an item the user can't change says, to read (sheet: dark; pane: light). */
  const readOnlyBody = (item: InventoryItem, light: boolean) => (
    <div className="flex flex-col gap-5">
      <dl className={cn('flex flex-col rounded-[24px] px-4 divide-y', light ? 'bg-card divide-border' : 'bg-white/[0.06] divide-white/10')}>
        {(
          [
            [t('Where'), item.location?.trim() || '—'],
            [t('Notes'), item.notes?.trim() || '—'],
            [t('Quantity'), String(item.quantity)],
            [t('Status'), gearStatusLabel(item.status)],
            [t('Belongs to'), item.owner_id ? ownerName(item.owner_id) : t('The band')],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex flex-col gap-1 py-3">
            <dt className={cn('bw-label-xs', light ? 'text-muted-foreground' : 'text-sheet-foreground/60')}>{label}</dt>
            <dd className="bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>
      <p className={cn('flex gap-2 bw-body-sm', light ? 'text-muted-foreground' : 'text-sheet-foreground/70')}>
        <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
        {item.owner_id
          ? t('Only {name} and the admins can change this item.', { name: ownerName(item.owner_id) })
          : t('Band gear: only the admins can change it.')}
      </p>
    </div>
  );
  // On a tablet the item to read opens in the detail pane, like an item to edit.
  const viewDetail =
    hubShell &&
    createPortal(
      <AnimatePresence>
        {viewing && !detailInFront && (
          <motion.div
            key={`view-${viewing.id}`}
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
            className="bw-pane-detail bw-gear-item-detail fixed inset-0 z-[102] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden"
            style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
            role="dialog"
            aria-label={viewing.name}
            data-testid="gear-item-view"
          >
            <ScreenHeader pane onBack={() => setViewing(null)} overline={t('Gear & inventory')} title={viewing.name} titleSize="h1" />
            <div className="flex-1 px-4 pt-2 pb-4 w-full">{readOnlyBody(viewing, true)}</div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
    );
  const addGear = !hubShell && !loading && !loadError && (
    <div className="bw-sticky-cta sticky bottom-0 mt-auto -mx-4 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
      <PillButton className={PILL_WRAPS} icon={<Plus className="w-[18px] h-[18px] shrink-0" />} onClick={() => guard.leave(openAdd)}>
        {addTitle}
      </PillButton>
    </div>
  );
  const gearBody = (
    <>
        <SavedCopyLine savedAt={savedAt} />
        {showNext ? (
          <>
            <NextGigGear
              bandId={bandId}
              canEdit={canEdit}
              gigs={gigs ?? []}
              uses={uses}
              links={links}
              onKits={() => void fetchKits()}
              loading={(kitsLoading && gigs === null) || (loading && items.length === 0)}
              failed={gigsFailed && !(gigs?.length)}
              onRetry={() => void fetchKits()}
              needsLook={items.filter((i) => !isItemReady(i.status))}
              ownerName={ownerName}
              onOpenItem={(i) => guard.leave(() => (mayEdit(i) ? openEdit(i) : setViewing(i)))}
              onOpenGig={onOpenEvent}
              display={laptop ? display : null}
            />
            {/* Here the kit comes first: adding a piece of gear is at the end, and quiet. */}
            {addGear && (
              <PillButton variant="outline" size="md" className={cn(PILL_WRAPS, 'shrink-0')} icon={<Plus className="w-[18px] h-[18px] shrink-0" />} onClick={() => guard.leave(openAdd)}>
                {addTitle}
              </PillButton>
            )}
          </>
        ) : showKits ? (
          <>
            {/* Dec 20 feedback 313: kits without their gear would read "0 items, 0/0 READY". */}
            {loadError ? (
              <LoadFailed message={t('Couldn’t load your gear')} onRetry={fetchItems} />
            ) : (kitsLoading && kits.length === 0) || loading ? (
              <div className="flex items-center justify-center py-20">
                <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
              </div>
            ) : kitsError ? (
              <LoadFailed message={t('Couldn’t load your kits')} onRetry={fetchKits} />
            ) : kits.length === 0 ? (
              <Card className="items-center text-center py-10 gap-4">
                <Box className="w-10 h-10 text-muted-foreground" />
                <div className="flex flex-col gap-1">
                  <h2 className="bw-h3">{t('No kits yet')}</h2>
                  <p className="bw-body-sm text-muted-foreground max-w-xs">{t('Bundle the gear you take to a kind of gig, like Club PA or Acoustic duo.')}</p>
                </div>
              </Card>
            ) : (
              <ul className="flex flex-col gap-3">
                {kits.map((kit) => {
                  const summary = kitSummaries.get(kit.id);
                  return summary ? (
                    <KitCard
                      key={kit.id}
                      name={kit.name}
                      summary={summary}
                      selected={(twoPane || !!hubShell) && openKitId === kit.id}
                      // Dec 20 feedback 267: an item form with changes beside the list asks first.
                      onOpen={() =>
                        guard.leave(() => {
                          if (editing) closeSheet();
                          setViewing(null);
                          setOpenKitId(kit.id);
                        })
                      }
                    />
                  ) : null;
                })}
              </ul>
            )}
            {!kitsError && !loadError && (
              <p className="flex gap-2 bw-body-sm text-muted-foreground px-1">
                <Info className="w-4 h-4 shrink-0 mt-0.5" />
                {t('A kit bundles items from your inventory. Add it to a gig and the gig lists its items as the gear to bring. Items are not reserved for that date.')}
              </p>
            )}
            {!hubShell && canEdit && !kitsError && !loadError && (
              <div className="bw-sticky-cta sticky bottom-0 -mx-4 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
                <PillButton className={PILL_WRAPS} icon={<Plus className="w-[18px] h-[18px] shrink-0" />} onClick={() => openKitEditor('new')}>
                  {t('New kit')}
                </PillButton>
              </div>
            )}
          </>
        ) : (
        <>
        {!hubShell && items.length > 0 && searchField}

        {!hubShell && items.length > 0 && categoryChips(false)}

        {listError && <FormError>{listError}</FormError>}

        {/* Inventory list */}
        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
          </div>
        ) : loadError ? (
          <LoadFailed message={t('Couldn’t load your gear')} onRetry={fetchItems} />
        ) : filteredItems.length === 0 && items.length > 0 && searchQuery.trim() ? (
          // Dec 20 feedback 269: a search with no match isn't an empty gear list.
          <Card className="items-center text-center py-10 gap-4" role="status">
            <p className="bw-body-md [overflow-wrap:anywhere]">{t('No match for “{query}”', { query: searchQuery.trim() })}</p>
            <PillButton size="md" fullWidth={false} onClick={() => setSearchQuery('')}>
              {t('Clear')}
            </PillButton>
          </Card>
        ) : filteredItems.length === 0 ? (
          <Card className="items-center text-center py-10 gap-4">
            <Package className="w-10 h-10 text-muted-foreground" />
            <div className="flex flex-col gap-1">
              <h2 className="bw-h3">{items.length === 0 ? t('What do you take to a gig?') : t('No equipment found')}</h2>
              {items.length === 0 && (
                <p className="bw-body-sm text-muted-foreground max-w-xs">
                  {canEdit ? t('Type it or paste your list. Then make a kit, and every gig shows what to bring.') : t('Add your own gear, so the band knows who brings what.')}
                </p>
              )}
            </div>
          </Card>
        ) : (
          <ul className="flex flex-col gap-4">
            {filteredItems.map((item) => {
              const category = canonicalCategory(item.category);
              const Icon = CATEGORY_ICON[category] ?? Package;
              const editable = mayEdit(item);
              const meta = [
                // Whose it is, on every one (2.0).
                item.owner_id ? t('Personal · {name}', { name: ownerName(item.owner_id) }) : t('The band’s'),
                gearCategoryLabel(category),
                item.location,
              ].filter(Boolean).join(' · ');
              // On a tablet the item open in the detail pane is inverse with a check; the item
              // just added too (case 265), until another is opened.
              const selected =
                (!!hubShell && ((!!editing && editing !== 'new' && editing.id === item.id) || viewing?.id === item.id)) ||
                (!editing && justAdded === item.id);
              return (
                <li
                  key={item.id}
                  data-just-added={justAdded === item.id ? 'true' : undefined}
                  ref={justAdded === item.id ? scrollToJustAdded : undefined}
                  className={cn(
                    // isolate: its "…" is above the row's own tap area, never above Add gear over the list.
                    'relative isolate flex items-center gap-3 p-4 pr-2 rounded-[24px]',
                    selected ? 'bg-surface-inverse text-surface-inverse-foreground' : 'bg-card text-card-foreground',
                  )}
                >
                  <span className="w-11 h-11 rounded-full bg-foreground/[0.08] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </span>
                  {/* The status goes under the words when there is no room beside them (larger text). */}
                  <span className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1">
                    {editable ? (
                      <button
                        type="button"
                        // Dec 20 feedback 267: changes in the form beside the list ask first.
                        onClick={() => guard.leave(() => openEdit(item))}
                        aria-label={t('Edit {name}', { name: item.name })}
                        aria-current={selected ? 'true' : undefined}
                        className="grow basis-[6.5rem] min-w-0 flex flex-col gap-1 text-left after:absolute after:inset-0 after:rounded-[24px] after:content-['']"
                      >
                        <span className="bw-label-md [overflow-wrap:anywhere]">
                          {item.name}
                          {Number(item.quantity) > 1 && <span className="opacity-70 font-normal"> ×{item.quantity}</span>}
                        </span>
                        <span className={cn('bw-body-sm [overflow-wrap:anywhere]', selected ? 'text-surface-inverse-foreground/70' : 'text-muted-foreground')}>{meta}</span>
                      </button>
                    ) : (
                      // The band's gear (admins) or another member's: opens to read (case 266).
                      <button
                        type="button"
                        // A member's own item being changed beside it asks first (case 267).
                        onClick={() =>
                          guard.leave(() => {
                            setJustAdded(null);
                            setEditing(null);
                            setViewing(item);
                          })
                        }
                        aria-label={t('Open {name}', { name: item.name })}
                        aria-haspopup="dialog"
                        className="grow basis-[6.5rem] min-w-0 flex flex-col gap-1 text-left after:absolute after:inset-0 after:rounded-[24px] after:content-['']"
                      >
                        <span className="bw-label-md [overflow-wrap:anywhere]">
                          {item.name}
                          {Number(item.quantity) > 1 && <span className="opacity-70 font-normal"> ×{item.quantity}</span>}
                        </span>
                        <span className={cn('bw-body-sm [overflow-wrap:anywhere]', selected ? 'text-surface-inverse-foreground/70' : 'text-muted-foreground')}>{meta}</span>
                      </button>
                    )}
                    {/* What is fine says nothing: only what isn't stands out. */}
                    {item.status !== 'available' && <GearStatus status={item.status} />}
                  </span>
                  {selected && <Check className="w-4 h-4 shrink-0" aria-hidden />}
                  {editable ? (
                    // Part U · U1.1: one row action ("…"), the delete inside it.
                    <IconButton
                      label={t('Actions for {name}', { name: item.name })}
                      variant="ghost"
                      size="sm"
                      icon={<MoreHorizontal />}
                      aria-haspopup="dialog"
                      className={cn('relative z-10', selected ? 'text-surface-inverse-foreground' : 'text-muted-foreground')}
                      onClick={() => setRowOptions(item)}
                    />
                  ) : (
                    // Read only: the band's gear (admins) or another member's.
                    <span
                      role="img"
                      className={cn('w-9 h-9 flex items-center justify-center shrink-0', selected ? 'text-surface-inverse-foreground/70' : 'text-muted-foreground')}
                      aria-label={
                        item.owner_id
                          ? t('Only {name} and the admins can change this item.', { name: ownerName(item.owner_id) })
                          : t('Band gear: only the admins can change it.')
                      }
                    >
                      <Lock className="w-4 h-4" />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {!loading && !loadError && items.some((i) => !mayEdit(i)) && (
          // Members: why some rows have a lock instead of the bin.
          <p className="flex gap-2 bw-body-sm text-muted-foreground px-1">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            {t('Items with a lock belong to the band or to another member: only the admins or their owner can change them.')}
          </p>
        )}

        {addGear}
        </>
        )}
    </>
  );
  const gearOverlays = (
    <>
      {/* Kit detail: trailing page (Duo open), beside the list (tablet), full screen (phone).
          At the top of the document: inside this hub's stacking context it would stay
          under the trailing page that is already open (the profile editor, an event). */}
      {createPortal(
      <AnimatePresence>
        {openKit && openSummary && !loadError && !detailInFront && (
          <KitDetail
            key={openKit.id}
            kit={openKit}
            summary={openSummary}
            canEdit={canEdit}
            // Open Duo: a kit is always shown beside the list (the first one
            // comes back at once), so its Back in the rail leaves Gear instead
            // of doing nothing.
            onBack={twoPane && !wide ? onBack : () => setOpenKitId(null)}
            onEdit={() => openKitEditor(openKit)}
            onUseForGig={() => {
              setUseError(null);
              setUsingKitId(openKit.id);
            }}
            onOpenGig={onOpenEvent}
            onOpenItem={(i) => guard.leave(() => (mayEdit(i) ? openEdit(i) : setViewing(i)))}
          />
        )}
      </AnimatePresence>,
        document.body,
      )}

      <KitEditorSheet
        open={!!kitEditor}
        kit={kitEditor && kitEditor !== 'new' ? kitEditor : null}
        initialItemIds={kitEditor && kitEditor !== 'new' ? kitItemIds(kitEditor.id) : []}
        inventory={items}
        saving={kitSaving}
        error={kitFormError}
        refused={kitRefused}
        onClose={() => {
          setKitEditor(null);
          if (kitFormError) void fetchKits(); // it may be there all the same: its answer got lost
        }}
        onSave={saveKit}
        onDelete={removeKit}
        deleteAsks
        inventoryFailed={!!loadError}
        onRetryInventory={() => void fetchItems()}
        onAddNew={addForKit.add}
        onForgetNew={addForKit.forget}
      />

      {/* "Save PA speakers?" for the item form (sheet or the pane beside the list). */}
      {guard.sheet}

      <UseKitSheet
        open={!!usingKitId}
        kitName={kits.find((k) => k.id === usingKitId)?.name ?? ''}
        gigs={gigs}
        linkedIds={new Set(uses.filter((u) => u.kit_id === usingKitId).map((u) => u.event_id))}
        busyId={useBusyId}
        error={useError}
        onClose={() => setUsingKitId(null)}
        onToggle={toggleKitGig}
      />

      {/* Add / edit item (Figma Sheet, Style=Dark) */}
      <BwSheet
        open={!hubShell && !!editing && !detailInFront}
        onClose={requestClose}
        overline={t('Gear & inventory')}
        title={formTitle}
        // Above an open kit (z-100), which it is opened from on the iPad.
        zIndex={105}
        footer={
          itemActions(false)
        }
      >
        {itemForm(false)}
      </BwSheet>

      {/* A row's Options ("…"): Edit, and Delete item last and red. */}
      <OptionsSheet
        open={!!rowOptions}
        onClose={() => setRowOptions(null)}
        overline={rowOptions?.name}
        zIndex={101}
        actions={
          rowOptions
            ? [
                { key: 'edit', label: t('Edit'), icon: <Pencil />, onSelect: () => guard.leave(() => openEdit(rowOptions)) },
                { key: 'delete', label: t('Delete item'), icon: <Trash2 />, danger: true, onSelect: () => requestDeleteItem(rowOptions) },
              ]
            : []
        }
      />

      {/* Case 266: an item the user can't change, to read: where it is (whole) and its notes. */}
      <BwSheet
        open={!hubShell && !!viewing && !detailInFront}
        onClose={() => setViewing(null)}
        overline={t('Gear & inventory')}
        title={viewing?.name ?? ''}
        zIndex={105}
        footer={
          <PillButton variant="white" onClick={() => setViewing(null)}>
            {t('Close')}
          </PillButton>
        }
      >
        {viewing && readOnlyBody(viewing, false)}
      </BwSheet>

      {/* Case 268: a kit upcoming gigs use: "Delete?" naming them, Delete / Keep, then Undo. */}
      <DeleteChatSheet
        open={!!pendingKitDelete}
        title={pendingKitDelete ? t('Delete {name}?', { name: pendingKitDelete.kit.name }) : undefined}
        body={
          pendingKitDelete
            ? pendingKitDelete.gigs
              ? t('These upcoming gigs use it. They lose the kit; their gear stays in the list.')
              : t('We couldn’t check which gigs use it. Gigs that use it lose the kit; their gear stays in the list.')
            : undefined
        }
        cancelLabel={t('Keep')}
        onCancel={() => setPendingKitDelete(null)}
        onConfirm={() => pendingKitDelete && deleteKitWithUndo(pendingKitDelete.kit)}
      >
        {pendingKitDelete?.gigs && pendingKitDelete.gigs.length > 0 && (
          <ul className="flex flex-col rounded-[20px] bg-sheet-foreground/[0.06] px-4 divide-y divide-sheet-foreground/10">
            {pendingKitDelete.gigs.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 min-w-0">
                <span className="bw-body-md font-semibold grow basis-[9rem] min-w-0 [overflow-wrap:anywhere]">{g.title}</span>
                <span className="bw-label-xs text-sheet-foreground/70 shrink-0">
                  {g.date === today ? t('Today') : g.date === addDaysLocal(today, 1) ? t('Tomorrow') : kitGigDate(g.date)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </DeleteChatSheet>

      {/* Gear an upcoming gig uses: "Delete?" with the gigs (above the sheet). */}
      <DeleteChatSheet
        open={!!pendingDelete}
        title={pendingDelete ? t('Delete {name}?', { name: pendingDelete.item.name }) : undefined}
        body={pendingDelete ? gearDeleteText(pendingDelete.gigs) : undefined}
        deleting={deleting}
        onCancel={() => !deleting && setPendingDelete(null)}
        onConfirm={() => void confirmDeleteItem()}
      />
    </>
  );
  if (hubShell) {
    const statusCounts = items.reduce<Record<string, number>>((acc, i) => ((acc[i.status] = (acc[i.status] || 0) + 1), acc), {});
    return (
      <>
        <HubLayout
          data-testid="gear-hub"
          title={t('Gear')}
          overline={t('Equipment & assets')}
          onBack={onBack}
          actions={<AcademyHelpButton article={showKits ? 'gear-kits' : 'gear-inventory'} />}
          search={showKits || showNext ? undefined : { value: searchQuery, onChange: setSearchQuery, placeholder: t('Search'), label: t('Search equipment') }}
          tabs={[
            { key: 'next', label: t('Next gig') },
            { key: 'items', label: t('Items'), count: tabCount.items },
            { key: 'kits', label: t('Kits'), count: tabCount.kits },
          ]}
          tab={tab}
          onTab={(k) => {
            tabPicked.current = true;
            setTab(k as GearTab);
            if (k !== 'kits') setOpenKitId(null);
          }}
          extra={
            showKits || showNext ? undefined : (
              <>
                {categoryChips(hubShell === 'rail')}
                {hubShell === 'rail' && !loading && items.length > 0 && (
                  <dl className="flex flex-col gap-2 pt-2" data-testid="gear-stats">
                    {[
                      { label: t('Available'), value: statusCounts.available ?? 0 },
                      { label: t('In use'), value: statusCounts.in_use ?? 0 },
                      { label: t('Needs a look'), value: needsLook },
                    ].map((r) => (
                      <div key={r.label} className="flex items-center justify-between gap-3">
                        <dt className="bw-label-xs text-muted-foreground">{r.label}</dt>
                        <dd className="bw-label-md tabular-nums">{r.value}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </>
            )
          }
          primary={
            gearCta ? (
              showKits ? (
                <PillButton className={PILL_WRAPS} icon={<Plus className="w-[18px] h-[18px] shrink-0" />} onClick={() => openKitEditor('new')}>
                  {t('New kit')}
                </PillButton>
              ) : (
                <PillButton variant={showNext ? 'outline' : 'primary'} className={PILL_WRAPS} icon={<Plus className="w-[18px] h-[18px] shrink-0" />} onClick={() => guard.leave(openAdd)}>
                  {addTitle}
                </PillButton>
              )
            ) : undefined
          }
          detailOpen={!!openKit || !!editing || !!viewing}
          // With an item open the rail folds away: search, filters and Add stay over the
          // list, so the next item is one tap away (265).
          folded={
            showKits || showNext
              ? undefined
              : {
                  action: gearCta && editing !== 'new' && (
                    <IconButton label={addTitle} variant="filled" icon={<Plus />} onClick={() => guard.leave(openAdd)} />
                  ),
                  tools: (
                    <>
                      {searchField}
                      {categoryChips(false)}
                    </>
                  ),
                }
          }
          onCloseDetail={() =>
            guard.leave(() => {
              closeSheet();
              setViewing(null);
              setOpenKitId(null);
            })
          }
          emptyDetail={showKits ? t('Pick a kit to see its gear and its next gig.') : t('Tap an item to edit it.')}
        >
          {gearBody}
        </HubLayout>
        {itemDetail}
        {viewDetail}
        {gearOverlays}
      </>
    );
  }

  return (
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      className="bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col overflow-y-auto"
    >
      <ScreenHeader
        sticky
        onBack={onBack}
        backLabel={t('Go back')}
        overline={t('Equipment & assets')}
        title={t('Gear')}
        actions={
          <>
            <AcademyHelpButton article={showKits ? 'gear-kits' : 'gear-inventory'} />
            {/* Part U · U1.1: no "+" here; the button pinned at the bottom is the one primary. */}
          </>
        }
      >
        {/* Figma "Items 32 | Kits 3" segment. */}
        <div role="tablist" aria-label={t('Gear')} className="flex flex-wrap p-1 gap-1 rounded-[26px] bg-card">
          {(['next', 'items', 'kits'] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => {
                tabPicked.current = true;
                setTab(id);
                if (id !== 'kits') setOpenKitId(null);
              }}
              className={cn(
                'flex-1 min-h-11 px-3 rounded-full bw-label-sm inline-flex items-center justify-center gap-2 transition-colors',
                tab === id ? 'bg-foreground text-background' : 'text-foreground',
              )}
            >
              {id === 'next' ? t('Next gig') : id === 'items' ? t('Items') : t('Kits')}
              {id !== 'next' && tabCount[id] !== undefined && <span className="opacity-60">{tabCount[id]}</span>}
            </button>
          ))}
        </div>
        {laptop && showNext && <div ref={setDisplay} className="bw-hub-fold" />}
      </ScreenHeader>

      <div className="flex-1 flex flex-col gap-4 px-4 pt-4 max-w-2xl mx-auto w-full" style={{ paddingBottom: gearCta && !showNext ? 0 : 'calc(var(--safe-bottom) + 40px)' }}>
        {gearBody}
      </div>

      {gearOverlays}
    </motion.div>
  );
};

export default InventoryView;
