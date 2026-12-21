// 12-20 #137: Pricing › Sets & add-ons. A service's description was written once, in
// "Add extra", and could not be changed (tapping the service did nothing). Now tapping
// a service opens it whole: name, description, price, unit and category, and Save
// saves the prices.
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react';

const h = vi.hoisted(() => ({ answers: [] as Record<string, unknown>[] }));
const saveBandPricingChanges = vi.hoisted(() => vi.fn());

vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ isAdmin: true, selectedBand: { id: 'band-1', name: 'Velvet Static' }, refreshBands: vi.fn(async () => {}) }),
}));
vi.mock('@/lib/services/bands', () => ({
  updateBand: vi.fn(async () => ({ data: null, error: null })),
  getBandBrandingDetails: vi.fn(async () => ({ data: { logo_url: null, home_base_address: null }, error: null })),
}));
vi.mock('@/lib/services/pricing', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/services/pricing')>();
  return {
    ...real,
    getBandPricing: vi.fn(async (bandId: string) => ({ ...real.DEFAULT_BAND_PRICING, band_id: bandId, ...(h.answers.shift() ?? {}) })),
    isFallbackPricing: () => false,
    isCachedPricing: () => false,
    isNeverSavedPricing: () => false,
    saveBandPricingChanges,
  };
});

import { BandPricingModal } from '../BandPricingModal';
import { DEFAULT_BAND_PRICING } from '@/lib/services/pricing';

const COCKTAIL = { id: 'srv-cocktail', name: 'Cocktail set', description: '45 min, acoustic', category: 'performance', price: 300, unit: 'flat', is_active: true };
const PRICES = { currency: 'USD', country: 'US', custom_services: [COCKTAIL] };

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo'];
});
afterEach(() => {
  cleanup();
  saveBandPricingChanges.mockReset();
});

describe('Pricing › Sets & add-ons: a service opens whole (#137)', () => {
  it('tapping a service edits its description too, and Save saves it', async () => {
    saveBandPricingChanges.mockImplementation(async (bandId: string, changes: Record<string, unknown>) => ({
      ...DEFAULT_BAND_PRICING, ...PRICES, band_id: bandId, ...changes,
    }));
    h.answers.push(PRICES);
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="services" />);
    const open = await screen.findByTestId('pricing-service-open');
    expect(open.textContent).toContain('Cocktail set');
    expect(open.textContent).toContain('45 min, acoustic');
    fireEvent.click(open);

    const sheet = await screen.findByRole('dialog', { name: 'Edit service' });
    const description = within(sheet).getByLabelText('Description') as HTMLInputElement;
    expect(description.value).toBe('45 min, acoustic');
    expect((within(sheet).getByLabelText('Service name') as HTMLInputElement).value).toBe('Cocktail set');
    fireEvent.change(description, { target: { value: '60 min, acoustic duo' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    const changes = saveBandPricingChanges.mock.calls[0][1] as { custom_services: typeof COCKTAIL[] };
    expect(changes.custom_services).toEqual([{ ...COCKTAIL, description: '60 min, acoustic duo' }]);
    await waitFor(() => expect(screen.getByTestId('pricing-service-open').textContent).toContain('60 min, acoustic duo'));
  });

  it('name, price, unit and category change in the same sheet', async () => {
    saveBandPricingChanges.mockImplementation(async (bandId: string, changes: Record<string, unknown>) => ({
      ...DEFAULT_BAND_PRICING, ...PRICES, band_id: bandId, ...changes,
    }));
    h.answers.push(PRICES);
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="services" />);
    fireEvent.click(await screen.findByTestId('pricing-service-open'));
    const sheet = await screen.findByRole('dialog', { name: 'Edit service' });
    fireEvent.change(within(sheet).getByLabelText('Service name'), { target: { value: 'Cocktail hour set' } });
    fireEvent.change(within(sheet).getByLabelText('Price'), { target: { value: '350' } });
    fireEvent.change(within(sheet).getByLabelText('Unit'), { target: { value: 'per_hour' } });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    const changes = saveBandPricingChanges.mock.calls[0][1] as { custom_services: typeof COCKTAIL[] };
    expect(changes.custom_services[0]).toMatchObject({ name: 'Cocktail hour set', price: 350, unit: 'per_hour', description: '45 min, acoustic' });
  });
});
