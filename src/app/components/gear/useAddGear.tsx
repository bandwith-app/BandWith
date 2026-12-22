/**
 * Add gear (owner, Dec 22: "it takes too long"): one field. Type the name, Enter, and it is ready
 * for the next one; paste a list and every line is an item. The app fills in the rest (whose it
 * is, category, how many) and shows it under Details, where a choice made by hand always wins.
 * The caller puts `body` and `actions` in its sheet, or in the pane beside the list.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Check, X } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { DetailsRow, QuickAddField } from '@/app/components/bw/QuickAdd';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { asTyped, parseGearLine, parseGearList, GEAR_LIST_MAX, type GearLine } from '@/lib/gearGuess';
import { createInventoryItems, deleteInventoryItem, type InventoryInput, type InventoryItem } from '@/lib/services/inventory';
import { isOfflineError } from '@/lib/offline/networkErrors';
import { generateClientId } from '@/lib/offline/syncQueue';
import { showAppToast } from '@/lib/appToast';
import { isRefusal } from '@/lib/saveAction';
import { userMessage } from '@/lib/userError';
import { useT } from '@/lib/i18n';
import { GearFields, GearStatusField, type SetGearField } from './GearFields';
import { gearCategoryLabel, gearStatusLabel } from './KitParts';

export const EMPTY_GEAR: InventoryInput = {
  name: '', category: 'Other', quantity: 1, status: 'available', location: '', notes: '', serialNumber: '', purchaseDate: '', purchasePrice: '',
};

/** Why nothing was added, in words: with no signal, that it is all still here. */
export const useAddGearError = () => {
  const t = useT();
  return (error: unknown) => (isOfflineError(error) ? t('No signal: not added yet. What you typed is still here.') : userMessage(error, t('Not saved')));
};

interface Options {
  bandId: string;
  /** The band's gear, to say what is already there. */
  items: InventoryItem[];
  canEdit: boolean;
  myId: string | null;
  /** "The band", "You": whose the new items are. */
  ownerLabel: (ownerId: string | null | undefined) => string;
  onAdded: (items: InventoryItem[]) => void;
  /** Undo took it away. */
  onRemoved: (item: InventoryItem) => void;
  onDone: () => void;
}

