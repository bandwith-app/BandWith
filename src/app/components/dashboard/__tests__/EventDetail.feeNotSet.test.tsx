/**
 * Dec 26, the evening walk: a played gig whose fee nobody typed said "Money $0" and
 * "Band fund · loss −$450", as if the band had played for free.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor, fireEvent, within } from '@testing-library/react';

// Every query resolves empty; the event row update and the lineup are mocked.
vi.mock('@/lib/supabase', () => {
  const builder = () => {
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') {
          const p = Promise.resolve({ data: null, error: null });
          return p.then.bind(p);
        }
        return b;
      },
      apply: () => b,
    });
    return b;
  };
  return { supabase: new Proxy({}, { get: () => () => builder() }) };
});
const mocks = vi.hoisted(() => ({
  updateEvent: vi.fn(),
  reloadMembers: vi.fn(),
  saveEventLineup: vi.fn(),
  members: [
    { userId: 'u-1', name: 'Maya Brooks', initials: 'MB', role: 'Guitar', fee: 0, status: 'confirmed' },
    { userId: 'u-2', name: 'Sam Ortiz', initials: 'SO', role: 'Bass', fee: 450, status: 'confirmed' },
  ],
}));
vi.mock('@/lib/services/events', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/events')>()),
  updateEvent: mocks.updateEvent,
}));
vi.mock('@/lib/services/eventMemberMoney', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/eventMemberMoney')>()),
  saveEventLineup: mocks.saveEventLineup,
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => null, useBand: () => ({ selectedBand: null, bands: [] }) }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({
    members: mocks.members,
    loading: false,
    error: null,
    paidSupported: false,
    markAllPaid: vi.fn(),
    markingPaid: false,
    markError: null,
    reload: mocks.reloadMembers,
  }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null, reload: vi.fn() }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const gig = (price: string, over: Partial<EventData> = {}): EventData => ({
  id: 1, eventId: 'evt-a', band_id: 'band-1', title: 'Rooftop wedding', status: 'CONFIRMED', eventType: 'gig',
  date: '2025-06-14', time: '21:00', location: 'Brooklyn', price, members: [], color: '#000', ...over,
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const page = async (event: EventData, isAdmin = true) => {
  render(<EventDetail event={event} onClose={vi.fn()} onEdit={vi.fn()} onChat={vi.fn()} isAdmin={isAdmin} currentUserId="u-1" />);
  await waitFor(() => expect(screen.getAllByText('Sam Ortiz').length).toBeGreaterThan(0));
};

describe('EventDetail: a gig whose fee was never set', () => {
  it('says so, with no loss; the payouts stay, and the admin sets it from there', async () => {
    await page(gig('0'));
    expect(screen.getAllByText('No fee set').length).toBeGreaterThan(0);
    expect(screen.queryByText(/^[$€]\s?0$/)).toBeNull();
    expect(screen.queryByText(/Band fund/)).toBeNull();
    expect(screen.getByText(/Musician payouts/).parentElement).toHaveTextContent(/[$€]450$/);
    fireEvent.click(screen.getByRole('button', { name: 'Set the fee' }));
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Edit fee' })).toBeInTheDocument());
  });

  it('a fee that is there keeps its amount, its pencil and its real loss', async () => {
    await page(gig('400'));
    expect(screen.queryByText('No fee set')).toBeNull();
    expect(screen.getByRole('button', { name: 'Edit fee' })).toBeInTheDocument();
    expect(screen.getByText('Band fund · loss').parentElement).toHaveTextContent('50');
  });

  it('Fee TBD keeps its own words, and has no loss either', async () => {
    await page(gig('0', { paymentStatus: 'tbd' }));
    expect(screen.queryByText('No fee set')).toBeNull();
    expect(screen.getAllByText('TBD').length).toBeGreaterThan(0);
    expect(screen.queryByText(/Band fund/)).toBeNull();
  });

  it('a member with no fee reads the same words, and nothing to set', async () => {
    await page(gig('0'), false);
    expect(screen.getAllByText('No fee set').length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Set the fee' })).toBeNull();
  });
});

describe('EventDetail: the money card adds up as it reads (F2)', () => {
  const row = (name: RegExp | string) => screen.getByText(name).parentElement;
  it('a fee with cents: all with cents', async () => {
    await page(gig('1999.49'));
    expect(screen.getAllByText(/^[$€]1,999\.49$/).length).toBeGreaterThan(0);
    expect(row(/Musician payouts/)).toHaveTextContent(/[$€]450\.00$/);
    expect(row('Band fund')).toHaveTextContent(/[$€]1,549\.49$/);
  });
  it('no cents anywhere: none written', async () => {
    await page(gig('1800'));
    expect(row('Band fund')).toHaveTextContent(/[$€]1,350$/);
    expect(document.body.textContent).not.toMatch(/\d\.00/);
  });
});

describe('EventDetail: a played gig, what comes next', () => {
  const next = () => screen.queryByRole('region', { name: 'Next step' });

  it('the client has not paid: Money, where it is marked', async () => {
    await page(gig('400'));
    const button = await waitFor(() => within(next()!).getByRole('button', { name: 'Money' }));
    expect(button).toHaveAccessibleDescription('The client · Not paid yet');
    fireEvent.click(button);
    const row = await screen.findByTestId('client-payment');
    expect(within(row).getByRole('button', { name: 'Mark as paid' })).toBeEnabled();
  });

  it('paid, no fee, or a member: nothing is asked', async () => {
    await page(gig('400', { paymentStatus: 'paid' }));
    expect(next()).toBeNull();
    cleanup();
    await page(gig('0'));
    expect(next()).toBeNull();
    cleanup();
    await page(gig('400'), false);
    expect(next()).toBeNull();
  });
});
