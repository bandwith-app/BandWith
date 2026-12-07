import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));

import { appleHasOne, isOurSubscription, pickPackage, storeFor, storeHere, storeKey, storeOutcome, storePackageId, storePriceStrings } from '../storePurchase';
import type { CheckoutOffer } from '../checkout';

const offer = (o: Partial<CheckoutOffer>): CheckoutOffer => ({ ok: true, reason: null, plan: 'pro', offering: 'standard', sandbox: false, ...o });

// RevenueCat's catalog as built on 12-05: offering `default` and `founder`, the same package ids in both.
const pkgs = (sfx: string) =>
  ['$rc_monthly', '$rc_annual', 'bandleader_monthly', 'bandleader_annual'].map((identifier) => ({ identifier, product: `${identifier}${sfx}` }));
const offerings = { all: { default: { availablePackages: pkgs('') }, founder: { availablePackages: pkgs(':founder') } } };

describe('store purchase (L7b): the phone and tablet apps buy through the stores', () => {
  it('iOS is the App Store, Android is Google Play, the web is neither', () => {
    expect(storeFor('ios')).toBe('apple');
    expect(storeFor('android')).toBe('google');
    expect(storeFor('web')).toBeNull();
  });

  it('a store build needs its own RevenueCat key; the demo needs none', () => {
    const env = { VITE_REVENUECAT_IOS_KEY: 'appl_x', VITE_REVENUECAT_ANDROID_KEY: ' ' };
    expect(storeKey('apple', env)).toBe('appl_x');
    expect(storeKey('google', env)).toBeNull();
    expect(storeHere('ios', false, env)).toBe('apple');
    expect(storeHere('android', false, env)).toBeNull();
    expect(storeHere('android', true, {})).toBe('google');
    expect(storeHere('web', true, env)).toBeNull();
  });

  it('the package follows the plan and the period', () => {
    expect(storePackageId('pro', 'month')).toBe('$rc_monthly');
    expect(storePackageId('pro', 'year')).toBe('$rc_annual');
    expect(storePackageId('bandleader', 'month')).toBe('bandleader_monthly');
    expect(storePackageId('bandleader', 'year')).toBe('bandleader_annual');
  });

  it('the offering is the one the server chose, never the other', () => {
    expect(pickPackage(offerings, offer({}), 'month')?.product).toBe('$rc_monthly');
    expect(pickPackage(offerings, offer({ offering: 'founder' }), 'year')?.product).toBe('$rc_annual:founder');
    expect(pickPackage(offerings, offer({ plan: 'bandleader', offering: 'founder' }), 'month')?.product).toBe('bandleader_monthly:founder');
    expect(pickPackage({ all: { default: offerings.all.default } }, offer({ offering: 'founder' }), 'month')).toBeNull();
    expect(pickPackage(null, offer({}), 'month')).toBeNull();
  });

  it('on iOS an account that already pays through the App Store changes its plan in Manage subscription', () => {
    expect(isOurSubscription('bw_pro_monthly')).toBe(true);
    expect(isOurSubscription('bw_bandleader_founder_annual:p1m')).toBe(true);
    expect(isOurSubscription('other_app_monthly')).toBe(false);
    expect(appleHasOne('apple', ['bw_pro_monthly'])).toBe(true);
    expect(appleHasOne('apple', [])).toBe(false);
    expect(appleHasOne('google', ['bw_pro_monthly'])).toBe(false);
  });

  it('what the store says, in words; cancelling is not an error', () => {
    expect(storeOutcome({ code: '1', userCancelled: true })).toEqual({ status: 'cancelled' });
    expect(storeOutcome({ code: '20' })).toEqual({ status: 'pending' });
    // "Use Manage subscription": the screen must offer it right there (TestFlight 12-07, a dead end on a free band).
    expect(storeOutcome({ code: 'apple_has_one' })).toEqual({ status: 'error', error: 'This account already has an App Store subscription. Use Manage subscription to change it.', manage: true });
    expect(storeOutcome({ code: '6' })).toEqual({ status: 'error', error: 'This account already pays for this plan. Use Manage subscription to change it.', manage: true });
    expect(storeOutcome({ code: 'unavailable' })).toEqual({ status: 'error', error: 'This plan is not available in the store yet.' });
    expect(storeOutcome(new Error('x'))).toEqual({ status: 'error', error: 'Could not complete the purchase. Try again.' });
  });
});

describe('store prices (L7b): the store writes the price, never the app', () => {
  it('reads the price strings of the offered packages', () => {
    const withPrice = { all: { founder: { availablePackages: [{ identifier: '$rc_monthly', product: { priceString: '€8,99' } }, { identifier: '$rc_annual', product: {} }] } } };
    expect(storePriceStrings(withPrice, offer({ offering: 'founder' }))).toEqual({ month: '€8,99' });
    expect(storePriceStrings(withPrice, offer({}))).toEqual({});
  });
});
