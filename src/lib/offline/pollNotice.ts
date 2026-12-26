/**
 * A poll is told by the phone after it is published, and a new one gets its dates after it is made. The
 * app closed in between: no dates, or nobody asked, and nobody knew. What to finish is kept in the queue
 * before it is published, taken out once done, and done when the app opens again if it is still there
 * (tellPollNow). While the app is open the form itself does it, or offers Try again.
 */
import { deviceAccount } from '@/lib/deviceAccount';
import type { KeptPoll } from '@/lib/services/rehearsalPolls';
import { requestSync } from './syncNow';
import { enqueueMutation, markAnswerSending, removeQueuedMutations } from './syncQueue';

const sendingKey = (pollId: string) => `poll:${pollId}`;

/** Before it is published. Best effort: a full device never stops it. */
export async function keepPollNotice(poll: KeptPoll): Promise<void> {
  const owner = deviceAccount();
  if (!owner) return;
  markAnswerSending(sendingKey(poll.pollId), true);
  await enqueueMutation('tell_poll', { ...poll, requestId: sendingKey(poll.pollId) }, undefined, { owner }).catch(() => undefined);
}

/** They are told, or it was not published. */
export async function dropPollNotice(pollId: string): Promise<void> {
  if (deviceAccount()) await removeQueuedMutations((m) => m.type === 'tell_poll' && m.payload?.pollId === pollId).catch(() => undefined);
  markAnswerSending(sendingKey(pollId), false);
}

/** The signal went: it waits with the rest, and goes by itself. */
export function leavePollNotice(pollId: string): void {
  markAnswerSending(sendingKey(pollId), false);
  requestSync();
}
