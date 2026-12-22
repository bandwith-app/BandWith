/**
 * Dec 20 feedback #75, review M2: the calendar card of a cancelled gig says
 * CANCELLED (the Academy says so), never DRAFT.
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

const gig = {
  id: 1, eventId: 'g1', band_id: 'b1', band_name: 'Hudson Line', title: 'Rooftop Session', status: 'DRAFT', cancelled: true, eventType: 'gig',
  date: soon(3), time: '20:00', location: 'Aurora Rooftop, Brooklyn', price: '1800', members: [], color: 'gig', quoteId: 'q-1',
} as unknown as EventData;

describe('Calendar card of a cancelled gig', () => {
  it('says CANCELLED, not DRAFT', () => {
    render(
      <EventsView
        eventFilter="ALL" setEventFilter={() => {}} eventSearch="" setEventSearch={() => {}} eventView="calendar"
        groupedEvents={[]} allEvents={[gig]} rawEvents={[gig]} onEventClick={() => {}} isAdmin bands={[]} bandFilterOptions={[{ id: 'all', name: '' }]}
      />,
    );
    expect(screen.getAllByText('Rooftop Session').length).toBeGreaterThan(0);
    expect(screen.queryAllByText('DRAFT')).toHaveLength(0);
    expect(screen.getAllByText('CANCELLED').length).toBeGreaterThan(0);
  });
});
