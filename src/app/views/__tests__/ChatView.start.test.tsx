/**
 * "Start a conversation": beside the list while no chat is open, and the Chat page itself while there is none.
 * Only the ways that have somebody are offered, and the sentence is true of the list.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen, fireEvent } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'me' } }) }));
const layout = vi.hoisted(() => ({ two: false }));
vi.mock('@/lib/deviceRegions', async (orig) => {
  const real = await orig<typeof import('@/lib/deviceRegions')>();
  return { ...real, useRailLayout: () => ({ wide: layout.two, rail: false, twoPane: layout.two, navDock: layout.two ? 'left' as const : 'bottom' as const }) };
});
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { ChatView } from '../ChatView';
import type { ChatItem } from '@/app/data/chats';

afterEach(() => {
  cleanup();
  layout.two = false;
});

const one: ChatItem = { id: 1, uuid: 'c1', type: 'band', name: 'Velvet Static', initials: 'VS', lastMessage: 'In G?', time: '10:02', unread: 0, status: 'read' };

const show = (props: Partial<React.ComponentProps<typeof ChatView>> = {}) =>
  render(<ChatView chatFilter="all" setChatFilter={() => {}} chatSearch="" setChatSearch={() => {}} filteredChats={[]} {...props} />);

describe('Start a conversation', () => {
  it('no chat yet, one column: it is the page, and each way opens New chat on its own tab', () => {
    const start = vi.fn();
    show({ noChats: true, resting: true, onStartChat: start, ways: { direct: true, band: 'Velvet Static', event: true } });
    expect(screen.getByRole('heading', { name: 'Start a conversation' })).toBeTruthy();
    expect(screen.queryByText('Or tap a chat to read it here.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^One bandmate/ }));
    fireEvent.click(screen.getByRole('button', { name: /^The whole band.*Velvet Static/ }));
    fireEvent.click(screen.getByRole('button', { name: /^The people on a gig/ }));
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(start.mock.calls).toEqual([['direct'], ['band'], ['event'], [undefined]]);
  });

  it('a way with nobody to write to is not offered', () => {
    show({ noChats: true, ways: { direct: false, band: null, event: false } });
    expect(screen.queryByRole('button', { name: /bandmate|whole band|on a gig/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'New chat' })).toBeTruthy();
  });

  it('two columns: beside the list, with the way to read one; not once something is open', () => {
    layout.two = true;
    const { rerender } = show({ filteredChats: [one], resting: true });
    const right = screen.getByRole('region', { name: 'Start a conversation' });
    expect(right.textContent).toContain('Or tap a chat to read it here.');
    rerender(<ChatView chatFilter="all" setChatFilter={() => {}} chatSearch="" setChatSearch={() => {}} filteredChats={[one]} resting={false} />);
    expect(screen.queryByRole('region', { name: 'Start a conversation' })).toBeNull();
  });

  it('never says to tap a chat while they are being read or could not be', () => {
    layout.two = true;
    show({ loading: true, resting: true });
    expect(screen.getByRole('region', { name: 'Start a conversation' }).textContent).toContain('Loading chats');
    cleanup();
    show({ loadFailed: true, resting: true });
    expect(screen.getByRole('region', { name: 'Start a conversation' }).textContent).not.toContain('tap a chat');
  });

  it('two columns, no chat yet: said once, beside the list', () => {
    layout.two = true;
    show({ noChats: true, resting: true });
    expect(screen.getAllByText('No chats yet')).toHaveLength(1);
  });

  it('chats, none on this tab: the list says so, not "No chats yet"', () => {
    show({ chatFilter: 'event' });
    expect(screen.queryByText('No chats yet')).toBeNull();
    expect(screen.getByText(/^Nothing in “/)).toBeTruthy();
  });
});
