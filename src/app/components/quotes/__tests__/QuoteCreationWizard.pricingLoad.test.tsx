import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act } from '@testing-library/react';

// Codex on main (12-14): until the band's price list has loaded, the quote showed
// the app's default add-ons (with their default prices) and the tax word of the
// default currency: a New York band with nothing cached read "VAT" for a moment,
// and could pick, price and save an add-on the band doesn't sell. Made-up band
// and client (New York).

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
const pricing = vi.hoisted(() => ({ release: [] as Array<() => void>, settings: {} as Record<string, unknown>, fallback: false }));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  return {
    ...real,
    pricingIsFallback: vi.fn(() => pricing.fallback),
    // Held until the test lets it land.
    getBandPricing: vi.fn(
      () =>
        new Promise((resolve) => {
          pricing.release.push(() => resolve({ ...(real.DEFAULT_BAND_PRICING as object), ...pricing.settings }));
        }),
    ),
  };
});
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));
vi.mock('@/app/components/composer/Composer', async (orig) => ({
  ...(await orig<typeof import('@/app/components/composer/Composer')>()),
  useComposerLayout: () => ({ composer: true, landscape: true }),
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
  pricing.release = [];
  pricing.fallback = false;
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
    pricing.release.forEach((r) => r());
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
});
