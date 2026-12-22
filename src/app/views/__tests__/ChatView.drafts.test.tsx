/**
 * Dec 20 feedback 226: each chat keeps its own draft, and the chat list says
 * which chat has one ("Draft: Yes, and maybe…" on its row).
 */
import React from 'react';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, cleanup, screen, act } from '@testing-library/react';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn() },
}));
vi.mock('@/lib/AuthContext', () => ({ useOptionalAuth: () => ({ user: { id: 'me' } }) }));
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { ChatView } from '../ChatView';
import { clearFormDraft, writeFormDraft } from '@/lib/formDraft';
import type { ChatItem } from '@/app/data/chats';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const chat = (over: Partial<ChatItem>): ChatItem => ({
  id: 1,
  uuid: 'c1',
  type: 'band',
  name: 'Velvet Static',
  initials: 'VS',
  lastMessage: 'Can we try it in G?',
  time: '10:02',
  unread: 0,
  status: 'read',
  ...over,
});

const show = () =>
  render(
    <ChatView
      chatFilter="all"
      setChatFilter={() => {}}
      chatSearch=""
      setChatSearch={() => {}}
      filteredChats={[
        chat({ id: 1, uuid: 'c1', name: 'Velvet Static' }),
        chat({ id: 2, uuid: 'c2', name: 'Rooftop Session', lastMessage: 'Setlist is attached' }),
      ]}
    />,
  );

describe('chat list drafts', () => {
  it('a chat with a draft shows it on its row instead of the last message', () => {
    writeFormDraft('chat:me:c1', 'Yes, and maybe');
    show();
    expect(screen.getByText('Draft: Yes, and maybe')).toBeTruthy();
    expect(screen.queryByText('Can we try it in G?')).toBeNull();
    // The other chat has none: its last message as before.
    expect(screen.getByText('Setlist is attached')).toBeTruthy();
  });

  it('follows the drafts as they change (sent: the last message is back)', () => {
    show();
    expect(screen.queryByText(/^Draft:/)).toBeNull();
    act(() => writeFormDraft('chat:me:c2', 'On my way'));
    expect(screen.getByText('Draft: On my way')).toBeTruthy();
    act(() => clearFormDraft('chat:me:c2'));
    expect(screen.queryByText(/^Draft:/)).toBeNull();
    expect(screen.getByText('Setlist is attached')).toBeTruthy();
  });

  it('another account\'s draft on this device is not shown', () => {
    writeFormDraft('chat:someone-else:c1', 'private');
    show();
    expect(screen.queryByText(/private/)).toBeNull();
  });
});
