/** Dec 26, the journeys: a plain member was offered "Add a venue" on a gig already played. Who may change an event is asked once. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('@/lib/supabase', () => {
  const builder = (): unknown => {
    const b: unknown = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop !== 'then') return b;
        const p = Promise.resolve({ data: null, error: null });
        return p.then.bind(p);
      },
      apply: () => b,
    });
    return b;
  };
  return { supabase: new Proxy({}, { get: () => () => builder() }) };
});
vi.mock('@/lib/haptics', () => ({ haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), pickUp: vi.fn(), dragTick: vi.fn(), drop: vi.fn() } }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => null, useBand: () => ({ selectedBand: null, bands: [] }) }));
vi.mock('@/app/components/ui/WeatherWidget', () => ({ WeatherWidget: () => null }));
const members = [
  { userId: 'u-1', name: 'Maya Brooks', initials: 'MB', role: 'Guitar', fee: 300, status: 'confirmed' },
  { userId: 'u-2', name: 'Sam Ortiz', initials: 'SO', role: 'Bass', fee: 300, status: 'confirmed' },
];
vi.mock('@/app/components/event/useEventMembers', () => ({
  useEventMembers: () => ({ members, loading: false, error: null, paidSupported: false, markAllPaid: vi.fn(), markingPaid: false, markError: null, reload: vi.fn() }),
}));
vi.mock('@/lib/services/eventTasks', () => ({ useEventTasks: () => ({ tasks: [], toggle: vi.fn(), error: null, reload: vi.fn() }) }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventDetail } from '../EventDetail';
import type { EventData } from '../EventCard';

const DAYS = { coming: '2026-11-20', today: '2026-11-16', past: '2026-11-10' };
const gig = (day: keyof typeof DAYS, over: Partial<EventData> = {}): EventData => ({
  id: 1, eventId: 'evt-a', band_id: 'band-1', title: 'Harbor Hall', status: 'CONFIRMED', eventType: 'gig',
  date: DAYS[day], time: '21:00', location: '', price: '$900', members: [], color: '#000', ...over,
});
const open = (day: keyof typeof DAYS, who: { isAdmin: boolean }, over: Partial<EventData> = {}) =>
  render(<EventDetail event={gig(day, over)} onClose={vi.fn()} onEdit={vi.fn()} isAdmin={who.isAdmin} currentUserId="u-1" canRespond userResponse="accepted" />);
/** Everything that offers to change the event. */
const offers = () =>
  screen.queryAllByRole('button').map((b) => b.getAttribute('aria-label') || b.textContent || '').filter((n) => /^(Add a (venue|place)|Edit\b|EDIT\b|Lineup .*edit)/i.test(n.trim()));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-16T15:00:00-05:00') });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('who may change an event', () => {
  it.each(['coming', 'today', 'past'] as const)('a member is offered nothing to change on a gig with no venue (%s)', (day) => {
    open(day, { isAdmin: false });
    expect(offers()).toEqual([]);
  });

  it('an admin adds the venue of a coming gig', () => {
    open('coming', { isAdmin: true });
    expect(offers()).toContain('Add a venue');
  });

  it('on a gig already played the venue is not the first thing asked, and still can be written', () => {
    open('past', { isAdmin: true });
    expect(offers()).not.toContain('Add a venue');
    expect(offers()).toContain('Edit venue');
  });

  it('the owner of a personal gig adds its place', () => {
    open('coming', { isAdmin: false }, { band_id: undefined });
    expect(offers()).toContain('Add a place');
  });
});
