/**
 * Dec 20 feedback 219: an admin who was demoted meanwhile changes a member's
 * fee, role or a sub: the server touches 0 rows and answers no error. Every
 * member write asks for the rows back, and 0 rows is "Not saved: you’re not
 * an admin any more.", never "Saved".
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const calls: { table: string; op: string; selected: string | null }[] = [];
let answer: { data: unknown; error: unknown } = { data: [], error: null };

/** A query builder: every call chains, awaiting it answers `answer`. */
function builder(table: string, op: string) {
  const entry = { table, op, selected: null as string | null };
  calls.push(entry);
  const q: Record<string, unknown> = {};
  const chain = () => q;
  for (const m of ['eq', 'in', 'order', 'limit', 'maybeSingle', 'single']) q[m] = chain;
  q.select = (cols: string) => {
    entry.selected = cols;
    return q;
  };
  q.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) => Promise.resolve(answer).then(ok, ko);
  return q;
}

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => ({
      update: () => builder(table, 'update'),
      insert: () => builder(table, 'insert'),
      delete: () => builder(table, 'delete'),
      select: () => builder(table, 'select'),
    }),
  },
}));

import { removeBandMember, updateMemberBandDetails, updateMemberRole } from '../bands';
import { deleteDeputy, saveDeputy } from '../deputies';

const NOT_ADMIN = 'Not saved: you’re not an admin any more.';

beforeEach(() => {
  calls.length = 0;
  answer = { data: [], error: null };
});

describe('member writes: 0 rows is not saved (219)', () => {
  it('fee and instrument', async () => {
    const { error } = await updateMemberBandDetails('m1', { instrument: 'Drums', default_fee: 250 });
    expect(error?.message).toBe(NOT_ADMIN);
    expect(calls[0].selected).toBe('id');
  });

  it('role', async () => {
    const { error } = await updateMemberRole('m1', 'admin');
    expect(error?.message).toBe(NOT_ADMIN);
    expect(calls[0].selected).toBe('id');
  });

  it('remove', async () => {
    const { error } = await removeBandMember('m1');
    expect(error?.message).toBe(NOT_ADMIN);
    expect(calls[0].selected).toBe('id');
  });

  it('a sub: edit and delete', async () => {
    const saved = await saveDeputy('b1', { name: 'Sam', instrument: null, phone: null, email: null, notes: null, default_fee: null }, 'd1');
    expect((saved.error as Error | null)?.message).toBe(NOT_ADMIN);
    const deleted = await deleteDeputy('d1');
    expect((deleted.error as Error | null)?.message).toBe(NOT_ADMIN);
    expect(calls.map((c) => c.selected)).toEqual(['id', 'id']);
  });

  it('a row back is saved', async () => {
    answer = { data: [{ id: 'm1' }], error: null };
    expect((await updateMemberRole('m1', 'member')).error).toBeNull();
    expect((await updateMemberBandDetails('m1', { instrument: null, default_fee: null })).error).toBeNull();
    expect((await removeBandMember('m1')).error).toBeNull();
    expect((await deleteDeputy('d1')).error).toBeNull();
    expect((await saveDeputy('b1', { name: 'Sam', instrument: null, phone: null, email: null, notes: null, default_fee: null })).error).toBeNull();
  });
});
