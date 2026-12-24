/** Sent now, or kept on this device until the signal is back: what keptActionReplay.ts sends. */
import { CHECKED_COLUMNS, type EventRow } from '@/lib/eventRowChange';
import { refusedId, removeRefusedLiveOp, type RefusedLiveOp } from '@/lib/liveOutbox';
import { isNoAnswer, isOfflineError } from './networkErrors';
import { getIsNetworkOnline } from './networkState';
import { beforeCutoff, SEND_CUTOFF_MS } from './cutoff';
import { requestSync } from './syncNow';
import { actionKey, type KeptActionType, type KeptDelete, type KeptExpense, type KeptGigOff, type KeptPollVote, type KeptStage } from './keptActionReplay';
import { enqueueMutation, getPendingMutations, isOfflineEventId, isTransientSyncError, removeQueuedMutations, type OfflineMutation } from './syncQueue';

interface Payloads {
  poll_vote: KeptPollVote;
  add_expense: KeptExpense;
  cancel_gig: KeptGigOff;
  save_stage: KeptStage;
  delete_event: KeptDelete;
}
type Type = KeptActionType | 'delete_event';

/** No answer, a network error, or the server out of reach. */
export const isKeepable = (error: unknown): boolean => isOfflineError(error) || isNoAnswer(error) || isTransientSyncError(error);

/** This very thing waiting in the queue, as it was kept. */
export async function waitingAction<K extends Type>(type: K, like: Partial<Payloads[K]>): Promise<Payloads[K] | null> {
  const key = actionKey(type, like);
  const found = (await getPendingMutations().catch(() => [] as OfflineMutation[])).find((m) => actionKey(m.type, m.payload) === key);
  return found ? (found.payload as Payloads[K]) : null;
}

/** What waits of a kind. */
export const waitingActions = async <K extends Type>(type: K): Promise<Payloads[K][]> =>
  (await getPendingMutations().catch(() => [] as OfflineMutation[])).filter((m) => m.type === type).map((m) => m.payload as Payloads[K]);

/** Taken back before it was sent. */
export const dropAction = <K extends Type>(type: K, like: Partial<Payloads[K]>): Promise<void> => {
  const key = actionKey(type, like);
  return removeQueuedMutations((m) => actionKey(m.type, m.payload) === key);
};

export type Sent<R> = { sent: R } | { kept: true };

/**
 * Sends it (`send` throws what goes wrong), or keeps it: no signal, no answer in 4 s, or the same
 * thing already waits (the newer one takes its place, never sent around it). Throws a real refusal,
 * and when it could not be kept.
 */
export async function sendOrKeep<K extends Type, R>(type: K, payload: Payloads[K], send: () => Promise<R>, owner?: string | null): Promise<Sent<R>> {
  const keep = async (): Promise<{ kept: true }> => {
    await enqueueMutation(type, payload, undefined, owner !== undefined ? { owner } : {});
    if (getIsNetworkOnline()) requestSync();
    return { kept: true };
  };
  // A gig made with no signal and not sent yet: after it.
  const madeHere = isOfflineEventId((payload as { eventId?: string }).eventId);
  if (madeHere || !getIsNetworkOnline() || (await waitingAction(type, payload))) return keep();
  // Late, it may still land: sent again, it counts once.
  const answer = await beforeCutoff(
    Promise.resolve().then(send).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error })),
    Date.now() + SEND_CUTOFF_MS,
  );
  if (!answer.done) return keep();
  if (answer.value.ok) return { sent: answer.value.value };
  if (!isKeepable(answer.value.error)) throw answer.value.error;
  return keep();
}

/** The gig as it is seen here, without what waits to be changed on it: that goes first, and is not somebody else's change. */
export async function openedForOff(eventId: string, opened: EventRow): Promise<EventRow> {
  const queue = await getPendingMutations().catch(() => [] as OfflineMutation[]);
  const own = queue.filter((m) => m.type === 'update_event' && m.payload?.eventId === eventId).map((m) => (m.payload?.updates ?? {}) as EventRow);
  return Object.fromEntries(CHECKED_COLUMNS.filter((c) => c in opened && !own.some((u) => c in u)).map((c) => [c, opened[c]]));
}

/** "Try again", "Delete anyway", "Cancel anyway": sent again whatever changed. Queued first; only then out of "Not saved". */
export async function sendActionAgain(userId: string, op: RefusedLiveOp): Promise<void> {
  if (op.kind !== 'action') return;
  const { opened: _asked, ...payload } = op.mutation.payload as KeptGigOff;
  await enqueueMutation(op.mutation.type as OfflineMutation['type'], payload, undefined, { owner: userId });
  removeRefusedLiveOp(userId, refusedId(op));
  requestSync(true);
}
