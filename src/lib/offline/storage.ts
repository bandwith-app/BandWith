/**
 * IndexedDB storage engine with localStorage fallback for BandWith offline data.
 */

import { isDeviceAccount } from '../deviceAccount';
import { isNoRoom, noteDeviceFull, noteIfNoRoom } from '../deviceRoom';

const DB_NAME = 'bandwith_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'keyval';

let dbPromise: Promise<IDBDatabase> | null = null;

/**
 * Pre-namespacing key of the offline mutation queue. It did not carry the
 * `bw:` prefix, so it survived logout; it is still cleared explicitly below.
 */
export const LEGACY_MUTATION_QUEUE_KEY = 'bw_offline_mutation_queue';

const isIndexedDBAvailable = (): boolean => {
  try {
    return typeof window !== 'undefined' && 'indexedDB' in window && window.indexedDB !== null;
  } catch {
    return false;
  }
};

/**
 * For a strict read or listing: IndexedDB is there but can't be reached (its
 * property throws). Not the same as a device without it: what it holds is
 * unknown, so a clean-up must not take it for "nothing there".
 */
const indexedDBUnreachable = (): boolean => {
  try {
    void (typeof window !== 'undefined' && 'indexedDB' in window && window.indexedDB);
    return false;
  } catch {
    return true;
  }
};

const getDB = (): Promise<IDBDatabase> => {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (!isIndexedDBAvailable()) {
      reject(new Error('IndexedDB not supported'));
      return;
    }

    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        reject(request.error || new Error('Failed to open IndexedDB'));
      };
    } catch (err) {
      reject(err);
    }
  });
  // A failed open is tried again next time, not kept for the whole session
  // (every write would go to the localStorage fallback).
  dbPromise.catch(() => {
    dbPromise = null;
  });

  return dbPromise;
};

/**
 * Generates an isolated cache key based on user and band scope.
 */
export const getCacheKey = (
  userId: string | null | undefined,
  bandId: string | null | undefined,
  queryKey: string
): string => {
  const u = userId || 'anonymous';
  const b = bandId || 'global';
  return `bw:${u}:${b}:${queryKey}`;
};

/**
 * Retrieve an item from IndexedDB with fallback to localStorage.
 */
export const getOfflineItem = async <T>(key: string): Promise<T | null> => {
  // A write IndexedDB refused went to localStorage marked as such: it is
  // newer than whatever IndexedDB still holds (a later IndexedDB write
  // removes it), so it answers first (Codex review 12-13 A2).
  const fallback = readFallback<T>(key);
  if (fallback.found) return fallback.value;
  if (isIndexedDBAvailable()) {
    try {
      const db = await getDB();
      return await new Promise<T | null>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const store = tx.objectStore(STORE_NAME);
          const req = store.get(key);
          req.onsuccess = () => resolve(req.result !== undefined ? req.result : null);
          req.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      });
    } catch {
      // Fall through to localStorage
    }
  }

  // Fallback to localStorage
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch (err) {
    console.warn(`[OfflineStorage] Failed to read ${key} from localStorage:`, err);
    return null;
  }
};

/**
 * getOfflineItem for a decision that must not be taken on a failed read (a
 * clean-up, an insert into an empty place): null only when the key is surely
 * absent; any read error throws.
 */
export const getOfflineItemStrict = async <T>(key: string): Promise<T | null> => {
  // A newer copy kept in localStorage that can't be read: an error (never the older IndexedDB one).
  const fallback = readFallback<T>(key, true);
  if (fallback.found) return fallback.value;
  if (indexedDBUnreachable()) throw new Error('IndexedDB not reachable');
  if (isIndexedDBAvailable()) {
    const db = await getDB();
    const found = await new Promise<T | undefined>((resolve, reject) => {
      try {
        const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get(key);
        req.onsuccess = () => resolve(req.result as T | undefined);
        req.onerror = () => reject(req.error ?? new Error('IndexedDB read failed'));
      } catch (e) {
        reject(e);
      }
    });
    if (found !== undefined) return found;
  }
  const raw = localStorage.getItem(key);
  return raw ? (JSON.parse(raw) as T) : null;
};

