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
import { feeNoteOf, withFeeNote } from '@/lib/gigAmount';
import { tellPriceSaved } from '@/lib/paidAmount';
import { updateEvent } from './events';
import { isMissingRpc, saveEventLineup, type LineupRow } from './eventMemberMoney';
import { getEventPrivate } from './eventPrivate';
import { keepSaid } from './gigPayment';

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
  /** Who this edit adds, when the gig's new fee counts theirs: added by someone else meanwhile with another fee, it is refused. */
  added?: { user_id: string; fee: number }[];
  /** Kept on this device only, for "Not saved": the gig, the currency's symbol and the lineup as it was set. */
  title?: string;
  symbol?: string;
  lineup?: { user_id: string; name: string }[];
  /** Kept on this device only: it follows a change that was given up, whose own fees are not known. */
  afterGivenUp?: boolean;
}
/** What a sheet hands over: the save's id is made with it. */
export type FeeSheetSave = Omit<FeeSave, 'requestId'>;

/** Fees are stored in cents: one typed with more decimals must not look changed at the next save. */
const cents = (n: number): number => Math.round(n * 100) / 100;

export const newFeeSave = (save: FeeSheetSave): FeeSave => ({
  requestId: newLocalId(),
  ...save,
  ...(typeof save.expectedFee === 'number' ? { expectedFee: cents(save.expectedFee) } : {}),
  members: save.members.map((m) => ({ ...m, expected: cents(m.expected), fee: cents(m.fee) })),
  ...(save.added ? { added: save.added.map((m) => ({ ...m, fee: cents(m.fee) })) } : {}),
});

/** The fees the changes still waiting in the queue will leave, as far as they set them. */
export interface WaitingFees {
  /** undefined: none of them sets the gig's fee. */
  gig?: number | null;
  paymentStatus?: string;
  members: Map<string, number>;
}

/** The same amount in cents; no fee and 0 are the same, as in the database. */
export const sameFee = (a: number | null | undefined, b: number | null | undefined): boolean => cents(Number(a) || 0) === cents(Number(b) || 0);

/**
 * Whether a save that goes behind changes of the same gig still in the queue was made on the fees
 * those will leave (withWaitingFees shows them). If not, the sheet had not read them yet (another
 * tab made them): saved as it is, it would undo the person's own waiting edit.
 */
export const madeOnWaiting = (save: FeeSheetSave, waiting: WaitingFees): boolean =>
  (save.expectedFee === undefined || waiting.gig === undefined || sameFee(save.expectedFee, waiting.gig)) &&
  save.members.every((m) => !waiting.members.has(m.user_id) || sameFee(m.expected, waiting.members.get(m.user_id)));

/** The lineup with the fees the person's own waiting changes set, so a sheet opened again starts from them. */
export const withWaitingFees = <M extends { userId?: string | null; fee: number }>(lineup: M[], waiting: WaitingFees | null): M[] =>
  waiting && waiting.members.size > 0
    ? lineup.map((m) => (m.userId && waiting.members.has(m.userId) ? { ...m, fee: waiting.members.get(m.userId)! } : m))
    : lineup;

/**
 * `next` waited behind `gone`, a change of the same gig that was given up: the fees `gone` would have
 * left never came, so `next` replaces the ones `gone` was made on. Not known (an entry made before
 * 282): `next` is marked, and a refusal then is not put down to someone else. `lineupOnly`: the lineup's
 * part of `gone` did move the gig's fee (sendPageMoney). `extras`: what of it was not saved: who it was
 * to add is not on the lineup, so `next` adds them, with its own fee.
 */
