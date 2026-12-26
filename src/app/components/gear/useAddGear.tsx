/**
 * Add gear (owner, Dec 22: "it takes too long"): one field. Type the name, Enter, and it is ready
 * for the next one; paste a list and every line is an item. The app fills in the rest (whose it
 * is, category, how many) and shows it under Details, where a choice made by hand always wins.
 * The caller puts `body` and `actions` in its sheet, or in the pane beside the list.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Check, Loader2, X } from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { DetailsRow, QuickAddField } from '@/app/components/bw/QuickAdd';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { asTyped, parseGearLine, parseGearList, GEAR_LIST_MAX, type GearLine } from '@/lib/gearGuess';
import { createInventoryItems, deleteInventoryItem, deleteInventoryItems, toInventoryRow, type InventoryInput, type InventoryItem } from '@/lib/services/inventory';
import { isNoAnswer, isOfflineError } from '@/lib/offline/networkErrors';
import { generateClientId, isTransientSyncError } from '@/lib/offline/syncQueue';
import { showAppToast } from '@/lib/appToast';
import { isRefusal } from '@/lib/saveAction';
import { userMessage } from '@/lib/userError';
import { useT } from '@/lib/i18n';
import { GearFields, GearStatusField, type SetGearField } from './GearFields';
import { PILL_WRAPS, gearCategoryLabel, gearStatusLabel } from './KitParts';

export const EMPTY_GEAR: InventoryInput = {
  name: '', category: 'Other', quantity: 1, status: 'available', location: '', notes: '', serialNumber: '', purchaseDate: '', purchasePrice: '',
};

/** Why nothing was added, in words: with no signal, that it is all still here. */
export const useAddGearError = () => {
  const t = useT();
  return (error: unknown) => (isOfflineError(error) || isNoAnswer(error) ? t('No signal: not added yet. What you typed is still here.') : userMessage(error, t('Not saved')));
};

/** What only one item can have: never copied on a whole list. */
type OwnFields = Pick<InventoryInput, 'serialNumber' | 'purchaseDate' | 'purchasePrice' | 'notes'>;
const NO_OWN: OwnFields = { serialNumber: '', purchaseDate: '', purchasePrice: '', notes: '' };

/** A line of the list. `own`: what was typed under Details for the item the list was pasted after. */
type ListLine = Omit<GearLine, 'category'> & { category: string; own?: OwnFields };

/** The form as it is filled in: put back as it was when the item couldn't be added. */
interface Filled {
  line: string;
  literal: boolean;
  list: ListLine[] | null;
  cut: boolean;
  form: InventoryInput;
  byHand: { category?: true; quantity?: true };
  open: boolean;
}

/** One Add on its way: the form is already free for the next one. */
interface Sending {
  /** Made here: sent again they are found on the server, not made twice. */
  ids: string[];
  inputs: InventoryInput[];
  filled: Filled;
  /** No answer came: the server may have them all the same. */
  lost?: boolean;
}

/**
 * Which of these may be taken away. One that is in the list by now (read again since) can be in a
 * kit already: it is the band's, and stays.
 */
