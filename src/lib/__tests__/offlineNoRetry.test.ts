import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Owner, 12-11 (Android emulator, airplane mode, app opened from scratch):
 * 8–17 s of empty screen before anything showed. The database library tries
 * every failed read again after 1, 2 and 4 s; with no internet every try fails
 * at once, so it only waits. Offline it now answers at once; online it still
 * tries again. The real client runs here, over a fake network.
 */
const net = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
const reads = () => net.mock.calls.filter(([url]) => url.includes('/rest/v1/band_members')).length;
let online = true;

async function within<T>(p: Promise<T>, ms: number): Promise<T | 'waiting'> {
  let out: T | 'waiting' = 'waiting';
  void p.then((v) => (out = v));
  await vi.advanceTimersByTimeAsync(ms);
  return out;
}

describe('a read with no internet', () => {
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
    net.mockRejectedValue(new TypeError('Failed to fetch'));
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

  it('offline: fails at once, without trying again', async () => {
    online = false;
    const { supabase } = await import('../supabase');
    const got = await within(Promise.resolve(supabase.from('band_members').select('band_id')), 200);
    expect(got).not.toBe('waiting');
    expect((got as { error: unknown }).error).toBeTruthy();
    expect(reads()).toBe(1);
  });

  it('online: a failed read is still tried again', async () => {
    // Only this read fails: the server answers the app's own question (readDeadline.ts).
    net.mockImplementation(async (url) => {
      if (url.includes('/rest/v1/band_members')) throw new TypeError('Failed to fetch');
      return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const { supabase } = await import('../supabase');
    const got = await within(Promise.resolve(supabase.from('band_members').select('band_id')), 10000);
    expect((got as { error: unknown }).error).toBeTruthy();
    expect(reads()).toBe(4);
  });

  // Dec 24: a Wi-Fi with no internet behind it. The phone says online, nothing answers.
  it('a Wi-Fi with no internet: over at once, as with no signal', async () => {
    const { supabase } = await import('../supabase');
    const got = await within(Promise.resolve(supabase.from('band_members').select('band_id')), 200);
    expect(got).not.toBe('waiting');
    expect(reads()).toBe(1);
  });
});
