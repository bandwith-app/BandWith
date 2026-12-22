// Dec 20 feedback, block 7 (b2 forms) on Pricing & services:
// 132 leaving with changes asks (X, Back, "Edit band details"); 133 prices changed
// elsewhere while typing: the form says so, with Compare; 134 a signature picture
// that can't be used says why, under its button; 135 "Saved" only when the band's
// home address and stage units were saved too; 136 a broken card link is never saved.
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor, act } from '@testing-library/react';

type Answer = Record<string, unknown>;
const h = vi.hoisted(() => ({
  answers: [] as Answer[],
  band: { id: 'band-1', name: 'Velvet Static', home_base_address: '48 Ingraham St, Brooklyn, NY' } as Record<string, unknown>,
  bandFails: 0,
  /** When set, the next prices read waits for it (a slow read). */
  gate: null as Promise<void> | null,
}));
const saveBandPricingChanges = vi.hoisted(() => vi.fn());
const uploadBandBrandingAsset = vi.hoisted(() => vi.fn());
const updateBand = vi.hoisted(() =>
  vi.fn(async (_bandId: string, _updates: Record<string, unknown>) => {
    if (h.bandFails > 0) {
      h.bandFails -= 1;
      return { data: null, error: Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' }) };
    }
    return { data: null, error: null };
  }),
);

vi.mock('@/app/components/ui/VenueAutocomplete', () => ({
  VenueAutocomplete: ({ value, onChange }: { value?: string; onChange?: (v: string) => void }) => (
    <input aria-label="Home base (test)" value={value ?? ''} onChange={(e) => onChange?.(e.target.value)} />
  ),
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ isAdmin: true, selectedBand: h.band, refreshBands: vi.fn(async () => {}) }),
}));
vi.mock('@/lib/services/bands', () => ({
  updateBand,
  getBandBrandingDetails: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock('@/lib/services/pricing', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/services/pricing')>();
  return {
    ...real,
    getBandPricing: vi.fn(async (bandId: string) => {
      const answer = { ...real.DEFAULT_BAND_PRICING, band_id: bandId, ...(h.answers.shift() ?? {}) };
      const gate = h.gate;
      h.gate = null;
      if (gate) await gate;
      return answer;
    }),
    isFallbackPricing: () => false,
    isCachedPricing: () => false,
    isNeverSavedPricing: () => false,
    saveBandPricingChanges,
    uploadBandBrandingAsset,
  };
});

import { BandPricingModal } from '../BandPricingModal';
import { DEFAULT_BAND_PRICING } from '@/lib/services/pricing';
import { handleBackFromStack } from '@/lib/backStack';

vi.setConfig({ testTimeout: 60_000 });

const BAND = { currency: 'USD', country: 'US', base_musician_rate: 333, band_origin_address: '48 Ingraham St, Brooklyn, NY' };
const fee = () => screen.queryByRole('spinbutton', { name: /^Default fee per musician/ }) as HTMLInputElement | null;
const saveButton = () => screen.getByRole('button', { name: /^(save changes|try again|saved)$/i }) as HTMLButtonElement;
const closeX = () => screen.getByRole('button', { name: 'Close pricing' });

beforeAll(() => {
  Element.prototype.scrollTo = vi.fn() as unknown as Element['scrollTo'];
});
beforeEach(() => {
  h.answers = [];
  h.band = { id: 'band-1', name: 'Velvet Static', home_base_address: '48 Ingraham St, Brooklyn, NY' };
  h.bandFails = 0;
  h.gate = null;
  updateBand.mockClear();
  uploadBandBrandingAsset.mockReset();
  saveBandPricingChanges.mockReset();
  saveBandPricingChanges.mockImplementation(async (bandId: string, changes: Record<string, unknown>) => ({
    ...DEFAULT_BAND_PRICING,
    ...BAND,
    band_id: bandId,
    ...changes,
  }));
});
afterEach(cleanup);

const open = async (props: Partial<React.ComponentProps<typeof BandPricingModal>> = {}, answer: Answer = BAND) => {
  h.answers.push(answer);
  const onClose = vi.fn();
  const view = render(<BandPricingModal isOpen onClose={onClose} bandId="band-1" {...props} />);
  if ((props.initialTab ?? 'rates') === 'rates') await waitFor(() => expect(fee()?.value).toBe('333'));
  else await screen.findByRole('button', { name: /^save changes$/i });
  return { ...view, onClose };
};

describe('132 · leaving the price list with changes asks first', () => {
  it('untouched: X closes at once', async () => {
    const { onClose } = await open();
    fireEvent.click(closeX());
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Save your changes?')).toBeNull();
  });

  it('one change: X asks, Keep editing keeps it, Discard closes', async () => {
    const { onClose } = await open();
    fireEvent.change(fee()!, { target: { value: '999' } });
    fireEvent.click(closeX());
    expect(await screen.findByText('Save your changes?')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByText('Save your changes?')).toBeNull());
    expect(fee()?.value).toBe('999');
    fireEvent.click(closeX());
    fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(saveBandPricingChanges).not.toHaveBeenCalled();
  });

  it('two changes: "Save 2 changes?", and Save saves them, then closes', async () => {
    const { onClose } = await open({ initialTab: 'branding' });
    fireEvent.change(screen.getByLabelText('Signer full name'), { target: { value: 'Maya Brooks' } });
    fireEvent.change(screen.getByLabelText('Signer role / title (optional)'), { target: { value: 'Bandleader' } });
    fireEvent.click(closeX());
    expect(await screen.findByText('Save 2 changes?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(saveBandPricingChanges.mock.calls[0][1]).toEqual({ signer_name: 'Maya Brooks', signer_role: 'Bandleader' });
  });

  it('system Back and "Edit band details" ask too', async () => {
    const onEditBandDetails = vi.fn();
    const { onClose } = await open({ initialTab: 'branding', onEditBandDetails });
    fireEvent.change(screen.getByLabelText('Signer full name'), { target: { value: 'Maya Brooks' } });
    act(() => {
      handleBackFromStack();
    });
    expect(await screen.findByText('Save your changes?')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByText('Save your changes?')).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Edit band details' }));
    expect(await screen.findByText('Save your changes?')).toBeTruthy();
    expect(onEditBandDetails).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onEditBandDetails).toHaveBeenCalledTimes(1));
  });
});

describe('133 · prices changed elsewhere while typing', () => {
  it('keeps what I typed, says so, and Compare offers the saved prices', async () => {
    const view = await open();
    fireEvent.change(fee()!, { target: { value: '300' } });
    // Someone else saves the band: the sheet reads the prices again (now $350).
    h.answers.push({ ...BAND, base_musician_rate: 350 });
    h.band = { ...h.band, name: 'Velvet Static NYC' };
    view.rerender(<BandPricingModal isOpen onClose={view.onClose} bandId="band-1" />);
    expect(await screen.findByText('Prices changed elsewhere.')).toBeTruthy();
    expect(fee()?.value).toBe('300');
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(screen.getByText('Changed elsewhere: Lineup & rates.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Use the saved prices' }));
    await waitFor(() => expect(fee()?.value).toBe('350'));
    expect(screen.queryByText('Prices changed elsewhere.')).toBeNull();
  });
});

