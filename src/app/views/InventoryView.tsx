import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Package, Loader2, Plus, Minus, Trash2, MoreHorizontal, Check, Pencil, Music, Mic, Link, Box, Sun, Briefcase, Info, Volume2, Lock } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { ScreenHeader, IconButton, SearchField, Card, BwSheet } from '@/app/components/bw/Screen';
import { OptionsSheet } from '@/app/components/bw/Sheets';
import { PillButton, PillField, Selector, FormError } from '@/app/components/bw/Form';
import {
  CUSTOM_CATEGORY_MAX,
  INVENTORY_CATEGORIES,
  canEditInventoryItem,
  canonicalCategory,
  createInventoryItem,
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
import { summarizeKit, type EventGearKit, type GearKit, type GearKitItemLink, type KitGig } from '@/lib/gearKits';
import { createKit, deleteKit, listBandKits, listKitGigs, removeKitFromGig, updateKit, addKitToGig } from '@/lib/services/gearKits';
import { KitCard, kitGigDate } from '@/app/components/gear/KitParts';
import { HubLayout, useHubShell } from '@/app/components/bw/HubLayout';
import { KitDetail } from '@/app/components/gear/KitDetail';
import { KitEditorSheet, UseKitSheet, type KitEditorValue } from '@/app/components/gear/KitSheets';
import { flushDeletes, scheduleDelete } from '@/lib/deferredDelete';
import { gearDeleteText, gearUpcomingGigs, needsDeleteConfirm, type ImpactGig } from '@/lib/deleteImpact';
import { DeleteChatSheet } from '@/app/components/chat/DeleteChatSheet';
import { showAppToast } from '@/lib/appToast';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { useAlive } from '@/lib/useAlive';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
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

type GearTab = 'items' | 'kits';

/** Figma "Gear / Inventory" tabs: All, Instruments, Cables, Microphones, Speakers, Stands, Lighting — then Cases,
 *  the band's own categories, Other. */
const BUILT_IN_CATEGORIES: string[] = INVENTORY_CATEGORIES.filter((c) => c !== 'Other');

/** Figma "Status": a dot + Label/XS. */
const STATUS_CONFIG: Record<string, { label: string; dot: string }> = {
  available: { label: 'Available', dot: 'bg-success' },
  in_use: { label: 'In use', dot: 'bg-warning' },
  maintenance: { label: 'Maintenance', dot: 'bg-destructive' },
  lost: { label: 'Lost', dot: 'bg-destructive' },
};

const EDITABLE_STATUSES = ['available', 'in_use', 'maintenance', 'lost'] as const;

const CATEGORY_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  Instruments: Music,
  Microphones: Mic,
  Speakers: Volume2,
  Cables: Link,
  Stands: Box,
  Lighting: Sun,
  Cases: Briefcase,
};

/** Choice chip on the dark sheet (the shared Selector is built for light surfaces). */
const SheetChip: React.FC<{ selected: boolean; onClick: () => void; children: React.ReactNode; light?: boolean }> = ({ selected, onClick, children, light }) => (
  <button
    type="button"
    aria-pressed={selected}
    onClick={onClick}
    className={cn(
      'inline-flex items-center h-9 px-4 rounded-full bw-label-sm whitespace-nowrap active:scale-[var(--press-scale,0.97)] transition-[transform,background-color]',
      light
        ? selected
          ? 'bg-surface-inverse text-surface-inverse-foreground'
          : 'border border-border text-foreground'
        : selected
          ? 'bg-sheet-foreground text-sheet'
          : 'border border-sheet-foreground/30 text-sheet-foreground',
    )}
  >
    {children}
  </button>
);

