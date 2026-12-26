// @vitest-environment jsdom
// Codex review 12-13 A2: a storage write that failed was reported as saved,
// so an edit made offline showed "Saved offline" and was gone. IndexedDB is
// modelled by hand (jsdom has none).
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('@/lib/services/events', () => ({ createEvent: vi.fn(), updateEvent: vi.fn(), deleteEvent: vi.fn(), createPersonalGig: vi.fn(), updatePersonalGig: vi.fn() }));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }) } } }));

type PutMode = 'ok' | 'abortAtCommit' | 'putError';

/** A minimal IndexedDB: `committed` holds what a completed transaction wrote. */
function fakeIndexedDB(committed: Map<string, unknown>, mode: () => PutMode) {
  const fakeDb = {
    objectStoreNames: { contains: () => true },
    transaction: () => {
      const tx: any = { oncomplete: null, onabort: null, onerror: null, error: null };
      tx.objectStore = () => ({
        put: (v: unknown, k: string) => {
          const req: any = {};
          const m = mode();
          setTimeout(() => {
            if (m === 'putError') {
              req.error = new DOMException('full', 'QuotaExceededError');
              req.onerror?.();
              tx.error = req.error;
              tx.onabort?.();
              return;
            }
            req.onsuccess?.();
            setTimeout(() => {
              if (m === 'abortAtCommit') {
                tx.error = new DOMException('full', 'QuotaExceededError');
                tx.onabort?.();
              } else {
                committed.set(k, v);
                tx.oncomplete?.();
              }
            }, 0);
          }, 0);
          return req;
        },
        get: (k: string) => {
          const req: any = {};
          setTimeout(() => {
            req.result = committed.get(k);
            req.onsuccess?.();
          }, 0);
          return req;
        },
        delete: (k: string) => {
          const req: any = {};
          setTimeout(() => {
            committed.delete(k);
            req.onsuccess?.();
          }, 0);
          return req;
        },
      });
      return tx;
    },
  };
  (window as any).indexedDB = {
    open: () => {
      const r: any = {};
      setTimeout(() => {
        r.result = fakeDb;
        r.onsuccess?.();
      }, 0);
      return r;
    },
  };
}

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
  vi.restoreAllMocks();
  delete (window as any).indexedDB;
});

describe('setOfflineItem tells the truth', () => {
  it('no IndexedDB, localStorage full: false, and enqueueMutation refuses (no "Saved offline")', async () => {
    const q = await import('@/lib/offline/syncQueue');
    q.setOfflineQueueUser('u1');
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const storage = await import('@/lib/offline/storage');
    expect(await storage.setOfflineItem('k', [1])).toBe(false);
    await expect(q.enqueueMutation('update_event', { eventId: 'e1', updates: { venue_name: 'New' } })).rejects.toThrow(q.OFFLINE_SAVE_FAILED);
  });

  it('IndexedDB put succeeds, the transaction then aborts (quota at commit): not saved there, kept in localStorage', async () => {
    const committed = new Map<string, unknown>();
    fakeIndexedDB(committed, () => 'abortAtCommit');
    const storage = await import('@/lib/offline/storage');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await storage.setOfflineItem('bw:offline_queue:u1', [{ id: 'm1' }])).toBe(true);
    expect(committed.has('bw:offline_queue:u1')).toBe(false);
    expect(await storage.getOfflineItem('bw:offline_queue:u1')).toEqual([{ id: 'm1' }]);
  });

  it('IndexedDB refuses, localStorage takes it: the next read answers with the new value, not the old IndexedDB one', async () => {
    const committed = new Map<string, unknown>([['k', ['old']]]);
    let mode: PutMode = 'putError';
    fakeIndexedDB(committed, () => mode);
    const storage = await import('@/lib/offline/storage');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await storage.setOfflineItem('k', ['old', 'new'])).toBe(true);
    expect(await storage.getOfflineItem('k')).toEqual(['old', 'new']);
    // IndexedDB works again: it takes the next write and the fallback copy goes.
    mode = 'ok';
    expect(await storage.setOfflineItem('k', ['newest'])).toBe(true);
    expect(localStorage.getItem('k')).toBeNull();
    expect(await storage.getOfflineItem('k')).toEqual(['newest']);
  });

  // Written as text, a file is "{}": it was said to be kept, and on stage it was nothing (12-26).
  it('a file IndexedDB has no room for: false, nothing left in its place, and the device is said to be full', async () => {
    fakeIndexedDB(new Map(), () => 'abortAtCommit');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const storage = await import('@/lib/offline/storage');
    const { deviceFullSince } = await import('@/lib/deviceRoom');
    const from = Date.now();
    expect(deviceFullSince(from)).toBe(false);
    expect(await storage.setOfflineItem('f', new ArrayBuffer(20 * 1024 * 1024))).toBe(false);
    expect(localStorage.getItem('f')).toBeNull();
    expect(await storage.getOfflineItem('f')).toBeNull();
    expect(deviceFullSince(from)).toBe(true);
  });

  it('something small that found its place in localStorage: nothing is said', async () => {
    fakeIndexedDB(new Map(), () => 'abortAtCommit');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const storage = await import('@/lib/offline/storage');
    const { deviceFullSince } = await import('@/lib/deviceRoom');
    const from = Date.now();
    expect(await storage.setOfflineItem('k', [1])).toBe(true);
    expect(deviceFullSince(from)).toBe(false);
  });

  it('both refuse: false', async () => {
    fakeIndexedDB(new Map(), () => 'abortAtCommit');
    const storage = await import('@/lib/offline/storage');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(window.localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(await storage.setOfflineItem('k', [1])).toBe(false);
  });

  it('IndexedDB fine: true, and a value an older build left bare in localStorage does not shadow it', async () => {
    const committed = new Map<string, unknown>();
    fakeIndexedDB(committed, () => 'ok');
    localStorage.setItem('k', JSON.stringify(['bare']));
    const storage = await import('@/lib/offline/storage');
    expect(await storage.setOfflineItem('k', ['idb'])).toBe(true);
    expect(await storage.getOfflineItem('k')).toEqual(['idb']);
  });
});

