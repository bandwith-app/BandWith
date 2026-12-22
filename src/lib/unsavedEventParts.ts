/**
 * The parts of a new (or edited) gig or rehearsal that did not save (Dec 20
 * feedback 78 and 79). The event row is saved; its lineup, invites, to-dos,
 * setlist or rider & stage may not be. Each part keeps what was typed and how
 * to save it again, so the event's page names it and offers Try again,
 * instead of a toast that goes away with the typed work.
 *
 * The lineup's invitations go out only once the lineup is saved: its retry
 * saves first, then invites. Invites refused are a part of their own.
 *
 * One try at a time per event, kept here and not on the card: a page closed
 * and opened again during a slow one cannot start a second (double invites).
 *
 * Kept for this app session (the page reads it; nothing to sync), and only for
 * the account that saved the event: Try again never runs as the next one.
 */
import { useSyncExternalStore } from 'react';
import { accountEpoch, onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { t } from '@/lib/i18n';
import { isCancelledNow } from '@/lib/services/cancelledMeanwhile';
import { UserError } from '@/lib/userError';

/** Thrown by a part's `retry` when no try can ever save it: the part leaves, and the card says these words. */
export class PartRefused extends UserError {}

export type UnsavedPartKey = 'lineup' | 'invites' | 'subs' | 'tasks' | 'setlist' | 'stage';

export interface UnsavedPart {
  key: UnsavedPartKey;
  /** People waiting for their invite (lineup, invites, subs) or to-dos not saved (tasks). */
  count?: number;
  /** invites: who is still to be told. */
  ids?: string[];
  /** tasks: their titles, to see when the page saved them by hand. */
  titles?: string[];
  /** tasks: sends only these (the rest were saved by hand). */
  save?: (titles: string[]) => Promise<boolean>;
  /** lineup: someone else changed it meanwhile; ours was not written. */
  changed?: boolean;
  /** stage: a rider document is still to be made too. */
  riderToo?: boolean;
  /** It was edited on a cancelled event: saved on it all the same, as the rest of that edit (never the lineup or invites). */
  onCancelled?: boolean;
  /** Saves the part again (the lineup: then sends its invites). True once saved. */
  retry: () => Promise<boolean>;
}

const ORDER: UnsavedPartKey[] = ['lineup', 'invites', 'subs', 'tasks', 'setlist', 'stage'];
const store = new Map<string, UnsavedPart[]>();
const running = new Map<string, Promise<boolean>>();
/** Tries finished per event: a page opened during one reads again when it ends. */
const finished = new Map<string, number>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const NONE: UnsavedPart[] = [];
const forgetAll = () => {
  store.clear();
  running.clear();
  finished.clear();
  emit();
};
onDeviceAccountLeaves(forgetAll);

/** Puts the parts not saved for an event (replaces what was kept for it). */
export function keepUnsavedParts(eventId: string, parts: UnsavedPart[]): void {
  if (!eventId) return;
  if (parts.length === 0) store.delete(eventId);
  else store.set(eventId, [...parts].sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key)));
  emit();
}

/**
 * Keeps one part, in place of the one of its kind; the others stay. `epoch`: accountEpoch() as
 * the save began; the account left meanwhile: nothing is kept for the next one.
 */
export function putUnsavedPart(eventId: string, part: UnsavedPart, epoch = accountEpoch()): void {
  if (epoch !== accountEpoch()) return;
  keepUnsavedParts(eventId, [...unsavedParts(eventId).filter((p) => p.key !== part.key), part]);
}

/** The part was saved some other way: Try again must not write it over that. */
export function dropUnsavedPart(eventId: string, key: UnsavedPartKey): void {
  const parts = unsavedParts(eventId);
  if (parts.some((p) => p.key === key)) keepUnsavedParts(eventId, parts.filter((p) => p.key !== key));
}

