/**
 * Dec 26, the final look: a gig not confirmed yet is a "Possible gig" on every page. In the
 * calendar its row says so first, then where its quote stands.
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

const quote = (over: Record<string, unknown> = {}) => ({
  id: 1, eventId: 'g1', band_id: 'b1', band_name: 'Hudson Line', title: 'Year-end party', status: 'QUOTE', eventType: 'quote',
  date: soon(3), time: '20:00', location: 'Aurora Rooftop, Brooklyn', price: '1800', members: [], color: 'quote', quoteId: 'q-1', ...over,
}) as unknown as EventData;
const show = (e: EventData) =>
  render(
    <EventsView
      eventFilter="ALL" setEventFilter={() => {}} eventSearch="" setEventSearch={() => {}} eventView="calendar"
      groupedEvents={[]} allEvents={[e]} rawEvents={[e]} onEventClick={() => {}} isAdmin bands={[]} bandFilterOptions={[{ id: 'all', name: '' }]}
    />,
  );

describe('Calendar row of a possible gig', () => {
  it('its quote is with the client', () => {
    show(quote({ quoteStatus: 'sent' }));
    expect(screen.getAllByText('Possible gig').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Quote sent').length).toBeGreaterThan(0);
    expect(screen.queryByText('QUOTE')).toBeNull();
  });

  it('its quote is still a draft', () => {
    show(quote({ quoteStatus: 'draft', draftOf: 'quote' }));
    expect(screen.getAllByText('Possible gig').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Quote not sent yet').length).toBeGreaterThan(0);
    expect(screen.queryByText('DRAFT · NOT SHARED')).toBeNull();
  });
});
