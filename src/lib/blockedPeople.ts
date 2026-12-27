import { useSyncExternalStore } from 'react';
import { isDeviceAccount, onDeviceAccountChange } from '@/lib/deviceAccount';
import { keepCopy, readCopy } from '@/lib/offline/keptCopy';
import type { BlockFrom } from '@/lib/moderation';
import { supabase } from '@/lib/supabase';

/**
 * Who I blocked (314). The server keeps their chat messages and notices from
 * me by itself, whatever the app; this is only for what the screens say and
 * leave out (their direct chat, Block or Unblock).
 */
export interface BlockedPerson {
  id: string;
  /** Null: no name, or one that is an email address. */
  name: string | null;
  avatarUrl: string | null;
}

/** Fired when I block or unblock somebody: the chats and the inbox are read again. */
export const BLOCKS_CHANGED = 'bw:blocks-changed';

const NONE: ReadonlySet<string> = new Set();
let owner: string | null = null;
let ids: ReadonlySet<string> = NONE;
/** Whose `ids` are known: from the server, or from this device's copy. */
let known: string | null = null;
let turn = 0;
const listeners = new Set<() => void>();

const same = (a: ReadonlySet<string>, b: ReadonlySet<string>) => a.size === b.size && [...a].every((x) => b.has(x));
const set = (uid: string, next: ReadonlySet<string>) => {
  owner = uid;
  if (same(ids, next)) return;
  ids = next;
  listeners.forEach((l) => l());
};

// Another account on this phone starts from nobody.
onDeviceAccountChange((next) => {
  if (next === owner) return;
  turn++;
  owner = known = null;
  ids = NONE;
  listeners.forEach((l) => l());
});

/** Known with no signal too, also after the app was closed. */
const keepIds = (uid: string) => {
  if (known === uid && isDeviceAccount(uid)) void keepCopy('blocked', null, [...ids]);
};
/** Who I blocked, without asking the server: as known now, or as kept on this device. */
export async function blockedIdsHere(uid: string): Promise<ReadonlySet<string>> {
  if (known !== uid && isDeviceAccount(uid)) {
    const mine = turn;
    const kept = await readCopy<string[]>('blocked', null);
    if (mine === turn && known !== uid && kept && isDeviceAccount(uid)) {
      known = uid;
      set(uid, new Set(kept.value));
    }
  }
  return knownBlockedIds(uid);
}

/** The list, newest first; throws when it can't be read. */
export async function getBlockedPeople(): Promise<BlockedPerson[]> {
  const { data, error } = await supabase.rpc('bw_my_blocks');
  if (error) throw error;
  return ((data ?? []) as Array<{ user_id: string; full_name: string | null; avatar_url: string | null }>).map((r) => ({
    id: r.user_id,
    name: r.full_name,
    avatarUrl: r.avatar_url,
  }));
}

/** Read again for the chat list. No answer: what was known for this account. Never throws. */
export async function fetchBlockedIds(uid: string): Promise<ReadonlySet<string>> {
  if (owner !== uid) {
    turn++;
    set(uid, NONE);
  }
  const mine = turn;
  try {
    const next = new Set((await getBlockedPeople()).map((p) => p.id));
    // A block made, or another account in, while this was asked: that wins. Two
    // reads at once are both an answer (the older one never says "nobody").
    if (mine === turn && owner === uid) {
      known = uid;
      set(uid, next);
      keepIds(uid);
    }
  } catch {
    // Offline, or a database from before 314.
    await blockedIdsHere(uid);
  }
  return owner === uid ? ids : NONE;
}

const change = (uid: string, person: string, on: boolean) => {
  turn++;
  const next = new Set(owner === uid ? ids : NONE);
  if (on) next.add(person);
  else next.delete(person);
  set(uid, next);
  keepIds(uid);
  window.dispatchEvent(new CustomEvent(BLOCKS_CHANGED));
};

/** The server also tells us about it, once a day for the same person (314). */
export async function blockPerson(uid: string, person: string, where?: BlockFrom): Promise<void> {
  const { error } = await supabase.rpc('bw_block_user', {
    p_user: person,
    p_from: where?.from ?? null,
    p_band_id: where?.from === 'card' ? where.bandId : null,
    p_chat_id: where?.from === 'chat' ? where.chatId : null,
  });
  if (error) throw error;
  change(uid, person, true);
}

export async function unblockPerson(uid: string, person: string): Promise<void> {
  const { error } = await supabase.rpc('bw_unblock_user', { p_user: person });
  if (error) throw error;
  change(uid, person, false);
}

/** Who I blocked, as known now (no request). */
export const knownBlockedIds = (uid: string | null | undefined): ReadonlySet<string> => (uid && owner === uid ? ids : NONE);

/**
 * The chat list without who I blocked, for the copy already on the phone:
 * their direct chat goes, and so do their last message and the one unread it
 * was (the others' stay counted). The server's own list says the rest (314 keeps their messages out
 * of its counts).
 */
export function withoutBlocked<C extends {
  type: string;
  unread_count: number;
  last_message?: { sender_id?: string | null } | null;
  participants?: ReadonlyArray<{ user_id: string }>;
}>(chats: C[], uid: string | null | undefined, blocked: ReadonlySet<string> = knownBlockedIds(uid)): C[] {
  if (blocked.size === 0) return chats;
  return chats
    .filter((c) => c.type !== 'direct' || !(c.participants ?? []).some((p) => p.user_id !== uid && blocked.has(p.user_id)))
    .map((c) => (c.last_message?.sender_id && blocked.has(c.last_message.sender_id) ? { ...c, last_message: undefined, unread_count: Math.max(0, c.unread_count - 1) } : c));
}

/** Blocked together with a report: the server did it, the app follows. */
export const notePersonBlocked = (uid: string, person: string) => change(uid, person, true);

export function useBlockedIds(uid: string | null | undefined): ReadonlySet<string> {
  const all = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => ids,
    () => NONE,
  );
  return uid && owner === uid ? all : NONE;
}
