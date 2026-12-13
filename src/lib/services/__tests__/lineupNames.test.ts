import { beforeEach, describe, expect, it, vi } from 'vitest';

// 231 (privacy P3/P6): former members on past gigs are named through
// bw_lineup_names (name only); the profiles read is only for a database
// without the function.
const rpc = vi.fn();
const inFn = vi.fn();
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: (...a: unknown[]) => rpc(...a),
    from: () => ({ select: () => ({ in: (...a: unknown[]) => inFn(...a) }) }),
  },
}));

import { lineupNames } from '../lineupNames';

describe('lineupNames', () => {
  beforeEach(() => {
    rpc.mockReset();
    inFn.mockReset();
  });

  it('asks bw_lineup_names once, without duplicates, and never reads profiles', async () => {
    rpc.mockResolvedValue({ data: [{ user_id: 'u1', full_name: 'Frank Former' }, { user_id: 'u2', full_name: null }], error: null });
    const names = await lineupNames(['u1', 'u2', 'u1', '']);
    expect(rpc).toHaveBeenCalledWith('bw_lineup_names', { p_user_ids: ['u1', 'u2'] });
    expect(inFn).not.toHaveBeenCalled();
    expect([...names]).toEqual([['u1', 'Frank Former']]);
  });

  it('nobody to name: no call', async () => {
    expect((await lineupNames([])).size).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('a database before 231 (no function): the old profiles read', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202', message: 'Could not find the function' } });
    inFn.mockResolvedValue({ data: [{ id: 'u1', full_name: 'Frank Former', email: 'frank@example.invalid' }], error: null });
    const names = await lineupNames(['u1']);
    expect(inFn).toHaveBeenCalledWith('id', ['u1']);
    expect(names.get('u1')).toBe('Frank Former');
  });

  it('any other error: no names, and no fallback to profiles', async () => {
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'permission denied' } });
    const names = await lineupNames(['u1']);
    expect(names.size).toBe(0);
    expect(inFn).not.toHaveBeenCalled();
  });
});