const notInUse = (ids: Set<string>, items: InventoryItem[]) => {
  items.forEach((i) => ids.delete(i.id));
  return [...ids];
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
  const [list, setList] = useState<ListLine[] | null>(null);
  const [cut, setCut] = useState(false);
  const [form, setForm] = useState<InventoryInput>(EMPTY_GEAR);
  const [start, setStart] = useState<{ ownerId: string | null; category: string | null }>({ ownerId: null, category: null });
  const [byHand, setByHand] = useState<Filled['byHand']>({});
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<InventoryItem[]>([]);
  const [said, setSaid] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ words: string; refused: boolean } | null>(null);
  /** What is being added, first first; what couldn't be stays here. The ref is the truth. */
  const [waiting, setWaiting] = useState<Sending[]>([]);
  const queue = useRef<Sending[]>([]);
  const queued = (next: Sending[]) => {
    queue.current = next;
    setWaiting(next);
  };
  /** The failed Add that was put back in the form: the same again keeps its ids. */
  const back = useRef<Sending | null>(null);
  /** Maybe on the server, and no longer wanted as they were: taken away before the next Add. */
  const orphans = useRef(new Set<string>());
  const running = useRef<Promise<void> | null>(null);
  const listed = useRef(items);
  listed.current = items;

  const parsed = literal && line.trim() ? asTyped(line.trim()) : parseGearLine(line);
  /** `own`: decided already, before the list came. */
  const categoryOf = (g: { category: string; own?: OwnFields }) => (g.category === 'Other' && start.category && !g.own ? start.category : g.category);
  const item: InventoryInput = {
    ...form,
    name: parsed?.name ?? '',
    quantity: byHand.quantity ? form.quantity : parsed?.quantity ?? 1,
    category: byHand.category ? form.category : parsed ? categoryOf(parsed) : start.category ?? 'Other',
  };
  const count = list?.length ?? 0;
  const ready = list ? count > 0 : !!item.name && !!item.category.trim();
  const filledIn = !!line.trim() || count > 0 || JSON.stringify(form) !== JSON.stringify({ ...EMPTY_GEAR, ownerId: start.ownerId });
  const dirty = filledIn || waiting.length > 0;
  /** Nothing typed since: read when a save fails, much later than this render. */
  const free = useRef(true);
  free.current = !filledIn;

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
    free.current = true;
  };
  /** Those that may be on the server and nobody wants any more. What can't be taken away now is tried again later. */
  const sweep = async () => {
    const gone = notInUse(orphans.current, listed.current);
    if (gone.length === 0) return;
    const { error: kept } = await deleteInventoryItems(gone);
    if (kept) throw kept;
    gone.forEach((id) => orphans.current.delete(id));
  };
  /** The form is closed: what wasn't added is given up. An Add still on its way goes on. */
  const forget = () => {
    if (running.current) return;
    [...queue.current, back.current].forEach((s) => s?.lost && s.ids.forEach((id) => orphans.current.add(id)));
    queued([]);
    back.current = null;
    void sweep().catch(() => undefined);
  };
  /** Opened: `category` is the one the list is filtered by. */
  const begin = (category: string | null) => {
    const ownerId = canEdit ? null : myId;
    setStart({ ownerId, category });
    setAdded([]);
    setSaid('');
    forget();
    clear(ownerId);
  };

  /** What can't be saved as it is ("abc" for a price) stays in the form, open where it was typed. */
  const wrong = (inputs: InventoryInput[]) => {
    const words = inputs.map((x) => toInventoryRow(x).error).find(Boolean);
    if (!words) return false;
    setError({ words, refused: false });
    setOpen(true);
    return true;
  };
  /** The form goes to the queue, and is empty for the next one. False: it can't be saved as it is. */
  const take = () => {
    const inputs = list ? list.map((g) => ({ ...form, ...NO_OWN, ...g.own, name: g.name, quantity: g.quantity, category: categoryOf(g) })) : [item];
    if (wrong(inputs)) return false;
    const before = back.current;
    back.current = null;
    const same = !!before && JSON.stringify(before.inputs) === JSON.stringify(inputs);
    if (before?.lost && !same) before.ids.forEach((id) => orphans.current.add(id));
    const ownerId = form.ownerId ?? null;
    setStart((s) => ({ ...s, ownerId }));
    queued([...queue.current, { ids: same ? before.ids : inputs.map(() => generateClientId()), inputs, filled: { line, literal, list, cut, form, byHand, open }, lost: same && before.lost }]);
    clear(ownerId);
    return true;
  };
  const putBack = ({ filled }: Sending) => {
    setLine(filled.line);
    setLiteral(filled.literal);
    setList(filled.list);
    setCut(filled.cut);
    setForm(filled.form);
    setByHand(filled.byHand);
    setOpen(filled.open);
  };
  const send = async () => {
    for (let next = queue.current[0]; next; next = queue.current[0]) {
      const { ids, inputs } = next;
      await sweep();
      const { data, error: failed } = await createInventoryItems(bandId, inputs.map((x, i) => ({ ...x, id: ids[i] })));
      if (failed || !data) {
        const lost = next.lost || isTransientSyncError(failed);
        queued(queue.current.map((s) => (s === next ? { ...s, lost } : s)));
        throw failed ?? new Error('not saved');
      }
      queued(queue.current.filter((s) => s !== next));
      setAdded((a) => [...[...data].reverse(), ...a]);
      setSaid(data.length === 1 ? t('{name} added. What’s next?', { name: data[0].name }) : t('{count} items added. What’s next?', { count: data.length }));
      onAdded(data);
    }
  };
  /** One at a time, in order. Throws when something wasn't added: it is back in the form, or in the list under it. */
  const run = () =>
    (running.current ??= (async () => {
      setSaving(true);
      setError(null);
      try {
        await send();
      } catch (e) {
        setError({ words: errorText(e), refused: isRefusal(e) });
        const only = queue.current.length === 1 ? queue.current[0] : null;
        if (only && free.current) {
          back.current = only;
          queued([]);
          putBack(only);
        }
        throw e;
      } finally {
        running.current = null;
        setSaving(false);
      }
    })());
  /** For the leave question: everything typed, on the server. */
  const save = async () => {
    if (ready && !take()) return false;
    await run();
    return true;
  };
  const add = async () => {
    if (!ready && queue.current.length === 0) return;
    if (ready && !take()) return;
    if (list) requestAnimationFrame(() => field.current?.focus()); // drawn again first
    else field.current?.focus();
    await run().catch(() => undefined); // said by the form
  };
  /** One that couldn't be added is given up. */
  const giveUp = (s: Sending, i: number) => {
    if (s.lost) orphans.current.add(s.ids[i]);
    const others = <T,>(xs: T[]) => xs.filter((_, n) => n !== i);
    // Also in the form it goes back to.
    const filled = { ...s.filled, list: s.filled.list && others(s.filled.list) };
    const without = { ...s, ids: others(s.ids), inputs: others(s.inputs), filled };
    const next = queue.current.map((x) => (x === s ? without : x)).filter((x) => x.ids.length > 0);
    queued(next);
    if (next.length === 0) setError(null);
    void sweep().catch(() => undefined);
    field.current?.focus();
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
    const read = parseGearList(text);
    if (read.length === 0) return;
    const { serialNumber, purchaseDate, purchasePrice, notes } = form;
    // What only one item can have is put right first, or given its name: the list hides those fields.
    if ((parsed || [serialNumber, purchaseDate, purchasePrice, notes].some((v) => v?.trim())) && wrong([item])) return;
    // Already typed when the list came: its first line, with what was said about it.
    const lines: ListLine[] = parsed ? [{ name: item.name, quantity: Number(item.quantity) || 1, category: item.category, own: { serialNumber, purchaseDate, purchasePrice, notes } }, ...read] : read;
    if (parsed) {
      setForm((f) => ({ ...f, ...NO_OWN }));
      setByHand({});
    }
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

  const twinOf = (name: string) => items.find((i) => i.name.trim().toLowerCase() === name.trim().toLowerCase());
  const twin = parsed && twinOf(item.name);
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
    const box = cn('flex flex-col rounded-[24px] px-4 divide-y', light ? 'bg-card divide-border' : 'bg-sheet-foreground/[0.08] divide-white/10');
    const row = (g: { name: string; quantity: number | string; category: string }, note?: string) => (
      <span className="grow basis-40 min-w-0 flex flex-col gap-0.5">
        <span className="bw-body-md font-semibold leading-tight [overflow-wrap:anywhere]">
          {g.name}
          {Number(g.quantity) > 1 && <span className={cn('font-normal', sub)}> ×{g.quantity}</span>}
        </span>
        <span className={cn('bw-label-xs [overflow-wrap:anywhere]', sub)}>{[gearCategoryLabel(g.category), note].filter(Boolean).join(' · ')}</span>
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
                  {row({ ...g, category: categoryOf(g) }, twinOf(g.name) && t('Already in your gear'))}
                  {/* Together, so a long word goes under the name and never squeezes it. */}
                  <span className="ml-auto flex items-center gap-2">
                    {g.typed && (
                      <PillButton
                        size="sm"
                        variant={light ? 'outline' : 'ghost'}
                        fullWidth={false}
                        className={cn(PILL_WRAPS, 'min-h-11')}
                        aria-label={t('Keep “{text}” as typed', { text: g.typed })}
                        onClick={() => {
                          setList(list.map((x, n) => (n === i ? asTyped(g.typed!) : x)));
                          // The button goes: the keyboard and the screen reader stay in the list.
                          listHead.current?.focus();
                        }}
                      >
                        {t('Keep as typed')}
                      </PillButton>
                    )}
                    <IconButton label={t('Leave out {name}', { name: g.name })} variant={light ? 'ghost' : 'sheet'} icon={<X />} onClick={() => without(i)} />
                  </span>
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
              autoCorrect="off" // a phone "corrects" brands and model names
              spellCheck={false}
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
                data-keep-keyboard="" // the next one is typed right after (iPhone closes it at any tap outside the field)
                size="sm"
                variant={light ? 'outline' : 'ghost'}
                fullWidth={false}
                className={cn(PILL_WRAPS, 'self-start min-h-11 text-left')}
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
        {waiting.length > 0 && (
          <ul data-keep-keyboard="" className={box} aria-label={saving ? t('Adding…') : t('Not added yet')}>
            {waiting.flatMap((s) =>
              s.inputs.map((x, i) => (
                <li key={s.ids[i]} className="flex items-center gap-3 py-1.5 min-h-14">
                  {saving && <Loader2 className="w-4 h-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden />}
                  {row(x, saving ? t('Adding…') : t('Not added yet'))}
                  {!saving && <IconButton label={t('Leave out {name}', { name: x.name })} variant={light ? 'ghost' : 'sheet'} icon={<X />} onClick={() => giveUp(s, i)} />}
                </li>
              )),
            )}
          </ul>
        )}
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
                  <PillButton size="sm" variant={light ? 'outline' : 'ghost'} fullWidth={false} className="min-h-11" data-keep-keyboard="" aria-label={t('Undo {name}', { name: a.name })} onClick={() => void undo(a)}>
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
      {error && (
        <div data-keep-keyboard="">
          <ActionError message={error.words} refused={error.refused} onRetry={() => void add()} retrying={saving} />
        </div>
      )}
      {!filledIn && (saving || (added.length > 0 && waiting.length === 0)) ? (
        <PillButton onClick={onDone} loading={saving}>{t('Done')}</PillButton>
      ) : (
        <PillButton className={PILL_WRAPS} data-keep-keyboard="" onClick={() => void add()} disabled={!ready && (saving || waiting.length === 0)}>
          {count > 1 ? t('Add {count} items', { count }) : t('Add')}
        </PillButton>
      )}
    </div>
  );

  return { body, actions, begin, forget, dirty, saving, added, save: ready || (waiting.length > 0 && !filledIn) ? save : undefined, error: error?.words ?? null };
}

/**
 * An item made while a kit is put together. `add`: in the band's gear, and its id for the kit;
 * throws when it couldn't be added. `forget`: those that couldn't are given up.
 */
export function useGearForKit(bandId: string, items: InventoryItem[], onAdded: (item: InventoryItem) => void) {
  /** Sent again, the same line keeps its id: an answer that got lost never makes two. */
  const ids = useRef(new Map<string, string>());
  /** No answer came: maybe on the server. Taken away unless it is the one sent again. */
  const lost = useRef(new Set<string>());
  const listed = useRef(items);
  listed.current = items;
  /** Being taken away right now: nobody waits for it, or asks twice. */
  const going = useRef(new Set<string>());
  const sweep = async (but?: string) => {
    const gone = notInUse(lost.current, listed.current).filter((id) => id !== but && !going.current.has(id));
    if (gone.length === 0) return;
    // Typed again they are new ones: a delete that arrives late never takes them.
    ids.current.forEach((id, key) => gone.includes(id) && ids.current.delete(key));
    gone.forEach((id) => going.current.add(id));
    const { error } = await deleteInventoryItems(gone);
    gone.forEach((id) => {
      going.current.delete(id);
      if (!error) lost.current.delete(id);
    });
  };
  const add = async ({ name, quantity, category }: GearLine): Promise<string> => {
    const key = JSON.stringify([name.toLowerCase(), quantity]);
    const id = ids.current.get(key) ?? generateClientId();
    ids.current.set(key, id);
    await sweep(id);
    const { data, error } = await createInventoryItems(bandId, [{ ...EMPTY_GEAR, id, name, quantity, category, ownerId: null }]);
    if (error || !data) {
      if (isTransientSyncError(error)) lost.current.add(id);
      throw error ?? new Error('not saved');
    }
    ids.current.delete(key);
    lost.current.delete(id);
    onAdded(data[0]);
    return id;
  };
  return { add, forget: () => void sweep() };
}
