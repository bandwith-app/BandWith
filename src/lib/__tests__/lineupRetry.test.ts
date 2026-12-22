/**
 * Dec 20 feedback 78: Try again for a lineup that did not save never puts it
 * back over a newer one (filled in by hand since, or by another admin).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const server = vi.hoisted(() => ({ rows: [] as { user_id: string; role: string | null }[], error: null as unknown }));
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: async () => ({ data: server.error ? null : server.rows, error: server.error }) }) }) },
}));

import { setDeviceAccount } from '@/lib/deviceAccount';
import { lineupRetry, type LineupRetry } from '@/lib/lineupRetry';
import { clearUnsavedPartsForTests, keepUnsavedParts, unsavedParts } from '@/lib/unsavedEventParts';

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
  clearUnsavedPartsForTests();
  keepUnsavedParts('e1', [{ key: 'lineup', count: 1, retry: async () => false }]);
});

describe('lineupRetry', () => {
  it('nothing changed on the server: writes, then invites', async () => {
    const { done, write, after } = run();
    expect(await done).toBe(true);
    expect(write).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
  });

  // R1: it said "Saved" with nothing written and nobody invited.
  it('a newer lineup without ours: nothing written, nothing said to be saved, the card says it changed', async () => {
    server.rows = [row('me'), row('nina', 'Vocals')];
    const { done, write, after } = run();
    expect(await done).toBe(false);
    expect(write).not.toHaveBeenCalled();
    expect(after).not.toHaveBeenCalled();
    expect(unsavedParts('e1')[0]).toMatchObject({ key: 'lineup', changed: true, count: 1 });
  });

  it('everyone of ours is on it already, roles changed by someone else: over, and the invites go', async () => {
    server.rows = [row('me'), row('sam', 'Drums'), row('nina')];
    const { done, write, after } = run();
    expect(await done).toBe(true);
    expect(write).not.toHaveBeenCalled();
    expect(after).toHaveBeenCalledTimes(1);
  });

  it('someone the edit took off is still on it: not over', async () => {
    server.rows = [row('me'), row('nina'), row('lee')];
    const { done, after } = run({ before: [row('me'), row('nina')], removed: ['nina'], ours: [row('me')] });
    expect(await done).toBe(false);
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
    const newer = run({ before: null, loaded: ['me'] });
    expect(await newer.done).toBe(false);
    expect(newer.write).not.toHaveBeenCalled();
    server.rows = [row('me', 'Guitar')];
    const same = run({ before: null, loaded: ['me'] });
    expect(await same.done).toBe(true);
    expect(same.write).toHaveBeenCalledTimes(1);
  });

  // R1: a musician who had declined, swapped for another with the signal lost.
  it('not read when it failed: who was taken off, declined included, is not expected', async () => {
    server.rows = [row('me')];
    const { done, write } = run({ before: null, loaded: ['me', 'declined'], removed: ['declined'] });
    expect(await done).toBe(true);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it('its account leaves during a step: the next step is not run as whoever came in', async () => {
    setDeviceAccount('me');
    const first = run();
    setDeviceAccount('other');
    expect(await first.done).toBe(false);
    expect(first.write).not.toHaveBeenCalled();
    setDeviceAccount('me');
    const second = run({ write: async () => { setDeviceAccount('other'); return true; } });
    expect(await second.done).toBe(false);
    expect(second.after).not.toHaveBeenCalled();
  });
});
