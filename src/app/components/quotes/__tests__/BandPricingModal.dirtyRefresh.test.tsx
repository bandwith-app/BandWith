// Known low from the 12-20 audit (#6): a read of the band's prices in the background
// (the band's details changed: another save, another device) replaced the form while
// the admin was typing, so unsaved edits were lost. A read with no edits on screen
// still shows the new prices.
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

type Answer = Record<string, unknown> & { fallback?: boolean };
const reads = vi.hoisted(() => ({ queue: [] as Array<Promise<Answer>>, band: { id: 'band-1', name: 'Velvet Static' } }));

vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ isAdmin: true, selectedBand: reads.band, refreshBands: vi.fn() }),
}));
vi.mock('@/lib/services/bands', () => ({ updateBand: vi.fn(async () => ({})), getBandBrandingDetails: vi.fn(async () => ({ data: null, error: null })) }));
vi.mock('@/lib/services/pricing', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/services/pricing')>();
  return {
    ...real,
    getBandPricing: vi.fn(async (bandId: string) => {
      const next = reads.queue.shift();
      const answer = next ? await next : {};
      return { ...real.DEFAULT_BAND_PRICING, band_id: bandId, ...answer };
    }),
    isFallbackPricing: (s: Answer) => !!s.fallback,
    isCachedPricing: () => false,
    saveBandPricingChanges: vi.fn(async (bandId: string, changes: Record<string, unknown>) => ({ ...real.DEFAULT_BAND_PRICING, band_id: bandId, ...changes })),
  };
});

import { BandPricingModal } from '../BandPricingModal';

const BAND = { currency: 'USD', country: 'US', base_musician_rate: 333 };
const deferred = () => {
  let resolve!: (a: Answer) => void;
  const promise = new Promise<Answer>((r) => (resolve = r));
  return { promise, resolve };
};
const save = () => screen.getByRole('button', { name: /^save changes$/i });
const fee = () => screen.queryByRole('spinbutton', { name: /^Default fee per musician/ }) as HTMLInputElement | null;

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo'];
});
beforeEach(() => {
  reads.queue = [];
  reads.band = { id: 'band-1', name: 'Velvet Static' };
});
afterEach(cleanup);

describe('Pricing › a background read while editing', () => {
  it('keeps what the admin is typing', async () => {
    reads.queue.push(Promise.resolve(BAND), Promise.resolve({ ...BAND, base_musician_rate: 350 }));
    const view = render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    await waitFor(() => expect(fee()?.value).toBe('333'));
    fireEvent.change(fee()!, { target: { value: '400' } });
    reads.band = { id: 'band-1', name: 'Velvet Static NYC' };
    view.rerender(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    await waitFor(() => expect(reads.queue).toHaveLength(0));
    await new Promise((r) => setTimeout(r, 20));
    expect(fee()?.value).toBe('400');
    expect((save() as HTMLButtonElement).disabled).toBe(false);
  });

  it('with no edits on screen, shows the prices read again', async () => {
    reads.queue.push(Promise.resolve(BAND), Promise.resolve({ ...BAND, base_musician_rate: 350 }));
    const view = render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    await waitFor(() => expect(fee()?.value).toBe('333'));
    reads.band = { id: 'band-1', name: 'Velvet Static NYC' };
    view.rerender(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    await waitFor(() => expect(fee()?.value).toBe('350'));
  });
});
