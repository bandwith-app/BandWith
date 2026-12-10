/**
 * The app's web view shows the app and nothing else. Every other address goes
 * to the system (the browser, WhatsApp, the calendar): a page on a host listed
 * in `server.allowNavigation` would open inside the app instead, next to the
 * native plugins. Google and Apple sign-in don't need it: they run in the
 * in-app browser (signInWithOAuth in src/lib/supabase.ts).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const load = async () => {
  vi.resetModules();
  return (await import('../capacitor.config')).default;
};

afterEach(() => vi.unstubAllEnvs());

describe('capacitor.config', () => {
  it.each(['', 'true'])('lets no other site open inside the app (CAP_DEBUG=%j)', async (debug) => {
    vi.stubEnv('CAP_DEBUG', debug);
    const { server } = await load();
    expect(server?.allowNavigation ?? []).toEqual([]);
    // A remote server address would do the same for the whole app.
    expect(server?.url).toBeUndefined();
  });
});
