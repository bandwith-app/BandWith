import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/**
 * Walk 12-28 (G2, G3, G5, G6, G10, N1): who pays always sees where they stand and has a way to manage it, whatever
 * their role and device, and is never offered a second subscription while one is on its way or its card is refused.
 */
const h = vi.hoisted(() => ({
  platform: 'web',
  ent: {} as Record<string, unknown>,
  offers: {} as Record<string, string | null>,
  subs: [] as unknown[],
  founder: null as unknown,
  leader: null as unknown,
  openExternal: vi.fn(async (_url: string) => {}),
  openStoreManage: vi.fn(async (_s: string) => 'page' as const),
  invoke: vi.fn(async (_fn: string, _o: unknown) => ({ data: { url: 'https://portal.example/session' }, error: null }) as unknown),
}));
vi.mock('@capacitor/core', async (orig) => ({
  ...(await orig<typeof import('@capacitor/core')>()),
  Capacitor: { getPlatform: () => h.platform, isNativePlatform: () => h.platform !== 'web' },
}));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: 'me' } } }) },
    functions: { invoke: h.invoke },
    rpc: async (fn: string, args?: { p_plan?: string }) => {
      if (fn === 'bw_band_entitlements') return { data: h.ent, error: null };
      if (fn === 'bw_my_subscriptions') return { data: h.subs, error: null };
      if (fn === 'bw_founder_status') return { data: h.founder, error: null };
      if (fn === 'bw_bandleader_offer') return { data: h.leader, error: null };
      if (fn === 'bw_checkout_offer') {
        const reason = h.offers[args!.p_plan!] ?? null;
        return { data: { ok: reason === null, reason, plan: args!.p_plan, offering: 'standard', sandbox: false }, error: null };
      }
      return { data: null, error: null };
    },
  },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Velvet Static' }, bands: [{ id: 'b1', name: 'Velvet Static' }] }) }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: h.openExternal }));
vi.mock('@/lib/storeManage', () => ({ openStoreManage: h.openStoreManage }));
vi.mock('@/app/components/legal/LegalSheet', () => ({ LegalSheet: () => null }));

import { PlanSection } from '../PlanSection';
import { __forgetPaymentsInMemory, paymentMade } from '@/lib/planArrival';
import { __resetPlanCache, invalidatePlan, setPlanUser } from '@/lib/usePlan';

const billing = (over: Record<string, unknown> = {}) => ({ plan: 'pro', source: 'paddle', state: 'active', until: null, renews_at: '2027-01-30T12:00:00Z', holds: true, ...over });
const paid = (b: Record<string, unknown>, over: Record<string, unknown> = {}) => {
  const own = billing(b);
  h.ent = { enforced: true, plan: own.plan, source: own.source, status: 'active', is_payer: true, is_admin: true, checkout: true, limits: {}, usage: {}, billing: own, ...over };
  h.offers = { pro: 'already_paid', bandleader: null };
};
const show = async () => {
  render(<PlanSection />);
  await act(async () => {
    await invalidatePlan('b1');
  });
};
const manage = () => screen.queryByTestId('plan-manage');

beforeEach(() => {
  localStorage.clear();
  __resetPlanCache();
  __forgetPaymentsInMemory();
  setPlanUser('me');
  h.platform = 'web';
  h.subs = [];
  h.founder = null;
  h.leader = { eligible: false, cap: 5, account: null, bands: [] };
  h.offers = {};
  h.openExternal.mockClear();
  h.openStoreManage.mockClear();
  h.invoke.mockClear();
});
afterEach(() => {
  cleanup();
  setPlanUser(null);
});

