/** Asks the app to send what waits in the queue now: useNetworkStatus runs the pass, so what is refused is told. */
export const SYNC_NOW_EVENT = 'bw:sync-now';
export const requestSync = (): void => {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(SYNC_NOW_EVENT));
};
