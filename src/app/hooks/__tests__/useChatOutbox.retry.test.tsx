// @vitest-environment jsdom
/**
 * A chat message whose request was lost while the phone still says it is online (the iPhone's own words):
 * no `online` event ever comes, so it waited until the chat was opened again, while the app said it would go.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';

const s = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock('@/lib/services/chats', async (orig) => ({ ...(await orig<typeof import('@/lib/services/chats')>()), sendMessage: s.send }));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false, supabase: {}, getSafeUser: async () => ({ data: { user: { id: 'me' } } }) }));

import { listChatOutbox, putChatOutbox } from '@/lib/chatOutbox';
import { useChatOutboxFlush } from '../useChatOutbox';

const LOST = { data: null, error: { message: 'TypeError: La connessione di rete è stata persa.', code: '', details: '', hint: '' } };
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => { localStorage.clear(); s.send.mockReset(); vi.useFakeTimers(); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

it('goes by itself once the signal is back, with no online event: once, under its id', async () => {
  await putChatOutbox('me', { chatId: 'c1', clientId: 'm1', body: 'Running late', createdAt: new Date().toISOString(), replyToId: null });
  s.send.mockResolvedValue(LOST);
  renderHook(() => useChatOutboxFlush('me'));
  await pass(65_000);
  // At the start and every half minute, one request each: no signal, no hammering.
  expect(s.send).toHaveBeenCalledTimes(3);
  expect(await listChatOutbox('me')).toMatchObject([{ clientId: 'm1' }]);
  expect((await listChatOutbox('me'))[0].refused).toBeUndefined();
  s.send.mockReset().mockResolvedValue({ data: { id: 'saved' }, error: null });
  await pass(120_000);
  expect(s.send).toHaveBeenCalledTimes(1);
  expect(s.send.mock.calls[0]).toMatchObject(['c1', 'Running late', 'text', undefined, 'm1', 'me']);
  expect(await listChatOutbox('me')).toEqual([]);
});

it('nothing more is sent once it is gone from the screen', async () => {
  await putChatOutbox('me', { chatId: 'c1', clientId: 'm1', body: 'Running late', createdAt: new Date().toISOString(), replyToId: null });
  s.send.mockResolvedValue(LOST);
  const { unmount } = renderHook(() => useChatOutboxFlush('me'));
  await pass(1000);
  unmount();
  await pass(120_000);
  expect(s.send).toHaveBeenCalledTimes(1);
});