/**
 * The same read under its #703 name: a failed read throws instead of reading as missing, so a
 * read-modify-write never writes the rest away (Codex rev5/rev6 of #703 #1).
 */
export const getOfflineItemOrThrow = getOfflineItemStrict;

/**
 * localStorage copy of a write IndexedDB refused: `{ [FALLBACK_MARK]: 1, v }`.
 * Older builds wrote the bare value; that is still read, after IndexedDB.
 */
const FALLBACK_MARK = '__bwFallback';
type FallbackRow = { [FALLBACK_MARK]: 1; v: unknown };
const isFallbackRow = (x: unknown): x is FallbackRow =>
  !!x && typeof x === 'object' && (x as Record<string, unknown>)[FALLBACK_MARK] === 1 && 'v' in (x as object);

/** `strict`: a copy that can't be read throws (see getOfflineItemStrict). */
function readFallback<T>(key: string, strict = false): { found: boolean; value: T | null } {
  try {
    const raw = localStorage.getItem(key);
    if (!raw || !raw.includes(FALLBACK_MARK)) return { found: false, value: null };
    const parsed: unknown = JSON.parse(raw);
    return isFallbackRow(parsed) ? { found: true, value: (parsed.v ?? null) as T | null } : { found: false, value: null };
  } catch (e) {
    if (strict) throw e;
    return { found: false, value: null };
  }
}

/** Drops the marked localStorage copy once IndexedDB holds the newer value. */
function dropFallback(key: string): void {
  if (readFallback(key).found) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }
}

/**
 * May this key be written now? `bw:<account>:…` (getCacheKey) holds what the server
 * answered that account: only the account signed in on the device
 * may add to it. An answer asked for before a sign-out would put that
 * account's data back after the clean-up, and rows kept for "anonymous"
 * would be read by the next person. The changes waiting to be sent have
 * their own keys (`bw:offline_queue:<account>`…) and are never refused here.
 */
const CACHE_OWNER = /^bw:(anonymous|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):/i;
const ownerIsHere = (key: string): boolean => {
  const owner = CACHE_OWNER.exec(key)?.[1];
  return !owner || isDeviceAccount(owner === 'anonymous' ? null : owner);
};

/**
 * Save an item to IndexedDB with fallback to localStorage.
 *
 * Resolves true only once the value is stored: for IndexedDB when its
 * transaction commits (a quota error can abort it after the put itself
 * succeeded), else when localStorage took it. False: nothing was stored
 * (Codex review 12-13 A2: both failures were reported as saved, so an edit
 * made offline showed "Saved offline" and was gone).
 */
/** A write that has not committed by then counts as refused (a hung IndexedDB, e.g. iOS backgrounding). */
const WRITE_DEADLINE_MS = 8000;
/** A file (20 MB at most) on a slow phone. */
const FILE_DEADLINE_MS = 60_000;
/** localStorage holds text: a file written there would be "{}", said to be kept. */
const isFile = (v: unknown): v is ArrayBuffer => Object.prototype.toString.call(v) === '[object ArrayBuffer]';

/** Writes to one key run one after the other, so an older one never lands last (it would also drop a newer fallback copy). */
const writeChains = new Map<string, Promise<unknown>>();

/**
 * `ok`: asked right before each write starts (IndexedDB, then the
 * localStorage fallback): false, nothing is written (false returned).
 */
export const setOfflineItem = <T>(key: string, value: T, ok: () => boolean = () => true): Promise<boolean> => {
  const allowed = () => ownerIsHere(key) && ok();
  const run = (writeChains.get(key) ?? Promise.resolve()).then(() => writeOfflineItem(key, value, allowed));
  const settled = run.catch(() => {});
  writeChains.set(key, settled);
  void settled.then(() => {
    if (writeChains.get(key) === settled) writeChains.delete(key);
  });
  return run;
};