describe('write order and hung writes', () => {
  it('two writes to one key land in order: the newer value wins, also when IndexedDB refused it', async () => {
    const committed = new Map<string, unknown>();
    const modes: PutMode[] = ['ok', 'putError'];
    fakeIndexedDB(committed, () => modes.shift() ?? 'ok');
    const storage = await import('@/lib/offline/storage');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const a = storage.setOfflineItem('k', ['A']);
    const b = storage.setOfflineItem('k', ['B']);
    expect(await Promise.all([a, b])).toEqual([true, true]);
    expect(await storage.getOfflineItem('k')).toEqual(['B']);
  });

  it('an IndexedDB write that never commits counts as refused after the deadline: localStorage keeps it', async () => {
    const fakeDb = {
      objectStoreNames: { contains: () => true },
      transaction: () => ({ objectStore: () => ({ put: () => ({}), get: () => { const r: any = {}; setTimeout(() => r.onsuccess?.(), 0); return r; } }) }),
    };
    (window as any).indexedDB = { open: () => { const r: any = {}; setTimeout(() => { r.result = fakeDb; r.onsuccess?.(); }, 0); return r; } };
    const storage = await import('@/lib/offline/storage');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const p = storage.setOfflineItem('k', ['late']);
      await vi.advanceTimersByTimeAsync(8100);
      expect(await p).toBe(true);
    } finally {
      vi.useRealTimers();
    }
    expect(await storage.getOfflineItem('k')).toEqual(['late']);
  });

  it('a failed IndexedDB open is tried again on the next write', async () => {
    let opens = 0;
    const committed = new Map<string, unknown>();
    fakeIndexedDB(committed, () => 'ok');
    const working = (window as any).indexedDB.open;
    (window as any).indexedDB = {
      open: () => {
        opens++;
        if (opens === 1) { const r: any = {}; setTimeout(() => r.onerror?.(), 0); return r; }
        return working();
      },
    };
    const storage = await import('@/lib/offline/storage');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await storage.setOfflineItem('k', [1]);
    await storage.setOfflineItem('k', [2]);
    expect(committed.get('k')).toEqual([2]);
  });
});

describe('the queue never loses what it could not store', () => {
  it('the anonymous queue is adopted only once the account queue holds it', async () => {
    localStorage.setItem('bw:offline_queue:anonymous', JSON.stringify([{ id: 'a1', type: 'update_event', timestamp: 1, payload: { eventId: 'e1', updates: {} }, retryCount: 0 }]));
    const real = window.localStorage.setItem.bind(window.localStorage);
    vi.spyOn(window.localStorage, 'setItem').mockImplementation((k: string, v: string) => {
      if (k === 'bw:offline_queue:u1') throw new DOMException('full', 'QuotaExceededError');
      real(k, v);
    });
    const q = await import('@/lib/offline/syncQueue');
    q.setOfflineQueueUser('u1');
    await q.getPendingMutations();
    expect(JSON.parse(localStorage.getItem('bw:offline_queue:anonymous') || 'null')).toHaveLength(1);
  });
});
