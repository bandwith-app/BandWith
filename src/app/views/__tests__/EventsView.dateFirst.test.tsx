/**
 * The phone's Calendar opens on the whole month, and the next date is still in view (12-28): nothing
 * but the month and its button stands between the top of the page and that date. The open poll comes
 * right after it, the colors' key under the list. Beside the dates (tablet, computer) both stay put.
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';
import type { EventData } from '@/app/components/dashboard/EventCard';

vi.mock('@/lib/services/residency', () => ({ residencyProblemNights: async () => new Set() }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventsView } from '../EventsView';

const poll = {
  id: 'p1', band_id: 'b1', created_by: 'someone', creator_role: 'admin', title: 'Horns poll', status: 'polling',
  created_at: new Date().toISOString(), updated_at: new Date().toISOString(), total_members_count: 1,
  options: [{ id: 'o1', poll_id: 'p1', proposed_date: '2099-11-26', start_time: '19:00:00', vote_count: 0, has_voted: false, votes: [] }],
} as unknown as RehearsalPoll;
const ev = (id: string, title: string, date: string) =>
  ({ id, eventId: id, title, status: 'CONFIRMED', time: '20:00', location: '', price: '0', members: [], color: 'gig', band_id: 'b1', band_name: 'Hudson Line', date }) as unknown as EventData;
const dates = [ev('a', 'Next Night', '2099-11-20'), ev('b', 'Later Night', '2099-11-27')];

const host = document.createElement('div');
const view = (events: EventData[], wide = false) =>
  render(
    <EventsView eventFilter="ALL" setEventFilter={() => {}} eventSearch="" setEventSearch={() => {}} eventView="calendar" groupedEvents={[]}
      allEvents={events} rawEvents={events} onEventClick={() => {}} currentUserId="me" isAdmin rehearsalPolls={[poll]}
      monthPane={wide ? { host: document.body.appendChild(host) } : undefined} />,
  );
/** a comes before b on the page. */
const before = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

afterEach(() => {
  cleanup();
  host.remove();
});

describe('one column (a phone)', () => {
  it('the open poll comes right after the next date, the key under the list', () => {
    view(dates);
    const next = screen.getByText('Next Night');
    const later = screen.getByText('Later Night');
    const row = screen.getByTestId('poll-row');
    expect(before(next, row)).toBe(true);
    expect(before(row, later)).toBe(true);
    expect(before(later, screen.getByTestId('calendar-key'))).toBe(true);
  });
  it('with no date coming the poll stays first', () => {
    view([]);
    expect(before(screen.getByTestId('poll-row'), screen.getByRole('heading', { name: 'Upcoming' }))).toBe(true);
  });
});

describe('the month beside the dates', () => {
  it('the poll stays over the dates and the key with the month', () => {
    view(dates, true);
    expect(before(screen.getByTestId('poll-row'), screen.getByText('Next Night'))).toBe(true);
    expect(host.querySelector('[data-testid="calendar-key"]')).not.toBeNull();
  });
});
