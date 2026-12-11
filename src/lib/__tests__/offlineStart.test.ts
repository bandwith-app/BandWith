import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Partner, 12-11: "offline works only if the app is already open". With the
 * access token past its hour, the sign-in library tried to refresh it for
 * ~25 s, twice, before the app opened on the stored session: 51 s of black
 * screen; with requests that never answer it didn't open at all. The real
 * client runs here, over a fake network.
 */
const KEY = 'sb-testref-auth-token';
const user = { id: 'u-1', aud: 'authenticated', email: 'leo@example.test', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' };
const session = (secondsLeft: number, refresh = 'rt-1') => ({
  access_token: `at-${refresh}`,
  refresh_token: refresh,
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + secondsLeft,
  user,
});
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

const net = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const refreshes = () => net.mock.calls.filter(([url]) => url.includes('grant_type=refresh_token')).length;
let online = true;

async function start(stored: unknown) {
  localStorage.setItem(KEY, JSON.stringify(stored));
  return import('../supabase');
}
/** Resolves to 'waiting' when `p` isn't done after `ms` of the fake clock. */
async function within<T>(p: Promise<T>, ms: number): Promise<T | 'waiting'> {
  let out: T | 'waiting' = 'waiting';
  void p.then((v) => (out = v));
  await vi.advanceTimersByTimeAsync(ms);
  return out;
}

describe('opening the app on the saved session', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://testref.supabase.co');
    vi.stubEnv('VITE_SUPABASE_WEB_URL', '');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    vi.stubEnv('VITE_DEMO_MODE', 'false');
    online = true;
    vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online);
    net.mockReset();
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => net(String(input instanceof Request ? input.url : input), init));
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('offline with the token expired: opens on the stored session at once, and keeps it', async () => {
    online = false;
    net.mockRejectedValue(new TypeError('Failed to fetch'));
    const { getSessionOfflineSafe } = await start(session(-7200));
    const got = await within(getSessionOfflineSafe(), 100);
    expect(got).toMatchObject({ offline: true, session: { user: { id: 'u-1' } } });
    expect(localStorage.getItem(KEY)).toContain('rt-1');
  });

  it('every later read of the session is quick too (Stage audio asks before each song)', async () => {
    online = false;
    net.mockRejectedValue(new TypeError('Failed to fetch'));
    await start(session(-7200));
    const { sessionUserId } = await import('../sessionUser');
    await vi.advanceTimersByTimeAsync(100);
    expect(await within(sessionUserId(), 100)).toBe('u-1');
  });

  it('a signal that never answers: opens after a moment', async () => {
    net.mockImplementation(() => new Promise(() => {}));
    const { getSessionOfflineSafe } = await start(session(-7200));
    expect(await within(getSessionOfflineSafe(), 3000)).toMatchObject({ offline: true, session: { user: { id: 'u-1' } } });
  });

  it('a slow refresh is not lost: its new tokens are stored when they come', async () => {
    net.mockImplementation(() => new Promise((r) => setTimeout(() => r(json(session(3600, 'rt-2'))), 12000)));
    const { getSessionOfflineSafe, supabase } = await start(session(-7200));
    expect(await within(getSessionOfflineSafe(), 3000)).toMatchObject({ offline: true });
    await vi.advanceTimersByTimeAsync(20000);
    await within(supabase.auth.getSession(), 1000);
    expect(localStorage.getItem(KEY)).toContain('rt-2');
    expect(refreshes()).toBe(1); // the old token was never spent twice
  });

  it('back online the session is refreshed as before', async () => {
    online = false;
    net.mockRejectedValue(new TypeError('Failed to fetch'));
    const { getSessionOfflineSafe } = await start(session(-7200));
    await within(getSessionOfflineSafe(), 100);
    online = true;
    net.mockImplementation(async () => json(session(3600, 'rt-2')));
    expect(await within(getSessionOfflineSafe(), 1000)).toMatchObject({ offline: false, session: { refresh_token: 'rt-2' } });
  });

  it('a session the server refuses still ends', async () => {
    net.mockImplementation(async () => json({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' }, 400));
    const { getSessionOfflineSafe } = await start(session(-7200));
    expect(await within(getSessionOfflineSafe(), 1000)).toEqual({ session: null, offline: false });
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});
