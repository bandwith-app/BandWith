import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LAST_SYNCED_KEY, lastSyncedAt, resetLastSyncedForTests, syncedFetch, updatedWhen } from '../lastSynced';

/**
 * Offline phase 1 (owner, 12-11: "contents up to date to the last connection
 * available"): the offline bar says when this phone last heard from the band's
 * data, so what's on screen is honest about its age.
 */
const ok = (status = 200) => new Response('[]', { status });

beforeEach(() => {
  localStorage.clear();
  resetLastSyncedForTests();
});

describe('when this phone last heard from the database', () => {
  it('a read that comes back notes the time', async () => {
    const f = syncedFetch(vi.fn(async () => ok()), () => 1_000_000);
    await f('https://x.supabase.co/rest/v1/events?select=*');
    expect(lastSyncedAt()).toBe(1_000_000);
  });

  it('a failed read or an error answer does not', async () => {
    const down = syncedFetch(vi.fn(async () => { throw new TypeError('Failed to fetch'); }), () => 5);
    await expect(down('https://x.supabase.co/rest/v1/events')).rejects.toThrow();
    await syncedFetch(vi.fn(async () => ok(500)), () => 6)('https://x.supabase.co/rest/v1/events');
    expect(lastSyncedAt()).toBeNull();
  });

  it('only the database reads count (not a sign-in or a file)', async () => {
    await syncedFetch(vi.fn(async () => ok()), () => 7)('https://x.supabase.co/auth/v1/token');
    expect(lastSyncedAt()).toBeNull();
  });

  it('written at most every 30 s (no write on every request)', async () => {
    let now = 100_000;
    const f = syncedFetch(vi.fn(async () => ok()), () => now);
    await f('https://x.supabase.co/rest/v1/a');
    now += 10_000;
    await f('https://x.supabase.co/rest/v1/b');
    expect(lastSyncedAt()).toBe(100_000);
    now += 30_000;
    await f('https://x.supabase.co/rest/v1/c');
    expect(lastSyncedAt()).toBe(140_000);
  });

  it('kept across starts', () => {
    localStorage.setItem(LAST_SYNCED_KEY, '123');
    expect(lastSyncedAt()).toBe(123);
  });
});

describe('the words', () => {
  const at = (s: string) => new Date(s).getTime();
  it('today: the time alone', () => {
    expect(updatedWhen(at('2026-12-11T19:05:00'), at('2026-12-11T21:00:00'))).toMatch(/^7:05\s?PM$/);
  });
  it('yesterday', () => {
    expect(updatedWhen(at('2026-12-10T08:30:00'), at('2026-12-11T09:00:00'))).toMatch(/^yesterday 8:30\s?AM$/);
  });
  it('earlier: the date', () => {
    expect(updatedWhen(at('2026-12-02T08:30:00'), at('2026-12-11T09:00:00'))).toBe('Dec 2');
  });
});
