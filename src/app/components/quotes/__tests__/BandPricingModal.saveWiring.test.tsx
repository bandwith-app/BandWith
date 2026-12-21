// Review of urgent 130 (12-20): Save sends only what was changed in the sheet, over the
// band's prices read again (saveBandPricingChanges). The logo and home base the sheet
// shows from the band's details are not changes: they could overwrite another device's.
// When the prices can't be read at Save: "Couldn't load your prices.", Try again, the
// edits stay. A later read that only finds this device's copy keeps what is on screen.
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

type Answer = Record<string, unknown> & { cached?: boolean };
const h = vi.hoisted(() => ({
  answers: [] as Answer[],
  band: { id: 'band-1', name: 'Velvet Static', logo_url: 'https://cdn.example.com/vs.png', home_base_address: '48 Ingraham St, Brooklyn, NY' } as Record<string, unknown>,
  saveFails: 0,
}));
const pricing = vi.hoisted(() => {
  class PricesNotReadError extends Error {}
  return { PricesNotReadError };
});
const saveBandPricingChanges = vi.hoisted(() => vi.fn());

vi.mock('@/app/components/ui/VenueAutocomplete', () => ({
  VenueAutocomplete: ({ value }: { value?: string }) => <input aria-label="Home base (test)" readOnly value={value ?? ''} />,
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ isAdmin: true, selectedBand: h.band, refreshBands: vi.fn(async () => {}) }),
}));
vi.mock('@/lib/services/bands', () => ({ updateBand: vi.fn(async () => ({})) }));
vi.mock('@/lib/services/pricing', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/services/pricing')>();
  return {
    ...real,
    getBandPricing: vi.fn(async (bandId: string) => ({ ...real.DEFAULT_BAND_PRICING, band_id: bandId, ...(h.answers.shift() ?? {}) })),
    isFallbackPricing: () => false,
    isCachedPricing: (s: Answer) => !!s.cached,
    PricesNotReadError: pricing.PricesNotReadError,
    saveBandPricingChanges,
  };
});

import { BandPricingModal } from '../BandPricingModal';
import { DEFAULT_BAND_PRICING } from '@/lib/services/pricing';

// The band's prices as read: no logo or home base of their own (the sheet shows the band's).
const BAND = { currency: 'USD', country: 'US', base_musician_rate: 333, band_logo_url: '', band_origin_address: '' };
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

const openWithFee = async () => {
  h.answers.push(BAND);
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
    await openWithFee();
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

  it('after Save the home base still shows the band\'s', async () => {
    h.band = { ...h.band, logo_url: null };
    h.answers.push(BAND);
    // The fresh read at Save has none either, and this time the fill can't apply (as if cleared).
    saveBandPricingChanges.mockImplementationOnce(async (bandId: string, changes: Record<string, unknown>) => ({
      ...DEFAULT_BAND_PRICING, ...BAND, band_id: bandId, ...changes,
    }));
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="production" />);
    const home = () => screen.getByLabelText('Home base (test)') as HTMLInputElement;
    await waitFor(() => expect(home().value).toBe('48 Ingraham St, Brooklyn, NY'));
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    await screen.findByRole('button', { name: /^saved$/i });
    expect(home().value).toBe('48 Ingraham St, Brooklyn, NY');
  });
});
