/**
 * Saving a gig's fees over the ones the sheet loaded (282, 12-20 #118(b)).
 *
 * The gig's fee and the musicians' fees are not readable by clients, so the
 * check lives in the database: bw_save_event_fees writes all of it, or nothing
 * when any of them was changed by someone else meanwhile. Every save has its
 * own id: sent again after a lost reply (from the offline queue), the database
 * knows it and writes nothing, so nobody's later change is undone.
 */
import { supabase } from '@/lib/supabase';
import { newLocalId } from '@/lib/sessionUser';
import { updateEvent } from './events';
import { isMissingRpc, saveEventLineup, type LineupRow } from './eventMemberMoney';

/** One musician's fee: the one the sheet loaded and the new one. */
export interface MemberFeeEdit {
  user_id: string;
  expected: number;
  fee: number;
  /** Kept on this device only: how "Not saved" names them. */
  name?: string;
}

export interface FeeSave {
  requestId: string;
  /** The gig's fee the sheet loaded (null: empty). Absent: the gig's fee is not part of this save. */
  expectedFee?: number | null;
  members: MemberFeeEdit[];
  /** Kept on this device only, for "Not saved": the currency's symbol and the lineup as it was set. */
  symbol?: string;
  lineup?: string[];
}
/** What a sheet hands over: the save's id is made with it. */
export type FeeSheetSave = Omit<FeeSave, 'requestId'>;

export const newFeeSave = (save: FeeSheetSave): FeeSave => ({ requestId: newLocalId(), ...save });

/** The fees the changes still waiting in the queue will leave, as far as they set them. */
export interface WaitingFees {
  /** undefined: none of them sets the gig's fee. */
  gig?: number | null;
  members: Map<string, number>;
}

/**
 * A save that goes behind changes of the same gig still in the queue: it replaces the fees those
 * will leave, not the ones the server has now (the person's own earlier edit is not "changed
 * elsewhere"). A musician not touched in this sheet, which may not show that edit yet, keeps it.
 */
export const behindWaiting = (save: FeeSheetSave, waiting: WaitingFees): FeeSheetSave => ({
  ...save,
  ...(save.expectedFee !== undefined && waiting.gig !== undefined ? { expectedFee: waiting.gig } : {}),
  members: save.members.map((m) => {
    const w = waiting.members.get(m.user_id);
    return w === undefined ? m : { ...m, expected: w, fee: m.fee === m.expected ? w : m.fee };
  }),
});

/** The gig's columns the fee sheet saves, together with the fees. */
export const FEE_COLUMNS = ['fee', 'payment_status', 'internal_notes'] as const;

/** `patch` split in what goes with the fees and what doesn't. */
export function splitFeePatch(patch: Record<string, unknown>): { fees: Record<string, unknown>; rest: Record<string, unknown> } {
  const fees: Record<string, unknown> = {};
  const rest: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) ((FEE_COLUMNS as readonly string[]).includes(k) ? fees : rest)[k] = v;
  return { fees, rest };
}

export type FeeSaveOutcome =
  /** Written now, or by an earlier send of the same save. */
  | { kind: 'saved' }
  /** Someone else changed one of the fees: nothing was written. */
  | { kind: 'stale' }
  /** The server never answered (no signal, a gateway's error page): it may have been saved. */
  | { kind: 'noAnswer'; error: unknown }
  /** The server's own error: nothing was written. */
  | { kind: 'error'; error: unknown };

/** Before 282 (the app went out first): each part written on its own, unchecked, as it always was. */
async function saveUnchecked(eventId: string, save: FeeSave, fees: Record<string, unknown>): Promise<FeeSaveOutcome> {
  if (save.members.length > 0) {
    const { data, error } = await supabase.from('event_members').select('user_id, status, role').eq('event_id', eventId);
    if (error) return { kind: 'error', error };
    const rows = new Map(((data || []) as LineupRow[]).map((r) => [r.user_id, r]));
    const { error: lineupErr } = await saveEventLineup(
      eventId,
      save.members.filter((m) => rows.has(m.user_id)).map((m) => ({ ...rows.get(m.user_id)!, fee: m.fee })),
    );
    if (lineupErr) return { kind: 'error', error: lineupErr };
  }
  if (Object.keys(fees).length > 0) {
    const { error } = await updateEvent(eventId, fees as Parameters<typeof updateEvent>[1]);
    if (error) return { kind: 'error', error };
  }
  return { kind: 'saved' };
}

/** `fees`: the gig's new values (splitFeePatch). */
export async function sendFeeSave(eventId: string, save: FeeSave, fees: Record<string, unknown>): Promise<FeeSaveOutcome> {
  const { data, error, status } = await supabase.rpc('bw_save_event_fees', {
    p_event_id: eventId,
    p_request: save.requestId,
    p_save: {
      ...(save.expectedFee !== undefined ? { expected_fee: save.expectedFee } : {}),
      ...fees,
      members: save.members.map(({ user_id, expected, fee }) => ({ user_id, expected, fee })),
    },
  });
  if (error) {
    if (isMissingRpc(error)) return saveUnchecked(eventId, save, fees);
    // The database and its API answer with a code. Without one it is the network or a gateway
    // (a 4xx page is a refusal all the same: too many of those give up, as any other change).
    const refusedByGateway = status >= 400 && status < 500 && status !== 408 && status !== 429;
    return error.code || refusedByGateway ? { kind: 'error', error } : { kind: 'noAnswer', error };
  }
  return Number(data) === 1 || Number(data) === 2 ? { kind: 'saved' } : { kind: 'stale' };
}
