import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * TestFlight 202612071403 (12-07): Manage subscription opened the App Store
 * account page, which lists only real subscriptions. A TestFlight or sandbox
 * subscription is not there, so the owner (and an App Store reviewer) could
 * not change it. On iOS the app opens StoreKit's own sheet
 * (AppStore.showManageSubscriptions), which shows them; the page stays the
 * fallback (sheet failed, web, demo) and Play keeps its page.
 */
const h = vi.hoisted(() => ({
  platform: 'ios',
  demo: false,
  show: vi.fn(async () => {}),
  then: vi.fn(),
  openExternal: vi.fn(async () => {}),
  storeManageUrl: vi.fn(async (s: string) => (s === 'apple' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions')),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: () => h.platform },
  // A plugin is a Proxy: `then` is a native call that never answers.
  registerPlugin: () => new Proxy({}, { get: (_t, k) => (k === 'show' ? h.show : k === 'then' ? h.then : undefined) }),
}));
vi.mock('@/lib/supabase', () => ({ get isDemoMode() { return h.demo; } }));
vi.mock('@/lib/storePurchase', () => ({ storeManageUrl: h.storeManageUrl }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: h.openExternal }));

import { openStoreManage } from '@/lib/storeManage';

beforeEach(() => {
  h.platform = 'ios';
  h.demo = false;
  h.show.mockReset().mockResolvedValue(undefined);
  h.then.mockClear();
  h.openExternal.mockClear();
  h.storeManageUrl.mockClear();
});

describe('openStoreManage', () => {
  it('iOS: StoreKit’s own sheet, not the App Store page (shows TestFlight and sandbox subscriptions)', async () => {
    await expect(openStoreManage('apple')).resolves.toBe('sheet');
    expect(h.show).toHaveBeenCalledTimes(1);
    expect(h.openExternal).not.toHaveBeenCalled();
    expect(h.then).not.toHaveBeenCalled();
  });

  it('iOS: the sheet failed → the App Store page', async () => {
    h.show.mockRejectedValue(new Error('no scene'));
    await expect(openStoreManage('apple')).resolves.toBe('page');
    expect(h.openExternal).toHaveBeenCalledWith('https://apps.apple.com/account/subscriptions');
  });

  it('Android: Google Play’s page', async () => {
    h.platform = 'android';
    await expect(openStoreManage('google')).resolves.toBe('page');
    expect(h.show).not.toHaveBeenCalled();
    expect(h.openExternal).toHaveBeenCalledWith('https://play.google.com/store/account/subscriptions');
  });

  it('the demo and the web open the page', async () => {
    h.demo = true;
    await expect(openStoreManage('apple')).resolves.toBe('page');
    h.demo = false;
    h.platform = 'web';
    await expect(openStoreManage('apple')).resolves.toBe('page');
    expect(h.show).not.toHaveBeenCalled();
  });
});
