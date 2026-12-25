/**
 * Case 217 (Dec 20 feedback), the Calendar's card: my role in the POLL's band decides what it
 * offers, not the role in the active band (admin in one, a plain member in another).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';

vi.mock('@/lib/services/residency', () => ({ residencyProblemNights: async () => new Set() }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { EventsView } from '../EventsView';

const poll = {
  id: 'p1', band_id: 'other', created_by: 'someone', creator_role: 'admin', title: 'Horns poll', status: 'polling',
  created_at: new Date().toISOString(), updated_at: new Date().toISOString(), total_members_count: 1,
  options: [{ id: 'o1', poll_id: 'p1', proposed_date: '2099-11-26', start_time: '19:00:00', vote_count: 1, has_voted: true, votes: [{ user_id: 'me' }] }],
} as unknown as RehearsalPoll;

const view = (adminThere: boolean) =>
  render(
    <EventsView
      eventFilter="ALL"
      setEventFilter={() => {}}
      eventSearch=""
      setEventSearch={() => {}}
      eventView="list"
      groupedEvents={[]}
      allEvents={[]}
      rawEvents={[]}
      onEventClick={() => {}}
      currentUserId="me"
      isAdmin
      isAdminOfBand={(id) => (id === 'other' ? adminThere : true)}
      rehearsalPolls={[poll]}
    />,
  );

afterEach(cleanup);

describe('217: the Calendar row', () => {
  it('a plain member of the poll\'s band is offered no Lock in, admin elsewhere or not', () => {
    view(false);
    expect(screen.getByTestId('poll-row').getAttribute('data-poll-step')).toBe('change');
    expect(screen.queryByRole('button', { name: /^Lock in/ })).toBeNull();
  });
  it('an admin of the poll\'s band is, once everyone answered', () => {
    view(true);
    expect(screen.getByRole('button', { name: /^Lock in/ })).toBeTruthy();
  });
});
