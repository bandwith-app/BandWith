// @vitest-environment jsdom
// Walk I4: "Left the band" was tagged "Invite", pink, with the add-a-person icon.
import React from 'react';
import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));

import { NotificationDetailModal } from '../NotificationDetailModal';

afterEach(cleanup);

const notice = (type: string, title: string) => ({
  id: 'n1', type, title, body: 'Marta Cruz, Velvet Static', data: { member_user_id: 'u-2' },
  created_at: new Date().toISOString(), read: false,
});

describe('news about who is in the band', () => {
  it.each([['member_left', 'Left the band'], ['member_left', 'Removed from band'], ['member_joined', 'New member']])(
    '%s "%s" is about members, not an invite', (type, title) => {
      render(<NotificationDetailModal isOpen onClose={() => {}} notification={notice(type, title)} notifications={[notice(type, title)]} />);
      expect(screen.queryAllByText('Invite')).toHaveLength(0);
      expect(screen.queryAllByText('Members').length).toBeGreaterThan(0);
    },
  );

  it('somebody who asks to join is too, not an "Alert"', () => {
    const asks = { ...notice('system', 'Ana Ruiz wants to join Velvet Static'), data: { kind: 'join_request', request_id: 'r1', name: 'Ana Ruiz' } };
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={asks as never} notifications={[asks as never]} />);
    expect(screen.queryAllByText('Alert')).toHaveLength(0);
    expect(screen.queryAllByText('Members').length).toBeGreaterThan(0);
  });

  it('an invitation is still one', () => {
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={notice('invite_accepted', 'Invite accepted')} notifications={[]} />);
    expect(screen.queryAllByText('Invite').length).toBeGreaterThan(0);
  });
});
