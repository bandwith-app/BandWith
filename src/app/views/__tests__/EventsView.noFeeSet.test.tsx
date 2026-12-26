/**
 * 2.0: a gig nobody put a fee on says "No fee set" where its fee goes, "Fee TBD" when that was said on purpose.
 * Only to who may read the fee: a member is told nothing about it.
 */
import React from 'react';
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import { render, screen, cleanup, act, fireEvent } from '@testing-library/react';
import { EventsView } from '../EventsView';
import { setActiveCurrency } from '@/lib/currency';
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

beforeEach(() => setActiveCurrency('USD', 'b1', true));
afterEach(cleanup);

const soon = (() => {
  const d = new Date();
  d.setDate(d.getDate() + 2);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
})();
const gig = (over: Record<string, unknown> = {}): EventData =>
  ({ id: 1, eventId: 'g1', band_id: 'b1', band_name: 'Hudson Line', title: 'Pier Lights Party', status: 'CONFIRMED', eventType: 'gig', date: soon, time: '20:00', endTime: '22:00', location: 'Pier 17', venueAddress: '89 South St', clientName: 'Rachel Kim', price: '0', members: [{ userId: 'u-1', status: 'confirmed' }], color: 'gig', ...over }) as unknown as EventData;

const show = (event: EventData, admin = true, userFeeMap: Record<string, number> = {}) =>
  render(
    <EventsView eventFilter="ALL" setEventFilter={() => {}} eventSearch="" setEventSearch={() => {}} eventView="calendar" groupedEvents={[]} allEvents={[event]} rawEvents={[event]} onEventClick={() => {}} isAdmin={admin} isAdminOfBand={() => admin} userFeeMap={userFeeMap} bands={[]} bandFilterOptions={[{ id: 'all', name: '' }]} />,
  );
const row = () => screen.getByTestId('date-row').textContent!;

describe('Calendar rows: a gig with no fee', () => {
  it('says "No fee set" to its admin, never $0; the list of what is missing says the same words', () => {
    show(gig());
    expect(row()).toContain('No fee set');
    expect(row()).not.toContain('$0');
    fireEvent.click(screen.getByRole('button', { name: /^Missing info/ }));
    expect(screen.getByTestId('missing-info').textContent).toContain('No fee set');
  });

  it('"Fee TBD" was said on purpose: its own words, and nothing is missing', () => {
    show(gig({ paymentStatus: 'tbd' }));
    expect(row()).toContain('Fee TBD');
    expect(row()).not.toContain('No fee set');
    expect(screen.queryByRole('button', { name: /^Missing info/ })).toBeNull();
  });

  it('a member is told nothing about the band’s fee, and still reads their own', () => {
    show(gig(), false);
    expect(row()).not.toMatch(/No fee set|Fee TBD|\$/);
    cleanup();
    show(gig({ paymentStatus: 'tbd' }), false, { g1: 200 });
    expect(row()).toContain('$200');
    expect(row()).not.toContain('Fee TBD');
  });

  it('with a fee: the fee; a rehearsal says nothing', () => {
    show(gig({ price: '1200' }));
    expect(row()).toContain('$1.2K');
    expect(row()).not.toContain('No fee set');
    cleanup();
    show(gig({ status: 'REHEARSAL', eventType: 'rehearsal' }));
    expect(row()).not.toContain('No fee set');
  });

  it('search says it too', () => {
    function Calendar() {
      const [q, setQ] = React.useState('');
      return <EventsView eventFilter="ALL" setEventFilter={() => {}} eventSearch={q} setEventSearch={setQ} eventView="calendar" groupedEvents={[]} allEvents={[gig()]} rawEvents={[gig()]} onEventClick={() => {}} isAdmin isAdminOfBand={() => true} />;
    }
    render(<Calendar />);
    act(() => void window.dispatchEvent(new Event('bw:open-event-search')));
    fireEvent.change(screen.getByPlaceholderText('Search title, venue, city, client…'), { target: { value: 'Pier' } });
    expect(screen.getByRole('dialog', { name: 'Search events' }).textContent).toContain('No fee set');
  });
});
