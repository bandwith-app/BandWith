import { describe, expect, it, vi } from 'vitest';
import { AuthApiError, AuthSessionMissingError, AuthUnknownError, isAuthRetryableFetchError } from '@supabase/supabase-js';
import { REFRESH_PAUSE_MS, refreshWithoutBlocking } from '../authRefresh';

/** What the sign-in library gets when the server answers a refresh with `error`: it ends the session on any error but "no network". */
const endsSession = async (error: unknown) => {
  const client = { _refreshAccessToken: async (_t: string) => ({ data: { session: null, user: null }, error }) };
  refreshWithoutBlocking(client);
  // (An answer with neither a session nor an error is a missing session for the library: over.)
  return !isAuthRetryableFetchError((await client._refreshAccessToken('t')).error);
};

// Dec 24: the end of a session takes the files kept for the gig off the device.
describe('a refresh that fails ends the session only when the server says it is over', () => {
  it.each([
    ['too many requests', new AuthApiError('Request rate limit reached', 429, 'over_request_rate_limit')],
    ['a server error', new AuthApiError('Unexpected failure', 500, 'unexpected_failure')],
    ['a page instead of an answer', new AuthUnknownError('Unexpected token <', new Error('x'))],
    ['two refreshes at once', new AuthApiError('Too many concurrent token refresh requests on the same session or refresh token', 409, 'conflict')],
    ['a step of the server that took too long', new AuthApiError('Hook timed out', 422, 'hook_timeout')],
    ['an answer with no session in it', null],
    ['a refusal that is not about the session', new AuthApiError('Invalid API key', 401, undefined)],
  ])('%s: signed in, tried again later', async (_name, error) => {
    expect(await endsSession(error)).toBe(false);
  });
  it.each([
    ['revoked', new AuthApiError('Invalid Refresh Token: Refresh Token Not Found', 400, 'refresh_token_not_found')],
    ['revoked, an answer with no code', new AuthApiError('Invalid Refresh Token', 400, undefined)],
    ['ended elsewhere', new AuthSessionMissingError()],
    ['the account banned', new AuthApiError('User is banned', 403, 'user_banned')],
  ])('%s: over', async (_name, error) => {
    expect(await endsSession(error)).toBe(true);
  });

  it('after such an error the server is left alone for a while, then asked again', async () => {
    vi.useFakeTimers();
    try {
      const ask = vi.fn(async (_t: string) => ({ data: { session: null, user: null }, error: new AuthApiError('Request rate limit reached', 429, 'over_request_rate_limit') }));
      const client = { _refreshAccessToken: ask as (t: string) => Promise<{ error: unknown }> };
      refreshWithoutBlocking(client);
      for (let i = 0; i < 3; i++) expect(isAuthRetryableFetchError((await client._refreshAccessToken('t')).error)).toBe(true);
      expect(ask).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(REFRESH_PAUSE_MS + 1);
      await client._refreshAccessToken('t');
      expect(ask).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
