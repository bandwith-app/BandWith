import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor, within } from '@testing-library/react';

// Codex on main (12-14): until the band's price list has loaded, the quote showed
// the app's default add-ons (with their default prices) and the tax word of the
// default currency: a New York band with nothing cached read "VAT" for a moment,
// and could pick, price and save an add-on the band doesn't sell. Made-up band
// and client (New York).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
const bandState = vi.hoisted(() => ({ band: { id: 'b1', name: 'Hudson Line', members: [] as unknown[] } }));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: bandState.band, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: bandState.band }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
// The band's recent venues (its gigs and quotes): two one-tap chips under Venue.
vi.mock('@/lib/recentVenues', async (orig) => ({
  ...(await orig<typeof import('@/lib/recentVenues')>()),
  getRecentVenues: async () => [
    { name: 'Teatro Dal Verme', city: 'Milano' },
    { name: 'Blue Note', city: 'Milano' },
  ],
}));
const pricing = vi.hoisted(() => ({
  release: [] as Array<() => void>,
  settings: {} as Record<string, unknown>,
  fallback: false,
  fallbacks: new WeakSet<object>(),
}));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return {
    ...real,
    isFallbackPricing: (s: object) => pricing.fallbacks.has(s),
    // Held until the test lets it land.
    getBandPricing: vi.fn(
      () =>
        new Promise((resolve) => {
          pricing.release.push(() => {
            const answer = { ...(real.DEFAULT_BAND_PRICING as object), ...pricing.settings };
            if (pricing.fallback) pricing.fallbacks.add(answer);
            resolve(answer);
          });
        }),
    ),
  };
});
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
// The route service: answers nothing, unless a test holds an answer back to release it.
const route = vi.hoisted(() => ({ km: null as number | null, held: [] as Array<() => void> }));
vi.mock('@/lib/services/location', () => ({
  calculateTravelDistance: vi.fn(() =>
    route.km == null
      ? Promise.resolve(null)
      : ((km: number) => new Promise((resolve) => route.held.push(() => resolve({ distanceKm: km }))))(route.km),
  ),
  venueFields: () => ({}),
}));
vi.mock('@/app/components/composer/Composer', async (orig) => ({
  ...(await orig<typeof import('@/app/components/composer/Composer')>()),
  useComposerLayout: () => ({ composer: true, landscape: true }),
}));

