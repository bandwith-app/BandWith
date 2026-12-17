/**
 * Codex audit 12-17 #4: the chat list followed only new messages, so a message
 * deleted for everyone stayed as the list's preview until a refresh.
 */
import { describe, expect, it, vi } from 'vitest';

const handlers = vi.hoisted(() => [] as { filter: Record<string, string>; cb: (p: unknown) => void }[]);

vi.mock('@/lib/supabase', () => {
  const channel = {
    on: (_kind: string, filter: Record<string, string>, cb: (p: unknown) => void) => {
      handlers.push({ filter, cb });
      return channel;
    },
    subscribe: () => channel,
  };
  return { supabase: { channel: () => channel, removeChannel: () => {}, from: () => ({}) } };
});

import { subscribeToNewMessages } from '@/lib/services/chats';

describe('the chat list and a message deleted for everyone', () => {
  it('hears the delete and says which chat changed', () => {
    const onDeleted = vi.fn();
    subscribeToNewMessages(() => {}, { onDeleted });
    const upd = handlers.find((h) => h.filter.event === 'UPDATE' && h.filter.table === 'messages');
    expect(upd).toBeTruthy();
    upd!.cb({ new: { id: 'm1', chat_id: 'c1', deleted: true } });
    expect(onDeleted).toHaveBeenCalledWith('m1', 'c1');
    upd!.cb({ new: { id: 'm2', chat_id: 'c1', deleted: false } });
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  it('the list refetches on it', async () => {
    const src = (await import('@/app/hooks/useData.ts?raw')).default;
    expect(src).toMatch(/subscribeToNewMessages\([\s\S]{0,500}onDeleted: \(\) => \{ fetchChats\(\); \}/);
  });
});
