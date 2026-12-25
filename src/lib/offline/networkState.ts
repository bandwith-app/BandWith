/**
 * Whether the app can reach the server, as the offline layer reads it.
 *
 * Two ways to be offline:
 * - the device says so (navigator.onLine false, the `offline` event): it
 *   comes back with the `online` event;
 * - a save or read that hung (venue Wi-Fi, weak signal) reported it with
 *   reportNetworkStatus(false), while the device still says it's online.
 *   No `online` event ever comes for that one (Codex review 12-13 A4), so
 *   any answer from the server sets it back (noteServerAnswer, called by
 *   the Supabase client's fetch), and while it lasts useNetworkStatus asks
 *   the server now and then (probeServer).
 *
 * No imports: the Supabase client, the sync queue and the React hook all
 * depend on it without a circular import.
 */

type NetworkListener = (online: boolean) => void;
const listeners = new Set<NetworkListener>();
let current = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;

const deviceOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

export const getIsNetworkOnline = (): boolean => deviceOnline() && current;

/** Set from the device's own online / offline events (no listener called: the hook handles those). */
export const setDeviceNetworkState = (online: boolean) => {
  current = online;
};

export const reportNetworkStatus = (online: boolean) => {
  current = online;
  listeners.forEach((cb) => cb(online));
};

export const subscribeNetworkStatus = (cb: NetworkListener): (() => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

/** The `online` event the app sends itself when only the server had been out of reach (noteServerAnswer). */
export const SERVER_BACK = 'bw:server-back';

/**
 * The server answered (any HTTP status): it can be reached, whatever a timeout said before. The device
 * was online all along and says nothing, so the screens that read again on `online` are told here.
 */
export const noteServerAnswer = () => {
  if (current || !deviceOnline()) return;
  reportNetworkStatus(true);
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('online', { detail: SERVER_BACK }));
};

/** A fetch that notes every answer from the server (noteServerAnswer). */
export const answerNotingFetch =
  (inner: typeof fetch): typeof fetch =>
  async (input, init) => {
    const res = await inner(input, init);
    noteServerAnswer();
    return res;
  };

type Probe = () => Promise<boolean>;
let probe: Probe | null = null;

/** The Supabase client registers how to ask the server (a small request with a deadline). */
export const setServerProbe = (fn: Probe | null) => {
  probe = fn;
};

/**
 * Ask the server once. True when it answered (the state is then online
 * again, through noteServerAnswer or here). No probe registered (tests,
 * demo): the device's word.
 */
export const probeServer = async (): Promise<boolean> => {
  if (!deviceOnline()) return false;
  if (!probe) return deviceOnline();
  try {
    const ok = await probe();
    if (ok) noteServerAnswer();
    return ok;
  } catch {
    return false;
  }
};
