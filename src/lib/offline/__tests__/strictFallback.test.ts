// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Codex re-review 12-17 round 7 (#3, #5): the localStorage copy of a write IndexedDB refused.
// A small IndexedDB stand-in: `held` is what it stores; `abortWrites` makes every write abort.
const idb = { held: new Map<string, unknown>(), abortWrites: false, onWrite: () => {} };
function fakeIndexedDB() {
  const store = {
    get: (key: string) => {
      const req: { result?: unknown; onsuccess?: () => void; onerror?: () => void } = {};
      setTimeout(() => {
        req.result = idb.held.get(key);
        req.onsuccess?.();
      });
      return req;
    },
    put: (value: unknown, key: string) => {
      const req: { onerror?: () => void } = {};
      setTimeout(() => {
        idb.onWrite();
        if (idb.abortWrites) tx.onabort?.();
        else {
          idb.held.set(key, value);
          tx.oncomplete?.();
        }
      });
      return req;
    },
  };
  const tx: { error?: unknown; oncomplete?: () => void; onabort?: () => void; onerror?: () => void; objectStore: () => typeof store } = {
    objectStore: () => store,
  };
  const db = { objectStoreNames: { contains: () => true }, transaction: () => tx };
  return {
    open: () => {
      const req: { result?: unknown; onsuccess?: () => void } = {};
      setTimeout(() => {
        req.result = db;
        req.onsuccess?.();
      });
      return req;
    },
  };
}

describe('the localStorage copy of a refused write', () => {
  const had = Object.getOwnPropertyDescriptor(window, 'indexedDB');
  let storage: typeof import('../storage');
  beforeEach(async () => {
    idb.held.clear();
    idb.abortWrites = false;
    idb.onWrite = () => {};
    Object.defineProperty(window, 'indexedDB', { configurable: true, value: fakeIndexedDB() });
    vi.resetModules();
    storage = await import('../storage');
  });
  afterEach(() => {
    if (had) Object.defineProperty(window, 'indexedDB', had);
    else delete (window as { indexedDB?: unknown }).indexedDB;
    localStorage.clear();
  });

  it('#3 a newer copy that cannot be read: a strict read throws (never answers the older IndexedDB copy)', async () => {
    idb.held.set('k', { v: 'older' });
    localStorage.setItem('k', '{"__bwFallback":1,"v":{"v":"newer"'); // cut short
    await expect(storage.getOfflineItemStrict('k')).rejects.toThrow();
  });

  it('#3 a readable newer copy still answers first', async () => {
    idb.held.set('k', { v: 'older' });
    localStorage.setItem('k', JSON.stringify({ __bwFallback: 1, v: { v: 'newer' } }));
    expect(await storage.getOfflineItemStrict('k')).toEqual({ v: 'newer' });
  });

  it('#5 a write no longer wanted when IndexedDB refuses it: nothing goes to localStorage', async () => {
    idb.abortWrites = true;
    let wanted = true;
    // A newer write is asked for while this one is in IndexedDB's hands.
    idb.onWrite = () => {
      wanted = false;
    };
    expect(await storage.setOfflineItem('k', { v: 'older' }, () => wanted)).toBe(false);
    expect(localStorage.getItem('k')).toBeNull();
  });

  it('#5 still wanted: the refused write is kept in localStorage', async () => {
    idb.abortWrites = true;
    expect(await storage.setOfflineItem('k', { v: 'mine' }, () => true)).toBe(true);
    expect(await storage.getOfflineItemStrict('k')).toEqual({ v: 'mine' });
  });
});
