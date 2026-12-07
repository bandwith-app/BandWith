// Pricing › Branding, the logo (12-06): "Remove logo" then Save left the
// band's logo in place (the band update sent `logo_url: undefined`), and the
// next time Pricing opened it took the band's logo back. Removing here takes
// it off the band too. A save that never touched the logo leaves the band's
// logo alone, also when the quotes have none.
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

const state = vi.hoisted(() => ({ quoteLogo: 'https://cdn.example.com/hudson.png' }));
const updateBand = vi.hoisted(() => vi.fn(async (_id: string, _u: Record<string, unknown>) => ({})));

vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({
    isAdmin: true,
    selectedBand: { id: 'band-1', name: 'The Hudson Line', logo_url: 'https://cdn.example.com/hudson.png' },
    refreshBands: vi.fn(),
  }),
}));
vi.mock('@/lib/services/bands', () => ({ updateBand }));
vi.mock('@/lib/services/pricing', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/services/pricing')>();
  return {
    ...real,
    getBandPricing: vi.fn(async () => ({ ...real.DEFAULT_BAND_PRICING, band_id: 'band-1', band_logo_url: state.quoteLogo })),
    saveBandPricing: vi.fn(async (s: Record<string, unknown>) => s),
  };
});

import { BandPricingModal } from '../BandPricingModal';

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo'];
});
beforeEach(() => {
  state.quoteLogo = 'https://cdn.example.com/hudson.png';
  updateBand.mockClear();
});
afterEach(cleanup);

const open = async () => {
  render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="branding" />);
  await waitFor(() => expect(screen.getByRole('button', { name: /change logo/i })).toBeTruthy());
};
const save = () => fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

describe('Pricing › Branding: the logo', () => {
  it('Remove logo then Save takes the logo off the band', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalled());
    expect(updateBand.mock.calls[0][1]).toHaveProperty('logo_url', null);
  });

  it('a save that never touched the logo keeps the band’s', async () => {
    await open();
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalled());
    expect(updateBand.mock.calls[0][1]).toMatchObject({ logo_url: 'https://cdn.example.com/hudson.png' });
  });

  it('removing alone writes nothing until Save', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    expect(screen.getByRole('button', { name: /upload logo/i })).toBeTruthy();
    // Nothing uploaded, nothing saved yet: the band still has its logo.
    expect(updateBand).not.toHaveBeenCalled();
  });
});
