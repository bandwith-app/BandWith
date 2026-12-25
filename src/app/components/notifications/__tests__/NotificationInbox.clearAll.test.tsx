/**
 * 12-20 #229, 2.0: "Clear" takes away the news only; what waits for my answer
 * stays. Nothing to confirm: the app's message has Undo for ten seconds
 * (AuthenticatedApp removeNotifications, lib/deferredDelete).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within, cleanup } from '@testing-library/react';
import appSource from '@/app/AuthenticatedApp.tsx?raw';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));

import { NotificationDetailModal } from '../NotificationDetailModal';

// The first render loads the whole inbox (cold, slow on a busy machine).
vi.setConfig({ testTimeout: 30_000 });

afterEach(cleanup);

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
const chat = item('n-chat', 'chat_message', 'Marta C.', false, 5);
const old = item('n-old', 'event_update', 'Setlist updated', true, 60);
const invite = item('n-invite', 'event_invite', 'Gig invitation: Jazz Club Night', false, 30);
const poll = item('n-poll', 'rehearsal_poll', 'Vote on rehearsal dates', false, 40);

describe('Clear keeps what waits for my answer (#229)', () => {
  const clear = () => screen.queryByRole('button', { name: /^Clear: / });

  it('only the rest is removed, in one tap', () => {
    const onClearAll = vi.fn();
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[update, invite, chat, poll, old]} onClearAll={onClearAll} />);
    // Beside the rows it takes, and named after them.
    expect(within(screen.getByRole('group', { name: 'Other notifications' })).getByRole('button', { name: 'Clear: Other notifications' })).toBe(clear());
    fireEvent.click(clear()!);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onClearAll).toHaveBeenCalledTimes(1);
    expect([...onClearAll.mock.calls[0][0]].sort()).toEqual(['n-chat', 'n-old', 'n-update']);
  });

  it('nothing to answer: everything goes', () => {
    const onClearAll = vi.fn();
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[update, old]} onClearAll={onClearAll} />);
    fireEvent.click(clear()!);
    expect([...onClearAll.mock.calls[0][0]].sort()).toEqual(['n-old', 'n-update']);
  });

  it('only things to answer: no Clear button (it would remove nothing)', () => {
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[invite, poll]} onClearAll={vi.fn()} />);
    expect(clear()).toBeNull();
  });

  it('under Unread it is not offered: it would take rows that are not on screen', () => {
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[update, old]} onClearAll={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /^Unread/ }));
    expect(clear()).toBeNull();
  });
});

describe('the app removes only the rows the inbox names (#229)', () => {
  const clearHandler = appSource.slice(appSource.indexOf('onClearAll={'), appSource.indexOf('onMarkAsRead={(id)'));

  it('holds the delete for Undo, and puts the rows back when it is taken back or not saved', () => {
    const remove = appSource.slice(appSource.indexOf('const removeNotifications = '), appSource.indexOf('const markRows = '));
    expect(remove).toMatch(/scheduleDelete\(\{/);
    expect(remove).toMatch(/restore,/);
    // Never before the ten seconds are over: only inside `run`.
    expect(remove.indexOf('deleteNotificationService(')).toBeGreaterThan(remove.indexOf('run: async'));
  });

  it('deletes the ids it is given and keeps the rest on screen', () => {
    expect(clearHandler).toMatch(/onClearAll=\{\(ids/);
    expect(clearHandler).toMatch(/removeNotifications\(ids\)/);
    // Never "every row shown": that took the invitations and polls with it.
    expect(clearHandler).not.toMatch(/shownSelectedNotifications\.map/);
    expect(clearHandler).not.toMatch(/setSelectedNotifications\(\[\]\)/);
  });
});
