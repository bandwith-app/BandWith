import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, act, waitFor, within } from '@testing-library/react';

// Block 7 wizard, second review (e6f890799): M1 a started quote never writes over the saved
// draft, L3 the hotel rate says when it is rounded, L5 the draft key waits for the user.
// Made-up New York band.

const band = vi.hoisted(() => ({ current: { id: 'b1', name: 'Hudson Line', members: [] as unknown[] } }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({
  useBand: () => ({ selectedBand: band.current, refreshMembers: vi.fn() }),
  useOptionalBand: () => ({ selectedBand: band.current }),
}));
const auth = vi.hoisted(() => ({ user: { id: 'u-me' } as { id: string } | null }));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: auth.user }) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/pricing', async (orig) => {
  const real = (await orig()) as Record<string, unknown> & { DEFAULT_BAND_PRICING: object };
  const list = {
    ...real.DEFAULT_BAND_PRICING,
    country: 'US',
    currency: 'USD',
    default_vat_rate: 0,
    default_validity_days: 21,
    seasonal_pricing_enabled: false,
    external_sub_rate: 150,
  };
  return { ...real, getBandPricing: vi.fn(async () => list) };
});
vi.mock('@/app/components/ui/TimePicker', () => ({ TimePicker: () => null }));
vi.mock('@/lib/services/location', () => ({ calculateTravelDistance: vi.fn(async () => null), venueFields: () => ({}) }));
vi.mock('@/lib/recentVenues', async (orig) => ({
  ...(await orig<typeof import('@/lib/recentVenues')>()),
  getRecentVenues: async () => [],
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
import { runGuarded } from '@/lib/unsavedGuard';

afterEach(() => {
  cleanup();
  localStorage.clear();
  auth.user = { id: 'u-me' };
  band.current = { id: 'b1', name: 'Hudson Line', members: [] };
});

const settle = (ms = 50) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const writeDelay = () => settle(700);
async function openNew(props: Record<string, unknown> = {}) {
  const onClose = vi.fn();
  const onCreate = vi.fn();
  const utils = render(<QuoteCreationWizard onClose={onClose} onCreate={onCreate} {...(props as object)} />);
  await screen.findByText('New quote');
  await settle();
  return { onClose, onCreate, ...utils };
}
const draftEntries = () =>
  Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) || '')
    .filter((k) => k.includes('quote-new'))
    .map((k) => [k.replace('bw:form-draft:v1:', ''), JSON.parse(localStorage.getItem(k) || '{}')?.value?.quote?.clientName] as const);
const typeClient = (name: string) => fireEvent.change(screen.getByPlaceholderText('Client full name'), { target: { value: name } });
const clientValue = () => (screen.getByPlaceholderText('Client full name') as HTMLInputElement).value;
const leaveADraft = async () => {
  const first = await openNew();
  typeClient('Maya Chen');
  await writeDelay();
  first.unmount();
};

describe('M1 (2nd review): a started quote never writes over the saved draft', () => {
  it('a calendar day start: typing keeps the old draft intact, and its own work goes under :started', async () => {
    await leaveADraft();
    await openNew({ initialData: { eventDate: '2027-06-12' } });
    typeClient('Rachel Kim');
    await writeDelay();
    const e = draftEntries();
    expect(e.find(([k]) => k.endsWith(':b1'))?.[1]).toBe('Maya Chen');
    expect(e.find(([k]) => k.endsWith(':b1:started'))?.[1]).toBe('Rachel Kim');
  });

  it('a to-do list start does not restore over it either, and leaves it intact', async () => {
    await leaveADraft();
    await openNew({ startedWithTasks: true });
    expect(clientValue()).toBe('');
    expect(screen.queryByTestId('quote-draft-restored')).toBeNull();
    typeClient('Rachel Kim');
    await writeDelay();
    expect(draftEntries().find(([k]) => k.endsWith(':b1'))?.[1]).toBe('Maya Chen');
  });

  it('the banner says so, and Open it asks first when the new quote has typing, then loads the old draft', async () => {
    await leaveADraft();
    await openNew({ initialData: { eventDate: '2027-06-12' } });
    expect(screen.getByTestId('quote-draft-saved-elsewhere').textContent).toMatch(/^Maya ChenYou have an unsaved draft from [A-Z][a-z]{2} \d{1,2}\.Open it$/);
    typeClient('Rachel Kim');
    await writeDelay();
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }));
    const sheet = (await screen.findByText('Save this quote as a draft?')).closest('[role="dialog"]') as HTMLElement;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Discard' }));
    await settle();
    expect(clientValue()).toBe('Maya Chen');
    expect(screen.getByTestId('quote-draft-restored')).toBeTruthy();
    expect(draftEntries().some(([k]) => k.endsWith(':started'))).toBe(false);
  });

  it('with nothing typed, Open it loads the old draft at once', async () => {
    await leaveADraft();
    await openNew({ initialData: { eventDate: '2027-06-12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Open it' }));
    await settle();
    expect(screen.queryByText('Save this quote as a draft?')).toBeNull();
    expect(clientValue()).toBe('Maya Chen');
  });
});

describe('L3 (2nd review): the hotel rate says when it is rounded', () => {
  const saved = {
    id: 'q-hotel', quoteNumber: 'Q-2026-0022', status: 'DRAFT', clientName: 'Northwind Conferences', eventName: 'Year-end gala',
    eventType: 'corporate', eventDate: '2027-01-07', currency: 'USD', vatRate: 0, vatExempt: true, baseFee: 3800,
    validUntil: '2099-12-01', accommodationMode: 'separate', accommodationNeeded: true, accommodationFee: 1000,
    accommodationRooms: 3, accommodationNights: 1,
  };
  it('a cent off: "(rounded)" after the rate; an exact sum: none', async () => {
    render(<QuoteCreationWizard startAt="validity" initialData={saved as never} onClose={vi.fn()} onCreate={vi.fn()} />);
    await screen.findByText('Editing');
    await settle();
    fireEvent.click(screen.getByTestId('quote-travel-sound').querySelector('h3 > button')!);
    await settle();
    const line = () => screen.getByTestId('quote-hotel-line').textContent || '';
    expect(line()).toContain('$333.33 (rounded) = $1,000');
    cleanup();
    render(<QuoteCreationWizard startAt="validity" initialData={{ ...saved, accommodationFee: 900 } as never} onClose={vi.fn()} onCreate={vi.fn()} />);
    await screen.findByText('Editing');
    await settle();
    fireEvent.click(screen.getByTestId('quote-travel-sound').querySelector('h3 > button')!);
    await settle();
    expect(line()).toContain('$300 = $900');
    expect(line()).not.toContain('rounded');
  });
});

describe('L5 (2nd review): the draft key is frozen on the first non-null value', () => {
  it('a cold start with the user still loading keeps its draft once the user is known', async () => {
    auth.user = null;
    const view = await openNew();
    typeClient('Maya Chen');
    auth.user = { id: 'u-me' };
    view.rerender(<QuoteCreationWizard onClose={vi.fn()} onCreate={vi.fn()} />);
    await writeDelay();
    expect(draftEntries().map(([, c]) => c)).toEqual(['Maya Chen']);
  });
});
