import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, waitFor, fireEvent, within } from '@testing-library/react';

// Re-review of #736, N4: deleting a gig reads its subs first (to tell the ones
// with no account). A failed read is said out loud in the delete sheet, with
// Try again, never a plain "Delete?" as if nobody were booked; and the sheet is
// busy while the read runs.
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
  return { supabase: new Proxy({}, { get: () => () => builder() }), isDemoMode: false };
});
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
vi.mock('@/lib/BandContext', () => ({ useBand: () => ({ selectedBand: null, bands: [] }), useOptionalBand: () => null }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: [], loading: false, error: null, paidSupported: true, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
}));
vi.mock('@/lib/memberCalendar', async (orig) => ({
  ...(await orig<typeof import('@/lib/memberCalendar')>()),
  useEventCalendarToken: () => ({ token: null, loading: false, legacy: false }),
}));
vi.mock('@/lib/services/eventTasks', () => ({ useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }) }));
const listRequests = vi.fn();
const listSubs = vi.fn();
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputyRequests: (...a: unknown[]) => listRequests(...a),
  listDeputies: (...a: unknown[]) => listSubs(...a),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const ev = (extra: Partial<EventData> = {}): EventData => ({
  id: 1, eventId: '0b5f2c1e-7d3a-4c9b-8e21-5a6f7c8d9e01', eventType: 'gig', band_id: 'band-1', title: 'Harbor Lights', status: 'CONFIRMED',
  date: '2099-12-12', time: '21:00', location: 'Harbor Lights Bar, Hoboken', price: '3000', members: [], color: '#000', ...extra,
});
const header = () => document.querySelector('.bw-ed-topbar') as HTMLElement;
// The page reads the subs when it opens: the delete's own read is the one set up after that.
const openDelete = async (afterOpen: () => void = () => {}) => {
  await waitFor(() => expect(within(header()).getByRole('button', { name: 'Options' })).toBeTruthy());
  fireEvent.click(within(header()).getByRole('button', { name: 'Options' }));
  const sheet = await screen.findByRole('dialog', { name: /Options/ });
  afterOpen();
  fireEvent.click(within(sheet).getByRole('button', { name: /Delete this gig/ }));
  return screen.findByRole('dialog', { name: 'Delete Harbor Lights?' });
};

afterEach(() => {
  cleanup();
  listRequests.mockReset();
});

describe('EventDetail · delete reads the subs first (N4)', () => {
  const unread = 'Couldn’t read the subs on this gig: tell them yourself.';
  it('a failed read is said, with Try again, and Delete anyway (#743 R2-1)', async () => {
    listRequests.mockResolvedValue({ data: [], error: null });
    const onDelete = vi.fn();
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={onDelete} />);
    const ask = await openDelete(() => listRequests.mockResolvedValueOnce({ data: [], error: { message: 'boom' } }));
    expect(await within(ask).findByText(unread)).toBeTruthy();
    expect(within(ask).queryByRole('button', { name: 'Confirm delete' })).toBeNull();
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(within(ask).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(within(ask).getByRole('button', { name: 'Confirm delete' })).toBeTruthy());
    expect(within(ask).queryByText(unread)).toBeNull();
    fireEvent.click(within(ask).getByRole('button', { name: 'Confirm delete' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete.mock.calls[0][0]).toBeUndefined();
  });

  it('a list that stays unreadable never blocks the delete (#743 R2-1)', async () => {
    listRequests.mockResolvedValue({ data: [], error: { message: 'boom' } });
    const onDelete = vi.fn();
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={onDelete} />);
    const ask = await openDelete();
    fireEvent.click(await within(ask).findByRole('button', { name: 'Delete anyway' }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onDelete.mock.calls[0][0]).toBeUndefined();
  });

  it('while the subs are being read the delete button is busy (it can not be tapped)', async () => {
    let release: (v: unknown) => void = () => {};
    listRequests.mockResolvedValue({ data: [], error: null });
    const onDelete = vi.fn();
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={onDelete} />);
    const ask = await openDelete(() => listRequests.mockReturnValueOnce(new Promise((r) => { release = r; })));
    const confirm = within(ask).getByRole('button', { name: 'Confirm delete' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(confirm);
    expect(onDelete).not.toHaveBeenCalled();
    release({ data: [], error: null });
    await waitFor(() => expect((within(ask).getByRole('button', { name: 'Confirm delete' }) as HTMLButtonElement).disabled).toBe(false));
  });

  // Integration review L4: the subs' sheet replaced the question, and #74's sentence with it.
  it('with a sub to tell by hand, their sheet still says what goes with the gig', async () => {
    listSubs.mockResolvedValue({ data: [{ id: 'd1', name: 'Sam Okafor', email: null, phone: null, user_id: null }], error: null });
    listRequests.mockResolvedValue({ data: [], error: null });
    render(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" event={ev()} onDelete={vi.fn()} />);
    await openDelete(() => listRequests.mockResolvedValueOnce({ data: [{ id: 'r1', deputy_id: 'd1', status: 'available', closed_reason: null, fee_offered: null, token: null, role: null }], error: null }));
    const tell = await screen.findByRole('dialog', { name: 'Tell Sam Okafor' });
    expect(within(tell).getByText('Lineup, payouts and notes go too. Nobody is told.')).toBeTruthy();
    expect(within(tell).getByRole('button', { name: 'Confirm delete' })).toBeTruthy();
  });
});
