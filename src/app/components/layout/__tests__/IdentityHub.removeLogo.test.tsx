import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { APP_TOAST_EVENT } from '@/lib/appToast';

/**
 * Band details, the logo (12-06): "Remove logo" then Save left the logo in
 * place. The save sent `logo_url: undefined`, which changes nothing, and
 * wrote the old logo back to the quote branding. Removing writes null to the
 * band and empties the quotes' logo; a band that had no logo of its own
 * keeps the one its quotes have.
 */
const state = vi.hoisted(() => ({
  bandId: 'b1',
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
  description: null as string | null,
  // What the server answers to the band's update (276): null = as bands.ts on success in these tests.
  bandAnswer: null as null | ((updates: Record<string, unknown>) => { data: unknown; error: unknown }),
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
    if (state.bandAnswer) return state.bandAnswer(_updates);
    return { data: null, error: null };
  }),
);

const pose = vi.hoisted(() => ({ laptop: false }));
vi.mock('@/app/components/duo/FoldSplit', async (orig) => ({ ...(await orig<typeof import('@/app/components/duo/FoldSplit')>()), useLaptopPose: () => pose.laptop }));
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
    const band = { id: state.bandId, name: state.bandId === 'b1' ? 'Hudson Line' : 'Velvet Static', members: [], member_count: 5, user_role: state.isAdmin ? 'admin' : 'member', settings: state.settings, logo_url: state.logo, home_base_address: state.home, description: state.description };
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
  VenueAutocomplete: ({
    onSelect,
    inputId,
    value,
    onChange,
  }: {
    onSelect: (p: Record<string, unknown>) => void;
    inputId?: string;
    value?: string;
    onChange?: (v: string) => void;
  }) => (
    <>
      <input id={inputId} value={value ?? ''} onChange={(e) => onChange?.(e.target.value)} />
      <button type="button" onClick={() => onSelect({ name: 'Queens', city: 'Queens', country: 'US', latitude: 40.73, longitude: -73.79 })}>
        Pick Queens
      </button>
    </>
  ),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { IdentityHub } from '../IdentityHub';
import { runGuarded } from '@/lib/unsavedGuard';
import type { Band } from '@/app/data/bands';

beforeEach(() => {
  pickBand.mockClear();
  state.bandId = 'b1';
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
  state.description = null;
  state.bandAnswer = null;
  clearBandPricingIfUnchanged.mockClear();
  getBandPricing.mockClear();
  updateBand.mockClear();
  saveBandPricing.mockClear();
});
afterEach(cleanup);

const pickBand = vi.fn();
const OTHER = { id: 2, name: 'Velvet Static', role: 'ADMIN', initials: 'VS', members: 4, genre: '', plan: 'Free' } as Band;
const hub = (extra: Partial<React.ComponentProps<typeof IdentityHub>> = {}) => (
    <IdentityHub
      {...extra}
      isOpen
      onClose={() => {}}
      bands={[{ ...OTHER, id: 1, name: 'Hudson Line' }, OTHER]}
      selectedBand={{ id: 1, name: 'Hudson Line', role: state.isAdmin ? 'ADMIN' : 'MEMBER', initials: 'HL', members: 5, genre: '', plan: 'Free' } as Band}
      setSelectedBand={pickBand}
      entityCounts={{ templates: 0, documents: 0, inventory: 0, repertoire: 0 }}
      onEditBand={vi.fn()}
      onEntityDetailClick={vi.fn()}
      onAddEntity={vi.fn()}
      onOpenPricing={vi.fn()}
      onOpenBandSettings={vi.fn()}
    />
);
const renderHub = (extra: Partial<React.ComponentProps<typeof IdentityHub>> = {}) => render(hub(extra));

