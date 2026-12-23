import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Restore purchases (Dec 23): the store only says that the account has a live
 * subscription. Which band it pays for is the server's answer: a restore on the
 * same BandWith account moves nothing, and one bought on another account arrives
 * with the webhook a moment later.
 */
const h = vi.hoisted(() => ({ plans: {} as Record<string, unknown[]>, asked: [] as string[] }));
vi.mock('../supabase', () => ({
  supabase: {
    rpc: async (_fn: string, { p_band_id: id }: { p_band_id: string }) => {
      h.asked.push(id);
      const q = h.plans[id] ?? [null];
      const data = q.length > 1 ? q.shift() : q[0];
      if (data === 'hangs') await new Promise(() => {});
      return data === 'fails' ? { data: null, error: { message: 'offline' } } : { data, error: null };
    },
  },
}));
import { restoredOn } from '../restorePlan';

const row = (o: Record<string, unknown> = {}) => ({ enforced: true, plan: 'pro', source: 'apple', status: 'active', is_payer: true, is_admin: true, limits: {}, usage: {}, ...o });
const FREE = row({ plan: 'free', source: null, is_payer: false });
const mine = row;

beforeEach(() => {
  vi.useFakeTimers();
  h.plans = {};
  h.asked = [];
});
afterEach(() => vi.useRealTimers());

const answer = async (p: Promise<string | null>) => {
  let got: string | null | undefined;
  void p.then((v) => (got = v));
  await vi.advanceTimersByTimeAsync(0);
  const atOnce = got;
  await vi.advanceTimersByTimeAsync(20_000);
  return { atOnce, got };
};

describe('restoredOn', () => {
  it('this band has it: said at once', async () => {
    h.plans = { b1: [mine()] };
    expect((await answer(restoredOn('apple', 'b1', ['b1', 'b2']))).atOnce).toBe('b1');
  });

  it('it pays for another of my bands: that one, at once', async () => {
    h.plans = { b1: [FREE], b2: [mine({ plan: 'bandleader' })] };
    expect((await answer(restoredOn('apple', 'b1', ['b1', 'b2']))).atOnce).toBe('b2');
  });

  it('bought on another BandWith account: it arrives a moment later', async () => {
    h.plans = { b1: [FREE, FREE, mine()] };
    expect(await answer(restoredOn('apple', 'b1', ['b1']))).toEqual({ atOnce: undefined, got: 'b1' });
  });

  it('a band that never answers does not hold the others', async () => {
    h.plans = { b1: ['hangs'], b2: [mine()] };
    expect((await answer(restoredOn('apple', 'b1', ['b1', 'b2']))).got).toBe('b2');
  });

  it.each([
    ['nowhere', FREE],
    ['paid by someone else', mine({ is_payer: false })],
    ['paid through Google or Paddle', mine({ source: 'google' })],
    ['ended', mine({ plan: 'free' })],
    ['no answer', null],
    ['the server fails, whatever the device remembers', 'fails'],
    ['the server never answers', 'hangs'],
  ])('%s: null, after a few looks and no more', async (_n, ent) => {
    h.plans = { b1: [ent], b2: [ent] };
    expect((await answer(restoredOn('apple', 'b1', ['b1', 'b2']))).got).toBeNull();
    const n = h.asked.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(h.asked.length).toBe(n);
  });
});
