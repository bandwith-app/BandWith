import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));

import { NotificationDetailModal } from '../NotificationDetailModal';

afterEach(cleanup);

// Codex rev4 of #703 #8: the inbox detail got every event on the phone for conflicts too, so a gig
// the member declined that night (still CONFIRMED for the band) read as a schedule conflict. The
// invite's own event comes from every event; conflicts from the member's calendar only.
const invite = {
  id: 'n-invite',
  type: 'event_invite',
  title: 'Gig invitation',
  data: { event_id: 'gig-1', event_title: 'Rooftop Session', event_date: '2026-12-19', event_time: '21:00', venue: 'Brooklyn Bowl' },
  created_at: new Date().toISOString(),
  read: false,
};
const own = { id: 1, eventId: 'gig-1', title: 'Rooftop Session', status: 'CONFIRMED', date: '2026-12-19', time: '21:00', band_id: 'b1', loadInTime: '18:30' };
const declinedThatNight = { id: 2, eventId: 'gig-2', title: 'Harbor Gala', status: 'CONFIRMED', date: '2026-12-19', time: '19:00', band_id: 'b1' };

describe('notification detail: conflicts', () => {
  it('a gig the member declined that night is not a conflict; the invite\'s own event still gives its timings', () => {
    render(
      <NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[]} onMarkAsRead={() => {}}
        calendarEvents={[]} inviteEvents={[own, declinedThatNight] as any} />,
    );
    expect(screen.getByText('No schedule conflicts in your calendar')).toBeTruthy();
    expect(screen.queryByText(/Harbor Gala/)).toBeNull();
    expect(screen.getByText(/Load-in/)).toBeTruthy();
  });

  it('a gig in the calendar that night is a conflict', () => {
    render(
      <NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[]} onMarkAsRead={() => {}}
        calendarEvents={[declinedThatNight] as any} inviteEvents={[own, declinedThatNight] as any} />,
    );
    expect(screen.getByText(/Harbor Gala/)).toBeTruthy();
  });
});
