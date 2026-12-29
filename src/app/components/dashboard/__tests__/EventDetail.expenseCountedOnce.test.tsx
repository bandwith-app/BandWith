/**
 * Final review of 1.0.37: a musician's $200 pay, sent or paid, and the same $200 typed on the gig as an
 * expense. Analytics said $800 of profit, the gig's page $600. One count for both (lib/moneyFlow), and the
 * expense's row says why it isn't added. Made-up gig (New York).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within, waitFor } from '@testing-library/react';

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
  deleteTransaction: vi.fn(),
  expenses: [] as Record<string, unknown>[],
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

vi.mock('@/lib/services/transactions', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/transactions')>()),
  getGigExpenses: async () => ({ data: mocks.expenses, error: null }),
  deleteTransaction: (id: string) => mocks.deleteTransaction(id),
}));

// Rendering the gig is slow on a loaded machine.
vi.setConfig({ testTimeout: 60_000 });

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const gig: EventData = {
  id: 1,
  eventId: 'evt-a',
  band_id: 'band-1',
  title: 'Rooftop wedding',
  status: 'CONFIRMED',
  eventType: 'wedding',
  date: '2026-11-28',
  time: '19:30',
  location: '230 Fifth Ave, New York',
  venueName: '230 Fifth',
  price: '1000',
  members: [],
  color: '#000',
};

import { moneyFlow, withoutTwice } from '@/lib/moneyFlow';
import { moneyOverview, parseOverviewRows } from '@/lib/moneyOverview';

const marta = (over: Record<string, unknown> = {}) => ({ userId: 'u-1', name: 'Marta C.', initials: 'MC', role: 'Bass', fee: 200, status: 'confirmed', paidAt: '2026-11-29T15:00:00Z', paidOn: '2026-11-29', receivedAt: null, ...over });
const typed = (over: Record<string, unknown> = {}) => ({ id: 'x200', title: 'Cash to Marta', amount: 200, category: 'OTHER', date: '2026-11-29', ...over });

/** The same gig in Analytics. */
const profit = () => {
  const rows = parseOverviewRows({
    gigs: [{ id: 'evt-a', title: gig.title, event_date: gig.date, status: 'confirmed', event_type: 'wedding', currency: 'USD', fee: 1000 }],
    payouts: mocks.members.map((m) => ({ event_id: 'evt-a', user_id: m.userId, name: m.name, status: m.status, fee: m.fee, paid_at: m.paidAt, paid_on: m.paidOn, received_at: m.receivedAt })),
    expenses: mocks.expenses.map((e) => ({ ...e, event_id: 'evt-a' })),
  });
  return moneyOverview(withoutTwice(rows, moneyFlow(rows, { year: 2026, currency: 'USD' })), { year: 2026, today: '2026-12-22', currency: 'USD' }).gigs[0].profit;
};
const open = async (over: Partial<EventData> = {}) => {
  render(<EventDetail event={{ ...gig, currency: 'USD', ...over } as EventData} onClose={vi.fn()} isAdmin currentUserId="admin" />);
  fireEvent.click(screen.getByTestId('open-money'));
  const list = (await screen.findAllByTestId('gig-expenses')).find((x) => within(x).queryAllByRole('button', { name: /^Edit / }).length > 0);
  return list!;
};
/** The band fund, on the page and in the sheet. */
const funds = () => screen.getAllByText(/^Band fund/).map((x) => x.parentElement!.textContent!.match(/\$([\d,.]+)/)![1]);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('a pay typed again as an expense of its gig', () => {
  for (const [state, receivedAt] of [['sent', null], ['confirmed', '2026-11-30T15:00:00Z']] as const)
    it(`${state}: the band fund is Analytics’ profit, and the row says it is counted once`, async () => {
      mocks.members = [marta({ receivedAt })];
      mocks.expenses = [typed(), typed({ id: 'x40', title: 'Parking', amount: 40, category: 'PARKING' })];
      const list = await open();
      expect(profit()).toBe(760);
      await waitFor(() => expect(funds()).toEqual(['760', '760']));
      expect(within(list).getByTestId('expense-once').textContent).toBe('Counted once: it’s Marta C.’s pay for Rooftop wedding, Nov 29.');
      expect(within(list).getByText(/EXPENSES · 2/).textContent).toContain('$40');
      expect(screen.getByText('Expenses (1)').parentElement!.textContent).toContain('$40');
      // Read with the row by a screen reader too.
      const row = within(list).getByRole('button', { name: 'Edit Cash to Marta' });
      expect(row.getAttribute('aria-describedby')!.split(' ').map((id) => document.getElementById(id)?.textContent).join(' ')).toContain('Counted once');
    });
  it('a cancelled gig, whose musicians were paid all the same: the same', async () => {
    mocks.members = [marta()];
    mocks.expenses = [typed()];
    // As the app hands it over: a cancelled gig reads as a draft, with its own mark.
    const list = await open({ status: 'DRAFT', cancelled: true } as Partial<EventData>);
    expect((await within(list).findByTestId('expense-once')).textContent).toContain('Counted once');
    expect(within(list).getByText(/EXPENSES · 1/).textContent).toContain('$0');
  });
  it('not sent yet, or another amount: it is an expense like any other', async () => {
    for (const [members, expenses, fund] of [[[marta({ paidAt: null, paidOn: null })], [typed()], '600'], [[marta()], [typed({ amount: 150 })], '650']] as const) {
      mocks.members = [...members];
      mocks.expenses = [...expenses];
      const list = await open();
      await waitFor(() => expect(funds()).toEqual([fund, fund]));
      expect(profit()).toBe(Number(fund));
      expect(within(list).queryByTestId('expense-once')).toBeNull();
      cleanup();
    }
  });
});
