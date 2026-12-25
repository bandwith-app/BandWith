/**
 * Case 16 (offline, Dec 24): a photo sent in a chat with no signal is kept on this device with its
 * message and goes by itself, also after the app was closed. Before, it was lost with the chat.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { keptStore } from '@/lib/offline/__tests__/keptStore';

const srv = vi.hoisted(() => ({ upload: vi.fn(), send: vi.fn(), remove: vi.fn(async () => {}) }));
vi.mock('@/lib/supabase', () => ({ getSafeUser: async () => ({ data: { user: { id: 'u-1' } } }), supabase: {} }));
vi.mock('@/lib/services/chatFileStorage', () => ({ uploadChatFile: srv.upload, removeChatFile: srv.remove }));
vi.mock('@/lib/services/chats', () => ({ sendMessage: srv.send, chatErrorMessage: (e: { said?: string } | null, d: string) => e?.said ?? d }));
vi.mock('@/lib/offline/storage', async () => {
  const kept = await import('@/lib/offline/__tests__/keptStore');
  const real = await vi.importActual<typeof import('@/lib/offline/storage')>('@/lib/offline/storage');
  const get = async (k: string) => kept.keptStore.get(k) ?? null;
  return {
    ...real,
    // jsdom has no IndexedDB: the bytes go in a Map, as the store would hold them.
    keepChatFile: async (u: string, c: string, f: Blob) => {
      if (kept.keptStore.get('full')) return false;
      kept.keptStore.set(real.chatFileKey(u, c), await new Response(f).arrayBuffer());
      return true;
    },
    readChatFile: async (u: string, c: string) => get(real.chatFileKey(u, c)),
    deleteChatOutboxEntry: async (u: string, c: string) => {
      kept.keptStore.delete(real.chatFileKey(u, c));
      return real.deleteChatOutboxEntry(u, c);
    },
  };
});

import { beginChatFileSend, chatFileAgain, dropChatOutbox, flushChatOutbox, listChatOutbox, putChatFileOutbox, putChatOutbox } from '../chatOutbox';
import { chatFileKey } from '@/lib/offline/storage';

const file = { path: 'c-1/u-1/a-stage.jpg', name: 'stage.jpg', size: 3, mime: 'image/jpeg' };
const item = { chatId: 'c-1', clientId: 'm-1', body: 'Sent a file: stage.jpg', createdAt: '2026-12-24T20:00:00Z', file };
const keep = () => putChatFileOutbox('u-1', item, new Blob([new Uint8Array([1, 2, 3])]));
const flush = () => flushChatOutbox('u-1', { backoffMs: [0, 0] });
const saved = { id: 'srv-1', chat_id: 'c-1', client_id: 'm-1' };

beforeEach(() => {
  localStorage.clear();
  keptStore.clear();
  srv.upload.mockReset().mockResolvedValue({ error: null });
  srv.send.mockReset().mockResolvedValue({ data: saved, error: null });
  srv.remove.mockClear();
});

describe('a photo that waits for the signal', () => {
  it('is kept, then goes up with its message, and nothing stays here', async () => {
    expect(await keep()).toBe(true);
    const out = await flush();
    expect(srv.upload).toHaveBeenCalledWith(file.path, expect.any(Blob), 'image/jpeg');
    expect(srv.send).toHaveBeenCalledWith('c-1', item.body, 'file', undefined, 'm-1', 'u-1', { file });
    expect(out.sent).toHaveLength(1);
    expect(await listChatOutbox('u-1')).toEqual([]);
    expect(keptStore.has(chatFileKey('u-1', 'm-1'))).toBe(false);
  });
  it('lost half way: it waits, and the next time the same name and message are used', async () => {
    await keep();
    srv.send.mockResolvedValueOnce({ data: null, error: { message: 'TypeError: Failed to fetch', code: '' } });
    await flush();
    expect(await listChatOutbox('u-1')).toHaveLength(1);
    srv.upload.mockResolvedValueOnce({ error: new Error('The resource already exists') });
    expect((await flush()).sent).toHaveLength(1);
    expect(srv.send.mock.calls.map((c) => c[4])).toEqual(['m-1', 'm-1']);
  });
  it('its upload was cleaned up since: once more under a new name', async () => {
    await keep();
    srv.upload.mockResolvedValueOnce({ error: new Error('Duplicate') });
    srv.send.mockResolvedValueOnce({ data: null, error: { message: 'chat_file_missing' } });
    expect((await flush()).sent).toHaveLength(1);
    expect(srv.upload.mock.calls[1][0]).not.toBe(file.path);
  });
  it('refused (out of the chat): "Not sent", the file stays for Try again, its upload is taken back', async () => {
    await keep();
    srv.send.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'no', said: 'You can’t write in this chat.' } });
    expect((await flush()).refused).toMatchObject([{ clientId: 'm-1', reason: 'You can’t write in this chat.' }]);
    expect(srv.remove).toHaveBeenCalledWith(file.path);
    expect((await flush()).sent).toHaveLength(0);
    expect(await chatFileAgain('u-1', 'm-1')).toBe(true);
    expect((await flush()).sent).toHaveLength(1);
  });
  it('still going up from the chat: never sent a second time, and other messages don’t wait for it', async () => {
    await keep();
    await putChatOutbox('u-1', { chatId: 'c-2', clientId: 'm-2', body: 'Load in at 5', createdAt: '2026-12-24T20:01:00Z' });
    const ends = beginChatFileSend('m-1');
    await flush();
    expect(srv.upload).not.toHaveBeenCalled();
    expect(srv.send).toHaveBeenCalledTimes(1);
    ends();
    await flush();
    expect(srv.upload).toHaveBeenCalledTimes(1);
  });
  it('no room on the device: said, nothing half kept', async () => {
    keptStore.set('full', true);
    expect(await keep()).toBe(false);
    expect(await listChatOutbox('u-1')).toEqual([]);
  });
  it('deleted before it went: message and file go', async () => {
    await keep();
    await dropChatOutbox('u-1', 'm-1');
    expect(keptStore.has(chatFileKey('u-1', 'm-1'))).toBe(false);
    await flush();
    expect(srv.upload).not.toHaveBeenCalled();
  });
});
