import { beforeEach, describe, expect, it, vi } from 'vitest';

// 242 (external review 12-13, F11): a contract's first send is checked
// BEFORE its PDF reaches the client.
const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { checkContractSend } from '../contracts';

describe('checkContractSend (242, F11)', () => {
  beforeEach(() => rpc.mockReset());

  it('asks the server about this contract', async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    expect(await checkContractSend('k1')).toEqual({ error: null });
    expect(rpc).toHaveBeenCalledWith('bw_contract_send_check', { p_contract_id: 'k1' });
  });

  it('passes the plan limit on, so nothing is shared', async () => {
    const limit = { message: 'BW_PLAN_LIMIT:client_events_month', code: 'P0001' };
    rpc.mockResolvedValue({ data: null, error: limit });
    expect(await checkContractSend('k1')).toEqual({ error: limit });
  });

  it('a server without 242 yet answers "go" (the guard at the send still holds)', async () => {
    for (const code of ['PGRST202', '42883']) {
      rpc.mockResolvedValue({ data: null, error: { message: 'missing', code } });
      expect(await checkContractSend('k1')).toEqual({ error: null });
    }
  });
});
