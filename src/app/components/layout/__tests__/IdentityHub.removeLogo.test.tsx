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
  // The band's prices couldn't be read: getBandPricing answered the app's defaults (130).
  pricesFail: false,
  // ... or this device's copy of them (review of 130).
  pricesCached: false,
  // The price list's save fails (offline at that moment).
  pricingSaveFails: false,
  home: null as string | null,
  // The band's own save fails after its quotes took the change (review 2 of 130).
  bandSaveFails: false,
  // No price list saved yet: the band was made in onboarding (review 6 of 130).
  pricesNeverSaved: false,
}));
const getBandPricing = vi.hoisted(() =>
  vi.fn(async () => ({
    band_logo_url: state.quoteLogo,
    bank_account_number: '000123456789',
    fallback: state.pricesFail,
    cached: state.pricesCached,
    neverSaved: state.pricesNeverSaved,
  })),
);
const pricing = vi.hoisted(() => {
  class PricesNotReadError extends Error {}
  return { PricesNotReadError };
});
const saveBandPricing = vi.hoisted(() =>
  vi.fn(async (_p: Record<string, unknown>) => {
    if (state.pricingSaveFails) throw new Error('Failed to fetch');
  }),
);
const clearBandPricingIfUnchanged = vi.hoisted(() => vi.fn(async (_bandId: string, _written: Record<string, unknown>) => true));
const updateBand = vi.hoisted(() =>
  vi.fn(async (_bandId: string, _updates: Record<string, unknown>) => {
    // As in bands.ts: a failed save is answered, not thrown.
    if (state.bandSaveFails) return { data: null, error: new Error('Failed to fetch') };
    return { data: null, error: null };
  }),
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
    const band = { id: 'b1', name: 'Hudson Line', members: [], member_count: 5, user_role: state.isAdmin ? 'admin' : 'member', settings: state.settings, logo_url: state.logo, home_base_address: state.home };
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
  getBandPricing,
  isFallbackPricing: (s: { fallback?: boolean }) => !!s.fallback,
  isCachedPricing: (s: { cached?: boolean }) => !!s.cached,
  isNeverSavedPricing: (s: { neverSaved?: boolean }) => !!s.neverSaved,
  clearBandPricingIfUnchanged,
  PricesNotReadError: pricing.PricesNotReadError,
  // As in pricing.ts: the band's prices read again, only the changes on top (its own tests: pricing.saveChanges).
  saveBandPricingChanges: async (
    _bandId: string,
    changes: Record<string, unknown>,
    opts?: { onRead?: (read: Record<string, unknown>) => void; fillIfEmpty?: Record<string, unknown> },
  ) => {
    const current: Record<string, unknown> = await getBandPricing();
    if (current.fallback || current.cached) throw new pricing.PricesNotReadError();
    opts?.onRead?.(current);
    // Filled only on a first setup, where still empty.
    const fills = current.neverSaved
      ? Object.fromEntries(Object.entries(opts?.fillIfEmpty ?? {}).filter(([key]) => !current[key]))
      : {};
    const { neverSaved: _n, ...list } = { ...current, ...fills, ...changes };
    await saveBandPricing(list);
    return list;
  },
  saveBandPricing,
}));
// A place picked from the suggestions (with its coordinates).
vi.mock('@/app/components/ui/VenueAutocomplete', () => ({
  VenueAutocomplete: ({ onSelect }: { onSelect: (p: Record<string, unknown>) => void }) => (
    <button type="button" onClick={() => onSelect({ name: 'Queens', city: 'Queens', country: 'US', latitude: 40.73, longitude: -73.79 })}>
      Pick Queens
    </button>
  ),
}));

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
  state.pricesFail = false;
  state.pricesCached = false;
  state.pricingSaveFails = false;
  state.home = null;
  state.bandSaveFails = false;
  state.pricesNeverSaved = false;
  clearBandPricingIfUnchanged.mockClear();
  getBandPricing.mockClear();
  updateBand.mockClear();
  saveBandPricing.mockClear();
});
afterEach(cleanup);

