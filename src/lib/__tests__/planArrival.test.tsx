import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';

/**
 * Walk 12-28, N1: the app looked for the plan three times in ten seconds after a web payment, then stopped. A webhook
 * that took longer left the band on Free with the buy buttons still there: a second subscription, one tap away.
 */
const rpc = vi.hoisted(() => vi.fn());
const invoke = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase', () => ({ supabase: { rpc, functions: { invoke } }, isDemoMode: false }));
const toast = vi.hoisted(() => vi.fn());
vi.mock('@/lib/appToast', () => ({ showAppToast: toast }));

import { __forgetPaymentsInMemory, paymentElsewhere, paymentMade, usePaymentOnItsWay } from '../planArrival';
import { __resetDeviceAccount, setDeviceAccount } from '../deviceAccount';
import { __resetPlanCache, knownPlan, setPlanUser } from '../usePlan';

const FREE = { enforced: true, plan: 'free', is_admin: true, limits: {} };
const PRO = { enforced: true, plan: 'pro', source: 'paddle', status: 'active', is_payer: true, is_admin: true, limits: {}, billing: { plan: 'pro', source: 'paddle', state: 'active', renews_at: null, until: null, holds: true } };
let plan: unknown = FREE;
let mine: unknown = [];
let offer: unknown = null;
const calls = (fn: string) => rpc.mock.calls.filter((c) => c[0] === fn);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  __resetPlanCache();
  __forgetPaymentsInMemory();
  setPlanUser('u1');
  plan = FREE;
  mine = [];
  offer = null;
  toast.mockReset();
  invoke.mockReset().mockResolvedValue({ data: { proved: true }, error: null });
  rpc.mockReset().mockImplementation(async (fn: string) => {
    if (fn === 'bw_band_entitlements') return { data: plan, error: null };
    if (fn === 'bw_my_subscriptions') return { data: mine, error: null };
    if (fn === 'bw_checkout_offer') return { data: offer, error: null };
    return { data: null, error: null };
  });
});
afterEach(() => {
  // Every look still out ends here.
  setPlanUser(null);
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const hook = () => renderHook(() => usePaymentOnItsWay('b1'));

describe('planArrival: from the payment to the plan', () => {
  it('a plan that takes half a minute is found, and until then the payment is on its way', async () => {
    const h = hook();
    expect(h.result.current.payment).toBeNull();
    act(() => paymentMade('b1', 'pro'));
    await wait(20_000);
    expect(h.result.current.payment).toMatchObject({ plan: 'pro', late: false, looking: true });
    plan = PRO;
    await wait(40_000);
    expect(h.result.current.payment).toBeNull();
    expect(knownPlan('b1')?.plan).toBe('pro');
    expect(localStorage.getItem('bw-paid:u1:b1')).toBeNull();
  });

  it('the server hears of the payment, again when the first word is lost', async () => {
    rpc.mockImplementationOnce(async () => ({ data: null, error: { message: 'offline' } }));
    act(() => paymentMade('b1', 'pro'));
    await wait(5_000);
    expect(calls('bw_payment_sent').map((c) => c[1])).toEqual([{ p_band_id: 'b1', p_plan: 'pro' }, { p_band_id: 'b1', p_plan: 'pro' }]);
  });

  it('put right by hand (refunded, or nothing was paid): it stops saying it is on its way, and says nothing is on', async () => {
    act(() => paymentMade('b1', 'pro'));
    const h = hook();
    await wait(20_000);
    expect(h.result.current.payment).not.toBeNull();
    // One settled long before this payment is another one's.
    plan = { ...FREE, payment_settled_at: new Date(Date.now() - 3_600_000).toISOString() };
    await wait(30_000);
    expect(h.result.current.payment).not.toBeNull();
    plan = { ...FREE, payment_settled_at: new Date().toISOString() };
    await wait(120_000);
    expect(h.result.current.payment).toBeNull();
    expect(toast).not.toHaveBeenCalled();
  });

  it('Paddle is asked to confirm it, after the server heard; a store purchase is not', async () => {
    invoke.mockResolvedValueOnce({ data: { proved: false }, error: null });
    act(() => paymentMade('b1', 'pro', 'txn_1'));
    await wait(10_000);
    expect(invoke.mock.calls).toEqual([1, 2].map(() => ['paddle-checkout', { body: { band_id: 'b1', transaction_id: 'txn_1' } }]));
    invoke.mockClear();
    act(() => paymentMade('b2', 'pro'));
    await wait(10_000);
    expect(invoke).not.toHaveBeenCalled();
  });

  it('the app closed and opened again still waits, and looks again', async () => {
    act(() => paymentMade('b1', 'pro'));
    await wait(1_000);
    __forgetPaymentsInMemory();
    const h = hook();
    expect(h.result.current.payment).toMatchObject({ plan: 'pro' });
    plan = PRO;
    await wait(5_000);
    expect(h.result.current.payment).toBeNull();
    expect(toast).toHaveBeenCalledWith('Pro is on', 'success');
  });

  it('after ten minutes it says it is late, sells nothing still, and one more look finds it', async () => {
    const h = hook();
    act(() => paymentMade('b1', 'pro'));
    await wait(11 * 60_000);
    expect(h.result.current.payment).toMatchObject({ late: true, looking: false });
    plan = PRO;
    act(() => h.result.current.again());
    await wait(100);
    expect(h.result.current.payment).toBeNull();
  });

  it('a day later it is over: the server sells again too', async () => {
    const h = hook();
    act(() => paymentMade('b1', 'pro'));
    await wait(86_400_000 + 1);
    h.rerender();
    expect(h.result.current.payment).toBeNull();
  });

  it('Bandleader bought on a band another plan has: found on the account', async () => {
    const h = hook();
    act(() => paymentMade('b1', 'bandleader'));
    await wait(1_000);
    expect(h.result.current.payment).not.toBeNull();
    mine = [{ plan: 'bandleader', source: 'paddle', state: 'active', bands: [] }];
    await wait(10_000);
    expect(h.result.current.payment).toBeNull();
  });

  it('paid on another device or by another admin: the server says so, and says when it is over', async () => {
    offer = { ok: false, reason: 'payment_arriving', plan: 'pro' };
    const h = hook();
    act(() => paymentElsewhere('b1', 'pro'));
    await wait(1_000);
    expect(h.result.current.payment).toMatchObject({ plan: 'pro', mine: false });
    expect(calls('bw_payment_sent')).toHaveLength(0);
    expect(localStorage.getItem('bw-paid:u1:b1')).toBeNull();
    offer = { ok: false, reason: 'already_paid', plan: 'pro' };
    await wait(10_000);
    expect(h.result.current.payment).toBeNull();
  });

  it('another account on this device sees nothing of it', async () => {
    act(() => paymentMade('b1', 'pro'));
    await wait(100);
    setPlanUser('u2');
    expect(hook().result.current.payment).toBeNull();
  });
  it('the account leaves and comes back: its look stopped, its note is still there and it looks again', async () => {
    setDeviceAccount('u1');
    act(() => paymentMade('b1', 'pro'));
    await wait(100);
    act(() => {
      setDeviceAccount(null);
      setPlanUser(null);
    });
    const asked = calls('bw_band_entitlements').length;
    await wait(60_000);
    expect(calls('bw_band_entitlements')).toHaveLength(asked);
    expect(toast).not.toHaveBeenCalled();
    act(() => {
      setDeviceAccount('u1');
      setPlanUser('u1');
    });
    const h = hook();
    expect(h.result.current.payment).toMatchObject({ plan: 'pro', late: false });
    plan = PRO;
    await wait(20_000);
    expect(h.result.current.payment).toBeNull();
    __resetDeviceAccount();
  });
});
