// @vitest-environment jsdom
// Offline study, Dec 24: a chat read this morning opened with no signal as "Couldn't load the messages".
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';

const svc = vi.hoisted(() => ({ getMessages: vi.fn(), getChat: vi.fn(), getChatParticipants: vi.fn() }));
vi.mock('@/lib/offline/storage', async () => (await import('@/lib/offline/__tests__/keptStore')).storageMock());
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
import { keptStore } from '@/lib/offline/__tests__/keptStore';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';

const chat = { id: 'c1', type: 'band' as const, name: 'Hudson Line', initials: 'HL', unread: 0 };
const msg = (id: string, content: string, at: string) => ({ id, chat_id: 'c1', sender_id: 'u2', content, message_type: 'text', edited: false, deleted: false, created_at: at, sender: { id: 'u2', full_name: 'Marta Reyes' } });
const NO_SIGNAL = { data: null, error: { code: '', message: 'TypeError: Failed to fetch' } };
const open = () => render(<ChatDetailModal chat={chat} onClose={() => {}} />);
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });

beforeEach(() => {
  localStorage.clear();
  keptStore.clear();
  setDeviceAccount('me');
  Element.prototype.scrollIntoView = vi.fn();
  svc.getMessages.mockReset().mockResolvedValue({ data: [msg('m1', 'Load-in is at 5 by the back door', '2026-12-24T14:00:00Z')], error: null });
  svc.getChatParticipants.mockReset().mockResolvedValue({ data: [] });
  svc.getChat.mockReset().mockResolvedValue(NO_SIGNAL);
});
afterEach(() => { cleanup(); __resetDeviceAccount(); });

describe('a chat opened again with no signal', () => {
  it('its last messages are there to reread, with when they were saved; new ones when the signal is back', async () => {
    open();
    await screen.findByText('Load-in is at 5 by the back door');
    expect(screen.queryByText(/^Saved copy from/)).toBeNull();
    await settle();
    cleanup();
    svc.getMessages.mockResolvedValue(NO_SIGNAL);
    open();
    await screen.findByText('Load-in is at 5 by the back door');
    expect(screen.getByText(/^Saved copy from/)).toBeTruthy();
    svc.getMessages.mockResolvedValue({ data: [msg('m2', 'Doors at 7', '2026-12-24T15:00:00Z')], error: null });
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await screen.findByText('Doors at 7');
    await waitFor(() => expect(screen.queryByText(/^Saved copy from/)).toBeNull());
  });

  it('never opened here: it says it could not load them, not that there are none', async () => {
    svc.getMessages.mockResolvedValue(NO_SIGNAL);
    open();
    await settle();
    expect(screen.queryByText('No messages yet')).toBeNull();
    expect(screen.queryByText(/^Saved copy from/)).toBeNull();
  });
});
