/**
 * Final total audit 12-18 #7: a residency invite kept the fee it was sent with and carries no
 * currency, so the inbox showed $300 in the band's currency after the admin lowered it to €150.
 * It now reads the member's pay on each night as it is now, in the nights' currency, night by
 * night when it differs, and shows no guessed amount until then.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';

const nights = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));
vi.mock('@/lib/residencyInviteNights', async (orig) => ({
  ...(await orig<typeof import('@/lib/residencyInviteNights')>()),
  readInviteNights: (...a: unknown[]) => nights.read(...a),
}));

import { NotificationDetailModal } from '../NotificationDetailModal';

const invite = {
  id: 'n-res', type: 'event_invite', title: 'Residency invitation', body: 'Blue Note Fridays: 2 nights.',
  data: { residency: true, series_id: 's1', event_id: 'r1', event_ids: ['r1', 'r2'], event_title: 'Blue Note Fridays', event_date: '2027-01-08', member_fee: 300, requires_rsvp: true },
  created_at: new Date().toISOString(), read: false,
};
const row = (id: string, date: string, fee: number) => ({ id, date, time: '21:00', fee, currency: 'EUR', status: 'pending' });

beforeEach(() => nights.read.mockReset());
afterEach(cleanup);

describe('a residency invite in the inbox: the pay as it is now', () => {
  it('one pay for every night: in the nights\' currency, not the invite\'s copy', async () => {
    nights.read.mockResolvedValue([row('r1', '2027-01-08', 150), row('r2', '2027-01-15', 150)]);
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[]} calendarEvents={[]} />);
    expect((await screen.findByTestId('invite-fee')).textContent).toBe('€150');
    expect(nights.read).toHaveBeenCalledWith(['r1', 'r2'], 'u-1');
  });

  it('a pay that differs by night: night by night', async () => {
    nights.read.mockResolvedValue([row('r1', '2027-01-08', 300), row('r2', '2027-01-15', 150)]);
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[]} calendarEvents={[]} />);
    const list = await screen.findByTestId('invite-night-fees');
    expect(list.textContent).toContain('€300');
    expect(list.textContent).toContain('€150');
  });

  it('not read (no signal): no amount, never the invite\'s old one', async () => {
    nights.read.mockResolvedValue(null);
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[]} calendarEvents={[]} />);
    await vi.waitFor(() => expect(nights.read).toHaveBeenCalled());
    expect(screen.queryByText(/300/)).toBeNull();
  });
});
