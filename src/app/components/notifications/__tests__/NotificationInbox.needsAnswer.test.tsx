/**
 * UX audit 12-15 · B-16: the bell keeps every notification.
 * - Opening any item takes it off the number (owner, Dec 22); an unanswered
 *   invite or poll keeps its place under "Your turn" until answered.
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

const sections = () => screen.getAllByRole('group').map((g) => within(g).getAllByRole('heading')[0].textContent);

describe('inbox: invites wait for an answer (B-16)', () => {
  it('pins unanswered invites and polls under "Your turn", newest news below', () => {
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[update, invite, poll, old]} />);
    expect(sections()).toEqual(['Your turn', 'Other notifications']);
    const rows = screen.getAllByRole('listitem').map((li) => li.textContent || '');
    expect(rows[0]).toContain('Brooklyn Bowl');
    expect(rows[1]).toContain('Vote on rehearsal times');
    expect(rows[2]).toContain('Load-in moved');
  });

  // Six rules, Dec 26: a possible gig was a lime circle here and a small dot on Home.
  it('the kind is a small dot before its word, as on Home: no circle filled with its color', () => {
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[invite, poll]} />);
    expect(screen.getAllByTestId('inbox-kind-dot').map((d) => d.className.match(/bg-\S+/)![0])).toEqual(['bg-accent-gig', 'bg-accent-rehearsal']);
    for (const row of screen.getAllByRole('listitem')) expect(row.querySelectorAll('.w-11[class*="bg-accent"]')).toHaveLength(0);
  });

  it('one list, called Notifications, when nothing needs an answer', () => {
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[update, old]} />);
    expect(sections()).toEqual(['Notifications']);
  });

  it('opening an item tells the app, an unanswered invite too', () => {
    const onMarkAsRead = vi.fn();
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[update, invite]} onMarkAsRead={onMarkAsRead} />);
    expect(onMarkAsRead).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Gig invitation: Brooklyn Bowl'));
    expect(onMarkAsRead.mock.calls.map((c) => c[0])).toEqual(['n-invite']);
    // Opened, never answered: only an answer says so.
    expect(onMarkAsRead.mock.calls[0][1]).not.toBe(true);
  });

  it('opened and not answered: out of the number and the Unread filter, still pinned, kept by Clear all', () => {
    const at = new Date(now).toISOString();
    const onClearAll = vi.fn();
    const props = { isOpen: true, onClose: () => {}, notification: null, onClearAll, onMarkAllAsRead: vi.fn() };
    render(<NotificationDetailModal {...props} notifications={[{ ...invite, read_at: at }, { ...poll, read_at: at }, old]} />);
    const rows = () => screen.getAllByRole('listitem').map((li) => li.textContent || '');
    expect(sections()).toEqual(['Your turn', 'Other notifications']);
    expect(rows()[0]).toContain('Brooklyn Bowl');
    expect(rows()[1]).toContain('Vote on rehearsal times');
    // No red dot, no "Mark all read", nothing under Unread.
    expect(screen.queryByLabelText('Unread')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mark all read' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Clear: Other notifications' }));
    expect(onClearAll).toHaveBeenCalledWith(['n-old']);
    fireEvent.click(screen.getByRole('button', { name: /^Unread/ }));
    expect(screen.getByText('All caught up')).toBeTruthy();
  });

  it('"Mark all read" shows only when something besides invites and polls is unread', () => {
    const onMarkAllAsRead = vi.fn();
    const { rerender } = render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[invite, poll, old]} onMarkAllAsRead={onMarkAllAsRead} />);
    expect(screen.queryByRole('button', { name: 'Mark all read' })).toBeNull();
    rerender(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[invite, poll, update, old]} onMarkAllAsRead={onMarkAllAsRead} />);
    fireEvent.click(screen.getByRole('button', { name: 'Mark all read' }));
    // The rows it names, never an invite or a poll that still asks.
    expect(onMarkAllAsRead).toHaveBeenCalledWith(['n-update']);
  });
});

describe('the app keeps notifications it opens (B-16)', () => {
  const inboxProps = appSource.slice(appSource.indexOf('<NotificationDetailModal key="notification-detail"'), appSource.indexOf('onClearAll={'));

  it('opening the RSVP sheet, the vote sheet or a screen deletes nothing', () => {
    expect(inboxProps).toContain('onOpenRSVP=');
    expect(inboxProps).not.toMatch(/removeNotifications\(/);
  });

  it('a push or inbox target counts as opened once its screen is open, never answered, never deleted', () => {
    const handler = appSource.slice(appSource.indexOf('const done = () =>'), appSource.indexOf('const done = () =>') + 200);
    expect(handler).toContain('markRowsOpenedRef.current');
    expect(handler).not.toContain('removeNotifications');
  });

  it('"Mark all read" leaves invites and polls that still need an answer', () => {
    const markAll = appSource.slice(appSource.indexOf('onMarkAllAsRead={'), appSource.indexOf('onDelete={(id)'));
    expect(markAll).not.toMatch(/markAllNotificationsAsRead\(/);
    // Only the rows the inbox names (tested above): the app never widens them.
    expect(markAll).toMatch(/onMarkAllAsRead=\{markRowsRead\}/);
  });

  it('opening the urgent pop-up is not an answer: the invite is opened, no more', () => {
    const open = appSource.slice(appSource.indexOf('const handleOpenUrgentNotification'), appSource.indexOf('// 1. Immediately remove notification badge'));
    expect(open).toMatch(/setRsvpNotification\(notif\)/);
    expect(open).toContain('markRowsOpenedRef.current([notif.id])');
    expect(open).not.toContain('markRowsReadRef');
    expect(open).toMatch(/return;/);
  });
});
