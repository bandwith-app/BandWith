/**
 * Daily use trial, Dec 22 (S5): a rehearsal's card said "GOING 5" with two people
 * going: it counted everyone asked. It says the number the rehearsal page shows.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { EventsView } from '../EventsView';
import { goingCount } from '@/lib/whoIsFree';
import type { EventData } from '@/app/components/dashboard/EventCard';

vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

afterEach(cleanup);

const soon = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const rehearsal = (over: Partial<EventData>): EventData =>
  ({
    id: 1,
    eventId: 'r1',
    band_id: 'b1',
    band_name: 'Hudson Line',
    title: 'New songs rehearsal',
    status: 'REHEARSAL',
    eventType: 'rehearsal',
    date: soon(2),
    time: '19:00',
    endTime: '22:00',
    location: 'Blackbox Studios, New York',
    price: '0',
    members: [],
    color: 'rehearsal',
    ...over,
  }) as unknown as EventData;

const renderCalendar = (events: EventData[]) =>
  render(
    <EventsView
      eventFilter="ALL"
      setEventFilter={() => {}}
      eventSearch=""
      setEventSearch={() => {}}
      eventView="calendar"
      groupedEvents={[]}
      allEvents={events}
      rawEvents={events}
      onEventClick={() => {}}
      isAdmin
      bands={[]}
      bandFilterOptions={[{ id: 'all', name: '' }]}
    />,
  );

const lineup = ['confirmed', 'Confirmed', 'declined', 'pending', null].map((status) => ({ status }));

describe('Calendar rows: who is going', () => {
  it('only a yes counts, of everyone asked', () => {
    expect(goingCount(lineup)).toBe(2);
    renderCalendar([rehearsal({ members: ['LM', 'MC', 'JR', 'AB', 'SK'], goingCount: goingCount(lineup) })]);
    expect(screen.getByTestId('date-going').textContent).toBe('2 of 5 in');
  });

  it('a sub plays for who can’t: the place counts, as on the gig’s page', () => {
    const covered = [{ status: 'confirmed' }, { status: 'confirmed' }, { status: 'declined', coveredBy: { name: 'Sam Oduya', role: 'Piano' } }];
    expect(goingCount(covered)).toBe(3);
    // Asked again and not answered yet: the sub does not count as their yes.
    expect(goingCount([{ status: 'pending', coveredBy: { name: 'Sam Oduya', role: null } }])).toBe(0);
  });

  it('nobody answered yet: 0 of 3', () => {
    renderCalendar([rehearsal({ members: ['LM', 'MC', 'JR'], goingCount: 0 })]);
    expect(screen.getByTestId('date-going').textContent).toBe('0 of 3 in');
  });

  // App 2.0: a gig says the same as a rehearsal (its "LINEUP 3" counted people who had said no).
  it('a gig counts its yeses too', () => {
    renderCalendar([rehearsal({ status: 'CONFIRMED', eventType: 'gig', members: ['LM', 'MC', 'JR'], goingCount: 1 })]);
    expect(screen.getByTestId('date-going').textContent).toBe('1 of 3 in');
  });
});