const bandCard = () => within(screen.getByRole('region', { name: 'Current band' }));
const openEdit = () => fireEvent.click(bandCard().getByRole('button', { name: /^edit band details$/i }));
const save = () => fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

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
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Hudson Line NYC' } });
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
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Hudson Line NYC' } });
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
    expect(screen.getByRole('button', { name: /save changes/i })).toBeTruthy();
  });

  it('opens closed otherwise', () => {
    renderHub();
    expect(screen.queryByRole('button', { name: /save changes/i })).toBeNull();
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
    expect(await screen.findByRole('alert')).toHaveTextContent('Band details not saved. Check your connection and try again.');
    // Nothing half-saved: the band keeps its logo when its quotes couldn't take the change.
    expect(updateBand).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /save changes/i })).toBeTruthy();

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
    expect(await screen.findByRole('alert')).toHaveTextContent('Band details not saved. Check your connection and try again.');
    await waitFor(() => expect(saveBandPricing).toHaveBeenCalledTimes(2));
    expect(saveBandPricing.mock.calls[0][0]).toMatchObject({ band_logo_url: '' });
    expect(saveBandPricing.mock.calls[1][0]).toMatchObject({ band_logo_url: 'https://cdn.example.com/hudson-quotes.png' });
  });

  it('Back and Discard forget the edit: a place picked then left is not saved with a later name change', async () => {
    renderHub();
    openEdit();
    fireEvent.click(screen.getByRole('button', { name: 'Pick Queens' }));
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Not this one' } });
    fireEvent.click(screen.getByRole('button', { name: 'Go back' }));
    // With changes, Back asks first (review): Discard forgets them.
    fireEvent.click(within(await screen.findByRole('dialog', { name: /without saving|save your changes/i })).getByRole('button', { name: 'Discard' }));
    openEdit();
    expect((screen.getByLabelText('Band name') as HTMLInputElement).value).toBe('Hudson Line');
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Hudson Line NYC' } });
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalledTimes(1));
    expect(updateBand.mock.calls[0][1]).toMatchObject({ name: 'Hudson Line NYC', home_base_address: null });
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
    expect(await screen.findByRole('alert')).toHaveTextContent('Band details not saved. Check your connection and try again.');
    await waitFor(() => expect(clearBandPricingIfUnchanged).toHaveBeenCalledTimes(1));
    expect(clearBandPricingIfUnchanged.mock.calls[0][0]).toBe('b1');
    expect(clearBandPricingIfUnchanged.mock.calls[0][1]).toMatchObject({ band_logo_url: '' });
    expect(saveBandPricing).toHaveBeenCalledTimes(1);
  });
});

describe('the menu stays while the band is edited (12-20 case 27)', () => {
  it('the page takes no bar away: on the Duo in Laptop pose Back lives in that bar', () => {
    renderHub();
    openEdit();
    expect(document.documentElement.hasAttribute('data-bw-form-open')).toBe(false);
  });
  it('Laptop pose: the title holds the Display and the fields start on the Deck', () => {
    renderHub();
    openEdit();
    expect(document.querySelector('form.bw-pane-detail.bw-fold-form > :first-child > header:first-child')).not.toBeNull();
  });
});

