import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/**
 * Dec 23: Pro and Bandleader are shown to every admin before the plans start,
 * with the start date and the founding line, and nothing to press that sells
 * nothing. In the App Store review window (311, 313) the new band has the date
 * AND working buttons. Real PlanSection, planText, founding, checkout and
 * bandleader: only the server's answers and the store are given.
 */
type Any = Record<string, unknown>;
const h = vi.hoisted(() => ({
  ent: {} as Record<string, unknown>,
  rpc: {} as Record<string, unknown>,
  store: null as 'apple' | 'google' | null,
  prices: {} as Record<string, { month?: string; year?: string } | null>,
  openExternal: vi.fn(),
  bought: vi.fn(async () => ({ error: null })),
  restored: vi.fn(async (): Promise<Record<string, unknown>> => ({ status: 'none' })),
  /** The band the server says the restored subscription pays for. */
  askedOn: vi.fn(),
  on: null as string | null,
  onWait: null as Promise<void> | null,
  band: 'b1',
  /** The Bandleader answer waits for this. */
  leaderWait: null as Promise<void> | null,
  founderWait: null as Promise<void> | null,
  pricesLoading: false,
  askStoreAgain: vi.fn(),
  /** How many times each question fails before it answers. */
  fails: {} as Record<string, number>,
}));
const answerTo = (q: string) => ((h.fails[q] ?? 0) > 0 ? (h.fails[q]--, { data: null, error: { message: 'offline' } }) : { data: h.rpc[q] ?? null, error: null });

vi.mock('@capacitor/core', async (orig) => ({
  ...(await orig<typeof import('@capacitor/core')>()),
  Capacitor: { getPlatform: () => (h.store === 'apple' ? 'ios' : h.store === 'google' ? 'android' : 'web'), isNativePlatform: () => !!h.store },
}));
vi.mock('@/lib/supabase', () => ({
  isDemoMode: false,
  supabase: {
    rpc: async (fn: string, args: { p_plan?: string }) => (fn === 'bw_bandleader_offer' && (await h.leaderWait), fn === 'bw_founder_status' && (await h.founderWait), answerTo(args?.p_plan ? `${fn}:${args.p_plan}` : fn)),
    functions: { invoke: async () => ({ data: null, error: new Error('off') }) },
  },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ selectedBand: { id: h.band, name: 'Velvet Static' }, bands: [{ id: 'b1', name: 'Velvet Static' }, { id: 'b2', name: 'Brooklyn Brass' }] }) }));
vi.mock('@/lib/usePlan', () => ({ planAccount: () => null, usePlan: () => h.ent, invalidatePlan: vi.fn(async () => {}) }));
vi.mock('@/lib/restorePlan', () => ({ restoredOn: async (...a: unknown[]) => (h.askedOn(...a), await h.onWait, h.on) }));
vi.mock('@/lib/trial', () => ({ useTrialOffer: () => null, startTrial: vi.fn() }));
vi.mock('@/lib/storePurchase', async (orig) => ({
  ...(await orig<typeof import('@/lib/storePurchase')>()),
  buyInStore: h.bought,
  restoreInStore: h.restored,
  storeHere: () => h.store,
  useStoreHasOne: () => false,
  useStorePrices: (store: string | null, offers: { plan: string; offering: string }[]) => ({
    prices: store && !h.pricesLoading ? Object.fromEntries(offers.map((o) => [o.plan, h.prices[`${o.plan}:${o.offering}`]])) : {},
    loading: h.pricesLoading,
    retry: h.askStoreAgain,
  }),
}));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: h.openExternal }));
vi.mock('@/lib/androidStore', () => ({ isPlayBuild: () => true }));
vi.mock('@/app/components/legal/LegalSheet', () => ({ LegalSheet: () => null }));

import { PlanSection } from '../PlanSection';

