import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, within, waitFor, fireEvent } from '@testing-library/react';

// Walk B (B5, and Choice 1): who hasn't answered is asked again from the lineup; who had said they are free
// for the date, before the gig was confirmed, is still to confirm, and the leader reads what they said.
const mocks = vi.hoisted(() => ({ lineup: [] as unknown[], answers: vi.fn(), waiting: vi.fn(), reload: vi.fn(), send: vi.fn() }));
vi.mock('@/lib/services/remind', () => ({ fetchWaiting: mocks.waiting, sendReminder: mocks.send }));
vi.mock('@/lib/dateHolds', async (orig) => ({ ...(await orig<typeof import('@/lib/dateHolds')>()), fetchDateHoldAnswers: mocks.answers }));
const rows = vi.hoisted(() => ({
  'sl-a': [{ song: { title: 'Empire State of Mind', artist: 'Jay-Z', duration_seconds: 276, key: 'F#m' } }],
}));
vi.mock('@/lib/supabase', () => {
  const builder = () => {
    let setlistId: string | undefined;
    const b: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'eq') return (col: string, val: string) => ((col === 'setlist_id' && (setlistId = val)), b);
        if (prop === 'then') {
          const data = setlistId ? (rows as Record<string, unknown[]>)[setlistId] ?? [] : null;
          const p = Promise.resolve({ data, error: null });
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
  useEventMembers: () => ({ members: mocks.lineup, reload: mocks.reload, loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }),
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const ev = (over: Partial<EventData> = {}): EventData => ({
  id: 1,
  eventId: 'evt-a',
  eventType: 'gig',
  band_id: 'band-1',
  title: 'Rooftop Session',
  status: 'CONFIRMED',
  date: '2099-12-12',
  time: '19:30',
  location: 'The Loft, Brooklyn',
  price: '2400',
  members: [],
  color: '#000',
  ...over,
});

const person = (userId: string, name: string, status: string) => ({ userId, name, initials: name.slice(0, 2).toUpperCase(), role: 'Bass', fee: 0, status });
const waits = (userId: string, name: string, saidFree = false) => ({ userId, name, remindedAt: null, saidFree });
beforeEach(() => {
  mocks.lineup = [person('u-1', 'Leo M.', 'confirmed'), person('u-2', 'Marta C.', 'pending'), person('u-3', 'Lena P.', 'declined'), person('u-4', 'Jonah R.', 'pending')];
  mocks.answers.mockResolvedValue({ data: [], error: null });
  mocks.waiting.mockReset().mockResolvedValue([waits('u-2', 'Marta C.', true), waits('u-4', 'Jonah R.')]);
  mocks.send.mockReset().mockResolvedValue({ sent: ['u-2', 'u-4'] });
});
afterEach(cleanup);

const base = { onClose: vi.fn(), isAdmin: false, currentUserId: 'u-1', onAccept: vi.fn(async () => {}), onDecline: vi.fn(async () => {}) };

describe('The lineup asks again who has not answered', () => {
  it('admins: by name, on the page, with what each one said before', async () => {
    render(<EventDetail {...base} isAdmin event={ev()} userResponse="accepted" />);
    const box = (await screen.findAllByTestId('remind-waiting'))[0];
    expect(within(box).getByText('No answer from Marta C. and Jonah R.')).toBeTruthy();
    expect(screen.getAllByText('Said they’re free on this date')).toHaveLength(1);
    fireEvent.click(within(box).getByRole('button', { name: 'Remind' }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalledWith('event', 'evt-a'));
    // Read again: who was reminded is the server's to say.
    await waitFor(() => expect(mocks.waiting).toHaveBeenCalledTimes(2));
  });

  it('a member, a gig over, a gig with every answer in: no Remind, and nothing asked to the server', async () => {
    const { unmount } = render(<EventDetail {...base} event={ev()} userResponse="accepted" />);
    unmount();
    const over = render(<EventDetail {...base} isAdmin event={ev({ date: '2020-01-04' })} userResponse="accepted" />);
    over.unmount();
    mocks.lineup = [person('u-1', 'Leo M.', 'confirmed'), person('u-3', 'Lena P.', 'declined')];
    render(<EventDetail {...base} isAdmin event={ev()} userResponse="accepted" />);
    await waitFor(() => expect(screen.getAllByText('Leo M.').length).toBeGreaterThan(0));
    expect(mocks.waiting).not.toHaveBeenCalled();
    expect(screen.queryByTestId('remind-waiting')).toBeNull();
  });

  it('confirmed: the lineup is read again, the server has just written who can\'t', async () => {
    mocks.reload.mockReset();
    const page = (over: Partial<EventData>) => <EventDetail {...base} isAdmin event={ev(over)} userResponse="accepted" />;
    const { rerender } = render(page({ eventType: 'quote', status: 'QUOTE' }));
    await screen.findAllByText('Leo M.');
    expect(mocks.reload).not.toHaveBeenCalled();
    rerender(page({}));
    await waitFor(() => expect(mocks.reload).toHaveBeenCalled());
  });
});
