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

const real = vi.hoisted(() => ({ readersOf: null as any }));
vi.mock('@/lib/services/chats', async () => {
  const actual = await vi.importActual<any>('@/lib/services/chats');
  real.readersOf = actual.readersOf;
  return ({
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
  readersOf: (...a: any[]) => real.readersOf(...a),
  chatErrorMessage: (e: unknown, fallback: string) => (e instanceof rule.Err ? e.message : fallback),
  isOffTheGig: (s: string | null | undefined) => ['declined', 'dropped_out', 'removed'].includes((s ?? '').trim().toLowerCase()),
  ACTIVE_MEMBER: 'is_active.is.null,is_active.eq.true',
  ChatSenderChangedError: rule.Sender,
});
});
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
const mates = vi.hoisted(() => ({ list: [] as { id: string; email: string; full_name: string }[] }));
vi.mock('@/lib/services/bands', () => ({ getBandMembersForChat: vi.fn(async () => ({ data: mates.list, error: null })) }));
vi.mock('@/lib/services/notifications', () => ({ markChatNotificationsAsRead: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me', email: 'jo@example.com', user_metadata: { full_name: 'Jo Park' } } }) }));
vi.mock('@/lib/services/presence', () => ({ useOnlinePresence: () => new Set<string>() }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { ChatDetailModal } from '../ChatDetailModal';
import type { Message } from '@/lib/services/chats';


/**
 * UX audit 12-15 · chat: B-3 (who is in this chat), B-6 (who read my
 * message), B-7 (a composer that keeps line breaks), B-8 (mentions bold the
 * right words).
 */
const T0 = Date.UTC(2026, 10, 1, 12, 0);
const at = (min: number) => new Date(T0 + min * 60_000).toISOString();
const m = (id: string, sender: string, content: string, min: number): Message => ({
  id, chat_id: 'c1', sender_id: sender, content, message_type: 'text', edited: false, deleted: false,
  created_at: at(min), sender: { id: sender, full_name: sender === 'me' ? 'Me' : sender === 'u1' ? 'Leo M.' : 'José R.' },
});
const person = (id: string, name: string, read?: number, delivered?: number) => ({
  user_id: id, joined_at: at(-60), last_read_at: read != null ? at(read) : null, last_delivered_at: delivered != null ? at(delivered) : null,
  profile: { full_name: name },
});
const bandProp = { id: 'c1', type: 'band' as const, name: 'Velvet Static', initials: 'VS', unread: 0, members: 3 };

beforeEach(() => {
  vi.useFakeTimers();
  svc.getMessages.mockReset().mockResolvedValue({
    data: [
      m('a1', 'u2', '@Leo M. can you bring the PA', 1),
      m('a2', 'me', 'Load-in 5 PM\nPark on Wythe Ave', 2),
    ],
    error: null,
  });
  svc.getChat.mockReset().mockResolvedValue({ data: { id: 'c1', type: 'band', name: 'Velvet Static' }, error: null });
  svc.getChatParticipants.mockReset().mockResolvedValue({
    data: [person('me', 'Me', 10, 10), person('u1', 'Leo M.', 5, 5), person('u2', 'José R.', 1, 3)],
  });
  svc.sendMessage.mockReset().mockResolvedValue({ data: null, error: null });
  sb.result = { data: null, error: null };
  mates.list = [];
  who.id = 'me';
  try { localStorage.clear(); } catch { /* none */ }
  Element.prototype.scrollIntoView = vi.fn();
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

describe('band chat: people, read by, composer, mentions', () => {
  it('B-3: the member count opens who is in this chat, also from Options', async () => {
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'People in this chat' }));
    await settle();
    const list = screen.getByRole('list', { name: 'People in this chat' });
    expect(within(list).getByText('You')).toBeTruthy();
    // My own initials, not "Y" of "You".
    expect(within(list).getByText('JP')).toBeTruthy();
    expect(within(list).getByText('Leo M.')).toBeTruthy();
    expect(within(list).getByText('José R.')).toBeTruthy();
    cleanup();
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    await settle();
    const options = screen.getByRole('dialog', { name: 'Options' });
    expect(within(options).getByRole('button', { name: /People in this chat/ })).toBeTruthy();
  });

  it('a band member who has never opened the chat is counted and listed', async () => {
    svc.getChat.mockResolvedValue({ data: { id: 'c1', type: 'band', name: 'Velvet Static', band_id: 'b1', participants: [] }, error: null });
    svc.getChatParticipants.mockResolvedValue({ data: [person('me', 'Me', 10, 10), person('u1', 'Leo M.', 5, 5)] });
    mates.list = [{ id: 'u1', email: 'leo@example.com', full_name: 'Leo M.' }, { id: 'u2', email: 'jose@example.com', full_name: 'José R.' }];
    // One answer for every direct query here: a list (the admins) that is also a row (my membership).
    sb.result.data = Object.assign([], { id: 'bm1' });
    render(<ChatDetailModal chat={{ ...bandProp, members: 0 }} onClose={() => {}} />);
    await settle();
    const people = screen.getByRole('button', { name: 'People in this chat' });
    expect(people).toHaveTextContent(/3 members/);
    fireEvent.click(people);
    await settle();
    expect(within(screen.getByRole('list', { name: 'People in this chat' })).getByText('José R.')).toBeTruthy();
  });

  it('a message that arrives while the chat is open carries its sender\u2019s name', async () => {
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    // The live row is the database row alone: no profile joined.
    await act(async () => {
      rt.onMessage!({ ...m('a3', 'u2', 'Running late', 3), sender: undefined });
    });
    await settle();
    expect(screen.getByText('Running late')).toBeTruthy();
    expect(screen.queryByText('Member')).toBeNull();
  });

  // Audit 12-17 (05 #11): only the unpadded count line took the tap, ~20 px.
  it('B-3: the people shortcut is a 44 px target without making the header taller', async () => {
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    const people = screen.getByRole('button', { name: 'People in this chat' });
    // Its tap area, 44 px at least, reaches over the title and the row's padding.
    expect(people.className).toMatch(/after:min-h-11/);
    expect(people.className).toMatch(/after:-inset-y-3/);
    expect(people).toHaveTextContent(/3 members/);
  });

  it('B-6: my message shows who read it, who only got it', async () => {
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: /Message options: Load-in/ }));
    const info = screen.getByRole('button', { name: /Message info/ });
    expect(info.textContent).toContain('Read by 1 of 2');
    fireEvent.click(info);
    await settle();
    expect(within(screen.getByRole('region', { name: 'Read by' })).getByText('Leo M.')).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Delivered to' })).getByText('José R.')).toBeTruthy();
  });

  it('B-8: a mention bolds the name only, accents included', async () => {
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    const bold = screen.getByText('@Leo M.');
    expect(bold.className).toMatch(/font-bold/);
    expect(bold.textContent).not.toContain('can');
  });

  it('B-7: line breaks stay, in the bubble and the composer; Shift+Enter is a new line, Enter sends', async () => {
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    const bubble = screen.getByText(/Load-in 5 PM/);
    expect(bubble.closest('p')?.className).toMatch(/whitespace-pre-wrap/);
    const box = screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;
    expect(box.tagName).toBe('TEXTAREA');
    fireEvent.change(box, { target: { value: 'Load-in 5 PM\nPark on Wythe Ave' } });
    fireEvent.keyDown(box, { key: 'Enter', shiftKey: true });
    await settle();
    expect(svc.sendMessage).not.toHaveBeenCalled();
    fireEvent.keyDown(box, { key: 'Enter' });
    await settle(50);
    expect(svc.sendMessage).toHaveBeenCalled();
    expect(JSON.stringify(svc.sendMessage.mock.calls[0])).toContain('Load-in 5 PM\\nPark on Wythe Ave');
  });

  // Owner 12-30, on an iPad with a keyboard of its own: Enter went to a new line.
  it('a touch screen: Enter sends from a keyboard of its own, and adds a line from the keys on the screen', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(pointer: coarse)', media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }));
    const viewport = { height: window.innerHeight, scale: 1, addEventListener: () => {}, removeEventListener: () => {} };
    vi.stubGlobal('visualViewport', viewport);
    try {
      render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
      await settle();
      const box = screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;
      fireEvent.change(box, { target: { value: 'On my way' } });
      viewport.height = window.innerHeight - 330;
      fireEvent.keyDown(box, { key: 'Enter', code: 'Enter' });
      await settle(50);
      expect(svc.sendMessage).not.toHaveBeenCalled();
      // Android's own keys say no code.
      viewport.height = window.innerHeight;
      fireEvent.keyDown(box, { key: 'Enter', code: '' });
      await settle(50);
      expect(svc.sendMessage).not.toHaveBeenCalled();
      // An iPad's own keyboard: at most a low bar at the foot.
      viewport.height = window.innerHeight - 69;
      fireEvent.keyDown(box, { key: 'Enter', code: 'Enter', shiftKey: true });
      await settle(50);
      expect(svc.sendMessage).not.toHaveBeenCalled();
      fireEvent.keyDown(box, { key: 'Enter', code: 'Enter' });
      await settle(50);
      expect(svc.sendMessage).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('the next message can go at once: both leave, in the order they were written', async () => {
    const answers: ((v: unknown) => void)[] = [];
    svc.sendMessage.mockImplementation(() => new Promise((done) => answers.push(done)));
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    const box = screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;
    const button = () => screen.getByRole('button', { name: 'Send message' }) as HTMLButtonElement;
    fireEvent.change(box, { target: { value: 'First' } });
    fireEvent.click(button());
    await settle(20);
    fireEvent.change(box, { target: { value: 'Second' } });
    expect(button().disabled).toBe(false);
    fireEvent.click(button());
    await settle(20);
    expect(box.value).toBe('');
    expect(svc.sendMessage.mock.calls.map((c: unknown[]) => c[1])).toEqual(['First']);
    answers[0]({ data: { id: 's1', chat_id: 'c1', sender_id: 'me', content: 'First', created_at: new Date().toISOString() }, error: null });
    await settle(50);
    expect(svc.sendMessage.mock.calls.map((c: unknown[]) => c[1])).toEqual(['First', 'Second']);
    answers[1]({ data: { id: 's2', chat_id: 'c1', sender_id: 'me', content: 'Second', created_at: new Date().toISOString() }, error: null });
    await settle(50);
  });

  /** Writes and sends without waiting for the answer. */
  const write = async (text: string) => {
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await settle(20);
  };
  const sentWords = () => svc.sendMessage.mock.calls.map((c: unknown[]) => c[1]);
  const saved = (id: string, content: string, clientId?: unknown) => ({ data: { id, chat_id: 'c1', sender_id: 'me', content, client_id: clientId, created_at: new Date().toISOString() }, error: null });

  it('a message deleted while it waits behind another never goes out', async () => {
    const answers: ((v: unknown) => void)[] = [];
    svc.sendMessage.mockImplementation(() => new Promise((done) => answers.push(done)));
    const first = render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    await write('First');
    await write('Second');
    first.unmount();
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle(50);
    const deletes = screen.getAllByRole('button', { name: /^Delete/ });
    fireEvent.click(deletes[deletes.length - 1]);
    await settle(50);
    answers[0](saved('s1', 'First'));
    await settle(100);
    expect(sentWords()).toEqual(['First']);
  });

  it('a message with no answer is never overtaken by the ones written after it', async () => {
    const answers: ((v: unknown) => void)[] = [];
    svc.sendMessage.mockImplementationOnce(() => new Promise((done) => answers.push(done)));
    svc.sendMessage.mockImplementation(async (...a: unknown[]) => saved(`s-${a[1]}`, String(a[1]), a[4]));
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    await write('First');
    await write('Second');
    await write('Third');
    answers[0]({ data: null, error: new TypeError('Failed to fetch') });
    await settle(5000);
    // The network never went away for the phone: they leave by themselves, in order.
    expect(sentWords()).toEqual(['First', 'First', 'Second', 'Third']);
    expect(screen.queryByText(/Waiting for connection/)).toBeNull();
  });

  it('one still waiting from before goes first, then the new one', async () => {
    svc.sendMessage.mockImplementationOnce(async () => ({ data: null, error: new TypeError('Failed to fetch') }));
    svc.sendMessage.mockImplementation(async (...a: unknown[]) => saved(`s-${a[1]}`, String(a[1]), a[4]));
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    await write('First');
    await settle(200);
    expect(sentWords()).toEqual(['First']);
    await write('Second');
    await settle(5000);
    expect(sentWords()).toEqual(['First', 'First', 'Second']);
    expect(screen.queryByText(/Waiting for connection/)).toBeNull();
  });

  it('a hiccup after the chat was closed and opened again: the one written next still waits for it', async () => {
    const answers: ((v: unknown) => void)[] = [];
    svc.sendMessage.mockImplementationOnce(() => new Promise((done) => answers.push(done)));
    svc.sendMessage.mockImplementation(async (...a: unknown[]) => saved(`s-${a[1]}`, String(a[1]), a[4]));
    const first = render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    await write('First');
    first.unmount();
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle(50);
    await write('Second');
    answers[0]({ data: null, error: { message: 'hiccup', code: 'XX000' } });
    await settle(5000);
    expect(sentWords()).toEqual(['First', 'First', 'Second']);
  });

  it('B-10: Options can mute this chat (mine only), then unmute it', async () => {
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    await settle();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Options' })).getByRole('button', { name: /Mute this chat/ }));
    await settle();
    expect(svc.setChatMuted).toHaveBeenCalledWith('c1', true);
    fireEvent.click(screen.getByRole('button', { name: 'Options' }));
    await settle();
    expect(within(screen.getByRole('dialog', { name: 'Options' })).getByRole('button', { name: /Unmute this chat/ })).toBeTruthy();
  });
});

/**
 * Who wrote it, in the bubble, the reply quote and the composer's "Replying
 * to": live (the row alone, no profile) and after a reload. A deleted
 * account's messages keep no sender (180): "Former member".
 */
describe('the sender\u2019s name', () => {
  const row = (id: string, sender: string | null, content: string, min: number, more: Partial<Message> = {}): Message =>
    ({ ...m(id, sender ?? 'x', content, min), sender_id: sender as string, sender: undefined, ...more });
  const quote = (of: Message) => ({ reply_to_id: of.id, reply_to: of });
  const open = async (data: Message[]) => {
    svc.getMessages.mockResolvedValue({ data, error: null });
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
  };
  const names = (name: string) => screen.queryAllByText(name, { selector: '[data-sender]' }).length;

  it('after a reload: a deleted account is a former member, bubble and quote', async () => {
    const gone = row('g1', null, 'See you there', 1);
    await open([gone, { ...m('a9', 'me', 'Will do', 2), ...quote(gone) }]);
    // Their bubble, and the quote in mine.
    expect(names('Former member')).toBe(2);
    fireEvent.click(screen.getAllByRole('button', { name: 'Reply to message' })[0]);
    expect(screen.getByText('Replying to Former member')).toBeTruthy();
  });

  it('after a reload: who left the band keeps the name their profile has', async () => {
    const left = { ...row('l1', 'u9', 'My last one', 1), sender: { id: 'u9', full_name: 'Dana Reyes' } };
    await open([left, { ...m('a9', 'me', 'Thanks', 2), ...quote(left) }]);
    expect(names('Dana Reyes')).toBe(2);
  });

  it('live: the bubble, a quote of it and \u201cReplying to\u201d name them', async () => {
    await open([]);
    const live = row('a3', 'u2', 'Running late', 3);
    await act(async () => { rt.onMessage!(live); });
    await act(async () => { rt.onMessage!(row('a4', 'u1', 'No rush', 4, quote(live))); });
    await settle();
    // u2's bubble and the quote of it; u1's bubble.
    expect(names('Jos\u00e9 R.')).toBe(2);
    expect(names('Leo M.')).toBe(1);
    expect(names('Member') + names('Unknown')).toBe(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Reply to message' })[0]);
    expect(screen.getByText('Replying to Jos\u00e9 R.')).toBeTruthy();
  });
});

describe('the look of 2.0', () => {
  it('my messages are black, not lime; Send turns lime once there is something to send', async () => {
    svc.getMessages.mockResolvedValue({ data: [m('a9', 'me', 'Will do', 2)], error: null });
    render(<ChatDetailModal chat={bandProp} onClose={() => {}} />);
    await settle();
    const bubble = screen.getByText('Will do').closest('.rounded-\\[20px\\]')!;
    expect(bubble.className).toContain('bg-surface-inverse');
    expect(bubble.className).not.toContain('bg-accent');
    const send = () => screen.getByRole('button', { name: 'Send message' }).className;
    expect(send()).not.toContain('bg-accent');
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'On my way' } });
    expect(send()).toContain('bg-accent');
  });
});
