/**
 * "Delete sub" / "Remove from band" whose reply was lost: the delete went
 * through, "Try again" finds 0 rows. The row is read again: gone, it was
 * deleted (on to "tell them"); still there, not an admin any more (219);
 * not readable, said, with Try again.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

type Answer = { data: unknown; error: unknown };
const db = vi.hoisted(() => ({
  row: { data: null, error: null } as Answer,
  role: { data: { role: 'admin' }, error: null } as Answer,
  asked: [] as string[],
}));

vi.mock('@/lib/supabase', () => {
  const from = (table: string) => {
    let op = 'read';
    let cols = '';
    const q: Record<string, unknown> = {};
    for (const m of ['eq', 'maybeSingle']) q[m] = () => q;
    q.delete = () => {
      op = 'delete';
      return q;
    };
    q.select = (c: string) => {
      cols = c;
      return q;
    };
    q.then = (ok: (v: Answer) => unknown, ko?: (e: unknown) => unknown) => {
      db.asked.push(`${op} ${table} ${cols}`);
      const answer = op === 'delete' ? { data: [], error: null } : cols === 'role' ? db.role : db.row;
      return Promise.resolve(answer).then(ok, ko);
    };
    return q;
  };
  return { supabase: { from, auth: { getSession: async () => ({ data: { session: { user: { id: 'me' } } } }) } } };
});

import { removeBandMember } from '../bands';
import { deleteDeputy } from '../deputies';

const NOT_ADMIN = 'Not saved: you’re not an admin anymore.';
const places = [
  { name: 'Delete sub', table: 'band_deputies', run: () => deleteDeputy('x1', 'b1'), unchecked: 'Couldn’t check if the sub was deleted.' },
  { name: 'Remove from band', table: 'band_members', run: () => removeBandMember('x1', 'b1'), unchecked: 'Couldn’t check if they were removed.' },
];
const message = async (run: () => Promise<{ error: unknown }>) => ((await run()).error as Error | null)?.message ?? null;

beforeEach(() => {
  db.row = { data: null, error: null };
  db.role = { data: { role: 'admin' }, error: null };
  db.asked = [];
});

describe.each(places)('$name: the reply was lost, Try again finds 0 rows', ({ table, run, unchecked }) => {
  it('the row is gone: deleted', async () => {
    expect(await message(run)).toBeNull();
    expect(db.asked).toContain(`read ${table} id`);
  });

  it('the row is still there: today’s message', async () => {
    db.row = { data: { id: 'x1' }, error: null };
    expect(await message(run)).toBe(NOT_ADMIN);
  });

  it('the row can’t be read again: it could not be checked', async () => {
    db.row = { data: null, error: { message: 'TypeError: Failed to fetch' } };
    expect(await message(run)).toBe(unchecked);
  });

  it('not an admin any more, so the row is just hidden: never "deleted"', async () => {
    db.role = { data: { role: 'member' }, error: null };
    expect(await message(run)).toBe(NOT_ADMIN);
  });

  it('whether they are still an admin can’t be read: it could not be checked', async () => {
    db.role = { data: null, error: { message: 'TypeError: Failed to fetch' } };
    expect(await message(run)).toBe(unchecked);
  });
});
