// @vitest-environment jsdom
/** The messages kept of a chat leave the device when the chat is no longer mine. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { keptStore } from './keptStore';
vi.mock('../storage', async () => (await import('./keptStore')).storageMock());
const server = vi.hoisted(() => ({ me: { id: 'me' } as { id: string } | null }));
vi.mock('../../supabase', () => {
  const q: any = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: server.me, error: null }) };
  return { supabase: { from: () => q } };
});
import { dropChatsNotMine } from '../chatCopies';
import { keepCopy } from '../keptCopy';
import { __resetDeviceAccount, setDeviceAccount } from '../../deviceAccount';

const T = Date.now() - 60_000;
const kept = () => [...keptStore.keys()].filter((k) => k.includes('kept:chat:')).map((k) => `${k.split(':')[1]} ${k.split(':').pop()}`).sort();
beforeEach(() => {
  keptStore.clear();
  setDeviceAccount('me');
  server.me = { id: 'me' };
  for (const c of ['c1', 'c2']) keptStore.set(`bw:me:global:kept:chat:${c}`, { v: [{ id: c }], at: T });
  keptStore.set('bw:someone:global:kept:chat:c2', { v: [], at: T });
});
afterEach(() => __resetDeviceAccount());

it('out of the list just read: its messages go, the others and another account’s stay', async () => {
  await dropChatsNotMine('me', ['c1'], T + 1);
  expect(kept()).toEqual(['me c1', 'someone c2']);
});
it('back in it later: nothing old is there, and what is kept from then on stays', async () => {
  await dropChatsNotMine('me', ['c1'], T + 1);
  await dropChatsNotMine('me', ['c1', 'c2'], T + 2);
  expect(kept()).toEqual(['me c1', 'someone c2']);
  await keepCopy('chat:c2', null, [{ id: 'new' }]);
  await dropChatsNotMine('me', ['c1', 'c2'], Date.now() + 1);
  expect(kept()).toEqual(['me c1', 'me c2', 'someone c2']);
});
it('a chat opened after the list was asked for isn’t judged by it', async () => {
  await dropChatsNotMine('me', ['c1'], T - 1);
  expect(kept()).toHaveLength(3);
});
it('no chats at all is believed only when the server knows who I am', async () => {
  server.me = null;
  await dropChatsNotMine('me', [], T + 1);
  expect(kept()).toHaveLength(3);
  server.me = { id: 'me' };
  await dropChatsNotMine('me', [], T + 1);
  expect(kept()).toEqual(['someone c2']);
});
it('somebody else is in by now: nothing goes', async () => {
  setDeviceAccount('someone');
  await dropChatsNotMine('me', [], T + 1);
  expect(kept()).toHaveLength(3);
});