// Preview & send draws the client's PDF (canvas): two blank pages stand in for it.
const pdf = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock('@/lib/services/quotePdf', () => ({
  generateQuotePdf: (...args: unknown[]) => {
    pdf.calls.push(args);
    return Promise.resolve({ pageDataUrls: ['data:image/jpeg;base64,AA==', 'data:image/jpeg;base64,AA=='] });
  },
}));
vi.mock('@/lib/usePlan', async (orig) => ({
  ...(await orig<typeof import('@/lib/usePlan')>()),
  fetchBandPlan: () => Promise.resolve(null),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteCreationWizard } from '../QuoteCreationWizard';
import { WEDDING_SERVICE_PRESETS } from '@/lib/services/pricing';

afterEach(() => {
  cleanup();
  route.km = null;
  route.held = [];
  pricing.release = [];
  pricing.fallback = false;
  bandState.band = { id: 'b1', name: 'Hudson Line', members: [] };
  localStorage.clear();
});

const quote = {
  clientName: 'Maya Chen',
  clientEmail: 'maya@example.com',
  eventName: 'Chen wedding',
  eventType: 'wedding' as const,
  eventDate: '2027-06-12',
  eventTimeStart: '19:00',
  venueName: 'The Loft, Brooklyn',
  venueCity: 'Brooklyn',
};

const bandService = { id: 'srv-sax', name: 'Sax on the rooftop', price: 400, unit: 'flat', is_active: true };

async function openComposer(initialData: Record<string, unknown> = quote) {
  render(<QuoteCreationWizard initialData={initialData as never} onClose={vi.fn()} onCreate={vi.fn()} holdsDate={false} />);
  await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
}

async function land() {
  await act(async () => {
    const pending = pricing.release;
    pricing.release = [];
    pending.forEach((r) => r());
    await new Promise((r) => setTimeout(r, 20));
  });
}

const presetName = (WEDDING_SERVICE_PRESETS.find((s) => s.is_active) ?? WEDDING_SERVICE_PRESETS[0]).name;

describe('quote: nothing from the price list before it has loaded', () => {
  it('the default add-ons are not offered while the band’s list loads; the band’s own ones are, once it lands', async () => {
    pricing.settings = { country: 'US', currency: 'USD', custom_services: [bandService] };
    await openComposer();
    expect(screen.queryByRole('button', { name: new RegExp(presetName) })).toBeNull();
    expect(screen.queryByRole('button', { name: /Sax on the rooftop/ })).toBeNull();

    await land();
    expect(await screen.findByRole('button', { name: /Sax on the rooftop/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: new RegExp(presetName) })).toBeNull();
  }, 20_000);

  it('a New York band with nothing cached never reads VAT while the pricing loads, then reads Sales tax', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0 };
    await openComposer();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit billing & terms' }));
    expect(document.body.textContent).not.toMatch(/VAT|IVA/);
    expect(document.body.textContent).not.toMatch(/Sales tax/i);
    expect(screen.getAllByText('Tax exempt').length).toBeGreaterThan(0);

    await land();
    expect((await screen.findAllByText('Sales tax exempt')).length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/VAT/);
  }, 20_000);

  it('a band in Italy with nothing cached reads VAT once its pricing lands (no Sales tax on the way)', async () => {
    pricing.settings = { country: 'IT', currency: 'EUR', default_vat_rate: 22 };
    await openComposer();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit billing & terms' }));
    expect(document.body.textContent).not.toMatch(/Sales tax|VAT/);
    await land();
    expect((await screen.findAllByText('VAT exempt')).length).toBeGreaterThan(0);
  }, 20_000);

  it('a New York band with its country cached reads Sales tax at once, no neutral word on the way', async () => {
    localStorage.setItem('bandwith_pricing_settings_b1', JSON.stringify({ country: 'US', currency: 'USD' }));
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0 };
    await openComposer();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit billing & terms' }));
    expect(screen.getAllByText('Sales tax exempt').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('Tax exempt')).toEqual([]);
  }, 20_000);

  it('offline with nothing cached the answer is the app’s defaults: still no default add-on, no VAT', async () => {
    pricing.fallback = true;
    pricing.settings = {};
    await openComposer();
    await land();
    expect(screen.queryByRole('button', { name: new RegExp(presetName) })).toBeNull();
    expect(document.body.textContent).not.toMatch(/VAT|Sales tax/);
  }, 20_000);

  it('the preview keeps a neutral tax line while loading, so its lines add up to the total', async () => {
    pricing.settings = { country: 'US', currency: 'USD' };
    await openComposer();
    expect(document.body.textContent).toMatch(/Tax 21%/);
    expect(document.body.textContent).not.toMatch(/VAT/);
  }, 20_000);

  it('a saved quote’s add-on keeps its own price while the list loads', async () => {
    const preset = WEDDING_SERVICE_PRESETS.find((s) => s.unit === 'per_person')!;
    pricing.settings = { country: 'US', currency: 'USD' };
    const onCreate = vi.fn();
    render(
      <QuoteCreationWizard
        initialData={{ ...quote, id: 'q1', customItems: [{ id: preset.id, name: preset.name, price: 999, amount: 999, quantity: 1 }] } as never}
        onClose={vi.fn()}
        onCreate={onCreate}
        holdsDate={false}
      />,
    );
    await screen.findByText('Editing', undefined, { timeout: 10_000 });
    await new Promise((r) => setTimeout(r, 50));
    expect(document.body.textContent).toMatch(/Net €999/);
    expect(document.body.textContent).not.toMatch(new RegExp(`Net €${(preset.price * 4).toLocaleString('en-US')}\\b`));
  }, 20_000);

  it('after the band’s list landed, a later offline answer (the defaults) does not replace it', async () => {
    pricing.settings = { country: 'US', currency: 'USD', custom_services: [bandService] };
    const view = render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={vi.fn()} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    expect(await screen.findByRole('button', { name: /Sax on the rooftop/ })).toBeTruthy();

    // A roster refresh asks again; this time the answer is the offline fallback.
    bandState.band = { ...bandState.band, members: [{ user_id: 'u1', name: 'Lena P.', instrument: 'Keys', role: 'member' }] };
    pricing.fallback = true;
    pricing.settings = {};
    view.rerender(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={vi.fn()} holdsDate={false} />);
    await land();
    expect(screen.getByRole('button', { name: /Sax on the rooftop/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: new RegExp(presetName) })).toBeNull();
    expect(document.body.textContent).not.toMatch(/VAT/);
  }, 20_000);

  it('switching band drops the add-ons picked from the last band’s list (never saved at its prices)', async () => {
    pricing.settings = { country: 'US', currency: 'USD', custom_services: [bandService] };
    const onCreate = vi.fn();
    const view = render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    fireEvent.click(await screen.findByRole('button', { name: /Sax on the rooftop/ }));
    expect(document.body.textContent).toMatch(/\$400/);

    bandState.band = { id: 'b2', name: 'Velvet Static', members: [] };
    pricing.settings = { country: 'US', currency: 'USD', custom_services: [{ ...bandService, id: 'srv-horns', name: 'Horn section' }] };
    view.rerender(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await land();
    expect(await screen.findByRole('button', { name: /Horn section/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Sax on the rooftop/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    const saved = JSON.stringify(onCreate.mock.calls[0][0]);
    expect(saved).not.toMatch(/Sax on the rooftop|srv-sax/);
  }, 20_000);

  it('switching band drops a picked add-on even when the new band lists the same one at another price, and before its list lands', async () => {
    pricing.settings = { country: 'US', currency: 'USD', custom_services: [bandService] };
    const onCreate = vi.fn();
    const el = () => <QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />;
    const view = render(el());
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    fireEvent.click(await screen.findByRole('button', { name: /Sax on the rooftop/ }));

    // Band B sells the same add-on at $800; save before its list has even landed.
    bandState.band = { id: 'b2', name: 'Velvet Static', members: [] };
    pricing.settings = { country: 'US', currency: 'USD', custom_services: [{ ...bandService, price: 800 }] };
    view.rerender(el());
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    // The save waits for B's list (it would be priced from the defaults otherwise).
    expect(onCreate).not.toHaveBeenCalled();
    await land();
    await waitFor(() => expect(onCreate).toHaveBeenCalled());
    expect(JSON.stringify(onCreate.mock.calls[0][0])).not.toMatch(/srv-sax|Sax on the rooftop/);
  }, 20_000);

  it('back on a band whose list landed, an offline answer brings its list back, not the defaults', async () => {
    pricing.settings = { country: 'US', currency: 'USD', custom_services: [bandService] };
    const el = () => <QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={vi.fn()} holdsDate={false} />;
    const view = render(el());
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    expect(await screen.findByRole('button', { name: /Sax on the rooftop/ })).toBeTruthy();

    bandState.band = { id: 'b2', name: 'Velvet Static', members: [] };
    pricing.fallback = true;
    pricing.settings = {};
    view.rerender(el());
    await land();
    bandState.band = { id: 'b1', name: 'Hudson Line', members: [] };
    view.rerender(el());
    // Before b1's answer: b2's defaults are on screen, not b1's list: nothing offered.
    expect(screen.queryByRole('button', { name: new RegExp(presetName) })).toBeNull();
    await land();
    expect(await screen.findByRole('button', { name: /Sax on the rooftop/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: new RegExp(presetName) })).toBeNull();
  }, 20_000);
});

describe('quote: Save and Send wait for the band’s price list', () => {
  it('Save pressed before the list lands saves once it has, with the band’s currency, tax and deposit', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0, default_deposit_rate: 50 };
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(onCreate).not.toHaveBeenCalled();

    await land();
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const saved = onCreate.mock.calls[0][0];
    expect(saved.currency).toBe('USD');
    expect(saved.vatRate).toBe(0);
    expect(saved.depositPercentage).toBe(50);
  }, 20_000);

  it('offline with nothing cached the save does not go out on the defaults: it says why', async () => {
    pricing.settings = {};
    pricing.fallback = true;
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    // Save asks for the list again; still offline, the answer is the defaults again.
    await land();
    expect(onCreate).not.toHaveBeenCalled();
    expect((await screen.findByRole('alert')).textContent).toMatch(/price list/i);
    // The lineup says why it has no prices, rather than "loading" forever.
    expect(screen.getAllByText("Your price list isn't available offline.").length).toBeGreaterThan(0);
    expect(screen.queryByText('Loading your price list…')).toBeNull();
  }, 20_000);

  it('editing a saved quote saves at once: its currency, tax and deposit are its own', async () => {
    pricing.settings = { country: 'US', currency: 'USD' };
    const onCreate = vi.fn();
    const saved = { ...quote, id: 'q1', quoteNumber: 'Q-0042', currency: 'USD', vatRate: 0, depositPercentage: 25, baseFee: 999, status: 'DRAFT' };
    render(<QuoteCreationWizard initialData={saved as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await screen.findByText(/Editing/, undefined, { timeout: 10_000 });
    fireEvent.click(screen.getAllByRole('button', { name: /^Save$/ })[0]);
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0].depositPercentage).toBe(25);
  }, 20_000);

  it('editing a quote saved with no deposit keeps no deposit (not the 30% default)', async () => {
    pricing.settings = { country: 'US', currency: 'USD' };
    const onCreate = vi.fn();
    const saved = { ...quote, id: 'q2', quoteNumber: 'Q-0043', currency: 'USD', vatRate: 0, depositPercentage: 0, depositRequired: true, baseFee: 999, status: 'DRAFT' };
    render(<QuoteCreationWizard initialData={saved as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await screen.findByText(/Editing/, undefined, { timeout: 10_000 });
    fireEvent.click(screen.getAllByRole('button', { name: /^Save$/ })[0]);
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0].depositPercentage).toBe(0);
  }, 20_000);
});

describe('quote: lineup and production priced only from the band’s list', () => {
  it('the lineup chips wait for the list: no default Solo/Duo prices, then the band’s own packages', async () => {
    pricing.settings = {
      country: 'US',
      currency: 'USD',
      pricing_mode: 'flat_packages',
      lineup_packages: [{ id: 'pkg-4', name: 'Hudson four-piece', performanceType: 'full_band', musiciansCount: 4, flatPrice: 2400, is_active: true }],
    };
    await openComposer();
    for (const name of ['Solo', 'Duo', 'Trio', 'Full band']) {
      expect(screen.queryByRole('button', { name: new RegExp(`^${name}$`) }), name).toBeNull();
    }
    expect(screen.getAllByText('Loading your price list…').length).toBeGreaterThan(0);

    await land();
    expect(await screen.findByRole('button', { name: /Hudson four-piece/ })).toBeTruthy();
    expect(screen.queryByText('Loading your price list…')).toBeNull();
  }, 20_000);

  it('production can’t be priced from the defaults while the list loads; then the band’s own fee', async () => {
    pricing.settings = { country: 'US', currency: 'USD', production_standard_fee: 450, production_pro_fee: 900 };
    await openComposer();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit production & travel' }));
    const pro = () => screen.getAllByRole('radio', { name: 'Pro PA' })[0] as HTMLButtonElement;
    expect(pro().disabled).toBe(true);

    await land();
    await waitFor(() => expect(pro().disabled).toBe(false));
    fireEvent.click(pro());
    // Production billed apart: the fee is the band's Pro PA one.
    fireEvent.click(screen.getAllByRole('button', { name: 'Included in base' })[0]);
    // The field's label also holds the currency sign.
    const fee = (await screen.findAllByLabelText(/^Production fee/))[0] as HTMLInputElement;
    expect(fee.value).toBe('900');
  }, 20_000);
});

describe('quote: the price list sets the quote up once, from the band’s own list', () => {
  const pkgSettings = {
    country: 'US',
    currency: 'USD',
    default_deposit_rate: 50,
    pricing_mode: 'flat_packages',
    lineup_packages: [{ id: 'pkg-4', name: 'Hudson four-piece', performanceType: 'full_band', musiciansCount: 4, flatPrice: 2400, is_active: true }],
  };
  const members = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `m${i}`, user_id: `u${i}`, name: `Player ${i + 1}`, instrument: 'Guitar' }));

  it('an offline answer first does not set the quote up: the band’s list does, when it comes', async () => {
    pricing.settings = {};
    pricing.fallback = true;
    const onCreate = vi.fn();
    const el = (n: number) => (
      <QuoteCreationWizard initialData={quote as never} bandMembers={members(n) as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />
    );
    const view = render(el(4));
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();

    // Back online: the members' list refreshes and the band's own list lands.
    pricing.fallback = false;
    pricing.settings = pkgSettings;
    view.rerender(el(5));
    await land();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const saved = onCreate.mock.calls[0][0];
    expect(saved.baseFee).toBe(2400);
    expect(saved.depositPercentage).toBe(50);
  }, 20_000);

  it('a deposit picked by hand stays when the band’s list answers again', async () => {
    pricing.settings = pkgSettings;
    const onCreate = vi.fn();
    const el = (n: number) => (
      <QuoteCreationWizard initialData={quote as never} bandMembers={members(n) as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />
    );
    const view = render(el(4));
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit billing & terms' }));
    fireEvent.change(screen.getAllByLabelText('Booking deposit')[0], { target: { value: '20' } });

    view.rerender(el(5));
    await land();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0].depositPercentage).toBe(20);
  }, 20_000);
});