const writeOfflineItem = async <T>(key: string, value: T, ok: () => boolean): Promise<boolean> => {
  const hasIndexedDB = isIndexedDBAvailable();
  let refused: unknown;
  if (hasIndexedDB) {
    try {
      const db = await getDB();
      if (!ok()) return false;
      await new Promise<void>((resolve, reject) => {
        const deadline = setTimeout(() => reject(new Error('IndexedDB write timed out')), isFile(value) ? FILE_DEADLINE_MS : WRITE_DEADLINE_MS);
        const done = (fn: () => void) => () => {
          clearTimeout(deadline);
          fn();
        };
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          const req = store.put(value, key);
          tx.oncomplete = done(() => resolve());
          tx.onabort = done(() => reject(tx.error || new Error('IndexedDB write aborted')));
          tx.onerror = done(() => reject(tx.error || new Error('IndexedDB write failed')));
          req.onerror = done(() => reject(req.error || new Error('IndexedDB write failed')));
        } catch (err) {
          clearTimeout(deadline);
          reject(err);
        }
      });
      dropFallback(key);
      return true;
    } catch (err) {
      refused = err;
      console.warn(`[OfflineStorage] IndexedDB refused ${key}, trying localStorage:`, err);
    }
  }

  const notKept = async (err: unknown) => {
    if (isNoRoom(refused) || (!hasIndexedDB && isNoRoom(err))) noteDeviceFull();
    else await noteIfNoRoom(isFile(value) ? value.byteLength : 0);
    return false;
  };
  if (isFile(value)) return notKept(refused);

  // Fallback to localStorage: marked only when IndexedDB holds an older
  // value it would otherwise answer with; with no IndexedDB, the bare value.
  // Still wanted? (A newer write may have come while IndexedDB refused this one.)
  if (!ok()) return false;
  try {
    const row: FallbackRow | T = hasIndexedDB ? { [FALLBACK_MARK]: 1, v: value } : value;
    localStorage.setItem(key, JSON.stringify(row));
    return true;
  } catch (err) {
    console.warn(`[OfflineStorage] Failed to write ${key} to localStorage:`, err);
    return notKept(err);
  }
};

/**
 * Delete a specific item.
 */
export const removeOfflineItem = async (key: string): Promise<void> => {
  if (isIndexedDBAvailable()) {
    try {
      const db = await getDB();
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          const req = store.delete(key);
          req.onsuccess = () => resolve();
          req.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    } catch {
      // Ignore
    }
  }

  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore
  }
};

/**
 * Every cached key starting with `prefix` (IndexedDB and the localStorage
 * fallback). `strict`: IndexedDB not answering is an error, not an empty list
 * (for a clean-up that must never take "can't read" for "nothing there").
 */
export const listOfflineKeys = async (prefix: string, opts: { strict?: boolean } = {}): Promise<string[]> => {
  const keys = new Set<string>();
  if (opts.strict && indexedDBUnreachable()) throw new Error('IndexedDB not reachable');
  if (isIndexedDBAvailable()) {
    try {
      const db = await getDB();
      await new Promise<void>((resolve, reject) => {
        try {
          const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAllKeys();
          req.onsuccess = () => {
            for (const k of req.result) if (typeof k === 'string' && k.startsWith(prefix)) keys.add(k);
            resolve();
          };
          req.onerror = () => reject(new Error('IndexedDB keys not read'));
        } catch (e) {
          reject(e);
        }
      });
    } catch (e) {
      if (opts.strict) throw e;
      // Fall through to localStorage
    }
  }
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) keys.add(k);
    }
  } catch (e) {
    if (opts.strict) throw e;
  }
  return [...keys];
};

