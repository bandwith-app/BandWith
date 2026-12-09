import { afterEach, describe, expect, it, vi } from 'vitest';

const PROJECT_URL = 'https://elvlzpowkohjbhxjasvd.supabase.co';
const WEB_URL = 'https://auth.bandwith.fun';
const SESSION_KEY = 'sb-elvlzpowkohjbhxjasvd-auth-token';

let native = false;
vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => native,
    getPlatform: () => (native ? 'ios' : 'web'),
  },
}));

describe('supabaseEndpoint', () => {
  it('web uses the custom domain, native apps keep the project host', async () => {
    const { supabaseClientUrl } = await import('../supabaseEndpoint');
    expect(supabaseClientUrl({ projectUrl: PROJECT_URL, webUrl: WEB_URL, native: false })).toBe(WEB_URL);
    expect(supabaseClientUrl({ projectUrl: PROJECT_URL, webUrl: WEB_URL, native: true })).toBe(PROJECT_URL);
    // No custom domain configured: everyone stays on the project host.
    expect(supabaseClientUrl({ projectUrl: PROJECT_URL, webUrl: undefined, native: false })).toBe(PROJECT_URL);
    expect(supabaseClientUrl({ projectUrl: PROJECT_URL, webUrl: '  ', native: false })).toBe(PROJECT_URL);
  });

  it('the session key comes from the project host, never from the custom domain', async () => {
    const { authStorageKey } = await import('../supabaseEndpoint');
    // supabase-js would derive "sb-auth-auth-token" from auth.bandwith.fun and
    // sign every web user out on the switch.
    expect(authStorageKey(PROJECT_URL)).toBe(SESSION_KEY);
    expect(authStorageKey(undefined)).toBeUndefined();
    expect(authStorageKey('not a url')).toBeUndefined();
  });
});

describe('supabase client on the custom domain', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
    native = false;
  });

  const load = async () => {
    vi.resetModules();
    vi.stubEnv('VITE_DEMO_MODE', 'false');
    vi.stubEnv('VITE_SUPABASE_URL', PROJECT_URL);
    vi.stubEnv('VITE_SUPABASE_WEB_URL', WEB_URL);
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test');
    const { supabase } = await import('../supabase');
    return supabase as unknown as { supabaseUrl: string; auth: { storageKey: string } };
  };

  it('web: talks to auth.bandwith.fun and keeps the existing session key', async () => {
    const client = await load();
    expect(client.supabaseUrl).toBe(WEB_URL);
    expect(client.auth.storageKey).toBe(SESSION_KEY);
  });

  it('native: stays on the project host with the same session key', async () => {
    native = true;
    const client = await load();
    expect(client.supabaseUrl).toBe(PROJECT_URL);
    expect(client.auth.storageKey).toBe(SESSION_KEY);
  });
});
