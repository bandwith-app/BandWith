import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, within } from '@testing-library/react';

// Dec 25: a place typed over another kept the first one's miles, and so its travel fee, up to the client.
// Made-up New York band and client. 10 km free, then $2 a km for the band.

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', location: 'Brooklyn, NY', members: [] }, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Hudson Line', members: [] } }),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown> & { DEFAULT_BAND_PRICING: object };
  const list = {
    ...real.DEFAULT_BAND_PRICING, country: 'US', currency: 'USD', default_vat_rate: 0, seasonal_pricing_enabled: false,
    band_origin_address: 'Brooklyn, NY', free_travel_radius_km: 10, default_travel_included: false,
  };
  return { ...real, getBandPricing: vi.fn(async () => list), calculateTravelFeeFromSettings: (km: number) => (km - 10) * 2 };
});
vi.mock('../BandPricingModal', async (orig) => {
  const { DEFAULT_BAND_PRICING } = await import('@/lib/services/pricing');
  const list = { ...DEFAULT_BAND_PRICING, country: 'US', currency: 'USD', free_travel_radius_km: 10, default_travel_included: false, band_origin_address: 'Beacon, NY' };
  return { ...(await orig<object>()), BandPricingModal: ({ onSaved }: { onSaved?: (s: unknown) => void }) => <button onClick={() => onSaved?.(list)}>new HQ</button> };
});
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
const route = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: route, venueFields: () => ({}), searchVenues: vi.fn(async () => []) }));
vi.mock('@/lib/recentVenues', async (orig) => ({
  ...(await orig<typeof import('@/lib/recentVenues')>()),
  getRecentVenues: async () => [{ name: 'Liberty Hall', city: 'Albany', address: '1 Main St' }],
}));
vi.mock('@/app/components/composer/Composer', async (orig) => ({
  ...(await orig<typeof import('@/app/components/composer/Composer')>()),
  useComposerLayout: () => ({ composer: false, landscape: false }),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { QuoteCreationWizard } from '../QuoteCreationWizard';
import { needsTravelCheck } from '@/lib/quoteTravelCheck';

const CHECK = 'Travel fee: check it, the place changed';
beforeEach(() => {
  route.mockReset();
  route.mockImplementation(async (_from: unknown, to: { address: string }) => (/Liberty|Main St/.test(to.address) ? { distanceKm: 60 } : null));
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
const place = () => screen.getByPlaceholderText('Venue or address') as HTMLInputElement;
const retype = async (name: string) => {
  fireEvent.focus(place());
  fireEvent.change(place(), { target: { value: name } });
  fireEvent.blur(place());
  await settle();
};
/** Liberty Hall, 60 km away: $100 of travel. */
async function open() {
  const onCreate = vi.fn();
  render(<QuoteCreationWizard initialData={{ eventDate: '2027-06-12' } as never} onClose={vi.fn()} onCreate={onCreate} />);
  await screen.findByText('New quote');
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'Liberty Hall' }));
  await settle();
  const save = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await settle();
    await settle();
    return onCreate.mock.calls.slice(-1)[0][0] as { id?: string; saveId?: string; travelFee: number; travelDistanceKm?: number; venueName: string; venueAddress?: string; venueCity?: string };
  };
  return { save };
}
const typeFee = async (fee: string) => {
  fireEvent.click(within(screen.getByTestId('quote-travel-sound')).getAllByRole('button')[0]);
  await settle();
  fireEvent.change(screen.getByLabelText('Travel fee'), { target: { value: fee } });
  await settle();
};

describe('a place typed over another', () => {
  it('the app finds it: the new miles and their fee, and it says so', async () => {
    const { save } = await open();
    route.mockImplementation(async () => ({ distanceKm: 110 }));
    await retype('Boston Garden Hall');
    expect(screen.getByTestId('quote-travel-changed').textContent).toBe('The place changed: travel is worked out again');
    const saved = await save();
    expect(saved).toMatchObject({ venueName: 'Boston Garden Hall', travelDistanceKm: 110, travelFee: 200 });
    // The first place's address goes with it.
    expect(saved.venueAddress).toBeFalsy();
    expect(saved.venueCity).toBeFalsy();
  });

  it('it cannot be found: the old miles and their fee go, and the quote says to check, also once it is saved', async () => {
    const { save } = await open();
    await retype('Uncle Ray’s barn');
    expect(screen.getByTestId('quote-travel-changed').textContent).toContain(CHECK);
    const saved = await save();
    expect(saved.travelDistanceKm).toBeUndefined();
    expect(saved.travelFee).toBe(0);
    expect(needsTravelCheck(saved.saveId)).toBe(true);
  });

  it.each([['found', { distanceKm: 110 }], ['not found', null]])('a fee typed by hand stays, with the same line (%s)', async (_, answer) => {
    const { save } = await open();
    await typeFee('75');
    route.mockImplementation(async () => answer);
    await retype('Boston Garden Hall');
    expect(screen.getByTestId('quote-travel-changed').textContent).toContain(CHECK);
    expect((await save()).travelFee).toBe(75);
  });

  it('miles or a fee typed after it: checked, the line goes', async () => {
    await open();
    await retype('Uncle Ray’s barn');
    fireEvent.change(screen.getByRole('spinbutton', { name: /One-way travel distance/ }), { target: { value: '12' } });
    await settle();
    expect(screen.queryByTestId('quote-travel-changed')).toBeNull();
  });

  it('saved straight from the keyboard, with no blur: still not the old fee', async () => {
    const { save } = await open();
    route.mockImplementation(async () => ({ distanceKm: 110 }));
    fireEvent.change(place(), { target: { value: 'Boston Garden Hall' } });
    expect((await save()).travelFee).toBe(200);
  });

  it('the same place spelled a bit differently: nothing changes', async () => {
    const { save } = await open();
    const asked = route.mock.calls.length;
    await retype('The Libery Hall, Albany');
    await retype('liberty hall');
    expect(screen.queryByTestId('quote-travel-changed')).toBeNull();
    expect(route.mock.calls.length).toBe(asked);
    expect(await save()).toMatchObject({ travelDistanceKm: 60, travelFee: 100, venueCity: 'Albany' });
  });

  it('Preview & send says it too, before the quote goes', async () => {
    await open();
    await retype('Uncle Ray’s barn');
    fireEvent.click(screen.getByRole('button', { name: 'Preview & send' }));
    expect(within(await screen.findByRole('dialog', { name: /Preview/ }, { timeout: 5000 })).getByText(CHECK)).toBeTruthy();
  });

  it('a saved quote: a fee its miles do not explain was written by a person, and stays', async () => {
    const onCreate = vi.fn();
    render(
      <QuoteCreationWizard
        initialData={{ id: 'q1', status: 'DRAFT', clientName: 'Rachel Kim', eventDate: '2027-06-12', venueName: 'Liberty Hall', venueCity: 'Albany', travelDistanceKm: 60, travelFee: 80, travelIncluded: false, travelMode: 'separate', musicians: [], baseFee: 1000 } as never}
        onClose={vi.fn()} onCreate={onCreate} />,
    );
    await settle();
    const field = screen.getByPlaceholderText('Venue or address');
    fireEvent.change(field, { target: { value: 'Uncle Ray’s barn' } });
    fireEvent.blur(field);
    await settle();
    expect(screen.getByTestId('quote-travel-changed').textContent).toContain(CHECK);
    // Checked, and right as it is.
    fireEvent.click(screen.getByRole('button', { name: 'Keep $80' }));
    expect(screen.queryByTestId('quote-travel-changed')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await settle();
    await settle();
    expect(onCreate.mock.calls.slice(-1)[0][0]).toMatchObject({ venueName: 'Uncle Ray’s barn', travelFee: 80 });
    expect(needsTravelCheck('q1')).toBe(false);
  });

  it('a new HQ from where the place is found: worked out, nothing left to check', async () => {
    await open();
    await retype('Uncle Ray’s barn');
    expect(screen.getByTestId('quote-travel-changed').textContent).toContain(CHECK);
    route.mockResolvedValue({ distanceKm: 30 });
    fireEvent.click(screen.getByRole('button', { name: /Travel, sound and hotel/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Change band HQ' }));
    fireEvent.click(await screen.findByText('new HQ'));
    await settle();
    expect(screen.queryByTestId('quote-travel-changed')).toBeNull();
  });

  it('a new quote started with its place ("Only a possible date?"): travel is worked out for it', async () => {
    const onCreate = vi.fn();
    render(<QuoteCreationWizard initialData={{ eventDate: '2027-06-12', venueName: 'Liberty Hall', venueCity: 'Albany' } as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('New quote');
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await vi.waitFor(() => expect(onCreate).toHaveBeenCalled(), { timeout: 4000 });
    expect(onCreate.mock.calls.slice(-1)[0][0]).toMatchObject({ venueName: 'Liberty Hall', travelDistanceKm: 60, travelFee: 100 });
    expect(route).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('quote-travel-changed')).toBeNull();
  });
});

// 359: New gig's "Only a possible date?" sends what was typed for the band along, for the held date.
describe('a quote started from a possible date', () => {
  it('hands "For the band" on with the save', async () => {
    const onCreate = vi.fn();
    const gigForBand = { set_count: 2, performance_minutes: 90, dress_code: 'Suits', notes: 'Ask for Nora.' };
    render(<QuoteCreationWizard initialData={{ eventDate: '2027-06-12', gigForBand } as never} onClose={vi.fn()} onCreate={onCreate} />);
    await screen.findByText('New quote');
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }));
    await settle();
    await settle();
    expect(onCreate.mock.calls.slice(-1)[0][0]).toMatchObject({ gigForBand });
  });
});
