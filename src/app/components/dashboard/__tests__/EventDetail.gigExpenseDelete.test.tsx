/**
 * Block 7 review L6 (12-21): a gig expense that could not be deleted said
 * nothing (the hook kept the error, nobody showed it). The failure now shows
 * where the delete was asked: the Fee & payouts sheet, or the expense sheet.
 * Made-up gig (New York).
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
  gone: false,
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
  getGigExpenses: async () => (mocks.gone ? { data: [], error: null } : { data: [{ id: 'x40', title: 'Parking', amount: 40, category: 'PARKING', date: '2026-11-28' }], error: null }),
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

const refused = 'Not deleted: only band admins can delete this, or it was already deleted.';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  mocks.gone = false;
});

const feeSheet = async () => {
  fireEvent.click(screen.getByTestId('open-money'));
  await screen.findAllByRole('button', { name: 'Edit Parking' });
  const found = screen.getAllByRole('dialog').find((d) => within(d).queryByRole('button', { name: 'Edit Parking' }));
  if (!found) throw new Error('No Fee & payouts sheet');
  return found;
};

const confirmDelete = async () => {
  const ask = await screen.findByRole('dialog', { name: 'Delete this expense?' });
  fireEvent.click(within(ask).getByRole('button', { name: 'Delete' }));
};

describe('EventDetail: a gig expense not deleted says so (review L6)', () => {
  it('from the Fee & payouts sheet: the refusal shows there and the expense stays', async () => {
    mocks.deleteTransaction.mockResolvedValue({ error: Object.assign(new Error(refused), { refused: true }) });
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="admin" />);
    const sheet = await feeSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Delete Parking' }));
    await confirmDelete();
    await waitFor(() => expect(mocks.deleteTransaction).toHaveBeenCalledWith('x40'));
    expect(await within(sheet).findByText(refused)).toBeTruthy();
    expect(within(sheet).getByRole('button', { name: 'Edit Parking' })).toBeTruthy();
  });

  it('the gig page itself has Add expense: one tap opens the sheet; a member has none', async () => {
    const page = render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="admin" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add expense' }));
    expect(await screen.findByRole('dialog', { name: 'Add expense' })).toBeTruthy();
    page.unmount();
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin={false} currentUserId="m1" />);
    await screen.findAllByRole('button');
    expect(screen.queryByRole('button', { name: 'Add expense' })).toBeNull();
  });

  it('from the expense sheet: a lost connection shows there', async () => {
    mocks.deleteTransaction.mockResolvedValue({ error: new Error('Failed to fetch') });
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="admin" />);
    const sheet = await feeSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Edit Parking' }));
    const edit = await screen.findByRole('dialog', { name: 'Edit expense' });
    fireEvent.click(within(edit).getByRole('button', { name: 'Delete' }));
    await confirmDelete();
    await waitFor(() => expect(mocks.deleteTransaction).toHaveBeenCalledWith('x40'));
    expect(await within(edit).findByText('The expense was not deleted. Check your connection and try again.')).toBeTruthy();
  });

  // Review 12-21 (4): deleted elsewhere meanwhile. The reload takes the row away and the edit
  // sheet with it: the refusal shows on the Fee & payouts sheet instead of nowhere.
  it('from the expense sheet, already deleted elsewhere: the row goes and the refusal shows on the fee sheet', async () => {
    mocks.deleteTransaction.mockImplementation(async () => {
      mocks.gone = true;
      return { error: Object.assign(new Error(refused), { refused: true }) };
    });
    render(<EventDetail event={gig} onClose={vi.fn()} isAdmin currentUserId="admin" />);
    const sheet = await feeSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Edit Parking' }));
    const edit = await screen.findByRole('dialog', { name: 'Edit expense' });
    fireEvent.click(within(edit).getByRole('button', { name: 'Delete' }));
    await confirmDelete();
    await waitFor(() => expect(within(sheet).queryByRole('button', { name: 'Edit Parking' })).toBeNull());
    expect(await within(sheet).findByText(refused)).toBeTruthy();
  });
});
