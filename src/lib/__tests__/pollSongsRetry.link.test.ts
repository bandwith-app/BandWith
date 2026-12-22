/**
 * Review of PR #730 (L5): Try again links the new setlist only while the
 * rehearsal has none, so a stale page never replaces a setlist another admin set.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const calls: { method: string; args: unknown[] }[] = [];
vi.mock('@/lib/supabase', () => {
  const q: any = new Proxy({}, {
    get(_t, prop) {
      if (prop === 'then') return (res: (v: unknown) => void) => res({ data: [{ id: 'e1' }], error: null });
      return (...args: unknown[]) => { calls.push({ method: String(prop), args }); return q; };
    },
  });
  return { supabase: { from: () => q } };
});
vi.mock('@/lib/services/songs', () => ({
  createSetlist: vi.fn(async () => ({ data: { id: 'sl1' }, error: null })),
  deleteSetlist: vi.fn(async () => ({})),
}));

import { keepPollSongs, retryPollSongs, forgetPollSongs } from '../pollSongsRetry';
import { setDeviceAccount } from '@/lib/deviceAccount';

setDeviceAccount('me');

beforeEach(() => { calls.length = 0; });

describe('review L5: Try again only fills an empty setlist link', () => {
  it('the link update is guarded with setlist_id is null', async () => {
    keepPollSongs('e1', { bandId: 'b1', name: 'x', songIds: ['s1', 's2'] });
    expect(await retryPollSongs('e1')).toBeNull();
    expect(calls.some((c) => c.method === 'is' && c.args[0] === 'setlist_id' && c.args[1] === null)).toBe(true);
    forgetPollSongs('e1');
  });
});
