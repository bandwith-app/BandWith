import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, cleanup, screen, waitFor, fireEvent, within } from '@testing-library/react';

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
  members: [
    { userId: 'u-1', name: 'Ada Admin', initials: 'AA', role: 'Guitar', fee: 400, status: 'confirmed' },
    { userId: 'u-2', name: 'Bo Bass', initials: 'BB', role: 'Bass', fee: 400, status: 'pending' },
  ],
}));
vi.mock('@/lib/services/events', async (orig) => ({
  ...(await orig<typeof import('@/lib/services/events')>()),
  updateEvent: mocks.updateEvent,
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

/**
 * UX review Dec 15 (a musician opening BandWith for the first time): a
 * one-time rehearsal said "REHEARSAL · ONCE", its third time tile repeated
 * the place cut short ("ROOM Blac…") and its page had both "REHEARSAL NOTES"
 * and a bare "NOTES" section.
 */
const rehearsal: EventData = {
  id: 2,
  eventId: 'evt-r',
  band_id: 'band-1',
  title: 'Band rehearsal',
  status: 'REHEARSAL',
  eventType: 'rehearsal',
  date: '2099-12-15',
  time: '19:00',
  endTime: '22:00',
  location: 'Blackbox Studios, 450 W 37th St, New York',
  venueName: 'Blackbox Studios',
  price: '0',
  members: [],
  color: '#000',
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const renderPage = (event: EventData) =>
  render(<EventDetail event={event} onClose={vi.fn()} onEdit={vi.fn()} onChat={vi.fn()} isAdmin currentUserId="u-1" />);

describe('EventDetail: a rehearsal page a first-timer can read', () => {
  it('a one-time rehearsal gets no "ONCE" chip; a weekly one keeps its cadence', async () => {
    renderPage(rehearsal);
    await waitFor(() => expect(screen.getAllByText('Bo Bass').length).toBeGreaterThan(0));
    expect(screen.queryByText('ONCE')).toBeNull();
    cleanup();

    renderPage({ ...rehearsal, is_recurring: true, recurrence_rule: { freq: 'weekly', interval: 1 } } as EventData);
    await waitFor(() => expect(screen.getAllByText('Bo Bass').length).toBeGreaterThan(0));
    expect(screen.getAllByText('EVERY TUESDAY').length).toBeGreaterThan(0);
  });

  it('the hours and how long it runs are one line, with the way to change them; the place is not in it', async () => {
    renderPage(rehearsal);
    await waitFor(() => expect(screen.getAllByText('Bo Bass').length).toBeGreaterThan(0));
    expect(screen.queryAllByText('ROOM')).toHaveLength(0);
    const when = screen.getByText('3 h').closest('button') ?? screen.getByText('3 h').parentElement!.parentElement!;
    expect(when).toHaveTextContent(/7(:00)? PM.*10(:00)? PM.*3 h/);
    expect(when).not.toHaveTextContent('Blackbox');
    expect(screen.getAllByRole('button', { name: /Edit date & times/ }).length).toBeGreaterThan(0);
    // The place still has its own card.
    expect(screen.getAllByText(/Blackbox Studios/).length).toBeGreaterThan(0);
  });

  it('the general note is "NOTES FOR THE BAND", apart from the per-song rehearsal notes', async () => {
    renderPage({ ...rehearsal, notes: 'Bring in-ears.' });
    await waitFor(() => expect(screen.getAllByText('Bo Bass').length).toBeGreaterThan(0));
    const labels = screen.queryAllByRole('button', { name: /^EDIT: / }).map((b) => b.getAttribute('aria-label'));
    expect(labels).toContain('EDIT: NOTES FOR THE BAND');
    expect(labels).not.toContain('EDIT: NOTES');
    expect(screen.getByText('Bring in-ears.')).toBeTruthy();
  });
});
