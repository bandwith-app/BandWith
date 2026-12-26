/** The chat list in the look of 2.0: the picked filter has its check, what is new is red everywhere, a name is whole, each row says what it is about. */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent, within } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { ChatView } from '../ChatView';
import type { ChatItem } from '@/app/data/chats';

afterEach(cleanup);

const chat = (over: Partial<ChatItem>): ChatItem => ({
  id: 1, uuid: 'c1', type: 'band', name: 'Velvet Static', initials: 'VS', lastMessage: 'Can we try it in G?', time: '12 min', unread: 0, status: 'read', ...over,
});
const show = (chats: ChatItem[], over: Partial<React.ComponentProps<typeof ChatView>> = {}) =>
  render(<ChatView chatFilter="all" setChatFilter={() => {}} chatSearch="" setChatSearch={() => {}} filteredChats={chats} {...over} />);

describe('the chat list', () => {
  it('the picked filter has a check, and only it', () => {
    show([]);
    const all = screen.getByRole('tab', { name: 'ALL' });
    expect(all.getAttribute('aria-selected')).toBe('true');
    expect(all.querySelectorAll('svg')).toHaveLength(1);
    expect(screen.getByRole('tab', { name: 'DIRECT' }).querySelectorAll('svg')).toHaveLength(0);
  });

  it('what is new is red on a row and on a filter; the picked filter does not count it again', () => {
    show([chat({ unread: 2 })], { unreadCounts: { all: 2, direct: 0, band: 2, event: 0 } });
    const row = screen.getByRole('button', { name: 'Velvet Static, 2 unread' });
    const marks = [within(row).getByText('2'), within(screen.getByRole('tab', { name: 'BANDS, 2 unread' })).getByText('2')];
    for (const m of marks) {
      expect(m.className).toContain('bg-destructive-solid');
      expect(m.className).not.toContain('bg-accent');
    }
    expect(within(screen.getByRole('tab', { name: 'ALL' })).queryByText('2')).toBeNull();
  });

  it('each row says what it is about: a band, or a gig or rehearsal and its day; whose band, with more than one', () => {
    show([
      chat({ id: 1, uuid: 'c1' }),
      chat({ id: 2, uuid: 'c2', type: 'event', name: 'Weekly rehearsal', eventType: 'rehearsal', eventDate: '2099-11-17', bandLabel: 'Night Owls' }),
    ]);
    expect(within(screen.getByRole('button', { name: 'Velvet Static' })).getByText('Band')).toBeTruthy();
    const second = within(screen.getByRole('button', { name: 'Weekly rehearsal' }));
    expect(second.getByText('Rehearsal')).toBeTruthy();
    expect(second.getByText(/Nov 17/)).toBeTruthy();
    expect(second.getByText('Night Owls')).toBeTruthy();
  });

  it('a band chat nobody opened yet has no made-up "now"', () => {
    show([chat({ time: '', lastMessage: 'Say hi to the band' })]);
    expect(screen.queryByText('now')).toBeNull();
  });

  it('a tap on a filter picks it', () => {
    const set = vi.fn();
    show([], { setChatFilter: set });
    fireEvent.click(screen.getByRole('tab', { name: 'EVENTS' }));
    expect(set).toHaveBeenCalledWith('event');
  });
});
