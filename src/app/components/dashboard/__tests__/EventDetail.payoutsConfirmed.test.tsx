/**
 * M1 (migration 221) on the gig: the musicians' shares stay locked until the
 * client has paid in full (admins only), "Pay" opens the sheet with the
 * musician's own method, and a member confirms with "Received".
 * Made-up gig and people (New York).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeAll, afterAll } from 'vitest';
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
  received: vi.fn(async () => ({ deposit: null as number | null, other: 0 })),
  markAllPaid: vi.fn(async () => true),
  confirmReceived: vi.fn(async () => true),
  closeUnconfirmed: vi.fn(async () => true),
  prefs: vi.fn(),
  setGigPaid: vi.fn(async (_id: string, _paid: boolean) => ({ error: null })),
  updated: vi.fn(),
  notes: vi.fn(async (_ids: string[]) => ({ data: [] as Record<string, unknown>[], error: null, supported: true })),
  receiptsSupported: true,
  members: [] as Record<string, unknown>[],
}));
vi.mock('@/lib/services/payouts', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/payouts')>()),
  getEventPayoutPrefs: mocks.prefs,
  getPayoutNotes: (ids: string[]) => mocks.notes(ids),
}));
vi.mock('@/lib/services/gigPayment', async (orig) => ({ ...(await orig<typeof import('@/lib/services/gigPayment')>()), setGigPaid: mocks.setGigPaid, receivedOnQuote: mocks.received }));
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
import type { EventData } from '../EventCard';

// These gigs are of late 2026: read in December, whatever day the tests run (in January a date says its year).
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-20T17:00:00Z') }); });
afterAll(() => { vi.useRealTimers(); });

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
  mocks.receiptsSupported = true;
  mocks.notes.mockReset();
  mocks.notes.mockImplementation(async () => ({ data: [], error: null, supported: true }));
});

const feeSheet = async () => {
  fireEvent.click(screen.getByTestId('open-money'));
  // UX audit 12-15 D-5: with receipts on the header counts sent and confirmed apart.
  const header = /^MUSICIANS · (\d SENT · )?0 RECEIVED OF 2$/;
  await screen.findByText(header);
  const found = screen.getAllByRole('dialog').find((d) => within(d).queryByText(header));
  if (!found) throw new Error('No Fee & payouts sheet');
  return within(found);
};

describe('EventDetail: payouts paid and confirmed (221)', () => {
  it('client not settled → no "Mark as sent", no "Mark all as sent": the payment is marked first', async () => {
    mocks.members = lineup();
    mocks.prefs.mockResolvedValue({ data: {}, error: null });
    render(<EventDetail event={gig({ paymentStatus: 'partial' })} onClose={vi.fn()} onEventUpdated={mocks.updated} isAdmin currentUserId="admin" />);
    const sheet = await feeSheet();
    expect(sheet.queryByTestId('shares-locked')).toBeNull();
    expect(sheet.queryByRole('button', { name: /Mark as sent/ })).toBeNull();
    fireEvent.click(sheet.getByRole('button', { name: 'Mark as paid' }));
    await vi.waitFor(() => expect(mocks.setGigPaid).toHaveBeenCalledWith('evt-a', true));
    await vi.waitFor(() => expect(mocks.updated).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Mark all as sent' })).toBeNull();
    // Nor is paying them the next thing to do on the gig: the client's payment is.
    const next = within(screen.getByTestId('ed-primary-bar'));
    expect(next.queryByText('Mark as sent')).toBeNull();
    expect(next.getByRole('button', { name: 'Money', hidden: true })).toBeInTheDocument();
  });

  // $500 typed as "Other payments" with the balance: Money said $410 left, the gig "Not paid yet" or $910.
  it('what the client paid besides the deposit is on the gig too, also when it comes in while the gig is open', async () => {
    mocks.members = lineup();
    mocks.prefs.mockResolvedValue({ data: {}, error: null });
    for (const [over, was, now] of [[{ depositPaid: true, depositAmount: 90 }, '$90 paid, $910 still to collect', '$590 paid, $410 still to collect'], [{}, 'Not paid yet', '$500 paid, $500 still to collect']] as const) {
      const deposit = 'depositPaid' in over ? 90 : null;
      mocks.received.mockResolvedValue({ deposit, other: 0 });
      render(<EventDetail event={gig({ currency: 'USD', paymentStatus: 'pending', quoteId: 'q-1', ...over })} onClose={vi.fn()} isAdmin currentUserId="admin" />);
      const sheet = await feeSheet();
      expect(within(sheet.getByTestId('client-payment')).getByText(was)).toBeTruthy();
      mocks.received.mockResolvedValue({ deposit, other: 500 });
      await act(async () => void window.dispatchEvent(new Event('bw:quote-changed')));
      expect(within(sheet.getByTestId('client-payment')).getByText(now)).toBeTruthy();
      cleanup();
    }
  });

  // Dec 26: marked paid, then cancelled and given back. Once the toast had gone, nothing could take it back and the
  // whole fee stayed in the money received.
  it('a cancelled gig marked paid keeps its Undo, also with the fee put to 0; not paid, there is nothing to mark', async () => {
    mocks.members = lineup();
    mocks.prefs.mockResolvedValue({ data: {}, error: null });
    for (const price of ['1000', '0']) {
      render(<EventDetail event={gig({ status: 'DRAFT', cancelled: true, price, paymentStatus: 'paid' })} onClose={vi.fn()} onEventUpdated={mocks.updated} isAdmin currentUserId="admin" />);
      const sheet = await feeSheet();
      fireEvent.click(within(sheet.getByTestId('client-payment')).getByRole('button', { name: 'Undo' }));
      await vi.waitFor(() => expect(mocks.setGigPaid).toHaveBeenLastCalledWith('evt-a', false));
      cleanup();
    }
    render(<EventDetail event={gig({ status: 'DRAFT', cancelled: true, paymentStatus: 'pending' })} onClose={vi.fn()} isAdmin currentUserId="admin" />);
    expect((await feeSheet()).queryByTestId('client-payment')).toBeNull();
  });

  it('no fee set, or to be discussed: nothing to mark as paid', async () => {
    mocks.members = lineup();
    mocks.prefs.mockResolvedValue({ data: {}, error: null });
    for (const over of [{ price: '0', paymentStatus: 'pending' as const }, { paymentStatus: 'tbd' as const }]) {
      render(<EventDetail event={gig(over)} onClose={vi.fn()} isAdmin currentUserId="admin" />);
      const sheet = await feeSheet();
      expect(sheet.queryByTestId('client-payment')).toBeNull();
      cleanup();
    }
  });

  // Money's profit counts it (moneyOverview): the gig said 450, Money 650.
  it('paid over the price and said so: the band fund has it, also with the price at 0; not said, the price counts', async () => {
    mocks.members = lineup();
    mocks.prefs.mockResolvedValue({ data: {}, error: null });
    for (const [over, fund] of [[{ keptAmount: 1200 }, '$650'], [{ keptAmount: null }, '$450'], [{ price: '0', keptAmount: 1200 }, '$650']] as const) {
      render(<EventDetail event={gig({ currency: 'USD', paymentStatus: 'paid', paidAmount: 1200, paidLaterAmount: null, ...over })} onClose={vi.fn()} isAdmin currentUserId="admin" />);
      const sheet = await feeSheet();
      expect(sheet.getByText(/^Band fund/).parentElement!.textContent, fund).toContain(fund);
      cleanup();
    }
  });

  it('client paid in full → "Pay" opens the sheet with the musician’s own method', async () => {
    mocks.members = lineup();
    mocks.prefs.mockResolvedValue({ data: { 'u-2': { method: 'venmo', handle: 'sam-ortiz' } }, error: null });
    // A New York gig in dollars: Venmo pays only in USD (simulator gate 12-18 #1).
    render(<EventDetail event={gig({ paymentStatus: 'paid', currency: 'USD' })} onClose={vi.fn()} isAdmin currentUserId="admin" />);
    const sheet = await feeSheet();
    expect(sheet.queryByTestId('shares-locked')).toBeNull();
    expect(screen.getAllByRole('button', { name: 'Mark all as sent' }).length).toBeGreaterThan(0);
    fireEvent.click(sheet.getByRole('button', { name: 'Mark as sent: Sam Ortiz' }));
    const block = within(await screen.findByTestId('pay-block'));
    expect(mocks.prefs).toHaveBeenCalledWith('evt-a');
    expect(block.getByText('Venmo · sam-ortiz')).toBeTruthy();
    expect(block.getByText('Rooftop wedding · Nov 28')).toBeTruthy();
    expect(block.getByRole('button', { name: 'Open and pay' })).toBeTruthy();
    await act(async () => {
      fireEvent.click(within(block.getByRole('button', { name: 'Open and pay' }).closest('[role="dialog"]') as HTMLElement).getByRole('button', { name: 'Mark as sent' }));
    });
    expect(mocks.setPaid).toHaveBeenCalledWith('u-2', true, expect.objectContaining({ method: 'venmo' }));
  });

  it('a member is never told about the client’s payment, and confirms a payout sent to them', async () => {
    mocks.members = lineup({ paidAt: '2026-11-30T15:00:00Z', paidMethod: 'zelle', paidOn: '2026-11-30' });
    render(<EventDetail event={gig({ paymentStatus: 'partial' })} onClose={vi.fn()} isAdmin={false} currentUserId="u-2" />);
    fireEvent.click(screen.getByTestId('open-money'));
    const own = within(await screen.findByTestId('own-payout'));
    expect(own.getByText('Sent · Zelle · Nov 30')).toBeTruthy();
    expect(screen.queryByTestId('shares-locked')).toBeNull();
    expect(mocks.prefs).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(own.getByRole('button', { name: 'Received' }));
    });
    expect(mocks.confirmReceived).toHaveBeenCalled();
  });

  it('30 days with no "Received": the admin closes the payout, after saying yes', async () => {
    // Sent in January: long past 30 days whenever this runs.
    mocks.members = lineup({ paidAt: '2026-01-05T15:00:00Z', paidMethod: 'zelle', paidOn: '2026-01-05' });
    mocks.prefs.mockResolvedValue({ data: {}, error: null });
    render(<EventDetail event={gig({ paymentStatus: 'paid', date: '2026-01-03' })} onClose={vi.fn()} isAdmin currentUserId="admin" />);
    const sheet = await feeSheet();
    expect(sheet.getByText('No “Received” in 30 days')).toBeTruthy();
    fireEvent.click(sheet.getByRole('button', { name: 'Close the payout of Sam Ortiz' }));
    // Nothing is closed by one tap.
    expect(mocks.closeUnconfirmed).not.toHaveBeenCalled();
    await screen.findByText('Close this payout?');
    const ask = within(screen.getAllByRole('dialog').find((d) => within(d).queryByText('Close this payout?')) as HTMLElement);
    expect(ask.getByText('Close this payout?')).toBeTruthy();
    expect(ask.getByText(/Sam Ortiz has not tapped “Received” for [€$]250(\.00)? in 30 days/)).toBeTruthy();
    expect(ask.getByText(/closed by an admin/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(ask.getByRole('button', { name: 'Close payout' }));
    });
    expect(mocks.closeUnconfirmed).toHaveBeenCalledWith('u-2');
  });

  // Codex audit 12-17 (02 #5): the musician flags it missing while the sheet is open.
  it('a payout flagged missing after the sheet opened is not closed: the flag shows instead', async () => {
    mocks.members = lineup({ paidAt: '2026-01-05T15:00:00Z', paidMethod: 'zelle', paidOn: '2026-01-05' });
    mocks.prefs.mockResolvedValue({ data: {}, error: null });
    render(<EventDetail event={gig({ paymentStatus: 'paid', date: '2026-01-03' })} onClose={vi.fn()} isAdmin currentUserId="admin" />);
    const sheet = await feeSheet();
    const close = sheet.getByRole('button', { name: 'Close the payout of Sam Ortiz' });
    mocks.notes.mockResolvedValue({
      data: [{ eventId: 'evt-a', userId: 'u-2', paidBy: null, paidByName: null, flaggedAt: '2026-02-10T12:00:00Z', flagNote: 'Not in my Zelle' }],
      error: null,
      supported: true,
    });
    await act(async () => {
      fireEvent.click(close);
    });
    expect(screen.queryByText('Close this payout?')).toBeNull();
    expect(mocks.closeUnconfirmed).not.toHaveBeenCalled();
    expect(sheet.queryByRole('button', { name: 'Close the payout of Sam Ortiz' })).toBeNull();
  });

  it('a database before 221: nothing is locked and the tick is back', async () => {
    mocks.receiptsSupported = false;
    mocks.members = lineup().map(({ receivedAt: _r, ...m }) => m);
    render(<EventDetail event={gig({ paymentStatus: 'partial' })} onClose={vi.fn()} isAdmin currentUserId="admin" />);
    const sheet = await feeSheet();
    expect(sheet.queryByTestId('shares-locked')).toBeNull();
    expect(sheet.getByRole('switch', { name: 'Received: Sam Ortiz' })).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Mark all as sent' }).length).toBeGreaterThan(0);
  });
});
