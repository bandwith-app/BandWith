import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, cleanup, screen, fireEvent, within } from '@testing-library/react';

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
  markChatAsRead: vi.fn(async () => ({})),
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
import { CHAT_FALLBACK_POLL_MS } from '@/lib/chatSync';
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
let older: Message[];
const scrollSpy = vi.fn();

const directProp = { id: 'c1', type: 'direct' as const, name: 'Chat', initials: 'CH', unread: 0 };
const participant = (id: string, name: string) => ({ user_id: id, profile: { full_name: name } });

beforeEach(() => {
  vi.useFakeTimers();
  latest = range(50, 100);
  older = range(0, 50);
  svc.getMessages.mockReset().mockImplementation(async (_id: string, opts?: { before?: string }) => ({
    data: opts?.before ? older.filter((m) => m.created_at < opts.before!) : latest,
    error: null,
  }));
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

describe('ChatDetailModal', () => {
  // 12-25: on the Duo laptop a chat opened with its newest message under the composer.
  it('less room for the messages: at the newest one I stay on it, reading back I am not moved', async () => {
    const seen: { el: Element; fire: () => void }[] = [];
    vi.stubGlobal('ResizeObserver', class {
      constructor(private cb: () => void) {}
      observe(el: Element) { seen.push({ el, fire: this.cb }); }
      unobserve() {}
      disconnect() {}
    });
    try {
      render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      const box = seen.find((s) => s.el.contains(screen.getByText('message 99')) && s.el.className.includes('overflow-y-auto'))!;
      const el = box.el as HTMLElement;
      const sizes = (clientHeight: number) => Object.entries({ scrollHeight: 2000, clientHeight }).forEach(([k, value]) => Object.defineProperty(el, k, { value, configurable: true }));
      sizes(600);
      el.scrollTop = 1400;
      fireEvent.scroll(el);
      sizes(300);
      act(() => box.fire());
      expect(el.scrollTop).toBe(1700);
      // A few lines up, reading: the same lines stay above the composer.
      el.scrollTop = 1620;
      fireEvent.scroll(el);
      sizes(260);
      act(() => box.fire());
      expect(el.scrollTop).toBe(1660);
      el.scrollTop = 200;
      fireEvent.scroll(el);
      act(() => box.fire());
      expect(el.scrollTop).toBe(200);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // Dec 27 (owner's phone): the chat opened in the middle of its history right after opening the app.
  it('Realtime answers before the first read is done: it still opens at the newest message', async () => {
    let first = (_: unknown) => {};
    svc.getMessages.mockImplementationOnce(() => new Promise((r) => { first = r; }));
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    act(() => rt.opts?.onStatus?.('SUBSCRIBED'));
    await settle();
    expect(scrollSpy).not.toHaveBeenCalled();
    await act(async () => { first({ data: latest, error: null }); });
    await settle();
    expect(screen.getByText('message 99')).toBeTruthy();
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'auto' });
  });

  it('the messages get taller after opening (the font arrives): it stays at the newest one, also on the way down to it', async () => {
    const seen: { el: Element; fire: () => void }[] = [];
    vi.stubGlobal('ResizeObserver', class {
      constructor(private cb: () => void) {}
      observe(el: Element) { seen.push({ el, fire: this.cb }); }
      unobserve() {}
      disconnect() {}
    });
    try {
      render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      const inside = seen.filter((s) => s.el.contains(screen.getByText('message 99')) && s.el.parentElement?.className.includes('overflow-y-auto')).pop()!;
      const el = inside.el.parentElement as HTMLElement;
      const sizes = (scrollHeight: number) => Object.entries({ scrollHeight, clientHeight: 600 }).forEach(([k, value]) => Object.defineProperty(el, k, { value, configurable: true }));
      sizes(2000);
      // Half way down when they grow.
      el.scrollTop = 900;
      fireEvent.scroll(el);
      sizes(2300);
      act(() => inside.fire());
      expect(el.scrollTop).toBe(1700);
      // Taller again before its own scroll event is told.
      sizes(2390);
      fireEvent.scroll(el);
      act(() => inside.fire());
      expect(el.scrollTop).toBe(1790);
      fireEvent.scroll(el);
      // Gone up to read: nobody is moved.
      el.scrollTop = 500;
      fireEvent.scroll(el);
      sizes(2600);
      act(() => inside.fire());
      expect(el.scrollTop).toBe(500);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('does not jump to the bottom on a poll that brings nothing new', async () => {
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    const afterLoad = scrollSpy.mock.calls.length;
    expect(afterLoad).toBeGreaterThan(0);
    await settle(CHAT_FALLBACK_POLL_MS + 100);
    await settle(CHAT_FALLBACK_POLL_MS + 100);
    expect(scrollSpy.mock.calls.length).toBe(afterLoad);
  });

  it('follows a new message when the reader is at the bottom', async () => {
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    const afterLoad = scrollSpy.mock.calls.length;
    latest = range(51, 101);
    await settle(CHAT_FALLBACK_POLL_MS + 100);
    expect(screen.getByText('message 100')).toBeTruthy();
    expect(scrollSpy.mock.calls.length).toBeGreaterThan(afterLoad);
  });

  it('loads messages older than the last 50 and keeps them through the poll', async () => {
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(screen.queryByText('message 10')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /load earlier messages/i }));
    await settle();
    expect(svc.getMessages).toHaveBeenLastCalledWith('c1', { limit: 50, before: msg(50).created_at });
    expect(screen.getByText('message 10')).toBeTruthy();

    await settle(CHAT_FALLBACK_POLL_MS + 100);
    expect(screen.getByText('message 10')).toBeTruthy();
    expect(screen.getByText('message 99')).toBeTruthy();
  });

  it('hides "Load earlier messages" when the whole history fits', async () => {
    latest = range(0, 12);
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(screen.queryByRole('button', { name: /load earlier messages/i })).toBeNull();
  });

  it('a band chat opened as "direct" (push, inbox) shows as a band chat', async () => {
    svc.getChat.mockResolvedValue({
      data: { id: 'c1', type: 'band', band_id: 'b1', participants: [participant('me', 'Me'), participant('u1', 'Leo M.')] },
      error: null,
    });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    await settle(CHAT_FALLBACK_POLL_MS + 100);
    expect(screen.getByText(/BAND ·/)).toBeTruthy();
    expect(screen.queryByText(/DM ·/)).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Leo M.' })).toBeNull();
  });

  // Part U · U1.8, one clock per language: the event strip (shot-event-chat) says "Load-in 5 PM" in English.
  it('an event chat strip reads the load-in on the 12-hour clock', async () => {
    svc.getChat.mockResolvedValue({
      data: { id: 'c1', type: 'event', event_id: 'e1', participants: [participant('me', 'Me'), participant('u1', 'Leo M.')] },
      error: null,
    });
    sb.result = { data: { id: 'e1', title: 'Rooftop Session', event_type: 'gig', status: 'confirmed', event_date: '2099-11-15', load_in_time: '17:00:00', start_time: '21:00:00', venue_name: 'Aurora Rooftop', venue_city: 'Brooklyn' }, error: null };
    render(<ChatDetailModal chat={{ ...directProp, type: 'event' as never }} onClose={() => {}} />);
    await settle();
    expect(screen.getByText(/Load-in 5 PM/)).toBeTruthy();
    expect(screen.queryByText(/Load-in 17:00/)).toBeNull();
  });

  // Migration 180 (owner decision 11-22): a deleted account's band chat
  // messages stay with sender_id NULL.
  it('a band chat message without sender shows as from a former member', async () => {
    svc.getChat.mockResolvedValue({
      data: { id: 'c1', type: 'band', band_id: 'b1', participants: [participant('me', 'Me'), participant('u1', 'Leo M.')] },
      error: null,
    });
    latest = [{ ...msg(1), sender_id: null, sender: undefined }, msg(2)];
    render(<ChatDetailModal chat={{ ...directProp, type: 'band' as any }} onClose={() => {}} />);
    await settle();
    await settle(CHAT_FALLBACK_POLL_MS + 100);
    expect(screen.getByText('message 1')).toBeTruthy();
    expect(screen.getByText('Former member')).toBeTruthy();
    expect(screen.getAllByText('Leo M.').length).toBeGreaterThan(0);
  });

  // #282 round 4: the other person deleted their account. Their participant
  // row and profile are gone, their direct messages deleted; only the
  // survivor's messages are left (one replying to their own).
  it('a direct chat whose other person deleted their account shows a former member', async () => {
    svc.getChat.mockResolvedValue({ data: { id: 'c1', type: 'direct', participants: [participant('me', 'Me')] }, error: null });
    svc.getChatParticipants.mockResolvedValue({ data: [participant('me', 'Me')] });
    const mine = (i: number) => ({ ...msg(i, 'me'), sender: { id: 'me', full_name: 'Me' } });
    latest = [mine(1), { ...mine(2), reply_to_id: 'm1', reply_to: mine(1) } as Message];
    render(<ChatDetailModal chat={{ ...directProp, name: 'Rosa Diaz', initials: 'RD' }} onClose={() => {}} />);
    await settle();
    await settle(CHAT_FALLBACK_POLL_MS + 100);
    expect(screen.getByRole('heading', { name: /former member/i })).toBeTruthy();
    expect(screen.queryByText(/Rosa Diaz/)).toBeNull();
    expect(screen.getAllByText('message 1').length).toBeGreaterThan(0); // the bubble and the reply quote
    expect(screen.getByText('message 2')).toBeTruthy();
  });

  // No band check to pass in these: the composer stays open.
  const openComposer = () =>
    svc.getChat.mockResolvedValue({ data: { id: 'c1', type: 'direct', participants: [participant('me', 'Me')] }, error: null });

  it('another chat in the same screen starts with an empty composer', async () => {
    openComposer();
    const { rerender } = render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'draft for Leo' } });
    expect(input.value).toBe('draft for Leo');
    rerender(<ChatDetailModal chat={{ ...directProp, id: 'c2' }} onClose={() => {}} />);
    await settle();
    expect((screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement).value).toBe('');
  });

  // Dec 20 feedback 226: half-typed text was gone after opening another chat, Home or the gig.
  it('each chat keeps its own draft: back to a chat, its half-typed text is there', async () => {
    openComposer();
    const input = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    const { rerender } = render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    fireEvent.change(input(), { target: { value: 'Yes, and maybe' } });
    // Another chat at once (no pause for the autosave).
    rerender(<ChatDetailModal chat={{ ...directProp, id: 'c2' }} onClose={() => {}} />);
    await settle();
    expect(input().value).toBe('');
    fireEvent.change(input(), { target: { value: 'Setlist is attached' } });
    rerender(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(input().value).toBe('Yes, and maybe');
    rerender(<ChatDetailModal chat={{ ...directProp, id: 'c2' }} onClose={() => {}} />);
    await settle();
    expect(input().value).toBe('Setlist is attached');
  });

  it('the draft survives the chat closing (Home, the gig) and goes once the message is sent', async () => {
    openComposer();
    svc.sendMessage.mockResolvedValue({ data: { ...msg(205, 'me'), content: 'Yes, and maybe' }, error: null });
    const input = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    const first = render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    fireEvent.change(input(), { target: { value: 'Yes, and maybe' } });
    first.unmount();
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(input().value).toBe('Yes, and maybe');
    fireEvent.keyDown(input(), { key: 'Enter' });
    await settle(600);
    cleanup();
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(input().value).toBe('');
  });

  // Walk 12-R2: the text came back without the message it answered, and was sent as a loose one.
  it('a half-typed reply comes back with the message it answers, and only in its chat', async () => {
    openComposer();
    svc.getMessages.mockResolvedValue({ data: [{ ...msg(301, 'leo'), content: 'Load-in at five?' }], error: null });
    svc.sendMessage.mockResolvedValue({ data: { ...msg(305, 'me'), content: 'Yes, five' }, error: null });
    const input = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    // The quote's row goes with a movement: the field says it at once.
    const answering = () => input().placeholder === 'Write a reply…';
    const { rerender, unmount } = render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    fireEvent.click(screen.getAllByRole('button', { name: 'Reply to message' })[0]);
    fireEvent.change(input(), { target: { value: 'Yes, five' } });
    expect(answering()).toBe(true);
    rerender(<ChatDetailModal chat={{ ...directProp, id: 'c2' }} onClose={() => {}} />);
    await settle();
    expect(answering()).toBe(false);
    rerender(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(answering()).toBe(true);
    unmount();
    const again = render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(input().value).toBe('Yes, five');
    expect(answering()).toBe(true);
    fireEvent.keyDown(input(), { key: 'Enter' });
    await settle(600);
    expect(JSON.stringify(svc.sendMessage.mock.calls[0])).toContain(msg(301, 'leo').id);
    again.unmount();
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(answering()).toBe(false);
  });

  it('says the messages could not be loaded instead of "No messages yet"', async () => {
    svc.getMessages.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(screen.getByText('Could not load the messages')).toBeTruthy();
    expect(screen.queryByText('No messages yet')).toBeNull();
  });

  it('a chat the user can no longer open locks the composer', async () => {
    svc.getChat.mockResolvedValue({ data: null, error: { code: 'PGRST116', message: 'no rows' } });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(screen.getByText('You no longer have access to this chat.')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
  });

  // Walk I2: the message went out, and the red line still said "No connection" under it.
  it('"No connection" goes away once the waiting messages have been sent', async () => {
    openComposer();
    const signal = (on: boolean) => Object.defineProperty(navigator, 'onLine', { configurable: true, value: on });
    signal(false);
    svc.sendMessage.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'on my way' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await settle();
    expect(screen.getByRole('alert').textContent).toBe('No connection. It’s sent when you’re back online.');
    const clientId = svc.sendMessage.mock.calls[0][4];
    svc.sendMessage.mockResolvedValue({ data: { ...msg(207, 'me'), content: 'on my way', client_id: clientId }, error: null });
    signal(true);
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await settle();
    await settle();
    expect(screen.queryByText('Waiting for connection')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // Walk I3: an admin, in a chat with someone who has left, was told that only admins can be written to.
  it('a direct chat with someone who is in none of my bands any more says they left', async () => {
    svc.getChat.mockResolvedValue({ data: { id: 'c1', type: 'direct', participants: [participant('me', 'Me'), participant('u1', 'Marta Cruz')] }, error: null });
    sb.result = { data: [{ band_id: 'b1', user_id: 'me', role: 'admin' }], error: null };
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(screen.getByText('Marta Cruz is no longer in the band.')).toBeTruthy();
    expect(screen.queryByText('Direct messaging is only available with band admins.')).toBeNull();
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
  });

  it('two members of a band, neither an admin: admins only, as before', async () => {
    svc.getChat.mockResolvedValue({ data: { id: 'c1', type: 'direct', participants: [participant('me', 'Me'), participant('u1', 'Marta Cruz')] }, error: null });
    sb.result = { data: [{ band_id: 'b1', user_id: 'me', role: 'member' }, { band_id: 'b1', user_id: 'u1', role: 'member' }], error: null };
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(screen.getByText('Direct messaging is only available with band admins.')).toBeTruthy();
  });

  it('a message that was not sent says so and keeps the text', async () => {
    openComposer();
    svc.sendMessage.mockResolvedValue({ data: null, error: new Error('permission denied for table messages') });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'hello' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await settle();
    expect(screen.getByRole('alert').textContent).toBe('Message not sent. Try again.');
    expect((screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement).value).toBe('hello');
    expect(screen.queryByText(/permission denied/)).toBeNull();
  });

  // Claude review #291 r4: the text went back into the composer after a
  // timeout; sending it again must not make a second copy.
  it('resending the same text from the composer reuses its client id', async () => {
    openComposer();
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new Error('upstream request timeout') });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    const input = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    fireEvent.change(input(), { target: { value: 'see you at 8' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    await settle();
    expect(input().value).toBe('see you at 8');
    svc.sendMessage.mockResolvedValueOnce({ data: { ...msg(201, 'me'), content: 'see you at 8' }, error: null });
    fireEvent.keyDown(input(), { key: 'Enter' });
    await settle();
    const calls = svc.sendMessage.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1][4]).toBe(calls[0][4]);
    // A different message gets a new one.
    svc.sendMessage.mockResolvedValueOnce({ data: { ...msg(202, 'me'), content: 'and bring the cables' }, error: null });
    fireEvent.change(input(), { target: { value: 'and bring the cables' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    await settle();
    expect(svc.sendMessage.mock.calls[2][4]).not.toBe(calls[0][4]);
  });

  // Claude #291 CR6 M4: the text is on the device before the first try,
  // so a send that hangs and an app that is closed lose nothing; once saved
  // it leaves.
  it('a send that hangs: the message is already kept on the device', async () => {
    openComposer();
    let answer: (v: unknown) => void = () => {};
    svc.sendMessage.mockImplementation(() => new Promise((r) => { answer = r; }));
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'gate code 4417' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await settle();
    expect(svc.sendMessage).toHaveBeenCalledTimes(1);
    const kept = JSON.parse(localStorage.getItem('bw:chat_outbox:me') ?? '[]');
    expect(kept).toEqual([expect.objectContaining({ chatId: 'c1', body: 'gate code 4417', clientId: svc.sendMessage.mock.calls[0][4] })]);
    expect(kept[0].refused).toBeUndefined();
    // It answers at last: saved, gone from the device (and no send stays open).
    await act(async () => { answer({ data: { ...msg(204, 'me'), content: 'gate code 4417', client_id: kept[0].clientId }, error: null }); });
    await settle();
    expect(localStorage.getItem('bw:chat_outbox:me')).toBeNull();
  });

  // Codex 11-22 (#291): the chat was closed while the send was out and the
  // server answered with a hiccup (a 5xx: not offline, not a refusal). The
  // text went "back into the composer", which was gone, and the kept copy
  // was dropped: the message was lost.
  describe('a send that fails after the chat was closed', () => {
    const serverDown = () => Object.assign(new Error('Internal Server Error'), { status: 500 });
    const stored = () => JSON.parse(localStorage.getItem('bw:chat_outbox:me') ?? '[]');

    it('a 5xx after the chat was closed: kept as "Not sent" for its chat, never sent again by itself', async () => {
      openComposer();
      let answer: (v: unknown) => void = () => {};
      svc.sendMessage.mockImplementation(() => new Promise((r) => { answer = r; }));
      const first = render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
      fireEvent.change(input, { target: { value: 'Load-in is 5:30 at the Bowery side door' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await settle();
      expect(svc.sendMessage).toHaveBeenCalledTimes(1);
      const clientId = svc.sendMessage.mock.calls[0][4];
      first.unmount();
      await act(async () => { answer({ data: null, error: serverDown() }); });
      await settle();
      // Still on the device, for its chat, marked not sent (`refused`).
      expect(stored()).toEqual([
        expect.objectContaining({ chatId: 'c1', clientId, body: 'Load-in is 5:30 at the Bowery side door', refused: '' }),
      ]);
      // Opened again: "Not sent" with Try again and Delete.
      render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      await settle();
      expect(screen.getByText('Load-in is 5:30 at the Bowery side door')).toBeTruthy();
      expect(screen.getByText('Not sent')).toBeTruthy();
      expect(screen.queryByText('Waiting for connection')).toBeNull();
      expect(screen.getByRole('button', { name: /^Try again: Load-in is 5:30/ })).toBeTruthy();
      expect(screen.getByRole('button', { name: /^Delete unsent message: Load-in is 5:30/ })).toBeTruthy();
      // Not sent again by itself: not on opening, not when the network is back.
      await act(async () => { window.dispatchEvent(new Event('online')); });
      await settle();
      expect(svc.sendMessage).toHaveBeenCalledTimes(1);
      // Try again sends it once, with the same client id.
      svc.sendMessage.mockImplementation(async () => ({ data: { ...msg(206, 'me'), content: 'Load-in is 5:30 at the Bowery side door', client_id: clientId }, error: null }));
      fireEvent.click(screen.getByRole('button', { name: /^Try again: Load-in is 5:30/ }));
      await settle();
      expect(svc.sendMessage).toHaveBeenCalledTimes(2);
      expect(svc.sendMessage.mock.calls[1][4]).toBe(clientId);
      expect(localStorage.getItem('bw:chat_outbox:me')).toBeNull();
    });

    it('the same 5xx with the chat still open: the text goes back into the composer and leaves the device, as before', async () => {
      openComposer();
      let answer: (v: unknown) => void = () => {};
      svc.sendMessage.mockImplementation(() => new Promise((r) => { answer = r; }));
      render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      const input = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
      fireEvent.change(input(), { target: { value: 'Load-in is 5:30 at the Bowery side door' } });
      fireEvent.keyDown(input(), { key: 'Enter' });
      await settle();
      expect(stored()).toHaveLength(1);
      await act(async () => { answer({ data: null, error: serverDown() }); });
      await settle();
      expect(input().value).toBe('Load-in is 5:30 at the Bowery side door');
      expect(screen.getByRole('alert').textContent).toBe('Message not sent. Try again.');
      expect(screen.queryByText('Not sent')).toBeNull();
      expect(localStorage.getItem('bw:chat_outbox:me')).toBeNull();
    });

    it('a 5xx after the chat was closed, storage full: a toast, and "Not sent" when the chat is opened again', async () => {
      openComposer();
      let answer: (v: unknown) => void = () => {};
      svc.sendMessage.mockImplementation(() => new Promise((r) => { answer = r; }));
      const real = localStorage.setItem.bind(localStorage);
      const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
        if (k.startsWith('bw:chat_outbox:')) throw new DOMException('full', 'QuotaExceededError');
        return real(k, v);
      });
      const toasts: string[] = [];
      const onToast = (e: Event) => toasts.push((e as CustomEvent<{ message: string }>).detail.message);
      window.addEventListener('bw:toast', onToast);
      try {
        const first = render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
        await settle();
        const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
        fireEvent.change(input, { target: { value: 'Set two starts at 9:15' } });
        fireEvent.keyDown(input, { key: 'Enter' });
        await settle();
        expect(svc.sendMessage).toHaveBeenCalledTimes(1);
        first.unmount();
        await act(async () => { answer({ data: null, error: serverDown() }); });
        await settle();
        expect(toasts).toEqual(['Message not saved on this device: Set two starts at 9:15']);
        const again = render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
        await settle();
        await settle();
        expect(screen.getByText('Set two starts at 9:15')).toBeTruthy();
        expect(screen.getByText('Not sent')).toBeTruthy();
        expect(svc.sendMessage).toHaveBeenCalledTimes(1);
        // Delete takes it away for good (nothing stays held for the next test).
        fireEvent.click(screen.getByRole('button', { name: /^Delete unsent message/ }));
        await settle();
        again.unmount();
        render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
        await settle();
        expect(screen.queryByText('Set two starts at 9:15')).toBeNull();
      } finally {
        window.removeEventListener('bw:toast', onToast);
        spy.mockRestore();
      }
    });
  });

  // Claude review #291 round 8, finding 2: storage full or blocked and
  // another chat on screen when the send fails: the message is not lost
  // silently. It is held as "Not sent" for its chat, and a toast says so.
  it('offline, storage full, another chat on screen: a toast, and "Not sent" back in its chat', async () => {
    openComposer();
    let answer: (v: unknown) => void = () => {};
    svc.sendMessage.mockImplementation(() => new Promise((r) => { answer = r; }));
    const real = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k.startsWith('bw:chat_outbox:')) throw new DOMException('full', 'QuotaExceededError');
      return real(k, v);
    });
    const toasts: string[] = [];
    const onToast = (e: Event) => toasts.push((e as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener('bw:toast', onToast);
    try {
      const { rerender } = render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
      fireEvent.change(input, { target: { value: 'gate code 4417' } });
      fireEvent.keyDown(input, { key: 'Enter' });
      await settle();
      rerender(<ChatDetailModal chat={{ ...directProp, id: 'c2' }} onClose={() => {}} />);
      await settle();
      await act(async () => { answer({ data: null, error: new Error('Failed to fetch') }); });
      await settle();
      expect(toasts).toEqual(['Message not saved on this device: gate code 4417']);
      expect(screen.queryByText('gate code 4417')).toBeNull();
      rerender(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      expect(screen.getByText('gate code 4417')).toBeTruthy();
      expect(screen.getByText('Not sent')).toBeTruthy();
      expect(screen.getByText('Couldn’t save this message offline: it hasn’t been sent.')).toBeTruthy();
      // Delete takes it away for good.
      fireEvent.click(screen.getByRole('button', { name: /^Delete unsent message/ }));
      await settle();
      rerender(<ChatDetailModal chat={{ ...directProp, id: 'c2' }} onClose={() => {}} />);
      await settle();
      rerender(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      expect(screen.queryByText('gate code 4417')).toBeNull();
    } finally {
      window.removeEventListener('bw:toast', onToast);
      spy.mockRestore();
    }
  });

  it('saved: it leaves the device', async () => {
    openComposer();
    svc.sendMessage.mockResolvedValue({ data: { ...msg(205, 'me'), content: 'on my way' }, error: null });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'on my way' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await settle();
    expect(localStorage.getItem('bw:chat_outbox:me')).toBeNull();
  });

  // Codex review #291: a bubble not saved yet (sending, or "Not sent") had
  // Reply, and replying sent its temp id as reply_to_id (not a UUID).
  describe('Remove from my list, delete one message for everyone (B-2)', () => {
    it('Options offer "Remove from my list", never a chat-wide erase', async () => {
      const onClose = vi.fn();
      render(<ChatDetailModal chat={directProp} onClose={onClose} />);
      await settle();
      fireEvent.click(screen.getAllByRole('button', { name: 'Options' })[0]);
      await settle();
      expect(screen.queryByText('Delete chat')).toBeNull();
      fireEvent.click(screen.getByText('Remove from my list'));
      await settle();
      expect(screen.getByText(/Everyone else keeps every message/)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
      await settle();
      expect(svc.removeChatFromList).toHaveBeenCalledWith('c1');
      expect(onClose).toHaveBeenCalled();
    });

    it('my own message: Delete for everyone asks first, then reads "Message deleted"', async () => {
      latest = [msg(1, 'u1'), msg(2, 'me')];
      render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      // Someone else's message can't be deleted for everyone; mine can.
      fireEvent.click(screen.getByRole('button', { name: 'Message options: message 1' }));
      await settle();
      expect(screen.queryByText('Delete for everyone')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
      await settle(1000);
      fireEvent.click(screen.getByRole('button', { name: 'Message options: message 2' }));
      await settle();
      fireEvent.click(screen.getByText('Delete for everyone'));
      await settle();
      expect(svc.deleteMessageForEveryone).not.toHaveBeenCalled();
      expect(screen.getByText('Delete this message for everyone?')).toBeTruthy();
      const confirm = screen.getByRole('alertdialog', { name: 'Delete this message for everyone?' });
      fireEvent.click(within(confirm).getByRole('button', { name: 'Delete for everyone' }));
      await settle();
      expect(svc.deleteMessageForEveryone).toHaveBeenCalledWith('m2');
      // The bubble's text is gone (the closing menu may still name it as it slides away).
      expect(screen.queryAllByText('message 2').filter((el) => el.classList.contains('bw-body-md'))).toHaveLength(0);
      expect(screen.getByText('Message deleted')).toBeTruthy();
      expect(screen.getByText('message 1')).toBeTruthy();
    });

    it('a message someone deletes for everyone turns into "Message deleted" live', async () => {
      latest = [msg(1, 'u1'), msg(2, 'me')];
      render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      act(() => rt.opts?.onDeleted?.('m1'));
      await settle();
      expect(screen.queryByText('message 1')).toBeNull();
      expect(screen.getByText('Message deleted')).toBeTruthy();
    });
  });

  it('a message that is not saved cannot be replied to', async () => {
    openComposer();
    let fail: (v: unknown) => void = () => {};
    svc.sendMessage.mockImplementation(() => new Promise((res) => { fail = res; }));
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    const replies = () => screen.queryAllByRole('button', { name: 'Reply to message' }).length;
    const saved = replies();
    const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'hello' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await settle();
    expect(screen.getByText('hello')).toBeTruthy();
    expect(replies()).toBe(saved);
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'new draft' } });
    await act(async () => { fail({ data: null, error: new Error('upstream request timeout') }); });
    await settle();
    expect(screen.getByText('Not sent')).toBeTruthy();
    expect(replies()).toBe(saved);
  });

  // Claude review #291 (a11y): "Not sent" is announced, and its buttons say
  // which message they act on.
  it('a message that was not sent is announced, and its buttons name it', async () => {
    openComposer();
    let fail: (v: unknown) => void = () => {};
    svc.sendMessage.mockImplementation(() => new Promise((res) => { fail = res; }));
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'Load-in moved to 5:30 at the side door, bring the long cables' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await settle();
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'new draft' } });
    await act(async () => { fail({ data: null, error: new Error('upstream request timeout') }); });
    await settle();
    const status = screen.getAllByRole('status').find((el) => el.textContent?.includes('Not sent'));
    expect(status?.getAttribute('aria-live')).toBe('polite');
    expect(screen.getByRole('button', { name: 'Try again: Load-in moved to 5:30 at the side door…' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Delete unsent message: Load-in moved to 5:30 at the side door…' })).toBeTruthy();
  });

  // Egress: with Realtime connected the open chat must not re-download the
  // last 50 messages on a timer (it did every 3 s: ~1,200 requests an hour).
  describe('Realtime first, slow poll only when the channel is down', () => {
    const connect = async () => {
      await act(async () => { rt.opts?.onStatus?.('SUBSCRIBED'); });
      await settle();
    };

    it('makes no message requests for a minute while Realtime is connected', async () => {
      render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      await connect();
      const afterJoin = svc.getMessages.mock.calls.length;
      await settle(60_000);
      expect(svc.getMessages.mock.calls.length).toBe(afterJoin);
    });

    it('catches up once when the channel joins, so nothing sent meanwhile is lost', async () => {
      render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      const beforeJoin = svc.getMessages.mock.calls.length;
      latest = range(51, 101);
      await connect();
      expect(svc.getMessages.mock.calls.length).toBe(beforeJoin + 1);
      expect(screen.getByText('message 100')).toBeTruthy();
    });

    it('polls slowly while the channel is down and stops when it is back', async () => {
      render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      await connect();
      await act(async () => { rt.opts?.onStatus?.('CHANNEL_ERROR'); });
      const atDrop = svc.getMessages.mock.calls.length;
      await settle(CHAT_FALLBACK_POLL_MS * 3 + 100);
      expect(svc.getMessages.mock.calls.length).toBe(atDrop + 3);
      latest = range(52, 102);
      await connect();
      expect(screen.getByText('message 101')).toBeTruthy();
      const back = svc.getMessages.mock.calls.length;
      await settle(60_000);
      expect(svc.getMessages.mock.calls.length).toBe(back);
    });

    it('shows a new message from Realtime right away', async () => {
      render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      await connect();
      await act(async () => { rt.onMessage?.(msg(100)); });
      expect(screen.getByText('message 100')).toBeTruthy();
    });

    it('catches up when the app comes back to the front', async () => {
      render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      await connect();
      const before = svc.getMessages.mock.calls.length;
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
      await settle();
      expect(svc.getMessages.mock.calls.length).toBe(before + 1);
    });
  });

  // Audit 07 #5: message A fails while message B is being typed.
  describe('a failed send never eats the next draft', () => {
    const deferred = () => {
      let resolve!: (v: unknown) => void;
      const promise = new Promise((r) => { resolve = r; });
      return { promise, resolve };
    };

    it('keeps B in the composer and A as a "Not sent" bubble with Try again', async () => {
      openComposer();
      const first = deferred();
      svc.sendMessage.mockReturnValueOnce(first.promise);
      render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      const input = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
      fireEvent.change(input(), { target: { value: 'message A' } });
      fireEvent.keyDown(input(), { key: 'Enter' });
      await settle();
      fireEvent.change(input(), { target: { value: 'message B, half typed' } });
      await act(async () => { first.resolve({ data: null, error: new Error('upstream request timeout') }); });
      await settle();
      expect(input().value).toBe('message B, half typed');
      expect(screen.getByText('message A')).toBeTruthy();
      expect(screen.getByText('Not sent')).toBeTruthy();

      const saved = { ...msg(200, 'me'), content: 'message A' };
      svc.sendMessage.mockResolvedValueOnce({ data: saved, error: null });
      fireEvent.click(screen.getByRole('button', { name: /^Try again: / }));
      await settle();
      expect(svc.sendMessage).toHaveBeenLastCalledWith('c1', 'message A', 'text', undefined, expect.any(String), 'me', expect.anything());
      // Claude review #291 r4: the insert may have landed before the timeout;
      // Try again sends the same client id, so the server keeps one copy.
      const calls = svc.sendMessage.mock.calls;
      expect(calls[calls.length - 1][4]).toBe(calls[0][4]);
      expect(calls[0][4]).toMatch(/^[0-9a-f-]{36}$/);
      expect(screen.queryByText('Not sent')).toBeNull();
      expect(screen.getByText('message A')).toBeTruthy();
      expect(input().value).toBe('message B, half typed');
    });

    it('Delete removes the failed bubble', async () => {
      openComposer();
      const first = deferred();
      svc.sendMessage.mockReturnValueOnce(first.promise);
      render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
      await settle();
      const input = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
      fireEvent.change(input(), { target: { value: 'message A' } });
      fireEvent.keyDown(input(), { key: 'Enter' });
      fireEvent.change(input(), { target: { value: 'B' } });
      await act(async () => { first.resolve({ data: null, error: new Error('permission denied') }); });
      await settle();
      fireEvent.click(screen.getByRole('button', { name: /^Delete unsent message: / }));
      expect(screen.queryByText('message A')).toBeNull();
      expect(input().value).toBe('B');
    });
  });

  // Audit 07 #7: 1–10 on screen, 60 more arrive while the app sleeps.
  it('catching up after a long gap leaves no hole in the history', async () => {
    const history = range(0, 70);
    latest = range(0, 10);
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(screen.getByText('message 9')).toBeTruthy();
    svc.getMessages.mockImplementation(async (_id: string, opts?: { before?: string; after?: string; limit?: number }) => {
      if (opts?.after) return { data: history.filter((m) => m.created_at >= opts.after!).slice(0, opts.limit ?? 50), error: null };
      if (opts?.before) return { data: history.filter((m) => m.created_at < opts.before!).slice(-50), error: null };
      return { data: history.slice(-50), error: null };
    });
    // The channel joins again (reconnect): one catch-up.
    await act(async () => { rt.opts?.onStatus?.('SUBSCRIBED'); });
    await settle();
    for (const i of [9, 10, 15, 19, 20, 69]) expect(screen.getByText(`message ${i}`)).toBeTruthy();
  });

  // Audit 07 #11: the sender keeps the quote once the message is saved.
  it('a sent reply keeps its quote after saving', async () => {
    openComposer();
    latest = range(0, 3);
    svc.sendMessage.mockImplementation(async (_c: string, content: string, _t: string, replyTo?: string) => ({
      data: { ...msg(300, 'me'), content, reply_to_id: replyTo },
      error: null,
    }));
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    fireEvent.click(screen.getAllByRole('button', { name: 'Reply to message' })[0]);
    const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'yes, two of them' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await settle();
    expect(screen.getByText('yes, two of them')).toBeTruthy();
    // The quote box (black) inside the saved bubble.
    const quotes = [...document.querySelectorAll('[data-quoted]')].map((el) => el.textContent);
    expect(quotes.some((q) => q?.includes('message 0'))).toBe(true);
  });

  // Final audit 12-18 #18: the author deletes the message being replied to.
  it('the reply drops the deleted words, in the composer and in the sent bubble', async () => {
    openComposer();
    latest = range(0, 3);
    svc.sendMessage.mockImplementation(async (_c: string, content: string, _t: string, replyTo?: string) => ({
      data: { ...msg(300, 'me'), content, reply_to_id: replyTo },
      error: null,
    }));
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    fireEvent.click(screen.getAllByRole('button', { name: 'Reply to message' })[0]);
    await settle();
    expect(screen.getByText(/Replying to/)).toBeTruthy();
    act(() => rt.opts?.onDeleted?.('m0'));
    await settle();
    // The reply goes with it (its box slides away, as on Cancel): what is
    // sent next quotes nothing, and no bubble brings the words back.
    const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    expect(input.placeholder).toBe('Write a message…');
    fireEvent.change(input, { target: { value: 'ok then' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await settle();
    expect(screen.getByText('ok then')).toBeTruthy();
    const calls = svc.sendMessage.mock.calls;
    expect(calls[calls.length - 1]?.[3]).toBeUndefined();
    expect([...document.querySelectorAll('[data-quoted]')].some((el) => el.textContent?.includes('message 0'))).toBe(false);
  });

  // Final re-audit 12-18 #5: deleted while the connection was down; the
  // refresh on reconnect brings the tombstone and the reply goes with it.
  it('a reconnect that brings the deletion clears the reply in the composer', async () => {
    openComposer();
    latest = range(0, 3);
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    await act(async () => { rt.opts?.onStatus?.('SUBSCRIBED'); });
    await settle();
    fireEvent.click(screen.getAllByRole('button', { name: 'Reply to message' })[0]);
    await settle();
    const input = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    expect(input().placeholder).toBe('Write a reply…');
    latest = [{ ...msg(0), deleted: true, content: '' }, ...range(1, 3)];
    await act(async () => { rt.opts?.onStatus?.('CHANNEL_ERROR'); });
    await act(async () => { rt.opts?.onStatus?.('SUBSCRIBED'); });
    await settle();
    expect(input().placeholder).toBe('Write a message…');
  });

  // Final re-audit 12-18 #5: deleted while the reply was being sent; the
  // saved row comes back without its quote and the old words must not.
  it('a reply saved after its quote was deleted shows "Message deleted", not the words', async () => {
    openComposer();
    latest = range(0, 3);
    let answer: (v: unknown) => void = () => {};
    svc.sendMessage.mockImplementation(() => new Promise((r) => { answer = r; }));
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    fireEvent.click(screen.getAllByRole('button', { name: 'Reply to message' })[0]);
    await settle();
    const input = screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'sounds good' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await settle();
    act(() => rt.opts?.onDeleted?.('m0'));
    await settle();
    await act(async () => { answer({ data: { ...msg(310, 'me'), content: 'sounds good', reply_to_id: 'm0' }, error: null }); });
    await settle();
    const quotes = [...document.querySelectorAll('[data-quoted]')];
    expect(quotes.some((el) => el.textContent?.includes('message 0'))).toBe(false);
    expect(quotes.some((el) => el.textContent?.includes('Message deleted'))).toBe(true);
  });

  // Final re-audit 12-18 #9: the first try reached the database but its
  // answer failed; the quote was deleted meanwhile. Sending the same text
  // again keeps its client id, so the server keeps one copy.
  it('resending after the quoted message was deleted keeps the client id', async () => {
    openComposer();
    latest = range(0, 3);
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new Error('upstream request timeout') });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    fireEvent.click(screen.getAllByRole('button', { name: 'Reply to message' })[0]);
    await settle();
    const input = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    fireEvent.change(input(), { target: { value: 'count me in' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    await settle();
    expect(input().value).toBe('count me in');
    expect(input().placeholder).toBe('Write a reply…');
    act(() => rt.opts?.onDeleted?.('m0'));
    await settle();
    expect(input().placeholder).toBe('Write a message…');
    svc.sendMessage.mockResolvedValueOnce({ data: { ...msg(320, 'me'), content: 'count me in', reply_to_id: 'm0' }, error: null });
    fireEvent.keyDown(input(), { key: 'Enter' });
    await settle();
    const calls = svc.sendMessage.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1][4]).toBe(calls[0][4]);
  });

  // The same text sent after a deliberate Cancel of a live quote is a new
  // message (the identity is kept only when the app removed the quote).
  it('resending after cancelling a live quote gets a new client id', async () => {
    openComposer();
    latest = range(0, 3);
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new Error('upstream request timeout') });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    fireEvent.click(screen.getAllByRole('button', { name: 'Reply to message' })[0]);
    await settle();
    const input = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLInputElement;
    fireEvent.change(input(), { target: { value: 'count me in' } });
    fireEvent.keyDown(input(), { key: 'Enter' });
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel reply' }));
    await settle();
    svc.sendMessage.mockResolvedValueOnce({ data: { ...msg(321, 'me'), content: 'count me in' }, error: null });
    fireEvent.keyDown(input(), { key: 'Enter' });
    await settle();
    const calls = svc.sendMessage.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1][4]).not.toBe(calls[0][4]);
  });
});

// Main's decision (#291 r4): offline the chat fails open. The last answer
// kept for this chat and account decides; with none the composer shows and
// the message waits; the server has the last word when it goes out.
describe('ChatDetailModal offline: who may write', () => {
  const bandProp = { id: 'c1', type: 'band' as const, name: 'Velvet Static', initials: 'VS', unread: 0 };
  const bandChat = () =>
    svc.getChat.mockResolvedValue({
      data: { id: 'c1', type: 'band', band_id: 'b1', name: 'Velvet Static', participants: [participant('me', 'Me')] },
      error: null,
    });
  const offline = () => { sb.result = { data: null, error: new Error('Failed to fetch') }; };
  const composer = () => screen.queryByRole('textbox', { name: 'Message' }) as HTMLInputElement | null;
  const bandRule = 'You can only message in bands you are an active member of.';

  it('offline with a kept "yes": the composer shows', async () => {
    const { saveChatPermission } = await import('@/lib/chatPermission');
    await saveChatPermission('me', 'c1', { permitted: true, reason: '' });
    bandChat();
    offline();
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    expect(composer()).toBeTruthy();
    expect(screen.queryByText(bandRule)).toBeNull();
  });

  it('offline with a kept "no": the composer stays locked with its reason', async () => {
    const { saveChatPermission } = await import('@/lib/chatPermission');
    await saveChatPermission('me', 'c1', { permitted: false, reason: bandRule });
    bandChat();
    offline();
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    expect(composer()).toBeNull();
    expect(screen.getByText(bandRule)).toBeTruthy();
  });

  it.each([new Error('Failed to fetch'), { message: 'TypeError: La connessione di rete è stata persa.', code: '', details: '', hint: '' }])('offline with nothing kept: the composer shows, the message waits, the server says no later (%#)', async (lost) => {
    bandChat();
    offline();
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: lost });
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    const input = composer();
    expect(input).toBeTruthy();
    fireEvent.change(input!, { target: { value: 'Soundcheck at 6' } });
    fireEvent.keyDown(input!, { key: 'Enter' });
    await settle();
    // Queued: a bubble that waits, never back in the composer.
    expect(screen.getByText('Soundcheck at 6')).toBeTruthy();
    expect(screen.getByText('Waiting for connection')).toBeTruthy();
    expect(composer()!.value).toBe('');

    // Back online: it goes out by itself, same client id; the server refuses.
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new rule.Err(bandRule) });
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await settle();
    const calls = svc.sendMessage.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1][4]).toBe(calls[0][4]);
    expect(screen.getByText('Not sent')).toBeTruthy();
    expect(screen.getAllByText(bandRule).length).toBeGreaterThan(0);
    expect(screen.getByText('Soundcheck at 6')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Try again: Soundcheck at 6/ })).toBeTruthy();
  });

  it('a waiting message that the server takes is sent once', async () => {
    bandChat();
    offline();
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    fireEvent.change(composer()!, { target: { value: 'On my way' } });
    fireEvent.keyDown(composer()!, { key: 'Enter' });
    await settle();
    svc.sendMessage.mockResolvedValueOnce({ data: { ...msg(300, 'me'), content: 'On my way' }, error: null });
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await settle();
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await settle();
    expect(svc.sendMessage).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Waiting for connection')).toBeNull();
    expect(screen.getAllByText('On my way')).toHaveLength(1);
  });

  it('online, the server\'s "no" replaces a kept "yes"', async () => {
    const { saveChatPermission, readChatPermission } = await import('@/lib/chatPermission');
    await saveChatPermission('me', 'c1', { permitted: true, reason: '' });
    bandChat();
    sb.result = { data: null, error: null };
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    expect(composer()).toBeNull();
    expect(screen.getByText(bandRule)).toBeTruthy();
    expect(await readChatPermission('me', 'c1')).toEqual({ permitted: false, reason: bandRule });
  });

  it('online, the server\'s "yes" is kept for next time', async () => {
    const { readChatPermission } = await import('@/lib/chatPermission');
    bandChat();
    sb.result = { data: [{ id: 'bm1', user_id: 'me' }], error: null };
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    expect(composer()).toBeTruthy();
    expect(await readChatPermission('me', 'c1')).toEqual({ permitted: true, reason: '' });
  });

  // Main (#291 r4): the text is kept on the device, so closing the chat
  // offline loses nothing; reopened online, it is sent once.
  it('closed offline, reopened online: the waiting message is sent once', async () => {
    bandChat();
    offline();
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    const first = render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    fireEvent.change(composer()!, { target: { value: 'Running 10 min late' } });
    fireEvent.keyDown(composer()!, { key: 'Enter' });
    await settle();
    expect(screen.getByText('Waiting for connection')).toBeTruthy();
    first.unmount();

    sb.result = { data: [{ id: 'bm1', user_id: 'me' }], error: null };
    svc.sendMessage.mockResolvedValueOnce({ data: { ...msg(400, 'me'), content: 'Running 10 min late' }, error: null });
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    await settle();
    const calls = svc.sendMessage.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[1][4]).toBe(calls[0][4]);
    expect(screen.queryByText('Waiting for connection')).toBeNull();
    expect(screen.getAllByText('Running 10 min late')).toHaveLength(1);
  });

  it('closed offline, reopened while still offline: the message is still there, waiting', async () => {
    bandChat();
    offline();
    svc.sendMessage.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    svc.getMessages.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    const first = render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    fireEvent.change(composer()!, { target: { value: 'Bring the long cables' } });
    fireEvent.keyDown(composer()!, { key: 'Enter' });
    await settle();
    first.unmount();
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    expect(screen.getByText('Bring the long cables')).toBeTruthy();
    expect(screen.getByText('Waiting for connection')).toBeTruthy();
  });

  it('a refused message stays "Not sent" with its reason after the chat is reopened', async () => {
    bandChat();
    offline();
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    const first = render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    fireEvent.change(composer()!, { target: { value: 'Soundcheck at 6' } });
    fireEvent.keyDown(composer()!, { key: 'Enter' });
    await settle();
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new rule.Err(bandRule) });
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await settle();
    first.unmount();
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    expect(screen.getByText('Soundcheck at 6')).toBeTruthy();
    expect(screen.getByText('Not sent')).toBeTruthy();
    expect(screen.getAllByText(bandRule).length).toBeGreaterThan(0);
    // Not sent again by itself.
    expect(svc.sendMessage).toHaveBeenCalledTimes(2);
  });

  // Codex #291 (B3, ChatDetailModal:700): the loop sent from a snapshot, so a
  // message deleted while the first one was sending still went out.
  it('two waiting messages: the one deleted while the first is sending never goes out', async () => {
    bandChat();
    offline();
    const net = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    for (const text of ['First: load-in at 5', 'Second: never mind']) {
      fireEvent.change(composer()!, { target: { value: text } });
      fireEvent.keyDown(composer()!, { key: 'Enter' });
      await settle();
    }
    expect(screen.getAllByText('Waiting for connection')).toHaveLength(2);
    // The second waits behind the first: not even tried ahead of it.
    expect(svc.sendMessage).toHaveBeenCalledTimes(1);

    let land: (v: unknown) => void = () => {};
    svc.sendMessage.mockImplementationOnce(() => new Promise((res) => { land = res; }));
    svc.sendMessage.mockResolvedValue({ data: { ...msg(501, 'me'), content: 'Second: never mind' }, error: null });
    net.mockRestore();
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await settle();
    expect(svc.sendMessage).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: /^Delete unsent message: Second/ }));
    const first = { ...msg(500, 'me'), content: 'First: load-in at 5' };
    latest = [...latest, first]; // the server's page has it from now on
    await act(async () => { land({ data: first, error: null }); });
    await settle();
    await settle();
    expect(svc.sendMessage.mock.calls.map((c) => c[1])).not.toContain('Second: never mind');
    expect(screen.queryByText('Second: never mind')).toBeNull();
    expect(screen.getAllByText('First: load-in at 5')).toHaveLength(1);
  });

  // Codex #291 r4 (B4): with delivery confirmed by client id only, a row
  // from Realtime without one (database before 192) must not show twice.
  it('a saved message that Realtime brought first shows once', async () => {
    svc.getChat.mockResolvedValue({ data: { id: 'c1', type: 'direct', participants: [participant('me', 'Me')] }, error: null });
    let land: (v: unknown) => void = () => {};
    svc.sendMessage.mockImplementationOnce(() => new Promise((res) => { land = res; }));
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    fireEvent.change(composer()!, { target: { value: 'See you at 8' } });
    fireEvent.keyDown(composer()!, { key: 'Enter' });
    await settle();
    const saved = { ...msg(600, 'me'), content: 'See you at 8' };
    await act(async () => { rt.onMessage?.(saved); });
    await act(async () => { land({ data: saved, error: null }); });
    await settle();
    expect(screen.getAllByText('See you at 8')).toHaveLength(1);
  });
  // Claude #291 r5 (2): never sent as someone else.
  it('another account signed in meanwhile: nothing is sent, the message waits for its writer', async () => {
    svc.getChat.mockResolvedValue({ data: { id: 'c1', type: 'direct', participants: [participant('me', 'Me')] }, error: null });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    who.id = 'someone-else';
    fireEvent.change(composer()!, { target: { value: 'Set list is final' } });
    fireEvent.keyDown(composer()!, { key: 'Enter' });
    await settle();
    expect(svc.sendMessage).not.toHaveBeenCalled();
    expect(screen.getByText('Waiting for connection')).toBeTruthy();
    const { listChatOutbox } = await import('@/lib/chatOutbox');
    expect((await listChatOutbox('me')).map((x) => x.body)).toEqual(['Set list is final']);
    expect(await listChatOutbox('someone-else')).toEqual([]);
  });

  // Claude #291 r5 (4): the server's no at send time locks the chat.
  it('a send the rule refuses locks the composer and keeps the no', async () => {
    const { readChatPermission } = await import('@/lib/chatPermission');
    bandChat();
    sb.result = { data: [{ id: 'bm1', user_id: 'me' }], error: null };
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new rule.Err(bandRule) });
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    fireEvent.change(composer()!, { target: { value: 'Can I still post?' } });
    fireEvent.keyDown(composer()!, { key: 'Enter' });
    await settle();
    expect(composer()).toBeNull();
    expect(screen.getAllByText(bandRule).length).toBeGreaterThan(0);
    expect(await readChatPermission('me', 'c1')).toEqual({ permitted: false, reason: bandRule });
  });

  // Codex #291 r7 B7: the refusal locks the composer; the text must not go
  // into that hidden composer (and its copy deleted): it stays "Not sent".
  it('a refused send stays in the "Not sent" list, never in the hidden composer', async () => {
    bandChat();
    sb.result = { data: [{ id: 'bm1', user_id: 'me' }], error: null };
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new rule.Err(bandRule) });
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    fireEvent.change(composer()!, { target: { value: 'Setlist for Friday' } });
    fireEvent.keyDown(composer()!, { key: 'Enter' });
    await settle();
    expect(composer()).toBeNull();
    expect(screen.getByText('Setlist for Friday')).toBeTruthy();
    expect(screen.getByText('Not sent')).toBeTruthy();
    const kept = JSON.parse(localStorage.getItem('bw:chat_outbox:me') ?? '[]');
    expect(kept).toEqual([expect.objectContaining({ body: 'Setlist for Friday', refused: bandRule })]);
  });

  // Codex #291 r7 B6: storage full or blocked: nothing waits on the device,
  // so no "Waiting for connection"; the text stays in the composer.
  it('offline with storage full: the text stays in the composer, with a clear message', async () => {
    bandChat();
    offline();
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    const real = localStorage.setItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k.startsWith('bw:chat_outbox:')) throw new DOMException('full', 'QuotaExceededError');
      return real(k, v);
    });
    try {
      fireEvent.change(composer()!, { target: { value: 'Doors at 7' } });
      fireEvent.keyDown(composer()!, { key: 'Enter' });
      await settle();
      expect(screen.queryByText('Waiting for connection')).toBeNull();
      expect(composer()!.value).toBe('Doors at 7');
      expect(screen.getByText('Couldn’t save this message offline: it hasn’t been sent.')).toBeTruthy();
    } finally {
      spy.mockRestore();
    }
  });

  it('a send refused by the database (42501) locks the composer too', async () => {
    const { readChatPermission } = await import('@/lib/chatPermission');
    bandChat();
    sb.result = { data: [{ id: 'bm1', user_id: 'me' }], error: null };
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } });
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    fireEvent.change(composer()!, { target: { value: 'Hello?' } });
    fireEvent.keyDown(composer()!, { key: 'Enter' });
    await settle();
    expect(composer()).toBeNull();
    expect(screen.getByText('You no longer have access to this chat.')).toBeTruthy();
    expect(await readChatPermission('me', 'c1')).toEqual({ permitted: false, reason: 'You no longer have access to this chat.' });
  });

  it('a waiting message refused when the network is back locks the chat', async () => {
    bandChat();
    offline();
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new Error('Failed to fetch') });
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    fireEvent.change(composer()!, { target: { value: 'Soundcheck at 6' } });
    fireEvent.keyDown(composer()!, { key: 'Enter' });
    await settle();
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new rule.Err(bandRule) });
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await settle();
    expect(composer()).toBeNull();
    expect(screen.getByText('Not sent')).toBeTruthy();
  });

  it('the channel joins again: permission is asked again and a new no locks the chat', async () => {
    bandChat();
    sb.result = { data: [{ id: 'bm1', user_id: 'me' }], error: null };
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    await act(async () => { rt.opts?.onStatus?.('SUBSCRIBED'); });
    await settle();
    expect(composer()).toBeTruthy();
    // Dropped from the band while the connection was down.
    sb.result = { data: null, error: null };
    await act(async () => { rt.opts?.onStatus?.('CHANNEL_ERROR'); });
    await act(async () => { rt.opts?.onStatus?.('SUBSCRIBED'); });
    await settle();
    expect(composer()).toBeNull();
    expect(screen.getByText(bandRule)).toBeTruthy();
  });
  // Claude #291 r5 (1): the client's off-the-gig set is the server's
  // (trimmed, any case): 'Dropped_Out' never gets a composer the server
  // then refuses (no flip-flop).
  it("'Dropped_Out' on the lineup: the composer stays locked", async () => {
    const evProp = { id: 'c1', type: 'event' as const, name: 'Rooftop Session', initials: 'RS', unread: 0 };
    svc.getChat.mockResolvedValue({
      data: { id: 'c1', type: 'event', band_id: 'b1', event_id: 'g1', name: 'Rooftop Session', participants: [participant('me', 'Me')] },
      error: null,
    });
    // One answer for every lookup: a list (admins) that is also the member's row.
    sb.result = { data: Object.assign([{ user_id: 'u9' }], { role: 'member', status: 'Dropped_Out' }), error: null };
    render(<ChatDetailModal chat={evProp} onClose={() => {}} />);
    await settle();
    expect(composer()).toBeNull();
    expect(screen.getByText('You can only message in events you are participating in.')).toBeTruthy();
    await act(async () => { rt.opts?.onStatus?.('SUBSCRIBED'); });
    await act(async () => { rt.opts?.onStatus?.('SUBSCRIBED'); });
    await settle();
    expect(composer()).toBeNull();
  });

  // Claude #291 r5 (5): the writer goes to sendMessage; if it says someone
  // else is signed in, the message waits for its writer.
  it('the send names its writer; signed in as someone else, it waits', async () => {
    svc.getChat.mockResolvedValue({ data: { id: 'c1', type: 'direct', participants: [participant('me', 'Me')] }, error: null });
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new rule.Sender('Signed in as someone else') });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    fireEvent.change(composer()!, { target: { value: 'Parking is on 5th' } });
    fireEvent.keyDown(composer()!, { key: 'Enter' });
    await settle();
    expect(svc.sendMessage.mock.calls[0][5]).toBe('me');
    expect(screen.getByText('Waiting for connection')).toBeTruthy();
    const { listChatOutbox } = await import('@/lib/chatOutbox');
    expect((await listChatOutbox('me')).map((x) => x.body)).toEqual(['Parking is on 5th']);
  });

  // Claude #291 r5 (7): the channel joining is a sign the network is back.
  it('Realtime joins: what waits in the outbox goes, without an online event', async () => {
    const { putChatOutbox } = await import('@/lib/chatOutbox');
    await putChatOutbox('me', { chatId: 'c1', clientId: 'cid-w', body: 'Doors at 7', createdAt: '2026-11-22T10:00:00.000Z' });
    svc.getChat.mockResolvedValue({ data: { id: 'c1', type: 'direct', participants: [participant('me', 'Me')] }, error: null });
    svc.getMessages.mockResolvedValue({ data: null, error: new Error('Failed to fetch') });
    svc.sendMessage.mockResolvedValue({ data: { ...msg(700, 'me'), content: 'Doors at 7', client_id: 'cid-w' }, error: null });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(svc.sendMessage).not.toHaveBeenCalled();
    await act(async () => { rt.opts?.onStatus?.('SUBSCRIBED'); });
    await settle();
    expect(svc.sendMessage).toHaveBeenCalledTimes(1);
    expect(svc.sendMessage.mock.calls[0][4]).toBe('cid-w');
  });
  // Claude #291 r5 (6): another account's row with the same client id is
  // not this account's message: the waiting one stays.
  it("someone else's saved row with my client id: my waiting message stays", async () => {
    const { putChatOutbox, listChatOutbox } = await import('@/lib/chatOutbox');
    await putChatOutbox('me', { chatId: 'c1', clientId: 'cid-x', body: 'Bring the capo', createdAt: '2026-11-22T10:00:00.000Z' });
    latest = [...range(0, 3), { ...msg(800, 'u1'), content: 'Bring the capo', client_id: 'cid-x' }];
    svc.getChat.mockResolvedValue({ data: { id: 'c1', type: 'direct', participants: [participant('me', 'Me')] }, error: null });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    expect(screen.getByText('Waiting for connection')).toBeTruthy();
    expect((await listChatOutbox('me')).map((x) => x.clientId)).toEqual(['cid-x']);
  });
});
