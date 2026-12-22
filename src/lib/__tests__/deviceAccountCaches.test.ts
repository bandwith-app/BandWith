import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// What an account leaves on the device, or in memory, when its answer comes
// after it signed out: nothing, in every place that keeps answers.
const A = '6f1c2a4e-1111-4a5b-9c3d-aaaaaaaaaaaa';
const B = '6f1c2a4e-2222-4a5b-9c3d-bbbbbbbbbbbb';
const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), from: vi.fn() } }));

import { setDeviceAccount, __resetDeviceAccount } from '../deviceAccount';
import { getCacheKey, getOfflineItem, setOfflineItem } from '../offline/storage';
import { getBandPricing, isCachedPricing, isFallbackPricing } from '../services/pricing';
import { fetchBandFreeSlots } from '../bandAvailability';

const later = () => {
  let answer: (v: unknown) => void = () => {};
  rpc.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
  return (v: unknown) => answer(v);
};
const priced = { data: [{ band_id: 'b1', private: { pricing_settings: { currency: 'USD', iban: 'IT60 A' } } }], error: null };
const offline = { data: null, error: { message: 'Failed to fetch' } };
const pricingCopies = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '').filter((k) => k.startsWith('bandwith_pricing_settings_'));

beforeEach(() => {
  localStorage.clear();
  rpc.mockReset();
  __resetDeviceAccount();
  setDeviceAccount(A);
});
afterEach(() => __resetDeviceAccount());

describe('the bw: cache', () => {
  const key = getCacheKey(A, 'b1', 'songs_{}');
  it('keeps the signed-in account’s rows', async () => {
    expect(await setOfflineItem(key, ['song'])).toBe(true);
    expect(await getOfflineItem(key)).toEqual(['song']);
  });
  it('takes no rows of an account that signed out, or that another one replaced', async () => {
    setDeviceAccount(null);
    expect(await setOfflineItem(key, ['song'])).toBe(false);
    setDeviceAccount(B);
    expect(await setOfflineItem(key, ['song'])).toBe(false);
    expect(await getOfflineItem(key)).toBeNull();
    expect(await setOfflineItem(getCacheKey(B, 'b1', 'songs_{}'), ['mine'])).toBe(true);
  });
  it('a write waiting its turn when A signs out is not made', async () => {
    const write = setOfflineItem(key, ['song']);
    setDeviceAccount(null);
    expect(await write).toBe(false);
    expect(await getOfflineItem(key)).toBeNull();
  });
  it('keeps nothing for "no account" once the account is known (the next person would read it)', async () => {
    expect(await setOfflineItem(getCacheKey(undefined, 'b1', 'songs_{}'), ['song'])).toBe(false);
  });
  it('unsent changes of an account that signed out are still put back', async () => {
    setDeviceAccount(null);
    expect(await setOfflineItem(`bw:offline_queue:${A}`, [{ id: 'm1' }])).toBe(true);
  });
  it('before the account is known, as before', async () => {
    __resetDeviceAccount();
    expect(await setOfflineItem(key, ['song'])).toBe(true);
  });
});

describe('the band’s price list and bank details kept on the device', () => {
  it('are gone after A signs out: a bandmate with no signal doesn’t get them', async () => {
    rpc.mockResolvedValueOnce(priced);
    await getBandPricing('b1');
    expect(pricingCopies()).toHaveLength(1);
    setDeviceAccount(null);
    expect(pricingCopies()).toEqual([]);
    setDeviceAccount(B);
    rpc.mockResolvedValueOnce(offline);
    expect(isFallbackPricing(await getBandPricing('b1'))).toBe(true);
  });
  it('answered after A signed out: not kept, not given', async () => {
    const answer = later();
    const asked = getBandPricing('b1');
    setDeviceAccount(B);
    answer(priced);
    expect(JSON.stringify(await asked)).not.toContain('IT60 A');
    expect(pricingCopies()).toEqual([]);
  });
  it('the same account keeps them for the next launch with no signal', async () => {
    rpc.mockResolvedValueOnce(priced);
    await getBandPricing('b1');
    // The app starts again: the account is known a moment later.
    __resetDeviceAccount();
    setDeviceAccount(A);
    rpc.mockResolvedValueOnce(offline);
    expect(isCachedPricing(await getBandPricing('b1'))).toBe(true);
  });
  it('a copy left by somebody else (an older version kept it at sign-out) goes at the next launch', async () => {
    rpc.mockResolvedValueOnce(priced);
    await getBandPricing('b1');
    __resetDeviceAccount();
    setDeviceAccount(B);
    expect(pricingCopies()).toEqual([]);
  });
});

describe('free days counted for a band', () => {
  const q = { bandId: 'b1', from: '2026-12-01', to: '2026-12-31' };
  const rows = { data: [{ day: '2026-12-05', free_count: 1, total_count: 5 }], error: null };
  it('are asked again for another account, also when the answer was on its way', async () => {
    const answer = later();
    const asked = fetchBandFreeSlots(q);
    setDeviceAccount(B);
    answer(rows);
    await asked.catch(() => undefined);
    rpc.mockResolvedValueOnce({ data: [], error: null });
    expect(await fetchBandFreeSlots(q)).toEqual([]);
  });
});