// Dec 20 feedback, block 2: 275 (an emptied city or bio came back), 276 (a
// detail the server kept as it was looked saved), 277 (another admin's save
// closed my form), 270 (Saved only when saved), 134 (a picture not taken
// said nothing).
describe('Band details: saved only when saved (Dec 20 feedback)', () => {
  it('275: an emptied city and bio are sent as empty, on the band and on its quotes', async () => {
    state.home = 'Brooklyn, NY';
    state.description = 'Four-piece from Brooklyn';
    renderHub();
    openEdit();
    fireEvent.change(screen.getByLabelText('Band bio / tagline (optional)'), { target: { value: '' } });
    fireEvent.change(document.getElementById('hub-band-city') as HTMLInputElement, { target: { value: '' } });
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalled());
    // Hub review: its point goes too, so quotes never measure travel from the old place.
    expect(updateBand.mock.calls[0][1]).toMatchObject({ description: null, home_base_address: null, home_base_latitude: null, home_base_longitude: null });
    await waitFor(() => expect(saveBandPricing).toHaveBeenCalled());
    expect(saveBandPricing.mock.calls[0][0]).toMatchObject({ band_origin_address: '', band_origin_lat: null, band_origin_lng: null });
  });

  it('276: the server keeps the old name: "Name not saved" by Save, with Try again; the form stays', async () => {
    state.bandAnswer = (u) => ({ data: { ...u, id: 'b1', name: 'Hudson Line' }, error: null });
    renderHub();
    openEdit();
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Velvet Static NYC' } });
    save();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Name not saved');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.getByLabelText('Band name')).toHaveValue('Velvet Static NYC');
    expect(screen.queryByText('Saved')).toBeNull();
  });

  it('276: a refused update (no row) is not saved either', async () => {
    state.bandAnswer = () => ({ data: null, error: { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' } });
    renderHub();
    openEdit();
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Velvet Static NYC' } });
    save();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('Not saved. You can’t change this anymore: ask a band admin.');
    expect(alert.textContent).not.toMatch(/JSON object/);
    // 219: the saved name, read-only, with no Save, and the reason stays once it all settled.
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(screen.getByRole('alert')).toBe(alert);
    const name = screen.getByLabelText('Band name');
    expect(name).toHaveValue('Hudson Line');
    expect(name).toBeDisabled();
    expect(screen.queryByRole('button', { name: /save changes/i })).toBeNull();
    expect(within(alert).getByRole('button', { name: 'Ask an admin' })).toBeTruthy();
  });

  it('219: a refusal on one band doesn’t lock the next one’s details', async () => {
    state.bandAnswer = () => ({ data: null, error: { code: 'PGRST116', message: 'no rows' } });
    const view = renderHub();
    openEdit();
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Velvet Static NYC' } });
    save();
    await screen.findByRole('alert');
    // The active band changes with the form open (a notification).
    state.bandId = 'b2';
    view.rerender(hub());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Ask an admin' })).toBeNull());
    openEdit();
    const name = await screen.findByLabelText('Band name');
    await waitFor(() => expect(name).toBeEnabled());
    expect(name).toHaveValue('Velvet Static');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: /save changes/i })).toBeTruthy();
  });

  describe('one band never reaches the other’s form', () => {
    const later = <T,>() => {
      let done!: (v: T) => void;
      let fail!: (e: unknown) => void;
      const promise = new Promise<T>((res, rej) => { done = res; fail = rej; });
      return { promise, done, fail };
    };
    const field = () => screen.getByLabelText('Band name') as HTMLInputElement;
    const toOther = (view: ReturnType<typeof renderHub>) => {
      state.bandId = 'b2';
      view.rerender(hub());
    };
    /** The band's name on top opens Switch band; a band picked there asks as AuthenticatedApp does (bandSwitchAsks.wiring). */
    const switchTo = (onSwitchBand: ReturnType<typeof vi.fn>) => {
      fireEvent.click(screen.getByRole('button', { name: /switch band/i }));
      expect(onSwitchBand).toHaveBeenCalledTimes(1);
      act(() => runGuarded(() => pickBand(OTHER)));
    };
    const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });

    it.each([
      ['a failure', { data: null, error: new Error('Failed to fetch') }],
      ['a refusal', { data: null, error: { code: 'PGRST116', message: 'no rows' } }],
    ])('a save that ends in %s after the switch: told with its band’s name, the new form untouched', async (_what, answer) => {
      const slow = later<typeof answer>();
      updateBand.mockImplementationOnce(() => slow.promise as never);
      const toasts: string[] = [];
      const onToast = (e: Event) => toasts.push(String((e as CustomEvent).detail?.message ?? ''));
      window.addEventListener(APP_TOAST_EVENT, onToast);
      const view = renderHub();
      openEdit();
      fireEvent.change(field(), { target: { value: 'Hudson Line NYC' } });
      save();
      await waitFor(() => expect(updateBand).toHaveBeenCalledTimes(1));
      toOther(view);
      openEdit();
      fireEvent.change(field(), { target: { value: 'Velvet Static Duo' } });
      await act(async () => { slow.done(answer); });
      await settle();
      window.removeEventListener(APP_TOAST_EVENT, onToast);
      expect(field()).toBeEnabled();
      expect(field()).toHaveValue('Velvet Static Duo');
      expect(screen.queryByRole('alert')).toBeNull();
      expect(toasts.join()).toMatch(/^Hudson Line: /);
    });

    it('a save that works after the switch doesn’t close the new form', async () => {
      const slow = later<{ data: unknown; error: null }>();
      updateBand.mockImplementationOnce(() => slow.promise as never);
      const view = renderHub();
      openEdit();
      fireEvent.change(field(), { target: { value: 'Hudson Line NYC' } });
      save();
      await waitFor(() => expect(updateBand).toHaveBeenCalledTimes(1));
      toOther(view);
      openEdit();
      fireEvent.change(field(), { target: { value: 'Velvet Static Duo' } });
      await act(async () => { slow.done({ data: null, error: null }); });
      // Long enough for a form that closes to be gone.
      await act(async () => { await new Promise((r) => setTimeout(r, 900)); });
      expect(field()).toHaveValue('Velvet Static Duo');
    });

    it('a logo that ends its upload after the switch is not the new band’s', async () => {
      const slow = later<string>();
      const { uploadBandBrandingAsset } = await import('@/lib/services/pricing');
      vi.mocked(uploadBandBrandingAsset).mockImplementationOnce(() => slow.promise);
      const view = renderHub();
      openEdit();
      const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
      fireEvent.change(input, { target: { files: [new File(['x'], 'logo.png', { type: 'image/png' })] } });
      toOther(view);
      openEdit();
      await act(async () => { slow.done('https://cdn.example.com/hudson-new.png'); });
      await settle();
      expect(document.querySelector('img[src*="hudson-new"]')).toBeNull();
      fireEvent.change(field(), { target: { value: 'Velvet Static NYC' } });
      save();
      await waitFor(() => expect(updateBand).toHaveBeenCalled());
      expect(JSON.stringify(updateBand.mock.calls)).not.toContain('hudson-new');
    });

    it('back on the first band while its save still runs: what is typed now stays', async () => {
      const slow = later<{ data: unknown; error: null }>();
      updateBand.mockImplementationOnce(() => slow.promise as never);
      const view = renderHub();
      openEdit();
      fireEvent.change(field(), { target: { value: 'Hudson Line NYC' } });
      save();
      await waitFor(() => expect(updateBand).toHaveBeenCalledTimes(1));
      // No picture can be picked while it saves: the form closes with it.
      expect(screen.getByRole('button', { name: 'Change' })).toBeDisabled();
      toOther(view);
      state.bandId = 'b1';
      view.rerender(hub());
      openEdit();
      fireEvent.change(field(), { target: { value: 'Hudson Line Trio' } });
      // The first save reaches the band: its new tagline comes in, my name stays.
      state.description = 'Soul from Hoboken';
      view.rerender(hub());
      await act(async () => { slow.done({ data: null, error: null }); });
      await act(async () => { await new Promise((r) => setTimeout(r, 900)); });
      expect(field()).toHaveValue('Hudson Line Trio');
    });

    it('Switch band, Save in the question: saved to the band it was typed for, then the other one opens', async () => {
      const onSwitchBand = vi.fn();
      renderHub({ onSwitchBand });
      openEdit();
      fireEvent.change(field(), { target: { value: 'Hudson Line NYC' } });
      switchTo(onSwitchBand);
      const question = await screen.findByRole('dialog');
      fireEvent.click(within(question).getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(pickBand).toHaveBeenCalledWith(OTHER));
      expect(updateBand.mock.calls).toHaveLength(1);
      expect(updateBand.mock.calls[0][0]).toBe('b1');
      expect(updateBand.mock.calls[0][1]).toMatchObject({ name: 'Hudson Line NYC' });
    });

    it('another band picked in Switch band: asks first when something is typed', async () => {
      const onSwitchBand = vi.fn();
      renderHub({ onSwitchBand });
      openEdit();
      fireEvent.change(field(), { target: { value: 'Hudson Line NYC' } });
      switchTo(onSwitchBand);
      expect(pickBand).not.toHaveBeenCalled();
      fireEvent.click(await screen.findByRole('button', { name: 'Discard' }));
      await waitFor(() => expect(pickBand).toHaveBeenCalledWith(OTHER));
    });

    it('opened straight from Band settings: a refusal doesn’t lock the next band', async () => {
      state.bandAnswer = () => ({ data: null, error: { code: 'PGRST116', message: 'no rows' } });
      const view = renderHub({ startEditingBand: true });
      fireEvent.change(field(), { target: { value: 'Hudson Line NYC' } });
      save();
      await screen.findByRole('alert');
      state.isAdmin = false;
      view.rerender(hub({ startEditingBand: true }));
      state.isAdmin = true;
      state.bandId = 'b2';
      view.rerender(hub({ startEditingBand: true }));
      await settle();
      expect(field()).toBeEnabled();
      expect(field()).toHaveValue('Velvet Static');
    });
  });

  it('277: another admin saves while I type: the form stays, my text stays, their change shows', async () => {
    state.home = 'Brooklyn, NY';
    state.description = 'Funk band';
    const view = renderHub();
    openEdit();
    fireEvent.change(screen.getByLabelText('Band bio / tagline (optional)'), { target: { value: 'Four-piece from Brooklyn' } });
    state.home = 'Queens, NY';
    view.rerender(hub());
    expect(await screen.findByText('Another admin just changed the city.')).toBeTruthy();
    expect(screen.getByLabelText('Band bio / tagline (optional)')).toHaveValue('Four-piece from Brooklyn');
    expect((document.getElementById('hub-band-city') as HTMLInputElement).value).toBe('Queens, NY');
    expect(screen.getByRole('button', { name: /save changes/i })).toBeTruthy();
  });

  it('134: a picture that can’t be used says why under the logo, with Choose another', async () => {
    const { uploadBandBrandingAsset } = await import('@/lib/services/pricing');
    vi.mocked(uploadBandBrandingAsset).mockRejectedValueOnce(new Error('Image too large'));
    renderHub();
    openEdit();
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'huge.png', { type: 'image/png' })] } });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('This picture is too large. Choose a smaller one.');
    expect(within(alert).getByRole('button', { name: 'Choose another' })).toBeTruthy();
  });

  it('typed in the band details: another tab asks first; Discard goes there', async () => {
    const onClose = vi.fn();
    render(
      <IdentityHub
        isOpen
        onClose={onClose}
        bands={[]}
        selectedBand={{ id: 1, name: 'Hudson Line', role: 'ADMIN', initials: 'HL', members: 5, genre: '', plan: 'Free' } as Band}
        setSelectedBand={() => {}}
        entityCounts={{ templates: 0, documents: 0, inventory: 0, repertoire: 0 }}
        onEditBand={vi.fn()}
        onEntityDetailClick={vi.fn()}
        onAddEntity={vi.fn()}
        onOpenPricing={vi.fn()}
        onOpenBandSettings={vi.fn()}
      />,
    );
    openEdit();
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Velvet Static NYC' } });
    // The tabs are the way out of Band: each runs through runGuarded (AuthenticatedApp).
    act(() => runGuarded(onClose));
    const q = await screen.findByRole('dialog', { name: 'Save your changes?' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(q).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });
});


