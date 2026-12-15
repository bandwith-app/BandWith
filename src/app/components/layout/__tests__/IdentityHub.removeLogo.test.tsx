import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

/**
 * Band details, the logo (12-06): "Remove logo" then Save left the logo in
 * place. The save sent `logo_url: undefined`, which changes nothing, and
 * wrote the old logo back to the quote branding. Removing writes null to the
 * band and empties the quotes' logo; a band that had no logo of its own
 * keeps the one its quotes have.
 */
const state = vi.hoisted(() => ({
  isAdmin: true,
  settings: { stage_units: 'imperial' } as Record<string, unknown> | null,
  logo: 'https://cdn.example.com/hudson.png' as string | null,
  quoteLogo: 'https://cdn.example.com/hudson.png',
}));
const saveBandPricing = vi.hoisted(() => vi.fn(async (_p: Record<string, unknown>) => {}));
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
    const band = { id: 'b1', name: 'Hudson Line', members: [], member_count: 5, user_role: state.isAdmin ? 'admin' : 'member', settings: state.settings, logo_url: state.logo };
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
  getBandPricing: vi.fn(async () => ({ band_logo_url: state.quoteLogo })),
  saveBandPricing,
}));
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({ VenueAutocomplete: () => null }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { IdentityHub } from '../IdentityHub';
import type { Band } from '@/app/data/bands';

beforeEach(() => {
  state.isAdmin = true;
  state.settings = { stage_units: 'imperial' };
  state.logo = 'https://cdn.example.com/hudson.png';
  state.quoteLogo = 'https://cdn.example.com/hudson.png';
  updateBand.mockClear();
  saveBandPricing.mockClear();
});
afterEach(cleanup);

const renderHub = (extra: { startEditingBand?: boolean } = {}) =>
  render(
    <IdentityHub
      {...extra}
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

const bandCard = () => within(screen.getByRole('region', { name: 'Current band' }));
const openEdit = () => fireEvent.click(bandCard().getByRole('button', { name: /^edit$/i }));
const save = () => fireEvent.click(screen.getByRole('button', { name: /save details/i }));

describe('Band details: the logo', () => {
  it('Remove logo then Save takes the logo off the band and off its quotes', async () => {
    renderHub();
    openEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    // The form shows the initials at once.
    expect(screen.queryByRole('button', { name: 'Remove logo' })).toBeNull();
    save();
    await waitFor(() => expect(saveBandPricing).toHaveBeenCalled());
    // null, not undefined: an update without the column leaves the old logo there.
    expect(updateBand.mock.calls[0][1]).toHaveProperty('logo_url', null);
    expect(saveBandPricing.mock.calls[0][0]).toMatchObject({ band_logo_url: '' });
  });

  it('saving without touching the logo keeps it', async () => {
    renderHub();
    openEdit();
    save();
    await waitFor(() => expect(saveBandPricing).toHaveBeenCalled());
    expect(updateBand.mock.calls[0][1]).toMatchObject({ logo_url: 'https://cdn.example.com/hudson.png' });
    expect(saveBandPricing.mock.calls[0][0]).toMatchObject({ band_logo_url: 'https://cdn.example.com/hudson.png' });
  });

  it('a band with no logo of its own keeps the logo its quotes have', async () => {
    state.logo = null;
    state.quoteLogo = 'https://cdn.example.com/quotes-only.png';
    renderHub();
    openEdit();
    expect(screen.queryByRole('button', { name: 'Remove logo' })).toBeNull();
    save();
    await waitFor(() => expect(saveBandPricing).toHaveBeenCalled());
    expect(saveBandPricing.mock.calls[0][0]).toMatchObject({ band_logo_url: 'https://cdn.example.com/quotes-only.png' });
  });
});

// Owner 12-15 (ux-band L4): name, tagline and logo are edited only here.
// Band settings' "Edit band details" opens the hub with this form open.
describe('Band details: opened from Band settings', () => {
  it('opens with the form open, for an admin', () => {
    renderHub({ startEditingBand: true });
    expect(screen.getByRole('button', { name: /save details/i })).toBeTruthy();
  });

  it('opens closed otherwise', () => {
    renderHub();
    expect(screen.queryByRole('button', { name: /save details/i })).toBeNull();
  });
});
