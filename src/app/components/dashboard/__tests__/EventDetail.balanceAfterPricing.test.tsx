/**
 * 183 (Dec 20 feedback): after "Set up payments" in the final balance sheet,
 * coming back from Pricing opens the balance sheet again (it then reads the
 * band's new payment details). The sheet itself is a stand-in here.
 * Made-up gig and people (New York area).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent } from '@testing-library/react';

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

vi.mock('@/app/components/event/QuoteSections', async (orig) => ({
  ...(await orig<typeof import('@/app/components/event/QuoteSections')>()),
  useLinkedQuote: () => ({
    quote: { id: 'q-1', status: 'ACCEPTED', clientName: 'Emma Parker', total: 3600, convertedToEventId: 'evt-a' },
    loading: false,
    error: null,
  }),
}));
vi.mock('@/app/components/quotes/BalanceRequestSheet', () => ({
  BalanceRequestSheet: ({ open, onOpenPricing }: { open: boolean; onOpenPricing?: () => void }) =>
    open ? (
      <div role="dialog" aria-label="Request balance">
        <button type="button" onClick={onOpenPricing}>
          Set up payments
        </button>
      </div>
    ) : null,
}));

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const gig: EventData = {
  id: 1,
  eventId: 'evt-a',
  band_id: 'band-1',
  title: 'Hudson Valley Wedding',
  status: 'CONFIRMED',
  eventType: 'wedding',
  date: '2026-12-26',
  time: '17:00',
  location: 'Glenwood Manor, Rhinebeck',
  venueName: 'Glenwood Manor',
  price: '3600',
  members: [],
  color: '#000',
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('EventDetail: back from "Set up payments" to the balance (183)', () => {
  it('the balance sheet opens again when Pricing closes', async () => {
    let afterClose: (() => void) | undefined;
    const onOpenBandSettings = vi.fn((after?: () => void) => {
      afterClose = after;
    });
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="admin" onOpenBandSettings={onOpenBandSettings} />);
    fireEvent.click(screen.getAllByRole('button', { name: /FINAL BALANCE/ })[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Set up payments' }));
    expect(onOpenBandSettings).toHaveBeenCalledTimes(1);
    // Pricing is over it: the sheet is closed meanwhile.
    expect(screen.queryByRole('dialog', { name: 'Request balance' })).toBeNull();
    expect(typeof afterClose).toBe('function');
    // Pricing closes (saved or not): the balance sheet is back.
    act(() => afterClose?.());
    expect(await screen.findByRole('dialog', { name: 'Request balance' })).toBeTruthy();
  });
});
