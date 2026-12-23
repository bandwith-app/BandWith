import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { rpc } }));

const load = async () => {
  vi.resetModules();
  return import('@/lib/blockedPeople');
};
const list = (...ids: string[]) => ({ data: ids.map((id) => ({ user_id: id, full_name: 'Jonah P.', avatar_url: null })), error: null });

beforeEach(() => {
  rpc.mockReset();
});

describe('who I blocked', () => {
  it('a failed read keeps what was known, and never breaks the chat list', async () => {
    const m = await load();
    rpc.mockResolvedValueOnce(list('u1'));
    expect([...(await m.fetchBlockedIds('me'))]).toEqual(['u1']);
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'bw_my_blocks' } });
    expect([...(await m.fetchBlockedIds('me'))]).toEqual(['u1']);
  });

  it('another account on this phone starts from nobody', async () => {
    const m = await load();
    rpc.mockResolvedValueOnce(list('u1'));
    await m.fetchBlockedIds('me');
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } });
    expect((await m.fetchBlockedIds('other')).size).toBe(0);
  });

  it('a list asked before a block does not undo it', async () => {
    const m = await load();
    let answer: (v: unknown) => void = () => {};
    rpc.mockImplementationOnce(() => new Promise((r) => { answer = r; }));
    const reading = m.fetchBlockedIds('me');
    rpc.mockResolvedValueOnce({ data: null, error: null });
    await m.blockPerson('me', 'u2');
    answer(list());
    expect([...(await reading)]).toEqual(['u2']);
  });

  it('two reads at once: the older one never answers "nobody"', async () => {
    const m = await load();
    const answers: Array<(v: unknown) => void> = [];
    rpc.mockImplementation(() => new Promise((r) => { answers.push(r); }));
    const first = m.fetchBlockedIds('me');
    const second = m.fetchBlockedIds('me');
    answers[0](list('u1'));
    expect([...(await first)]).toEqual(['u1']);
    answers[1](list('u1'));
    expect([...(await second)]).toEqual(['u1']);
  });

  it('screens follow a block and an unblock, and the lists are told', async () => {
    const m = await load();
    const told = vi.fn();
    window.addEventListener(m.BLOCKS_CHANGED, told);
    rpc.mockResolvedValue({ data: null, error: null });
    const { result } = renderHook(() => m.useBlockedIds('me'));
    expect(result.current.has('u1')).toBe(false);
    await act(() => m.blockPerson('me', 'u1'));
    expect(rpc).toHaveBeenLastCalledWith('bw_block_user', { p_user: 'u1', p_from: null, p_band_id: null, p_chat_id: null });
    expect(result.current.has('u1')).toBe(true);
    await act(() => m.unblockPerson('me', 'u1'));
    expect(result.current.has('u1')).toBe(false);
    expect(told).toHaveBeenCalledTimes(2);
    window.removeEventListener(m.BLOCKS_CHANGED, told);
  });

  it('a refused block changes nothing', async () => {
    const m = await load();
    rpc.mockResolvedValue({ data: null, error: { message: 'no' } });
    await expect(m.blockPerson('me', 'u1')).rejects.toBeTruthy();
    expect(renderHook(() => m.useBlockedIds('me')).result.current.size).toBe(0);
  });
});
