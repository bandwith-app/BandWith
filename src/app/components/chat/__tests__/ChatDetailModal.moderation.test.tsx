// Report, block and the word filter in a chat (314, App Store guideline 1.2).
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const svc = vi.hoisted(() => ({ getMessages: vi.fn(), getChat: vi.fn(), getChatParticipants: vi.fn(), sendMessage: vi.fn() }));
const upload = vi.hoisted(() => vi.fn());
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/services/chats', async (original) => ({
  ...(await original<typeof import('@/lib/services/chats')>()),
  ...svc,
  markChatAsRead: vi.fn(async () => ({})),
  subscribeToChat: () => () => {},
  subscribeToReceipts: () => () => {},
}));
vi.mock('@/lib/supabase', () => {
  const b: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: [{ band_id: 'b1', role: 'admin', user_id: 'me' }, { band_id: 'b1', role: 'admin', user_id: 'u1' }], error: null }) : b),
    apply: () => b,
  });
  return { supabase: new Proxy({}, { get: (_t, p) => (p === 'rpc' ? rpc : () => b) }), getSafeUser: async () => ({ data: { user: { id: 'me' } } }) };
});
vi.mock('@/lib/services/chatFileStorage', () => ({ uploadChatFile: upload, removeChatFile: vi.fn(), chatFileUrl: vi.fn() }));
vi.mock('@/lib/services/notifications', () => ({ markChatNotificationsAsRead: vi.fn(), sendPushToUsers: vi.fn() }));
vi.mock('@/lib/services/activeChatTracker', () => ({ setActiveChat: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
vi.mock('@/lib/services/presence', () => ({ useOnlinePresence: () => new Set<string>() }));
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

import { ChatDetailModal } from '../ChatDetailModal';
import { onModeration, type ModerationRequest } from '@/lib/moderation';
import { blockPerson, unblockPerson } from '@/lib/blockedPeople';
import { ChatWordsError } from '@/lib/services/chats';
import { isDenied } from '@/lib/chatOutbox';

const person = (id: string, name: string) => ({ user_id: id, profile: { full_name: name } });
const msg = (id: string, sender: string, content: string, over = {}) => ({
  id, chat_id: 'c1', sender_id: sender, content, message_type: 'text', edited: false, deleted: false,
  created_at: '2026-12-23T15:00:00Z', sender: { id: sender, full_name: sender === 'u1' ? 'Leo M.' : 'Sam R.' }, ...over,
});
const chat = { id: 'c1', type: 'direct' as const, name: 'Leo M.', initials: 'LM', unread: 0 };
const composer = () => screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;
let asked: ModerationRequest[];
let off: () => void;

beforeEach(() => {
  localStorage.clear();
  asked = [];
  off = onModeration((r) => asked.push(r));
  Element.prototype.scrollIntoView = vi.fn();
  rpc.mockReset().mockResolvedValue({ data: null, error: null });
  upload.mockReset().mockResolvedValue({ error: null });
  svc.getMessages.mockReset().mockResolvedValue({ data: [msg('m1', 'u1', 'See you at five'), msg('m2', 'me', 'Yes')], error: null });
  svc.getChat.mockReset().mockResolvedValue({ data: { id: 'c1', type: 'direct', participants: [person('me', 'Me'), person('u1', 'Leo M.')] }, error: null });
  svc.getChatParticipants.mockReset().mockResolvedValue({ data: [person('me', 'Me'), person('u1', 'Leo M.')] });
  svc.sendMessage.mockReset();
});
afterEach(async () => {
  off();
  cleanup();
  await act(() => unblockPerson('me', 'u1'));
});

describe('Report a message', () => {
  it('right-click on somebody else’s message: Reply and Report, never Delete', async () => {
    render(<ChatDetailModal chat={chat} onClose={() => {}} />);
    fireEvent.contextMenu(await screen.findByText('See you at five'));
    fireEvent.click(await screen.findByRole('button', { name: 'Report' }));
    expect(screen.queryByText('Delete for everyone')).toBeNull();
    expect(asked).toEqual([{ report: { kind: 'message', id: 'm1', person: { id: 'u1', name: 'Leo M.' } } }]);
  });

  it('my own message has no Report', async () => {
    render(<ChatDetailModal chat={chat} onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Message options: Yes' }));
    expect(await screen.findByText('Delete for everyone')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Report' })).toBeNull();
  });
});

describe('Copy a message', () => {
  const writeText = vi.fn();
  const toasts: string[] = [];
  const onToast = (e: Event) => toasts.push((e as CustomEvent<{ message: string }>).detail.message);
  beforeEach(() => {
    toasts.length = 0;
    writeText.mockReset().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    window.addEventListener('bw:toast', onToast);
  });
  afterEach(() => window.removeEventListener('bw:toast', onToast));
  const rows = () => screen.getAllByRole('button').map((b) => b.textContent).filter((x) => ['Reply', 'Copy', 'Report'].includes(x ?? ''));

  it('theirs: between Reply and Report, the whole text as written, and it says so', async () => {
    const long = `Set list:\n1. Superstition\n2. September ${'and more '.repeat(20)}`;
    svc.getMessages.mockResolvedValue({ data: [msg('m1', 'u1', long)], error: null });
    render(<ChatDetailModal chat={chat} onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Message options: Set list/ }));
    await screen.findByRole('button', { name: 'Copy' });
    expect(rows()).toEqual(['Reply', 'Copy', 'Report']);
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(toasts).toEqual(['Copied']));
    expect(writeText).toHaveBeenCalledWith(long);
  });

  it('mine too; a copy that failed is said', async () => {
    writeText.mockRejectedValue(new Error('no'));
    render(<ChatDetailModal chat={chat} onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Message options: Yes' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Copy' }));
    await waitFor(() => expect(toasts).toEqual(['That didn’t work. Try again.']));
  });

  it('a photo or a file has no words of its own: no Copy', async () => {
    svc.getMessages.mockResolvedValue({ data: [msg('m1', 'u1', 'Sent a file: rider.pdf', { message_type: 'file', file_name: 'rider.pdf', file_path: 'c1/u1/rider.pdf' })], error: null });
    render(<ChatDetailModal chat={chat} onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: /^Message options: Sent a file/ }));
    await screen.findByRole('button', { name: 'Report' });
    expect(rows()).toEqual(['Reply', 'Report']);
  });

  it('the bubble can’t be selected by touch; with a mouse it can', async () => {
    const { unmount } = render(<ChatDetailModal chat={chat} onClose={() => {}} />);
    expect((await screen.findByText('See you at five')).closest('.select-none')).toBeNull();
    unmount();
    const was = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q === '(hover: none)', media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as unknown as typeof window.matchMedia;
    try {
      render(<ChatDetailModal chat={chat} onClose={() => {}} />);
      expect((await screen.findByText('See you at five')).closest('.select-none')).toBeTruthy();
    } finally {
      window.matchMedia = was;
    }
  });
});

