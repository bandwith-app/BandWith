import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/**
 * TestFlight 12-07: the payer's Apple ID already has a BandWith subscription
 * (Pro on band 1). On band 2, still on Free, buying Bandleader answers
 * "use Manage subscription", but the Manage row only showed for a band paid
 * through the store: a dead end (and a likely App Review rejection). The
 * store's Manage subscription must sit right with that message, and show by
 * itself whenever the App Store account already has one of our plans.
 */
const h = vi.hoisted(() => ({
  ent: { plan: 'free', isAdmin: true, isPayer: false, source: null as string | null, enforced: true, checkout: true },
  store: 'apple' as 'apple' | 'google' | null,
  platform: null as string | null,
  // What bw_checkout_offer answers per plan: open, refused (closed) or still loading (null).
  offers: { pro: 'open', bandleader: 'open' } as Record<string, 'open' | 'closed' | null>,
  hasOne: false,
  buyInStore: vi.fn(),
  storeManageUrl: vi.fn(async (s: string) => (s === 'apple' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions')),
  openExternal: vi.fn(async (_url: string) => {}),
  portalUrl: vi.fn(async () => null),
  invalidatePlan: vi.fn(async () => {}),
  hasOneKeys: [] as string[],
  band: 'b2',
  playBuild: false,
  web: false,
  webPrices: {} as Record<string, { month?: string; year?: string; yearSaves?: number }>,
  // The store's Manage subscription; the page by default, as on Android.
  openStoreManage: vi.fn(async (s: string) => {
    await h.openExternal(await h.storeManageUrl(s));
    return 'page';
  }),
}));

vi.mock('@capacitor/core', async (orig) => ({
  ...(await orig<typeof import('@capacitor/core')>()),
  Capacitor: { getPlatform: () => h.platform ?? (h.store === 'google' ? 'android' : 'ios'), isNativePlatform: () => true },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ selectedBand: { id: h.band, name: 'App Review Band' } }) }));
vi.mock('@/lib/usePlan', () => ({ planAccount: () => null, usePlan: () => h.ent, invalidatePlan: h.invalidatePlan }));
vi.mock('@/lib/trial', () => ({ useTrialOffer: () => null, startTrial: vi.fn() }));
vi.mock('@/lib/bandleader', () => ({ bandleaderTakesOver: () => false, useBandleaderOffer: () => ({ eligible: true, cap: 5 }), bandleaderAdvice: () => null }));
vi.mock('@/lib/founding', () => ({ useFounderStatus: () => null, founderLines: () => null, founderCheckoutNote: () => 'The price and any taxes show before you pay.' }));
vi.mock('@/lib/planText', () => ({
  chooseFrom: () => null,
  PLAN_SITE_URL: 'https://bandwith.fun/pricing',
  noticeDate: () => '',
  planLine: () => 'Free',
  ownPlanLine: () => null,
  planName: () => 'Free',
  planStart: () => null,
  planUsageRows: () => [],
  planIncludes: (plan: string, _ent: unknown, bands?: number | null) => `includes ${plan} ${bands ?? ''}`.trim(),
}));
vi.mock('@/lib/checkout', () => ({
  checkoutHere: () => h.web,
  useWebPrices: (_band: unknown, _offers: unknown, on: boolean) => (on ? h.webPrices : {}),
  checkoutRefusal: () => '',
  checkoutOpen: (o: { ok?: boolean } | null) => !!o?.ok,
  openCheckout: vi.fn(),
  portalUrl: h.portalUrl,
  sandboxNoteShown: () => false,
  offerFailed: () => false,
  useCheckoutOffer: (_band: string | null, plan: string, on: boolean) => {
    const state = on ? h.offers[plan] : null;
    return state ? { ok: state === 'open', reason: state === 'open' ? null : 'already_paid', plan, offering: 'standard', sandbox: false } : null;
  },
}));
vi.mock('@/lib/storePurchase', () => ({
  STORE_MANAGE_URL: { apple: 'https://apps.apple.com/account/subscriptions', google: 'https://play.google.com/store/account/subscriptions' },
  buyInStore: h.buyInStore,
  restoreInStore: vi.fn(async () => ({ status: 'none' })),
  storeFor: (p: string) => (p === 'ios' ? 'apple' : p === 'android' ? 'google' : null),
  storeHere: () => h.store,
  storeManageUrl: h.storeManageUrl,
  storeHasNone: () => false,
  useStoreHasOne: (_s: unknown, key: string) => {
    h.hasOneKeys.push(key);
    return h.hasOne;
  },
  priceNeeded: true,
  pricesWhole: () => true,
  useStorePrices: (s: unknown, offers: { plan: string }[]) => ({ prices: !s ? {} : Object.fromEntries(offers.map((o) => [o.plan, { month: '$1.00', year: '$10.00' }])), loading: false, retry: () => {} }),
}));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: h.openExternal }));
vi.mock('@/lib/androidStore', () => ({ isPlayBuild: () => h.playBuild }));
vi.mock('@/lib/storeManage', () => ({ openStoreManage: h.openStoreManage }));
vi.mock('@/app/components/legal/LegalSheet', () => ({ LegalSheet: () => null }));
vi.mock('../BandleaderCard', () => ({ BandleaderCard: () => null }));
vi.mock('../OtherSubscriptions', () => ({ OtherSubscriptions: () => null }));