describe('quote: a waiting save is safe', () => {
  const el = (onCreate: () => void, extra: Record<string, unknown> = {}) => (
    <QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} {...extra} />
  );

  it('offline, then back online: Save asks again and saves with the band’s list', async () => {
    pricing.settings = {};
    pricing.fallback = true;
    const onCreate = vi.fn();
    render(el(onCreate));
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    pricing.fallback = false;
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0, default_deposit_rate: 50 };
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(onCreate).not.toHaveBeenCalled();
    await land();
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0]).toMatchObject({ currency: 'USD', vatRate: 0, depositPercentage: 50 });
  }, 20_000);

  it('a later press only holds a waiting save back: Share then Save draft saves a draft, once', async () => {
    pricing.settings = { country: 'US', currency: 'USD' };
    const onCreate = vi.fn();
    render(el(onCreate));
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    fireEvent.click(screen.getAllByRole('button', { name: 'Share' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await land();
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][1]).toMatchObject({ share: false });
    expect(onCreate.mock.calls[0][1].send).toBeUndefined();
  }, 20_000);

  it('a draft waiting for the list never becomes a Share', async () => {
    pricing.settings = { country: 'US', currency: 'USD' };
    const onCreate = vi.fn();
    render(el(onCreate));
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Share' })[0]);
    await land();
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][1]).toMatchObject({ share: false });
  }, 20_000);

  it('a travel fee typed while the list loads is the one saved, not one priced from the distance', async () => {
    pricing.settings = { country: 'IT', currency: 'EUR', travel_rate_per_km: 2, free_travel_radius_km: 0 };
    const onCreate = vi.fn();
    render(el(onCreate));
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit production & travel' }));
    fireEvent.click(screen.getAllByRole('radio', { name: 'Separate fee' }).slice(-1)[0]);
    fireEvent.change(screen.getAllByLabelText(/One-way distance in/)[0], { target: { value: '100' } });
    fireEvent.change(screen.getAllByLabelText(/^Travel fee/)[0], { target: { value: '150' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await land();
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0].travelFee).toBe(150);
  }, 20_000);

  it('back online, the list is asked for again by itself', async () => {
    pricing.settings = {};
    pricing.fallback = true;
    const onCreate = vi.fn();
    render(el(onCreate));
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    expect(screen.getAllByText("Your price list isn't available offline.").length).toBeGreaterThan(0);
    pricing.fallback = false;
    pricing.settings = { country: 'US', currency: 'USD', custom_services: [bandService] };
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await land();
    expect(await screen.findByRole('button', { name: /Sax on the rooftop/ })).toBeTruthy();
  }, 20_000);

  it('a save pressed for one band is dropped when the band changes before its list lands', async () => {
    pricing.settings = { country: 'US', currency: 'USD' };
    const onCreate = vi.fn();
    const view = render(el(onCreate));
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    bandState.band = { id: 'b2', name: 'Velvet Static', members: [] };
    view.rerender(el(onCreate));
    await land();
    await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
    expect(onCreate).not.toHaveBeenCalled();
  }, 20_000);

  it('a deposit picked by hand while the list loads is the one saved', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_deposit_rate: 50 };
    const onCreate = vi.fn();
    render(el(onCreate));
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit billing & terms' }));
    fireEvent.change(screen.getAllByLabelText('Booking deposit')[0], { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await land();
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0].depositPercentage).toBe(20);
  }, 20_000);

  it('a distance typed while the list loads is priced from the band’s rates once it lands', async () => {
    const band = { country: 'IT', currency: 'EUR', travel_rate_per_km: 2, free_travel_radius_km: 0 };
    pricing.settings = band;
    const onCreate = vi.fn();
    render(el(onCreate));
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    fireEvent.click(await screen.findByRole('button', { name: 'Edit production & travel' }));
    fireEvent.click(screen.getAllByRole('radio', { name: 'Separate fee' }).slice(-1)[0]);
    fireEvent.change(screen.getAllByLabelText(/One-way distance in/)[0], { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await land();
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const real = await vi.importActual<typeof import('@/lib/services/pricing')>('@/lib/services/pricing');
    const saved = onCreate.mock.calls[0][0];
    const bandFee = real.calculateTravelFeeFromSettings(saved.travelDistanceKm, Math.max(1, saved.musicians?.length || 0) || 1, { ...real.DEFAULT_BAND_PRICING, ...band } as never);
    const defaultsFee = real.calculateTravelFeeFromSettings(saved.travelDistanceKm, Math.max(1, saved.musicians?.length || 0) || 1, real.DEFAULT_BAND_PRICING);
    expect(saved.travelDistanceKm).toBeGreaterThan(100);
    expect(bandFee).not.toBe(defaultsFee);
    expect(saved.travelFee).toBe(bandFee);
  }, 20_000);
});