export function afterGivenUp(next: FeeSave, gone: { feeSave?: FeeSave; updates?: Record<string, unknown>; lineupOnly?: { saved?: boolean; total: { to?: number } }; extras?: { lineup?: LineupRow[]; lineupBase?: string[] } }): FeeSave {
  const base = gone.extras?.lineupBase;
  const neverAdded = new Set(base ? (gone.extras?.lineup ?? []).map((r) => r.user_id).filter((id) => !base.includes(id)) : []);
  if (next.members.some((m) => neverAdded.has(m.user_id))) {
    const added = next.members.filter((m) => neverAdded.has(m.user_id)).map(({ user_id, fee }) => ({ user_id, fee }));
    next = { ...next, members: next.members.filter((m) => !neverAdded.has(m.user_id)), ...(next.expectedFee !== undefined ? { added: [...(next.added ?? []), ...added] } : {}) };
  }
  const was = gone.feeSave;
  if (!was) return { ...next, afterGivenUp: true };
  const members = new Map(was.members.map((m) => [m.user_id, m]));
  const gigLeft = gone.updates && 'fee' in gone.updates;
  const moved = gone.lineupOnly?.saved ? gone.lineupOnly.total.to : undefined;
  return {
    ...next,
    ...(gigLeft && next.expectedFee !== undefined && was.expectedFee !== undefined ? { expectedFee: was.expectedFee } : {}),
    ...(moved !== undefined && next.expectedFee !== undefined ? { expectedFee: moved } : {}),
    ...(was.afterGivenUp ? { afterGivenUp: true } : {}),
    members: next.members.map((m) => (members.has(m.user_id) ? { ...m, expected: members.get(m.user_id)!.expected } : m)),
  };
}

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
  /** Someone else changed one of the fees, or took off or added who has it: nothing was written. */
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
    // Taken off meanwhile: the gig's fee would count one nobody gets.
    if (save.members.some((m) => !rows.has(m.user_id))) return { kind: 'stale' };
    const { error: lineupErr } = await saveEventLineup(
      eventId,
      save.members.map((m) => ({ ...rows.get(m.user_id)!, fee: m.fee })),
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
  if (fees.payment_status !== 'tbd') return send(eventId, save, fees);
  // Its price to be decided again: a gig marked paid isn't any more, and what was said of its deposit stays said.
  let out: FeeSaveOutcome | undefined;
  const { error } = await keepSaid([eventId], 'notPaid', async () => {
    out = await send(eventId, save, fees);
    return { error: out.kind === 'saved' ? null : 'error' in out ? out.error : new Error('Changed meanwhile'), maybe: out.kind === 'noAnswer' };
  });
  // The gig couldn't be read: nothing was sent.
  return out ?? { kind: (error as { code?: string } | null)?.code ? 'error' : 'noAnswer', error };
}

async function send(eventId: string, save: FeeSave, fees: Record<string, unknown>): Promise<FeeSaveOutcome> {
  // A total that came out the same as the server's, and nothing else.
  if (Object.keys(fees).length === 0 && save.members.length === 0) return { kind: 'saved' };
  if ('internal_notes' in fees) {
    // The sheet writes only why the price isn't the quote's: every other line stays as it is on the gig now.
    const { data: now, error: notRead } = await getEventPrivate([eventId]);
    if (notRead) return { kind: (notRead as { code?: string }).code ? 'error' : 'noAnswer', error: notRead };
    const row = now[0]?.private;
    if (row) fees = { ...fees, internal_notes: withFeeNote(row.internal_notes as string | null, feeNoteOf(fees.internal_notes as string | null)) };
  }
  const { data, error, status } = await supabase.rpc('bw_save_event_fees', {
    p_event_id: eventId,
    p_request: save.requestId,
    p_save: {
      ...(save.expectedFee !== undefined ? { expected_fee: save.expectedFee } : {}),
      ...fees,
      members: save.members.map(({ user_id, expected, fee }) => ({ user_id, expected, fee })),
      ...(save.added?.length ? { added: save.added } : {}),
    },
  });
  if (error) {
    if (isMissingRpc(error)) return saveUnchecked(eventId, save, fees);
    // The database and its API answer with a code. Without one it is the network or a gateway
    // (a 4xx page is a refusal all the same: too many of those give up, as any other change).
    const refusedByGateway = status >= 400 && status < 500 && status !== 408 && status !== 429;
    return error.code || refusedByGateway ? { kind: 'error', error } : { kind: 'noAnswer', error };
  }
  if (data === 0) return { kind: 'stale' };
  // Anything else (an empty reply from something in between) says nothing about the save: sent again.
  if (data !== 1 && data !== 2) return { kind: 'noAnswer', error: new Error('No answer to the fee save') };
  if ('fee' in fees) tellPriceSaved(eventId);
  return { kind: 'saved' };
}
