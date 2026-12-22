import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * Review of urgent 130 (12-20): a copy of the prices cached on this device counted as the
 * band's own when the read failed, and Save wrote that whole copy back, so bank details
 * changed on another device came back old. Now an answer from the cache is marked, and a
 * save re-reads the band's prices and applies only the keys the user changed.
 */
const rpc = vi.fn();
const update = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: () => ({
      update: (row: unknown) => {
        update(row);
        return { eq: () => ({ select: async () => ({ data: [{ id: 'b1' }], error: null }) }) };
      },
    }),
  },
}));
vi.mock('@/lib/currency', async (orig) => ({ ...(await orig<typeof import('@/lib/currency')>()), setActiveCurrency: vi.fn() }));

import { onBandPricingSaved } from '../pricingEvents';
import { changedPricingKeys, clearBandPricingIfUnchanged, getBandPricing, isCachedPricing, isFallbackPricing, isNeverSavedPricing, saveBandPricingChanges, PricesNotReadError } from '../pricing';

const KEY = 'bandwith_pricing_settings_b1';
// The band's row read, with no price list saved yet (first setup).
const neverSaved = () => rpc.mockResolvedValue({ data: [{ band_id: 'b1', private: { pricing_settings: null } }], error: null });
const server = (settings: Record<string, unknown>) =>
  rpc.mockResolvedValue({ data: [{ band_id: 'b1', private: { pricing_settings: { band_id: 'b1', ...settings } } }], error: null });

beforeEach(() => {
  rpc.mockReset();
  update.mockReset();
  localStorage.clear();
});

describe('isCachedPricing', () => {
  it('the read failed and this device has a copy: the copy is marked', async () => {
    localStorage.setItem(KEY, JSON.stringify({ band_id: 'b1', currency: 'USD', bank_account_number: 'OLD' }));
    rpc.mockRejectedValue(new Error('Failed to fetch'));
    const s = await getBandPricing('b1');
    expect(s.bank_account_number).toBe('OLD');
    expect(isCachedPricing(s)).toBe(true);
    expect(isFallbackPricing(s)).toBe(false);
  });

  it('the band’s prices read from the server are not', async () => {
    server({ currency: 'USD' });
    expect(isCachedPricing(await getBandPricing('b1'))).toBe(false);
  });
});

describe('isNeverSavedPricing', () => {
  it('the band\'s row has no price list yet: marked', async () => {
    neverSaved();
    expect(isNeverSavedPricing(await getBandPricing('b1'))).toBe(true);
  });

  it('no price list saved yet but an old copy on this device: the copy is dropped, the defaults are marked (review 6)', async () => {
    localStorage.setItem(KEY, JSON.stringify({ band_id: 'b1', currency: 'USD', bank_account_number: 'OLD' }));
    neverSaved();
    const s = await getBandPricing('b1');
    expect(isNeverSavedPricing(s)).toBe(true);
    expect(s.bank_account_number).not.toBe('OLD');
    expect(localStorage.getItem(KEY)).toBeNull();
    await saveBandPricingChanges('b1', { base_musician_rate: 400 });
    expect((update.mock.calls[0][0] as { pricing_settings: Record<string, unknown> }).pricing_settings.bank_account_number).not.toBe('OLD');
  });

  it('a saved price list, a failed read or this device\'s copy: not marked', async () => {
    server({ currency: 'USD' });
    expect(isNeverSavedPricing(await getBandPricing('b1'))).toBe(false);
    rpc.mockRejectedValue(new Error('Failed to fetch'));
    expect(isNeverSavedPricing(await getBandPricing('b1'))).toBe(false);
  });
});

describe('changedPricingKeys', () => {
  it('only the keys the user changed', () => {
    const base = { band_id: 'b1', currency: 'USD', base_musician_rate: 250, custom_services: [{ id: 'a' }] } as never;
    const edited = { band_id: 'b1', currency: 'USD', base_musician_rate: 400, custom_services: [{ id: 'a' }] } as never;
    expect(changedPricingKeys(base, edited)).toEqual({ base_musician_rate: 400 });
  });
});