describe('quote: while a save waits, and across bands', () => {
  it('a waiting save holds the quote (it can’t change under it) and says it’s loading', async () => {
    pricing.settings = { country: 'US', currency: 'USD' };
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    const holding = () => screen.queryAllByRole('status').filter((el) => el.textContent === 'Loading your price list…');
    expect(holding()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    expect(holding().length).toBe(1);
    await land();
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(holding()).toEqual([]);
  }, 20_000);

  it('the multi-option comparison of one band is not kept on another band’s new quote', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0 };
    const onCreate = vi.fn();
    const el = () => <QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />;
    const view = render(el());
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit billing & terms' }));
    fireEvent.click(screen.getAllByRole('switch', { name: 'Multi-option proposal comparison table' })[0]);
    bandState.band = { id: 'b2', name: 'Velvet Static', members: [] };
    pricing.settings = { country: 'IT', currency: 'EUR', default_vat_rate: 22 };
    view.rerender(el());
    await land();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const saved = onCreate.mock.calls[0][0];
    expect(saved.includeProposalSummary).toBeFalsy();
    expect(saved.quoteOptions ?? []).toEqual([]);
  }, 20_000);

  it('number pickers: guests, sets, minutes and an option’s musicians are picked from a list (typing still works), and saved', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0, base_musician_rate: 300 };
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    const pickFrom = async (field: string, value: string) => {
      fireEvent.click(screen.getAllByRole('button', { name: `Pick from the list: ${field}` })[0]);
      const group = await screen.findByRole('radiogroup', { name: field });
      fireEvent.click(within(group).getByRole('radio', { name: value }));
      await waitFor(() => expect(screen.queryByRole('radiogroup', { name: field })).toBeNull());
    };
    await pickFrom('Guest count', '200');
    await pickFrom('Number of sets', '3');
    await pickFrom('Mins per set', '90 min');
    fireEvent.click(await screen.findByRole('button', { name: 'Edit billing & terms' }));
    fireEvent.click(screen.getAllByRole('switch', { name: 'Multi-option proposal comparison table' })[0]);
    await pickFrom('Musicians for option B', '7');
    // Typing next to the chevron still works.
    fireEvent.change((await screen.findAllByRole('spinbutton', { name: 'Discount for option C' }))[0], { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const saved = onCreate.mock.calls[0][0];
    expect(saved).toMatchObject({ guestCount: 200, numberOfSets: 3, setDuration: 90 });
    expect(saved.quoteOptions[1]).toMatchObject({ musiciansCount: 7 });
    expect(saved.quoteOptions[2]).toMatchObject({ discountPercent: 12 });
  }, 20_000);

  it('multi-option: A, B and C side by side with their prices and the client’s table; an edit is what is saved', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0, base_musician_rate: 300 };
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit billing & terms' }));
    fireEvent.click(screen.getAllByRole('switch', { name: 'Multi-option proposal comparison table' })[0]);
    const list = screen.getAllByRole('list', { name: 'Options side by side' })[0];
    const cards = within(list).getAllByTestId('quote-option-card');
    expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual(['Option A', 'Option B', 'Option C']);
    expect(within(cards[1]).getByTestId('quote-option-diff')).toHaveTextContent(/^\+\$[\d,]+ vs A$/);
    expect(screen.getAllByTestId('quote-options-client-preview')[0]).toBeInTheDocument();
    fireEvent.change(within(cards[2]).getByRole('spinbutton', { name: /Gross fee for option C/ }), { target: { value: '5000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const saved = onCreate.mock.calls[0][0];
    expect(saved.includeProposalSummary).toBe(true);
    expect(saved.quoteOptions).toHaveLength(3);
    expect(saved.quoteOptions[2]).toMatchObject({ grossFee: 5000, totalWithVat: 5000 });
  }, 20_000);

  it('Preview & send shows the client’s PDF, drawn from the band’s list, and Send to client saves and emails it', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0 };
    pdf.calls = [];
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    fireEvent.click(screen.getByRole('button', { name: 'Preview & send' }));
    // Nothing is drawn from the defaults while the band's list loads.
    await screen.findByText('Preparing the quote…', undefined, { timeout: 10_000 });
    expect(pdf.calls).toEqual([]);
    await land();
    expect(await screen.findByRole('img', { name: 'Page 2 of 2' })).toBeInTheDocument();
    expect(pdf.calls).toHaveLength(1);
    expect((pdf.calls[0][0] as { clientName: string }).clientName).toBe('Maya Chen');
    expect(onCreate).not.toHaveBeenCalled();
    screen.getByText('Saves the quote and emails maya@example.com the link to it, with the PDF.');
    fireEvent.click(screen.getByRole('button', { name: 'Send to client' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][1]).toEqual({ share: true, send: true });
  }, 20_000);

  // Audit 12-17 (02 #7), Duo shot: an option priced below the quote's extras
  // was stopped at Save, but Preview & send still drew the client's PDF of it
  // (a $300 total under $900 of lines). The preview stops at the same check.
  it('an option below the extras: Preview & send says so and draws nothing, Save draft saves nothing', async () => {
    pricing.settings = { country: 'US', currency: 'USD', default_vat_rate: 0, base_musician_rate: 300, custom_services: [bandService] };
    pdf.calls = [];
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    // A $400 add-on: every option's gross fee must be at least that.
    fireEvent.click(await screen.findByRole('button', { name: /Sax on the rooftop/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit billing & terms' }));
    fireEvent.click(screen.getAllByRole('switch', { name: 'Multi-option proposal comparison table' })[0]);
    const cards = within(screen.getAllByRole('list', { name: 'Options side by side' })[0]).getAllByTestId('quote-option-card');
    fireEvent.change(within(cards[0]).getByRole('spinbutton', { name: /Gross fee for option A/ }), { target: { value: '300' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Preview & send' })[0]);
    expect((await screen.findAllByText(/Option A is below the extras on this quote/)).length).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('img', { name: /Page 1 of/ })).toBeNull();
    expect(pdf.calls).toEqual([]);
    expect(onCreate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await new Promise((r) => setTimeout(r, 50));
    expect(onCreate).not.toHaveBeenCalled();
  }, 20_000);

  it('editing a saved quote with a fee of 0 and no musicians doesn’t set it up from the list', async () => {
    pricing.settings = { country: 'US', currency: 'USD', core_members_count: 4, base_musician_rate: 300 };
    const onCreate = vi.fn();
    const saved = { ...quote, id: 'q3', quoteNumber: 'Q-0044', currency: 'USD', vatRate: 0, depositPercentage: 30, baseFee: 0, status: 'DRAFT' };
    render(<QuoteCreationWizard initialData={saved as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await screen.findByText(/Editing/, undefined, { timeout: 10_000 });
    await land();
    fireEvent.click(screen.getAllByRole('button', { name: /^Save$/ })[0]);
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0].baseFee).toBe(0);
  }, 20_000);
});

describe('quote: travel worked out from the venue', () => {
  const band = { country: 'IT', currency: 'EUR', travel_rate_per_km: 2, free_travel_radius_km: 0, band_origin_address: 'Via Roma 1, Milano' };
  const releaseRoute = async () => {
    await act(async () => {
      const held = route.held;
      route.held = [];
      held.forEach((r) => r());
      await new Promise((r) => setTimeout(r, 20));
    });
  };

  it('Save while the venue’s distance is being worked out waits for its fee', async () => {
    pricing.settings = band;
    route.km = 120;
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    fireEvent.click(screen.getAllByRole('button', { name: 'Teatro Dal Verme' })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(onCreate).not.toHaveBeenCalled();
    await releaseRoute();
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const saved = onCreate.mock.calls[0][0];
    expect(saved.travelDistanceKm).toBe(120);
    expect(saved.travelFee).toBeGreaterThan(0);
  }, 20_000);

  it('a travel mode picked while the venue waits for the list is kept when its distance comes', async () => {
    pricing.settings = band;
    route.km = 120;
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />);
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    fireEvent.click(screen.getAllByRole('button', { name: 'Teatro Dal Verme' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit production & travel' }));
    fireEvent.click(screen.getAllByRole('radio', { name: 'Client arranged' }).slice(-1)[0]);
    await land();
    await releaseRoute();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0].travelMode).toBe('client_provided');
  }, 20_000);
});

describe('quote: a venue’s route that is out of date', () => {
  const band = { country: 'IT', currency: 'EUR', travel_rate_per_km: 2, free_travel_radius_km: 0, band_origin_address: 'Via Roma 1, Milano' };
  const el = (onCreate: () => void) => (
    <QuoteCreationWizard initialData={quote as never} onClose={vi.fn()} onCreate={onCreate} holdsDate={false} />
  );
  const release = async (newestFirst = false) => {
    await act(async () => {
      const held = newestFirst ? [...route.held].reverse() : route.held;
      route.held = [];
      held.forEach((r) => r());
      await new Promise((r) => setTimeout(r, 20));
    });
  };

  it('a distance typed while the venue’s route is on its way is the one saved', async () => {
    pricing.settings = band;
    route.km = 120;
    const onCreate = vi.fn();
    render(el(onCreate));
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    fireEvent.click(screen.getAllByRole('button', { name: 'Teatro Dal Verme' })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit production & travel' }));
    fireEvent.click(screen.getAllByRole('radio', { name: 'Separate fee' }).slice(-1)[0]);
    fireEvent.change(screen.getAllByLabelText(/One-way distance in/)[0], { target: { value: '50' } });
    await release();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const km = onCreate.mock.calls[0][0].travelDistanceKm;
    expect(km).not.toBe(120);
    expect(km).toBeCloseTo(80.47, 0); // 50 miles
  }, 20_000);

  it('another band picked while the route is on its way: the distance from its origin', async () => {
    pricing.settings = band;
    route.km = 120;
    const onCreate = vi.fn();
    const view = render(el(onCreate));
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    fireEvent.click(screen.getAllByRole('button', { name: 'Teatro Dal Verme' })[0]);
    bandState.band = { id: 'b2', name: 'Velvet Static', members: [] };
    route.km = 40;
    view.rerender(el(onCreate));
    await land();
    // The new band's route answers first, the old one late.
    await release(true);
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate.mock.calls[0][0].travelDistanceKm).toBe(40);
  }, 20_000);

  it('a route that never answers: Save says so after 15 s, and the next Save goes', async () => {
    pricing.settings = band;
    route.km = 120;
    const onCreate = vi.fn();
    render(el(onCreate));
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    fireEvent.click(screen.getAllByRole('button', { name: 'Teatro Dal Verme' })[0]);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
      await act(async () => { vi.advanceTimersByTime(15_100); });
      expect(screen.getByText(/The venue’s distance is taking a while|The venue's distance is taking a while/)).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
    expect(onCreate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
  }, 20_000);

  it('a route given up on leaves no distance from the venue before it', async () => {
    pricing.settings = band;
    route.km = 120;
    const onCreate = vi.fn();
    render(el(onCreate));
    await screen.findByText('TOTAL:', undefined, { timeout: 10_000 });
    await land();
    fireEvent.click(screen.getAllByRole('button', { name: 'Teatro Dal Verme' })[0]);
    await release();
    route.km = 300;
    fireEvent.click(screen.getAllByRole('button', { name: 'Blue Note' })[0]);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
      await act(async () => { vi.advanceTimersByTime(15_100); });
    } finally {
      vi.useRealTimers();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    const saved = onCreate.mock.calls[0][0];
    expect(saved.travelDistanceKm ?? 0).not.toBe(120);
    expect(saved.travelFee ?? 0).toBe(0);
  }, 20_000);
});

