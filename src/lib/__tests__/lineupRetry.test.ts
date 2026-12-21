/**
 * Dec 20 feedback 78: Try again for a lineup that did not save never puts it
 * back over a newer one (filled in by hand since, or by another admin).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const server = vi.hoisted(() => ({ rows: [] as { user_id: string; role: string | null }[], error: null as unknown }));
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: async () => ({ data: server.error ? null : server.rows, error: server.error }) }) }) },
}));

import { lineupRetry, type LineupRetry } from '@/lib/lineupRetry';

const row = (user_id: string, role: string | null = null) => ({ user_id, role });
const run = (over: Partial<LineupRetry> = {}) => {
  const write = vi.fn(async () => true);
  const after = vi.fn(async () => {});
  const done = lineupRetry({ eventId: 'e1', ours: [row('me'), row('sam', 'Sax')], before: [], write, after, ...over })();
  return { done, write, after };
};

beforeEach(() => {
  server.rows = [];
  server.error = null;
});

describe('lineupRetry', () => {
  it('nothing changed on the server: writes, then invites', async () => {
    const { done, write, after } = run();
    expect(await done).toBe(true);
    expect(write).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('a newer lineup is on the server: neither written over nor invited, and the part is over', async () => {
    server.rows = [row('me'), row('nina', 'Vocals')];
    const { done, write, after } = run();
    expect(await done).toBe(true);
    expect(write).not.toHaveBeenCalled();
    expect(after).not.toHaveBeenCalled();
  });

  it('the first write had landed after all (its answer was lost): only the invites', async () => {
    server.rows = [row('sam', 'Sax'), row('me')];
    const { done, write, after } = run();
    expect(await done).toBe(true);
    expect(write).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('an edit that changes only fees is still written', async () => {
    const same = [row('me'), row('sam', 'Sax')];
    server.rows = same;
    const { done, write } = run({ before: same });
    expect(await done).toBe(true);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('the server cannot be read: nothing is written, the part stays', async () => {
    server.error = { message: 'Failed to fetch' };
    const { done, write, after } = run();
    expect(await done).toBe(false);
    expect(write).not.toHaveBeenCalled();
    expect(after).not.toHaveBeenCalled();
  });

  it('not read when it failed: compared by who should be on it', async () => {
    server.rows = [row('me'), row('nina')];
    const newer = run({ before: null, expected: ['me'] });
    expect(await newer.done).toBe(true);
    expect(newer.write).not.toHaveBeenCalled();
    server.rows = [row('me', 'Guitar')];
    const same = run({ before: null, expected: ['me'] });
    expect(await same.done).toBe(true);
    expect(same.write).toHaveBeenCalledTimes(1);
  });
});
