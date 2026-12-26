// Review of urgent 130 (12-20): Save sends only what was changed in the sheet, over the
// band's prices read again (saveBandPricingChanges). The logo and home base the sheet
// shows from the band's details are not changes: they could overwrite another device's.
// When the prices can't be read at Save: "Couldn't load your prices.", Try again, the
// edits stay. A later read that only finds this device's copy keeps what is on screen.
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

type Answer = Record<string, unknown> & { cached?: boolean; neverSaved?: boolean };
const h = vi.hoisted(() => ({
  answers: [] as Answer[],
  band: { id: 'band-1', name: 'Velvet Static', logo_url: 'https://cdn.example.com/vs.png', home_base_address: '48 Ingraham St, Brooklyn, NY' } as Record<string, unknown>,
  saveFails: 0,
  // The band's row as read again at Save (another device may have changed it meanwhile).
  bandRow: null as Record<string, unknown> | null,
}));
const pricing = vi.hoisted(() => {
  class PricesNotReadError extends Error {}
  return { PricesNotReadError };
});
const saveBandPricingChanges = vi.hoisted(() => vi.fn());
const updateBand = vi.hoisted(() => vi.fn(async (_bandId: string, _updates: Record<string, unknown>) => ({ data: null, error: null })));

vi.mock('@/app/components/ui/VenueAutocomplete', () => ({
  VenueAutocomplete: ({ value, onChange, placeholder }: { value?: string; onChange?: (v: string) => void; placeholder?: string }) => (
    <input aria-label="Home base (test)" value={value ?? ''} placeholder={placeholder} onChange={(e) => onChange?.(e.target.value)} />
  ),
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ isAdmin: true, selectedBand: h.band, refreshBands: vi.fn(async () => {}) }),
}));
vi.mock('@/lib/services/bands', () => ({
  updateBand,
  getBandBrandingDetails: vi.fn(async () => {
    const row = h.bandRow ?? h.band;
    return { data: { logo_url: row.logo_url ?? null, home_base_address: row.home_base_address ?? null }, error: null };
  }),
}));
vi.mock('@/lib/services/pricing', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/services/pricing')>();
  return {
    ...real,
    getBandPricing: vi.fn(async (bandId: string) => ({ ...real.DEFAULT_BAND_PRICING, band_id: bandId, ...(h.answers.shift() ?? {}) })),
    isFallbackPricing: () => false,
    isCachedPricing: (s: Answer) => !!s.cached,
    isNeverSavedPricing: (s: Answer) => !!s.neverSaved,
    ratesNeverSet: (s: Answer) => !!s.neverSaved || real.ratesNeverSet(s as never),
    PricesNotReadError: pricing.PricesNotReadError,
    saveBandPricingChanges,
  };
});

import { BandPricingModal } from '../BandPricingModal';
import { DEFAULT_BAND_PRICING } from '@/lib/services/pricing';

// The band's prices as read: no logo or home base of their own (the sheet shows the band's).
const BAND = { currency: 'USD', country: 'US', base_musician_rate: 333, band_logo_url: '', band_origin_address: '' };
// The same, before the band's price list was ever saved (first setup).
const FIRST = { ...BAND, neverSaved: true };
// The fee field keeps its older twin in step (core_member_rate): one change on screen.
const RATE = { base_musician_rate: 400, core_member_rate: 400 };
const fee = () => screen.queryByRole('spinbutton', { name: /^Default fee per musician/ }) as HTMLInputElement | null;
const saveButton = () => screen.getByRole('button', { name: /^(save changes|try again|saved)$/i });

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo'];
});
beforeEach(() => {
  h.answers = [];
  h.band = { id: 'band-1', name: 'Velvet Static', logo_url: 'https://cdn.example.com/vs.png', home_base_address: '48 Ingraham St, Brooklyn, NY' };
  h.saveFails = 0;
  h.bandRow = null;
  updateBand.mockClear();
  saveBandPricingChanges.mockReset();
  saveBandPricingChanges.mockImplementation(
    async (bandId: string, changes: Record<string, unknown>, opts?: { fillIfEmpty?: Record<string, unknown> }) => {
      if (h.saveFails > 0) {
        h.saveFails -= 1;
        throw new pricing.PricesNotReadError();
      }
      // As in pricing.ts: the fresh read here (BAND) has no logo or home base of its own.
      return { ...DEFAULT_BAND_PRICING, ...BAND, ...(opts?.fillIfEmpty ?? {}), band_id: bandId, ...changes };
    },
  );
});
afterEach(cleanup);

const openWithFee = async (answer: Answer = BAND) => {
  h.answers.push(answer);
  const view = render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
  await waitFor(() => expect(fee()?.value).toBe('333'));
  fireEvent.change(fee()!, { target: { value: '400' } });
  return view;
};

