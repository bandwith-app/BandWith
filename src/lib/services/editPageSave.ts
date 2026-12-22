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
import { lineupDiff, takeOutRemoved, type QueuedEventExtras } from '@/lib/offline/eventExtras';
import { saveEventLineup, type LineupRow } from './eventMemberMoney';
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

export interface PageMoneyChange {
  /** The gig's columns that change (fee, payment_status). */
  fees: Record<string, unknown>;
  save: FeeSave;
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
}): PageMoneyChange | null {
  const { opened } = input;
  const fees: Record<string, unknown> = {};
  if (!sameFee(input.fee, amount(opened.fee))) fees.fee = input.fee;
  if (input.feeTbd !== opened.feeTbd) fees.payment_status = input.feeTbd ? 'tbd' : 'pending';
  const members: MemberFeeEdit[] = input.members
    .filter((m) => m.id in opened.memberFees && !sameFee(amount(m.fee), amount(opened.memberFees[m.id])))
    .map((m) => ({ user_id: m.id, expected: amount(opened.memberFees[m.id]), fee: amount(m.fee), name: m.name }));
  members.push(...(input.again ?? []));
  const gig = Object.keys(fees).length > 0;
  if (!gig && members.length === 0) return null;
  return {
    fees,
    save: newFeeSave({
      ...(gig ? { expectedFee: amount(opened.fee) } : {}),
      members,
      title: input.title,
      symbol: input.symbol,
      lineup: lineupNames(input.members),
    }),
  };
}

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
  /** Told of the invitation (not the admin who edits). */
  added: string[];
  /** Told they are off the lineup (not the admin who edits, not who had declined). */
  removed: string[];
  error: Error | null;
}

/** The page's lineup, saved in two steps: who was taken off leaves before the new date is written (final audit #14). */
export function pageLineupSave(eventId: string, members: PageMember[], loadedIds: string[], editorId: string | null | undefined) {
  const wanted = rowsOf(members, editorId);
  const removed = new Set<string>();
  const takeOut = async (): Promise<void> => {
    const { before, removed: gone } = await takeOutRemoved(eventId, wanted.map((r) => r.user_id), loadedIds);
    const statusOf = new Map(before.map((r) => [r.user_id, r.status]));
    for (const id of gone) if (id !== editorId && statusOf.get(id) !== 'declined') removed.add(id);
  };
  return {
    /** Before the event row. When it fails, `write` takes them off. */
    takeOut,
    /** Who has left so far and is to be told. */
    takenOff: () => [...removed],
    /** After the event row: who was not taken off yet, then who is new. Everyone else keeps their answer, role and fee. */
    write: async (): Promise<PageLineupResult> => {
      const fail = (error: unknown): PageLineupResult => ({ added: [], removed: [...removed], error: error instanceof Error ? error : new Error(String((error as { message?: unknown } | null)?.message ?? error)) });
      try {
        await takeOut();
        const { data, error } = await supabase.from('event_members').select('user_id, status').eq('event_id', eventId);
        if (error) return fail(error);
        const existing = (data || []) as { user_id: string; status?: string | null }[];
        const here = new Set(existing.map((r) => r.user_id));
        const rows = lineupDiff(existing, wanted, loadedIds).rows.filter((r) => !here.has(r.user_id));
        const { error: writeErr } = await saveEventLineup(eventId, rows);
        if (writeErr) return fail(writeErr);
        return { added: rows.map((r) => r.user_id).filter((id) => id !== editorId), removed: [...removed], error: null };
      } catch (err) {
        return fail(err);
      }
    },
  };
}
