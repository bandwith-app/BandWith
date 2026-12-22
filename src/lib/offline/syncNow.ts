/** Asks the app to send what waits in the queue now: useNetworkStatus runs the pass, so what is refused is told. */
export const SYNC_NOW_EVENT = 'bw:sync-now';
/** `force`: also what waits for its next try. `run`: set by whoever answers, the pass on its way. */
export interface SyncNowRequest { force?: boolean; run?: Promise<unknown> }

/**
 * "Try again" and "Send now" (final audit M1): the app's own pass, so an answer refused is said and
 * the admins hear the ones sent. Resolves once it is done; with no app to run it, the queue's.
 */
export const syncAll = async (): Promise<void> => {
  const asked: SyncNowRequest = { force: true };
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SYNC_NOW_EVENT, { detail: asked }));
  await (asked.run ?? (await import('./syncQueue')).processSyncQueue(undefined, { force: true }));
};
export const requestSync = (): void => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SYNC_NOW_EVENT));
};
