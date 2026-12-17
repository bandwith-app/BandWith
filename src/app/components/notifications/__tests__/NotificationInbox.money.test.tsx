/**
 * UX audit 12-15:
 * - B-12: a member's "Payment received" says the client paid for the gig (not
 *   "you got paid") and opens the gig.
 * - B-17: "Your fee changed" is labeled "Your fee" and opens its gig.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));

import { NotificationDetailModal } from '../NotificationDetailModal';

const created_at = new Date().toISOString();
const memberPayment = {
  id: 'n-pay', type: 'payment_received', title: 'Payment received',
  body: 'The band recorded a payment for Hudson Valley Wedding.',
  data: { event_id: 'gig-1' }, created_at, read: false,
};
const feeChanged = {
  id: 'n-fee', type: 'fee_changed', title: 'Your fee changed',
  body: 'Hudson Valley Wedding · Sat, Mar 14: your fee is now $250 (was $200).',
  data: { event_id: 'gig-1' }, created_at, read: false,
};
const calendarEvents = [{ id: 1, eventId: 'gig-1', title: 'Hudson Valley Wedding', date: '2027-03-14' }];

describe('money notices for members', () => {
  it('"Payment received" for the lineup says the client paid, and opens the gig', () => {
    const onNavigate = vi.fn();
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={memberPayment} notifications={[]} calendarEvents={calendarEvents} onNavigate={onNavigate} />);
    expect(screen.getByRole('heading', { name: 'The client paid for Hudson Valley Wedding' })).toBeTruthy();
    expect(screen.getByText('Your payout is still settled by the band admin.')).toBeTruthy();
    expect(screen.queryByText('Payment received')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Open gig' })[0]);
    expect(onNavigate).toHaveBeenCalled();
  });

  it('"Your fee changed" is labeled Your fee and opens its gig', () => {
    const onNavigate = vi.fn();
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={feeChanged} notifications={[]} onNavigate={onNavigate} />);
    expect(screen.getAllByText('Your fee').length).toBeGreaterThan(0);
    expect(screen.queryByText('Alert')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Open gig' })[0]);
    expect(onNavigate).toHaveBeenCalled();
  });
});