const hub = (extra: { startEditingBand?: boolean } = {}) => (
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
    />
);
const renderHub = (extra: { startEditingBand?: boolean } = {}) => render(hub(extra));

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

  it('saving without touching the logo keeps it, and leaves the price list alone', async () => {
    renderHub();
    openEdit();
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalled());
    expect(updateBand.mock.calls[0][1]).toMatchObject({ logo_url: 'https://cdn.example.com/hudson.png' });
    // Nothing changed for the quotes: only the changed keys are written (12-20, case 130).
    expect(getBandPricing).not.toHaveBeenCalled();
    expect(saveBandPricing).not.toHaveBeenCalled();
  });

  it('a band with no logo of its own keeps the logo its quotes have', async () => {
    state.logo = null;
    state.quoteLogo = 'https://cdn.example.com/quotes-only.png';
    renderHub();
    openEdit();
    expect(screen.queryByRole('button', { name: 'Remove logo' })).toBeNull();
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalled());
    expect(saveBandPricing).not.toHaveBeenCalled();
  });
});

// 12-20, case 130: the band's prices couldn't be read (weak signal, no copy here), so
// getBandPricing answered the app's defaults, and the save wrote them over the band's
// prices, bank details and signature.
describe('Band details: the prices could not be read', () => {
  it('a new name is saved and nothing is written into the price list', async () => {
    state.pricesFail = true;
    renderHub();
    openEdit();
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Hudson Line NYC' } });
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalled());
    expect(updateBand.mock.calls[0][1]).toMatchObject({ name: 'Hudson Line NYC' });
    expect(saveBandPricing).not.toHaveBeenCalled();
  });

  it('a logo change saves nothing, says so, and Try again saves it once the prices are read', async () => {
    state.pricesFail = true;
    renderHub();
    openEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your prices.");
    expect(updateBand).not.toHaveBeenCalled();
    expect(saveBandPricing).not.toHaveBeenCalled();

    state.pricesFail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(saveBandPricing).toHaveBeenCalled());
    expect(updateBand.mock.calls[0][1]).toHaveProperty('logo_url', null);
    // The band's own prices, with only the logo changed.
    expect(saveBandPricing.mock.calls[0][0]).toMatchObject({ band_logo_url: '', bank_account_number: '000123456789' });
    expect(screen.queryByRole('alert')).toBeNull();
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

// Review of 130 (12-20): more ways the band's prices or the form went wrong.
describe('Band details: the prices, reviewed', () => {
  it('only this device\'s copy of the prices: a logo change saves nothing and says so', async () => {
    state.pricesCached = true;
    renderHub();
    openEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your prices.");
    expect(updateBand).not.toHaveBeenCalled();
    expect(saveBandPricing).not.toHaveBeenCalled();
  });

  it('a home base picked earlier does not make a later name change wait for the prices', async () => {
    const view = renderHub();
    openEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Pick Queens' }));
    save();
    await waitFor(() => expect(saveBandPricing).toHaveBeenCalledTimes(1));
    expect(saveBandPricing.mock.calls[0][0]).toMatchObject({ band_origin_address: 'Queens, US', band_origin_lat: 40.73, band_origin_lng: -73.79 });
    // The band now has that home base; then the prices can't be read and only the name changes.
    state.home = 'Queens, US';
    view.rerender(hub());
    state.pricesFail = true;
    openEdit();
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Hudson Line NYC' } });
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalledTimes(2));
    expect(updateBand.mock.calls[1][1]).toMatchObject({ name: 'Hudson Line NYC' });
    expect(saveBandPricing).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('the price list is saved before the band, and a failed save says so in the form', async () => {
    state.pricingSaveFails = true;
    renderHub();
    openEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. Check your connection and try again.');
    // Nothing half-saved: the band keeps its logo when its quotes couldn't take the change.
    expect(updateBand).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /save details/i })).toBeTruthy();

    state.pricingSaveFails = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(updateBand).toHaveBeenCalled());
    expect(updateBand.mock.calls[0][1]).toHaveProperty('logo_url', null);
  });
});

