// Urgent 130 (12-20): Pricing showed the app's defaults as the band's prices when they
// couldn't be read, and Save wrote them over the band's. The sheet's states: Loading
// until the band's prices are read, "Couldn't load your prices." with Try again when the
// read gave the defaults, a later read that fails keeps the form, a new band loads again.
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

describe('Pricing › the band’s prices before Save', () => {
  it('Loading: no form and no Save until they are read', async () => {
    const first = deferred();
    reads.queue.push(first.promise);
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    expect(screen.getByRole('status').textContent).toBe('Loading your price list…');
    expect(fee()).toBeNull();
    expect((save() as HTMLButtonElement).disabled).toBe(true);
    first.resolve(BAND);
    await waitFor(() => expect(fee()?.value).toBe('333'));
    expect((save() as HTMLButtonElement).disabled).toBe(false);
  });

  it('the read gave the defaults: an error with Try again, no form, no Save; Try again loads them', async () => {
    reads.queue.push(Promise.resolve({ fallback: true }), Promise.resolve(BAND));
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    expect((await screen.findByRole('alert')).textContent).toBe("Couldn't load your prices.");
    expect(fee()).toBeNull();
    expect((save() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(fee()?.value).toBe('333'));
    expect(screen.queryByRole('alert')).toBeNull();
    expect((save() as HTMLButtonElement).disabled).toBe(false);
  });

  it('a later read that fails keeps the form and its edits', async () => {
    reads.queue.push(Promise.resolve(BAND), Promise.resolve({ fallback: true }));
    const view = render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    await waitFor(() => expect(fee()?.value).toBe('333'));
    fireEvent.change(fee()!, { target: { value: '400' } });
    // The band's details change (another save): the sheet reads the prices again, and fails.
    reads.band = { id: 'band-1', name: 'Velvet Static NYC' };
    view.rerender(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    await waitFor(() => expect(reads.queue).toHaveLength(0));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(fee()?.value).toBe('400');
    expect((save() as HTMLButtonElement).disabled).toBe(false);
  });

  it('another band: Loading again until its prices are read', async () => {
    const second = deferred();
    reads.queue.push(Promise.resolve(BAND), second.promise);
    const view = render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    await waitFor(() => expect(fee()?.value).toBe('333'));
    view.rerender(<BandPricingModal isOpen onClose={() => {}} bandId="band-2" />);
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Loading your price list…'));
    expect(fee()).toBeNull();
    expect((save() as HTMLButtonElement).disabled).toBe(true);
    second.resolve({ ...BAND, base_musician_rate: 275 });
    await waitFor(() => expect(fee()?.value).toBe('275'));
  });
});
