import { removeRefusedLiveOp, refusedId, type RefusedLiveOp } from '@/lib/liveOutbox';
import { mineAgainPayload } from './droppedEventChange';
import { enqueueMutation } from './syncQueue';
import { requestSync } from './syncNow';

/**
 * "Use mine" in "Not saved" (second audit E1): the change goes again, now over theirs. Queued
 * first; only then out of the list. Sent by the app's own pass, which reloads the event and says
 * what happened. Throws when it could not be queued: it stays in the list.
 */
export async function sendMineAgain(userId: string, item: RefusedLiveOp): Promise<void> {
  const payload = item.kind === 'eventChange' ? mineAgainPayload(item) : null;
  if (!payload) return;
  await enqueueMutation('update_event', payload, undefined, { owner: userId });
  removeRefusedLiveOp(userId, refusedId(item));
  requestSync();
}
