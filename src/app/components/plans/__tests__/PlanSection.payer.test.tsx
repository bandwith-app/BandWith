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
  offerMore: {} as Record<string, unknown>,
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
        return { data: { ok: reason === null, reason, plan: args!.p_plan, offering: 'standard', sandbox: false, ...h.offerMore }, error: null };
      }
      return { data: null, error: null };
    },
  },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Velvet Static' }, bands: [{ id: 'b1', name: 'Velvet Static' }] }) }));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: h.openExternal }));
vi.mock('@/lib/storeManage', () => ({ openStoreManage: h.openStoreManage }));
vi.mock('@/app/components/legal/LegalSheet', () => ({ LegalSheet: () => null }));

import { CardRefusedCard } from '../CardRefusedCard';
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
  h.offerMore = {};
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
    fireEvent.click(within(screen.getByTestId('plan-card-refused')).getByRole('button', { name: 'Update card' }));
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://portal.example/session'));
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
  });

  it('after the days of grace: the failed payment and the card, never the buy buttons, even if the server offered them (G5)', async () => {
    paid({ state: 'unpaid', until: '2027-01-08T12:00:00Z', renews_at: null }, { plan: 'free', status: 'past_due' });
    h.offers = {};
    await show();
    expect(screen.getByText('The last payment didn’t go through, so Pro is off. Update the card to turn it back on.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Update card' })).toBeTruthy();
    await act(async () => {});
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
  });

  it('another admin’s payment failed: why nothing is sold here', async () => {
    h.ent = { enforced: true, plan: 'free', is_admin: true, checkout: true, limits: {}, usage: {} };
    h.offers = { pro: 'payment_failed_other' };
    await show();
    expect((await screen.findByTestId('plan-stopped')).textContent).toContain('You can choose one here if they cancel theirs, or 60 days after it failed.');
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
    expect((await screen.findByTestId('plan-arriving')).textContent).toContain('A payment for this plan is on its way');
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

  it('two subscriptions on this band: both, each with its way out, and that they pay twice (M1)', async () => {
    paid({ id: 's1' });
    const here = [{ id: 'b1', name: 'Velvet Static', member: true }];
    h.subs = [{ ...billing({ id: 's1' }), bands: here }, { ...billing({ id: 's2', source: 'google' }), bands: here }];
    await show();
    const two = await screen.findByTestId('plan-two-subscriptions');
    expect(two.textContent).toContain('You pay twice for this band');
    expect(within(two).getAllByRole('listitem')).toHaveLength(2);
    expect(within(two).getByRole('button', { name: 'Manage billing' })).toBeTruthy();
    fireEvent.click(within(two).getByRole('button', { name: 'Manage subscription' }));
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://play.google.com/store/account/subscriptions'));
    cleanup();
    // One of them canceled: it ends by itself, nobody pays twice from then on.
    h.subs = [{ ...billing({ id: 's1' }), bands: here }, { ...billing({ id: 's2', source: 'google', state: 'cancelled', until: '2027-02-02T12:00:00Z' }), bands: here }];
    await show();
    expect((await screen.findByTestId('plan-two-subscriptions')).textContent).toContain('Your subscriptions for this band');
    expect(screen.queryByText('You pay twice for this band')).toBeNull();
    cleanup();
    // A test purchase is nobody's money.
    h.subs = [{ ...billing({ id: 's1' }), bands: here }, { ...billing({ id: 's2', source: 'google' }), test: true, bands: here }];
    await show();
    await act(async () => {});
    expect(screen.queryByTestId('plan-two-subscriptions')).toBeNull();
  });

  it('a founding band whose payer’s card is refused: one story, not "Pro is off" next to Pro (M5)', async () => {
    h.ent = { enforced: true, plan: 'pro', source: 'grant', status: 'active', grant_until: '2027-03-31T16:00:00Z', is_payer: false, is_admin: true, checkout: true, limits: {}, usage: {}, billing: billing({ state: 'unpaid', until: '2027-02-02T12:00:00Z', renews_at: null, holds: false }) };
    h.founder = { founder: true, partner: false, window_until: '2027-03-31T16:00:00Z', bandleader_founder: false };
    h.offers = { pro: 'payment_failed' };
    await show();
    const page = screen.getByTestId('plan-section').textContent!;
    expect(page).toContain('Offered by BandWith until March 31, 2027.');
    expect(page).toContain('The last payment for your own Pro didn’t go through. Update the card and it goes on by itself.');
    expect(page).not.toContain('so Pro is off');
    expect(screen.queryByTestId('plan-founding')).toBeNull();
    cleanup();
    render(<CardRefusedCard bandId="b1" />);
    expect((await screen.findByTestId('plan-card-refused-home')).textContent).toContain('The last payment for your own Pro didn’t go through.');
  });

  // Third payments review 12-28, M4: it said "Update the card", and with a card that worked they both paid.
  it.each(['card_refused', 'unpaid', 'paused'])('another admin pays for the band now, and the reader’s own is %s: cancel it, never "Update the card"', async (state) => {
    const own = billing({ state, until: null, renews_at: null, holds: false, other_pays: true });
    h.ent = { enforced: true, plan: 'pro', source: 'paddle', status: 'active', is_payer: false, is_admin: true, checkout: true, limits: {}, usage: {}, billing: own };
    h.offers = { pro: 'payment_failed' };
    await show();
    const page = screen.getByTestId('plan-section').textContent!;
    expect(page).toContain('Another admin pays for this band now, and');
    expect(page).toContain('The band keeps its plan when you cancel yours.');
    expect(page).not.toMatch(/Update|Resume|nothing to buy again/);
    fireEvent.click(within(screen.getByTestId('plan-card-refused')).getByRole('button', { name: 'Cancel yours' }));
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://portal.example/session'));
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
    cleanup();
    render(<CardRefusedCard bandId="b1" />);
    if (state === 'paused') {
      // Second walk 12-28, G4: a paused one that would charge again said nothing on Home.
      expect((await screen.findByTestId('plan-card-refused-home')).textContent).toContain('when it starts again, you both pay.');
      return;
    }
    const home = await screen.findByTestId('plan-card-refused-home');
    expect(home.textContent).toContain('Cancel yours: if your card works again, you both pay.');
    expect(home.textContent).not.toContain('Update');
    expect(within(home).getByRole('button', { name: 'Cancel yours' })).toBeTruthy();
  });

  // Second walk 12-28.
  it('G2: two admins pay: the one that isn’t needed is canceled from here, and from Home', async () => {
    paid({ holds: false, other_pays: true }, { is_payer: false });
    h.founder = { founder: true, partner: false, window_until: null, bandleader_founder: false };
    await show();
    const page = screen.getByTestId('plan-section');
    expect(page.textContent).toContain('The band needs only one, and the other admin’s is in use. Cancel yours, or it renews on January 30, 2027.');
    expect(page.textContent).toContain('The band keeps its plan when you cancel yours.');
    expect(screen.queryByTestId('plan-founding')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel yours' }));
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://portal.example/session'));
    cleanup();
    render(<CardRefusedCard bandId="b1" />);
    const home = await screen.findByTestId('plan-card-refused-home');
    expect(within(home).getByRole('button', { name: 'Cancel yours' })).toBeTruthy();
    fireEvent.click(within(home).getByRole('button', { name: 'Dismiss plan reminder' }));
    expect(screen.queryByTestId('plan-card-refused-home')).toBeNull();
    // The one in use: told, with nothing to put right on Home.
    cleanup();
    __resetPlanCache();
    paid({ other_waits: true });
    await show();
    expect(screen.getByTestId('plan-section').textContent).toContain('Yours is in use and theirs isn’t needed: ask them to cancel it, in Plan.');
    expect(screen.queryByTestId('plan-card-refused')).toBeNull();
    cleanup();
    render(<CardRefusedCard bandId="b1" />);
    await act(async () => {});
    expect(screen.queryByTestId('plan-card-refused-home')).toBeNull();
  });

  it('G3: another admin’s card is refused: still on, until when; "comes back" only once it is off', async () => {
    h.ent = { enforced: true, plan: 'pro', source: 'paddle', status: 'past_due', is_payer: false, is_admin: true, checkout: true, limits: {}, usage: {}, refused_until: '2027-01-10T12:00:00Z' };
    h.offers = { pro: 'payment_failed_other' };
    await show();
    const note = async () => (await screen.findByTestId('plan-stopped')).textContent;
    expect(await note()).toBe('The band stays on Pro until January 10, 2027. If their card doesn’t work by then, it goes to Free. You can choose a plan here if they cancel theirs, or 60 days after it failed.');
    cleanup();
    __resetPlanCache();
    h.ent = { ...h.ent, refused_until: null };
    await show();
    expect(await note()).toBe('The band stays on Pro for now. If their card doesn’t work, it goes to Free. You can choose a plan here if they cancel theirs, or 60 days after it failed.');
    cleanup();
    __resetPlanCache();
    h.ent = { ...h.ent, plan: 'free' };
    await show();
    expect(await note()).toContain('The plan comes back when their card works.');
    cleanup();
    __resetPlanCache();
    h.ent = { ...h.ent, plan: 'pro', status: 'active' };
    await show();
    await act(async () => {});
    expect(screen.queryByTestId('plan-stopped')).toBeNull();
  });

  it('G4: refunded and still running: "Cancel plan", on Home and in Plan', async () => {
    paid({ state: 'refunded' }, { plan: 'free', status: 'ended' });
    h.offers = { pro: 'refund_running' };
    await show();
    fireEvent.click(within(screen.getByTestId('plan-card-refused')).getByRole('button', { name: 'Cancel plan' }));
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://portal.example/session'));
    expect(screen.getByTestId('plan-section').textContent).not.toMatch(/Update|nothing to buy again/);
    cleanup();
    render(<CardRefusedCard bandId="b1" />);
    const home = await screen.findByTestId('plan-card-refused-home');
    expect(home.textContent).toContain('Cancel it so you aren’t charged again.');
    expect(within(home).getByRole('button', { name: 'Cancel plan' })).toBeTruthy();
    expect(within(home).queryByRole('button', { name: 'Dismiss plan reminder' })).toBeNull();
  });

  it('G5, G8: a founding band’s refused card: the price is at stake, and the button says what it updates', async () => {
    paid({ state: 'card_refused', until: '2027-02-07T12:00:00Z', renews_at: null, founding_ends: true }, { status: 'past_due' });
    await show();
    expect(screen.getByTestId('plan-section').textContent).toContain('Update the card by February 7, 2027 to keep Pro and your founding price.');
    expect(within(screen.getByTestId('plan-card-refused')).getByRole('button', { name: 'Update card' }).textContent).toBe('Update card');
    cleanup();
    __resetPlanCache();
    paid({ state: 'cancelled', until: '2027-04-07T12:00:00Z', renews_at: null, founding_ends: true });
    h.founder = { founder: true, partner: false, window_until: null, bandleader_founder: false };
    await show();
    await act(async () => {});
    expect(screen.getByTestId('plan-section').textContent).toContain('The founding price ends that day too.');
    expect(screen.queryByTestId('plan-founding')).toBeNull();
  });

  it('before buying: another admin’s plan is still there, and what happens to it (M4, 6)', async () => {
    h.ent = { enforced: true, plan: 'free', is_admin: true, checkout: true, limits: {}, usage: {} };
    await show();
    expect(await screen.findByTestId('plan-checkout')).toBeTruthy();
    expect(screen.queryByTestId('plan-other-running')).toBeNull();
    cleanup();
    h.offerMore = { other_running: true };
    await show();
    expect((await screen.findByTestId('plan-other-running')).textContent).toBe('Another admin still has a Pro for this band. Yours will be the one in use, but theirs can charge them again: ask them to cancel it.');
  });

  it('a confirmed payment that isn’t here for days: late at once, not "it can take a few minutes"', async () => {
    h.ent = { enforced: true, plan: 'free', is_admin: true, checkout: true, limits: {}, usage: {} };
    h.offers = { pro: 'payment_arriving' };
    h.offerMore = { payment_late: true };
    await show();
    expect((await screen.findByTestId('plan-arriving')).textContent).toContain('It’s taking longer than usual. Don’t pay again');
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
  });

  it('refunded and still running on the web: said, with the page to cancel it, and nothing to buy (H2)', async () => {
    paid({ state: 'refunded' }, { plan: 'free', source: null, status: 'ended' });
    h.offers = { pro: 'refund_running' };
    await show();
    expect(screen.getByText('Your Pro payment was refunded, but the subscription still runs and renews on January 30, 2027. Cancel it so you aren’t charged again.')).toBeTruthy();
    expect(manage()).toBeTruthy();
    await act(async () => {});
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
  });

  it('another admin’s card is refused in the days of grace: theirs, not a card for this reader to update', async () => {
    h.ent = { enforced: true, plan: 'pro', source: 'paddle', status: 'past_due', is_payer: false, is_admin: true, checkout: true, limits: {}, usage: {}, billing: null };
    h.offers = { pro: 'payment_failed_other' };
    await show();
    expect(screen.getByText('Paid by another admin of the band. Their last payment didn’t go through.')).toBeTruthy();
    expect(screen.queryByText(/Update the card/)).toBeNull();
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
