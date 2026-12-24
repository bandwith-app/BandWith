/**
 * What this device is connected with. Android says it; iPhone and most computers don't ('unknown').
 * What downloads by itself takes 'unknown' for Wi-Fi; a big download asked for by hand asks first.
 */
export type Connection = 'wifi' | 'cellular' | 'unknown';

type NetInfo = EventTarget & { type?: string };
const info = (): NetInfo | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as { connection?: NetInfo }).connection);

export const connectionNow = (): Connection => {
  const type = info()?.type;
  if (type === 'cellular') return 'cellular';
  return type === 'wifi' || type === 'ethernet' ? 'wifi' : 'unknown';
};

/** On mobile data now (Android tells; iOS doesn't, so it counts as Wi-Fi). */
export const onCellular = (): boolean => connectionNow() === 'cellular';

/** From mobile data to Wi-Fi, or back. */
export const onConnectionChange = (fn: () => void): (() => void) => {
  const c = info();
  c?.addEventListener?.('change', fn);
  return () => c?.removeEventListener?.('change', fn);
};
