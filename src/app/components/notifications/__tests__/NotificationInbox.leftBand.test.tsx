/** Second walk H3: after leaving, the bell asks and opens nothing of that band; my own notice is still read. */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));
vi.mock('@/lib/BandContext', async (o) => ({ ...(await o<object>()), useOptionalBand: () => ({ bands: [{ id: 'b2' }] }) }));

import { NotificationDetailModal } from '../NotificationDetailModal';

const poll = {
  id: 'n-poll', type: 'rehearsal_poll', title: 'Vote on rehearsal dates', body: 'Jonah proposed 3 dates.', band_id: 'b1',
  data: { poll_id: 'p1', band_left: 'Velvet Static' }, created_at: new Date().toISOString(), read: true,
};

describe('inbox: a band I left', () => {
  it('the old question says so, and tapping it opens nothing', () => {
    const onOpenPoll = vi.fn();
    const onNavigate = vi.fn();
    const onShowToast = vi.fn();
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[poll]} onOpenPoll={onOpenPoll} onNavigate={onNavigate} onShowToast={onShowToast} />);
    expect(screen.queryByText('Jonah proposed 3 dates.')).toBeNull();
    expect(screen.getByText('You\u2019re no longer in Velvet Static.'.replace('\u2019', "'"))).toBeTruthy();
    fireEvent.click(screen.getByText('Vote on rehearsal dates'));
    expect(onOpenPoll).not.toHaveBeenCalled();
    expect(onNavigate).not.toHaveBeenCalled();
    expect(onShowToast).toHaveBeenCalledWith("You're no longer in Velvet Static.", 'info');
  });
});

// Walk 3-T T2: "You left" ended in an "Open members" button that only said I was no longer there.
describe('my own leaving or removal: a line to read', () => {
  const own = (data: Record<string, unknown>, title: string, body: string) => ({
    id: 'n-own', type: 'member_left', title, body, band_id: 'b1', data, created_at: new Date().toISOString(), read: true,
  });
  it.each([
    [{ left_self: true, skip_push: true }, 'You left Velvet Static', 'You’re no longer in Velvet Static.'],
    [{ removed: true }, 'Removed from Velvet Static', 'An admin removed you from Velvet Static.'],
  ])('opens nothing, and goes once it was seen (%o)', (data, title, body) => {
    const onNavigate = vi.fn();
    const onSeenGone = vi.fn();
    const onShowToast = vi.fn();
    const n = own(data, title, body);
    const props = { onClose: () => {}, notification: null, notifications: [n], onNavigate, onSeenGone, onShowToast };
    const { rerender } = render(<NotificationDetailModal isOpen {...props} />);
    const line = screen.getByText(title);
    expect(line.closest('button, [role="button"]')).toBeNull();
    fireEvent.click(line);
    expect(screen.queryByRole('button', { name: /Open members/ })).toBeNull();
    expect(onNavigate).not.toHaveBeenCalled();
    expect(onShowToast).not.toHaveBeenCalled();
    expect(screen.getByText(body)).toBeTruthy();
    expect(onSeenGone).not.toHaveBeenCalled();
    rerender(<NotificationDetailModal isOpen={false} {...props} />);
    expect(onSeenGone).toHaveBeenCalledWith(['n-own']);
  });

  it('an ordinary notice stays', () => {
    const onSeenGone = vi.fn();
    const props = { onClose: () => {}, notification: null, notifications: [poll], onSeenGone };
    const { rerender } = render(<NotificationDetailModal isOpen {...props} />);
    rerender(<NotificationDetailModal isOpen={false} {...props} />);
    expect(onSeenGone).not.toHaveBeenCalled();
  });
});
