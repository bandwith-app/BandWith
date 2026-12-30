// @vitest-environment jsdom
// Offline study, Dec 24: a chat read this morning opened with no signal as "Couldn't load the messages".
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';

const svc = vi.hoisted(() => ({ getMessages: vi.fn(), getChat: vi.fn(), getChatParticipants: vi.fn(), getQuotedNow: vi.fn() }));
vi.mock('@/lib/offline/storage', async () => (await import('@/lib/offline/__tests__/keptStore')).storageMock());
const live = vi.hoisted(() => ({ tell: (_m: unknown) => {}, sizes: [] as { el: Element; fire: () => void }[] }));
const answer = vi.hoisted(() => ({ event: { data: null, error: null } as { data: unknown; error: unknown } }));
vi.mock('@/lib/services/chats', async (original) => ({
  ...(await original<typeof import('@/lib/services/chats')>()),
  ...svc,
  markChatAsRead: vi.fn(async () => ({})),
  subscribeToChat: (_id: string, f: (m: unknown) => void) => { live.tell = f; return () => {}; },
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
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/presence', () => ({ useOnlinePresence: () => new Set<string>() }));
globalThis.ResizeObserver = class {
  constructor(private fire: () => void) {}
  observe(el: Element) { live.sizes.push({ el, fire: this.fire }); }
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { ChatDetailModal } from '../ChatDetailModal';
import { keptStore } from '@/lib/offline/__tests__/keptStore';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';
import { formDraftKey, writeFormDraft, readFormDraft } from '@/lib/formDraft';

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
  svc.getQuotedNow.mockReset().mockResolvedValue(null);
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

describe('a search result tapped with no signal', () => {
  const at = (n: number) => `2026-12-20T${String(10 + Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}:00Z`;
  const page = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => msg(`p${from + i}`, `Line ${from + i}`, at(from + i)));
  const result = (id: string, n: number) => render(<ChatDetailModal chat={chat} onClose={() => {}} focusMessage={{ id, createdAt: at(n), at: 1 }} />);
  const signal = (on: boolean) => act(async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: on });
    window.dispatchEvent(new Event(on ? 'online' : 'offline'));
  });
  const rowOf = (id: string) => document.querySelector(`[data-message-id="${id}"]`);
  /** Read online before, then the signal goes. */
  const readBefore = async (list: unknown[]) => {
    svc.getMessages.mockResolvedValue({ data: list, error: null });
    open();
    await settle();
    cleanup();
    svc.getMessages.mockResolvedValue(NO_SIGNAL);
    await signal(false);
    vi.mocked(Element.prototype.scrollIntoView).mockClear();
  };
  const NOT_HERE = 'No signal. That message isn’t kept on this device. It opens when the signal is back.';
  afterEach(() => signal(true));

  it('the chat opens at that message, from the copy kept here', async () => {
    await readBefore(page(51, 100));
    result('p60', 60);
    await settle();
    expect(rowOf('p60')?.getAttribute('data-highlighted')).toBe('true');
    const scrolled = vi.mocked(Element.prototype.scrollIntoView).mock.contexts;
    expect(scrolled[scrolled.length - 1]).toBe(rowOf('p60'));
    expect(screen.queryByText(NOT_HERE)).toBeNull();
  });

  it('older than the copy: says so, not left at the end, and it opens when the signal is back', async () => {
    await readBefore(page(51, 100));
    result('p10', 10);
    await settle();
    expect(screen.getByText(NOT_HERE)).toBeTruthy();
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    svc.getMessages.mockImplementation(async (_id: string, o: { before?: string }) => ({ data: o?.before ? page(1, 50) : page(51, 100), error: null }));
    await signal(true);
    await waitFor(() => expect(rowOf('p10')?.getAttribute('data-highlighted')).toBe('true'));
    expect(screen.queryByText(NOT_HERE)).toBeNull();
  });

  it('one I wrote on another device comes in meanwhile: the message looked for still opens', async () => {
    await readBefore(page(51, 100));
    result('p10', 10);
    await settle();
    await act(async () => live.tell({ ...msg('mine', 'On my way', at(101)), sender_id: 'me', sender: { id: 'me', full_name: 'Me' } }));
    expect(screen.getByText('On my way')).toBeTruthy();
    expect(screen.getByText(NOT_HERE)).toBeTruthy();
    svc.getMessages.mockImplementation(async (_id: string, o: { before?: string }) => ({ data: o?.before ? page(1, 50) : page(51, 100), error: null }));
    await signal(true);
    await waitFor(() => expect(rowOf('p10')?.getAttribute('data-highlighted')).toBe('true'));
  });

  it('newer than the copy: at the newest one kept, and still there when the keyboard opens', async () => {
    await readBefore(page(51, 100));
    live.sizes.length = 0;
    result('p200', 200);
    await settle();
    expect(screen.getByText(NOT_HERE)).toBeTruthy();
    const el = rowOf('p100')!.closest<HTMLElement>('.overflow-y-auto')!;
    for (const [k, value] of Object.entries({ scrollHeight: 2000, clientHeight: 300 })) Object.defineProperty(el, k, { value, configurable: true });
    act(() => live.sizes.filter((s) => s.el === el).forEach((s) => s.fire()));
    expect(el.scrollTop).toBe(1700);
  });

  it('with signal, an older page that was refused: Try again goes there', async () => {
    svc.getMessages.mockImplementation(async (_id: string, o: { before?: string }) => (o?.before ? { data: null, error: { code: 'XX000', message: 'boom' } } : { data: page(51, 100), error: null }));
    result('p10', 10);
    await settle();
    expect(screen.getByText('Couldn’t open that message')).toBeTruthy();
    svc.getMessages.mockImplementation(async (_id: string, o: { before?: string }) => ({ data: o?.before ? page(1, 50) : page(51, 100), error: null }));
    await act(async () => screen.getByRole('button', { name: 'Try again' }).click());
    await waitFor(() => expect(rowOf('p10')?.getAttribute('data-highlighted')).toBe('true'));
  });

  it('deleted meanwhile, as the server says: the end of the chat, and no word of the signal', async () => {
    svc.getMessages.mockResolvedValue({ data: page(1, 20), error: null });
    result('gone', 5);
    await settle();
    expect(screen.queryByText('Couldn’t open that message')).toBeNull();
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
  });
});

