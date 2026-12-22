import { SYNC_NOW_EVENT, type SyncNowRequest } from './syncNow';
import { processSyncQueue } from './syncQueue';

/**
 * "Try again" and "Send now" (final audit M1): the app's own pass, so an answer refused is said and
 * the admins hear the ones sent. Resolves once it is done; with no app to run it, the queue's.
 */
export const syncAll = async (): Promise<void> => {
  const asked: SyncNowRequest = { force: true };
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SYNC_NOW_EVENT, { detail: asked }));
  await (asked.run ?? processSyncQueue(undefined, { force: true }));
};
