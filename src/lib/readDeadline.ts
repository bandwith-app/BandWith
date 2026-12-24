import { getIsNetworkOnline, probeServer, reportNetworkStatus } from './offline/networkState';

/**
 * A venue's Wi-Fi with no internet behind it: the phone says it is online, a read never answers, and
 * every page kept its spinner while the copy on the phone was never used (offline study, Dec 24). A
 * read with no answer after a few seconds now asks the server one small question. No answer to that
 * either: the app is offline, says so, and the read ends as with no signal, so the kept copies show.
 * A slow answer from a server that is there is waited for.
 *
 * Only `/rest/v1/`. Reads are given up; anything else (a save, a function that writes) is only asked
 * about: its own limit is in writeDeadline.ts. Coming back: any answer (networkState.ts).
 */
export const READ_SLOW_MS = 3_500;
/** After a question with no answer, the next reads don't ask again for this long: they end at once. */
export const ASK_AGAIN_MS = 5_000;

const urlOf = (input: RequestInfo | URL): string => (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
const deviceOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;

let asking: Promise<boolean> | null = null;
let failedAt = 0;

/** Can the server be reached? One question at a time, whoever asks. Reports "offline" when it can't. */
export const serverReachable = (): Promise<boolean> => {
  if (!getIsNetworkOnline() && Date.now() - failedAt < ASK_AGAIN_MS) return Promise.resolve(false);
  asking ??= probeServer()
    .then((ok) => {
      if (!ok) {
        failedAt = Date.now();
        if (deviceOnline() && getIsNetworkOnline()) reportNetworkStatus(false);
      }
      return ok;
    })
    .finally(() => {
      asking = null;
    });
  return asking;
};

/** Reads as "no signal" (isOfflineError); the code stops the library's own retries after 1, 2 and 4 s. */
const noInternet = () => Object.assign(new TypeError('Failed to fetch (no internet)'), { code: 'ABORT_ERR' });

export const readDeadlineFetch =
  (inner: typeof fetch, slowMs = READ_SLOW_MS): typeof fetch =>
  async (input, init) => {
    if (!urlOf(input).includes('/rest/v1/') || !deviceOnline()) return inner(input, init);
    const method = String(init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
    const read = method === 'GET' || method === 'HEAD';
    if (!read) {
      const timer = setTimeout(() => void serverReachable(), slowMs);
      try {
        return await inner(input, init);
      } finally {
        clearTimeout(timer);
      }
    }
    // Offline already: asked now and then, else over at once.
    if (!getIsNetworkOnline() && !(await serverReachable())) throw noInternet();

    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const own = init?.signal;
    const passOn = () => ctrl?.abort();
    if (own?.aborted) passOn();
    own?.addEventListener('abort', passOn, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    const unreachable = new Promise<never>((_, reject) => {
      const check = () => {
        void serverReachable().then((ok) => {
          if (over) return;
          if (ok) {
            // It is there, only slow: looked at again later (the signal may go meanwhile).
            timer = setTimeout(check, slowMs * 2);
            return;
          }
          reject(noInternet());
          ctrl?.abort();
        });
      };
      timer = setTimeout(check, slowMs);
    });
    unreachable.catch(() => undefined);
    try {
      return await Promise.race([inner(input, ctrl ? { ...init, signal: ctrl.signal } : init), unreachable]);
    } catch (e) {
      // Refused at once (a sign-in page in front of the Wi-Fi): the same question, before the library tries three more times.
      if (own?.aborted || (e as { code?: string })?.code === 'ABORT_ERR' || (e as { name?: string })?.name === 'AbortError') throw e;
      if (deviceOnline() && !(await serverReachable())) throw noInternet();
      throw e;
    } finally {
      over = true;
      clearTimeout(timer);
    }
  };

/** Tests only. */
export const resetReadDeadlineForTests = () => {
  asking = null;
  failedAt = 0;
};
