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

describe('Calendar cards: who is going to a rehearsal', () => {
  it('only a yes counts, of everyone asked', () => {
    expect(goingCount(lineup)).toBe(2);
    renderCalendar([rehearsal({ members: ['LM', 'MC', 'JR', 'AB', 'SK'], goingCount: goingCount(lineup) })]);
    expect(screen.getByText('GOING')).toBeTruthy();
    expect(screen.getByLabelText('2/5')).toBeTruthy();
    expect(screen.queryByLabelText('5')).toBeNull();
  });

  it('nobody answered yet: 0 of 3', () => {
    renderCalendar([rehearsal({ members: ['LM', 'MC', 'JR'], goingCount: 0 })]);
    expect(screen.getByLabelText('0/3')).toBeTruthy();
  });

  it('a gig keeps its lineup count', () => {
    renderCalendar([rehearsal({ status: 'CONFIRMED', eventType: 'gig', members: ['LM', 'MC', 'JR'], goingCount: 1 })]);
    expect(screen.getByText('LINEUP')).toBeTruthy();
    expect(screen.getByLabelText('3')).toBeTruthy();
  });
});
