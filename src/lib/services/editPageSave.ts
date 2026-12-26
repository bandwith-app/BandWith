/**
 * What the full Edit page (gig and rehearsal) changed in the money and in the
 * lineup, over what it opened with (follow-up of 12-20 #118).
 *
 * The page wrote everything it held: its fees over the newer ones another
 * admin had set while it was open, and its lineup over theirs (who they had
 * added was removed, and told so; who they had taken off came back). Now only
 * what was changed here is saved: the fees through bw_save_event_fees (282),
 * the lineup as a difference (lineupDiff).
 */
import { supabase } from '@/lib/supabase';
import { lineupDiff, lineupTotal, otherFees, takeOutRemoved, type PageMoney, type QueuedEventExtras, type TotalChange } from '@/lib/offline/eventExtras';
import { newQueuedRemoval, type QueuedRemoval } from '@/lib/offline/queuedRemoval';
import { enqueueMutation } from '@/lib/offline/syncQueue';
import { requestSync } from '@/lib/offline/syncNow';
import { saveEventLineup, type LineupRow } from './eventMemberMoney';
import { newLocalId } from '@/lib/sessionUser';
import { newFeeSave, sameFee, type FeeSave, type MemberFeeEdit, type WaitingFees } from './eventFees';

type Amount = string | number | null | undefined;
const amount = (v: Amount): number => parseFloat(String(v ?? '')) || 0;

/** The money as the page opened with it. */
export interface OpenedMoney {
  fee: Amount;
  /** The fee was still to be agreed ("Fee TBD"). */
  feeTbd: boolean;
  /** user_id -> fee, for who was on the lineup. */
  memberFees: Record<string, Amount>;
}

export interface PageMember {
  /** The person's user id. */
  id: string;
  role?: string | null;
  fee?: Amount;
  name?: string;
}

/**
 * `fees`: the gig's columns that change (fee, payment_status). With `total`, the gig's fee in them is
 * the one on screen: worked out again from the server's as it is sent (settleTotal).
 */
export interface PageMoneyChange extends PageMoney {
  /** What the gig's fee has moved by once this is saved (moneySavedHere). */
  counted?: CountedOnCopy;
}

/** On a copy: what of the page's lineup the gig's fee has moved by already. */
export interface CountedOnCopy {
  extra: number;
  added: Record<string, number>;
  off: string[];
}

/** The fees changed on the page; null when the money was left alone: then none of it is written. */
export function pageMoneyChange(input: {
  opened: OpenedMoney;
  fee: number;
  feeTbd: boolean;
  members: PageMember[];
  title: string;
  symbol: string;
  /** Added in a change that still waits in the queue, and again here with another fee (addedAgain). */
  again?: MemberFeeEdit[];
  /** The lineup the page opened with: who isn't in it is added here. */
  loadedIds?: readonly string[] | null;
  /**
   * The page worked on this phone's copy of the lineup (its read failed, #118): the gig's fee moves by
   * what was changed on it. `extra`: the change to the extra band fee. `counted`: moved by an earlier
   * save of this page, whose later step failed. `whole`: the page's own total is written, not a difference
   * (an earlier save of it had set "Fee TBD"); the next save starts from what this one counts.
   */
  copy?: { loadedIds: readonly string[]; extra: number; counted?: CountedOnCopy; whole?: boolean };
}): PageMoneyChange | null {
  const { opened } = input;
  const fees: Record<string, unknown> = {};
  if (!sameFee(input.fee, amount(opened.fee))) fees.fee = input.fee;
  if (input.feeTbd !== opened.feeTbd) fees.payment_status = input.feeTbd ? 'tbd' : 'pending';
  const members: MemberFeeEdit[] = input.members
    .filter((m) => m.id in opened.memberFees && !sameFee(amount(m.fee), amount(opened.memberFees[m.id])))
    .map((m) => ({ user_id: m.id, expected: amount(opened.memberFees[m.id]), fee: amount(m.fee), name: m.name }));
  const total = input.copy && !input.copy.whole ? totalChange(input.copy, input.members, members) : undefined;
  // To or from "Fee TBD" there is no total to move.
  const part = total && !('payment_status' in fees) ? lineupTotal(total) : null;
  // Nothing changed on the copy: the total on it is not one to write.
  if (input.copy && !input.copy.whole && !total) delete fees.fee;
  members.push(...(input.again ?? []));
  const gig = Object.keys(fees).length > 0;
  // The total on the page counts who is added here: another admin's fee for one of them makes it wrong.
  const { loadedIds, again = [] } = input;
  const added = 'fee' in fees && !input.feeTbd && !total && loadedIds
    ? input.members.filter((m) => !loadedIds.includes(m.id) && !again.some((x) => x.user_id === m.id)).map((m) => ({ user_id: m.id, fee: amount(m.fee) }))
    : [];
  if (!gig && members.length === 0 && !total) return null;
  return {
    fees,
    save: newFeeSave({
      ...(gig ? { expectedFee: amount(opened.fee) } : {}),
      members,
      ...(added.length > 0 ? { added } : {}),
      title: input.title,
      symbol: input.symbol,
      lineup: lineupNames(input.members),
    }),
    ...(total ? { total } : {}),
    ...(input.copy ? { counted: countedOn(input.copy, input.members) } : {}),
    ...(part ? { lineupOnly: { total: part, save: newFeeSave({ members: [], title: input.title, symbol: input.symbol }) } } : {}),
  };
}

