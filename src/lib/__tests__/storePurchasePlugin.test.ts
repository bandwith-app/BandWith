import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * A Capacitor plugin is a Proxy: every property, `then` included, is a call to
 * native code. Awaiting it (or resolving a Promise with it) calls a native
 * `then` that does not exist ("Purchases.then() is not implemented on ios")
 * and never settles, so prices, purchase and restore hung on iOS (L9, 12-07).
 */
const native = vi.hoisted(() => {
  const calls: string[] = [];
  const state = { active: [] as string[], managementURL: null as string | null, restoreError: null as unknown, platform: 'ios', offer: null as unknown };
  const offerings = {
    all: {
      default: {
        availablePackages: [
          { identifier: '$rc_monthly', product: { priceString: '$14.99' } },
          { identifier: '$rc_annual', product: { priceString: '$149.99' } },
        ],
      },
    },
  };
  const impl: Record<string, (o?: unknown) => Promise<unknown>> = {
    isConfigured: async () => ({ isConfigured: false }),
    configure: async () => undefined,
    logIn: async () => ({ customerInfo: { activeSubscriptions: [] } }),
    getOfferings: async () => offerings,
    getCustomerInfo: async () => ({ customerInfo: { activeSubscriptions: state.active, managementURL: state.managementURL } }),
    setAttributes: async () => undefined,
    purchasePackage: async () => ({ customerInfo: { activeSubscriptions: ['bw_pro_monthly'] } }),
    restorePurchases: async () => {
      if (state.restoreError) throw state.restoreError;
      return { customerInfo: { activeSubscriptions: state.active } };
    },
  };
  // Like Capacitor's registerPlugin proxy: any name is a native method; unknown ones never answer.
  const Purchases = new Proxy(
    {},
    {
      get: (_t, prop) => {
        if (typeof prop !== 'string') return undefined;
        return (o?: unknown) => {
          calls.push(prop);
          return impl[prop] ? impl[prop](o) : new Promise(() => {});
        };
      },
    },
  );
  return { calls, state, Purchases };
});

vi.mock('@revenuecat/purchases-capacitor', () => ({ Purchases: native.Purchases }));
vi.mock('@capacitor/core', async (orig) => ({
  ...(await orig<typeof import('@capacitor/core')>()),
  Capacitor: { getPlatform: () => native.state.platform, isNativePlatform: () => true },
}));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: { rpc: async () => ({ data: native.state.offer, error: null }), auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) } },
}));

import { buyInStore, fetchStorePrices, restoreInStore, storeHasNone, storeHasOne, storeManageUrl } from '../storePurchase';
import type { CheckoutOffer } from '../checkout';

const offer: CheckoutOffer = { ok: true, reason: null, plan: 'pro', offering: 'standard', sandbox: false };
const within = <T>(p: Promise<T>, ms = 1000) =>
  Promise.race([p, new Promise<never>((_, reject) => setTimeout(() => reject(new Error('hung: the plugin was awaited')), ms))]);