const OFF: Any = { enforced: false, plan: 'free', source: null, status: null, trialEndsAt: null, grantUntil: null, isPayer: false, isAdmin: true, limits: {}, usage: {}, checkout: false, notice: null, startsOn: '2027-01-01' };
const offer = (plan: string, o: Any = {}) => ({ ok: false, reason: 'off', plan, offering: 'standard', sandbox: false, ...o });
const status = (o: Any = {}) => ({ founder: false, partner: false, window_until: null, bandleader_founder: false, upcoming: null, ...o });
const plans = () => screen.getByTestId('plans-ahead');
const STORE_ROW = ['Terms of Service', 'Privacy Policy', 'Restore purchases'];
/** Every button but the store's own row, which is always there. */
const buttons = () => screen.queryAllByRole('button').map((b) => b.textContent ?? '').filter((x) => !STORE_ROW.includes(x));
const storeRow = () => within(screen.getByTestId('plan-store-terms')).getAllByRole('button').map((b) => b.textContent);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T12:00:00Z') });
  h.ent = OFF;
  h.store = null;
  h.prices = {};
  h.rpc = { 'bw_checkout_offer:pro': offer('pro'), 'bw_checkout_offer:bandleader': offer('bandleader', { reason: 'needs_two_bands' }), bw_founder_status: status({ upcoming: { founding: true, starts_on: '2027-01-01', free_until: '2027-03-31' } }) };
  h.leaderWait = null;
  h.founderWait = null;
  h.pricesLoading = false;
  h.fails = {};
  h.askStoreAgain.mockClear();
  h.openExternal.mockClear();
  h.bought.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Plan before the plans start', () => {
  it('an admin of one band reads both plans, the date and the founding line, with no button that sells', async () => {
    h.store = 'apple';
    render(<PlanSection />);
    expect(await screen.findByText('The founding price is yours')).toBeInTheDocument();
    expect(screen.getByTestId('plan-founding')).toHaveTextContent('Pro is free for this band until March 31, 2027. Choose a plan by then and the founding price stays for as long as the plan is active.');
    expect(screen.getByText('Plans start on January 1, 2027')).toBeInTheDocument();
    expect(plans()).toHaveTextContent('Everything in Free, plus unlimited client events, up to 3 admins and 10 GB of storage, and the click apart from the backing track.');
    expect(plans()).toHaveTextContent('For people who run two or more bands.');
    expect(plans()).toHaveTextContent('Pro on up to 5 bands you run');
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
    expect(buttons()).toEqual([]);
  });

  it('phone and tablet: the store’s own price, or no price at all', () => {
    h.store = 'google';
    h.prices = { 'pro:standard': { month: 'US$1.00', year: 'US$10.00' } };
    render(<PlanSection />);
    expect(within(plans()).getAllByTestId('plans-ahead-price').map((p) => p.textContent)).toEqual(['US$1.00 a month · US$10.00 a year']);
    expect(screen.queryByText('See the prices')).toBeNull();
  });

  it('web: a link to the pricing page, no amount written by the app', () => {
    render(<PlanSection />);
    expect(plans().textContent).not.toMatch(/[$€£]/);
    fireEvent.click(screen.getByRole('button', { name: 'See the prices' }));
    expect(h.openExternal).toHaveBeenCalledWith('https://bandwith.fun/pricing/');
  });

  it('a band with no rehearsal or gig yet: free too, and what to do for the founding price', async () => {
    h.rpc.bw_founder_status = status({ upcoming: { founding: false, starts_on: '2027-01-01', free_until: '2027-03-31' } });
    render(<PlanSection />);
    expect(await screen.findByTestId('plan-founding')).toHaveTextContent('Pro is free for this band until March 31, 2027Create a rehearsal or gig before January 1, 2027 to get the founding price too.');
  });

  it('no date from the server, or a member: as before, nothing', () => {
    for (const ent of [{ ...OFF, startsOn: null }, { ...OFF, isAdmin: false }]) {
      h.ent = ent;
      render(<PlanSection />);
      expect(screen.queryByTestId('plans-ahead')).toBeNull();
      cleanup();
    }
  });
});

