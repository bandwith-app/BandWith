/**
 * P6 (28 Nov): an event chat's tile has its event's colour (a rehearsal chat
 * showed as a gig) and, once the event is over, the same colour desaturated.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup, screen } from '@testing-library/react';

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
  id: 1,
  uuid: 'c1',
  type: 'event',
  name: 'Weekly rehearsal',
  initials: 'WR',
  lastMessage: 'Marta: see you there',
  time: '10:02',
  unread: 0,
  status: 'read',
  ...over,
});

const tile = (name: string) => screen.getByTestId(`chat-tile-${name}`);

const show = (chats: ChatItem[]) =>
  render(
    <ChatView chatFilter="all" setChatFilter={() => {}} chatSearch="" setChatSearch={() => {}} filteredChats={chats} />,
  );

describe('event chat tiles', () => {
  it('a rehearsal chat is blue, a gig chat lime', () => {
    show([
      chat({ id: 1, uuid: 'c1', name: 'Weekly rehearsal', eventType: 'rehearsal' }),
      chat({ id: 2, uuid: 'c2', name: 'Rooftop Session', eventType: 'gig' }),
    ]);
    expect(tile('Weekly rehearsal').style.backgroundColor).toBe('var(--accent-rehearsal)');
    expect(tile('Rooftop Session').style.backgroundColor).toBe('var(--accent-gig)');
  });

  it('a past event keeps its hue, desaturated', () => {
    show([chat({ name: 'Brooklyn Bowl', eventType: 'gig', eventPast: true })]);
    const bg = tile('Brooklyn Bowl').getAttribute('style') || '';
    expect(bg).toContain('--accent-gig');
    expect(bg).toContain('--accent-past');
  });
});