/**
 * Chat messages written on this phone and not sent yet (#291), one list per
 * account: `bw:chat_outbox:<uid>` = [{ chatId, clientId, body, createdAt,
 * replyToId?, refused? }] in localStorage. `refused` (the server's reason,
 * maybe ''): turned down, kept until Try again or Delete; still not sent.
 * #291 reads and writes it only through readChatOutbox / writeChatOutbox.
 */
export const CHAT_OUTBOX_PREFIX = 'bw:chat_outbox:';
export const chatOutboxKey = (userId: string): string => `${CHAT_OUTBOX_PREFIX}${userId}`;
/**
 * Photos and files waiting, in a list of their own: a web page still open on the version before would send
 * them as a plain text and take them out. Its sign-out keeps these keys, and the bytes' (chatFileKey).
 */
const chatFilesKey = (userId: string): string => `${CHAT_OUTBOX_PREFIX}files:${userId}`;

export interface ChatOutboxEntry {
  chatId: string;
  clientId: string;
  body: string;
  createdAt: string;
  replyToId?: string | null;
  refused?: string;
  /** A photo or a file (its bytes: chatFileKey), and where it goes. */
  file?: { path: string; name: string; size: number; mime: string };
}

/** The bytes of a file waiting in the chat outbox, until it is sent or deleted. */
const CHAT_FILE_PREFIX = `${CHAT_OUTBOX_PREFIX}file:`;
export const chatFileKey = (userId: string, clientId: string): string => `${CHAT_FILE_PREFIX}${userId}:${clientId}`;
/** False: the device has no room for it (nothing half kept is left). */
export async function keepChatFile(userId: string, clientId: string, file: Blob): Promise<boolean> {
  const key = chatFileKey(userId, clientId);
  try {
    // Without IndexedDB it would be written as text, and be no file any more.
    if (!isIndexedDBAvailable()) return false;
    const bytes = await new Response(file).arrayBuffer();
    if ((await setOfflineItem(key, bytes)) && (await readChatFile(userId, clientId))?.byteLength === bytes.byteLength) return true;
  } catch {
    // Not kept.
  }
  await removeOfflineItem(key);
  return false;
}
export async function readChatFile(userId: string, clientId: string): Promise<ArrayBuffer | null> {
  const bytes = await getOfflineItem<ArrayBuffer>(chatFileKey(userId, clientId));
  return typeof bytes?.byteLength === 'number' ? bytes : null;
}

const isChatOutboxEntry = (x: unknown): x is ChatOutboxEntry => {
  const o = x as Partial<ChatOutboxEntry> | null;
  return !!o && typeof o === 'object' && typeof o.chatId === 'string' && typeof o.clientId === 'string' && typeof o.body === 'string' && typeof o.createdAt === 'string';
};
const chatOutboxEntries = (v: unknown): ChatOutboxEntry[] => (Array.isArray(v) ? v.filter(isChatOutboxEntry) : []);

/** The account's chat outbox (extra fields kept, malformed entries skipped). Never throws. */
export function readChatOutbox(userId: string | null | undefined): ChatOutboxEntry[] {
  if (!userId) return [];
  const read = (key: string): ChatOutboxEntry[] => {
    try {
      return chatOutboxEntries(JSON.parse(localStorage.getItem(key) || '[]'));
    } catch {
      return [];
    }
  };
  const files = read(chatFilesKey(userId));
  const texts = read(chatOutboxKey(userId));
  return files.length ? [...texts, ...files].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0)) : texts;
}

/** Replaces the account's chat outbox; empty removes the key. Storage full or blocked: nothing written. */
export function writeChatOutbox(userId: string | null | undefined, entries: ChatOutboxEntry[]): void {
  if (!userId) return;
  for (const [key, list] of [[chatOutboxKey(userId), entries.filter((e) => !e.file)], [chatFilesKey(userId), entries.filter((e) => e.file)]] as const) {
    try {
      if (list.length) localStorage.setItem(key, JSON.stringify(list));
      else localStorage.removeItem(key);
    } catch {
      // Ignore
    }
  }
}

