import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

/**
 * Dec 23: a buy button never works without its price, so the prices must come
 * back by themselves after one failure, and on "Try again" after two.
 */
const h = vi.hoisted(() => ({ asks: 0, answers: [] as unknown[] }));
vi.mock('@revenuecat/purchases-capacitor', () => ({
  Purchases: {
    isConfigured: async () => ({ isConfigured: true }),
    logIn: async () => ({}),
    getOfferings: () => {
      const a = h.answers[Math.min(h.asks++, h.answers.length - 1)];
      return a === 'never' ? new Promise(() => {}) : a instanceof Error ? Promise.reject(a) : Promise.resolve(a);
    },
  },
}));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false, supabase: { auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) } } }));

import { useStorePrices } from '../storePurchase';
import type { CheckoutOffer } from '../checkout';

const PRO: readonly CheckoutOffer[] = [{ ok: true, reason: null, plan: 'pro', offering: 'standard', sandbox: false }];
const month = { identifier: '$rc_monthly', product: { priceString: '$1.00' } };
const year = { identifier: '$rc_annual', product: { priceString: '$10.00' } };
const store = (...availablePackages: unknown[]) => ({ all: { default: { availablePackages } } });
const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('VITE_REVENUECAT_IOS_KEY', 'appl_test');
  h.asks = 0;
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe('useStorePrices', () => {
  it('loading from the first render, then the prices, asked once', async () => {
    h.answers = [store(month, year)];
    const { result } = renderHook(() => useStorePrices('apple', PRO));
    expect(result.current).toMatchObject({ loading: true, prices: {} });
    await wait(50);
    expect(result.current).toMatchObject({ loading: false, prices: { pro: { month: '$1.00', year: '$10.00' } } });
    await wait(5000);
    expect(h.asks).toBe(1);
  });

  it('fails once: still loading, then the prices by themselves', async () => {
    h.answers = [new Error('offline'), store(month, year)];
    const { result } = renderHook(() => useStorePrices('apple', PRO));
    await wait(50);
    expect(result.current.loading).toBe(true);
    await wait(2000);
    expect(result.current).toMatchObject({ loading: false, prices: { pro: { month: '$1.00', year: '$10.00' } } });
  });

  it('fails twice: stops there, and retry asks again', async () => {
    h.answers = [new Error('offline'), new Error('offline'), store(month, year)];
    const { result } = renderHook(() => useStorePrices('apple', PRO));
    await wait(3000);
    expect(result.current).toMatchObject({ loading: false, prices: { pro: null } });
    expect(h.asks).toBe(2);
    act(() => result.current.retry());
    expect(result.current.loading).toBe(true);
    await wait(50);
    expect(result.current.prices).toEqual({ pro: { month: '$1.00', year: '$10.00' } });
  });

  it('a product missing, then no answer: what the store said first stays', async () => {
    h.answers = [store(month), new Error('offline')];
    const { result } = renderHook(() => useStorePrices('apple', PRO));
    await wait(3000);
    expect(result.current).toMatchObject({ loading: false, prices: { pro: { month: '$1.00' } } });
  });

  it('the offers go and come back: asked again, never the old failure first', async () => {
    h.answers = [new Error('offline'), new Error('offline'), store(month, year)];
    const { result, rerender } = renderHook(({ offers }) => useStorePrices('apple', offers), { initialProps: { offers: PRO } });
    await wait(3000);
    expect(result.current.prices).toEqual({ pro: null });
    rerender({ offers: [] });
    rerender({ offers: PRO });
    expect(result.current).toMatchObject({ loading: true, prices: {} });
    await wait(50);
    expect(result.current.prices).toEqual({ pro: { month: '$1.00', year: '$10.00' } });
  });

  it('a store that never answers does not load for ever', async () => {
    h.answers = ['never'];
    const { result } = renderHook(() => useStorePrices('apple', PRO));
    await wait(25_000);
    expect(result.current).toMatchObject({ loading: false, prices: { pro: null } });
  });
});
