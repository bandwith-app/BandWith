/**
 * The drafts of a new quote kept on this device, one user and band: the base key
 * (`quote-new:<user>:<band>`), then `:started`, `:started:2`… for quotes typed while
 * another draft was waiting. Every editor has one slot of its own: it writes, saves and
 * discards only that one, so no quote writes over another.
 *
 * | opened as                      | restores                          | writes to  |
 * |--------------------------------|-----------------------------------|------------|
 * | plain New quote                | the base draft, else the newest   | base       |
 * |                                | other one (moved to the base key) |            |
 * | started (day, to-do list…),    | nothing                           | first free |
 * | late key                       |                                   |            |
 * | after "Start over"             | nothing                           | base       |
 * | "Open it" on a waiting draft   | that draft                        | its slot   |
 *
 * Every waiting draft it did not restore is offered ("Open it"). "Start over" deletes
 * nothing: the draft it leaves waits in a `:started` slot, so the quote typed next holds the
 * base key and is the one a plain New quote opens again.
 *
 * Two web tabs opened at once can pick the same free key (the later write wins).
 * Accepted: it takes two tabs, the same person and the same band.
 */
import { listFormDraftKeys, moveFormDraft, readFormDraft, type FormDraft } from '@/lib/formDraft';

export interface QuoteDraftSlot<T> {
  key: string;
  draft: FormDraft<T>;
}

const startedKey = (base: string, n: number) => (n === 1 ? `${base}:started` : `${base}:started:${n}`);
const isSlotOf = (base: string, key: string) =>
  key === base || (key.startsWith(`${base}:`) && /^started(:\d+)?$/.test(key.slice(base.length + 1)));

/** The waiting drafts of this user and band, newest first (expired ones are dropped). */
export function listQuoteDrafts<T>(base: string): QuoteDraftSlot<T>[] {
  return listFormDraftKeys(base.split(':')[0])
    .filter((key) => isSlotOf(base, key))
    .flatMap((key) => {
      const draft = readFormDraft<T>(key);
      return draft ? [{ key, draft }] : [];
    })
    .sort((a, b) => b.draft.savedAt.localeCompare(a.draft.savedAt));
}

export function freeQuoteDraftKey(base: string): string {
  if (!readFormDraft(base)) return base;
  let n = 1;
  while (readFormDraft(startedKey(base, n))) n++;
  return startedKey(base, n);
}

/**
 * "Start over" from the draft at `key`: the base key is freed for the quote typed next.
 * `moveOwn` moves the draft on screen with its latest typing. Returns where that draft waits
 * (its own key when the storage refuses: the next quote then takes the first free slot).
 */
export function leaveQuoteDraft(key: string, moveOwn: (to: string) => boolean): string {
  const base = key.replace(/:started(:\d+)?$/, '');
  if (key === base) {
    const to = freeQuoteDraftKey(base);
    return to !== base && moveOwn(to) ? to : key;
  }
  if (readFormDraft(base)) moveFormDraft(base, freeQuoteDraftKey(base));
  return key;
}

export function openQuoteDraft<T>(
  base: string,
  opts: {
    /** A "New quote" with nothing given to it. */
    plainStart: boolean;
    /** The key (user and band) was known when the editor opened. */
    atMount: boolean;
    /** After "Start over". */
    fresh: boolean;
    /** "Open it": the slot picked. */
    openKey?: string | null;
  }
): { key: string; restored: FormDraft<T> | null; others: QuoteDraftSlot<T>[] } {
  const waiting = listQuoteDrafts<T>(base);
  let key: string;
  let picked: QuoteDraftSlot<T> | undefined;
  if (opts.openKey && isSlotOf(base, opts.openKey)) {
    key = opts.openKey;
    picked = waiting.find((s) => s.key === key);
  } else if (opts.plainStart && opts.atMount && !opts.fresh) {
    picked = waiting.find((s) => s.key === base) ?? waiting[0];
    // No base draft: the newest one becomes it (left where it is if storage refuses).
    key = !picked || picked.key === base || moveFormDraft(picked.key, base) ? base : picked.key;
  } else {
    key = freeQuoteDraftKey(base);
  }
  return { key, restored: picked?.draft ?? null, others: waiting.filter((s) => s !== picked && s.key !== key) };
}
