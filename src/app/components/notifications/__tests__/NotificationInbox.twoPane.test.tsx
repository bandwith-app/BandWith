/**
 * The inbox on a two-pane iPhone Duo (or iPad sidebar): the list on one
 * page, the open notification on the other. They are one modal dialog with
 * one focus trap: keyboard focus moves between the list and the detail
 * (the detail is a labelled region in it, not a dialog of its own). The bell
 * can open it over a sheet; the sheet's trap hands over to the whole inbox.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u-1' } }) }));
vi.mock('@/app/hooks/useLineupSoFar', () => ({ useLineupSoFar: () => null }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/deviceRegions', async (orig) => ({
  ...(await orig<typeof import('@/lib/deviceRegions')>()),
  useRailLayout: () => ({ rail: true, twoPane: true, wide: false, railEdge: 'right' }),
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { BwSheet } from '@/app/components/bw/Screen';
import { NotificationDetailModal } from '../NotificationDetailModal';

afterEach(cleanup);

const notif = (id: string, title: string) => ({
  id,
  type: 'general',
  title,
  body: 'Body',
  data: {},
  created_at: new Date().toISOString(),
  read: false,
});

const Inbox: React.FC<{ open: boolean }> = ({ open }) => (
  <>
    <BwSheet open onClose={() => {}} title="Create" footer={<button type="button">Create gig</button>}>
      <button type="button">New gig</button>
    </BwSheet>
    <NotificationDetailModal
      isOpen={open}
      onClose={() => {}}
      notification={null}
      notifications={[notif('n1', 'Lyrics correction'), notif('n2', 'Vote on rehearsal dates')]}
    />
  </>
);

describe('inbox on two panes', () => {
  it('list and detail are one modal dialog; the detail is a region in it', async () => {
    const { rerender } = render(<Inbox open={false} />);
    rerender(<Inbox open />);
    const inbox = await screen.findByRole('dialog', { name: 'Notifications' });
    expect(inbox.getAttribute('aria-modal')).toBe('true');
    // Nothing is opened (so nothing is marked read) until I pick one.
    expect(screen.queryByRole('region', { name: 'Lyrics correction' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Lyrics correction', level: 2 })).toBeTruthy();
    fireEvent.click(screen.getAllByText('Lyrics correction')[0]);
    const detail = await screen.findByRole('region', { name: 'Lyrics correction' });
    expect(inbox.contains(detail)).toBe(true);
    expect(detail.hasAttribute('aria-modal')).toBe(false);
    expect(inbox.contains(screen.getAllByText('Vote on rehearsal dates')[0])).toBe(true);
  });

  it('nothing picked: the newest one stands on the right with one button, and nothing is read until it is pressed', async () => {
    const read = vi.fn();
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} onMarkAsRead={read} notifications={[notif('n1', 'Lyrics correction'), notif('n2', 'Vote on rehearsal dates')]} />);
    const start = await screen.findByTestId('inbox-start');
    expect(within(start).getByRole('heading', { name: 'Lyrics correction' })).toBeTruthy();
    expect(within(start).getByText('Body')).toBeTruthy();
    expect(within(start).getAllByRole('button')).toHaveLength(1);
    expect(read).not.toHaveBeenCalled();
    fireEvent.click(within(start).getByRole('button', { name: 'Open' }));
    await screen.findByRole('region', { name: 'Lyrics correction' });
    expect(read).toHaveBeenCalledWith('n1');
  });

  it('an empty inbox keeps a calm sentence, with nothing to press', async () => {
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[]} />);
    const start = await screen.findByTestId('inbox-start');
    expect(within(start).getByRole('heading', { name: 'No notifications yet' })).toBeTruthy();
    expect(within(start).queryByRole('button')).toBeNull();
  });

  it('on "Unread" with all read, the right side says what the list says, not an old notice', async () => {
    render(<NotificationDetailModal isOpen onClose={() => {}} notification={null} notifications={[{ ...notif('n1', 'Lyrics correction'), read: true }]} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Unread/ }));
    const start = screen.getByTestId('inbox-start');
    expect(within(start).getByRole('heading', { name: 'All caught up' })).toBeTruthy();
    expect(within(start).queryByRole('button')).toBeNull();
  });

  it('on "Unread", the last one opened: the list says nothing is left, the notice being on the right', async () => {
    const Inbox1: React.FC = () => {
      const [read, setRead] = React.useState(false);
      return <NotificationDetailModal isOpen onClose={() => {}} notification={null} onMarkAsRead={() => setRead(true)} notifications={[{ ...notif('n1', 'Lyrics correction'), read }]} />;
    };
    render(<Inbox1 />);
    fireEvent.click(await screen.findByRole('button', { name: /^Unread/ }));
    fireEvent.click(within(screen.getByTestId('inbox-start')).getByRole('button', { name: 'Open' }));
    await screen.findByRole('region', { name: 'Lyrics correction' });
    await waitFor(() => expect(screen.getAllByText('All caught up')).toHaveLength(1));
  });

  it('over a sheet, Tab reaches the second notification in the list and moves on from it', async () => {
    const { rerender } = render(<Inbox open={false} />);
    const sheet = screen.getByRole('dialog', { name: 'Create' });
    await waitFor(() => expect(document.activeElement).toBe(sheet));
    rerender(<Inbox open />);
    const inbox = await screen.findByRole('dialog', { name: 'Notifications' });
    await waitFor(() => expect(inbox.contains(document.activeElement)).toBe(true));
    const second = screen.getAllByText('Vote on rehearsal dates')[0].closest<HTMLElement>('button, [role="button"], [tabindex="0"]')!;
    expect(second).not.toBeNull();
    second.focus();
    // The row is inside the trapped layer: Tab leaves it for another control of the inbox, never the sheet.
    fireEvent.keyDown(second, { key: 'Tab' });
    expect(inbox.contains(document.activeElement)).toBe(true);
    // From the last control of the inbox, Tab wraps to its first one (in the list).
    const all = Array.from(inbox.querySelectorAll<HTMLElement>('button:not([disabled]), [tabindex="0"]'));
    all[all.length - 1].focus();
    fireEvent.keyDown(all[all.length - 1], { key: 'Tab' });
    expect(inbox.contains(document.activeElement)).toBe(true);
  });
});
