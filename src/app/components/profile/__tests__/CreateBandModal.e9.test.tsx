/**
 * UX audit 12-15 E-9: the New band form speaks plainly and asks for the same
 * things, with the same names, as the band editor in the hub (name, home base
 * city, bio). No genre nobody sees again, no website (it lives under Pricing).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({ createBand: vi.fn() }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ refreshBands: vi.fn(async () => {}) }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ refreshProfile: vi.fn(async () => {}) }) }));
vi.mock('@/lib/services/bands', () => ({ createBand: h.createBand }));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({
  VenueAutocomplete: ({ inputId, value, onChange, placeholder }: { inputId?: string; value: string; onChange: (v: string) => void; placeholder?: string }) => (
    <input id={inputId} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
  ),
}));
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
});

describe('New band (E-9)', () => {
  it('says "New band" beside the arrow, as New gig and New rehearsal', () => {
    render(<CreateBandModal isOpen onClose={() => {}} />);
    expect(screen.getByRole('dialog', { name: 'New band' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    expect(screen.queryByText(/New entity/)).toBeNull();
  });

  it('the hub editor fields and names: band name, home base city, bio; no genre, no website', () => {
    render(<CreateBandModal isOpen onClose={() => {}} />);
    expect(screen.getByLabelText(/^Band name/)).toBeTruthy();
    expect(screen.getByLabelText('Home base city')).toBeTruthy();
    expect(screen.getByLabelText('Band bio / tagline (optional)')).toBeTruthy();
    expect(screen.queryByText('Genre')).toBeNull();
    expect(screen.queryByText('Website (optional)')).toBeNull();
    expect(screen.queryByText('Description')).toBeNull();
  });

  it('saves the name, the home base and the bio', async () => {
    h.createBand.mockResolvedValue({ data: { id: 'b1' }, error: null });
    render(<CreateBandModal isOpen onClose={() => {}} />);
    fireEvent.change(screen.getByLabelText(/^Band name/), { target: { value: '  Brass Tacks ' } });
    fireEvent.change(screen.getByLabelText('Home base city'), { target: { value: 'Brooklyn, United States' } });
    fireEvent.change(screen.getByLabelText('Band bio / tagline (optional)'), { target: { value: 'Second-line brass' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create band' }));
    await waitFor(() =>
      expect(h.createBand).toHaveBeenCalledWith({ name: 'Brass Tacks', currency: placeCurrency(), home_base_address: 'Brooklyn, United States', description: 'Second-line brass' }),
    );
  });
});
