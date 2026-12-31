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
const store = vi.hoisted(() => ({
  upload: vi.fn(async (_path: string, _file: Blob, _mime: string) => ({ error: null as Error | null })),
  remove: vi.fn(async (_path: string) => {}),
}));
vi.mock('@/lib/services/chatFileStorage', () => ({
  uploadChatFile: store.upload,
  removeChatFile: store.remove,
  chatFileUrl: vi.fn(async () => null),
  chatFileBlob: vi.fn(async () => null),
}));
// The picture is made smaller in a real browser only (e2e chat-photos.spec.ts).
const photo = vi.hoisted(() => ({ prepare: vi.fn(async (f: File) => f) }));
vi.mock('@/lib/chatPhoto', () => ({ prepareChatPhoto: photo.prepare }));
const links = vi.hoisted(() => ({ open: vi.fn(async (_url: string) => {}) }));
vi.mock('@/lib/openLink', () => ({ openLinkInApp: links.open, keepsOwnApp: () => false }));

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

const MB = 1024 * 1024;
const pick = (file: File) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  fireEvent.change(input);
};
const sized = (name: string, size: number, type: string) => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

/**
 * Feedback 12-20, block 8: files in the chat (223, 225), links (223) and a
 * search result that opens the chat at its message (227).
 */
