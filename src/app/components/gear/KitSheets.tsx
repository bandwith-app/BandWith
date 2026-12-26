/**
 * Kit sheets: create / edit a kit from the inventory, and "Use for a gig".
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, Plus, X } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { BwSheet, DetailsRow, PillButton, PillField, FormError, SearchField } from '@/app/components/bw';
import { IconButton } from '@/app/components/bw/Screen';
import { DotCheckbox } from '@/app/components/ui/DotCheckbox';
import { ActionError } from '@/app/components/bw/SaveStatus';
import type { InventoryItem } from '@/lib/services/inventory';
import type { GearKit, KitGig } from '@/lib/gearKits';
import { asTyped, parseGearLine, type GearLine } from '@/lib/gearGuess';
import { useT } from '@/lib/i18n';
import { useAddGearError } from './useAddGear';
import { GearRowText, PILL_WRAPS, gearCategoryLabel, kitGigDate } from './KitParts';

/* ───────────────────────────── Create / edit ──────────────────────────── */

export interface KitEditorValue {
  name: string;
  notes: string;
  itemIds: string[];
}

export const KitEditorSheet: React.FC<{
  open: boolean;
  kit: GearKit | null;
  initialItemIds: string[];
  inventory: InventoryItem[];
  saving: boolean;
  deleting?: boolean;
  error: string | null;
  /** The save was refused for good (219): the saved kit, read-only. */
  refused?: boolean;
  onClose: () => void;
  /** Resolves true when saved (the leave question's Save waits for it). */
  onSave: (value: KitEditorValue) => void | Promise<boolean>;
  /**
   * Delete kit. The question (which gigs use it) and the Undo belong to the caller (12-20 feedback
   * case 268); without `deleteAsks`, a second tap confirms here as before.
   */
  onDelete?: () => void;
  deleteAsks?: boolean;
  /**
   * Gear not in the list yet is typed right here (owner, Dec 22), also with no gear at all (case
   * 264): it goes in the band's gear, and its id in the kit. Throws when it couldn't be added.
   */
  onAddNew: (line: GearLine) => Promise<string>;
  /** What couldn't be added is given up (left out, or the sheet closed). */
  onForgetNew?: () => void;
  /** The gear list didn't load (case 264): say so, with Try again, never "add items first". */
  inventoryFailed?: boolean;
  onRetryInventory?: () => void;
  /** Above the gig page's own sheets (case 264: a kit made from a gig). */
  zIndex?: number;
}> = ({ open, kit, initialItemIds, inventory, saving, deleting, error, refused = false, onClose, onSave, onDelete, deleteAsks, onAddNew, onForgetNew, inventoryFailed, onRetryInventory, zIndex = 110 }) => {
  const t = useT();
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [itemIds, setItemIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const [more, setMore] = useState(false);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  /** Not added, and put back in the field: as it was sent, until the field changes. */
  const [again, setAgain] = useState<GearLine | null>(null);
  /** Not added, with something else typed meanwhile: listed under the field. */
  const [left, setLeft] = useState<GearLine[]>([]);
  /** Save adds what is typed first: nothing else changes meanwhile. */
  const [keeping, setKeeping] = useState(false);
  const [said, setSaid] = useState('');
  /** Something was ticked or unticked by hand since: what is in the field only looks for things. */
  const [looking, setLooking] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const addErrorText = useAddGearError();
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(kit?.name ?? '');
    setNotes(kit?.notes ?? '');
    setItemIds(initialItemIds);
    setQuery('');
    setMore(false);
    setAddError(null);
    setAgain(null);
    setLeft([]);
    setSaid('');
    setLooking(false);
    setConfirmDelete(false);
    // Reset only when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, kit?.id]);

  const forgetNew = useRef(onForgetNew);
  forgetNew.current = onForgetNew;
  // As it closes, also when the page takes it away.
  useEffect(() => (open ? () => forgetNew.current?.() : undefined), [open]);

  useEffect(() => {
    if (!refused || !kit) return;
    setName(kit.name);
    setNotes(kit.notes ?? '');
    setItemIds(initialItemIds);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the refusal comes
  }, [refused]);

  const selected = useMemo(() => new Set(itemIds), [itemIds]);
  const toggle = (id: string) => setItemIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const q = query.trim().toLowerCase();
  // What isn't there yet: as it is read ("SM58", 4), or the whole line as typed.
  const line = q ? parseGearLine(query) : null;
  const shown = inventory.filter(
    (i) => !q || [q, line?.name.toLowerCase()].some((x) => x && i.name.toLowerCase().includes(x)) || gearCategoryLabel(i.category).toLowerCase().includes(q),
  );
  const isNew = (g: GearLine) => !inventory.some((i) => i.name.trim().toLowerCase() === g.name.toLowerCase());
  const offers = line ? [line, ...(line.typed ? [asTyped(line.typed)] : [])].filter(isNew) : [];
  const latestQuery = useRef(query);
  latestQuery.current = query;
  /** There already, under the name typed (or read from it): Enter and Save tick it. */
  const named = (n?: string) => (n ? inventory.find((i) => i.name.trim().toLowerCase() === n.toLowerCase()) : undefined);
  const match = q ? named(q) ?? named(again ? again.name : line?.name) : undefined;
  const unticked = match && (!looking || again) && !selected.has(match.id) ? match : null;
  /** Typed and not added yet, as Enter or its button would add it. A word that only filters isn't. */
  const pending = match ? null : again ?? (!looking && offers[0] && (shown.length === 0 || offers[0].typed) ? offers[0] : null);
  /** Those not added before, in order, then the one in the field. Their ids, or null: one wasn't (said by the field). */
  const addThem = async (listed: GearLine[], typed: GearLine | null): Promise<string[] | null> => {
    if (adding) return null;
    const text = query;
    const same = (a: GearLine) => (b: GearLine) => a.name.toLowerCase() === b.name.toLowerCase() && a.quantity === b.quantity;
    let mine = typed;
    setAdding(true);
    if (mine) {
      // The field is free for the next one at once; put back if it isn't added and nothing else was typed.
      setQuery('');
      latestQuery.current = '';
      setAgain(null);
    }
    const made: string[] = [];
    try {
      // The same typed again is that one, not a second.
      for (const g of [...listed, ...(mine && !listed.some(same(mine)) ? [mine] : [])]) {
        const id = await onAddNew(g);
        made.push(id);
        setItemIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
        setLeft((l) => l.filter((x) => !same(g)(x)));
        setSaid(t('{name} added', { name: g.name }));
        if (mine && same(g)(mine)) mine = null;
      }
      return made;
    } catch (e) {
      const back = mine;
      if (back && !latestQuery.current.trim()) {
        setQuery(text);
        setAgain(back);
      } else if (back) setLeft((l) => (l.some(same(back)) ? l : [...l, back]));
      setAddError(addErrorText(e));
      return null;
    } finally {
      setAdding(false);
    }
  };
  /** From the field, and ready for the next one. */
  const addNew = (g: GearLine) => {
    void addThem([], g);
    search.current?.focus();
  };
  const failedAdd = left.length > 0 || again ? addError : null;
  const results = useRef<HTMLUListElement>(null);
  /**
   * Enter: ticks the item with this name, or adds it when nothing looks like it. "Snare" with only a
   * "Snare stand" there is for the person to say: the choices come to the front (on a phone the keyboard goes).
   */
  const enter = () => {
    if (match) {
      if (!selected.has(match.id)) toggle(match.id);
      setQuery('');
      setAgain(null);
      setSaid(t('{name} added', { name: match.name }));
    } else if (again) addNew(again);
    else if (offers[0] && shown.length === 0) addNew(offers[0]);
    else if (q) results.current?.querySelector('button')?.focus();
  };

  const busy = saving || !!deleting || adding;
  const close = () => !busy && onClose();
  // Dec 20 feedback 23: a typed name, notes or a changed item list ask before
  // they are lost (X, a tap outside, Back); unchanged, the sheet just closes.
  const initialIds = initialItemIds.join(',');
  const dirty =
    open && !refused && (name !== (kit?.name ?? '') || notes !== (kit?.notes ?? '') || itemIds.join(',') !== initialIds || !!unticked || !!pending || left.length > 0);
  const canSave = !!name.trim();
  /** What was typed for the kit goes in it too: false when it couldn't be added, or the kit not saved. */
  const save = async () => {
    let made: string[] | null = [];
    if (pending || left.length > 0) {
      setKeeping(true);
      made = await addThem(left, pending);
      setKeeping(false);
      if (!made) {
        requestAnimationFrame(() => search.current?.focus()); // where it says why
        return false;
      }
    }
    if (unticked) {
      setItemIds((prev) => (prev.includes(unticked.id) ? prev : [...prev, unticked.id]));
      setQuery('');
      setAgain(null);
      made = [unticked.id, ...made];
    }
    return (await onSave({ name, notes, itemIds: [...new Set([...itemIds, ...made])] })) !== false;
  };
  const submit = () => {
    if (!busy && canSave) void save();
  };

  return (
    <BwSheet
      portal
      open={open}
      onClose={close}
      overline={t('Gear kit')}
      title={kit ? t('Edit kit') : t('New kit')}
      zIndex={zIndex}
      leaveGuard={{
        dirty,
        busy,
        onSave: canSave ? save : undefined,
        saveError: error ?? failedAdd,
        title: kit ? t('Save {name}?', { name: kit.name }) : undefined,
      }}
      footer={
        <div className="flex flex-col gap-2">
          {/* Dec 20 feedback 270: a refusal stays by the button, in words, with Try again. */}
          {error && <ActionError message={error} refused={refused} onRetry={confirmDelete && onDelete ? onDelete : submit} />}
          {!refused && (
            <PillButton className={PILL_WRAPS} type="submit" form="kit-form" loading={saving} idle={!!kit && !dirty && !error} disabled={!canSave || busy}>
              {kit ? t('Save changes') : t('Create kit')}
            </PillButton>
          )}
          {kit && onDelete && !refused && (
            <PillButton className={PILL_WRAPS} variant="danger" loading={deleting} disabled={saving} onClick={() => (deleteAsks || confirmDelete ? onDelete() : setConfirmDelete(true))}>
              {confirmDelete ? t('Tap again to delete the kit') : t('Delete kit')}
            </PillButton>
          )}
        </div>
      }
    >
      <form
        id="kit-form"
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <fieldset disabled={refused || keeping} className="contents">
        <PillField tone="sheet" label={t('Kit name')} required maxLength={80} placeholder={t('Club PA')} value={name} onChange={(e) => setName(e.target.value)} />
        <fieldset className="flex flex-col gap-3">
          <legend className="bw-label-sm text-sheet-foreground/70 mb-2 flex w-full">
            <span className="flex-1">{t('What goes in it')}</span>
            <span>{t('{count} selected', { count: itemIds.length })}</span>
          </legend>
          {inventoryFailed && inventory.length === 0 ? (
            <div role="alert" className="flex flex-col items-start gap-3">
              <p className="bw-body-sm text-sheet-foreground/80">{t("Couldn't load your gear")}</p>
              {onRetryInventory && (
                <PillButton size="md" variant="outline" fullWidth={false} onClick={onRetryInventory}>
                  {t('Try again')}
                </PillButton>
              )}
            </div>
          ) : (
            <>
              <SearchField
                inline
                inputRef={search}
                enterKeyHint="done"
                autoCorrect="off" // a phone "corrects" brands and model names
                spellCheck={false}
                value={query}
                onChange={(v) => {
                  setQuery(v);
                  setAgain(null);
                  setSaid('');
                  setLooking(false);
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                  // Never the form's own Save.
                  e.preventDefault();
                  enter();
                }}
                label={t('Find or add gear')}
                placeholder={t('Find or add gear')}
                className="bg-white/10 text-white border-white/20 focus-within:border-white [&_button]:text-white/70 [&_input]:placeholder:text-white/60"
              />
              <p role="status" className="sr-only">{said}</p>
              {inventory.length === 0 && !q && (
                <p className="bw-body-sm text-sheet-foreground/70">{t('Type the first thing you take, like “Shure SM58 x4”. It goes in your gear and in this kit.')}</p>
              )}
              {failedAdd && (
                <div data-keep-keyboard="">
                  <ActionError
                    message={failedAdd}
                    onRetry={() => {
                      void addThem(left, again);
                      search.current?.focus();
                    }}
                    retrying={adding}
                  />
                </div>
              )}
              {left.length > 0 && (
                <ul data-keep-keyboard="" aria-label={t('Not added yet')} className="flex flex-col rounded-[24px] bg-sheet-foreground/[0.08] px-4 divide-y divide-white/10">
                  {left.map((g, i) => (
                    <li key={i} className="flex items-center gap-3 py-1.5 min-h-14">
                      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <span className="bw-body-md font-semibold leading-tight [overflow-wrap:anywhere]">
                          {g.name}
                          {g.quantity > 1 && <span className="opacity-70 font-normal"> ×{g.quantity}</span>}
                        </span>
                        <span className="bw-label-xs opacity-70">{t('Not added yet')}</span>
                      </span>
                      <IconButton
                        label={t('Leave out {name}', { name: g.name })}
                        variant="sheet"
                        icon={<X />}
                        disabled={adding}
                        onClick={() => {
                          setLeft((l) => l.filter((x) => x !== g));
                          onForgetNew?.();
                          search.current?.focus();
                        }}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {(shown.length > 0 || offers.length > 0) && (
                <ul ref={results} className="flex flex-col rounded-[24px] bg-sheet-foreground/[0.08] px-4 divide-y divide-white/10">
                  {shown.map((item) => {
                    const on = selected.has(item.id);
                    return (
                      <li key={item.id}>
                        <button type="button" role="checkbox" aria-checked={on} onClick={() => { toggle(item.id); setLooking(true); if (item === match) setAgain(null); }} className="w-full min-h-14 flex items-center gap-3 py-3 text-left">
                          <DotCheckbox checked={on} activeColor="#fff" checkColor="#000" inactiveColor="rgba(255,255,255,0.5)" />
                          <GearRowText status={item.status}>
                            <span className="bw-body-md font-semibold leading-tight [overflow-wrap:anywhere]">
                              {item.name}
                              {Number(item.quantity) > 1 && <span className="opacity-70 font-normal"> ×{item.quantity}</span>}
                            </span>
                            <span className="bw-label-xs opacity-70 [overflow-wrap:anywhere]">{[gearCategoryLabel(item.category), item.location].filter(Boolean).join(' · ')}</span>
                          </GearRowText>
                        </button>
                      </li>
                    );
                  })}
                  {offers.map((g, i) => (
                    <li key={i}>
                      <button type="button" data-keep-keyboard="" disabled={adding} onClick={() => addNew(g)} className="w-full min-h-14 flex items-center gap-3 py-3 text-left disabled:opacity-60">
                        <span className="w-8 h-8 rounded-[8px] bg-white text-black flex items-center justify-center shrink-0">
                          {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                        </span>
                        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                          <span className="bw-body-md font-semibold leading-tight [overflow-wrap:anywhere]">
                            {t('Add “{name}”', { name: g.name })}
                            {g.quantity > 1 && <span className="opacity-70 font-normal"> ×{g.quantity}</span>}
                          </span>
                          <span className="bw-label-xs opacity-70">{i === 0 ? t('To your gear and to this kit') : t('As you typed it')}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </fieldset>
        <DetailsRow label={t('Details')} summary={notes.trim() || t('Notes')} open={more} onToggle={() => setMore((v) => !v)} tone="sheet">
        <div className="flex flex-col gap-2">
          <label htmlFor="kit-notes" className="bw-label-sm text-sheet-foreground/70">
            {t('Notes')}
          </label>
          <textarea
            id="kit-notes"
            rows={2}
            maxLength={2000}
            placeholder={t('What it’s for, how it packs…')}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full px-4 py-3.5 rounded-[24px] bg-white/10 border border-white/20 text-[18px] font-medium text-white placeholder:text-white/40 outline-none focus:border-2 focus:border-white resize-none"
          />
        </div>
        </DetailsRow>
        </fieldset>
      </form>
    </BwSheet>
  );
};

/* ───────────────────────────── Use for a gig ──────────────────────────── */

export const UseKitSheet: React.FC<{
  open: boolean;
  kitName: string;
  gigs: KitGig[] | null;
  linkedIds: Set<string>;
  busyId: string | null;
  error: string | null;
  onClose: () => void;
  onToggle: (gig: KitGig) => void;
}> = ({ open, kitName, gigs, linkedIds, busyId, error, onClose, onToggle }) => {
  const t = useT();
  return (
    <BwSheet
      portal
      open={open}
      onClose={onClose}
      overline={kitName}
      title={t('Use for a gig')}
      zIndex={110}
      footer={<PillButton variant="white" onClick={onClose}>{t('Done')}</PillButton>}
    >
      <div className="flex flex-col gap-4">
        <p className="bw-body-sm text-sheet-foreground/70">{t('Every item in the kit goes with the band on that date.')}</p>
        {error && <FormError>{error}</FormError>}
        {gigs === null ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-6 h-6 animate-spin opacity-70" />
          </div>
        ) : gigs.length === 0 ? (
          <p className="bw-body-md">{t('No upcoming gigs yet.')}</p>
        ) : (
          <ul className="flex flex-col rounded-[24px] bg-sheet-foreground/[0.08] px-4 divide-y divide-white/10">
            {gigs.map((gig) => {
              const on = linkedIds.has(gig.id);
              return (
                <li key={gig.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    disabled={!!busyId}
                    onClick={() => onToggle(gig)}
                    className="w-full flex flex-wrap items-center gap-x-3 gap-y-2 py-3 text-left disabled:opacity-60"
                  >
                    <span className="grow basis-[9rem] min-w-0 flex flex-col gap-0.5">
                      <span className="bw-body-md font-semibold leading-tight [overflow-wrap:anywhere]">{gig.title}</span>
                      <span className="bw-label-xs opacity-60">{kitGigDate(gig.date) || t('Date to be set')}</span>
                    </span>
                    {busyId === gig.id ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : (
                      <span className={cn('min-h-8 px-3 py-1 rounded-full inline-flex items-center gap-1.5 bw-label-xs shrink-0', on ? 'bg-white text-black' : 'border border-white/40')}>
                        {on && <Check className="w-3.5 h-3.5" />}
                        {on ? t('Kit added') : t('Add kit')}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </BwSheet>
  );
};
