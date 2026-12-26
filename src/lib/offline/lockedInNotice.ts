/**
 * "Rehearsal locked in" is written by the phone after the rehearsal is made. The app closed in between,
 * the band heard nothing and nobody knew: so what to tell is kept in the queue before the rehearsal is
 * made, taken out once they are told, and sent when the app opens again if it is still there.
 */
import { deviceAccount } from '@/lib/deviceAccount';
import type { KeptLockedIn } from '@/lib/services/rehearsalPolls';
import { requestSync } from './syncNow';
import { changeQueuedMutation, enqueueMutation, markAnswerSending, removeQueuedMutations, type OfflineMutation } from './syncQueue';

const isFor = (pollId: string) => (m: OfflineMutation) => m.type === 'tell_locked_in' && m.payload?.pollId === pollId;
const sendingKey = (pollId: string) => `locked:${pollId}`;

/** Before the rehearsal is made. Best effort: a full device never stops a lock-in. */
export async function keepLockedInNotice(notice: KeptLockedIn): Promise<void> {
  const owner = deviceAccount();
  if (!owner) return;
  // Not said as waiting, nor sent by a sync, while the lock-in itself is on its way.
  markAnswerSending(sendingKey(notice.pollId), true);
  await enqueueMutation('tell_locked_in', { ...notice, requestId: sendingKey(notice.pollId) }, undefined, { owner }).catch(() => undefined);
}

/** The rehearsal is made: which one. */
export async function lockedInMade(pollId: string, eventId: string): Promise<void> {
  if (!deviceAccount()) return;
  await changeQueuedMutation(isFor(pollId), (m) => ({ ...m.payload, eventId })).catch(() => undefined);
}

/** They are told, or there is nothing to tell (no rehearsal was made). */
export async function dropLockedInNotice(pollId: string): Promise<void> {
  if (deviceAccount()) await removeQueuedMutations(isFor(pollId)).catch(() => undefined);
  markAnswerSending(sendingKey(pollId), false);
}

/** Not told: it waits with the rest, and goes by itself. */
export function leaveLockedInNotice(pollId: string): void {
  markAnswerSending(sendingKey(pollId), false);
  requestSync();
}
