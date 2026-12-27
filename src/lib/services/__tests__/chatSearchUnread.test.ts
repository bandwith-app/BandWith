// @vitest-environment jsdom
/** Searching the chats: a search that got no answer says so, and looks in what this device keeps. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keptStore } from '@/lib/offline/__tests__/keptStore';
vi.mock('@/lib/offline/storage', async () => (await import('@/lib/offline/__tests__/keptStore')).storageMock());

const server = vi.hoisted(() => ({ tables: {} as Record<string, unknown[]>, fail: {} as Record<string, unknown>, rpc: [] as unknown[] }));
vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let one = false;
    const chain: any = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === 'then') {
          const error = server.fail[table] ?? server.fail.all ?? null;
          const rows = structuredClone(server.tables[table] ?? []);
          return (res: (v: unknown) => void) => res({ data: error ? null : one ? (rows[0] ?? null) : rows, error });
        }
        if (prop === 'maybeSingle' || prop === 'single') one = true;
        return chain;
      },
      apply: () => chain,
    });
    return chain;
  };
  const getUser = async () => (server.fail.all ? { data: { user: null }, error: server.fail.all } : { data: { user: { id: 'me' } }, error: null });
  return { supabase: { from, rpc: async () => (server.fail.all ? { data: null, error: server.fail.all } : { data: server.rpc, error: null }), auth: { getUser, getSession: async () => ({ data: { session: null } }) } }, isDemoMode: false, getSafeUser: getUser };
});
import { searchChatsAndMessages } from '../chats';
import { fetchBlockedIds } from '@/lib/blockedPeople';
import { __resetDeviceAccount, setDeviceAccount } from '@/lib/deviceAccount';

const NO_SIGNAL = { message: 'TypeError: Failed to fetch', code: '' };
const REFUSED = { message: 'boom', code: 'XX000' };
const person = (user_id: string, over = {}) => ({ user_id, chat_id: 'c1', cleared_at: null, ...over });
const message = (id: string, content: string, over = {}) => ({ id, chat_id: 'c1', sender_id: 'marta', content, created_at: '2026-12-20T15:00:00Z', deleted: false, sender: { id: 'marta', full_name: 'Marta C.' }, ...over });
const keep = (chats: unknown[], messages: Record<string, unknown[]>, who = 'me') => {
  keptStore.set(`bw:${who}:global:chats_list`, chats);
  for (const [id, v] of Object.entries(messages)) keptStore.set(`bw:${who}:global:kept:chat:${id}`, { v, at: Date.now() });
};
const online = (on: boolean) => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: on });
  window.dispatchEvent(new Event(on ? 'online' : 'offline'));
};

beforeEach(() => {
  keptStore.clear();
  server.tables = {};
  server.fail = {};
  server.rpc = [];
  setDeviceAccount('me');
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  online(true);
  __resetDeviceAccount();
  vi.restoreAllMocks();
});

describe('searchChatsAndMessages', () => {
  const chats = { chat_participants: [person('me')], chats: [{ id: 'c1', name: 'Velvet Static', type: 'band', created_at: '2026-11-01T00:00:00Z' }] };

  it('the messages were refused: the chats found stay, with the error', async () => {
    server.tables = chats;
    server.fail = { messages: REFUSED };
    const res = await searchChatsAndMessages('velvet');
    expect(res.error).toBeTruthy();
    // Refused is not "no signal": nothing kept stands in for it.
    expect(res.data.filter((r) => r.type === 'message')).toEqual([]);
  });

  it('no signal: finds the chat by name and the messages kept here, newest first', async () => {
    keep([{ id: 'c1', name: 'Velvet Static', type: 'band', participants: [person('me')] }, { id: 'c2', name: 'Capo talk', type: 'group', participants: [person('me')] }], {
      c1: [message('m1', 'Bring the capo'), message('m2', 'CAPO on 2', { created_at: '2026-12-21T15:00:00Z', sender_id: 'me' }), message('m3', 'Load-in at 5')],
    });
    server.fail = { all: NO_SIGNAL };
    online(false);
    const res = await searchChatsAndMessages('capo');
    expect(res.error).toBeTruthy();
    expect(res.data.map((r) => r.message_id ?? r.chat_name)).toEqual(['Capo talk', 'm2', 'm1']);
    expect(res.data[1]).toMatchObject({ chat_name: 'Velvet Static', message_sender: 'You' });
    expect(res.data[2]).toMatchObject({ message_sender: 'Marta C.', message_content: 'Bring the capo' });
  });

  it('never a deleted message, one from before I cleared the chat, a chat no longer listed, or somebody else’s', async () => {
    keep([{ id: 'c1', name: 'Velvet Static', type: 'band', participants: [person('me', { cleared_at: '2026-12-10T00:00:00Z' })] }], {
      c1: [message('gone', 'capo', { deleted: true }), message('old', 'capo', { created_at: '2026-12-01T00:00:00Z' }), message('here', 'capo')],
      left: [message('left', 'capo', { chat_id: 'left' })],
    });
    keep([{ id: 'x', name: 'Capo', type: 'band' }], { x: [message('theirs', 'capo')] }, 'someone');
    server.fail = { all: NO_SIGNAL };
    online(false);
    expect((await searchChatsAndMessages('capo')).data.map((r) => r.message_id)).toEqual(['here']);
  });

  it('never what somebody I blocked wrote, nor their direct chat, also after the app was closed', async () => {
    keep([
      { id: 'c1', name: 'Velvet Static', type: 'band', participants: [person('me'), person('marta')] },
      { id: 'dm', name: 'Capo Marta', type: 'direct', participants: [person('me'), person('marta')] },
    ], { c1: [message('hers', 'capo'), message('theirs', 'capo', { sender_id: 'dana' })], dm: [message('dm1', 'capo', { chat_id: 'dm' })] });
    // Read online once, then the app starts again with no signal: only the disk knows.
    server.rpc = [{ user_id: 'marta', full_name: 'Marta C.', avatar_url: null }];
    await fetchBlockedIds('me');
    await new Promise((r) => setTimeout(r, 0));
    setDeviceAccount('someone');
    setDeviceAccount('me');
    server.fail = { all: NO_SIGNAL };
    online(false);
    expect((await searchChatsAndMessages('capo')).data.map((r) => r.message_id ?? r.chat_id)).toEqual(['theirs']);
  });

  it('everything answered: no error', async () => {
    server.tables = { ...chats, messages: [message('m1', 'capo')] };
    const res = await searchChatsAndMessages('capo');
    expect(res.error).toBeNull();
    expect(res.data.some((r) => r.message_id === 'm1')).toBe(true);
  });
});
