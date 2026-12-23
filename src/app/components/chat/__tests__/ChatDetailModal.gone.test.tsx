// Owner, Dec 23: the chat of a deleted event opened as "No messages yet".
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';

const svc = vi.hoisted(() => ({ getMessages: vi.fn(), getChat: vi.fn(), getChatParticipants: vi.fn() }));
const answer = vi.hoisted(() => ({ event: { data: null, error: null } as { data: unknown; error: unknown } }));
vi.mock('@/lib/services/chats', async (original) => ({
  ...(await original<typeof import('@/lib/services/chats')>()),
  ...svc,
  markChatAsRead: vi.fn(async () => ({})),
  subscribeToChat: () => () => {},
  subscribeToReceipts: () => () => {},
}));
vi.mock('@/lib/supabase', () => {
  const b: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res(answer.event) : b),
    apply: () => b,
  });
  return { supabase: new Proxy({}, { get: () => () => b }), getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
});
vi.mock('@/lib/services/notifications', () => ({ markChatNotificationsAsRead: vi.fn(), sendPushToUsers: vi.fn() }));
vi.mock('@/lib/services/activeChatTracker', () => ({ setActiveChat: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/presence', () => ({ useOnlinePresence: () => new Set<string>() }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

import { ChatDetailModal } from '../ChatDetailModal';
import { chatsGone, onChatsGone, type ChatsGone } from '@/lib/chatsGone';

const chat = { id: 'c1', type: 'event' as const, name: 'Rooftop party', initials: 'RP', unread: 0, eventId: 'e1' };
const onClose = vi.fn();
const onGone = vi.fn();
let said: ChatsGone[];
let off: () => void;
beforeEach(() => {
  localStorage.clear();
  said = [];
  off = onChatsGone((g) => said.push(g));
  onClose.mockReset();
  onGone.mockReset();
  Element.prototype.scrollIntoView = vi.fn();
  svc.getMessages.mockReset().mockResolvedValue({ data: [], error: null });
  svc.getChatParticipants.mockReset().mockResolvedValue({ data: [] });
  svc.getChat.mockReset().mockResolvedValue({ data: null, error: { code: 'PGRST116', message: '0 rows' } });
  answer.event = { data: null, error: null };
});
afterEach(() => { off(); cleanup(); });
const open = () => render(<ChatDetailModal chat={chat} onClose={onClose} onGone={onGone} />);

describe('The chat of an event that was deleted', () => {
  it('opened: it closes and leaves the list; "deleted" is not said, as an event I can no longer see answers the same', async () => {
    open();
    await waitFor(() => expect(onGone).toHaveBeenCalledTimes(1));
    expect(onGone).toHaveBeenCalledWith(false);
    expect(said).toEqual([{ chatIds: ['c1'] }]);
  });

  it('the event is still there, the chat is not mine any more: said as before, and off the list', async () => {
    answer.event = { data: { id: 'e1' }, error: null };
    open();
    expect(await screen.findByText('You no longer have access to this chat.')).toBeTruthy();
    expect(onGone).not.toHaveBeenCalled();
    expect(said).toEqual([{ chatIds: ['c1'] }]);
  });

  it('no connection: nothing closes and nothing leaves the list', async () => {
    svc.getChat.mockResolvedValue({ data: null, error: { code: '', message: 'TypeError: Failed to fetch' } });
    open();
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(onGone).not.toHaveBeenCalled();
    expect(said).toEqual([]);
  });

  it('deleted by somebody else while it is open: it closes', async () => {
    svc.getChat.mockResolvedValue({ data: null, error: { code: '', message: 'TypeError: Failed to fetch' } });
    open();
    await act(async () => { chatsGone({ eventIds: ['other'] }); });
    expect(onGone).not.toHaveBeenCalled();
    await act(async () => { chatsGone({ eventIds: ['e1'] }); });
    expect(onGone).toHaveBeenCalledTimes(1);
    expect(onGone).toHaveBeenCalledWith(true);
  });
});