describe('ChatDetailModal: files and links', () => {
  beforeEach(() => {
    store.upload.mockReset().mockResolvedValue({ error: null });
    store.remove.mockReset();
    photo.prepare.mockReset().mockImplementation(async (f: File) => f);
    links.open.mockReset();
    // No band check to pass: the composer stays open.
    svc.getChat.mockResolvedValue({ data: { id: 'c1', type: 'direct', participants: [participant('me', 'Me')] }, error: null });
  });

  it('225: a file too large says so before anything is sent, with "Send a link instead"', async () => {
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Stage plan.pptx', 8 * MB, 'application/vnd.openxmlformats-officedocument.presentationml.presentation'));
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('Stage plan.pptx is 8 MB. The limit is 5 MB.');
    expect(store.upload).not.toHaveBeenCalled();
    expect(svc.sendMessage).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Send a link instead' }));
    await settle();
    expect(screen.queryByRole('alert')).toBeNull();
    const box = screen.getByRole('textbox', { name: 'Message' }) as HTMLTextAreaElement;
    expect(box.placeholder).toBe('Paste a link to the file…');
    expect(document.activeElement).toBe(box);
  });

  it('a photo is made smaller first: the smaller file goes up, under its own name, type and size', async () => {
    const small = sized('IMG_2041.jpg', 340_000, 'image/jpeg');
    photo.prepare.mockResolvedValueOnce(small);
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    const original = sized('IMG_2041.HEIC', 2_100_000, 'image/heic');
    pick(original);
    await settle();
    expect(photo.prepare).toHaveBeenCalledWith(original);
    expect(store.upload).toHaveBeenCalledTimes(1);
    const [path, body, mime] = store.upload.mock.calls[0];
    expect(path).toMatch(/^c1\/me\/[^/]+\.jpg$/);
    expect(body).toBe(small);
    expect(mime).toBe('image/jpeg');
    const call = svc.sendMessage.mock.calls[0];
    expect(call[1]).toBe('Sent a file: IMG_2041.jpg');
    expect(call[6]).toEqual({ file: { path, name: 'IMG_2041.jpg', size: 340_000, mime: 'image/jpeg' } });
  });

  it('a photo over the limit goes when it is small enough once made smaller', async () => {
    photo.prepare.mockResolvedValueOnce(sized('Stage.jpg', 900_000, 'image/jpeg'));
    svc.sendMessage.mockResolvedValueOnce({ data: { ...msg(200, 'me'), id: 'saved-1' }, error: null });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Stage.jpg', 9 * MB, 'image/jpeg'));
    await settle();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(store.upload).toHaveBeenCalledTimes(1);
  });

  it('a photo still over the limit says the size of the file that would go', async () => {
    photo.prepare.mockImplementationOnce(async (f: File) => f);
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Stage.png', 8 * MB, 'image/png'));
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('Stage.png is 8 MB. The limit is 5 MB.');
    expect(screen.getByRole('button', { name: 'Send a link instead' })).toBeTruthy();
    expect(store.upload).not.toHaveBeenCalled();
  });

  it('Try again sends the same smaller photo: it is not made again', async () => {
    const small = sized('Stage.jpg', 340_000, 'image/jpeg');
    photo.prepare.mockResolvedValueOnce(small);
    store.upload.mockResolvedValueOnce({ error: new Error('Internal Server Error') });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Stage.jpg', 2_100_000, 'image/jpeg'));
    await settle();
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' }));
    await settle();
    expect(photo.prepare).toHaveBeenCalledTimes(1);
    expect(store.upload).toHaveBeenCalledTimes(2);
    expect(store.upload.mock.calls[1][0]).toBe(store.upload.mock.calls[0][0]);
    expect(store.upload.mock.calls[1][1]).toBe(small);
  });

  it('only pictures are prepared: a PDF, a recording and a video go as they are', async () => {
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    for (const f of [sized('Rider.pdf', 1200, 'application/pdf'), sized('Take.m4a', 1200, 'audio/mp4'), sized('Clip.mp4', 1200, 'video/mp4')]) {
      pick(f);
      await settle();
      expect(store.upload.mock.calls[store.upload.mock.calls.length - 1][1]).toBe(f);
      if (screen.queryByRole('button', { name: 'Don’t send' })) fireEvent.click(screen.getByRole('button', { name: 'Don’t send' }));
      await settle();
    }
    expect(photo.prepare).not.toHaveBeenCalled();
  });

  it('while a photo is made smaller the button waits; in a chat opened meanwhile nothing shows and the photo goes to its own chat', async () => {
    let ready: (f: File) => void = () => {};
    photo.prepare.mockImplementationOnce(() => new Promise<File>((res) => { ready = res; }));
    let finish: (v: { error: Error | null }) => void = () => {};
    store.upload.mockImplementationOnce(() => new Promise((res) => { finish = res; }));
    const { rerender } = render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Stage.jpg', 2_100_000, 'image/jpeg'));
    await settle();
    expect((screen.getByRole('button', { name: 'Attach a file' }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<ChatDetailModal chat={{ ...directProp, id: 'c2' }} onClose={() => {}} />);
    await settle();
    await act(async () => { ready(sized('Stage.jpg', 340_000, 'image/jpeg')); });
    await settle();
    expect(store.upload.mock.calls[0][0]).toMatch(/^c1\/me\//);
    // The chat on screen now is another one: no "Sending…" row in it.
    expect(document.querySelector('[data-chat-file]')).toBeNull();
    expect((screen.getByRole('button', { name: 'Attach a file' }) as HTMLButtonElement).disabled).toBe(false);
    await act(async () => { finish({ error: null }); });
    await settle();
    expect(svc.sendMessage.mock.calls[0][0]).toBe('c1');
  });

  it('a photo that can’t go, in a chat no longer open, is said as a toast, not in the chat on screen', async () => {
    let ready: (f: File) => void = () => {};
    photo.prepare.mockImplementationOnce(() => new Promise<File>((res) => { ready = res; }));
    const toasts: string[] = [];
    const onToast = (e: Event) => toasts.push((e as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener('bw:toast', onToast);
    const { rerender } = render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    const big = sized('Stage.png', 8 * MB, 'image/png');
    pick(big);
    await settle();
    rerender(<ChatDetailModal chat={{ ...directProp, id: 'c2' }} onClose={() => {}} />);
    await settle();
    await act(async () => { ready(big); });
    await settle();
    window.removeEventListener('bw:toast', onToast);
    expect(toasts).toContain('Couldn’t send Stage.png.');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(store.upload).not.toHaveBeenCalled();
  });

  it('taken off the chat while a photo is made smaller: the composer says so and the photo doesn’t go', async () => {
    let ready: (f: File) => void = () => {};
    photo.prepare.mockImplementationOnce(() => new Promise<File>((res) => { ready = res; }));
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'new row violates row-level security policy' } });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Stage.jpg', 2_100_000, 'image/jpeg'));
    await settle();
    const box = screen.getByRole('textbox', { name: 'Message' });
    fireEvent.change(box, { target: { value: 'Hello?' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await settle();
    expect(screen.getByText('You no longer have access to this chat.')).toBeTruthy();
    await act(async () => { ready(sized('Stage.jpg', 340_000, 'image/jpeg')); });
    await settle();
    expect(store.upload).not.toHaveBeenCalled();
    expect(document.querySelector('[data-chat-file]')).toBeNull();
  });

  it('223: a PDF goes up, then its message carries it', async () => {
    svc.sendMessage.mockImplementation(async (chatId: string, content: string, _type: string, _r: unknown, clientId: string, _a: unknown, extra: any) => ({
      data: { ...msg(200, 'me'), id: 'saved-1', chat_id: chatId, content, client_id: clientId, file_path: extra.file.path, file_name: extra.file.name, file_size: 1200, file_mime: extra.file.mime },
      error: null,
    }));
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Rider.pdf', 1200, 'application/pdf'));
    await settle();
    expect(store.upload).toHaveBeenCalledTimes(1);
    const [path, , mime] = store.upload.mock.calls[0];
    expect(path).toMatch(/^c1\/me\/[^/]+\.pdf$/);
    expect(mime).toBe('application/pdf');
    const call = svc.sendMessage.mock.calls[0];
    expect(call[1]).toBe('Sent a file: Rider.pdf');
    expect(call[6]).toEqual({ file: { path, name: 'Rider.pdf', size: 1200, mime: 'application/pdf' } });
    expect(screen.getByRole('button', { name: 'Open Rider.pdf' })).toBeTruthy();
    expect(screen.getByText('1 KB')).toBeTruthy();
  });

  it('223: an upload that fails says so next to the button with Try again, never the raw error', async () => {
    store.upload.mockResolvedValueOnce({ error: new Error('new row violates row-level security policy') });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Rider.pdf', 1200, 'application/pdf'));
    await settle();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Couldn’t send Rider.pdf.Try again');
    expect(alert.textContent).not.toMatch(/row-level/);
    expect(svc.sendMessage).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Open Rider.pdf' })).toBeNull();
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await settle();
    expect(store.upload).toHaveBeenCalledTimes(2);
    expect(store.upload.mock.calls[1][0]).toBe(store.upload.mock.calls[0][0]); // the same name
    expect(svc.sendMessage).toHaveBeenCalledTimes(1);
  });

  it('223: a message the server refuses takes its upload back', async () => {
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: Object.assign(new Error('chat_file_too_large'), { code: '23514' }) });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Rider.pdf', 1200, 'application/pdf'));
    await settle();
    expect(store.remove).toHaveBeenCalledWith(store.upload.mock.calls[0][0]);
    // The server measured the stored file: its limit, never the size the app saw.
    expect(screen.getByRole('alert').textContent).toContain('Rider.pdf is over the limit of 5 MB.');
  });

  it('223: a lost answer keeps the upload; Try again sends the same message, not a second one', async () => {
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new Error('Request timed out') });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Rider.pdf', 1200, 'application/pdf'));
    await settle();
    // The message may have been saved: its file stays.
    expect(store.remove).not.toHaveBeenCalled();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toBe('Couldn’t send Rider.pdf.Try again');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await settle();
    expect(store.upload).toHaveBeenCalledTimes(1);
    expect(svc.sendMessage).toHaveBeenCalledTimes(2);
    const [first, second] = svc.sendMessage.mock.calls;
    expect(second[4]).toBe(first[4]); // the same client id: the server keeps one copy
    expect(second[6]).toEqual(first[6]);
  });

  it('223: Try again after the clean-up took the upload: it goes up again, for the same message', async () => {
    svc.sendMessage
      .mockResolvedValueOnce({ data: null, error: new Error('Request timed out') })
      .mockResolvedValueOnce({ data: null, error: Object.assign(new Error('chat_file_missing'), { code: '23514' }) })
      .mockResolvedValueOnce({ data: { ...msg(200, 'me'), id: 'saved-1' }, error: null });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Rider.pdf', 1200, 'application/pdf'));
    await settle();
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' }));
    await settle();
    expect(store.upload).toHaveBeenCalledTimes(2);
    const [first, second] = store.upload.mock.calls.map((c: unknown[]) => c[0]);
    expect(second).not.toBe(first); // a new name: the old one may still be there for a while
    const calls = svc.sendMessage.mock.calls;
    expect(calls).toHaveLength(3);
    expect(calls[2][4]).toBe(calls[0][4]);
    expect(calls[2][6].file.path).toBe(second);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('223: the same when the upload’s own answer was lost (its name is taken)', async () => {
    store.upload
      .mockResolvedValueOnce({ error: new Error('Request timed out') })
      .mockResolvedValueOnce({ error: new Error('The resource already exists') });
    svc.sendMessage
      .mockResolvedValueOnce({ data: null, error: Object.assign(new Error('chat_file_missing'), { code: '23514' }) })
      .mockResolvedValueOnce({ data: { ...msg(200, 'me'), id: 'saved-1' }, error: null });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Rider.pdf', 1200, 'application/pdf'));
    await settle();
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' }));
    await settle();
    expect(store.upload).toHaveBeenCalledTimes(3);
    expect(svc.sendMessage).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('223: a refused file says so without a Try again that would fail the same way', async () => {
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: Object.assign(new Error('chat_file_missing'), { code: '23514' }) });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Rider.pdf', 1200, 'application/pdf'));
    await settle();
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Couldn’t send Rider.pdf.');
    expect(alert.textContent).not.toContain('Try again');
    expect(within(alert).queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(store.remove).toHaveBeenCalledTimes(1);
  });

  it('223: another chat opened during an upload: its composer is free, and a failure is still said', async () => {
    let finish: (v: { error: Error | null }) => void = () => {};
    store.upload.mockImplementationOnce(() => new Promise((res) => { finish = res; }));
    const toasts: string[] = [];
    const onToast = (e: Event) => toasts.push((e as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener('bw:toast', onToast);
    const { rerender } = render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Rider.pdf', 1200, 'application/pdf'));
    await settle();
    expect((screen.getByRole('button', { name: 'Attach a file' }) as HTMLButtonElement).disabled).toBe(true);
    rerender(<ChatDetailModal chat={{ ...directProp, id: 'c2' }} onClose={() => {}} />);
    await settle();
    expect((screen.getByRole('button', { name: 'Attach a file' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Attach a file' }).getAttribute('title')).toBe('Attach a file');
    await act(async () => { finish({ error: new Error('Internal Server Error') }); });
    await settle();
    window.removeEventListener('bw:toast', onToast);
    expect(toasts).toContain('Couldn’t send Rider.pdf.');
    expect(svc.sendMessage).not.toHaveBeenCalled();
  });

  it('223: a chat closed during an upload: a failure is still said', async () => {
    let finish: (v: { error: Error | null }) => void = () => {};
    store.upload.mockImplementationOnce(() => new Promise((res) => { finish = res; }));
    const toasts: string[] = [];
    const onToast = (e: Event) => toasts.push((e as CustomEvent<{ message: string }>).detail.message);
    window.addEventListener('bw:toast', onToast);
    const { unmount } = render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Rider.pdf', 1200, 'application/pdf'));
    await settle();
    unmount();
    await act(async () => { finish({ error: new Error('Internal Server Error') }); });
    await settle();
    window.removeEventListener('bw:toast', onToast);
    expect(toasts).toContain('Couldn’t send Rider.pdf.');
  });

  it('223: Dismiss after a lost answer takes the upload back', async () => {
    svc.sendMessage.mockResolvedValueOnce({ data: null, error: new Error('Request timed out') });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    pick(sized('Rider.pdf', 1200, 'application/pdf'));
    await settle();
    expect(store.remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Don’t send' }));
    expect(store.remove).toHaveBeenCalledWith(store.upload.mock.calls[0][0]);
  });

  it('223: an https link in a message is a link that opens inside the app', async () => {
    latest = [...range(50, 99), { ...msg(99), content: 'Stage plot: https://www.dropbox.com/s/plot.pdf.' }];
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    const link = screen.getByRole('link', { name: 'https://www.dropbox.com/s/plot.pdf' });
    fireEvent.click(link);
    expect(links.open).toHaveBeenCalledWith('https://www.dropbox.com/s/plot.pdf');
  });

  it('227: a search result opens the chat at its message, pages back, highlighted', async () => {
    render(<ChatDetailModal chat={directProp} onClose={() => {}} focusMessage={{ id: 'm10', createdAt: msg(10).created_at, at: 1 }} />);
    await settle();
    await settle();
    expect(svc.getMessages).toHaveBeenLastCalledWith('c1', { limit: 50, before: msg(50).created_at });
    const row = document.querySelector('[data-message-id="m10"]') as HTMLElement;
    expect(row).toBeTruthy();
    expect(row.getAttribute('data-highlighted')).toBe('true');
    // Scrolled to that message, never to the end.
    const scrolled = scrollSpy.mock.contexts as Element[];
    expect(scrolled[scrolled.length - 1]).toBe(row);
    expect(scrollSpy.mock.calls[scrollSpy.mock.calls.length - 1][0]).toMatchObject({ block: 'center' });
    // The end of the chat was never scrolled to.
    expect(scrolled.filter((el) => el !== row)).toEqual([]);
  });

  it('227: the same result tapped again while it is still highlighted scrolls to it again', async () => {
    const { rerender } = render(<ChatDetailModal chat={directProp} onClose={() => {}} focusMessage={{ id: 'm10', createdAt: msg(10).created_at, at: 1 }} />);
    await settle();
    await settle();
    const row = document.querySelector('[data-message-id="m10"]') as HTMLElement;
    const toRow = () => (scrollSpy.mock.contexts as Element[]).filter((el) => el === row).length;
    const before = toRow();
    expect(before).toBeGreaterThan(0);
    rerender(<ChatDetailModal chat={directProp} onClose={() => {}} focusMessage={{ id: 'm10', createdAt: msg(10).created_at, at: 2 }} />);
    await settle();
    await settle();
    expect(row.getAttribute('data-highlighted')).toBe('true');
    expect(toRow()).toBeGreaterThan(before);
  });
});

/** GitHub's check, Dec 31: words sent as soon as the chat opened were saved, and gone from the screen until it was opened again. */
describe('ChatDetailModal: while the messages are still loading', () => {
  it('what I send and what comes in stay when the page lands', async () => {
    let land = () => {};
    // No band check to pass: the composer is there at once.
    svc.getChat.mockResolvedValue({ data: { id: 'c1', type: 'direct', participants: [participant('me', 'Me')] }, error: null });
    svc.getMessages.mockImplementation(() => new Promise((done) => { land = () => done({ data: range(50, 52), error: null }); }));
    svc.sendMessage.mockImplementation(async (chatId: string, content: string, _t: string, _r: unknown, clientId: string, _a: unknown, extra: { onSaved?: (m: Message) => void }) => {
      const data: Message = { ...msg(200, 'me'), id: 'saved-1', chat_id: chatId, content, client_id: clientId };
      extra?.onSaved?.(data);
      return { data, error: null };
    });
    render(<ChatDetailModal chat={directProp} onClose={() => {}} />);
    await settle();
    fireEvent.change(screen.getByRole('textbox', { name: 'Message' }), { target: { value: 'Doors at seven' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await settle(50);
    await act(async () => rt.onMessage?.({ ...msg(201), content: 'See you there' }));
    expect(svc.sendMessage).toHaveBeenCalledTimes(1);
    land();
    await settle(50);
    expect(screen.getByText('message 50')).toBeTruthy();
    expect(screen.getAllByText('Doors at seven')).toHaveLength(1);
    expect(screen.getAllByText('See you there')).toHaveLength(1);
  });
});