describe('134 · a signature picture that can’t be used says why', () => {
  it('too large: the reason under the button, with Choose another', async () => {
    uploadBandBrandingAsset.mockRejectedValueOnce(new Error('Image too large'));
    await open({ initialTab: 'branding' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['x'], 'signature.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    const alert = await screen.findByText('This picture is too large. Choose a smaller one.');
    expect(alert.closest('[role="alert"]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Choose another' })).toBeTruthy();
  });

  it('not a picture the device can read: says so', async () => {
    uploadBandBrandingAsset.mockRejectedValueOnce(new Error('Unsupported image'));
    await open({ initialTab: 'branding' });
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'scan.heic', { type: 'image/heic' })] } });
    expect(await screen.findByText('This picture can’t be opened. Choose a JPG or PNG.')).toBeTruthy();
  });
});

describe('135 · "Saved" only when the band’s address was saved too', () => {
  it('the band refuses the new home address: no "Saved", the reason and Try again, which writes it again', async () => {
    h.bandFails = 1;
    await open({ initialTab: 'production' });
    fireEvent.change(screen.getByLabelText('Home base (test)'), { target: { value: '1 Main St, Hoboken, NJ' } });
    fireEvent.click(saveButton());
    expect(await screen.findByText(/^Address not saved\./)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^saved$/i })).toBeNull();
    expect(screen.getByRole('button', { name: /^save changes$/i })).toBeTruthy();
    expect(updateBand.mock.calls[0][1]).toMatchObject({ home_base_address: '1 Main St, Hoboken, NJ' });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(updateBand).toHaveBeenCalledTimes(2));
    expect(updateBand.mock.calls[1][1]).toMatchObject({ home_base_address: '1 Main St, Hoboken, NJ' });
    await waitFor(() => expect(screen.queryByText(/^Address not saved\./)).toBeNull());
  });
});

