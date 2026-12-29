import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, waitFor, fireEvent } from '@testing-library/react';

// Two people's day 12-26 (Q9): Sam said yes for Gian and the gig still read "LINEUP · 2/3", "Gian Ferro
// DECLINED"; who plays was only inside Lineup details. The page says it to the whole band, never the fee.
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
const lineup = vi.hoisted(() => ({ rows: [] as { userId: string; name: string; status: string }[] }));
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members: lineup.rows, loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null, reload: vi.fn() }),
}));
vi.mock('@/lib/services/eventTasks', () => ({
  useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null }),
}));

const subs = vi.hoisted(() => ({ requests: vi.fn(), covers: vi.fn() }));
vi.mock('@/lib/services/deputies', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/deputies')>()),
  listDeputyRequests: subs.requests,
  listCovers: subs.covers,
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const ev = { id: 1, eventId: 'evt-a', eventType: 'gig', band_id: 'band-1', title: 'Harborview Dinner', status: 'CONFIRMED', date: '2099-12-12', time: '19:30', location: 'Old Mill, Hudson', price: '2400', members: [], color: '#000' } as unknown as EventData;
const people = [
  { userId: 'u-1', name: 'Toni Reyes', initials: 'TR', role: 'Guitar', fee: 0, status: 'confirmed' },
  { userId: 'u-2', name: 'Marta Kim', initials: 'MK', role: 'Vocals', fee: 0, status: 'confirmed' },
  { userId: 'u-3', name: 'Gian Ferro', initials: 'GF', role: 'Piano · Band leader', fee: 0, status: 'declined' },
];
const sam = { id: 'r1', event_id: 'evt-a', deputy_id: 'd1', deputy_name: 'Sam Oduya', replaces_user_id: 'u-3', role: null, fee_offered: 275, currency: 'USD', token: 'x', status: 'available', reply_note: null, responded_at: null, created_at: '2099-01-01', closed_reason: null };
const page = (over: Partial<React.ComponentProps<typeof EventDetail>>) => render(<EventDetail onClose={vi.fn()} currentUserId="u-1" userResponse="accepted" onDecline={vi.fn(async () => {})} event={ev} {...over} />);
const heading = () => screen.getByRole('heading', { name: /^LINEUP · / }).textContent;
const section = () => document.querySelector('section[aria-label="Lineup"]')!;

beforeEach(() => {
  vi.clearAllMocks();
  lineup.rows = people;
  subs.requests.mockResolvedValue({ data: [], error: null });
  subs.covers.mockResolvedValue([]);
});
afterEach(cleanup);

describe('EventDetail: a sub plays for who can’t', () => {
  it('nobody yet: the place is empty and the name says why', async () => {
    page({ isAdmin: true });
    await waitFor(() => expect(heading()).toBe('LINEUP · 2/3'));
    expect(section()).toHaveTextContent('Gian Ferro');
    expect(section()).toHaveTextContent('DECLINED');
  });

  it('the leader: Sam’s row, his part, for whom, and the place counts', async () => {
    subs.requests.mockResolvedValue({ data: [sam], error: null });
    page({ isAdmin: true });
    await waitFor(() => expect(heading()).toBe('LINEUP · 3/3'));
    expect(section()).toHaveTextContent('Sam OduyaPiano · plays for Gian FerroCONFIRMED');
    expect(section()).not.toHaveTextContent('DECLINED');
    // The stage suggested from the lineup has him too.
    expect(document.body).toHaveTextContent('PLAYERS3');
  });

  it('the leader’s lineup: the sub’s own fee, and “No fee set” when none was agreed', async () => {
    lineup.rows = people.map((p) => (p.userId === 'u-1' ? { ...p, fee: 300 } : p));
    // On the day the lineup is a tile, and its sheet has the fees.
    const now = new Date();
    const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    const row = async (fee: number | null) => {
      subs.requests.mockResolvedValue({ data: [{ ...sam, fee_offered: fee }], error: null });
      page({ isAdmin: true, event: { ...ev, date: day, time: '23:59' } });
      await waitFor(() => expect(screen.getByTestId('tile-lineup')).toHaveTextContent('3 of 3'));
      fireEvent.click(screen.getByTestId('tile-lineup'));
      return (await screen.findByRole('dialog', { name: /Lineup · 3/ })).querySelector('[aria-label="Gian Ferro"]');
    };
    expect(await row(275)).toHaveTextContent(/Sam Oduya.*\$275$/);
    cleanup();
    expect(await row(null)).toHaveTextContent(/Sam Oduya.*No fee set$/);
  });

  it('a member reads the same, and never the fee', async () => {
    subs.covers.mockResolvedValue([{ userId: 'u-3', name: 'Sam Oduya', role: 'Piano' }]);
    page({ isAdmin: false, currentUserId: 'u-2' });
    await waitFor(() => expect(screen.getByTestId('row-lineup')).toHaveTextContent('3 of 3 going'));
    fireEvent.click(screen.getByTestId('row-lineup'));
    expect(await screen.findByRole('dialog', { name: /Lineup · 3/ })).toHaveTextContent('Sam OduyaPiano · plays for Gian FerroCONFIRMED');
    expect(document.body).not.toHaveTextContent('275');
    expect(subs.requests).not.toHaveBeenCalled();
  });

  it('his yes comes while the page is open: the notice is enough', async () => {
    const { rerender } = page({ isAdmin: true, subNews: 0 });
    await waitFor(() => expect(heading()).toBe('LINEUP · 2/3'));
    subs.requests.mockResolvedValue({ data: [sam], error: null });
    rerender(<EventDetail onClose={vi.fn()} isAdmin currentUserId="u-1" userResponse="accepted" onDecline={vi.fn(async () => {})} event={ev} subNews={5} />);
    await waitFor(() => expect(heading()).toBe('LINEUP · 3/3'));
  });
});
