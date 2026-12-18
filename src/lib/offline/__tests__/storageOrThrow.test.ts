// @vitest-environment jsdom
// Codex rev5 of #703 #1: a read-modify-write reads with getOfflineItemOrThrow, so a failed read
// is never taken as an empty value. A database that won't open at all (WebKit with no IndexedDB)
// is not a failed read: its writes go to localStorage, and it is read there.
import { describe, it, expect, beforeEach, vi } from 'vitest';

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
});

const unopenable = () => ({
  open: () => {
    const req: any = {};
    setTimeout(() => { req.error = new Error('no IndexedDB here'); req.onerror?.(); }, 0);
    return req;
  },
});

describe('getOfflineItemOrThrow', () => {
  it('IndexedDB that will not open: read from localStorage, written there too', async () => {
    Object.defineProperty(window, 'indexedDB', { configurable: true, value: unopenable() });
    const s = await import('../storage');
    expect(await s.getOfflineItemOrThrow('bw:k')).toBeNull();
    expect(await s.setOfflineItem('bw:k', [1, 2])).toBe(true);
    expect(await s.getOfflineItemOrThrow('bw:k')).toEqual([1, 2]);
    delete (window as any).indexedDB;
  });

  it('localStorage that throws on read: the read throws', async () => {
    const s = await import('../storage');
    const real = localStorage.getItem.bind(localStorage);
    const spy = vi.spyOn(localStorage, 'getItem').mockImplementation((k: string) => {
      if (k === 'bw:q') throw new Error('read failed');
      return real(k);
    });
    try {
      await expect(s.getOfflineItemOrThrow('bw:q')).rejects.toThrow();
      expect(await s.getOfflineItem('bw:q')).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });
});
