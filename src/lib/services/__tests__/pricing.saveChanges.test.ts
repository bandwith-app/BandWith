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
import { changedPricingKeys, clearBandPricingIfUnchanged, getBandPricing, isCachedPricing, isFallbackPricing, hasBandRates, ratesNeverSet, normalizeBandPricingSettings, isNeverSavedPricing, saveBandCurrency, saveBandPricingChanges, PricesNotReadError } from '../pricing';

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

// Dec 22: a new band is written with its currency and nothing else.
describe('a band with a currency and no price list yet', () => {
  const onlyCurrency = () => rpc.mockResolvedValue({ data: [{ band_id: 'b1', private: { pricing_settings: { currency: 'USD' } } }], error: null });

  it('keeps its currency, and is still on its first setup, with no rates of its own', async () => {
    onlyCurrency();
    const s = await getBandPricing('b1');
    expect(s.currency).toBe('USD');
    expect(isNeverSavedPricing(s)).toBe(true);
    expect(hasBandRates(s)).toBe(false);
  });

  it('with no signal later: still its own currency, and still no rates', async () => {
    onlyCurrency();
    await getBandPricing('b1');
    rpc.mockRejectedValue(new Error('Failed to fetch'));
    const s = await getBandPricing('b1');
    expect(s.currency).toBe('USD');
    expect(hasBandRates(s)).toBe(false);
    expect(isFallbackPricing(s)).toBe(true);
  });

  it('a first price list taken back leaves the currency, never euros', async () => {
    server({ currency: 'USD', base_musician_rate: 400 });
    const written = await getBandPricing('b1');
    expect(await clearBandPricingIfUnchanged('b1', written, 'USD')).toBe(true);
    expect(update).toHaveBeenCalledWith({ pricing_settings: { currency: 'USD' } });
  });

  it('another currency on the first setup: only the currency is written', async () => {
    onlyCurrency();
    await saveBandCurrency('b1', 'GBP');
    expect(update).toHaveBeenCalledWith({ pricing_settings: { currency: 'GBP' } });
  });

  it('another currency on a band with a price list: the list stays', async () => {
    server({ currency: 'USD', base_musician_rate: 400 });
    await saveBandCurrency('b1', 'GBP');
    expect((update.mock.calls[0][0] as { pricing_settings: Record<string, unknown> }).pricing_settings).toMatchObject({ currency: 'GBP', base_musician_rate: 400 });
  });
});

describe('the tax a band that never saved its prices starts from', () => {
  const tax = async (currency: string | null) => {
    rpc.mockResolvedValue({ data: [{ band_id: 'b1', private: { pricing_settings: currency ? { currency } : null } }], error: null });
    return (await getBandPricing('b1')).default_vat_rate;
  };
  it('is its currency’s: none in dollars (a first quote in New York said 21%), 20 in pounds, 8.1 in francs', async () => {
    expect(await tax('USD')).toBe(0);
    expect(await tax('GBP')).toBe(20);
    expect(await tax('CHF')).toBe(8.1);
  });
  it('in euros, and with nothing saved at all: as before', async () => {
    expect(await tax('EUR')).toBe(21);
    expect(await tax(null)).toBe(21);
  });
});

describe('hasBandRates: the rates are the band’s, not the app’s', () => {
  it('a saved price list, also from this device’s copy: yes', async () => {
    server({ base_musician_rate: 250 });
    expect(hasBandRates(await getBandPricing('b1'))).toBe(true);
    rpc.mockRejectedValue(new Error('Failed to fetch'));
    expect(hasBandRates(await getBandPricing('b1'))).toBe(true);
  });

  it('nothing saved, nothing readable, or not an admin: no', async () => {
    neverSaved();
    expect(hasBandRates(await getBandPricing('b1'))).toBe(false);
    rpc.mockRejectedValue(new Error('Failed to fetch'));
    expect(hasBandRates(await getBandPricing('b1'))).toBe(false);
    rpc.mockResolvedValue({ data: [], error: null });
    expect(hasBandRates(await getBandPricing('b1'))).toBe(false);
  });
});

describe('something else saved on a band that never set its rates (review, Dec 22)', () => {
  const written = () => update.mock.calls[update.mock.calls.length - 1][0].pricing_settings;
  const save = async (changes: Parameters<typeof saveBandPricingChanges>[1], opts?: Parameters<typeof saveBandPricingChanges>[2]) => {
    rpc.mockResolvedValue({ data: [{ band_id: 'b1', private: { pricing_settings: { currency: 'USD' } } }], error: null });
    await saveBandPricingChanges('b1', changes, opts);
    server(written());
    return getBandPricing('b1');
  };

  it.each([
    ['its logo', { band_logo_url: 'logo.png' }],
    ['its home base', { band_origin_address: 'Brooklyn, NY' }],
    ['its bank details', { bank_name: 'Hudson Bank' }],
    ['another currency', { currency: 'GBP' }],
  ])('%s: the app’s 250 is still nobody’s rate', async (_what, changes) => {
    const s = await save(changes);
    expect(s).toMatchObject(changes);
    expect(hasBandRates(s)).toBe(false);
    expect(ratesNeverSet(s)).toBe(true);
  });

  it('a rate changed later, from here or from an older app: the band’s rates', async () => {
    await save({ band_logo_url: 'logo.png' });
    await saveBandPricingChanges('b1', { base_musician_rate: 400, core_member_rate: 400 });
    expect(hasBandRates(normalizeBandPricingSettings(written(), 'b1'))).toBe(true);
    // 1.0.36 writes the list back whole, the mark too.
    server({ ...written(), rates_set: false });
    expect(hasBandRates(await getBandPricing('b1'))).toBe(true);
  });

  it('saved with the rates on the screen: they are the band’s, $250 too', async () => {
    expect(hasBandRates(await save({ bank_name: 'Hudson Bank' }, { ratesShown: true }))).toBe(true);
  });

  it('a list saved before this version stays the band’s', async () => {
    server({ currency: 'USD', base_musician_rate: 250, core_member_rate: 250, session_musician_rate: 200 });
    await saveBandPricingChanges('b1', { bank_name: 'Hudson Bank' });
    expect(hasBandRates(normalizeBandPricingSettings(written(), 'b1'))).toBe(true);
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