describe('A blocked person', () => {
  it('a direct chat offers Block; blocked, their messages go and only Unblock is left', async () => {
    render(<ChatDetailModal chat={chat} onClose={() => {}} />);
    await screen.findByText('See you at five');
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Block Leo M.' }));
    expect(asked).toEqual([{ block: { id: 'u1', name: 'Leo M.' }, where: { from: 'chat', chatId: 'c1' } }]);

    await act(() => blockPerson('me', 'u1'));
    await waitFor(() => expect(screen.queryByText('See you at five')).toBeNull());
    expect(screen.getByText('Yes')).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Unblock' }));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('bw_unblock_user', { p_user: 'u1' }));
    expect(await screen.findByText('See you at five')).toBeTruthy();
    expect(composer()).toBeTruthy();
  });

  it('in a band chat only their messages, and what quotes them, go', async () => {
    svc.getChat.mockResolvedValue({ data: { id: 'c1', type: 'band', band_id: 'b1', participants: [person('me', 'Me'), person('u1', 'Leo M.'), person('u2', 'Sam R.')] }, error: null });
    svc.getMessages.mockResolvedValue({
      data: [msg('m1', 'u1', 'Rude words'), msg('m3', 'u2', 'Load-in at five', { reply_to_id: 'm1', reply_to: msg('m1', 'u1', 'Rude words') })], error: null,
    });
    render(<ChatDetailModal chat={{ ...chat, type: 'band', name: 'Velvet Static' }} onClose={() => {}} />);
    expect(await screen.findAllByText('Rude words')).toHaveLength(2);
    await act(() => blockPerson('me', 'u1'));
    await waitFor(() => expect(screen.queryByText('Rude words')).toBeNull());
    expect(screen.getByText('Load-in at five')).toBeTruthy();
    expect(composer()).toBeTruthy();
  });
});

describe('Words that can’t be sent', () => {
  const why = 'This message has a word that isn’t allowed on BandWith. Change it to send it.';
  it('nothing goes out, the reason is said and the text stays', async () => {
    render(<ChatDetailModal chat={chat} onClose={() => {}} />);
    await screen.findByText('See you at five');
    fireEvent.change(composer(), { target: { value: 'you faggot' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    expect((await screen.findByText(why)).getAttribute('role')).toBe('alert');
    expect(composer().value).toBe('you faggot');
    expect(svc.sendMessage).not.toHaveBeenCalled();
  });

  it('refused by the server only: the text comes back and the chat stays open', async () => {
    svc.sendMessage.mockResolvedValue({ data: null, error: new ChatWordsError() });
    render(<ChatDetailModal chat={chat} onClose={() => {}} />);
    await screen.findByText('See you at five');
    fireEvent.change(composer(), { target: { value: 'a new bad word' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() => expect(svc.sendMessage).toHaveBeenCalled());
    expect(await screen.findByText(why)).toBeTruthy();
    expect(composer().value).toBe('a new bad word');
    expect(isDenied(new ChatWordsError())).toBe(false);
  });

  it('a file with such a name is not uploaded', async () => {
    const { container } = render(<ChatDetailModal chat={chat} onClose={() => {}} />);
    await screen.findByText('See you at five');
    const input = container.ownerDocument.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'you faggot.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText('This file’s name has a word that isn’t allowed on BandWith. Rename it to send it.')).toBeTruthy();
    expect(upload).not.toHaveBeenCalled();
  });
});
