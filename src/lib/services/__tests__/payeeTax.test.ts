/**
 * Plan F7: the "W-9 on file" flags (migration 213). Admins only on the
 * server; a database before 213 is "missing", never an error.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const db = vi.hoisted(() => ({ rpc: vi.fn(), select: vi.fn() }));
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: db.rpc,
    from: (table: string) => ({ select: (cols: string) => ({ eq: (col: string, v: string) => db.select(table, cols, col, v) }) }),
  },
}));

import { getW9Flags, setW9OnFile } from '../payeeTax';

beforeEach(() => {
  db.rpc.mockReset();
  db.select.mockReset();
});

describe('getW9Flags', () => {
  it('reads the band flags and keeps only the ones on file', async () => {
    db.select.mockResolvedValue({
      data: [
        { payee_kind: 'member', payee_id: 'leo', w9_on_file: true },
        { payee_kind: 'member', payee_id: 'marta', w9_on_file: false },
        { payee_kind: 'deputy', payee_id: 'd-dana', w9_on_file: true },
        { payee_kind: 'client', payee_id: 'x', w9_on_file: true },
      ],
      error: null,
    });
    const res = await getW9Flags('band-1');
    expect(db.select).toHaveBeenCalledWith('band_payee_tax', 'payee_kind, payee_id, w9_on_file', 'band_id', 'band-1');
    expect([...res.onFile].sort()).toEqual(['deputy:d-dana', 'member:leo']);
    expect(res.missing).toBe(false);
  });

  it('privacy: a member gets no rows back (RLS), so nothing is on file for them to see', async () => {
    db.select.mockResolvedValue({ data: [], error: null });
    expect((await getW9Flags('band-1')).onFile.size).toBe(0);
  });

  it('a database before 213 is missing, not an error', async () => {
    for (const error of [{ code: '42P01', message: 'relation "public.band_payee_tax" does not exist' }, { code: 'PGRST205', message: "Could not find the table 'public.band_payee_tax' in the schema cache" }]) {
      db.select.mockResolvedValue({ data: null, error });
      expect(await getW9Flags('band-1')).toEqual({ onFile: new Set(), missing: true, error: null });
    }
  });

  it('another failure is an error', async () => {
    db.select.mockResolvedValue({ data: null, error: { code: '500', message: 'boom' } });
    const res = await getW9Flags('band-1');
    expect(res.missing).toBe(false);
    expect(res.error?.message).toBe('boom');
  });
});

describe('setW9OnFile', () => {
  it('calls the function and returns the value saved', async () => {
    db.rpc.mockResolvedValue({ data: true, error: null });
    expect(await setW9OnFile('band-1', 'member', 'leo', true)).toEqual({ data: true, error: null });
    expect(db.rpc).toHaveBeenCalledWith('bw_set_w9_on_file', { p_band_id: 'band-1', p_kind: 'member', p_payee_id: 'leo', p_on: true });
  });

  it('privacy: the refusal a member gets is an error', async () => {
    db.rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'Only band admins can change the W-9 flag' } });
    const res = await setW9OnFile('band-1', 'member', 'leo', true);
    expect(res.data).toBeNull();
    expect(res.error?.message).toMatch(/Only band admins/);
  });
});
