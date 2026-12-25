import { AuthRetryableFetchError, isAuthRetryableFetchError, type Session } from '@supabase/supabase-js';

/**
 * The sign-in library's token refresh, made safe for a phone with no signal.
 *
 * An access token lasts an hour. Past it, every read of the session asks the
 * library to refresh it first, and with no network the library keeps trying
 * for about 25 s before it gives up (twice at a cold start): the app stayed
 * black for 51 s, and with a weak signal (requests that never answer) it
 * didn't open at all (partner, 12-11).
 *
 * - Offline: it fails at once, with the library's own "no network" error. The
 *   stored session stays, and the app opens on it (getSessionOfflineSafe).
 * - Online: a caller waits REFRESH_WAIT_MS at most. The refresh goes on by
 *   itself and its answer is kept for the next caller: the server has already
 *   replaced the old token, so the new one must not be lost.
 * - Only an answer that says the session is over ends it. The library ends it on
 *   any error but "no network", a passing one too (too many requests, a server
 *   error, a page instead of an answer), and the end of a session takes the files
 *   kept for a gig off the device.
 */
export const REFRESH_WAIT_MS = 8000;
/** A refresh request with no answer is dropped after this long, so the library can try again. */
export const REFRESH_REQUEST_MS = 20000;

interface RefreshResult {
  data: { session: Session | null; user: Session['user'] | null };
  error: unknown;
}
type Refresh = (refreshToken: string) => Promise<RefreshResult>;

const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false;
const unreachable = (why: string): RefreshResult => ({
  data: { session: null, user: null },
  error: new AuthRetryableFetchError(why, 0),
});

/** After an answer that only says "not now", the server is asked again after this long. */
export const REFRESH_PAUSE_MS = 10000;

/** The sign-in service's codes for a session or an account that is over. Any other (too many requests, two refreshes at once, a slow hook) passes. */
const OVER = ['refresh_token_not_found', 'refresh_token_already_used', 'session_not_found', 'session_expired', 'user_not_found', 'user_banned'];
const saysOver = (error: unknown): boolean => {
  const e = error as { name?: string; status?: number; code?: string; message?: string };
  if (e.name === 'AuthSessionMissingError') return true;
  return OVER.includes(e.code ?? '') || (e.status === 400 && /refresh token/i.test(e.message ?? ''));
};

/** Wraps the client's refresh (`_refreshAccessToken`). Nothing happens on a client without it (demo, tests). */
export function refreshWithoutBlocking(auth: unknown, waitMs = REFRESH_WAIT_MS): void {
  const client = auth as { _refreshAccessToken?: Refresh } | null | undefined;
  if (typeof client?._refreshAccessToken !== 'function') return;
  const refresh = client._refreshAccessToken.bind(client) as Refresh;
  let running: { token: string; result: Promise<RefreshResult> } | null = null;
  let pause = { token: '', until: 0 };

  client._refreshAccessToken = async (token) => {
    if (!isOnline() && running?.token !== token) return unreachable('Offline');
    if (running?.token !== token) {
      if (pause.token === token && Date.now() < pause.until) return unreachable('The sign-in server could not answer');
      const result = refresh(token).then((r) => {
        if (r?.error ? saysOver(r.error) || isAuthRetryableFetchError(r.error) : r?.data?.session) return r;
        pause = { token, until: Date.now() + REFRESH_PAUSE_MS };
        return unreachable('The sign-in server could not answer');
      });
      const mine = { token, result };
      running = mine;
      const failed = () => {
        if (running === mine) running = null;
      };
      // A failure is not kept: the next caller tries again.
      result.then((r) => { if (r?.error) failed(); }, failed);
    }
    const mine = running!;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), isOnline() ? waitMs : 0);
    });
    try {
      const done = await Promise.race([mine.result, late]);
      if (!done) return unreachable('The sign-in server did not answer in time');
      if (running === mine) running = null; // delivered
      return done;
    } finally {
      clearTimeout(timer);
    }
  };
}

/** Gives a token refresh request a deadline; every other request is left alone. */
export function refreshDeadlineFetch(inner: typeof fetch, ms = REFRESH_REQUEST_MS): typeof fetch {
  return (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
    if (!url.includes('/auth/v1/token') || !url.includes('grant_type=refresh_token') || init?.signal) return inner(input, init);
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(), ms);
    return inner(input, { ...init, signal: stop.signal }).finally(() => clearTimeout(timer));
  };
}