/**
 * The account's chat outbox in both stores (localStorage, then an IndexedDB
 * copy), one entry per client id. Never throws.
 */
export const readChatOutboxAll = async (userId: string | null | undefined): Promise<ChatOutboxEntry[]> => {
  const all = readChatOutbox(userId);
  if (!userId) return all;
  try {
    const ids = new Set(all.map((e) => e.clientId));
    for (const e of chatOutboxEntries(await getOfflineItem<unknown>(chatOutboxKey(userId)))) {
      if (!ids.has(e.clientId)) all.push(e);
      ids.add(e.clientId);
    }
  } catch {
    // Ignore
  }
  return all;
};

/** How many chat messages are not sent for `userId`, refused ones included (both stores). */
export const readChatOutboxCount = async (userId: string | null | undefined): Promise<number> =>
  (await readChatOutboxAll(userId)).length;

/** Deletes one message (by client id) from the account's chat outbox, in both stores. */
export const deleteChatOutboxEntry = async (userId: string | null | undefined, clientId: string): Promise<void> => {
  if (!userId) return;
  const gone = readChatOutbox(userId).find((e) => e.clientId === clientId);
  if (!gone || gone.file) await removeOfflineItem(chatFileKey(userId, clientId));
  const local = readChatOutbox(userId).filter((e) => e.clientId !== clientId);
  try {
    const copy = await getOfflineItem<unknown>(chatOutboxKey(userId));
    if (chatOutboxEntries(copy).some((e) => e.clientId === clientId)) {
      const rest = chatOutboxEntries(copy).filter((e) => e.clientId !== clientId);
      // Without IndexedDB these write localStorage: rewritten just below.
      if (rest.length) await setOfflineItem(chatOutboxKey(userId), rest);
      else await removeOfflineItem(chatOutboxKey(userId));
    }
  } catch {
    // Ignore
  }
  writeChatOutbox(userId, local);
};

/**
 * Kept per account until the person deals with them: the changes the server
 * refused (Settings › Offline & live: Stage notes and orders, rehearsal notes
 * #296), the chat messages not sent yet (#291), the gigs on hold still to be taken off the
 * calendar (quoteHoldFailed.ts) and the answers the band's admins weren't told of yet (answerNotice.ts:
 * they go at that account's next sign-in). No bulk wipe takes them,
 * sign-out included; only deleting the account erases them (accountWrites.ts).
 */
export const KEEP_ON_SIGN_OUT_PREFIXES = ['bw:live_refused:', 'bw:rehearsal_notes_rejected:', CHAT_OUTBOX_PREFIX, 'bw:quote-hold:', 'bw:untold_answers:'] as const;
export const isKeptOnSignOut = (key: string): boolean => KEEP_ON_SIGN_OUT_PREFIXES.some((p) => key.startsWith(p));

/**
 * The options a sign-out clears this device with (AuthContext; #287 passes
 * `keepPendingWrites: true`, which this file honours once #287 is in).
 */
export const SIGN_OUT_CLEAR = { keepPendingWrites: true } as const;

type ClearCall = (prefix?: string, opts?: typeof SIGN_OUT_CLEAR) => Promise<void>;
let probe: ((drop: (key: string) => boolean) => void) | null = null;

/**
 * Does a sign-out keep `key` on this device? One source of truth: it asks
 * clearOfflineCache itself, as a dry run (nothing is removed), so the
 * sign-out sheet's sentence always follows what the wipe does: refused
 * changes and chat messages always stay; queued changes stay only when
 * clearOfflineCache keeps pending writes (#287). Synchronous: the dry run
 * never spans an await, so no other wipe can run inside it. `clear`: tests.
 */
export function signOutKeeps(key: string, clear: ClearCall = clearOfflineCache as ClearCall): boolean {
  let erased = true; // not reached by the dry run: say "deleted", never promise more
  probe = (drop) => {
    erased = drop(key);
  };
  try {
    // The key as prefix: only it is looked at, and no legacy step runs first.
    void clear(key, SIGN_OUT_CLEAR).catch(() => {});
  } finally {
    probe = null;
  }
  return !erased;
}