describe('Plan in the App Store review window', () => {
  beforeEach(() => {
    h.store = 'apple';
    h.ent = { ...OFF, enforced: true };
    h.prices = { 'pro:standard': { month: '$1.00', year: '$10.00' }, 'bandleader:standard': { month: '$2.00', year: '$20.00' } };
    h.rpc = { 'bw_checkout_offer:pro': offer('pro', { sandbox: true }), 'bw_checkout_offer:bandleader': offer('bandleader', { reason: 'needs_two_bands' }), bw_founder_status: status(), bw_bandleader_offer: { eligible: false, cap: 5, account: null, bands: [] } };
  });

  it('one new band: the date says when they open to everyone, and all four products can be bought', async () => {
    h.rpc['bw_checkout_offer:bandleader'] = offer('bandleader', { sandbox: true });
    h.rpc.bw_bandleader_offer = { eligible: true, cap: 5, account: null, bands: [{ band_id: 'b1', name: 'Velvet Static', plan: 'free', needs_pro: false }] };
    render(<PlanSection />);
    for (const name of ['$1.00 a month', '$10.00 a year', '$2.00 a month', '$20.00 a year']) expect(await screen.findByRole('button', { name })).toBeEnabled();
    expect(screen.getByText('Plans start on January 1, 2027')).toBeInTheDocument();
    expect(screen.getByText('That’s when they open to every band. This band can already subscribe, below.')).toBeInTheDocument();
    expect(screen.queryByTestId('plan-founding')).toBeNull();
    expect(screen.queryByTestId('plans-ahead')).toBeNull();
    // Nothing next to the buttons says not to buy.
    expect(screen.queryByTestId('plan-bandleader')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '$2.00 a month' }));
    await waitFor(() => expect(h.bought).toHaveBeenCalledTimes(1));
  });

  it('a slow answer about Bandleader: never its description first and its buttons after', async () => {
    let answer = () => {};
    h.leaderWait = new Promise((r) => (answer = r));
    h.rpc['bw_checkout_offer:bandleader'] = offer('bandleader', { sandbox: true });
    h.rpc.bw_bandleader_offer = { eligible: true, cap: 5, account: null, bands: [] };
    render(<PlanSection />);
    expect(await screen.findByRole('button', { name: '$1.00 a month' })).toBeEnabled();
    expect(screen.queryByTestId('plans-ahead')).toBeNull();
    answer();
    expect(await screen.findByRole('button', { name: '$2.00 a month' })).toBeEnabled();
    expect(screen.queryByTestId('plans-ahead')).toBeNull();
  });

  it('a plan the server does not offer is described, without buttons', async () => {
    render(<PlanSection />);
    expect(await screen.findByRole('button', { name: '$1.00 a month' })).toBeEnabled();
    expect(plans().querySelectorAll('[data-plan]')).toHaveLength(1);
    expect(plans()).toHaveTextContent('For people who run two or more bands.');
  });
});

