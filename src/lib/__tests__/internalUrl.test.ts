/**
 * Links people write (a song's recording, a payment link) must never reach
 * the addresses Capacitor keeps for itself inside the app. The native fix is
 * the Capacitor version (scripts/capacitor-version.test.ts, GHSA-rvm3-566m-v7fv);
 * these are the app's own two ways out to a link.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ native: true }));
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => state.native, getPlatform: () => (state.native ? 'android' : 'web') },
  registerPlugin: () => ({}),
}));

import { openExternal } from '@/lib/nativeFiles';
import { safeHttpsUrl } from '@/lib/services/songFiles';

const INTERNAL = [
  'https://localhost/_capacitor_http_interceptor_',
  'https://localhost/_capacitor_http_interceptor_?x=1',
  'https://localhost/%5Fcapacitor_http_interceptor_',
  'https://localhost/a/../_capacitor_http_interceptor_',
  'https://localhost/_capacitor_file_/x',
];
const ORDINARY = [
  'https://open.spotify.com/track/1',
  'https://example.com/a?next=/_capacitor_http_interceptor_',
  'https://example.com/100%',
];

describe('links to the app’s internal addresses', () => {
  let open: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    open = vi.spyOn(window, 'open').mockReturnValue({} as Window);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    state.native = true;
    vi.restoreAllMocks();
  });

  it.each(INTERNAL)('a song link is not saved or opened: %s', (url) => {
    expect(safeHttpsUrl(url)).toBeUndefined();
  });

  it.each(INTERNAL)('openExternal does nothing, on the phone and on the web: %s', async (url) => {
    for (const native of [true, false]) {
      state.native = native;
      await openExternal(url);
    }
    expect(open).not.toHaveBeenCalled();
  });

  it('a relative internal address is refused too', async () => {
    await openExternal('/_capacitor_http_interceptor_');
    expect(open).not.toHaveBeenCalled();
  });

  it.each(ORDINARY)('ordinary links still open: %s', async (url) => {
    expect(safeHttpsUrl(url)).toBeDefined();
    await openExternal(url);
    expect(open).toHaveBeenCalledWith(url, '_blank');
  });

  it.each(['mailto:a@example.com?subject=Hi', 'upi://pay?pa=a', 'webcal://example.com/feed', 'itms-beta://'])('app links still open: %s', async (url) => {
    await openExternal(url);
    expect(open).toHaveBeenCalledWith(url, '_blank');
  });
});