const countedOn = (copy: { loadedIds: readonly string[]; extra: number }, members: PageMember[]): CountedOnCopy => ({
  extra: copy.extra,
  added: Object.fromEntries(members.filter((m) => !copy.loadedIds.includes(m.id)).map((m) => [m.id, amount(m.fee)])),
  off: copy.loadedIds.filter((id) => !members.some((m) => m.id === id)),
});

/** What moves the gig's fee on a copy: who was added, taken off, or given another fee; undefined when nothing does. */
function totalChange(copy: { loadedIds: readonly string[]; extra: number; counted?: CountedOnCopy }, members: PageMember[], changed: MemberFeeEdit[]): TotalChange | undefined {
  const now = countedOn(copy, members);
  const was = copy.counted ?? { extra: 0, added: {}, off: [] };
  // Counted once already: only the difference from then.
  const again = Object.entries(was.added).reduce((sum, [id, fee]) => sum + (now.added[id] ?? 0) - fee, 0);
  const extra = now.extra - was.extra + again;
  const added = Object.entries(now.added).filter(([id]) => !(id in was.added));
  const off = now.off.filter((id) => !was.off.includes(id));
  // Taken off the total, but not off the lineup (that step failed), and wanted again.
  const back = was.off.filter((id) => copy.loadedIds.includes(id) && !now.off.includes(id));
  if (!extra && off.length === 0 && added.length === 0 && changed.length === 0 && back.length === 0) return undefined;
  return {
    extra,
    ...(again ? { extraOfLineup: again } : {}),
    ...(back.length > 0 ? { back } : {}),
    lineup: [...added.map(([user_id, fee]) => ({ user_id, fee })), ...changed.map((m) => ({ user_id: m.user_id, fee: m.fee }))],
    base: [...off, ...changed.map((m) => m.user_id)],
  };
}

/** What the open page has saved of its money so far: when a later step fails, its next save starts from this. */
export interface PageMoneySaved {
  fee?: number;
  feeTbd?: boolean;
  members: Record<string, number>;
  counted?: CountedOnCopy;
}

/** `pageFee`: the gig's fee as the page showed it. */
export function moneySavedHere(before: PageMoneySaved | null, change: PageMoneyChange, pageFee: number): PageMoneySaved {
  const { counted, fees, save } = change;
  return {
    ...before,
    ...('fee' in fees || counted ? { fee: pageFee } : {}),
    ...('payment_status' in fees ? { feeTbd: fees.payment_status === 'tbd' } : {}),
    members: { ...before?.members, ...Object.fromEntries(save.members.map((m) => [m.user_id, m.fee])) },
    ...(counted ? { counted } : {}),
  };
}

/** The fees were refused, and only the lineup's part of the total saved (sendPageMoney's `lineupMoved`). */
export const lineupMovedHere = (before: PageMoneySaved | null, { counted }: PageMoneyChange): PageMoneySaved => ({
  members: {},
  ...before,
  ...(counted ? { counted: { ...counted, extra: before?.counted?.extra ?? 0 } } : {}),
});

