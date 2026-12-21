/**
 * Dec 20 feedback, block 4 (E4), case 309: the invite's conflict row said
 * "Pier Social · 21:00" and its text "at 20:00", while the app says 9 PM.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));

import { NotificationDetailModal } from '../NotificationDetailModal';

afterEach(cleanup);

const invite = {
  id: 'n-invite',
  type: 'event_invite',
  title: 'New Rehearsal',
  body: 'Leo M. scheduled "Weekly rehearsal" for Sun, Dec 13 at 20:00. Confirm your availability.',
  data: { event_id: 'reh-1', event_title: 'Weekly rehearsal', event_date: '2026-12-13', event_time: '20:00', event_type: 'rehearsal' },
  created_at: new Date().toISOString(),
  read: false,
};
const pierSocial = { id: 2, eventId: 'gig-2', title: 'Pier Social', status: 'CONFIRMED', date: '2026-12-13', time: '21:00', band_id: 'b1' };

describe('309: the invite says 8 PM and 9 PM', () => {
  it('conflict row and text in the English clock', () => {
    render(
      <NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[]} onMarkAsRead={() => {}}
        calendarEvents={[pierSocial] as any} inviteEvents={[pierSocial] as any} />,
    );
    expect(screen.getByText('Pier Social · 9 PM')).toBeTruthy();
    expect(screen.queryByText(/21:00/)).toBeNull();
    expect(screen.getByText(/for Sun, Dec 13 at 8 PM\./)).toBeTruthy();
    expect(screen.queryByText(/20:00/)).toBeNull();
  });
});
