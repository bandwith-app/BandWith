// UX review 12-15: "Band settings" opened a sheet whose overline said
// "Universal quote engine", and its branding hints spoke of "A4 quote PDFs"
// (a US band's PDFs are Letter) and an "authorised" signer (UK spelling).
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));
const who = vi.hoisted(() => ({ admin: true }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ isAdmin: who.admin, selectedBand: { id: 'band-1', name: 'Velvet Static' }, refreshBands: vi.fn() }),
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

const laptop = vi.fn(() => false);
vi.mock('@/app/components/duo/FoldSplit', async (orig) => ({ ...(await orig<typeof import('@/app/components/duo/FoldSplit')>()), useLaptopPose: () => laptop() }));

import { BandPricingModal } from '../BandPricingModal';

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo'];
});
afterEach(cleanup);

describe('Prices & quotes header and branding hints', () => {
  it('not an admin: the sheet from the bottom says why, as everywhere, not a box in the middle', async () => {
    who.admin = false;
    const close = vi.fn();
    render(<BandPricingModal isOpen onClose={close} bandId="band-1" />);
    const sheet = await screen.findByRole('dialog', { name: 'Only admins' });
    expect(sheet.classList.contains('bw-sheet')).toBe(true);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    who.admin = true;
  });

  it('has the name of the row that opens it, with no A4 and US spelling', async () => {
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    const title = await screen.findByRole('heading', { name: 'Prices & quotes' });
    expect(title.tagName).toBe('H1');
    expect(screen.queryByText(/universal quote engine/i)).toBeNull();
    const text = document.body.textContent || '';
    expect(text).not.toMatch(/A4/);
    expect(text).not.toMatch(/authorised/i);
  });

  it('Back and the title stay in reach all the way down the prices', async () => {
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    const title = await screen.findByRole('heading', { name: 'Prices & quotes' });
    const row = screen.getByRole('button', { name: 'Close pricing' }).parentElement!;
    expect(row.classList.contains('sticky')).toBe(true);
    // One box with the prices: a bar sticks only as long as its box lasts.
    await screen.findByTestId('pricing-rates');
    const box = title.closest('header')!.parentElement!.parentElement!;
    expect(box.contains(screen.getByTestId('pricing-rates'))).toBe(true);
  });

  // Run 10: a part's button lay on the hinge, where it can't be tapped.
  it('on the Duo as a laptop the title and the sample quote are held over the fold, the parts scroll under it', async () => {
    laptop.mockReturnValue(true);
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    const sample = await screen.findByTestId('pricing-sample');
    const form = sample.closest('.bw-fold-form.overflow-y-auto')!;
    expect(form.firstElementChild!.contains(sample)).toBe(true);
    expect(form.firstElementChild!.contains(screen.getByRole('heading', { name: 'Prices & quotes' }))).toBe(true);
    expect(form.firstElementChild!.contains(screen.getByTestId('pricing-rates'))).toBe(false);
    // There is room up there: each part of the price on its own line, then the total.
    expect([...sample.querySelectorAll('dt')].map((d) => d.textContent)).toEqual(['Lineup', 'Sound', 'Travel', 'Incl. Sales tax 21%']);
    laptop.mockReturnValue(false);
  });

  it('Save is lime only once there is something to save', async () => {
    render(<BandPricingModal isOpen onClose={() => {}} bandId="band-1" />);
    await screen.findByTestId('pricing-sample');
    const save = () => screen.getByRole('button', { name: 'Save changes' });
    await waitFor(() => expect((save() as HTMLButtonElement).disabled).toBe(false));
    expect(save().getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(screen.getAllByRole('spinbutton')[0], { target: { value: '275' } });
    expect(save().getAttribute('aria-disabled')).toBeNull();
  });
});