describe('Band details: leaving the hub with changes (review)', () => {
  it('another tab asks; after Discard nothing is left asking: the next move goes at once', async () => {
    render(<IdentityHub {...(hub().props as React.ComponentProps<typeof IdentityHub>)} />);
    openEdit();
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Not this one' } });
    const left = vi.fn();
    act(() => runGuarded(left));
    expect(left).not.toHaveBeenCalled();
    fireEvent.click(within(await screen.findByRole('dialog', { name: /without saving|save your changes/i })).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(left).toHaveBeenCalledTimes(1));
    const go = vi.fn();
    runGuarded(go);
    expect(go).toHaveBeenCalledTimes(1);
  });

  it('is its own page, as Edit profile; its Back with changes asks before leaving', async () => {
    renderHub();
    openEdit();
    const page = screen.getByRole('form', { name: 'Edit band details' });
    expect(screen.getByRole('region', { name: 'Current band' }).contains(page)).toBe(false);
    expect(page.classList.contains('bw-identity-detail')).toBe(true);
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Not this one' } });
    fireEvent.click(within(page).getByRole('button', { name: 'Go back' }));
    expect(await screen.findByRole('dialog', { name: /without saving|save your changes/i })).toBeTruthy();
    expect((screen.getByLabelText('Band name') as HTMLInputElement).value).toBe('Not this one');
  });
});