describe('saveBandPricingChanges', () => {
  it('another device changed the bank account: one rate edited here keeps the new account', async () => {
    // This device opened Pricing on its old copy (the read failed then).
    localStorage.setItem(KEY, JSON.stringify({ band_id: 'b1', currency: 'USD', bank_account_number: 'OLD', base_musician_rate: 250 }));
    // At Save the band's prices are read again: the other device's account is there.
    server({ currency: 'USD', bank_account_number: 'NEW', base_musician_rate: 250 });
    const saved = await saveBandPricingChanges('b1', { base_musician_rate: 400 });
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0]).toMatchObject({ pricing_settings: { bank_account_number: 'NEW', base_musician_rate: 400 } });
    expect(saved).toMatchObject({ bank_account_number: 'NEW', base_musician_rate: 400 });
  });

  it('the read at Save fails: nothing is written', async () => {
    localStorage.setItem(KEY, JSON.stringify({ band_id: 'b1', currency: 'USD', bank_account_number: 'OLD' }));
    rpc.mockRejectedValue(new Error('Failed to fetch'));
    await expect(saveBandPricingChanges('b1', { base_musician_rate: 400 })).rejects.toBeInstanceOf(PricesNotReadError);
    expect(update).not.toHaveBeenCalled();
  });

  it('no copy here and no answer: nothing is written', async () => {
    rpc.mockRejectedValue(new Error('Failed to fetch'));
    await expect(saveBandPricingChanges('b1', { base_musician_rate: 400 })).rejects.toBeInstanceOf(PricesNotReadError);
    expect(update).not.toHaveBeenCalled();
  });

  it('hands over the prices as read before the write (to put keys back later)', async () => {
    server({ currency: 'USD', band_logo_url: 'https://cdn.example.com/quotes.png' });
    const onRead = vi.fn();
    await saveBandPricingChanges('b1', { band_logo_url: '' }, { onRead });
    expect(onRead).toHaveBeenCalledTimes(1);
    expect(onRead.mock.calls[0][0]).toMatchObject({ band_logo_url: 'https://cdn.example.com/quotes.png' });
    expect(update.mock.calls[0][0]).toMatchObject({ pricing_settings: { band_logo_url: '' } });
  });

  it('fillIfEmpty: written on a first setup (no price list saved yet)', async () => {
    neverSaved();
    await saveBandPricingChanges('b1', { base_musician_rate: 400 }, { fillIfEmpty: { band_logo_url: 'https://cdn.example.com/band.png' } });
    expect(update.mock.calls[0][0]).toMatchObject({ pricing_settings: { band_logo_url: 'https://cdn.example.com/band.png', base_musician_rate: 400 } });
  });

  it('fillIfEmpty: a saved price list with an empty logo or home base is never filled (cleared on purpose)', async () => {
    server({ currency: 'USD', band_logo_url: '', band_origin_address: '' });
    await saveBandPricingChanges('b1', { base_musician_rate: 400 }, {
      fillIfEmpty: { band_logo_url: 'https://cdn.example.com/band.png', band_origin_address: '48 Ingraham St, Brooklyn, NY' },
    });
    expect(update.mock.calls[0][0]).toMatchObject({ pricing_settings: { band_logo_url: '', band_origin_address: '' } });
  });

  it('fillIfEmpty: a value another device saved meanwhile is not overwritten', async () => {
    server({ currency: 'USD', band_logo_url: 'https://cdn.example.com/other-device.png', band_origin_address: '1 Main St, Hoboken, NJ' });
    await saveBandPricingChanges('b1', { base_musician_rate: 400 }, {
      fillIfEmpty: { band_logo_url: 'https://cdn.example.com/band.png', band_origin_address: '48 Ingraham St, Brooklyn, NY' },
    });
    expect(update.mock.calls[0][0]).toMatchObject({
      pricing_settings: { band_logo_url: 'https://cdn.example.com/other-device.png', band_origin_address: '1 Main St, Hoboken, NJ' },
    });
  });

  it('fillIfEmpty never beats a change made here', async () => {
    neverSaved();
    await saveBandPricingChanges('b1', { band_logo_url: 'https://cdn.example.com/new.png' }, { fillIfEmpty: { band_logo_url: 'https://cdn.example.com/band.png' } });
    expect(update.mock.calls[0][0]).toMatchObject({ pricing_settings: { band_logo_url: 'https://cdn.example.com/new.png' } });
  });
});

describe('clearBandPricingIfUnchanged (review 6: undo on a first setup)', () => {
  it('the list just written is still there: the row goes back to no price list', async () => {
    neverSaved();
    const written = await saveBandPricingChanges('b1', { band_logo_url: 'https://cdn.example.com/new.png' });
    update.mockClear();
    // Read back as written (the database may order keys differently).
    server(Object.fromEntries(Object.entries(written).reverse()));
    expect(await clearBandPricingIfUnchanged('b1', written)).toBe(true);
    expect(update).toHaveBeenCalledWith({ pricing_settings: null });
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('review 4 M3: clearing notifies the band’s readers (their cached price list is dropped)', async () => {
    neverSaved();
    const written = await saveBandPricingChanges('b1', { band_logo_url: 'https://cdn.example.com/new.png' });
    server(written as unknown as Record<string, unknown>);
    const seen: string[] = [];
    const off = onBandPricingSaved((id) => seen.push(id));
    try {
      expect(await clearBandPricingIfUnchanged('b1', written)).toBe(true);
    } finally {
      off();
    }
    expect(seen).toEqual(['b1']);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it('changed meanwhile (another device saved): left as it is', async () => {
    neverSaved();
    const written = await saveBandPricingChanges('b1', { band_logo_url: 'https://cdn.example.com/new.png' });
    update.mockClear();
    server({ ...written, base_musician_rate: 999 });
    expect(await clearBandPricingIfUnchanged('b1', written)).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });

  it('the read fails: nothing is written', async () => {
    rpc.mockRejectedValue(new Error('Failed to fetch'));
    expect(await clearBandPricingIfUnchanged('b1', { band_id: 'b1' } as never)).toBe(false);
    expect(update).not.toHaveBeenCalled();
  });
});