describe('Plan in the review window, after a purchase or a failed answer (Dec 23, review of the joined batch)', () => {
  const NOTICE = 'Plans start on January 1, 2027';
  beforeEach(() => {
    h.store = 'apple';
    h.ent = { ...OFF, enforced: true };
    h.prices = { 'pro:standard': { month: '$1.00', year: '$10.00' }, 'bandleader:standard': { month: '$2.00', year: '$20.00' } };
    h.rpc = {
      'bw_checkout_offer:pro': offer('pro', { sandbox: true }),
      'bw_checkout_offer:bandleader': offer('bandleader', { sandbox: true }),
      bw_founder_status: status(),
      bw_bandleader_offer: { eligible: true, cap: 5, account: null, bands: [] },
    };
  });
  const closed = (reason: string) => {
    h.rpc['bw_checkout_offer:pro'] = offer('pro', { reason });
    h.rpc['bw_checkout_offer:bandleader'] = offer('bandleader', { reason });
  };

  it('Pro bought: never Pro as a plan still to come, no start date, and Restore, Terms and Privacy still there', async () => {
    h.ent = { ...OFF, enforced: true, plan: 'pro', source: 'apple', status: 'active', isPayer: true };
    closed('already_paid');
    render(<PlanSection />);
    await waitFor(() => expect(plans().querySelectorAll('[data-plan]')).toHaveLength(1));
    expect(plans().querySelector('[data-plan="bandleader"]')).not.toBeNull();
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(screen.queryByText(/free on every plan/)).toBeNull();
    expect(storeRow()).toEqual(STORE_ROW);
    expect(screen.getByTestId('plan-store-terms')).toHaveTextContent('Renews automatically until you cancel.');
    expect(screen.getByTestId('plan-manage')).toBeInTheDocument();
    cleanup();
    // Another admin of the same band does not pay: nothing of theirs to cancel.
    h.ent = { ...h.ent, isPayer: false };
    render(<PlanSection />);
    expect(storeRow()).toEqual(STORE_ROW);
    expect(screen.getByTestId('plan-store-terms')).not.toHaveTextContent('Renews automatically');
  });

  it('Bandleader bought: neither plan as still to come', async () => {
    h.ent = { ...OFF, enforced: true, plan: 'bandleader', source: 'apple', status: 'active', isPayer: true };
    closed('already_paid');
    h.rpc.bw_bandleader_offer = { eligible: true, cap: 5, account: { status: 'active' }, bands: [{ band_id: 'b1', name: 'Velvet Static', plan: 'bandleader', paid_by: 'me', covered: true }] };
    render(<PlanSection />);
    expect(await screen.findByText('Your Bandleader plan covers 1 of 5 bands.')).toBeInTheDocument();
    expect(screen.queryByTestId('plans-ahead')).toBeNull();
    expect(screen.queryByText(NOTICE)).toBeNull();
    expect(storeRow()).toEqual(STORE_ROW);
  });

  it('the test subscription ended: on Free again, the date and the buttons are back', async () => {
    h.ent = { ...OFF, enforced: true, plan: 'free', source: 'apple', status: 'ended', isPayer: true };
    render(<PlanSection />);
    expect(await screen.findByRole('button', { name: '$1.00 a month' })).toBeEnabled();
    expect(screen.getByText(NOTICE)).toBeInTheDocument();
  });

  it('before the start, with nothing on sale, the store’s row is there too; on the web it is not', () => {
    h.ent = OFF;
    render(<PlanSection />);
    expect(storeRow()).toEqual(STORE_ROW);
    expect(screen.getByTestId('plan-store-terms')).not.toHaveTextContent('Renews automatically');
    cleanup();
    h.store = null;
    render(<PlanSection />);
    expect(screen.queryByTestId('plan-store-terms')).toBeNull();
  });

  it('prices on their way: four buttons that load, none can be pressed', async () => {
    h.pricesLoading = true;
    render(<PlanSection />);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /Monthly|Yearly/ })).toHaveLength(4));
    for (const b of screen.getAllByRole('button', { name: /Monthly|Yearly/ })) {
      expect(b).toBeDisabled();
      expect(b.querySelector('.animate-spin')).not.toBeNull();
    }
    expect(screen.queryByTestId('plan-prices-failed')).toBeNull();
  });

  it('one product missing: the others sell, that one stays off, and Try again asks the store', async () => {
    h.prices = { ...h.prices, 'bandleader:standard': { month: '$2.00' } };
    render(<PlanSection />);
    expect(await screen.findByRole('button', { name: '$2.00 a month' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Yearly' })).toBeDisabled();
    fireEvent.click(within(screen.getByTestId('plan-prices-failed')).getByRole('button', { name: 'Try again' }));
    expect(h.askStoreAgain).toHaveBeenCalledTimes(1);
  });

  it('an offer or Bandleader that fails once: asked again by itself, and the four buttons are there', async () => {
    h.fails = { 'bw_checkout_offer:pro': 1, bw_bandleader_offer: 1 };
    render(<PlanSection />);
    for (const name of ['$1.00 a month', '$2.00 a month']) expect(await screen.findByRole('button', { name }, { timeout: 5000 })).toBeEnabled();
    expect(screen.queryByTestId('plan-offers-failed')).toBeNull();
  });

  it.each([['bw_checkout_offer:pro', '$1.00 a month', '$2.00 a month'], ['bw_checkout_offer:bandleader', '$2.00 a month', '$1.00 a month'], ['bw_bandleader_offer', '$2.00 a month', '$1.00 a month']])(
    '%s fails twice: said, not shown as a plan still to come; Try again brings its buttons',
    async (question, missing, there) => {
      h.fails = { [question]: 2 };
      render(<PlanSection />);
      const line = await screen.findByTestId('plan-offers-failed', {}, { timeout: 5000 });
      expect(line).toHaveTextContent('Plans didn’t load.');
      expect(screen.queryByTestId('plans-ahead')).toBeNull();
      expect(await screen.findByRole('button', { name: there })).toBeEnabled();
      fireEvent.click(within(line).getByRole('button', { name: 'Try again' }));
      expect(await screen.findByRole('button', { name: missing })).toBeEnabled();
      expect(screen.queryByTestId('plan-offers-failed')).toBeNull();
    },
  );
});

describe('Restore purchases always answers (Dec 23, from the iPad)', () => {
  const link = () => within(screen.getByTestId('plan-store-terms')).getAllByRole('button')[2];
  const press = async (res: Any, on: string | null = null) => {
    h.restored.mockResolvedValue(res);
    h.on = on;
    render(<PlanSection />);
    fireEvent.click(link());
    await waitFor(() => expect(link()).toHaveTextContent('Restore purchases'));
    await waitFor(() => expect(link()).toBeEnabled());
  };
  const said = () => screen.queryAllByRole('status').map((n) => n.textContent);
  beforeEach(() => {
    h.store = 'apple';
    h.onWait = null;
    h.band = 'b1';
    h.ent = { ...OFF };
  });

  it('while it works the link says so, until the server has answered too', async () => {
    let done = () => {};
    h.onWait = new Promise((r) => (done = r));
    h.restored.mockResolvedValue({ status: 'found' });
    h.on = 'b1';
    render(<PlanSection />);
    fireEvent.click(link());
    expect(link()).toHaveTextContent('Restoring…');
    expect(link()).toBeDisabled();
    expect(link()).toHaveAttribute('aria-busy', 'true');
    expect(said()).toEqual([]);
    done();
    await waitFor(() => expect(link()).toHaveTextContent('Restore purchases'));
    expect(said()).toEqual(['Your subscription is restored on this band.']);
  });

  it('nothing to restore, on the App Store and on Google Play', async () => {
    await press({ status: 'none' });
    expect(said()).toEqual(['No subscription to restore on this App Store account.']);
    cleanup();
    h.store = 'google';
    await press({ status: 'none' });
    expect(said()).toEqual(['No subscription to restore on this Google Play account.']);
  });

  it('on another band: its name, never "restored"', async () => {
    await press({ status: 'found' }, 'b2');
    expect(h.askedOn).toHaveBeenLastCalledWith('apple', 'b1', ['b1', 'b2']);
    expect(said()).toEqual(['Your App Store account has a subscription. It is on Brooklyn Brass.']);
  });

  it.each(['found', 'elsewhere'])('the server gives it to no band of mine (%s): words that stay true', async (status) => {
    await press({ status }, null);
    expect(said()).toEqual(['Your App Store account has a subscription. It stays on the band it was bought for.']);
  });

  it('the sign-in closed: nothing; a failure: an error', async () => {
    await press({ status: 'cancelled' });
    expect(said()).toEqual([]);
    expect(screen.queryByRole('alert')).toBeNull();
    cleanup();
    await press({ status: 'error', error: 'Could not restore your purchases. Try again.' });
    expect(screen.getByRole('alert')).toHaveTextContent('Could not restore your purchases. Try again.');
    expect(said()).toEqual([]);
  });

  it('the webhook comes after the answer: the line follows the plan', async () => {
    h.restored.mockResolvedValue({ status: 'found' });
    h.on = null;
    const { rerender } = render(<PlanSection />);
    fireEvent.click(link());
    await waitFor(() => expect(said()).toEqual(['Your App Store account has a subscription. It stays on the band it was bought for.']));
    h.ent = { ...OFF, enforced: true, plan: 'pro', source: 'apple', isPayer: true };
    rerender(<PlanSection />);
    await waitFor(() => expect(said()).toEqual(['Your subscription is restored on this band.']));
  });

  it('another band opened after the answer: it goes', async () => {
    h.restored.mockResolvedValue({ status: 'found' });
    h.on = 'b1';
    const { rerender } = render(<PlanSection />);
    fireEvent.click(link());
    await waitFor(() => expect(said()).toEqual(['Your subscription is restored on this band.']));
    h.band = 'b2';
    rerender(<PlanSection />);
    await waitFor(() => expect(said()).toEqual([]));
  });

  it('another band opened meanwhile: the answer about the first one is not shown there', async () => {
    let done = () => {};
    h.onWait = new Promise((r) => (done = r));
    h.restored.mockResolvedValue({ status: 'found' });
    h.on = 'b1';
    const { rerender } = render(<PlanSection />);
    fireEvent.click(link());
    h.band = 'b2';
    rerender(<PlanSection />);
    done();
    await waitFor(() => expect(link()).toHaveTextContent('Restore purchases'));
    expect(said()).toEqual([]);
  });
});

describe('Plan once the plans are on', () => {
  it('a founding price the store does not have yet: said plainly, no button without a price', async () => {
    h.store = 'apple';
    h.ent = { ...OFF, enforced: true, checkout: true, startsOn: null };
    h.prices = { 'pro:founder': {} };
    h.rpc['bw_checkout_offer:pro'] = offer('pro', { ok: true, reason: null, offering: 'founder' });
    render(<PlanSection />);
    expect(await screen.findByTestId('plan-store-none')).toHaveTextContent('Your founding price isn’t in the store yet.');
    expect(screen.queryByRole('button', { name: 'Monthly' })).toBeNull();
    cleanup();
    // The store could not be asked (offline): no button without a price, and the way to ask again.
    h.prices = { 'pro:founder': null };
    render(<PlanSection />);
    expect(await screen.findByRole('button', { name: 'Monthly' })).toBeDisabled();
    expect(screen.getByTestId('plan-prices-failed')).toHaveTextContent('Prices didn’t load.');
  });

  it('free months without the founding price: from when a plan can be chosen, and nothing to press', async () => {
    h.store = 'apple';
    h.ent = { ...OFF, enforced: true, checkout: true, startsOn: null, plan: 'pro', source: 'grant', status: 'active', grantUntil: '2099-04-01T03:59:59Z' };
    h.rpc['bw_checkout_offer:pro'] = offer('pro', { reason: 'granted' });
    h.rpc.bw_founder_status = status();
    render(<PlanSection />);
    expect(await screen.findByTestId('plan-choose-from')).toHaveTextContent('You can choose a plan from April 1, 2099.');
    expect(screen.getByText('Offered by BandWith until March 31, 2099.')).toBeInTheDocument();
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
    await waitFor(() => expect(buttons()).toEqual([]));
    cleanup();
    // A founding band buys now, and is told nothing of the kind.
    h.rpc['bw_checkout_offer:pro'] = offer('pro', { ok: true, reason: null, offering: 'founder' });
    h.prices = { 'pro:founder': { month: '$1.00', year: '$10.00' } };
    h.rpc.bw_founder_status = status({ founder: true, window_until: '2099-04-01T03:59:59Z' });
    render(<PlanSection />);
    expect(await screen.findByRole('button', { name: '$1.00 a month' })).toBeEnabled();
    expect(await screen.findByTestId('plan-founding')).toHaveTextContent('Pro is free until March 31, 2099.');
    expect(screen.queryByTestId('plan-choose-from')).toBeNull();
  });

  // Dec 27: the owners' own bands have Bandleader for good (a grant with no end): there is nothing in the store to manage.
  it.each(['pro', 'bandleader'])('a band with %s for good: its plan, and nothing to press', async (plan) => {
    h.store = 'apple';
    h.ent = { ...OFF, enforced: true, checkout: true, startsOn: null, plan, source: 'grant', status: 'active', grantUntil: null };
    h.rpc['bw_checkout_offer:pro'] = offer('pro', { reason: 'granted' });
    h.rpc.bw_founder_status = status({ partner: true });
    render(<PlanSection />);
    await screen.findByText('Offered by BandWith.');
    await new Promise((r) => setTimeout(r, 300));
    expect(screen.queryByRole('button', { name: 'Manage subscription' })).toBeNull();
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
  });

  it('the free months over, in a build that sells nothing: Manage subscription is there again', async () => {
    h.store = 'apple';
    h.rpc['bw_checkout_offer:pro'] = offer('pro');
    h.rpc.bw_founder_status = status();
    const free = { ...OFF, enforced: true, startsOn: null, source: 'grant', status: 'active', grantUntil: '2027-04-01T03:59:59Z' };
    vi.setSystemTime(new Date('2027-03-20T12:00:00Z'));
    h.ent = { ...free, plan: 'pro' };
    render(<PlanSection />);
    expect(await screen.findByTestId('plan-choose-from')).toBeInTheDocument();
    expect(screen.queryByTestId('plan-manage')).toBeNull();
    cleanup();
    vi.setSystemTime(new Date('2027-04-10T12:00:00Z'));
    h.ent = { ...free, plan: 'free' };
    render(<PlanSection />);
    expect(await screen.findByTestId('plan-manage')).toBeInTheDocument();
    expect(screen.queryByTestId('plan-choose-from')).toBeNull();
  });

  describe('an admin of a founding band and of one on free months, on the second', () => {
    const UNTIL = '2027-04-01T03:59:59Z';
    const bands = (founding: Any) => [
      { band_id: 'b0', name: 'Hudson Horns', plan: 'pro', needs_pro: true, ...founding },
      { band_id: 'b1', name: 'Velvet Static', plan: 'pro', paid_by: 'bandwith', grant_until: UNTIL, needs_pro: false },
    ];
    beforeEach(() => {
      h.store = 'apple';
      h.ent = { ...OFF, enforced: true, checkout: true, startsOn: null, plan: 'pro', source: 'grant', status: 'active', grantUntil: UNTIL };
      h.prices = { 'bandleader:founder': { month: '$2.00', year: '$20.00' } };
      h.rpc['bw_checkout_offer:pro'] = offer('pro', { reason: 'granted' });
      h.rpc.bw_founder_status = status({ bandleader_founder: true });
    });

    it('Bandleader on sale: its buttons, and from when Pro can be chosen for this band', async () => {
      h.rpc['bw_checkout_offer:bandleader'] = offer('bandleader', { ok: true, reason: null, offering: 'founder' });
      h.rpc.bw_bandleader_offer = { eligible: true, cap: 5, account: null, bands: bands({ paid_by: 'bandwith', founding_until: UNTIL }) };
      render(<PlanSection />);
      expect(await screen.findByRole('button', { name: '$2.00 a month' })).toBeEnabled();
      expect(await screen.findByTestId('plan-choose-from')).toHaveTextContent('You can choose Pro for this band from April 1, 2027.');
    });

    it('already paying Bandleader: it takes this band that day, nothing else to buy', async () => {
      h.rpc['bw_checkout_offer:bandleader'] = offer('bandleader', { reason: 'already_paid' });
      const paid = (o: Any = {}) => ({ eligible: true, cap: 5, account: { status: 'active', ...o }, bands: bands({ paid_by: 'me', covered: true }) });
      h.rpc.bw_bandleader_offer = paid();
      render(<PlanSection />);
      expect(await screen.findByTestId('plan-choose-from')).toHaveTextContent('Your Bandleader plan covers this band from April 1, 2027.');
      // Not when it ends before that day, or has no room.
      for (const o of [paid({ cancel_at: '2027-03-01T00:00:00Z' }), { ...paid(), cap: 1 }]) {
        cleanup();
        h.rpc.bw_bandleader_offer = o;
        render(<PlanSection />);
        expect(await screen.findByTestId('plan-choose-from')).toHaveTextContent('You can choose a plan from April 1, 2027.');
      }
    });

    it('slow answers: no Manage subscription and no line that turns into something else', async () => {
      let founder = () => {};
      let leader = () => {};
      h.founderWait = new Promise((r) => (founder = r));
      h.leaderWait = new Promise((r) => (leader = r));
      h.rpc['bw_checkout_offer:bandleader'] = offer('bandleader', { ok: true, reason: null, offering: 'founder' });
      h.rpc.bw_bandleader_offer = { eligible: true, cap: 5, account: null, bands: bands({ paid_by: 'bandwith' }) };
      render(<PlanSection />);
      await new Promise((r) => setTimeout(r, 20));
      expect(screen.queryByTestId('plan-manage')).toBeNull();
      founder();
      await new Promise((r) => setTimeout(r, 20));
      expect(screen.queryByTestId('plan-choose-from')).toBeNull();
      leader();
      expect(await screen.findByTestId('plan-choose-from')).toHaveTextContent('You can choose Pro for this band from April 1, 2027.');
      expect(screen.queryByTestId('plan-manage')).toBeNull();
    });
  });
});
