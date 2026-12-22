/** Asks the app to send what waits in the queue now: useNetworkStatus runs the pass, so what is refused is told. */
export const SYNC_NOW_EVENT = 'bw:sync-now';
/** `force`: also what waits for its next try. `run`: set by whoever answers, the pass on its way (syncAll.ts). */
export interface SyncNowRequest { force?: boolean; run?: Promise<unknown> }
export const requestSync = (force = false): void => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent<SyncNowRequest>(SYNC_NOW_EVENT, { detail: { force } }));
};