/** Removes every cached key `drop` says yes to (IndexedDB and the localStorage fallback), never a kept one. */
export const removeOfflineItemsWhere = async (dropAny: (key: string) => boolean): Promise<void> => {
  const drop = (key: string) => !isKeptOnSignOut(key) && dropAny(key);
  // signOutKeeps' dry run: answer, touch nothing.
  if (probe) {
    const answer = probe;
    probe = null;
    answer(drop);
    return;
  }
  if (isIndexedDBAvailable()) {
    try {
      const db = await getDB();
      await new Promise<void>((resolve) => {
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          const req = store.openCursor();
          req.onsuccess = (e) => {
            const cursor = (e.target as IDBRequest<IDBCursorWithValue>).result;
            if (cursor) {
              const k = cursor.key;
              if (typeof k === 'string' && drop(k)) {
                cursor.delete();
              }
              cursor.continue();
            } else {
              resolve();
            }
          };
          req.onerror = () => resolve();
        } catch {
          resolve();
        }
      });
    } catch {
      // Ignore
    }
  }

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && drop(k)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore
  }
};

/**
 * Clear cache entries (optionally filtered by prefix, e.g. on logout).
 * With the default `bw:` prefix this also removes every per-user offline
 * mutation queue (`bw:offline_queue:<userId>`) and the legacy un-prefixed
 * queue key, so one user's unsynced edits can never replay for the next user.
 */
export const clearOfflineCache = async (
  prefix: string = 'bw:',
  opts?: {
    keepPendingWrites?: boolean;
    /** A deleted account: its own unsent changes go, never anyone else's. */
    discardPendingWritesOf?: string | null;
    /** The account signed in again already (a function: asked at each key): what is its own stays, everything else goes. */
    exceptOf?: string | null | (() => string | null | undefined);
  },
): Promise<void> => {
  if (prefix === 'bw:') {
    await removeOfflineItem(LEGACY_MUTATION_QUEUE_KEY);
  }
  const keep = opts?.keepPendingWrites === true;
  const gone = opts?.discardPendingWritesOf?.toLowerCase() ?? null;
  const asked = opts?.exceptOf;
  const isIn = (k: string) => {
    const who = (typeof asked === 'function' ? asked() : asked)?.toLowerCase();
    return !!who && k.toLowerCase().split(':').includes(who);
  };
  await removeOfflineItemsWhere(
    (k) => k.startsWith(prefix) && !isIn(k) && !(keep && isPendingWriteKey(k) && pendingWriteAccount(k) !== gone),
  );
};

/** The copies other accounts left on this device (`bw:<account>:…`) go; `me`'s stay, and what nobody sent yet. */
export const clearOtherAccounts = (me: string): Promise<void> =>
  removeOfflineItemsWhere((k) => {
    const [prefix, who] = k.toLowerCase().split(':');
    return prefix === 'bw' && ACCOUNT_ID.test(who ?? '') && who !== me.toLowerCase();
  });

/**
 * Changes still waiting to be sent, one key per account (offline gig edits,
 * rehearsal notes, Stage notes). Sign-out keeps them (audit 04 #9): they are
 * sent at that account's next sign-in, and only for it. Read caches go;
 * queues without an account (legacy, `anonymous`) go too, since the next
 * account to sign in would adopt them.
 */
export const PENDING_WRITE_PREFIXES = ['bw:offline_queue:', 'bw:rehearsal_notes_outbox:', 'bw:live_outbox:', 'bw:live_outbox:band:'] as const;
const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isPendingWriteKey = (key: string): boolean =>
  PENDING_WRITE_PREFIXES.some((p) => key.startsWith(p) && ACCOUNT_ID.test(key.slice(p.length)));
