/**
 * Dec 25 (2.0 browser tests, case 91): the list of what is missing opens under its card, over the
 * next one. A finger on the list presses the card too (its :active scale), which took the list
 * under the next card for that moment: the tap opened nothing. The card stays above while open.
 */
import React from 'react';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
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
Element.prototype.scrollIntoView = () => {};

afterEach(cleanup);

const soon = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const gig = (n: number): EventData =>
  ({ id: n, eventId: `g${n}`, band_id: 'b1', band_name: 'Hudson Line', title: `Gig ${n}`, status: 'CONFIRMED', eventType: 'gig', date: soon(n), time: '20:00', endTime: '22:00', location: '', price: '0', members: [], color: 'gig' }) as unknown as EventData;

describe('Calendar: the list of what is missing', () => {
  it('its card is above the next ones while it is open, and only then', () => {
    const events = [gig(2), gig(3)];
    render(
      <EventsView eventFilter="ALL" setEventFilter={() => {}} eventSearch="" setEventSearch={() => {}} eventView="calendar" groupedEvents={[]} allEvents={events} rawEvents={events} onEventClick={() => {}} isAdmin isAdminOfBand={() => true} bands={[]} bandFilterOptions={[{ id: 'all', name: '' }]} />,
    );
    const [first, second] = screen.getAllByTestId('date-row');
    expect(first.className.split(' ')).not.toContain('z-10');
    fireEvent.click(screen.getAllByRole('button', { name: /^\d+ details missing$/ })[0]);
    expect(first.contains(screen.getByTestId('missing-info'))).toBe(true);
    expect(first.className.split(' ')).toContain('z-10');
    expect(second.className.split(' ')).not.toContain('z-10');
  });
});
