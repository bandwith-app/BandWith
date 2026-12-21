/**
 * 12-20 #229: "Clear all" keeps what waits for my answer. The question says
 * so, only the rest is removed, and after it the inbox reads
 * "3 cleared. 2 still need your answer." above the rows that stayed.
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

describe('Clear all keeps what waits for my answer (#229)', () => {
  it('the question says the invitations and polls stay, and only the rest is removed', () => {
    const onClearAll = vi.fn();
    const all = [update, invite, chat, poll, old];
    const { rerender } = render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={all} onClearAll={onClearAll} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all notifications' }));
    const ask = screen.getByRole('alertdialog');
    expect(ask.textContent).toContain(
      "This removes 3 notifications from your list. Gig invitations and polls that still need your answer stay. You can't undo this.",
    );
    fireEvent.click(within(ask).getByRole('button', { name: 'Clear all' }));
    expect(onClearAll).toHaveBeenCalledTimes(1);
    expect([...onClearAll.mock.calls[0][0]].sort()).toEqual(['n-chat', 'n-old', 'n-update']);

    // The app takes the cleared rows out; the two that wait stay, with the summary above them.
    rerender(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[invite, poll]} onClearAll={onClearAll} />);
    expect(screen.getByRole('status').textContent).toBe('3 cleared. 2 still need your answer.');
    const rows = within(screen.getByRole('list')).getAllByRole('listitem').map((li) => li.textContent || '');
    expect(rows[0]).toContain('Jazz Club Night');
    expect(rows[1]).toContain('Vote on rehearsal dates');
  });

  it('one left to answer reads in the singular', () => {
    const onClearAll = vi.fn();
    const { rerender } = render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[update, invite]} onClearAll={onClearAll} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all notifications' }));
    expect(screen.getByRole('alertdialog').textContent).toContain(
      "This removes 1 notification from your list. Gig invitations and polls that still need your answer stay. You can't undo this.",
    );
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Clear all' }));
    expect(onClearAll.mock.calls[0][0]).toEqual(['n-update']);
    rerender(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[invite]} onClearAll={onClearAll} />);
    expect(screen.getByRole('status').textContent).toBe('1 cleared. 1 still needs your answer.');
  });

  it('nothing to answer: the old question, and everything goes', () => {
    const onClearAll = vi.fn();
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[update, old]} onClearAll={onClearAll} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all notifications' }));
    expect(screen.getByRole('alertdialog').textContent).toContain("This removes all 2 notifications from your list. You can't undo this.");
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Clear all' }));
    expect([...onClearAll.mock.calls[0][0]].sort()).toEqual(['n-old', 'n-update']);
  });

  it('only things to answer: no Clear button (it would remove nothing)', () => {
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[invite, poll]} onClearAll={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Clear all notifications' })).toBeNull();
  });

  it('the summary is gone the next time the inbox opens', () => {
    const onClearAll = vi.fn();
    const { rerender } = render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[update, invite]} onClearAll={onClearAll} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all notifications' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Clear all' }));
    rerender(<NotificationDetailModal isOpen={false} onClose={() => {}} notification={null} notifications={[invite]} onClearAll={onClearAll} />);
    rerender(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[invite]} onClearAll={onClearAll} />);
    expect(screen.queryByText(/cleared\./)).toBeNull();
  });

  it('the summary goes once the rows it counts change (one answered): never a stale count', () => {
    const onClearAll = vi.fn();
    const { rerender } = render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[update, invite, poll]} onClearAll={onClearAll} />);
    fireEvent.click(screen.getByRole('button', { name: 'Clear all notifications' }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Clear all' }));
    rerender(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[invite, poll]} onClearAll={onClearAll} />);
    expect(screen.getByRole('status').textContent).toBe('1 cleared. 2 still need your answer.');
    rerender(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[poll]} onClearAll={onClearAll} />);
    expect(screen.queryByText(/cleared\./)).toBeNull();
  });
});

describe('the app removes only the rows the inbox names (#229)', () => {
  const clearHandler = appSource.slice(appSource.indexOf('onClearAll={'), appSource.indexOf('onMarkAsRead={(id)'));

  it('deletes the ids it is given and keeps the rest on screen', () => {
    expect(clearHandler).toMatch(/onClearAll=\{\(ids/);
    expect(clearHandler).toMatch(/removeNotifications\(ids\)/);
    // Never "every row shown": that took the invitations and polls with it.
    expect(clearHandler).not.toMatch(/shownSelectedNotifications\.map/);
    expect(clearHandler).not.toMatch(/setSelectedNotifications\(\[\]\)/);
  });
});
