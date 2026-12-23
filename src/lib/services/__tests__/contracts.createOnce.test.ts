/** Dec 22: a contract saved again after a lost answer is the same contract, not a second one. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], tick: 0 }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => {
      let op: 'select' | 'insert' | 'update' = 'select';
      let body: Record<string, unknown> = {};
      const where: [string, unknown][] = [];
      const run = () => {
        if (op === 'insert') {
          if (h.rows.some((r) => r.id === body.id)) return { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "contracts_pkey"' } };
          const now = `t${++h.tick}`;
          const row = { id: `made-${h.rows.length}`, created_at: now, updated_at: now, sent_at: null, ...body };
          h.rows.push(row);
          return { data: row, error: null };
        }
        const found = h.rows.filter((r) => where.every(([k, v]) => r[k] === v));
        if (op === 'update') found.forEach((r) => Object.assign(r, body, { updated_at: `t${++h.tick}` }));
        return { data: found, error: null };
      };
      const one = async () => {
        const { data, error } = run();
        return { data: Array.isArray(data) ? data[0] ?? null : data, error };
      };
      const q: Record<string, unknown> = {
        insert: (b: Record<string, unknown>) => ((op = 'insert'), (body = b), q),
        update: (b: Record<string, unknown>) => ((op = 'update'), (body = b), q),
        select: () => q,
        eq: (k: string, v: unknown) => (where.push([k, v]), q),
        single: one,
        maybeSingle: one,
        then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok),
      };
      return q;
    },
  },
}));

import { createContract, type NewContractInput } from '../contracts';

const input = (over: Partial<NewContractInput & { id: string }> = {}) =>
  ({ id: 'device-1', bandId: 'b-1', type: 'contract', title: 'Agreement', clientName: 'Emma Parker', clientEmail: 'emma@example.com', eventName: '', eventDate: '2027-01-16', expiresOn: '', content: 'Two sets.', eventId: null, ...over }) as NewContractInput & { id: string };

beforeEach(() => {
  h.rows = [];
});

describe('createContract with an id made on the device', () => {
  it('saved twice: one contract, and the second save’s words are in it', async () => {
    await createContract(input());
    const again = await createContract(input());
    expect(again.data?.id).toBe('device-1');
    const changed = await createContract(input({ content: 'Three sets.' }));
    expect(changed.error).toBeNull();
    expect(h.rows).toHaveLength(1);
    expect(h.rows[0].content).toBe('Three sets.');
  });
  it('edited meanwhile: those words stay, these get a contract of their own', async () => {
    await createContract(input());
    Object.assign(h.rows[0], { content: 'Edited since.', updated_at: 'later' });
    const other = await createContract(input({ content: 'The old draft.' }));
    expect(other.data?.id).not.toBe('device-1');
    expect(h.rows.map((r) => r.content)).toEqual(['Edited since.', 'The old draft.']);
  });
  it('sent meanwhile: left as it went; other words get a contract of their own', async () => {
    await createContract(input());
    Object.assign(h.rows[0], { status: 'sent', sent_at: '2026-12-22T20:00:00Z' });
    expect((await createContract(input())).data?.id).toBe('device-1');
    expect(h.rows).toHaveLength(1);
    const other = await createContract(input({ content: 'Three sets.' }));
    expect(other.data?.id).not.toBe('device-1');
    expect(h.rows).toHaveLength(2);
    expect(h.rows[0]).toMatchObject({ status: 'sent', content: 'Two sets.' });
  });
});
