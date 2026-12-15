import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.fn();
const from = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a), from: (t: string) => from(t) } }));
const setActiveCurrency = vi.fn();
vi.mock('@/lib/currency', async (orig) => ({
  ...(await orig<typeof import('@/lib/currency')>()),
  setActiveCurrency: (...a: unknown[]) => setActiveCurrency(...a),
}));

import { BAND_PRIVATE_COLUMNS, BAND_PUBLIC_COLUMNS, getBandPrivate, withBandPrivate } from '../bandPrivate';
import { getBandPricing, isFallbackPricing } from '../pricing';

beforeEach(() => {
  rpc.mockReset();
  from.mockReset();
  setActiveCurrency.mockReset();
  localStorage.clear();
});

describe('band private data (077)', () => {
  it('the public column list has no banking, tax or pricing column', () => {
    const publicCols = BAND_PUBLIC_COLUMNS.split(',').map((c) => c.trim());
    for (const col of BAND_PRIVATE_COLUMNS) expect(publicCols).not.toContain(col);
    expect(publicCols).toContain('pricing_currency');
    expect(publicCols).toContain('home_base_address');
  });

  it('a member keeps only public fields, an admin gets the private ones', () => {
    const bands = [
      { id: 'mine', name: 'Admin band' },
      { id: 'theirs', name: 'Member band', bank_iban: 'IT00 LEAK' },
    ];
    const merged = withBandPrivate(bands, [{ band_id: 'mine', private: { bank_iban: 'IT60 X054', tax_vat_id: 'IT123' } }]);
    expect(merged[0]).toMatchObject({ name: 'Admin band', bank_iban: 'IT60 X054', tax_vat_id: 'IT123' });
    expect(merged[1]).toEqual({ id: 'theirs', name: 'Member band' });
  });

  it('asks the RPC once per distinct band', async () => {
    rpc.mockResolvedValue({ data: [{ band_id: 'b1', private: { bank_iban: 'IT60' } }], error: null });
    const { data } = await getBandPrivate(['b1', 'b1', '']);
    expect(rpc).toHaveBeenCalledWith('bw_band_private', { p_band_ids: ['b1'] });
    expect(data).toEqual([{ band_id: 'b1', private: { bank_iban: 'IT60' } }]);
    expect(from).not.toHaveBeenCalled();
  });

  it('falls back to the columns while the database is before 077', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    const inFn = vi.fn().mockResolvedValue({ data: [{ id: 'b1', bank_iban: 'IT60' }], error: null });
    from.mockReturnValue({ select: vi.fn().mockReturnValue({ in: inFn }) });
    const { data } = await getBandPrivate(['b1']);
    expect(from).toHaveBeenCalledWith('bands');
    expect(data).toEqual([{ band_id: 'b1', private: { bank_iban: 'IT60' } }]);
  });
});

describe('getBandPricing (077)', () => {
  it('an admin gets the pricing settings and the band currency', async () => {
    rpc.mockResolvedValue({
      data: [{ band_id: 'b1', private: { pricing_settings: { band_id: 'b1', currency: 'USD', bank_iban: 'US-ACC' } } }],
      error: null,
    });
    const settings = await getBandPricing('b1');
    expect(settings.currency).toBe('USD');
    expect(settings.bank_iban).toBe('US-ACC');
    expect(setActiveCurrency).toHaveBeenCalledWith('USD', 'b1');
    expect(from).not.toHaveBeenCalled();
  });

  it('a member gets no bank details, keeps the currency and loses any old cached copy', async () => {
    localStorage.setItem('bandwith_pricing_settings_b1', JSON.stringify({ band_id: 'b1', currency: 'USD', bank_iban: 'US-ACC' }));
    rpc.mockResolvedValue({ data: [], error: null });
    const settings = await getBandPricing('b1');
    expect(settings.bank_iban || '').toBe('');
    expect(setActiveCurrency).not.toHaveBeenCalled();
    expect(localStorage.getItem('bandwith_pricing_settings_b1')).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });
});

// 12-14 (Codex): offline with nothing cached, getBandPricing answers the app's
// defaults; the quote must know they are not the band's list. Marked per answer.
describe('isFallbackPricing', () => {
  it('offline with nothing cached: the defaults are a fallback', async () => {
    rpc.mockRejectedValue(new Error('Failed to fetch'));
    expect(isFallbackPricing(await getBandPricing('b1'))).toBe(true);
  });

  it('offline with the band cached: the cached list is the band’s', async () => {
    localStorage.setItem('bandwith_pricing_settings_b1', JSON.stringify({ band_id: 'b1', currency: 'USD', country: 'US' }));
    rpc.mockRejectedValue(new Error('Failed to fetch'));
    const settings = await getBandPricing('b1');
    expect(settings.country).toBe('US');
    expect(isFallbackPricing(settings)).toBe(false);
  });

  it('an admin whose band never set its pricing: the defaults are the band’s own', async () => {
    rpc.mockResolvedValue({ data: [{ band_id: 'b1', private: { pricing_settings: null } }], error: null });
    expect(isFallbackPricing(await getBandPricing('b1'))).toBe(false);
  });

  it('two loads in flight never mark each other (Codex on #593)', async () => {
    let answer!: (v: unknown) => void;
    rpc.mockRejectedValueOnce(new Error('Failed to fetch'));
    rpc.mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }));
    const first = getBandPricing('b1'); // offline, nothing cached yet
    const second = getBandPricing('b1'); // reaches the database
    const firstAnswer = await first;
    answer({ data: [{ band_id: 'b1', private: { pricing_settings: { band_id: 'b1', currency: 'USD', country: 'US' } } }], error: null });
    const secondAnswer = await second;
    expect(isFallbackPricing(firstAnswer)).toBe(true);
    expect(isFallbackPricing(secondAnswer)).toBe(false);
    expect(secondAnswer.country).toBe('US');
  });

  it('a full storage keeps the band’s settings, not the defaults (Codex on #593)', async () => {
    rpc.mockResolvedValue({ data: [{ band_id: 'b1', private: { pricing_settings: { band_id: 'b1', currency: 'USD', country: 'US', custom_services: [] } } }], error: null });
    const setItem = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    try {
      const settings = await getBandPricing('b1');
      expect(setItem).toHaveBeenCalled();
      expect(settings.country).toBe('US');
      expect(settings.custom_services).toEqual([]);
      expect(isFallbackPricing(settings)).toBe(false);
    } finally {
      setItem.mockRestore();
    }
  });
});