import { PlanSection } from '../PlanSection';

const APPLE_HAS_ONE = 'This account already has an App Store subscription. Use Manage subscription to change it.';
const PLAY_HAS_ONE = 'This account already pays for this plan. Use Manage subscription to change it.';
const manageRow = () => screen.queryByTestId('plan-manage');

beforeEach(() => {
  h.ent = { plan: 'free', isAdmin: true, isPayer: false, source: null, enforced: true, checkout: true };
  h.store = 'apple';
  h.platform = null;
  h.playBuild = false;
  h.web = false;
  h.webPrices = {};
  h.offers = { pro: 'open', bandleader: 'open' };
  h.hasOne = false;
  h.buyInStore.mockReset();
  h.storeManageUrl.mockClear();
  h.openExternal.mockClear();
  h.portalUrl.mockClear();
  h.invalidatePlan.mockClear();
  h.openStoreManage.mockReset().mockImplementation(async (s: string) => {
    await h.openExternal(await h.storeManageUrl(s));
    return 'page';
  });
  h.hasOneKeys = [];
  h.band = 'b2';
});
afterEach(cleanup);

const buyBandleaderMonthly = () => {
  const card = screen.getByTestId('plan-checkout');
  const leader = within(card.querySelector('[data-plan="bandleader"]') as HTMLElement);
  fireEvent.click(leader.getByRole('button', { name: '$1.00 a month' }));
};

