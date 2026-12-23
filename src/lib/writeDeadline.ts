/**
 * A write to the database always ends: saved, refused, or "no answer". With a
 * phone that says it is online but gets nothing back (a venue's Wi-Fi), a
 * save had no limit, and the form it came from stayed closed to every tap
 * (partner, Dec 23). The server itself gives up on a statement after 8 s.
 *
 * Only writes to `/rest/v1/`: reads have their own kept copies and retries,
 * and files, sign-in and server functions (payments, deleting an account)
 * take as long as they take. Counted until the server starts to answer.
 * Giving up does not undo a write that did arrive, so the message says so
 * (userError.ts).
 */
export const WRITE_DEADLINE_MS = 15_000;

/** How the error reads: a "TypeError" like any request with no answer (isNoAnswer), and a write by its words. */
export const WRITE_TIMED_OUT = 'request timed out (write)';

const urlOf = (input: RequestInfo | URL): string => (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);

export const writeDeadlineFetch =
  (inner: typeof fetch, ms = WRITE_DEADLINE_MS): typeof fetch =>
  async (input, init) => {
    const method = String(init?.method ?? (typeof input === 'object' && 'method' in input ? input.method : 'GET')).toUpperCase();
    if (method === 'GET' || method === 'HEAD' || !urlOf(input).includes('/rest/v1/')) return inner(input, init);
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const own = init?.signal;
    const passOn = () => ctrl?.abort();
    if (own?.aborted) passOn();
    own?.addEventListener('abort', passOn, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new TypeError(WRITE_TIMED_OUT));
        ctrl?.abort();
      }, ms);
    });
    try {
      return await Promise.race([inner(input, ctrl ? { ...init, signal: ctrl.signal } : init), late]);
    } finally {
      // `own` stays listened to: the caller's cancel still reaches the body being read.
      clearTimeout(timer);
    }
  };
