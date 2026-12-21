// UX review 12-15: "Band settings" opened a sheet whose overline said
// "Universal quote engine", and its branding hints spoke of "A4 quote PDFs"
// (a US band's PDFs are Letter) and an "authorised" signer (UK spelling).
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ isAdmin: true, selectedBand: { id: 'band-1', name: 'Velvet Static' }, refreshBands: vi.fn() }),
}));
vi.mock('@/lib/services/bands', () => ({ updateBand: vi.fn(async () => ({})), getBandBrandingDetails: vi.fn(async () => ({ data: null, error: null })) }));
vi.mock('@/lib/services/pricing', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/services/pricing')>();
  return {
    ...real,
    getBandPricing: vi.fn(async () => ({ ...real.DEFAULT_BAND_PRICING, band_id: 'band-1', country: 'US', currency: 'USD' })),
    saveBandPricing: vi.fn(async (s: Record<string, unknown>) => s),
  };
});

import { BandPricingModal } from '../BandPricingModal';

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo'];
});
afterEach(cleanup);

describe('Pricing & services header and branding hints', () => {
  it('sits under "Band settings", the button that opens it, with no A4 and US spelling', async () => {
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    const title = await screen.findByRole('heading', { name: 'Pricing & services' });
    expect(title.previousElementSibling?.textContent).toBe('Band settings');
    expect(screen.queryByText(/universal quote engine/i)).toBeNull();
    const text = document.body.textContent || '';
    expect(text).not.toMatch(/A4/);
    expect(text).not.toMatch(/authorised/i);
  });
});