describe('136 · a broken card link is never saved', () => {
  it('"buystripe": Save is off with "Fix the link to save.", nothing written', async () => {
    await open({ initialTab: 'branding' });
    fireEvent.change(screen.getByLabelText('Stripe payment link'), { target: { value: 'buystripe' } });
    expect(screen.getByText('Paste a link that starts with https://')).toBeTruthy();
    expect(screen.getByText('Fix the link to save.')).toBeTruthy();
    expect(saveButton().disabled).toBe(true);
    fireEvent.click(saveButton());
    await new Promise((r) => setTimeout(r, 20));
    expect(saveBandPricingChanges).not.toHaveBeenCalled();
  });
});

describe('Review of 6c08dd81f', () => {
  it('M1: a price-only save by another admin shows the note when this window comes back', async () => {
    await open();
    fireEvent.change(fee()!, { target: { value: '300' } });
    // Another admin saves the prices only (no band details change): the sheet reads again on focus.
    h.answers.push({ ...BAND, base_musician_rate: 350 });
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    expect(await screen.findByText('Prices changed elsewhere.')).toBeTruthy();
    expect(fee()?.value).toBe('300');
  });

  it('L5: "Fix the link to save." is a 44pt target', async () => {
    await open({ initialTab: 'branding' });
    fireEvent.change(screen.getByLabelText('Stripe payment link'), { target: { value: 'buystripe' } });
    expect(screen.getByRole('button', { name: 'Fix the link to save.' }).className).toMatch(/\bmin-h-11\b/);
  });

  it('L7: the address failure is announced once', async () => {
    h.bandFails = 1;
    await open({ initialTab: 'production' });
    fireEvent.change(screen.getByLabelText('Home base (test)'), { target: { value: '1 Main St, Hoboken, NJ' } });
    fireEvent.click(saveButton());
    await screen.findByText(/^Address not saved\./);
    const alerts = screen.getAllByRole('alert').filter((a) => /Address not saved/.test(a.textContent || ''));
    expect(alerts).toHaveLength(1);
  });
});

describe('Round 2 · M-2 a slow re-read never brings the old prices back over a save', () => {
  it('a read started before a Save and answering after it is dropped', async () => {
    await open();
    // The window comes back: a read starts, and is slow ($333, as it was).
    let release!: () => void;
    h.gate = new Promise<void>((r) => (release = r));
    h.answers.push({ ...BAND });
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    // Meanwhile: type $400 and save it.
    fireEvent.change(fee()!, { target: { value: '400' } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveBandPricingChanges).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: /^saved$/i })).toBeTruthy());
    // The old answer arrives now.
    await act(async () => {
      release();
    });
    expect(fee()?.value).toBe('400');
  });
});

describe('Round 2 · L-3 a re-read keeps the open sections as they are', () => {
  it('the sub-rate section stays open', async () => {
    await open();
    const toggle = screen.getByRole('button', { name: /External \/ guest musician fee/ });
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    h.answers.push({ ...BAND });
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(h.answers.length).toBe(0));
    await act(async () => {});
    expect(screen.getByRole('button', { name: /External \/ guest musician fee/ }).getAttribute('aria-expanded')).toBe('true');
  });

  it('the reset confirmation stays', async () => {
    await open({ initialTab: 'commercial' });
    fireEvent.click(screen.getByRole('button', { name: 'Reset to recommended defaults' }));
    expect(screen.getByText(/Reset rates and services to the recommended defaults\?/)).toBeTruthy();
    h.answers.push({ ...BAND });
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });
    await waitFor(() => expect(h.answers.length).toBe(0));
    await act(async () => {});
    expect(screen.getByText(/Reset rates and services to the recommended defaults\?/)).toBeTruthy();
  });
});