describe('Band details: review 2 of 130', () => {
  it('the band\'s save fails after its quotes took the change: the quotes get their logo back, the form says so', async () => {
    state.bandSaveFails = true;
    state.quoteLogo = 'https://cdn.example.com/hudson-quotes.png';
    renderHub();
    openEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. Check your connection and try again.');
    await waitFor(() => expect(saveBandPricing).toHaveBeenCalledTimes(2));
    expect(saveBandPricing.mock.calls[0][0]).toMatchObject({ band_logo_url: '' });
    expect(saveBandPricing.mock.calls[1][0]).toMatchObject({ band_logo_url: 'https://cdn.example.com/hudson-quotes.png' });
  });

  it('Cancel forgets the edit: a place picked then cancelled is not saved with a later name change', async () => {
    renderHub();
    openEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Pick Queens' }));
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Not this one' } });
    fireEvent.click(screen.getByRole('button', { name: /^cancel$/i }));
    openEdit();
    expect((screen.getByLabelText('Band name') as HTMLInputElement).value).toBe('Hudson Line');
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Hudson Line NYC' } });
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalledTimes(1));
    expect(updateBand.mock.calls[0][1]).toMatchObject({ name: 'Hudson Line NYC', home_base_address: undefined });
    expect(saveBandPricing).not.toHaveBeenCalled();
  });
});

describe('Band details: a band whose price list was never saved (review 6 of 130)', () => {
  it('only the logo changes: the written list also gets the band\'s home base', async () => {
    state.pricesNeverSaved = true;
    state.quoteLogo = '';
    state.home = '48 Ingraham St, Brooklyn, NY';
    renderHub();
    openEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalledTimes(1));
    expect(saveBandPricing).toHaveBeenCalledTimes(1);
    expect(saveBandPricing.mock.calls[0][0]).toMatchObject({ band_logo_url: '', band_origin_address: '48 Ingraham St, Brooklyn, NY' });
  });

  it('only the home base changes: the written list also gets the band\'s logo', async () => {
    state.pricesNeverSaved = true;
    state.quoteLogo = '';
    renderHub();
    openEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Pick Queens' }));
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalledTimes(1));
    expect(saveBandPricing.mock.calls[0][0]).toMatchObject({
      band_origin_address: 'Queens, US',
      band_logo_url: 'https://cdn.example.com/hudson.png',
    });
  });

  it('the band\'s save fails: the list just written is taken back, no default list is written as the undo', async () => {
    state.pricesNeverSaved = true;
    state.quoteLogo = '';
    state.bandSaveFails = true;
    renderHub();
    openEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Remove logo' }));
    save();
    expect(await screen.findByRole('alert')).toHaveTextContent('Not saved. Check your connection and try again.');
    await waitFor(() => expect(clearBandPricingIfUnchanged).toHaveBeenCalledTimes(1));
    expect(clearBandPricingIfUnchanged.mock.calls[0][0]).toBe('b1');
    expect(clearBandPricingIfUnchanged.mock.calls[0][1]).toMatchObject({ band_logo_url: '' });
    expect(saveBandPricing).toHaveBeenCalledTimes(1);
  });
});

describe('the menu comes back when the hub closes (12-20 case 27)', () => {
  it('Edit on the band, then the hub closes: the tab bar is not kept away', () => {
    const { rerender } = renderHub();
    openEdit();
    expect(document.documentElement.hasAttribute('data-bw-form-open')).toBe(true);
    rerender(React.cloneElement(hub(), { isOpen: false }));
    expect(document.documentElement.hasAttribute('data-bw-form-open')).toBe(false);
  });
});