describe('a half-written reply kept on the device, its message older than a page', () => {
  const OLD = 'Bring the red amp';
  const keep = () => {
    writeFormDraft(formDraftKey('chat', 'me', 'c1'), 'Sure, I will');
    writeFormDraft(formDraftKey('chat-reply', 'me', 'c1'), msg('old', OLD, '2026-12-01T10:00:00Z'));
  };
  const replying = () => screen.queryByText('Replying to Marta Reyes');

  it('deleted for everyone meanwhile: the typed words stay, the quote and its words are gone', async () => {
    keep();
    svc.getQuotedNow.mockResolvedValue('gone');
    open();
    await settle();
    expect(screen.queryByText(OLD)).toBeNull();
    await waitFor(() => expect(replying()).toBeNull());
    expect(screen.getByDisplayValue('Sure, I will')).toBeTruthy();
    expect(readFormDraft(formDraftKey('chat-reply', 'me', 'c1'))).toBeNull();
  });

  it('still there, as the server says: shown with its words as they are now', async () => {
    keep();
    svc.getQuotedNow.mockResolvedValue({ content: 'Bring the blue amp' });
    open();
    await screen.findByText('Bring the blue amp');
    expect(screen.queryByText(OLD)).toBeNull();
  });

  it('no signal: it still says who it answers, never words that may be gone; checked when the signal is back', async () => {
    keep();
    open();
    await settle();
    expect(replying()).toBeTruthy();
    expect(screen.queryByText(OLD)).toBeNull();
    svc.getQuotedNow.mockResolvedValue({ content: OLD });
    await act(async () => { window.dispatchEvent(new Event('online')); });
    await screen.findByText(OLD);
  });
});
