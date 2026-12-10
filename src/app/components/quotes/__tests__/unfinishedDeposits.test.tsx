// App Review 2.1/2.2: a feature that is not finished must not show. While
// ONLINE_DEPOSITS_ENABLED is off, the quote, its share sheet and Pricing ›
// Branding & payment say nothing about online deposits: no disabled buttons,
// no "Coming soon", no "alpha". The band's Stripe payment link, which works,
// stays.
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ isAdmin: true, selectedBand: { id: 'band-1', name: 'The Hudson Line', logo_url: null }, refreshBands: vi.fn() }),
}));
vi.mock('@/lib/services/pricing', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/services/pricing')>();
  return {
    ...real,
    getBandPricing: vi.fn(async () => ({ ...real.DEFAULT_BAND_PRICING, band_id: 'band-1' })),
  };
});

import { ONLINE_DEPOSITS_ENABLED } from '@/lib/services/pricing';
import { BandPricingModal } from '../BandPricingModal';
import { OnlineDepositLinks } from '../OnlineDeposit';

const UNFINISHED = /\bcoming soon\b|\balpha\b/i;

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo'];
});
afterEach(cleanup);

describe('online deposits, while they are off', () => {
  it('are off', () => {
    expect(ONLINE_DEPOSITS_ENABLED).toBe(false);
  });

  it('the quote and its share sheet get nothing, not even an empty box', () => {
    const { container } = render(<OnlineDepositLinks amount="$500" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('Pricing › Branding & payment keeps the Stripe payment link and drops the rest', async () => {
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" initialTab="branding" />);
    expect(await screen.findByLabelText('Stripe payment link')).toBeEnabled();
    expect(screen.queryByText('Online deposit links')).toBeNull();
    expect(screen.queryByLabelText('PayPal link')).toBeNull();
    expect(document.body.textContent).not.toMatch(UNFINISHED);
  });
});
