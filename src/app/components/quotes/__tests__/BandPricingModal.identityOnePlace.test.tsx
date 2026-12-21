// Owner 12-15 (ux-band L4): the band's name, tagline and logo could be edited
// in two places, Band settings › Branding and the band card in the account
// hub, and the two could disagree. Now they are edited only on the band card:
// Branding shows them read-only with "Edit band details", and saving the
// pricing sheet never writes them to the band. (Replaces the 12-06 "Remove
// logo" test: removing the logo now happens on the band card, which already
// takes it off the band and off the quotes.)
// L2, same sheet: plain words instead of "Formation", "Band fund / agency
// markup" and raw coordinates.
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const updateBand = vi.hoisted(() => vi.fn(async (_id: string, _u: Record<string, unknown>) => ({})));

vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({
    isAdmin: true,
    selectedBand: {
      id: 'band-1',
      name: 'The Hudson Line',
      description: 'Soul & funk from Brooklyn',
      logo_url: 'https://cdn.example.com/hudson.png',
    },
    refreshBands: vi.fn(),
  }),
}));
vi.mock('@/lib/services/bands', () => ({ updateBand, getBandBrandingDetails: vi.fn(async () => ({ data: null, error: null })) }));
vi.mock('@/lib/services/pricing', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/services/pricing')>();
  return {
    ...real,
    getBandPricing: vi.fn(async () => ({
      ...real.DEFAULT_BAND_PRICING,
      band_id: 'band-1',
      country: 'US',
      currency: 'USD',
      band_markup_type: 'percent',
      band_markup_value: 10,
      band_origin_lat: 40.68,
      band_origin_lng: -73.94,
    })),
    saveBandPricing: vi.fn(async (s: Record<string, unknown>) => s),
    saveBandPricingChanges: vi.fn(async (bandId: string, changes: Record<string, unknown>) => ({
      ...real.DEFAULT_BAND_PRICING,
      band_id: bandId,
      ...changes,
    })),
  };
});

import { BandPricingModal } from '../BandPricingModal';

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo'];
});
beforeEach(() => updateBand.mockClear());
afterEach(cleanup);

describe('Band settings › Branding: name, tagline and logo in one place', () => {
  it('shows them read-only, with a way to the band’s details', async () => {
    const onEditBandDetails = vi.fn();
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="branding" onEditBandDetails={onEditBandDetails} />);
    await screen.findByText('The Hudson Line');
    expect(screen.getByText('Soul & funk from Brooklyn')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Band logo' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Band name' })).toBeNull();
    expect(screen.queryByRole('button', { name: /upload logo|change logo/i })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Remove logo' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit band details' }));
    expect(onEditBandDetails).toHaveBeenCalledTimes(1);
  });

  it('Save writes no name, tagline or logo to the band', async () => {
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="branding" />);
    await screen.findByText('The Hudson Line');
    fireEvent.click(screen.getByRole('button', { name: /save changes/i }));
    await screen.findByRole('button', { name: /^saved$/i });
    // Nothing changed here for the band: no write at all, or one without these.
    for (const [, update] of updateBand.mock.calls) {
      expect(update).not.toHaveProperty('name');
      expect(update).not.toHaveProperty('description');
      expect(update).not.toHaveProperty('logo_url');
    }
  });
});

describe('Band settings › plain words', () => {
  it('rates: lineups and the extra on top of the musicians, no "Formation" or "markup"', async () => {
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="rates" />);
    await screen.findByText('2. Extra on top of the musicians');
    const text = document.body.textContent || '';
    expect(text).not.toMatch(/formation/i);
    expect(text).not.toMatch(/band fund|agency markup|markup on lineup/i);
    expect(screen.getByText('Percent of the musicians’ fees')).toBeTruthy();
  });

  it('travel: the home base says it is on the map, not raw coordinates', async () => {
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="production" />);
    await screen.findByText('Found on the map');
    expect(document.body.textContent || '').not.toMatch(/coordinates/i);
  });
});
