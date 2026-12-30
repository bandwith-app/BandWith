import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

/**
 * Partner's request, 12-06: an admin picks the band's calendar color in the
 * band's details, from the curated palette (lib/bandColor) or Automatic.
 * It is kept in bands.settings.color, next to the band's other settings.
 */
const state = vi.hoisted(() => ({
  isAdmin: true,
  settings: { stage_units: 'imperial' } as Record<string, unknown> | null,
}));
const updateBand = vi.hoisted(() =>
  vi.fn(async (_bandId: string, _updates: Record<string, unknown>) => ({ data: null, error: null })),
);

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ signOut: vi.fn(), user: { id: 'user-1', email: 'leo@example.com' }, profile: { id: 'user-1', full_name: 'Leo M.' }, userMode: 'band' }),
}));
vi.mock('@/lib/ThemeContext', () => ({ useTheme: () => ({ mode: 'system', setMode: vi.fn(), resolvedTheme: 'light' }) }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => {
    const band = { id: 'b1', name: 'Hudson Line', members: [], member_count: 5, user_role: state.isAdmin ? 'admin' : 'member', settings: state.settings };
    return { isAdmin: state.isAdmin, selectedBand: band, bands: [band], loading: false, error: null, refreshBands: vi.fn(async () => {}) };
  },
}));
vi.mock('@/lib/services/bands', async (orig) => ({ ...(await orig<typeof import('@/lib/services/bands')>()), updateBand }));
vi.mock('@/lib/services/notificationPrefs', () => ({
  readLocalPref: () => true,
  loadNotificationPrefs: vi.fn(async () => ({})),
  saveNotificationPrefs: vi.fn(async () => {}),
}));
vi.mock('@/lib/services/pricing', () => ({
  uploadBandBrandingAsset: vi.fn(),
  getBandPricing: vi.fn(async () => ({})),
  saveBandPricing: vi.fn(async () => {}),
}));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { IdentityHub } from '../IdentityHub';
import type { Band } from '@/app/data/bands';
import { BAND_COLORS } from '@/lib/bandColor';

beforeEach(() => {
  state.isAdmin = true;
  state.settings = { stage_units: 'imperial' };
  updateBand.mockClear();
});
afterEach(cleanup);

const renderHub = () =>
  render(
    <IdentityHub
      isOpen
      onClose={() => {}}
      bands={[]}
      selectedBand={{ id: 1, name: 'Hudson Line', role: state.isAdmin ? 'ADMIN' : 'MEMBER', initials: 'HL', members: 5, genre: '', plan: 'Free' } as Band}
      setSelectedBand={() => {}}
      entityCounts={{ templates: 0, documents: 0, inventory: 0, repertoire: 0 }}
      onEditBand={vi.fn()}
      onEntityDetailClick={vi.fn()}
      onAddEntity={vi.fn()}
      onOpenPricing={vi.fn()}
      onOpenBandSettings={vi.fn()}
    />,
  );

const bandCard = () => within(screen.getByRole('region', { name: 'Admins only' }));
const openEdit = () => fireEvent.click(bandCard().getByRole('button', { name: /^edit band details$/i }));
const colors = () => screen.getByRole('radiogroup', { name: 'Calendar color' });
const save = () => fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

describe('Band details: the calendar color', () => {
  it('offers Automatic and the palette, Automatic chosen for a band that never picked', () => {
    renderHub();
    openEdit();
    const radios = within(colors()).getAllByRole('radio');
    expect(radios).toHaveLength(BAND_COLORS.length + 1);
    expect(within(colors()).getByRole('radio', { name: 'Automatic' }).getAttribute('aria-checked')).toBe('true');
    // Each swatch is named, not a color alone, and big enough to tap.
    for (const name of ['Violet', 'Light blue', 'Teal', 'Orchid', 'Navy', 'Cyan', 'Emerald', 'Moss']) {
      expect(within(colors()).getByRole('radio', { name })).toBeTruthy();
    }
  });

  it('saving a pick writes it next to the band’s other settings', async () => {
    renderHub();
    openEdit();
    fireEvent.click(within(colors()).getByRole('radio', { name: 'Teal' }));
    expect(within(colors()).getByRole('radio', { name: 'Teal' }).getAttribute('aria-checked')).toBe('true');
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalled());
    expect(updateBand.mock.calls[0][0]).toBe('b1');
    expect(updateBand.mock.calls[0][1]).toMatchObject({ settings: { stage_units: 'imperial', color: 'teal' } });
  });

  it('shows the band’s color, and Automatic takes it away', async () => {
    state.settings = { stage_units: 'imperial', color: 'amber' };
    renderHub();
    openEdit();
    expect(within(colors()).getByRole('radio', { name: 'Navy' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(within(colors()).getByRole('radio', { name: 'Automatic' }));
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalled());
    expect(updateBand.mock.calls[0][1].settings).toEqual({ stage_units: 'imperial' });
  });

  it('saving without touching the color leaves the settings alone', async () => {
    renderHub();
    openEdit();
    // Nothing changed yet: Save waits (12-26).
    save();
    expect(updateBand).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Hudson Line NYC' } });
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalled());
    expect(updateBand.mock.calls[0][1]).not.toHaveProperty('settings');
  });

  it('a member cannot change it', () => {
    state.isAdmin = false;
    renderHub();
    // No Admins only group for a member, so no way into Band details.
    expect(screen.queryByRole('region', { name: 'Admins only' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^edit band details$/i })).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'Calendar color' })).toBeNull();
  });
});
