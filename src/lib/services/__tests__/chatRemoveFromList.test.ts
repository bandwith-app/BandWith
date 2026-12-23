/**
 * UX audit 12-15 · B-2: swiping a chat away is "Remove from my list", never
 * an erase. The other member keeps every message (theirs and mine); only my
 * own cleared_at moves, so the chat leaves my list until someone writes.
 * Erasing for everyone is one message at a time, my own only.
 *
 * A small in-memory database stands in for Supabase: the RPC behaves like
 * 175's bw_delete_chat_history (a direct chat loses every message), so a
 * client that still called it would fail here.
 */
import { describe, it, expect, vi, afterAll, beforeEach } from 'vitest';

type Row = Record<string, any>;

const db = vi.hoisted(() => ({
  user: 'me',
  messages: [] as Row[],
  participants: [] as Row[],
  rpcCalls: [] as string[],
  chats: [] as Row[],
  /** What the server says to the upsert, and to reading the chat. */
  refused: null as Row | null,
  readError: null as Row | null,
}));

vi.mock('@/lib/supabase', () => {
  const table = (name: string) => {
    const filters: ((r: Row) => boolean)[] = [];
    let op: 'select' | 'update' | 'upsert' | 'delete' = 'select';
    let patch: Row = {};
    let single = false;
    const rows = () => (name === 'messages' ? db.messages : name === 'chat_participants' ? db.participants : name === 'chats' ? db.chats : []);
    const run = () => {
      if (op === 'upsert' && db.refused) return { data: null, error: db.refused };
      if (name === 'chats' && db.readError) return { data: null, error: db.readError };
      if (op === 'upsert') {
        const r = patch;
        const hit = db.participants.find((p) => p.chat_id === r.chat_id && p.user_id === r.user_id);
        if (hit) Object.assign(hit, r);
        else db.participants.push({ ...r });
        return { data: null, error: null };
      }
      const hits = rows().filter((r) => filters.every((f) => f(r)));
      if (op === 'update') {
        hits.forEach((r) => Object.assign(r, patch));
        return { data: hits, error: null };
      }
      if (op === 'delete') {
        const keep = rows().filter((r) => !hits.includes(r));
        if (name === 'messages') db.messages = keep;
        return { data: null, error: null };
      }
      return { data: single ? hits[0] ?? null : hits.map((r) => ({ ...r })), error: null, count: hits.length };
    };
    const q: any = {
      select: () => q,
      update: (p: Row) => { op = 'update'; patch = p; return q; },
      upsert: (p: Row) => { op = 'upsert'; patch = p; return q; },
      delete: () => { op = 'delete'; return q; },
      eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q; },
      neq: (k: string, v: unknown) => { filters.push((r) => r[k] !== v); return q; },
      gt: (k: string, v: string) => { filters.push((r) => r[k] > v); return q; },
      lt: (k: string, v: string) => { filters.push((r) => r[k] < v); return q; },
      gte: (k: string, v: string) => { filters.push((r) => r[k] >= v); return q; },
      in: (k: string, v: unknown[]) => { filters.push((r) => v.includes(r[k])); return q; },
      or: () => q,
      order: () => q,
      limit: () => q,
      maybeSingle: () => { single = true; return q; },
      single: () => { single = true; return q; },
      then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(run()).then(res, rej),
    };
    return q;
  };
  const supabase = {
    from: (name: string) => table(name),
    rpc: async (fn: string, args: Row) => {
      db.rpcCalls.push(fn);
      if (fn === 'bw_delete_chat_history') db.messages = db.messages.filter((m) => m.chat_id !== args.p_chat_id);
      return { data: null, error: null };
    },
  };
  return { supabase, getSafeUser: async () => ({ data: { user: { id: db.user, email: `${db.user}@example.invalid` } } }) };
});
vi.mock('../notifications', () => ({ sendPushToUsers: vi.fn() }));

import * as chats from '../chats';
import { onChatsGone } from '@/lib/chatsGone';

const removeFromList = (id: string) => chats.removeChatFromList(id);

beforeEach(() => {
  db.user = 'me';
  db.rpcCalls = [];
  db.chats = [{ id: 'dm' }];
  db.refused = null;
  db.readError = null;
  db.messages = [
    { id: 'm1', chat_id: 'dm', sender_id: 'admin', content: 'Load-in is 5 PM', created_at: '2026-12-10T17:00:00Z', deleted: false },
    { id: 'm2', chat_id: 'dm', sender_id: 'me', content: "I'll bring the PA", created_at: '2026-12-10T17:05:00Z', deleted: false },
  ];
  db.participants = [
    { chat_id: 'dm', user_id: 'me', cleared_at: null },
    { chat_id: 'dm', user_id: 'admin', cleared_at: null },
  ];
});

describe('Remove from my list (B-2)', () => {
  it('the other member still sees every message, theirs and mine', async () => {
    const { error } = await removeFromList('dm');
    expect(error).toBeNull();

    db.user = 'admin';
    const { data } = await chats.getMessages('dm');
    expect(data?.map((m) => m.content).sort()).toEqual(["I'll bring the PA", 'Load-in is 5 PM']);
    expect(db.rpcCalls).not.toContain('bw_delete_chat_history');
  });

  it('only my own cut-off moves: the chat leaves my list until someone writes', async () => {
    await removeFromList('dm');
    const mine = db.participants.find((p) => p.user_id === 'me');
    const theirs = db.participants.find((p) => p.user_id === 'admin');
    expect(mine?.cleared_at).toEqual(expect.any(String));
    expect(theirs?.cleared_at).toBeNull();
  });
});

// Owner, Dec 23: the event was deleted, its chat could not be removed.
describe('Removing a chat the server no longer has', () => {
  const gone: unknown[] = [];
  const off = onChatsGone((g) => gone.push(g));
  beforeEach(() => { gone.length = 0; db.refused = { code: '42501', message: 'new row violates row-level security policy' }; });
  afterAll(off);

  it('is done: no error, and it leaves the list', async () => {
    db.chats = [];
    expect((await removeFromList('dm')).error).toBeNull();
    expect(gone).toEqual([{ chatIds: ['dm'] }]);
  });

  it('refused while the chat is there, or the network is down: still an error', async () => {
    expect((await removeFromList('dm')).error).toBeTruthy();
    db.chats = [];
    db.refused = { code: '', message: 'TypeError: Failed to fetch' };
    db.readError = db.refused;
    expect((await removeFromList('dm')).error).toBeTruthy();
    expect(gone).toEqual([]);
  });
});

describe('Delete one message for everyone (B-2)', () => {
  it('marks my own message deleted and drops its text', async () => {
    const { error } = await chats.deleteMessageForEveryone('m2');
    expect(error).toBeNull();
    const m2 = db.messages.find((m) => m.id === 'm2');
    expect(m2).toMatchObject({ deleted: true, content: '' });
    expect(db.messages.find((m) => m.id === 'm1')).toMatchObject({ deleted: false, content: 'Load-in is 5 PM' });
  });

  it("never touches someone else's message", async () => {
    await chats.deleteMessageForEveryone('m1');
    expect(db.messages.find((m) => m.id === 'm1')).toMatchObject({ deleted: false, content: 'Load-in is 5 PM' });
  });
});