describe('Pricing › Save', () => {
  it('one rate changed: only that key is sent, not the logo or home base shown from the band', async () => {
    await openWithFee();
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    expect(saveBandPricingChanges.mock.calls[0].slice(0, 2)).toEqual(['band-1', RATE]);
  });

  // Dec 22: saved with the rates in front of the admin, they are the band's; saved from another
  // tab (terms, brand), rates nobody looked at stay nobody's.
  it('says whether the rates were on the screen', async () => {
    h.answers.push(FIRST);
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    await waitFor(() => expect(fee()?.value).toBe('333'));
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    expect(saveBandPricingChanges.mock.calls[0][2]).toMatchObject({ ratesShown: true });
    cleanup();
    h.answers.push(FIRST);
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="production" />);
    await waitFor(() => expect(saveButton().hasAttribute('disabled')).toBe(false));
    expect(fee()).toBeNull();
    fireEvent.change(screen.getAllByRole('spinbutton')[0], { target: { value: '77' } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(2));
    expect(saveBandPricingChanges.mock.calls[1][2]).toMatchObject({ ratesShown: false });
  });

  // Review, Dec 22: a new band's logo was saved in euros, then the currency became dollars: 21% stayed.
  it.each([
    ['nobody set the rates: the tax goes with the currency', { rates_set: false }, 0],
    ['nothing saved yet: the tax goes with the currency', { neverSaved: true }, 0],
    ['nobody set the rates, but the tax was: it stays', { rates_set: false, default_vat_rate: 10 }, 10],
    ['a band with its own rates keeps its tax', { base_musician_rate: 333 }, 21],
    ['a country was picked: its tax stays', { rates_set: false, country: 'ES' }, 21],
  ])('the currency changed: %s', async (_name, over, tax) => {
    h.answers.push({ currency: 'EUR', default_vat_rate: 21, ...over });
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="commercial" />);
    await waitFor(() => expect(saveButton().hasAttribute('disabled')).toBe(false));
    fireEvent.click(screen.getByRole('radio', { name: /^USD/ }));
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    const changes = saveBandPricingChanges.mock.calls[0][1];
    expect(changes.currency).toBe('USD');
    expect({ default_vat_rate: 21, ...over, ...changes }.default_vat_rate).toBe(tax);
  });

  it('the prices can\'t be read at Save: the alert and Try again, the edit stays; Try again sends it again', async () => {
    h.saveFails = 1;
    await openWithFee();
    fireEvent.click(saveButton());
    expect((await screen.findByRole('alert')).textContent).toBe("Couldn't load your prices.");
    expect(saveButton().textContent).toMatch(/try again/i);
    expect(fee()?.value).toBe('400');
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(2));
    expect(saveBandPricingChanges.mock.calls[1].slice(0, 2)).toEqual(['band-1', RATE]);
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('a later read that only finds this device\'s copy keeps what is on screen', async () => {
    const view = await openWithFee();
    // The band's details change: the sheet reads the prices again and gets only the old copy here.
    h.answers.push({ ...BAND, base_musician_rate: 250, cached: true });
    h.band = { ...h.band, name: 'Velvet Static NYC' };
    view.rerender(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    await waitFor(() => expect(h.answers).toHaveLength(0));
    await new Promise((r) => setTimeout(r, 20));
    expect(fee()?.value).toBe('400');
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    expect(saveBandPricingChanges.mock.calls[0].slice(0, 2)).toEqual(['band-1', RATE]);
  });
});

describe('Pricing › the logo and home base shown from the band (review 3 of 130)', () => {
  it('first setup: the band\'s logo and home base go to the quotes, only where the price list still has none', async () => {
    await openWithFee(FIRST);
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    expect(saveBandPricingChanges.mock.calls[0][2]).toMatchObject({
      fillIfEmpty: { band_logo_url: 'https://cdn.example.com/vs.png', band_origin_address: '48 Ingraham St, Brooklyn, NY' },
    });
  });

  it('a price list with its own logo and home base: nothing to fill', async () => {
    h.answers.push({ ...BAND, band_logo_url: 'https://cdn.example.com/quotes.png', band_origin_address: '1 Main St, Hoboken, NJ' });
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    await waitFor(() => expect(fee()?.value).toBe('333'));
    fireEvent.change(fee()!, { target: { value: '400' } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    expect(saveBandPricingChanges.mock.calls[0][2]?.fillIfEmpty ?? {}).toEqual({});
  });

  it('a saved price list with no home base: the band\'s shows as a hint, never as a value, and is not sent', async () => {
    h.answers.push(BAND);
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="production" />);
    const home = () => screen.getByLabelText('Home base (test)') as HTMLInputElement;
    expect(await screen.findByText("Band's home base: 48 Ingraham St, Brooklyn, NY")).toBeTruthy();
    expect(home().value).toBe('');
    fireEvent.change(screen.getAllByRole('spinbutton')[0], { target: { value: '77' } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    expect(saveBandPricingChanges.mock.calls[0][2]?.fillIfEmpty ?? {}).toEqual({});
    await screen.findByRole('button', { name: /^saved$/i });
    expect(home().value).toBe('');
    expect(screen.getByText("Band's home base: 48 Ingraham St, Brooklyn, NY")).toBeTruthy();
  });
});

describe('Pricing › a value cleared on purpose (review 4 of 130)', () => {
  const home = () => screen.getByLabelText('Home base (test)') as HTMLInputElement;

  it('the home base cleared here stays empty after Save, and a later Save does not bring it back', async () => {
    h.answers.push(FIRST);
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="production" />);
    await waitFor(() => expect(home().value).toBe('48 Ingraham St, Brooklyn, NY'));
    fireEvent.change(home(), { target: { value: '' } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    expect(saveBandPricingChanges.mock.calls[0][2]?.fillIfEmpty ?? {}).not.toHaveProperty('band_origin_address');
    await screen.findByRole('button', { name: /^saved$/i });
    expect(home().value).toBe('');
    // Saved again (any other change): the cleared home base is not written back to the quotes.
    await waitFor(() => expect(saveButton().textContent).toMatch(/save changes/i), { timeout: 3000 });
    fireEvent.change(screen.getAllByRole('spinbutton')[0], { target: { value: '77' } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(2));
    expect(saveBandPricingChanges.mock.calls[1][1]).not.toHaveProperty('band_origin_address');
    expect(saveBandPricingChanges.mock.calls[1][2]?.fillIfEmpty ?? {}).not.toHaveProperty('band_origin_address');
  });

  it('another device removed the logo while the sheet was open: the old logo does not come back', async () => {
    await openWithFee(FIRST);
    h.bandRow = { ...h.band, logo_url: null };
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    const fill = saveBandPricingChanges.mock.calls[0][2]?.fillIfEmpty ?? {};
    expect(fill).not.toHaveProperty('band_logo_url');
    // The home base is still the band's: it still fills an empty price list.
    expect(fill).toMatchObject({ band_origin_address: '48 Ingraham St, Brooklyn, NY' });
  });

  it('a rate saved on a price list with its own starting point leaves the band\'s home base alone', async () => {
    h.answers.push({ ...BAND, band_origin_address: '1 Main St, Hoboken, NJ' });
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    await waitFor(() => expect(fee()?.value).toBe('333'));
    fireEvent.change(fee()!, { target: { value: '400' } });
    fireEvent.click(saveButton());
    await screen.findByRole('button', { name: /^saved$/i });
    for (const [, updates] of updateBand.mock.calls) expect(updates).not.toHaveProperty('home_base_address');
  });
});

describe('Pricing › cleared, then the sheet closed and opened again (review 5 of 130)', () => {
  const home = () => screen.getByLabelText('Home base (test)') as HTMLInputElement;

  it('clear, Save, close, reopen, Save a rate: the quotes\' home base stays empty', async () => {
    // The price list was saved before with a home base; it's cleared here.
    h.answers.push({ ...BAND, band_origin_address: '1 Main St, Hoboken, NJ' });
    const view = render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="production" />);
    await waitFor(() => expect(home().value).toBe('1 Main St, Hoboken, NJ'));
    fireEvent.change(home(), { target: { value: '' } });
    saveBandPricingChanges.mockImplementationOnce(async (bandId: string, changes: Record<string, unknown>) => ({
      ...DEFAULT_BAND_PRICING, ...BAND, band_id: bandId, ...changes,
    }));
    fireEvent.click(saveButton());
    await screen.findByRole('button', { name: /^saved$/i });
    expect(saveBandPricingChanges.mock.calls[0][1]).toMatchObject({ band_origin_address: '' });

    view.rerender(<BandPricingModal isOpen={false} onClose={() => {}} bandId="band-1" initialTab="rates" />);
    h.answers.push(BAND);
    view.rerender(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="rates" />);
    await waitFor(() => expect(fee()?.value).toBe('333'));
    fireEvent.change(fee()!, { target: { value: '400' } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(2));
    expect(saveBandPricingChanges.mock.calls[1][1]).toEqual(RATE);
    expect(saveBandPricingChanges.mock.calls[1][2]?.fillIfEmpty ?? {}).toEqual({});
  });
});