const EMPTY_FORM: InventoryInput = {
  name: '',
  category: 'Instruments',
  quantity: 1,
  status: 'available',
  location: '',
  notes: '',
  serialNumber: '',
  purchaseDate: '',
  purchasePrice: '',
};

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
  const [tab, setTab] = useState<GearTab>('items');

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
  // A new kit created on the server whose item links failed: its retry updates it.
  const partialKitRef = useRef<GearKit | null>(null);
  useEffect(() => {
    if (kitEditor !== 'new') partialKitRef.current = null;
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
  const [form, setForm] = useState<InventoryInput>(EMPTY_FORM);
  /** The form as it was opened: changes ask before they are lost (Dec 20 feedback 23, 267). */
  const [initialForm, setInitialForm] = useState<InventoryInput>(EMPTY_FORM);
  // "Custom" chip: the category is typed in a field instead of picked.
  const [customCategory, setCustomCategory] = useState(false);
  // Item waiting for "Delete?" (the row's bin or the sheet's Delete item).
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
  // Purchase data is shown and saved only when it was loaded (115): every
  // item for admins, a member's own gear. Otherwise a save keeps what is stored.
  const showPrivate = isNew || (!!editing && editing.private_loaded !== false);
  const showKits = tab === 'kits';
  // Part U · U1.1: the one primary (New kit / Add equipment) is pinned at the bottom.
  // Dec 20 feedback 313: no New kit while the gear itself didn't load.
  const gearCta = showKits ? canEdit && !kitsError && !loadError : !loading && !loadError;
  // A list that didn't load has no count: "Items 0" read as an empty one (313).
  const tabCount = {
    items: loadError && items.length === 0 ? undefined : items.length,
    kits: kitsError && kits.length === 0 ? undefined : kits.length,
  };
  // Display labels only; category ids and status values stay English (stored in the DB).
  const categoryLabel: Record<string, string> = {
    All: t('All'),
    Instruments: t('Instruments'),
    Cables: t('Cables'),
    Microphones: t('Microphones'),
    Speakers: t('Speakers'),
    Stands: t('Stands'),
    Lighting: t('Lighting'),
    Cases: t('Cases'),
    Other: t('Other'),
  };
  const statusLabel: Record<string, string> = {
    available: t('Available'),
    in_use: t('In use'),
    maintenance: t('Maintenance'),
    lost: t('Lost'),
  };
  const set = <K extends keyof InventoryInput>(key: K, value: InventoryInput[K]) => setForm((f) => ({ ...f, [key]: value }));

  const alive = useAlive();
  const fetchItems = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    const { data, error } = await listInventory(bandId);
    if (!alive.current) return;
    if (error) setLoadError(true);
    else setItems(data || []);
    setLoading(false);
  }, [bandId]);

  // U2.5: deletes still waiting for their Undo run as the screen closes.
  useEffect(() => () => void flushDeletes(), []);
  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const fetchKits = useCallback(async () => {
    setKitsLoading(true);
    setKitsError(false);
    const [{ data, error }, gigRes] = await Promise.all([listBandKits(bandId), listKitGigs(bandId)]);
    if (!alive.current) return;
    if (error) setKitsError(true);
    else if (data) {
      setKits(data.kits);
      setLinks(data.links);
      setUses(data.uses);
    }
    setGigs(gigRes.data ?? []);
    setGigsFailed(!!gigRes.error);
    setKitsLoading(false);
  }, [bandId]);

  useEffect(() => {
    fetchKits();
  }, [fetchKits]);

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
    const target = kitEditor === 'new' ? partialKitRef.current : kitEditor;
    const res = !target
      ? await createKit(bandId, name, notes, itemIds)
      : await updateKit(target, name, notes, kitItemIds(target.id), itemIds);
    setKitSaving(false);
    if (res.data) setKits((prev) => [...prev.filter((k) => k.id !== res.data!.id), res.data!].sort((a, b) => a.name.localeCompare(b.name)));
    if (res.error) {
      setKitFormError(userMessage(res.error, t('Not saved')));
      setKitRefused(isRefusal(res.error));
      // Review: the kit exists though its items failed; Try again updates it
      // instead of creating a second one (the sheet stays as typed).
      if (res.data && kitEditor === 'new') partialKitRef.current = res.data;
      if (res.data) fetchKits();
      return false;
    }
    const kitId = res.data!.id;
    setLinks((prev) => [...prev.filter((l) => l.kit_id !== kitId), ...itemIds.map((inventory_id, position) => ({ kit_id: kitId, inventory_id, position }))]);
    setKitEditor(null);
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
      run: () => deleteKit(kit.id),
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
  const writeItem = async (): Promise<{ item: InventoryItem; added: boolean } | null> => {
    if (!editing) return null;
    const { data, error } = isNew
      ? await createInventoryItem(bandId, form)
      : await updateInventoryItem((editing as InventoryItem).id, form, showPrivate);
    if (error || !data) throw error ?? new Error('Not saved');
    setItems((prev) => {
      const next = isNew ? [...prev, data] : prev.map((i) => (i.id === data.id ? { ...i, ...data } : i));
      return next.sort((a, b) => a.name.localeCompare(b.name));
    });
    return { item: data, added: isNew };
  };
  /**
   * Case 265: a filter or search that would hide the new item is cleared, the item is marked in
   * the list, and the app says "{name} added"; a changed one says "Saved".
   */
  const saySaved = (res: { item: InventoryItem; added: boolean } | null) => {
    if (!res) return;
    if (!res.added) {
      showAppToast(t('Saved'), 'success');
      return;
    }
    const { item } = res;
    const hidden =
      (selectedCategory !== 'All' && !sameCategory(item.category, selectedCategory)) ||
      !item.name.toLowerCase().includes(searchQuery.toLowerCase());
    if (hidden) {
      setSelectedCategory('All');
      setSearchQuery('');
    }
    setJustAdded(item.id);
    showAppToast(t('{name} added', { name: item.name }), 'success');
  };
  // Said as the app toast as the form closes (a new item stays open in the pane on a tablet);
  // a refusal stays by the button, with Try again.
  const persist = useSaveAction(writeItem, {
    fallback: t('Not saved'),
    saved: false,
    onSaved: (res) => {
      saySaved(res);
      if (res?.added && hubShell) startForm(formFromItem(res.item), res.item);
      else setEditing(null);
    },
  });
  const saving = persist.saving;

  const formValid = !!form.name.trim() && !!form.category.trim();
  // 219: refused for good (the item is no longer theirs to change): the saved values, read-only.
  const refused = persist.refused;
  useEffect(() => {
    if (refused && !isNew) setForm(initialForm);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the refusal comes
  }, [refused]);
  const dirty = !!editing && !refused && JSON.stringify(form) !== JSON.stringify(initialForm);
  // Dec 20 feedback 23, 267: every way out of the item form (X, a tap outside,
  // Back, another row or kit beside it) asks first when something changed.
  const guard = useLeaveGuard({
    dirty,
    // Review: while the form's own Save runs, a way out waits for it (no second write).
    busy: saving,
    saveError: persist.error,
    onSave: formValid
      ? async () => {
          try {
            saySaved(await writeItem());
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

  const startForm = (next: InventoryInput, item: InventoryItem | 'new') => {
    setViewing(null);
    setForm(next);
    setInitialForm(next);
    setCustomCategory(false);
    persist.reset();
    setEditing(item);
  };

  const openAdd = () => {
    // Members add their own gear; an admin adds the band's unless they pick "Mine".
    // Case 265: the sheet starts on the category the list is filtered by.
    const category = selectedCategory !== 'All' ? selectedCategory : EMPTY_FORM.category;
    startForm({ ...EMPTY_FORM, category, ownerId: canEdit ? null : myId }, 'new');
  };

  const openEdit = (item: InventoryItem) => {
    if (!mayEdit(item)) return;
    setJustAdded(null);
    startForm(formFromItem(item), item);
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
    if (!form.name.trim() || saving || !editing) return;
    void persist.run();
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
    setEditing(null);
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    scheduleDelete({
      key: `gear:${item.id}`,
      label: item.name,
      run: () => deleteInventoryItem(item.id),
      restore: () =>
        setItems((prev) =>
          prev.some((i) => i.id === item.id) ? prev : [...prev, item].sort((a, b) => a.name.localeCompare(b.name)),
        ),
    });
  };


  const filteredItems = items.filter((item) => {
    const matchesSearch = item.name.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = selectedCategory === 'All' || sameCategory(item.category, selectedCategory);
    return matchesSearch && matchesCategory;
  });

  // Keyed in lower case: the band's own categories match whatever their case.
  const categoryCounts = items.reduce<Record<string, number>>((acc, item) => {
    const cat = canonicalCategory(item.category).toLowerCase();
    acc[cat] = (acc[cat] || 0) + 1;
    return acc;
  }, {});
  const bandCategories = useMemo(() => customCategories(items), [items]);
  const categories = ['All', ...BUILT_IN_CATEGORIES, ...bandCategories, 'Other'];
  // The sheet: the built-in categories, then the band's own (before Other).
  const sheetCategories = [...BUILT_IN_CATEGORIES, ...bandCategories, 'Other'];
  const pickCategory = (c: string) => {
    setCustomCategory(false);
    set('category', c);
  };

  const statusChoices = EDITABLE_STATUSES.includes(form.status as (typeof EDITABLE_STATUSES)[number])
    ? EDITABLE_STATUSES
    : [...EDITABLE_STATUSES, form.status];
  const minQty = isNew ? 1 : 0;
  const sheetField = 'w-full px-4 py-3.5 rounded-[24px] bg-white/10 border border-white/20 text-[18px] font-medium text-white placeholder:text-white/40 outline-none focus:border-2 focus:border-white resize-none';

  const searchField = (
    <SearchField value={searchQuery} onChange={setSearchQuery} label={t('Search equipment')} placeholder={t('Search equipment, mics, cables…')} />
  );
  /* Category filter: one row that scrolls sideways (Part U · U1.3), so the gear
     starts above the fold; in the tablet rail the chips wrap. py-1: room for the 44 px tap. */
  const categoryChips = (wrap: boolean) => (
    <div
      role="group"
      aria-label={t('Category')}
      className={wrap ? 'flex flex-wrap gap-2' : 'flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 py-1 -my-1'}
    >
      {categories.map((cat) => {
        const count = cat === 'All' ? items.length : categoryCounts[cat.toLowerCase()];
        return (
          <Selector
            key={cat}
            size={wrap ? 'sm' : 'md'}
            selected={selectedCategory === cat}
            onClick={() => {
              setJustAdded(null);
              setSelectedCategory(cat);
            }}
            count={count ? count : undefined}
          >
            {categoryLabel[cat] ?? cat}
          </Selector>
        );
      })}
    </div>
  );
  /* Add / edit item: the dark sheet on phones and the Duo, a light detail on a
     tablet, where it opens beside the list like a kit (Part U · U1.5 c). */
  const lightField = 'w-full px-4 py-3.5 rounded-[24px] bg-card border border-border text-[18px] font-medium text-foreground placeholder:text-muted-foreground outline-none focus:border-2 focus:border-foreground resize-none';
  const itemForm = (light: boolean) => {
    const sub = light ? 'text-muted-foreground' : 'text-sheet-foreground/70';
    return (
          <form id={light ? 'gear-form-pane' : 'gear-form'} onSubmit={handleSubmit} className="flex flex-col gap-6">
            <fieldset disabled={refused} className="contents">
            <PillField
              tone={light ? 'default' : 'sheet'}
              label={t('Item name', { context: 'inventory' })}
              required
              placeholder={t('e.g. Vocal mic, drum kit, DI box')}
              value={form.name}
              onChange={(e) => set('name', e.target.value)}
            />

            {canEdit ? (
              <fieldset className="flex flex-col gap-2">
                <legend className={cn('bw-label-sm mb-2', sub)}>{t('Belongs to')}</legend>
                <div className="flex flex-wrap gap-2">
                  <SheetChip light={light} selected={!form.ownerId} onClick={() => set('ownerId', null)}>
                    {t('The band')}
                  </SheetChip>
                  <SheetChip light={light} selected={!!myId && form.ownerId === myId} onClick={() => set('ownerId', myId)}>
                    {t('Me (personal)')}
                  </SheetChip>
                  {/* A member's own gear, opened by an admin: it stays theirs unless changed here. */}
                  {editing && editing !== 'new' && editing.owner_id && editing.owner_id !== myId && (
                    <SheetChip light={light} selected={form.ownerId === editing.owner_id} onClick={() => set('ownerId', editing.owner_id ?? null)}>
                      {ownerName(editing.owner_id)}
                    </SheetChip>
                  )}
                </div>
              </fieldset>
            ) : (
              <p className={cn('bw-body-sm', light ? 'text-muted-foreground' : 'text-sheet-foreground/80')}>{t('Personal gear: the band sees it, only you and the admins can change it.')}</p>
            )}

            <fieldset className="flex flex-col gap-2">
              <legend className={cn('bw-label-sm mb-2', sub)}>{t('Category')}</legend>
              <div className="flex flex-wrap gap-2">
                {sheetCategories.map((c) => (
                  <SheetChip light={light} key={c} selected={!customCategory && sameCategory(form.category, c)} onClick={() => pickCategory(c)}>
                    {categoryLabel[c] ?? c}
                  </SheetChip>
                ))}
                <SheetChip
                  light={light}
                  selected={customCategory}
                  onClick={() => {
                    setCustomCategory(true);
                    set('category', '');
                  }}
                >
                  <Plus className="w-4 h-4 -ml-1 mr-1" />
                  {t('Custom', { context: 'category' })}
                </SheetChip>
              </div>
              {customCategory && (
                <div className="mt-2">
                  <PillField
                    tone={light ? 'default' : 'sheet'}
                    label={t('Category name')}
                    placeholder={t('e.g. Keys, In-ear monitors')}
                    maxLength={CUSTOM_CATEGORY_MAX}
                    autoFocus
                    value={form.category}
                    onChange={(e) => set('category', e.target.value)}
                  />
                </div>
              )}
            </fieldset>

            <fieldset className="flex flex-col gap-2">
              <legend className={cn('bw-label-sm mb-2', sub)}>{t('Status')}</legend>
              <div className="flex flex-wrap gap-2">
                {statusChoices.map((s) => (
                  <SheetChip light={light} key={s} selected={form.status === s} onClick={() => set('status', s)}>
                    {statusLabel[s] ?? s}
                  </SheetChip>
                ))}
              </div>
            </fieldset>

            <div className="flex flex-col gap-2">
              <label htmlFor="gear-qty" className={cn('bw-label-sm', sub)}>
                {t('Quantity')}
              </label>
              <div className="flex items-center gap-3">
                <IconButton
                  label={t('Decrease quantity')}
                  variant={light ? 'outline' : 'sheet'}
                  icon={<Minus />}
                  onClick={() => set('quantity', Math.max(minQty, form.quantity - 1))}
                  disabled={form.quantity <= minQty}
                />
                <input
                  id="gear-qty"
                  type="number"
                  min={minQty}
                  inputMode="numeric"
                  value={form.quantity}
                  onChange={(e) => set('quantity', Math.max(minQty, parseInt(e.target.value) || minQty))}
                  className={cn('w-20 h-[52px] rounded-full text-center bw-num outline-none focus:border-2', light ? 'bg-card border border-border text-foreground focus:border-foreground' : 'bg-white/10 border border-white/20 text-sheet-foreground focus:border-white', '[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none')}
                />
                <IconButton label={t('Increase quantity')} variant={light ? 'outline' : 'sheet'} icon={<Plus />} onClick={() => set('quantity', form.quantity + 1)} />
              </div>
            </div>

            <PillField
              tone={light ? 'default' : 'sheet'}
              label={t('Location / who has it')}
              placeholder={t("Rehearsal room, Alex's van…")}
              value={form.location}
              onChange={(e) => set('location', e.target.value)}
            />
            {showPrivate && (
              <>
                <PillField
                  tone={light ? 'default' : 'sheet'}
                  label={t('Serial number')}
                  placeholder={t('Optional')}
                  value={form.serialNumber}
                  onChange={(e) => set('serialNumber', e.target.value)}
                />
                <div className="grid grid-cols-2 gap-3">
                  <PillField
                    tone={light ? 'default' : 'sheet'}
                    label={t('Purchase date')}
                    type="date"
                    value={form.purchaseDate}
                    onChange={(e) => set('purchaseDate', e.target.value)}
                  />
                  <PillField
                    tone={light ? 'default' : 'sheet'}
                    label={t('Purchase price')}
                    inputMode="decimal"
                    placeholder="0.00"
                    value={form.purchasePrice}
                    onChange={(e) => set('purchasePrice', e.target.value)}
                  />
                </div>
              </>
            )}
            <div className="flex flex-col gap-2">
              <label htmlFor="gear-notes" className={cn('bw-label-sm', sub)}>
                {t('Notes')}
              </label>
              <textarea
                id="gear-notes"
                rows={3}
                placeholder={t('Condition, spare parts, who to ask…')}
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
                className={light ? lightField : sheetField}
              />
            </div>
            </fieldset>
          </form>
    );
  };
  const itemActions = (light: boolean) => (
          <div className="flex flex-col gap-2">
            <SaveStatus save={persist} />
            {!refused && (
              <PillButton type="submit" form={light ? 'gear-form-pane' : 'gear-form'} loading={saving} disabled={!formValid}>
                {isNew ? t('Save item') : t('Save changes')}
              </PillButton>
            )}
            {!isNew && !refused && (
              <PillButton
                variant="danger"
                icon={<Trash2 className="w-[18px] h-[18px]" />}
                disabled={saving}
                onClick={() => editing && !isNew && requestDeleteItem(editing as InventoryItem)}
              >
                {t('Delete item')}
              </PillButton>
            )}
          </div>
  );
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
            aria-label={isNew ? t('Add equipment') : t('Edit equipment')}
            data-testid="gear-item-detail"
          >
            <ScreenHeader pane onBack={requestClose} overline={t('Gear & inventory')} title={isNew ? t('Add equipment') : t('Edit equipment')} titleSize="h1" />
            <div className="flex-1 px-4 pt-2 pb-4 w-full">{itemForm(true)}</div>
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
            [t('Status'), statusLabel[item.status] ?? item.status],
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
  const gearBody = (
    <>
        {showKits ? (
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
                <PillButton icon={<Plus className="w-[18px] h-[18px]" />} onClick={() => openKitEditor('new')}>
                  {t('New kit')}
                </PillButton>
              </div>
            )}
          </>
        ) : (
        <>
        {!hubShell && searchField}

        {!hubShell && categoryChips(false)}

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
              <h2 className="bw-h3">{t('No equipment found')}</h2>
              <p className="bw-body-sm text-muted-foreground max-w-xs">{t("Add items to keep track of your band's gear.")}</p>
            </div>
          </Card>
        ) : (
          <ul className="flex flex-col gap-4">
            {filteredItems.map((item) => {
              const status = STATUS_CONFIG[item.status];
              const category = canonicalCategory(item.category);
              const Icon = CATEGORY_ICON[category] ?? Package;
              const editable = mayEdit(item);
              const meta = [
                item.owner_id ? t('Personal · {name}', { name: ownerName(item.owner_id) }) : null,
                categoryLabel[category] ?? category,
                t('qty {count}', { count: item.quantity }),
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
                    'relative flex items-center gap-3 p-4 pr-2 rounded-[24px]',
                    selected ? 'bg-surface-inverse text-surface-inverse-foreground' : 'bg-card text-card-foreground',
                  )}
                >
                  <span className="w-11 h-11 rounded-full bg-foreground/[0.08] flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5" />
                  </span>
                  {editable ? (
                    <button
                      type="button"
                      // Dec 20 feedback 267: changes in the form beside the list ask first.
                      onClick={() => guard.leave(() => openEdit(item))}
                      aria-label={t('Edit {name}', { name: item.name })}
                      aria-current={selected ? 'true' : undefined}
                      className="flex-1 min-w-0 flex flex-col gap-1 text-left after:absolute after:inset-0 after:rounded-[24px] after:content-['']"
                    >
                      <span className="bw-label-md truncate">{item.name}</span>
                      <span className={cn('bw-body-sm truncate', selected ? 'text-surface-inverse-foreground/70' : 'text-muted-foreground')}>{meta}</span>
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
                      className="flex-1 min-w-0 flex flex-col gap-1 text-left after:absolute after:inset-0 after:rounded-[24px] after:content-['']"
                    >
                      <span className="bw-label-md truncate">{item.name}</span>
                      <span className={cn('bw-body-sm truncate', selected ? 'text-surface-inverse-foreground/70' : 'text-muted-foreground')}>{meta}</span>
                    </button>
                  )}
                  {selected && <Check className="w-4 h-4 shrink-0" aria-hidden />}
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span className={cn('w-2 h-2 rounded-full', status?.dot ?? 'bg-muted-foreground')} aria-hidden />
                    <span className="bw-label-xs">{statusLabel[item.status] ?? item.status}</span>
                  </span>
                  {editable ? (
                    // Part U · U1.1: one row action ("…"), the delete inside it.
                    <IconButton
                      label={t('Actions for {name}', { name: item.name })}
                      variant="ghost"
                      size="sm"
                      icon={<MoreHorizontal />}
                      aria-haspopup="dialog"
                      className={cn('relative z-10', !selected && 'text-muted-foreground')}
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

        {!hubShell && !loading && !loadError && (
          <div className="bw-sticky-cta sticky bottom-0 -mx-4 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
            <PillButton icon={<Plus className="w-[18px] h-[18px]" />} onClick={() => guard.leave(openAdd)}>
              {canEdit ? t('Add equipment') : t('Add my gear')}
            </PillButton>
          </div>
        )}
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
        onClose={() => setKitEditor(null)}
        onSave={saveKit}
        onDelete={removeKit}
        deleteAsks
        inventoryFailed={!!loadError}
        onRetryInventory={() => void fetchItems()}
        onAddItems={() => {
          // Case 264: no gear yet, so the kit can't be made: add the first item.
          setKitEditor(null);
          setTab('items');
          openAdd();
        }}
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
        title={isNew ? t('Add equipment') : t('Edit equipment')}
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
              <li key={g.id} className="flex items-center gap-3 py-2.5 min-w-0">
                <span className="bw-body-md font-semibold flex-1 min-w-0 truncate">{g.title}</span>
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
          title={t('Gear & kits')}
          overline={t('Equipment & assets')}
          onBack={onBack}
          actions={<AcademyHelpButton article={showKits ? 'gear-kits' : 'gear-inventory'} />}
          search={showKits ? undefined : { value: searchQuery, onChange: setSearchQuery, placeholder: t('Search equipment, mics, cables…') }}
          tabs={[
            { key: 'items', label: t('Items'), count: tabCount.items },
            { key: 'kits', label: t('Kits'), count: tabCount.kits },
          ]}
          tab={tab}
          onTab={(k) => {
            setTab(k as GearTab);
            if (k === 'items') setOpenKitId(null);
          }}
          extra={
            showKits ? undefined : (
              <>
                {categoryChips(hubShell === 'rail')}
                {hubShell === 'rail' && !loading && items.length > 0 && (
                  <dl className="flex flex-col gap-2 pt-2" data-testid="gear-stats">
                    {[
                      { label: t('Available'), value: statusCounts.available ?? 0 },
                      { label: t('In use'), value: statusCounts.in_use ?? 0 },
                      { label: t('Maintenance'), value: (statusCounts.maintenance ?? 0) + (statusCounts.lost ?? 0) },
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
                <PillButton icon={<Plus className="w-[18px] h-[18px]" />} onClick={() => openKitEditor('new')}>
                  {t('New kit')}
                </PillButton>
              ) : (
                <PillButton icon={<Plus className="w-[18px] h-[18px]" />} onClick={() => guard.leave(openAdd)}>
                  {canEdit ? t('Add equipment') : t('Add my gear')}
                </PillButton>
              )
            ) : undefined
          }
          detailOpen={!!openKit || !!editing || !!viewing}
          // With an item open the rail folds away: search, filters and Add stay over the
          // list, so the next item is one tap away (265).
          folded={
            showKits
              ? undefined
              : {
                  action: gearCta && editing !== 'new' && (
                    <IconButton label={canEdit ? t('Add equipment') : t('Add my gear')} variant="filled" icon={<Plus />} onClick={() => guard.leave(openAdd)} />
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
        title={t('Gear & inventory')}
        actions={
          <>
            <AcademyHelpButton article={showKits ? 'gear-kits' : 'gear-inventory'} />
            {/* Part U · U1.1: no "+" here; the button pinned at the bottom is the one primary. */}
          </>
        }
      >
        {/* Figma "Items 32 | Kits 3" segment. */}
        <div role="tablist" aria-label={t('Gear')} className="flex p-1 gap-1 rounded-full bg-card">
          {(['items', 'kits'] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => {
                setTab(id);
                if (id === 'items') setOpenKitId(null);
              }}
              className={cn(
                'flex-1 h-11 px-3 rounded-full bw-label-sm inline-flex items-center justify-center gap-2 transition-colors',
                tab === id ? 'bg-foreground text-background' : 'text-foreground',
              )}
            >
              {id === 'items' ? t('Items') : t('Kits')}
              {tabCount[id] !== undefined && <span className="opacity-60">{tabCount[id]}</span>}
            </button>
          ))}
        </div>
      </ScreenHeader>

      <div className="flex-1 flex flex-col gap-4 px-4 pt-4 max-w-2xl mx-auto w-full" style={{ paddingBottom: gearCta ? 0 : 'calc(var(--safe-bottom) + 40px)' }}>
        {gearBody}
      </div>

      {gearOverlays}
    </motion.div>
  );
};

export default InventoryView;
