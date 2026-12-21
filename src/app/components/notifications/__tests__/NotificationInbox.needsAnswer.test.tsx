/**
 * UX audit 12-15 · B-16: the bell keeps every notification.
 * - Opening an item marks it read; an unanswered gig invite stays unread
 *   (read once answered) and keeps its place under "Needs your answer".
 * - "Mark all read" leaves invites and polls that still need an answer.
 * - Opening the RSVP / vote sheet or an item's screen never deletes it.
 */
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import appSource from '@/app/AuthenticatedApp.tsx?raw';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));

import { NotificationDetailModal } from '../NotificationDetailModal';

const now = Date.now();
const item = (id: string, type: string, title: string, read = false, minutesAgo = 0) => ({
  id,
  type,
  title,
  body: '',
  data: { event_id: `gig-${id}` },
  created_at: new Date(now - minutesAgo * 60_000).toISOString(),
  read,
});

const update = item('n-update', 'event_update', 'Load-in moved to 5 PM', false, 1);
const invite = item('n-invite', 'event_invite', 'Gig invitation: Brooklyn Bowl', false, 30);
const poll = item('n-poll', 'rehearsal_poll', 'Vote on rehearsal times', false, 40);
const old = item('n-old', 'event_update', 'Setlist updated', true, 60);

describe('inbox: invites wait for an answer (B-16)', () => {
  it('pins unanswered invites and polls under "Needs your answer", newest news below', () => {
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[update, invite, poll, old]} />);
    const list = screen.getByRole('list');
    const titles = within(list).getAllByRole('heading').map((h) => h.textContent);
    expect(titles).toEqual(['Needs your answer', 'Other notifications']);
    const rows = within(list).getAllByRole('listitem').map((li) => li.textContent || '');
    expect(rows[0]).toContain('Brooklyn Bowl');
    expect(rows[1]).toContain('Vote on rehearsal times');
    expect(rows[2]).toContain('Load-in moved');
  });

  it('no section titles when nothing needs an answer', () => {
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[update, old]} />);
    expect(within(screen.getByRole('list')).queryAllByRole('heading')).toHaveLength(0);
  });

  it('opening an unanswered invite does not mark it read; other items are read when opened', () => {
    const onMarkAsRead = vi.fn();
    const { rerender } = render(<NotificationDetailModal isOpen onClose={() => {}} notification={invite} notifications={[]} onMarkAsRead={onMarkAsRead} />);
    expect(onMarkAsRead).not.toHaveBeenCalled();
    rerender(<NotificationDetailModal isOpen={false} onClose={() => {}} notification={invite} notifications={[]} onMarkAsRead={onMarkAsRead} />);
    rerender(<NotificationDetailModal isOpen onClose={() => {}} notification={update} notifications={[]} onMarkAsRead={onMarkAsRead} />);
    expect(onMarkAsRead).toHaveBeenCalledWith('n-update');
  });

  it('"Mark all read" shows only when something besides invites and polls is unread', () => {
    const onMarkAllAsRead = vi.fn();
    const { rerender } = render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[invite, poll, old]} onMarkAllAsRead={onMarkAllAsRead} />);
    expect(screen.queryByRole('button', { name: 'Mark all read' })).toBeNull();
    rerender(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[invite, poll, update, old]} onMarkAllAsRead={onMarkAllAsRead} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
    expect(onMarkAllAsRead).toHaveBeenCalled();
  });
});

describe('the app keeps notifications it opens (B-16)', () => {
  const inboxProps = appSource.slice(appSource.indexOf('<NotificationDetailModal key="notification-detail"'), appSource.indexOf('onClearAll={'));

  it('opening the RSVP sheet, the vote sheet or a screen deletes nothing', () => {
    expect(inboxProps).toContain('onOpenRSVP=');
    expect(inboxProps).not.toMatch(/removeNotifications\(/);
  });

  it('a push or inbox target marks the row read once its screen is open, never deletes it', () => {
    const handler = appSource.slice(appSource.indexOf('const done = () =>'), appSource.indexOf('const done = () =>') + 200);
    expect(handler).toContain('markRowsReadRef.current');
    expect(handler).not.toContain('removeNotifications');
  });

  it('"Mark all read" leaves invites and polls that still need an answer', () => {
    const markAll = appSource.slice(appSource.indexOf('onMarkAllAsRead={'), appSource.indexOf('onDelete={(id)'));
    expect(markAll).not.toMatch(/markAllNotificationsAsRead\(/);
    // The inbox's own rule (src/lib/inboxClear.ts): invites, polls, anything asking for an RSVP.
    expect(markAll).toMatch(/needsYourAnswer\(n\)/);
  });

  it('opening the urgent pop-up is not an answer: the invite stays unread', () => {
    const open = appSource.slice(appSource.indexOf('const handleOpenUrgentNotification'), appSource.indexOf('// 1. Immediately remove notification badge'));
    expect(open).toMatch(/setRsvpNotification\(notif\)/);
    expect(open).toMatch(/return;/);
  });
});