describe('Band details: a retyped home base (re-review)', () => {
  it('a new place with no picked point drops the old point on the band too', async () => {
    state.home = 'Brooklyn, NY';
    renderHub();
    openEdit();
    fireEvent.change(document.getElementById('hub-band-city') as HTMLInputElement, { target: { value: 'Hoboken, NJ' } });
    save();
    await waitFor(() => expect(updateBand).toHaveBeenCalled());
    expect(updateBand.mock.calls[0][1]).toMatchObject({ home_base_address: 'Hoboken, NJ', home_base_latitude: null, home_base_longitude: null });
  });
});

describe('Band details on the Duo as a laptop', () => {
  afterEach(() => {
    pose.laptop = false;
  });

  it('logo and color are on the upright half with the title, the fields on the Deck: none waits under the dock', () => {
    pose.laptop = true;
    renderHub();
    openEdit();
    const [display, deck] = [...screen.getByRole('form', { name: 'Edit band details' }).children] as HTMLElement[];
    expect(within(display).getByRole('heading', { name: 'Edit band details' })).toBeTruthy();
    expect(within(display).getByRole('button', { name: /Upload|Change/ })).toBeTruthy();
    expect(within(display).getAllByRole('radio').length).toBeGreaterThan(1);
    expect(within(deck).queryAllByRole('radio')).toEqual([]);
    expect([...deck.querySelectorAll('input:not([type="file"])')].map((i) => i.id)).toEqual(['hub-band-name', 'hub-band-city', 'hub-band-bio']);
  });

  it('folded while a picture is being chosen, the picture still arrives: its input stays the same', () => {
    renderHub();
    openEdit();
    const form = screen.getByRole('form', { name: 'Edit band details' });
    const before = form.querySelector('input[type="file"]');
    expect(within(form.children[0] as HTMLElement).queryAllByRole('radio')).toEqual([]);
    pose.laptop = true;
    fireEvent.change(screen.getByLabelText('Band name'), { target: { value: 'Hudson Line NYC' } });
    expect(within(form.children[0] as HTMLElement).getAllByRole('radio').length).toBeGreaterThan(1);
    expect(form.querySelector('input[type="file"]')).toBe(before);
  });
});
