import { describe, it, expect, vi, beforeEach } from 'vitest';

/** #731 re-review 2, L2 and L3: only a confirmed or completed row is cancelled, or "already back on". */
const db = vi.hoisted(() => ({ status: 'confirmed' as string | null }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => {
      let patch: { status: string } | null = null;
      const tests: ((s: string) => boolean)[] = [];
      const q = {
        update: (p: { status: string }) => ((patch = p), q),
        eq: (col: string, v: string) => (col === 'status' && tests.push((s) => s === v), q),
        neq: (col: string, v: string) => (col === 'status' && tests.push((s) => s !== v), q),
        in: (col: string, v: string[]) => (col === 'status' && tests.push((s) => v.includes(s)), q),
        select: (cols: string) => {
          if (!patch) return q;
          const hit = db.status !== null && tests.every((ok) => ok(db.status!));
          if (hit) db.status = patch.status;
          void cols;
          return Promise.resolve({ data: hit ? [{ id: 'e1' }] : [], error: null });
        },
        maybeSingle: async () => ({ data: db.status === null ? null : { status: db.status }, error: null }),
      };
      return q;
    },
  },
}));

// What an admin said of its deposit is walked in moneyWalk.test.tsx; here none was said.
const read = vi.hoisted(() => ({ error: null as Error | null }));
vi.mock('../eventPrivate', () => ({ getEventPrivate: async () => ({ data: [], error: read.error }) }));

import { changeGigStatus } from '../gigStatus';

beforeEach(() => {
  db.status = 'confirmed';
});

describe('changeGigStatus', () => {
  it('its money can’t be read (no signal): not canceled, so the phone keeps it to send again', async () => {
    read.error = new Error('TypeError: Failed to fetch');
    await expect(changeGigStatus('e1', 'cancelled')).rejects.toThrow('Failed to fetch');
    read.error = null;
    expect(db.status).toBe('confirmed');
  });
  it.each(['confirmed', 'completed'])('cancels a %s gig', async (status) => {
    db.status = status;
    expect(await changeGigStatus('e1', 'cancelled')).toBe('done');
    expect(db.status).toBe('cancelled');
  });

  it.each(['quote', 'tentative', 'draft'])('cancel from a stale page: a %s row is left as it is', async (status) => {
    db.status = status;
    expect(await changeGigStatus('e1', 'cancelled')).toBe('changed');
    expect(db.status).toBe(status);
  });

  it.each(['quote', 'tentative'])('put back when the row is now %s: not "already back on"', async (status) => {
    db.status = status;
    expect(await changeGigStatus('e1', 'confirmed')).toBe('changed');
  });

  it('already that way', async () => {
    expect(await changeGigStatus('e1', 'confirmed')).toBe('already');
    db.status = 'completed';
    expect(await changeGigStatus('e1', 'confirmed')).toBe('already');
    db.status = 'cancelled';
    expect(await changeGigStatus('e1', 'cancelled')).toBe('already');
  });

  it('refused, or no such row', async () => {
    db.status = null;
    expect(await changeGigStatus('e1', 'cancelled')).toBe('refused');
  });
});
