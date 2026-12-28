/**
 * Final total audit #1: a gig keeps the currency its fee was stored in. The
 * band later switching its pricing to USD must not turn a €250 share into
 * $250 on the payout sheet, nor into a PayPal link asking for 250USD.
 * Made-up gig and people (New York).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, within } from '@testing-library/react';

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
  setPaid: vi.fn(async () => true),
  markAllPaid: vi.fn(async () => true),
  confirmReceived: vi.fn(async () => true),
  closeUnconfirmed: vi.fn(async () => true),
  prefs: vi.fn(),
  notes: vi.fn(async (_ids: string[]) => ({ data: [] as Record<string, unknown>[], error: null, supported: true })),
  receiptsSupported: true,
  openExternal: vi.fn(),
  members: [] as Record<string, unknown>[],
}));
vi.mock('@/lib/services/payouts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/payouts')>()),
  getEventPayoutPrefs: mocks.prefs,
  getPayoutNotes: (ids: string[]) => mocks.notes(ids),
}));
vi.mock('@/lib/nativeFiles', async (orig) => ({ ...(await orig<typeof import('@/lib/nativeFiles')>()), openExternal: mocks.openExternal }));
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
    paidSupported: true,
    payoutDetailsSupported: true,
    receiptsSupported: mocks.receiptsSupported,
    markAllPaid: mocks.markAllPaid,
    markingPaid: false,
    markError: null,
    reload: vi.fn(),
    setPaid: mocks.setPaid,
    settingPaid: null,
    confirmReceived: mocks.confirmReceived,
    confirming: false,
    closeUnconfirmed: mocks.closeUnconfirmed,
    closing: null,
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
import { setActiveCurrency } from '@/lib/currency';
import type { EventData } from '../EventCard';

const gig = (over: Partial<EventData>): EventData => ({
  id: 1,
  eventId: 'evt-a',
  band_id: 'band-1',
  title: 'Rooftop wedding',
  status: 'COMPLETED',
  eventType: 'wedding',
  date: '2026-11-28',
  time: '19:30',
  location: '230 Fifth Ave, New York',
  venueName: '230 Fifth',
  price: '1000',
  members: [],
  color: '#000',
  ...over,
});
const lineup = (over: Record<string, unknown> = {}) => [
  { userId: 'u-1', name: 'Maya Brooks', initials: 'MB', role: 'Guitar', fee: 300, status: 'confirmed', paidAt: null, receivedAt: null },
  { userId: 'u-2', name: 'Sam Ortiz', initials: 'SO', role: 'Bass', fee: 250, status: 'confirmed', paidAt: null, receivedAt: null, ...over },
];

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  setActiveCurrency('USD');
});

const feeSheet = async () => {
  fireEvent.click(screen.getByTestId('open-money'));
  const header = /^MUSICIANS · 0 SENT · 0 RECEIVED OF 2$/;
  await screen.findByText(header);
  const found = screen.getAllByRole('dialog').find((d) => within(d).queryByText(header));
  if (!found) throw new Error('No Fee & payouts sheet');
  return within(found);
};

describe('EventDetail: payouts in the gig’s own currency (final total audit #1)', () => {
  it('a € gig in a band now priced in USD: the sheet and the PayPal link stay in EUR', async () => {
    setActiveCurrency('USD');
    mocks.members = lineup();
    mocks.prefs.mockResolvedValue({ data: { 'u-2': { method: 'paypal', handle: 'samortiz' } }, error: null });
    render(<EventDetail event={gig({ paymentStatus: 'paid', currency: 'EUR' })} onClose={vi.fn()} isAdmin currentUserId="admin" />);
    const sheet = await feeSheet();
    fireEvent.click(sheet.getByRole('button', { name: 'Mark as sent: Sam Ortiz' }));
    await screen.findByTestId('pay-block');
    const paySheet = screen.getAllByRole('dialog').find((d) => within(d).queryByTestId('pay-block')) as HTMLElement;
    expect(paySheet.textContent).toContain('€250');
    expect(paySheet.textContent).not.toContain('$250');
    await act(async () => {
      fireEvent.click(within(paySheet).getByRole('button', { name: 'Open and pay' }));
    });
    expect(mocks.openExternal).toHaveBeenCalledWith('https://paypal.me/samortiz/250EUR');
  });

  it('a gig with no stored currency still uses the band’s', async () => {
    setActiveCurrency('USD');
    mocks.members = lineup();
    mocks.prefs.mockResolvedValue({ data: { 'u-2': { method: 'paypal', handle: 'samortiz' } }, error: null });
    render(<EventDetail event={gig({ paymentStatus: 'paid' })} onClose={vi.fn()} isAdmin currentUserId="admin" />);
    const sheet = await feeSheet();
    fireEvent.click(sheet.getByRole('button', { name: 'Mark as sent: Sam Ortiz' }));
    await screen.findByTestId('pay-block');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Open and pay' }));
    });
    expect(mocks.openExternal).toHaveBeenCalledWith('https://paypal.me/samortiz/250USD');
  });
});