/** The to-dos not saved with the event: `save` sends those of `titles`. */
export function tasksPart(titles: string[], save: (titles: string[]) => Promise<boolean>, onCancelled = false): UnsavedPart {
  return { key: 'tasks', count: titles.length, titles, save, ...(onCancelled ? { onCancelled } : {}), retry: () => save(titles) };
}

/** To-dos saved by hand: those leave the kept ones, the others stay. */
export function tasksSavedByHand(eventId: string, saved: readonly string[]): void {
  const part = unsavedParts(eventId).find((p) => p.key === 'tasks');
  if (!part?.titles) return;
  const done = new Set(saved.map((title) => title.trim()));
  const left = part.titles.filter((title) => !done.has(title.trim()));
  if (left.length === 0) dropUnsavedPart(eventId, 'tasks');
  else if (left.length < part.titles.length && part.save) putUnsavedPart(eventId, tasksPart(left, part.save, part.onCancelled));
}

/** Rider & stage saved by hand: Try again has only a rider still to make, if any. */
export function stageSavedByHand(eventId: string): void {
  if (!unsavedParts(eventId).find((p) => p.key === 'stage')?.riderToo) dropUnsavedPart(eventId, 'stage');
}

export function unsavedParts(eventId: string | null | undefined): UnsavedPart[] {
  return (eventId && store.get(eventId)) || NONE;
}

/**
 * Tries every part again, in order (lineup first: its invites follow it).
 * What saves leaves the list; true when nothing is left. A call while one is
 * running gets that one. Cancelled meanwhile: nothing is written on it and
 * nobody is invited to it; it throws, in words, and the parts stay.
 */
export function retryUnsavedParts(eventId: string): Promise<boolean> {
  const current = running.get(eventId);
  if (current) return current;
  const epoch = accountEpoch();
  const run = (async () => {
    let cancelled: boolean;
    try {
      cancelled = await isCancelledNow(eventId);
    } catch {
      return false;
    }
    let held = false;
    let refused: PartRefused | null = null;
    for (const part of unsavedParts(eventId)) {
      if (epoch !== accountEpoch()) return false;
      // Dropped or replaced meanwhile (saved by hand): not this one any more.
      if (!unsavedParts(eventId).includes(part)) continue;
      if (cancelled && (part.key === 'lineup' || part.key === 'invites' || !part.onCancelled)) {
        held = true;
        continue;
      }
      let ok = false;
      let gone = false;
      try {
        ok = await part.retry();
      } catch (err) {
        ok = false;
        if (err instanceof PartRefused) { refused = err; gone = true; }
      }
      if (ok || gone) keepUnsavedParts(eventId, unsavedParts(eventId).filter((p) => p !== part));
    }
    // Its account left during the last one: nothing is kept any more, which is not "saved".
    if (epoch !== accountEpoch()) return false;
    if (held) throw new UserError(t('This event was cancelled meanwhile, so your changes weren’t saved. They’re still here.'));
    if (refused) throw refused;
    return unsavedParts(eventId).length === 0;
  })().finally(() => {
    if (running.get(eventId) !== run) return;
    running.delete(eventId);
    finished.set(eventId, (finished.get(eventId) ?? 0) + 1);
    emit();
  });
  running.set(eventId, run);
  emit();
  return run;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function useUnsavedParts(eventId: string | null | undefined): UnsavedPart[] {
  return useSyncExternalStore(subscribe, () => unsavedParts(eventId), () => NONE);
}

/** Whether a try is running for this event, and how many have ended. */
export function useUnsavedRetry(eventId: string | null | undefined): { busy: boolean; finished: number } {
  const busy = useSyncExternalStore(subscribe, () => !!eventId && running.has(eventId), () => false);
  const done = useSyncExternalStore(subscribe, () => (eventId ? finished.get(eventId) ?? 0 : 0), () => 0);
  return { busy, finished: done };
}

/** Tests only. */
export const clearUnsavedPartsForTests = forgetAll;
