/**
 * The question asked while saving, when someone else changed the same field of
 * an event (second audit E1): which version stays. One at a time; the sheet
 * (ChangedMeanwhileSheet) is mounted once, over every screen that saves.
 */
import { useSyncExternalStore } from 'react';
import { onDeviceAccountLeaves, sameAccount } from '@/lib/deviceAccount';
import { settleClash, type RowClash, type RowEdit } from '@/lib/eventRowChange';
import { rowClashes, saveEventRow, type RowSaveOutcome } from '@/lib/services/eventRowSave';

export interface ClashQuestion {
  title: string;
  clashes: RowClash[];
  /** null: go back to the form, nothing is saved. */
  answer: (picked: Record<string, 'mine' | 'theirs'> | null) => void;
}

let current: ClashQuestion | null = null;
const listeners = new Set<() => void>();
const set = (q: ClashQuestion | null) => {
  current = q;
  listeners.forEach((l) => l());
};

// It holds one account's event: closed when that account leaves the device, with nothing saved.
onDeviceAccountLeaves(() => current?.answer(null));

export const clashQuestion = (): ClashQuestion | null => current;
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** The question on screen, for its sheet. */
export const useClashQuestion = (): ClashQuestion | null => useSyncExternalStore(subscribe, clashQuestion);

/** The edit with the picks in it, now made on what the event has; null when the person went back. */
export async function askClashes(title: string, clashes: RowClash[], edit: RowEdit): Promise<RowEdit | null> {
  current?.answer(null);
  const picked = await new Promise<Record<string, 'mine' | 'theirs'> | null>((resolve) =>
{
    const question: ClashQuestion = {
      title,
      clashes,
      // Tapped once more while its sheet closes: the next question is not this one's to answer.
      answer: (p) => { if (current === question) { set(null); resolve(p); } },
    };
    set(question);
  });
  return picked && clashes.reduce((next, c) => settleClash(next, c, picked[c.unit] ?? 'theirs'), edit);
}

type Settled<T> = (T & { edit: RowEdit }) | null;
/** `timed`: the caller's own limit for one server step (never for the person's answer). */
type Timed = <T>(step: Promise<T>) => Promise<T>;
const asIs: Timed = (step) => step;
interface AskOptions {
  timed?: Timed;
  /** The edit with each answer in it, at once: the signal gone right after it, what is queued has it and is not asked again. */
  picked?: (edit: RowEdit) => void;
}

/** Before anything is written: nothing left changed on both sides. null: the person went back. Throws with no answer. */
export async function settleFirst(eventId: string, title: string, edit: RowEdit, opts: AskOptions & { movedTo?: string } = {}): Promise<RowEdit | null> {
  const here = sameAccount();
  for (;;) {
    const clashes = await (opts.timed ?? asIs)(rowClashes(eventId, edit, opts.movedTo));
    if (clashes.length === 0) return edit;
    // Asked for an account that left meanwhile: never shown to the next one.
    const next = here() ? await askClashes(title, clashes, edit) : null;
    if (!next) return null;
    // The copy's date goes on its own (moveRehearsalDateOnly).
    if (opts.movedTo) delete next.updates.event_date;
    edit = next;
    opts.picked?.(edit);
  }
}

/** Saves the event's own fields, asking for the ones changed on both sides. null: the person went back, nothing is written. */
export async function saveRowAsking(eventId: string, title: string, edit: RowEdit, opts: AskOptions = {}): Promise<Settled<Exclude<RowSaveOutcome, { kind: 'clash' }>>> {
  const here = sameAccount();
  for (;;) {
    const out = await (opts.timed ?? asIs)(saveEventRow(eventId, edit));
    if (out.kind !== 'clash') return { ...out, edit };
    const next = here() ? await askClashes(title, out.clashes, edit) : null;
    if (!next) return null;
    edit = next;
    opts.picked?.(edit);
  }
}
