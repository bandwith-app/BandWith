import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent } from '@testing-library/react';

const rt = vi.hoisted(() => ({
  onMessage: null as null | ((m: any) => void),
  opts: null as null | { onStatus?: (s: string) => void; onDeleted?: (id: string) => void },
}));
// What every direct supabase query in the modal resolves to (band checks).
const sb = vi.hoisted(() => ({ result: { data: null, error: null } as { data: unknown; error: unknown } }));
const rule = vi.hoisted(() => ({ Err: class ChatRuleError extends Error {}, Sender: class ChatSenderChangedError extends Error {} }));
// Who the session says is signed in (getSafeUser).
const who = vi.hoisted(() => ({ id: 'me' as string | null }));
const svc = vi.hoisted(() => ({
  getMessages: vi.fn(),
  getChat: vi.fn(),
  getChatParticipants: vi.fn(),
  sendMessage: vi.fn(),
  markChatAsRead: vi.fn(async () => ({})),
  removeChatFromList: vi.fn(async () => ({ error: null })),
  deleteMessageForEveryone: vi.fn(async () => ({ error: null })),
  setChatMuted: vi.fn(async () => ({ error: null })),
}));

vi.mock('@/lib/services/chats', () => ({
  getMessages: svc.getMessages,
  getQuotedNow: vi.fn(async () => null),
  getChat: svc.getChat,
  getChatParticipants: svc.getChatParticipants,
  sendMessage: svc.sendMessage,
  markChatAsRead: svc.markChatAsRead,
  subscribeToChat: (_id: string, onMessage: (m: any) => void, opts?: any) => {
    rt.onMessage = onMessage;
    rt.opts = opts ?? null;
    return () => {};
  },
  subscribeToReceipts: () => () => {},
  removeChatFromList: svc.removeChatFromList,
  deleteMessageForEveryone: svc.deleteMessageForEveryone,
  setChatMuted: svc.setChatMuted,
  receiptFor: () => 'sent',
  readersOf: () => ({ read: [], delivered: [], waiting: [] }),
  chatErrorMessage: (e: unknown, fallback: string) => (e instanceof rule.Err ? e.message : fallback),
  isOffTheGig: (s: string | null | undefined) => ['declined', 'dropped_out', 'removed'].includes((s ?? '').trim().toLowerCase()),
  ACTIVE_MEMBER: 'is_active.is.null,is_active.eq.true',
  ChatSenderChangedError: rule.Sender,
}));
vi.mock('@/lib/supabase', () => {
  const b: any = new Proxy(function () {}, {
    get: (_t, prop) => {
      if (prop === 'then') {
        const p = Promise.resolve(sb.result);
        return p.then.bind(p);
      }
      return b;
    },
    apply: () => b,
  });
  return { supabase: new Proxy({}, { get: () => () => b }), getSafeUser: async () => ({ data: { user: who.id ? { id: who.id } : null } }) };
});
vi.mock('@/lib/services/notifications', () => ({ markChatNotificationsAsRead: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/presence', () => ({ useOnlinePresence: () => new Set<string>() }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { ChatDetailModal } from '../ChatDetailModal';
import { watchTouches } from '@/lib/someoneHere';
import type { Message } from '@/lib/services/chats';

const msg = (i: number, sender = 'u1'): Message => ({
  id: `m${i}`,
  chat_id: 'c1',
  sender_id: sender,
  content: `message ${i}`,
  message_type: 'text',
  edited: false,
  deleted: false,
  created_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString(),
  sender: { id: sender, full_name: 'Leo M.' },
});
const range = (a: number, b: number) => Array.from({ length: b - a }, (_, k) => msg(a + k));

let latest: Message[];
const scrollSpy = vi.fn();

const directProp = { id: 'c1', type: 'direct' as const, name: 'Chat', initials: 'CH', unread: 0 };
const participant = (id: string, name: string) => ({ user_id: id, profile: { full_name: name } });

beforeEach(() => {
  vi.useFakeTimers();
  latest = range(50, 100);
  svc.getMessages.mockReset().mockImplementation(async () => ({ data: latest, error: null }));
  svc.markChatAsRead.mockClear();
  svc.getChat.mockReset().mockResolvedValue({
    data: { id: 'c1', type: 'direct', participants: [participant('me', 'Me'), participant('u1', 'Leo M.')] },
    error: null,
  });
  svc.getChatParticipants.mockReset().mockResolvedValue({ data: [participant('me', 'Me'), participant('u1', 'Leo M.')] });
  svc.sendMessage.mockReset().mockResolvedValue({ data: null, error: null });
  scrollSpy.mockReset();
  sb.result = { data: null, error: null };
  who.id = 'me';
  try { localStorage.clear(); } catch { /* none */ }
  rt.onMessage = null;
  rt.opts = null;
  Element.prototype.scrollIntoView = scrollSpy;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const settle = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

// As main.tsx does at the start.
watchTouches();
const MIN = 60_000;
const read = () => svc.markChatAsRead.mock.calls.length;
const touch = (type = 'pointerdown') => act(() => void document.body.dispatchEvent(new Event(type, { bubbles: true })));
const arrives = async (i: number) => {
  act(() => rt.onMessage!(msg(i)));
  await settle();
};
const see = (v: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
};
/** Opened by a tap, all read. */
const open = async (type: 'direct' | 'band' = 'direct') => {
  svc.getChat.mockResolvedValue({ data: { id: 'c1', type, participants: [participant('me', 'Me'), participant('u1', 'Leo M.')] }, error: null });
  touch();
  render(<ChatDetailModal chat={{ ...directProp, type }} onClose={() => {}} />);
  await settle();
  act(() => rt.opts!.onStatus!('SUBSCRIBED'));
  await settle();
  expect(read()).toBeGreaterThan(0);
  svc.markChatAsRead.mockClear();
};

// The screen stays on while the app is in front (owner, Dec 26): a chat left open is on screen, and read by nobody.
describe.each(['direct', 'band'] as const)('a chat left open (%s)', (type) => {
  it('touched lately: a message that comes is read', async () => {
    await open(type);
    await settle(1.5 * MIN);
    await arrives(100);
    expect(read()).toBe(1);
  });

  it('nobody touched the device for 2 minutes: it stays unread, until the next touch', async () => {
    await open(type);
    await settle(2.5 * MIN);
    await arrives(100);
    await settle(5 * MIN);
    expect(read()).toBe(0);
    touch();
    expect(read()).toBe(1);
    // Once.
    touch();
    expect(read()).toBe(1);
  });

  it.each(['keydown', 'input', 'wheel', 'touchmove'])('%s is a touch', async (what) => {
    await open(type);
    await settle(10 * MIN);
    touch(what);
    await arrives(100);
    expect(read()).toBe(1);
  });

  it('the list scrolling by itself to the new message is not', async () => {
    await open(type);
    await settle(10 * MIN);
    await arrives(100);
    touch('scroll');
    expect(read()).toBe(0);
  });

  it('come with the channel down, by the slow reading of the chat: the same', async () => {
    await open(type);
    act(() => rt.opts!.onStatus!('CHANNEL_ERROR'));
    await settle(10 * MIN);
    svc.markChatAsRead.mockClear();
    latest = [...latest, msg(100)];
    await settle(MIN);
    expect(screen.getByText('message 100')).toBeTruthy();
    expect(read()).toBe(0);
    touch();
    expect(read()).toBe(1);
  });

  it('in the background: not read; back in front, it is', async () => {
    await open(type);
    see('hidden');
    await arrives(100);
    expect(read()).toBe(0);
    await settle(10 * MIN);
    see('visible');
    expect(read()).toBe(1);
  });

  it('under another page: not read, though somebody is here; once the chat is back on top, it is', async () => {
    await open(type);
    let top: Element = document.body;
    (document as { elementFromPoint?: unknown }).elementFromPoint = () => top;
    try {
      await arrives(100);
      await settle(MIN);
      expect(read()).toBe(0);
      top = screen.getByText('message 100');
      await settle(1000);
      expect(read()).toBe(1);
    } finally {
      delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    }
  });

  it('the page reloaded by itself on it: opening is no reading', async () => {
    await open(type);
    cleanup();
    await settle(10 * MIN);
    render(<ChatDetailModal chat={{ ...directProp, type }} onClose={() => {}} />);
    await settle();
    expect(read()).toBe(0);
    fireEvent.keyDown(document.body, { key: 'a' });
    expect(read()).toBe(1);
  });
});