const lineupNames = (members: PageMember[]) => members.map((m) => ({ user_id: m.id, name: m.name || '' }));

/**
 * Who a change still in the queue adds to the lineup, added again here with another fee: that fee is
 * changed once they are in (the lineup step leaves alone whoever is on the gig by then).
 */
export const addedAgain = (
  waiting: WaitingFees | null,
  loadedIds: readonly string[] | null | undefined,
  wanted: PageMember[],
): MemberFeeEdit[] =>
  !waiting || !loadedIds
    ? []
    : wanted
        .filter((m) => !loadedIds.includes(m.id) && waiting.members.has(m.id) && !sameFee(amount(m.fee), waiting.members.get(m.id)))
        .map((m) => ({ user_id: m.id, expected: waiting.members.get(m.id)!, fee: amount(m.fee), name: m.name }));

const rowsOf = (members: PageMember[], editorId: string | null | undefined): LineupRow[] =>
  members.map((m) => ({ user_id: m.id, role: m.role || null, fee: amount(m.fee), status: m.id === editorId ? 'confirmed' : 'pending' }));

/** The page's lineup for the queue: only the change from the one it opened with, and nobody's fee again. */
export const queuedPageLineup = (
  members: PageMember[],
  loadedIds: string[],
  sheet: { title: string; symbol: string; editorId?: string | null },
): Pick<QueuedEventExtras, 'lineup' | 'lineupBase' | 'lineupOnlyNew' | 'lineupSheet'> => ({
  lineup: rowsOf(members, sheet.editorId),
  lineupBase: loadedIds,
  lineupOnlyNew: true,
  lineupSheet: { title: sheet.title, symbol: sheet.symbol, names: lineupNames(members) },
});

export interface PageLineupResult {
  /** To be told of the invitation (not the admin who edits). Not saved: who it was to add. */
  added: string[];
  /** Told they are off the lineup (not the admin who edits, not who had declined). */
  removed: string[];
  /** Everyone taken off, who had declined too. */
  takenOff: string[];
  /** Added by another admin while the page was open: they stay. */
  kept: string[];
  /** Taken off by another admin while the page was open: not put back. */
  gone: string[];
  /** Added by another admin too, with another fee than the one typed here: theirs stays. */
  otherFee: string[];
  error: Error | null;
}

/** What an open page or sheet knows of who its saves have taken off: kept for its next one, when a later step fails. */
export interface LineupLeaving {
  /** One id for its notices: told by the page and by the queue, they hear it once. */
  noticeId: string;
  /** Off already: chosen again, they are new. */
  off: string[];
  /** Being taken off, or off: told by the queue, which looks first. */
  leaving: string[];
  /** Whether someone left is not known yet: looked at again before the next save. */
  again?: () => Promise<void>;
}
export const newLineupLeaving = (): LineupLeaving => ({ noticeId: newLocalId(), off: [], leaving: [] });

/**
 * Who an edit takes off the lineup (`loadedIds`: only of who it showed), and who of them is to be told:
 * known also when the answer to their removal was lost.
 */
