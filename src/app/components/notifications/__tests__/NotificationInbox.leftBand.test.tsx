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
