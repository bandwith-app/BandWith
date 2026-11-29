/**
 * Plan live v2 A7 (live-pack-consent:121, android CI): "Search events"
 * stayed on top of the Account hub for 10 s after it was closed. It left
 * through an exit animation while closing also emptied its query, so its
 * content changed mid-exit (the AnimatePresence hazard of A1 and #319), and
 * on a slow runner the exit did not finish. Closed now means gone at once.
 */
import React, { useState } from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { EventsView } from '../EventsView';
import { handleBackFromStack } from '@/lib/backStack';
import type { EventData } from '@/app/components/dashboard/EventCard';

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const gig: EventData = {
  id: 1, eventId: 'e1', band_id: 'b1', title: 'Hudson Pier Night', status: 'confirmed',
  date: '2026-12-04', time: '20:00', location: 'Pier 13, Hoboken', price: '0', members: [], color: 'gig',
};

function Calendar() {
  const [search, setSearch] = useState('');
  return (
    <EventsView eventFilter="ALL" setEventFilter={() => {}} eventSearch={search} setEventSearch={setSearch}
      eventView="calendar" groupedEvents={[]} allEvents={[gig]} rawEvents={[gig]} onEventClick={() => {}} isAdmin eventOpen={false} />
  );
}

const searchScreen = () => screen.queryByRole('dialog', { name: 'Search events' });

afterEach(() => {
  cleanup();
  while (handleBackFromStack());
});

describe('Calendar search: closed means gone', () => {
  it('closed from elsewhere (the rail, a tab), with a query typed: gone at once', () => {
    render(<Calendar />);
    act(() => void window.dispatchEvent(new Event('bw:open-event-search')));
    fireEvent.change(screen.getByPlaceholderText('Search title, venue, city, client…'), { target: { value: 'Pier' } });
    expect(searchScreen()).not.toBeNull();
    act(() => void window.dispatchEvent(new Event('bw:close-event-search')));
    expect(searchScreen()).toBeNull();
  });

  it('system Back: gone at once', () => {
    render(<Calendar />);
    act(() => void window.dispatchEvent(new Event('bw:open-event-search')));
    act(() => void handleBackFromStack());
    expect(searchScreen()).toBeNull();
  });
});
