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
  // Codex rev6 of #703 #1: IndexedDB there but not opening now may still hold the queue: not read
  // as empty (written over, it would be lost). Once a write went to the marked copy, that is read.
  it('IndexedDB that will not open: the read throws, until a write went to localStorage', async () => {
    Object.defineProperty(window, 'indexedDB', { configurable: true, value: unopenable() });
    try {
      const s = await import('../storage');
      await expect(s.getOfflineItemOrThrow('bw:k')).rejects.toThrow();
      expect(await s.setOfflineItem('bw:k', [1, 2])).toBe(true);
      expect(await s.getOfflineItemOrThrow('bw:k')).toEqual([1, 2]);
    } finally {
      delete (window as any).indexedDB;
    }
  });

  it('no IndexedDB at all: read from localStorage', async () => {
    const s = await import('../storage');
    expect(await s.getOfflineItemOrThrow('bw:k2')).toBeNull();
    localStorage.setItem('bw:k2', JSON.stringify([3]));
    expect(await s.getOfflineItemOrThrow('bw:k2')).toEqual([3]);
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