export function lineupLeavers(
  eventId: string,
  wantedIds: readonly string[],
  loadedIds: readonly string[] | null | undefined,
  editorId: string | null | undefined,
  /** Who is to be told, just before they are taken off: kept on the device first (lineupNotice.ts). */
  keep?: (leaving: string[]) => Promise<void>,
) {
  const removed = new Set<string>();
  const takenOff = new Set<string>();
  const leaving = new Set<string>();
  /** Asked to leave, told of it or not. */
  const asked = new Set<string>();
  /** Left to the queue to tell. */
  const handed = new Set<string>();
  const left = (gone: Iterable<string>) => {
    for (const id of gone) {
      takenOff.add(id);
      if (leaving.has(id)) removed.add(id);
    }
  };
  /** Asked to leave and not on the lineup any more: they left, also when the answer was lost. */
  const leftOf = (existing: { user_id: string }[]) => {
    const here = new Set(existing.map((r) => r.user_id));
    left([...asked].filter((id) => !here.has(id)));
  };
  return {
    leftOf,
    /** Takes them off; the lineup as it was. Throws when it can't be read or changed. */
    takeOut: async () => {
      const { before, removed: gone } = await takeOutRemoved(eventId, wantedIds, loadedIds, async (found, rows) => {
        for (const id of found) asked.add(id);
        for (const r of rows) if (found.includes(r.user_id) && r.user_id !== editorId && r.status !== 'declined') leaving.add(r.user_id);
        if (leaving.size > 0) await keep?.([...leaving]);
      });
      left(gone);
      return before;
    },
    /** Looks who left, when the answer to `takeOut` was lost. */
    settle: async (): Promise<void> => {
      if ([...asked].every((id) => takenOff.has(id))) return;
      const { data, error } = await supabase.from('event_members').select('user_id').eq('event_id', eventId);
      if (!error) leftOf((data || []) as { user_id: string }[]);
    },
    /** Someone was asked to leave, and whether they did is not known yet. */
    unsettled: () => [...asked].some((id) => !takenOff.has(id)),
    /**
     * Whether they left can't be known now: the queue tells them, also with the page closed. It looks
     * first at who is really off, so whoever is still on the lineup hears nothing. The page may still
     * find out and tell them itself: the same `noticeId`, so they hear it once.
     */
    handOver: async (from: Pick<QueuedRemoval, 'bandId' | 'eventType' | 'actorId' | 'actorName' | 'noticeId'>): Promise<void> => {
      const to = [...leaving].filter((id) => !takenOff.has(id) && !handed.has(id));
      if (to.length === 0) return;
      await enqueueMutation('update_event', { eventId, updates: {}, extrasOnly: true, extras: { removal: newQueuedRemoval({ ...from, ids: to }) } satisfies QueuedEventExtras });
      for (const id of to) handed.add(id);
      requestSync();
    },
    /** Who has left so far and is to be told. */
    toldOff: () => [...removed],
    /** The same, with who was being taken off when the answer was lost: told by the queue, which looks first. */
    leaving: () => [...leaving],
    /** Everyone who has left so far, who had declined too. */
    takenOff: () => [...takenOff],
  };
}

/** The page's lineup, saved in two steps: who was taken off leaves before the new date is written (final audit #14). */
export function pageLineupSave(eventId: string, members: PageMember[], loadedIds: string[], editorId: string | null | undefined, keep?: (leaving: string[]) => Promise<void>) {
  const wanted = rowsOf(members, editorId);
  const ids = new Set(wanted.map((r) => r.user_id));
  const { leftOf, ...leavers } = lineupLeavers(eventId, [...ids], loadedIds, editorId, keep);
  const { takeOut, toldOff, takenOff } = leavers;
  return {
    /** The lineup as the page has it. */
    wanted,
    /** `takeOut` goes before the event row. When it fails, `write` takes them off. */
    ...leavers,
    /** After the event row: who was not taken off yet, then who is new. Everyone else keeps their answer, role and fee. */
    write: async (): Promise<PageLineupResult> => {
      const fail = (error: unknown): PageLineupResult => ({
        added: [...ids].filter((id) => id !== editorId && !loadedIds.includes(id)),
        removed: toldOff(),
        takenOff: takenOff(),
        kept: [],
        gone: [],
        otherFee: [],
        error: error instanceof Error ? error : new Error(String((error as { message?: unknown } | null)?.message ?? error)),
      });
      try {
        await takeOut();
        const { data, error } = await supabase.from('event_members').select('user_id, status').eq('event_id', eventId);
        if (error) return fail(error);
        const existing = (data || []) as { user_id: string; status?: string | null }[];
        leftOf(existing);
        const here = new Set(existing.map((r) => r.user_id));
        const rows = lineupDiff(existing, wanted, loadedIds).rows.filter((r) => !here.has(r.user_id));
        const { error: writeErr } = await saveEventLineup(eventId, rows);
        if (writeErr) return fail(writeErr);
        return {
          added: rows.map((r) => r.user_id).filter((id) => id !== editorId),
          removed: toldOff(),
          takenOff: takenOff(),
          kept: existing.map((r) => r.user_id).filter((id) => !ids.has(id) && !loadedIds.includes(id)),
          gone: [...ids].filter((id) => loadedIds.includes(id) && !here.has(id)),
          otherFee: await otherFees(eventId, wanted.filter((r) => here.has(r.user_id) && !loadedIds.includes(r.user_id))),
          error: null,
        };
      } catch (err) {
        return fail(err);
      }
    },
  };
}
