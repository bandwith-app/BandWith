import { getIsNetworkOnline, noteServerAnswer, probeServer, reportNetworkStatus } from './offline/networkState';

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

/**
 * A signal so weak that answers come, but later than the waits above: once one is seen, everything waits
 * longer for a while. Else each read would be given up just before its answer, for ever.
 */
export const PATIENT_FOR_MS = 5 * 60_000;
let patientUntil = 0;
export const patience = (): number => (Date.now() < patientUntil ? 4 : 1);
/** An answer came after the app had stopped waiting for it: the server is there. */
export const noteLateAnswer = () => {
  patientUntil = Date.now() + PATIENT_FOR_MS;
  noteServerAnswer();
};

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

    const own = init?.signal;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let over = false;
    let givenUp = false;
    const wait = slowMs * patience();
    const unreachable = new Promise<never>((_, reject) => {
      const check = () => {
        void serverReachable().then((ok) => {
          if (over) return;
          if (ok) {
            // It is there, only slow: looked at again later (the signal may go meanwhile).
            timer = setTimeout(check, wait * 2);
            return;
          }
          givenUp = true;
          reject(noInternet());
        });
      };
      timer = setTimeout(check, wait);
    });
    unreachable.catch(() => undefined);
    try {
      // Not cut off when given up: an answer that comes after all says the server is there, only far.
      const answer = inner(input, init).then((res) => {
        if (givenUp) noteLateAnswer();
        return res;
      });
      return await Promise.race([answer, unreachable]);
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
  patientUntil = 0;
};
