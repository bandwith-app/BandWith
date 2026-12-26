/**
 * New band is the form of first arrival ("Your band"), with the same words: the name, what you play,
 * the photo and the currency folded (Dec 26). The city and the bio are on the band's page, once it exists.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ createBand: vi.fn(), profile: null as { instrument: string } | null }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ refreshBands: vi.fn(async () => {}) }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ profile: h.profile, refreshProfile: vi.fn(async () => {}) }) }));
vi.mock('@/lib/services/bands', () => ({ createBand: h.createBand }));
vi.mock('@/lib/onboardingBandLogo', () => ({ storeOnboardingBandLogo: vi.fn(async () => {}) }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { CreateBandModal } from '../CreateBandModal';
import { placeCurrency } from '@/lib/currency';

afterEach(() => {
  cleanup();
  h.createBand.mockReset();
  h.profile = null;
});

describe('New band', () => {
  it('says "New band" beside the arrow, as New gig and New rehearsal', () => {
    render(<CreateBandModal isOpen onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'New band' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(screen.queryByText(/New entity/)).toBeNull();
  });

  it('the same form as first arrival: name, what you play, photo and currency folded; no step, no other field', () => {
    render(<CreateBandModal isOpen onClose={() => {}} />);
    expect(screen.getByLabelText('Band name')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'What do you play?' })).toBeTruthy();
    expect(screen.queryByRole('radio')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Photo and currency/ }));
    expect(screen.getAllByRole('radio').length).toBeGreaterThan(1);
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    expect(screen.queryByText(/^Step /)).toBeNull();
  });

  it('the button always answers: it says what is missing', () => {
    render(<CreateBandModal isOpen onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Create the band' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Give your band a name');
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Brass Tacks' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create the band' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Pick at least one');
    expect(h.createBand).not.toHaveBeenCalled();
  });

  it('starts from what my profile says I play, and saves it with the band', async () => {
    h.profile = { instrument: 'Guitar, Banjo' };
    h.createBand.mockResolvedValue({ data: { id: 'b1' }, error: null });
    render(<CreateBandModal isOpen onClose={() => {}} />);
    expect(screen.getByRole('button', { name: 'Remove Banjo' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: '  Brass Tacks ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create the band' }));
    await waitFor(() => expect(h.createBand).toHaveBeenCalledWith({ name: 'Brass Tacks', currency: placeCurrency(), logo_url: undefined, instrument: 'guitar, Banjo' }));
  });
});
