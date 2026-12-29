import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock('@/lib/appResume', () => ({ onAppResume: () => () => {} }));

import { __resetPlanCache, fetchBandPlan, forgetPlans, invalidatePlan, knownPlan, setPlanUser } from '../usePlan';

describe('usePlan: fetching the band plan', () => {
  beforeEach(() => {
    __resetPlanCache();
    localStorage.clear();
    rpc.mockReset();
    setPlanUser('u1');
  });

  it('asks bw_band_entitlements once, then serves it from memory', async () => {
    rpc.mockResolvedValue({ data: { enforced: false, plan: 'free', limits: {} }, error: null });
    const a = await fetchBandPlan('b1');
    const b = await fetchBandPlan('b1');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('bw_band_entitlements', { p_band_id: 'b1' });
    expect(a?.plan).toBe('free');
    expect(b).toBe(a);
  });

  it('keeps the last answer on the device (offline next launch)', async () => {
    rpc.mockResolvedValue({ data: { enforced: true, plan: 'pro', limits: { deputies: null } }, error: null });
    await fetchBandPlan('b1');
    __resetPlanCache();
    expect(knownPlan('b1')?.plan).toBe('pro');
    rpc.mockResolvedValue({ data: null, error: { message: 'offline' } });
    expect((await fetchBandPlan('b1'))?.plan).toBe('pro');
  });

  it('the copy on the device keeps every field, the start day too', async () => {
    rpc.mockResolvedValue({ data: { enforced: false, plan: 'free', is_admin: true, limits: {}, notice: { date: '2027-01-01' }, starts_on: '2027-01-01' }, error: null });
    const fresh = await fetchBandPlan('b1');
    expect(fresh?.startsOn).toBe('2027-01-01');
    __resetPlanCache();
    expect(knownPlan('b1')).toEqual(fresh);
  });

  it('after a limit refusal it asks again at once', async () => {
    rpc.mockResolvedValue({ data: { enforced: true, plan: 'free', limits: {} }, error: null });
    await fetchBandPlan('b1');
    rpc.mockResolvedValue({ data: { enforced: true, plan: 'pro', limits: {} }, error: null });
    expect((await invalidatePlan('b1'))?.plan).toBe('pro');
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  /**
   * Walk 12-28, N1: the forced read right after a payment joined the one already running, asked before the
   * payment: the band stayed on Free with the buy buttons for ten minutes.
   */
  it('asked again after a payment while an older question is still out: the newer answer counts, whichever comes last', async () => {
    const answers: ((plan: string) => void)[] = [];
    rpc.mockImplementation(() => new Promise((r) => answers.push((plan) => r({ data: { enforced: true, plan, limits: {} }, error: null }))));
    const before = fetchBandPlan('b1');
    const after = invalidatePlan('b1');
    expect(rpc).toHaveBeenCalledTimes(2);
    answers[1]('pro');
    expect((await after)?.plan).toBe('pro');
    answers[0]('free');
    expect((await before)?.plan).toBe('pro');
    expect(knownPlan('b1')?.plan).toBe('pro');
    // Both are over: the next question starts from the answer that counts.
    expect((await fetchBandPlan('b1'))?.plan).toBe('pro');
    expect(rpc).toHaveBeenCalledTimes(2);
  });

  it('who pays and where their subscription stands is kept on the device too (347)', async () => {
    const billing = { plan: 'pro', source: 'paddle', state: 'cancelled', until: '2027-01-20T12:00:00Z', renews_at: null, holds: true };
    rpc.mockResolvedValue({ data: { enforced: true, plan: 'pro', is_payer: true, limits: {}, billing }, error: null });
    const fresh = await fetchBandPlan('b1');
    expect(fresh?.billing).toEqual({ plan: 'pro', source: 'paddle', state: 'cancelled', until: '2027-01-20T12:00:00Z', renewsAt: null, holds: true });
    __resetPlanCache();
    expect(knownPlan('b1')).toEqual(fresh);
  });

  it('not a member (NULL): nothing known', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    expect(await fetchBandPlan('b2')).toBeNull();
  });
});

/**
 * Codex review F17 (12-13): the plan cache was keyed by band only, so the
 * next person signing in on the same device saw the previous one's plan
 * details (admin, payer, source) until the next answer. Keyed by account
 * too, and gone at sign-out.
 */
describe('usePlan: one account’s plan never shows to the next', () => {
  beforeEach(() => {
    __resetPlanCache();
    localStorage.clear();
    rpc.mockReset();
  });

  it('another account on the device sees nothing of the first one’s answer', async () => {
    setPlanUser('admin-1');
    rpc.mockResolvedValue({ data: { enforced: true, plan: 'pro', is_admin: true, is_payer: true, source: 'paddle', limits: {} }, error: null });
    await fetchBandPlan('b1');
    expect(knownPlan('b1')?.isPayer).toBe(true);
    setPlanUser('member-2');
    expect(knownPlan('b1')).toBeNull();
  });

  it('an answer that arrives after the account changed is dropped', async () => {
    setPlanUser('admin-1');
    let answer: (v: unknown) => void = () => {};
    rpc.mockReturnValue(new Promise((r) => (answer = r)));
    const p = fetchBandPlan('b1');
    setPlanUser('member-2');
    answer({ data: { enforced: true, plan: 'pro', is_admin: true, is_payer: true, limits: {} }, error: null });
    await p;
    expect(knownPlan('b1')).toBeNull();
  });

  it('sign-out forgets every stored plan, the older band-only keys too', async () => {
    localStorage.setItem('bw-plan:b9', JSON.stringify({ enforced: true, plan: 'pro', is_payer: true }));
    setPlanUser('admin-1');
    expect(localStorage.getItem('bw-plan:b9')).toBeNull();
    rpc.mockResolvedValue({ data: { enforced: true, plan: 'pro', is_payer: true, limits: {} }, error: null });
    await fetchBandPlan('b1');
    forgetPlans();
    expect(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k) => k?.startsWith('bw-plan:'))).toEqual([]);
    expect(knownPlan('b1')).toBeNull();
  });

  it('after sign-out nothing is asked for; the next account is asked at once', async () => {
    rpc.mockResolvedValue({ data: { enforced: true, plan: 'pro', limits: {} }, error: null });
    forgetPlans();
    expect(await fetchBandPlan('b1')).toBeNull();
    expect(await invalidatePlan('b1')).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
    setPlanUser('u2');
    expect((await fetchBandPlan('b1'))?.plan).toBe('pro');
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it('the same account keeps its last answer for the next launch (offline)', async () => {
    setPlanUser('admin-1');
    rpc.mockResolvedValue({ data: { enforced: true, plan: 'pro', limits: {} }, error: null });
    await fetchBandPlan('b1');
    __resetPlanCache();
    setPlanUser('admin-1');
    expect(knownPlan('b1')?.plan).toBe('pro');
  });
});

describe('usePlan: AuthContext names the account and forgets the plans', () => {
  it('sets the account at start and on every session change, forgets at sign-out', async () => {
    const NODE_FS = 'node:fs';
    const { readFileSync } = (await import(/* @vite-ignore */ NODE_FS)) as { readFileSync: (p: string, e: 'utf8') => string };
    const { process } = globalThis as unknown as { process: { cwd(): string } };
    const src = readFileSync(`${process.cwd()}/src/lib/AuthContext.tsx`, 'utf8');
    expect(src).toMatch(/setPlanUser\(session\.user\.id\)/);
    expect(src).toMatch(/if \(event === 'SIGNED_OUT'\) forgetPlans\(\);\s*else setPlanUser\(session\?\.user\?\.id\)/);
    expect(src).toMatch(/clearStageCache\(\);\s*forgetPlans\(\);/);
  });
});
