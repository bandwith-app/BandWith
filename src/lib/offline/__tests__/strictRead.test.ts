// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { getOfflineItemStrict, listOfflineKeys } from '../storage';

// Codex re-review 12-17 round 6 (#12): IndexedDB that is there but can't be reached is not "empty".
describe('strict reads never take an unreachable IndexedDB for an empty one', () => {
  const had = Object.getOwnPropertyDescriptor(window, 'indexedDB');
  afterEach(() => {
    if (had) Object.defineProperty(window, 'indexedDB', had);
    else delete (window as { indexedDB?: unknown }).indexedDB;
    localStorage.clear();
  });
  const unreachable = () =>
    Object.defineProperty(window, 'indexedDB', {
      configurable: true,
      get: () => {
        throw new Error('SecurityError');
      },
    });

  it('listing: strict throws, the ordinary listing still answers from localStorage', async () => {
    localStorage.setItem('bw:u1:b1:live_pack:e1', '{}');
    unreachable();
    await expect(listOfflineKeys('bw:u1:', { strict: true })).rejects.toThrow();
    expect(await listOfflineKeys('bw:u1:')).toEqual(['bw:u1:b1:live_pack:e1']);
  });

  it('one key: strict throws instead of answering null', async () => {
    unreachable();
    await expect(getOfflineItemStrict('bw:u1:b1:live_pack:e1')).rejects.toThrow();
  });

  it('one key: surely absent is null, present is its value', async () => {
    expect(await getOfflineItemStrict('bw:u1:b1:live_pack:e9')).toBeNull();
    localStorage.setItem('bw:u1:b1:live_pack:e9', JSON.stringify({ a: 1 }));
    expect(await getOfflineItemStrict('bw:u1:b1:live_pack:e9')).toEqual({ a: 1 });
  });
});