describe('store purchase: the RevenueCat plugin is never awaited as a value', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    native.state.active = [];
    native.state.managementURL = null;
    native.state.restoreError = null;
    native.state.platform = 'ios';
    native.state.offer = null;
  });

  it('prices arrive from the store', async () => {
    vi.stubEnv('VITE_REVENUECAT_IOS_KEY', 'appl_test');
    await expect(within(fetchStorePrices('apple', offer))).resolves.toEqual({ month: '$14.99', year: '$149.99' });
    expect(native.calls).not.toContain('then');
  });

  it('Dec 23: the store that can’t be asked is not a store without the product', async () => {
    vi.stubEnv('VITE_REVENUECAT_IOS_KEY', '');
    await expect(within(fetchStorePrices('apple', offer))).resolves.toBeNull();
    const founder: CheckoutOffer = { ...offer, offering: 'founder' };
    expect([storeHasNone(founder, null), storeHasNone(founder, undefined), storeHasNone(founder, {}), storeHasNone(founder, { month: '$1.00' })]).toEqual([false, false, true, false]);
    expect(storeHasNone(offer, {})).toBe(false);
  });

  it('a purchase reaches the store and finishes', async () => {
    vi.stubEnv('VITE_REVENUECAT_IOS_KEY', 'appl_test');
    native.state.offer = { ok: true, plan: 'pro' };
    const done = vi.fn();
    await expect(within(buyInStore('apple', 'b1', offer, 'month', done))).resolves.toEqual({ status: 'done' });
    expect(done).toHaveBeenCalledTimes(1);
    expect(native.calls).toContain('purchasePackage');
    expect(native.calls).not.toContain('then');
  });

  // Walk 12-28, G5 and N1: the buttons may be older than a payment made on another device.
  it('a purchase the server refuses now never reaches the store, nor one nobody could ask about', async () => {
    vi.stubEnv('VITE_REVENUECAT_IOS_KEY', 'appl_test');
    native.calls.length = 0;
    const done = vi.fn();
    native.state.offer = { ok: false, reason: 'payment_failed', plan: 'pro' };
    await expect(within(buyInStore('apple', 'b1', offer, 'month', done))).resolves.toEqual({
      status: 'error',
      error: 'Your last payment didn’t go through. Update the card instead of buying again.',
    });
    native.state.offer = null;
    await expect(within(buyInStore('apple', 'b1', offer, 'month', done))).resolves.toMatchObject({ status: 'error' });
    expect(native.calls).not.toContain('purchasePackage');
    expect(done).not.toHaveBeenCalled();
  });

  it('restore reaches the store and says what it found', async () => {
    vi.stubEnv('VITE_REVENUECAT_IOS_KEY', 'appl_test');
    await expect(within(restoreInStore('apple'))).resolves.toEqual({ status: 'none' });
    expect(native.calls).toContain('restorePurchases');
    expect(native.calls).not.toContain('then');
    native.state.active = ['someone_elses_product'];
    await expect(within(restoreInStore('apple'))).resolves.toEqual({ status: 'none' });
    native.state.active = ['bw_pro_monthly'];
    await expect(within(restoreInStore('apple'))).resolves.toEqual({ status: 'found' });
  });

  it.each([
    ['the person closes the sign-in', { code: '1' }, { status: 'cancelled' }],
    ['no receipt to read, so nothing is known', { code: '9' }, { status: 'error', error: 'Could not restore your purchases. Try again.' }],
    ['the subscription belongs to another BandWith account', { code: '7' }, { status: 'elsewhere' }],
    ['…or its receipt does', { code: '13' }, { status: 'elsewhere' }],
    ['the network fails', { code: '10' }, { status: 'error', error: 'Could not restore your purchases. Try again.' }],
  ])('restore, %s', async (_n, error, res) => {
    vi.stubEnv('VITE_REVENUECAT_IOS_KEY', 'appl_test');
    native.state.restoreError = error;
    await expect(within(restoreInStore('apple'))).resolves.toEqual(res);
  });

  it('Manage subscription opens the page the store gives for this account', async () => {
    vi.stubEnv('VITE_REVENUECAT_IOS_KEY', 'appl_test');
    native.state.managementURL = 'https://apps.apple.com/account/subscriptions?ref=rc';
    await expect(within(storeManageUrl('apple'))).resolves.toBe('https://apps.apple.com/account/subscriptions?ref=rc');
    expect(native.calls).not.toContain('then');
  });

  it('…or the store\'s own subscriptions page when it gives none', async () => {
    vi.stubEnv('VITE_REVENUECAT_IOS_KEY', 'appl_test');
    await expect(within(storeManageUrl('apple'))).resolves.toBe('https://apps.apple.com/account/subscriptions');
    vi.stubEnv('VITE_REVENUECAT_ANDROID_KEY', 'goog_test');
    native.state.platform = 'android';
    await expect(within(storeManageUrl('google'))).resolves.toBe('https://play.google.com/store/account/subscriptions');
  });

  it('an App Store account that already has one of our plans is known before any tap', async () => {
    vi.stubEnv('VITE_REVENUECAT_IOS_KEY', 'appl_test');
    await expect(within(storeHasOne('apple'))).resolves.toBe(false);
    native.state.active = ['bw_pro_monthly'];
    await expect(within(storeHasOne('apple'))).resolves.toBe(true);
    // Google Play keeps one subscription per product, not per group: nothing to ask there.
    await expect(within(storeHasOne('google'))).resolves.toBe(false);
    expect(native.calls).not.toContain('then');
  });
});
