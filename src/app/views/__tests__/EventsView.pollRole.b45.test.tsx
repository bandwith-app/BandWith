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

const proposal = {
  id: 'p1', band_id: 'other', created_by: 'someone', creator_role: 'member', title: 'Horns proposal', status: 'proposed',
  created_at: new Date().toISOString(), updated_at: new Date().toISOString(), options: [],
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
      rehearsalPolls={[proposal]}
      onConvertProposal={() => {}}
    />,
  );

afterEach(cleanup);

describe('217: the Calendar card', () => {
  it('a plain member of the poll\'s band gets no admin action, admin elsewhere or not', () => {
    view(false);
    expect(screen.queryByRole('button', { name: 'Build poll' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Decline' })).toBeNull();
  });
  it('an admin of the poll\'s band does', () => {
    view(true);
    expect(screen.getByRole('button', { name: 'Build poll' })).toBeTruthy();
  });
});