export function useAddGear({ bandId, items, canEdit, myId, ownerLabel, onAdded, onRemoved, onDone }: Options) {
  const t = useT();
  const errorText = useAddGearError();
  const field = useRef<HTMLInputElement>(null);
  const listHead = useRef<HTMLHeadingElement>(null);
  const [line, setLine] = useState('');
  /** "Keep as typed": the whole line is the name, until the field is empty again. */
  const [literal, setLiteral] = useState(false);
  const [list, setList] = useState<GearLine[] | null>(null);
  const [cut, setCut] = useState(false);
  const [form, setForm] = useState<InventoryInput>(EMPTY_GEAR);
  const [start, setStart] = useState<{ ownerId: string | null; category: string | null }>({ ownerId: null, category: null });
  const [byHand, setByHand] = useState<{ category?: true; quantity?: true }>({});
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<InventoryItem[]>([]);
  const [said, setSaid] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; refused: boolean } | null>(null);
  /** The same items sent again keep their ids: an answer that got lost never makes two. */
  const sent = useRef<{ of: string; ids: string[] } | null>(null);

  const parsed = literal && line.trim() ? asTyped(line.trim()) : parseGearLine(line);
  const categoryOf = (g: GearLine) => (g.category === 'Other' && start.category ? start.category : g.category);
  const item: InventoryInput = {
    ...form,
    name: parsed?.name ?? '',
    quantity: byHand.quantity ? form.quantity : parsed?.quantity ?? 1,
    category: byHand.category ? form.category : parsed ? categoryOf(parsed) : start.category ?? 'Other',
  };
  const count = list?.length ?? 0;
  const ready = list ? count > 0 : !!item.name && !!item.category.trim();
  const dirty = !!line.trim() || count > 0 || JSON.stringify(form) !== JSON.stringify({ ...EMPTY_GEAR, ownerId: start.ownerId });

  // The list takes the field's place: whoever uses a screen reader or the keyboard goes there.
  const hasList = !!list;
  useEffect(() => {
    if (hasList) listHead.current?.focus();
  }, [hasList]);

  const clear = (ownerId: string | null) => {
    setLine('');
    setLiteral(false);
    setList(null);
    setCut(false);
    setByHand({});
    setOpen(false);
    setForm({ ...EMPTY_GEAR, ownerId });
    setError(null);
    sent.current = null;
  };
  /** Opened: `category` is the one the list is filtered by. */
  const begin = (category: string | null) => {
    const ownerId = canEdit ? null : myId;
    setStart({ ownerId, category });
    setAdded([]);
    setSaid('');
    clear(ownerId);
  };

  /** Throws when nothing was added (all of them are, or none). */
  const save = async () => {
    const inputs = list ? list.map((g) => ({ ...form, name: g.name, quantity: g.quantity, category: categoryOf(g) })) : [item];
    const of = JSON.stringify(inputs);
    if (sent.current?.of !== of) sent.current = { of, ids: inputs.map(() => generateClientId()) };
    const ids = sent.current.ids;
    const { data, error: failed } = await createInventoryItems(bandId, inputs.map((x, i) => ({ ...x, id: ids[i] })));
    if (failed || !data) throw failed ?? new Error('not saved');
    const ownerId = form.ownerId ?? null;
    setStart((s) => ({ ...s, ownerId }));
    clear(ownerId);
    setAdded((a) => [...[...data].reverse(), ...a]);
    setSaid(data.length === 1 ? t('{name} added. What’s next?', { name: data[0].name }) : t('{count} items added. What’s next?', { count: data.length }));
    onAdded(data);
  };
  const add = async () => {
    if (saving || !ready) return;
    setSaving(true);
    setError(null);
    try {
      await save();
      // After the list, the field is drawn again first.
      requestAnimationFrame(() => field.current?.focus());
    } catch (e) {
      setError({ message: errorText(e), refused: isRefusal(e) });
    } finally {
      setSaving(false);
    }
  };

  const undo = async (it: InventoryItem) => {
    setAdded((a) => a.filter((x) => x.id !== it.id));
    setSaid(t('{name} removed', { name: it.name }));
    onRemoved(it);
    field.current?.focus();
    const { error: failed } = await deleteInventoryItem(it.id);
    if (!failed) return;
    setAdded((a) => [it, ...a]);
    onAdded([it]);
    setSaid('');
    showAppToast(userMessage(failed, t('Could not delete the item.')), 'error');
  };

  const set: SetGearField = (key, value) => {
    setError(null);
    if (key === 'category' || key === 'quantity') setByHand((b) => ({ ...b, [key]: true }));
    setForm((f) => ({ ...f, [key]: value }));
  };
  const typed = (v: string) => {
    setLine(v);
    setError(null);
    setSaid('');
    if (!v.trim()) setLiteral(false);
  };
  const pasted = (text: string) => {
    const lines = parseGearList(text);
    if (lines.length === 0) return;
    setError(null);
    setSaid('');
    setLine('');
    setLiteral(false);
    setCut(lines.length > GEAR_LIST_MAX);
    setList(lines.slice(0, GEAR_LIST_MAX));
  };
  const without = (i: number) => {
    const next = list!.filter((_, n) => n !== i);
    setList(next.length ? next : null);
    if (next.length) listHead.current?.focus();
    else requestAnimationFrame(() => field.current?.focus());
  };

  const twin = parsed && items.find((i) => i.name.trim().toLowerCase() === item.name.toLowerCase());
  const read = !!parsed?.typed && !byHand.quantity;
  const hint =
    [
      read && t('Read as {count} × {name}.', { count: parsed!.quantity, name: parsed!.name }),
      twin &&
        t('Already in your gear: {what}. Add makes a second one.', {
          what: [`×${twin.quantity}`, twin.location].filter(Boolean).join(' · '),
        }),
    ]
      .filter(Boolean)
      .join(' ') || said || t('You can paste a whole list, one item per line.');

  const summary = [
    ownerLabel(form.ownerId),
    !list && (parsed || byHand.category) && item.category.trim() ? gearCategoryLabel(item.category) : null,
    !list && item.quantity > 1 ? t('Quantity {count}', { count: item.quantity }) : null,
    form.status !== 'available' ? gearStatusLabel(form.status) : null,
    form.location?.trim(),
  ]
    .filter(Boolean)
    .join(' · ');

  const body = (light: boolean) => {
    const sub = light ? 'text-muted-foreground' : 'text-sheet-foreground/70';
    const box = cn('flex flex-col rounded-[24px] px-4 divide-y', light ? 'bg-card divide-border' : 'bg-white/[0.06] divide-white/10');
    const row = (g: { name: string; quantity: number; category: string }) => (
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="bw-body-md font-semibold leading-tight [overflow-wrap:anywhere]">
          {g.name}
          {Number(g.quantity) > 1 && <span className={cn('font-normal', sub)}> ×{g.quantity}</span>}
        </span>
        <span className={cn('bw-label-xs', sub)}>{gearCategoryLabel(g.category)}</span>
      </span>
    );
    return (
      <div className="flex flex-col gap-6">
        {list ? (
          <section className="flex flex-col gap-3" aria-labelledby="gear-list-head">
            <h3 id="gear-list-head" ref={listHead} tabIndex={-1} className="bw-label-md outline-none">
              {count === 1 ? t('1 item from your list') : t('{count} items from your list', { count })}
            </h3>
            {cut && <p className={cn('bw-body-sm', sub)}>{t('These are the first {count}. Add them, then paste the rest.', { count: GEAR_LIST_MAX })}</p>}
            <ul className={box}>
              {list.map((g, i) => (
                <li key={i} className="flex flex-wrap items-center gap-x-2 py-1.5 min-h-14">
                  {row({ ...g, category: categoryOf(g) })}
                  {g.typed && (
                    <PillButton size="sm" variant={light ? 'outline' : 'ghost'} fullWidth={false} className="min-h-11" aria-label={t('Keep “{text}” as typed', { text: g.typed })} onClick={() => setList(list.map((x, n) => (n === i ? asTyped(g.typed!) : x)))}>
                      {t('Keep as typed')}
                    </PillButton>
                  )}
                  <IconButton label={t('Leave out {name}', { name: g.name })} variant={light ? 'ghost' : 'sheet'} icon={<X />} onClick={() => without(i)} />
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <div className="flex flex-col gap-2">
            <QuickAddField
              ref={field}
              autoFocus
              tone={light ? 'default' : 'sheet'}
              label={t('What is it?')}
              placeholder={t('Shure SM58 x4')}
              value={line}
              onValue={typed}
              onAdd={() => void add()}
              onPasteList={pasted}
              hint={hint}
            />
            {read && (
              <PillButton
                size="sm"
                variant={light ? 'outline' : 'ghost'}
                fullWidth={false}
                className="self-start min-h-11"
                onClick={() => {
                  setLiteral(true);
                  field.current?.focus();
                }}
              >
                {t('Keep as typed')}
              </PillButton>
            )}
          </div>
        )}
        <DetailsRow label={t('Details')} summary={summary} open={open} onToggle={() => setOpen((v) => !v)} tone={light ? 'default' : 'sheet'}>
          <GearFields light={light} form={{ ...form, category: item.category, quantity: item.quantity }} set={set} items={items} canEdit={canEdit} myId={myId} minQuantity={1} showPrivate shared={!!list} />
          <GearStatusField light={light} value={form.status} onChange={(s) => set('status', s)} />
        </DetailsRow>
        {added.length > 0 && !open && (
          <section className="flex flex-col gap-2" aria-labelledby="gear-added-head">
            <h3 id="gear-added-head" className={cn('bw-label-sm', sub)}>
              {t('Added now · {count}', { count: added.length })}
            </h3>
            <ul className={box}>
              {added.map((a) => (
                <li key={a.id} className="flex items-center gap-3 py-1.5 min-h-14">
                  <Check className="w-4 h-4 shrink-0" aria-hidden />
                  {row(a)}
                  <PillButton size="sm" variant={light ? 'outline' : 'ghost'} fullWidth={false} className="min-h-11" aria-label={t('Undo {name}', { name: a.name })} onClick={() => void undo(a)}>
                    {t('Undo')}
                  </PillButton>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  };

  const actions = (
    <div className="flex flex-col gap-2">
      {error && <ActionError message={error.message} refused={error.refused} onRetry={() => void add()} retrying={saving} />}
      {added.length > 0 && !dirty ? (
        <PillButton onClick={onDone}>{t('Done')}</PillButton>
      ) : (
        <PillButton onClick={() => void add()} loading={saving} disabled={!ready}>
          {count > 1 ? t('Add {count} items', { count }) : t('Add')}
        </PillButton>
      )}
    </div>
  );

  return { body, actions, begin, dirty, saving, added, save: ready ? save : undefined, error: error?.message ?? null };
}

/** An item made while a kit is put together: in the band's gear, and its id for the kit. Throws when it couldn't be added. */
export function useGearForKit(bandId: string, onAdded: (item: InventoryItem) => void) {
  /** Sent again, the same line keeps its id: an answer that got lost never makes two. */
  const ids = useRef(new Map<string, string>());
  return async ({ name, quantity, category }: GearLine): Promise<string> => {
    const key = JSON.stringify([name, quantity]);
    const id = ids.current.get(key) ?? generateClientId();
    ids.current.set(key, id);
    const { data, error } = await createInventoryItems(bandId, [{ ...EMPTY_GEAR, id, name, quantity, category, ownerId: null }]);
    if (error || !data) throw error ?? new Error('not saved');
    ids.current.delete(key);
    onAdded(data[0]);
    return id;
  };
}