describe('Plan: who pays', () => {
  it('made a member: still sees when it renews and opens the billing page (G2)', async () => {
    paid({}, { is_admin: false, checkout: false });
    await show();
    expect(screen.getByText('Paid by you. Renews on January 30, 2027.')).toBeTruthy();
    fireEvent.click(manage()!);
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://portal.example/session'));
  });

  it('canceled: until when, and what comes after (G6)', async () => {
    paid({ state: 'cancelled', until: '2027-01-20T12:00:00Z', renews_at: null });
    await show();
    expect(screen.getByText('Canceled. Pro until January 20, 2027, then Free: nothing is deleted.')).toBeTruthy();
    expect(manage()).toBeTruthy();
  });

  it('bought in the App Store, opened on the web: says so, and opens the App Store’s own page (G3)', async () => {
    paid({ source: 'apple' });
    await show();
    expect(screen.getByTestId('plan-elsewhere').textContent).toBe('Bought in the App Store. Manage it there, where you bought it.');
    fireEvent.click(manage()!);
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://apps.apple.com/account/subscriptions'));
    expect(h.invoke).not.toHaveBeenCalledWith('paddle-portal', expect.anything());
  });

  it.each([
    ['ios', 'paddle', 'Paid on the web. Manage it on the web, where you bought it.'],
    ['android', 'paddle', 'Paid on the web. Manage it on the web, where you bought it.'],
    ['ios', 'google', 'Bought in another app store. Manage it there, where you bought it.'],
    ['android', 'apple', 'Bought in the App Store. Manage it there, where you bought it.'],
  ])('%s app, paid with %s: plain words, no link (G3)', async (platform, source, words) => {
    h.platform = platform;
    paid({ source });
    await show();
    expect(screen.getByTestId('plan-elsewhere').textContent).toBe(words);
    expect(manage()).toBeNull();
    expect(screen.getByTestId('plan-section').querySelector('a')).toBeNull();
  });

  it('the card was refused: by when, the card to update, and no plan to buy (G5)', async () => {
    paid({ state: 'card_refused', until: '2027-01-08T12:00:00Z', renews_at: null }, { status: 'past_due' });
    h.offers = {};
    await show();
    expect(screen.getByText('The last payment didn’t go through. Update the card by January 8, 2027 to keep Pro.')).toBeTruthy();
    fireEvent.click(within(screen.getByTestId('plan-card-refused')).getByRole('button', { name: 'Update the card' }));
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://portal.example/session'));
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
  });

  it('after the days of grace: the failed payment and the card, never the buy buttons, even if the server offered them (G5)', async () => {
    paid({ state: 'unpaid', until: '2027-01-08T12:00:00Z', renews_at: null }, { plan: 'free', status: 'past_due' });
    h.offers = {};
    await show();
    expect(screen.getByText('The last payment didn’t go through, so Pro is off. Update the card to turn it back on.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Update the card' })).toBeTruthy();
    await act(async () => {});
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
  });

  it('another admin’s payment failed: why nothing is sold here', async () => {
    h.ent = { enforced: true, plan: 'free', is_admin: true, checkout: true, limits: {}, usage: {} };
    h.offers = { pro: 'payment_failed_other' };
    await show();
    expect((await screen.findByTestId('plan-stopped')).textContent).toContain('ask them before you buy one');
  });

  it('a payment just made: received, on its way, and nothing to buy until the plan is here (N1)', async () => {
    h.ent = { enforced: true, plan: 'free', is_admin: true, checkout: true, limits: {}, usage: {} };
    await show();
    expect(await screen.findByTestId('plan-checkout')).toBeTruthy();
    act(() => paymentMade('b1', 'pro'));
    expect((await screen.findByTestId('plan-arriving')).textContent).toContain('Payment received, turning your plan on');
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
    // Leaves the page and comes back.
    cleanup();
    await show();
    expect(screen.getByTestId('plan-arriving')).toBeTruthy();
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
  });

  it('paid on another device: the server says it is on its way, and so does the page (N1)', async () => {
    h.ent = { enforced: true, plan: 'free', is_admin: true, checkout: true, limits: {}, usage: {} };
    h.offers = { pro: 'payment_arriving', bandleader: 'payment_arriving' };
    await show();
    expect((await screen.findByTestId('plan-arriving')).textContent).toContain('A payment for this plan was just made');
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
  });

  it('from Pro to Bandleader: the two steps, and what happens to the founding price (G10)', async () => {
    paid({});
    h.offers = { pro: 'already_paid', bandleader: 'pro_running' };
    h.founder = { founder: true, partner: false, window_until: null, bandleader_founder: true };
    h.leader = { eligible: true, cap: 5, account: null, bands: [{ band_id: 'b1', name: 'Velvet Static', plan: 'pro', paid_by: 'me' }, { band_id: 'b2', name: 'Hudson Horns', plan: 'free', needs_pro: true }] };
    await show();
    expect([...(await screen.findByTestId('plan-bandleader-steps')).querySelectorAll('li')].map((l) => l.textContent)).toEqual([
      'Cancel Pro where you manage it. It stays on until the end of the period you paid.',
      'Then choose Bandleader here, before Pro ends: your founding price stays.',
    ]);
  });

  it('a plan still paid for a band the reader left is listed, with its way out', async () => {
    h.ent = { enforced: true, plan: 'free', is_admin: true, checkout: true, limits: {}, usage: {} };
    h.subs = [
      { ...billing({ source: 'google' }), bands: [{ id: 'b9', name: 'The Old Band', member: false }] },
      { ...billing(), bands: [{ id: 'b2', name: 'Hudson Horns', member: true }] },
    ];
    await show();
    const list = await screen.findByTestId('plan-other-subscriptions');
    expect(list.textContent).toContain('Pro · The Old Band');
    expect(list.textContent).not.toContain('Hudson Horns');
    fireEvent.click(within(list).getByRole('button', { name: 'Manage subscription' }));
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://play.google.com/store/account/subscriptions'));
  });
});