/** The account a pending-write key belongs to (lower case), or null. */
export const pendingWriteAccount = (key: string): string | null => {
  const p = PENDING_WRITE_PREFIXES.find((x) => key.startsWith(x) && ACCOUNT_ID.test(key.slice(x.length)));
  return p ? key.slice(p.length).toLowerCase() : null;
};

// ─── Cached data and the role it was read for ───────────────────────────────

/** Band id → the user's role in it ('admin' | 'member'). */
export type BandRoles = Record<string, string>;

/**
 * Cached keys a role change keeps: who the user is, which band was open, and My songs (325: theirs
 * whatever they are in a band).
 * Everything else under `bw:<userId>:` was read for one role (a member's
 * rows carry no client, price or colleagues' fees) and is dropped.
 */
export const MY_SPACE_KEY = 'my_space';
/** Which band each recording saved here is of (savedAudioBands.ts), and the bands left whose copies still have to go (leftBands.ts). */
export const SAVED_AUDIO_BANDS_KEY = 'saved_audio_bands';
export const LEFT_BANDS_KEY = 'left_bands';
/** Recordings a band replaced after lending them to a song of mine: the one saved here, and the new one (savedAudioBands.ts). */
export const REPLACED_AUDIO_KEY = 'replaced_audio';
/** The recordings saved before their bands were noted have been looked at, once (leftBands.ts). */
export const AUDIO_NOTED_KEY = 'audio_bands_noted';
const ROLE_NEUTRAL_KEYS = ['user_profile', 'selected_band_id', MY_SPACE_KEY, SAVED_AUDIO_BANDS_KEY, LEFT_BANDS_KEY, REPLACED_AUDIO_KEY, AUDIO_NOTED_KEY];

export const cachedRolesKey = (userId: string) => getCacheKey(userId, 'global', 'cache_roles');

type RolesChangedListener = (userId: string) => void;
const rolesChangedListeners = new Set<RolesChangedListener>();

/** Called after a role change dropped the cache: data on screen was read for the old role. */
export const onCachedRolesChanged = (listener: RolesChangedListener): (() => void) => {
  rolesChangedListeners.add(listener);
  return () => {
    rolesChangedListeners.delete(listener);
  };
};

/**
 * Records the roles a fresh band list gives the user, and drops the cached
 * data when it was read for other roles: a member made admin must not keep
 * member-shaped rows (no client, so an empty new contract), and an admin made
 * member must not keep the client and price on the device. Also dropped once
 * when the device has no record yet (cache written before this check).
 * Listeners hear about a real change, so the open screens fetch again.
 * Returns whether the cache was dropped.
 */
export const syncCachedRoles = async (userId: string, roles: BandRoles): Promise<boolean> => {
  const key = cachedRolesKey(userId);
  const previous = await getOfflineItem<BandRoles>(key);
  const changed = !!previous && Object.keys(roles).some((band) => band in previous && previous[band] !== roles[band]);
  const sameRecord =
    !!previous &&
    Object.keys(previous).length === Object.keys(roles).length &&
    Object.keys(roles).every((band) => previous[band] === roles[band]);
  if (previous && !changed) {
    // A band missing from the list is not a band left yet: leftBands.ts asks again before anything goes.
    if (!sameRecord) await setOfflineItem(key, roles);
    return false;
  }
  const userPrefix = `bw:${userId}:`;
  const keep = new Set(ROLE_NEUTRAL_KEYS.map((k) => getCacheKey(userId, 'global', k)));
  const mine = await getOfflineItem<string>(getCacheKey(userId, 'global', MY_SPACE_KEY)).catch(() => null);
  await removeOfflineItemsWhere((k) => k.startsWith(userPrefix) && !keep.has(k) && !(mine && k.startsWith(getCacheKey(userId, mine, ''))));
  await setOfflineItem(key, roles);
  if (changed) {
    rolesChangedListeners.forEach((listener) => {
      try {
        listener(userId);
      } catch {
        /* one listener must not stop the others */
      }
    });
  }
  return true;
};
