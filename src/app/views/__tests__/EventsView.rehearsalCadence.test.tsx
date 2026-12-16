/**
 * UX review Dec 15 (a musician opening BandWith for the first time): every
 * one-time rehearsal card on the Calendar said "REHEARSAL · ONCE". Only a
 * repeating rehearsal needs a cadence chip, like on the rehearsal page.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { EventsView } from '../EventsView';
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
    title: 'Run-through',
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

describe('Calendar cards: the cadence chip only on repeating rehearsals', () => {
  it('a one-time rehearsal card has no "ONCE"', () => {
    renderCalendar([rehearsal({})]);
    expect(screen.getAllByText('Run-through').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('ONCE')).toHaveLength(0);
  });

  // A repeating rehearsal is one series card (#619): its chip names the day,
  // "EVERY FRIDAY", which says more than WEEKLY. Still no "ONCE".
  it('a weekly rehearsal is one series card that names its day', () => {
    renderCalendar([rehearsal({ is_recurring: true, recurrence_rule: { freq: 'weekly', interval: 1 } } as Partial<EventData>)]);
    const weekday = new Date(`${soon(2)}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase();
    expect(screen.getAllByTestId('series-card').length).toBeGreaterThan(0);
    expect(screen.getAllByText(`EVERY ${weekday}`).length).toBeGreaterThan(0);
    expect(screen.queryAllByText('ONCE')).toHaveLength(0);
  });
});
