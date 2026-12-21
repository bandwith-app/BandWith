// Pricing › the "Live sample quote" strip (12-15): it read "Incl. 0% VAT $1,050"
// for a Brooklyn band. The tax word follows the band's country (sales tax in the
// US, VAT elsewhere), a neutral "Tax" when no country is known, and a band
// charging no tax just shows its total.
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';

const answer = vi.hoisted(() => ({ settings: {} as Record<string, unknown> }));

vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ isAdmin: true, selectedBand: { id: 'band-1', name: 'Velvet Static' }, refreshBands: vi.fn() }),
}));
vi.mock('@/lib/services/bands', () => ({ updateBand: vi.fn(async () => ({})), getBandBrandingDetails: vi.fn(async () => ({ data: null, error: null })) }));
vi.mock('@/lib/services/pricing', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/services/pricing')>();
  return {
    ...real,
    getBandPricing: vi.fn(async () => ({ ...real.DEFAULT_BAND_PRICING, band_id: 'band-1', ...answer.settings })),
    saveBandPricing: vi.fn(async (s: Record<string, unknown>) => s),
  };
});

import { BandPricingModal } from '../BandPricingModal';

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo'];
});
afterEach(cleanup);

const strip = async (settings: Record<string, unknown>, expected: RegExp) => {
  answer.settings = settings;
  render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
  const label = await screen.findByText('Live sample quote');
  const box = label.closest('.bg-surface-inverse') as HTMLElement;
  await waitFor(() => expect(box.textContent).toMatch(expected));
  return box.textContent || '';
};

describe('Pricing › live sample quote: the tax word', () => {
  it('a US band charging no tax shows its total, no VAT', async () => {
    const text = await strip({ country: 'US', currency: 'USD', default_vat_rate: 0 }, /Total \$/);
    expect(text).not.toMatch(/VAT/);
  });

  it('a US band with a rate says sales tax', async () => {
    const text = await strip({ country: 'US', currency: 'USD', default_vat_rate: 8.875 }, /Incl\. Sales tax 8\.875%/);
    expect(text).not.toMatch(/VAT/);
  });

  it('a dollar band with no country is read as a US one', async () => {
    const text = await strip({ country: undefined, currency: 'USD', default_vat_rate: 6 }, /Incl\. Sales tax 6%/);
    expect(text).not.toMatch(/VAT/);
  });

  it('an Italian band keeps VAT', async () => {
    await strip({ country: 'IT', currency: 'EUR', default_vat_rate: 22 }, /Incl\. VAT 22%/);
  });

  it('no country known: a neutral Tax', async () => {
    const text = await strip({ country: undefined, currency: 'EUR', default_vat_rate: 21 }, /Incl\. Tax 21%/);
    expect(text).not.toMatch(/VAT/);
  });
});