describe('Plan: Manage subscription is never out of reach in the store apps', () => {
  it('a free band shows no Manage row while the App Store account has none of our plans', () => {
    render(<PlanSection />);
    expect(manageRow()).toBeNull();
  });

  // Owner test 12-23 (iPad): on Pro, the Bandleader price ended in a red error.
  it('iOS, the account has one of our plans: a price opens the App Store’s own sheet, no error, and reads the plan again', async () => {
    h.buyInStore.mockResolvedValue({ status: 'error', error: APPLE_HAS_ONE, manage: true });
    h.openStoreManage.mockImplementationOnce(async () => 'sheet');
    render(<PlanSection />);
    buyBandleaderMonthly();
    await waitFor(() => expect(h.openStoreManage).toHaveBeenCalledWith('apple'));
    await waitFor(() => expect(h.invalidatePlan).toHaveBeenCalledWith('b2'));
    expect(await screen.findByRole('status')).toHaveTextContent(APPLE_HAS_ONE);
    expect(screen.queryByRole('alert')).toBeNull();
    // Closed without a change: the row is there to open it again, right above the reason.
    expect(manageRow()).toHaveTextContent('Manage subscription');
    expect(manageRow()!.nextElementSibling).toBe(screen.getByRole('status'));
    fireEvent.click(manageRow()!);
    await waitFor(() => expect(h.openStoreManage).toHaveBeenCalledTimes(2));
  });

  it('iOS, no sheet: the price opens the App Store page, still no error', async () => {
    h.buyInStore.mockResolvedValue({ status: 'error', error: APPLE_HAS_ONE, manage: true });
    render(<PlanSection />);
    buyBandleaderMonthly();
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://apps.apple.com/account/subscriptions'));
    expect(await screen.findByRole('status')).toHaveTextContent(APPLE_HAS_ONE);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(h.portalUrl).not.toHaveBeenCalled();
  });

  it('iOS: once the new plan is here, the reason goes away', async () => {
    h.ent = { plan: 'pro', isAdmin: true, isPayer: true, source: 'apple', enforced: true, checkout: true };
    h.offers = { pro: 'closed', bandleader: 'open' };
    h.buyInStore.mockResolvedValue({ status: 'error', error: APPLE_HAS_ONE, manage: true });
    h.openStoreManage.mockImplementationOnce(async () => 'sheet');
    const { rerender } = render(<PlanSection />);
    buyBandleaderMonthly();
    await screen.findByRole('status');
    h.ent = { ...h.ent, plan: 'bandleader' } as typeof h.ent;
    rerender(<PlanSection />);
    await waitFor(() => expect(screen.queryByRole('status')).toBeNull());
    expect(manageRow()).not.toBeNull();
  });

  it('iOS: the new plan arrives while the sheet is still open → nothing left to say', async () => {
    h.ent = { plan: 'pro', isAdmin: true, isPayer: true, source: 'apple', enforced: true, checkout: true };
    h.offers = { pro: 'closed', bandleader: 'open' };
    h.buyInStore.mockResolvedValue({ status: 'error', error: APPLE_HAS_ONE, manage: true });
    let close!: () => void;
    h.openStoreManage.mockImplementationOnce(() => new Promise((r) => (close = () => r('sheet'))));
    const { rerender } = render(<PlanSection />);
    buyBandleaderMonthly();
    await waitFor(() => expect(h.openStoreManage).toHaveBeenCalled());
    h.ent = { ...h.ent, plan: 'bandleader' } as typeof h.ent;
    rerender(<PlanSection />);
    close();
    await waitFor(() => expect(h.invalidatePlan).toHaveBeenCalledWith('b2'));
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('iOS: another band is open when the sheet closes → nothing is said on it', async () => {
    h.buyInStore.mockResolvedValue({ status: 'error', error: APPLE_HAS_ONE, manage: true });
    let close!: () => void;
    h.openStoreManage.mockImplementationOnce(() => new Promise((r) => (close = () => r('sheet'))));
    const { rerender } = render(<PlanSection />);
    buyBandleaderMonthly();
    await waitFor(() => expect(h.openStoreManage).toHaveBeenCalled());
    h.band = 'b3';
    rerender(<PlanSection />);
    close();
    await waitFor(() => expect(h.invalidatePlan).toHaveBeenCalledWith('b2'));
    expect(screen.queryByRole('status')).toBeNull();
    expect(manageRow()).toBeNull();
  });

  it('Android: a plan change leaves the message and its Manage row together', async () => {
    h.store = 'google';
    h.buyInStore.mockResolvedValue({ status: 'error', error: PLAY_HAS_ONE, manage: true });
    const { rerender } = render(<PlanSection />);
    buyBandleaderMonthly();
    await screen.findByRole('alert');
    h.ent = { ...h.ent, plan: 'pro' } as typeof h.ent;
    rerender(<PlanSection />);
    expect(screen.getByRole('alert')).toHaveTextContent(PLAY_HAS_ONE);
    expect(manageRow()).not.toBeNull();
  });

  it('iOS: the App Store cannot be opened → the button is free again and the row is there', async () => {
    h.buyInStore.mockResolvedValue({ status: 'error', error: APPLE_HAS_ONE, manage: true });
    h.openStoreManage.mockImplementationOnce(async () => { throw new Error('no page'); });
    render(<PlanSection />);
    buyBandleaderMonthly();
    expect(await screen.findByRole('status')).toHaveTextContent(APPLE_HAS_ONE);
    expect(manageRow()).not.toBeNull();
    const card = screen.getByTestId('plan-checkout');
    await waitFor(() => within(card).getAllByRole('button').forEach((b) => expect(b).toBeEnabled()));
  });

  it('iOS: the App Store account already has one of our plans → Manage subscription shows before any tap', async () => {
    h.hasOne = true;
    render(<PlanSection />);
    expect(manageRow()).toHaveTextContent('Manage subscription');
    fireEvent.click(manageRow()!);
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://apps.apple.com/account/subscriptions'));
  });

  it('Android, Google Play "already pays for this plan": the same way out', async () => {
    h.store = 'google';
    h.buyInStore.mockResolvedValue({ status: 'error', error: PLAY_HAS_ONE, manage: true });
    render(<PlanSection />);
    buyBandleaderMonthly();
    await screen.findByRole('alert');
    fireEvent.click(manageRow()!);
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://play.google.com/store/account/subscriptions'));
  });

  it('any other store error offers no Manage row', async () => {
    h.buyInStore.mockResolvedValue({ status: 'error', error: 'Could not complete the purchase. Try again.' });
    render(<PlanSection />);
    buyBandleaderMonthly();
    await screen.findByRole('alert');
    expect(manageRow()).toBeNull();
  });

  it('the band paid through the App Store keeps its own Manage subscription', async () => {
    h.ent = { plan: 'pro', isAdmin: true, isPayer: true, source: 'apple', enforced: true, checkout: true };
    render(<PlanSection />);
    fireEvent.click(manageRow()!);
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://apps.apple.com/account/subscriptions'));
  });

  /*
   * TestFlight 202612071330 (12-07): the build had no RevenueCat key, so the
   * store purchase was off. On a review band (plans on) the admin saw no buy
   * button and no Manage row: neither a way to buy nor a way to manage.
   */
  it('iOS build without the store key: an admin with plans on still gets Manage subscription', async () => {
    h.store = null;
    h.platform = 'ios';
    render(<PlanSection />);
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
    expect(manageRow()).toHaveTextContent('Manage subscription');
    fireEvent.click(manageRow()!);
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://apps.apple.com/account/subscriptions'));
    expect(h.storeManageUrl).toHaveBeenCalledWith('apple');
    expect(h.portalUrl).not.toHaveBeenCalled();
  });

  it('iOS: the server refuses both plans → Manage subscription instead of an empty screen', async () => {
    h.offers = { pro: 'closed', bandleader: 'closed' };
    render(<PlanSection />);
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
    fireEvent.click(manageRow()!);
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://apps.apple.com/account/subscriptions'));
  });

  it('no Manage row flashes while the offers are still loading', () => {
    h.offers = { pro: null, bandleader: null };
    render(<PlanSection />);
    expect(manageRow()).toBeNull();
  });

  it('plans still off (beta): no Manage row on a free band', () => {
    h.ent = { plan: 'free', isAdmin: true, isPayer: false, source: null, enforced: false, checkout: false };
    h.store = null;
    h.platform = 'ios';
    render(<PlanSection />);
    expect(manageRow()).toBeNull();
  });

  it('a band paid on the web never points its iOS admin to the App Store', () => {
    h.ent = { plan: 'pro', isAdmin: true, isPayer: true, source: 'paddle', enforced: true, checkout: true };
    h.offers = { pro: 'closed', bandleader: 'closed' };
    render(<PlanSection />);
    expect(manageRow()).toBeNull();
  });

  it('members who are not admins see no Manage row', () => {
    h.ent = { plan: 'free', isAdmin: false, isPayer: false, source: null, enforced: true, checkout: false };
    h.store = null;
    h.platform = 'ios';
    render(<PlanSection />);
    expect(manageRow()).toBeNull();
  });

  it('Android build without the store key that links to the web checkout: the link is the way out, no Manage row', () => {
    h.store = null;
    h.platform = 'android';
    render(<PlanSection />);
    expect(manageRow()).toBeNull();
  });

  // Google Play: an admin is never sent to the web to pay (Play payments policy); with no key
  // in the build there is nothing to buy, and Manage subscription is the way out.
  it('Play build without the store key: no web link, Manage subscription instead', () => {
    h.store = null;
    h.platform = 'android';
    h.playBuild = true;
    render(<PlanSection />);
    expect(screen.queryByText('See the plans on the web')).toBeNull();
    expect(manageRow()).not.toBeNull();
  });

  /*
   * TestFlight 202612071403: the App Store page lists no TestFlight or sandbox
   * subscription. On iOS the row opens StoreKit's sheet, and once it closes
   * the screen asks the store and the plan again (an upgrade shows at once).
   */
  it('iOS: the row opens the store’s own sheet, then reads the store and the plan again', async () => {
    h.hasOne = true;
    let close!: () => void;
    h.openStoreManage.mockImplementationOnce(() => new Promise((r) => (close = () => r('sheet'))));
    render(<PlanSection />);
    const before = h.hasOneKeys[h.hasOneKeys.length - 1];
    fireEvent.click(manageRow()!);
    await waitFor(() => expect(h.openStoreManage).toHaveBeenCalledWith('apple'));
    expect(h.openExternal).not.toHaveBeenCalled();
    expect(h.invalidatePlan).not.toHaveBeenCalled();
    close();
    await waitFor(() => expect(h.invalidatePlan).toHaveBeenCalledWith('b2'));
    expect(h.hasOneKeys[h.hasOneKeys.length - 1]).not.toBe(before);
  });
});

describe('Plan: the card says what each plan gives (App Store 3.1.2(c))', () => {
  it('one line under each name, with the server’s number of bands for Bandleader', () => {
    render(<PlanSection />);
    const card = screen.getByTestId('plan-checkout');
    expect(card.querySelector('[data-plan="pro"]')).toHaveTextContent('includes pro');
    expect(card.querySelector('[data-plan="bandleader"]')).toHaveTextContent('includes bandleader 5');
  });
});

// UX audit 12-15, E-5: the web shows the prices before Paddle opens.
describe('web checkout prices (E-5)', () => {
  it('the buttons carry the price and the yearly saving', () => {
    h.store = null;
    h.platform = 'web';
    h.web = true;
    h.webPrices = { pro: { month: '$14.99', year: '$149.00', yearSaves: 17 } };
    render(<PlanSection />);
    const pro = within(screen.getByTestId('plan-checkout')).getAllByRole('button');
    expect(pro.map((b) => b.textContent)).toEqual(expect.arrayContaining(['$14.99 a month', '$149.00 a year · save 17%']));
  });

  it('while the preview loads or fails: Monthly / Yearly', () => {
    h.store = null;
    h.platform = 'web';
    h.web = true;
    render(<PlanSection />);
    const labels = within(screen.getByTestId('plan-checkout')).getAllByRole('button').map((b) => b.textContent);
    expect(labels).toEqual(expect.arrayContaining(['Monthly', 'Yearly']));
  });
});

// UX audit 12-15 E-3: someone who pays but is no longer an admin kept being charged with no way
// to stop it in the app: every store control was for admins only.
describe('Plan: the payer manages the subscription, admin or not', () => {
  it('a member who pays through the App Store gets Manage subscription, and nothing to buy', async () => {
    h.ent = { plan: 'pro', isAdmin: false, isPayer: true, source: 'apple', enforced: true, checkout: true };
    render(<PlanSection />);
    const row = manageRow();
    expect(row).not.toBeNull();
    expect(row).toHaveTextContent('Manage subscription');
    expect(screen.queryByTestId('plan-checkout')).toBeNull();
    fireEvent.click(row!);
    await waitFor(() => expect(h.openStoreManage).toHaveBeenCalledWith('apple'));
  });

  it('a member who does not pay gets no store controls', () => {
    h.ent = { plan: 'pro', isAdmin: false, isPayer: false, source: 'apple', enforced: true, checkout: true };
    render(<PlanSection />);
    expect(manageRow()).toBeNull();
  });
});
