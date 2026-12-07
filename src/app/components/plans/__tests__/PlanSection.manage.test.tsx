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
  hasOne: false,
  buyInStore: vi.fn(),
  storeManageUrl: vi.fn(async (s: string) => (s === 'apple' ? 'https://apps.apple.com/account/subscriptions' : 'https://play.google.com/store/account/subscriptions')),
  openExternal: vi.fn(async () => {}),
  portalUrl: vi.fn(async () => null),
}));

vi.mock('@capacitor/core', async (orig) => ({
  ...(await orig<typeof import('@capacitor/core')>()),
  Capacitor: { getPlatform: () => (h.store === 'google' ? 'android' : 'ios'), isNativePlatform: () => true },
}));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ selectedBand: { id: 'b2', name: 'App Review Band' } }) }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => h.ent, invalidatePlan: vi.fn(async () => {}) }));
vi.mock('@/lib/trial', () => ({ useTrialOffer: () => null, startTrial: vi.fn() }));
vi.mock('@/lib/bandleader', () => ({ useBandleaderOffer: () => ({ eligible: true }), bandleaderAdvice: () => null }));
vi.mock('@/lib/founding', () => ({ useFounderStatus: () => null, founderLines: () => null }));
vi.mock('@/lib/planText', () => ({
  PLAN_SITE_URL: 'https://bandwith.fun/pricing',
  noticeDate: () => '',
  planLine: () => 'Free',
  planName: () => 'Free',
  planNotice: () => null,
  planUsageRows: () => [],
}));
vi.mock('@/lib/checkout', () => ({
  checkoutHere: () => false,
  checkoutOpen: (o: unknown) => !!o,
  openCheckout: vi.fn(),
  portalUrl: h.portalUrl,
  sandboxNoteShown: () => false,
  useCheckoutOffer: (_band: string | null, plan: string, on: boolean) => (on ? { ok: true, reason: null, plan, offering: 'standard', sandbox: false } : null),
}));
vi.mock('@/lib/storePurchase', () => ({
  STORE_MANAGE_URL: { apple: 'https://apps.apple.com/account/subscriptions', google: 'https://play.google.com/store/account/subscriptions' },
  buyInStore: h.buyInStore,
  restoreInStore: vi.fn(async () => ({ status: 'done' })),
  storeHere: () => h.store,
  storeManageUrl: h.storeManageUrl,
  useStoreHasOne: () => h.hasOne,
  useStorePrices: () => ({}),
}));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: h.openExternal }));
vi.mock('@/app/components/legal/LegalSheet', () => ({ LegalSheet: () => null }));
vi.mock('../BandleaderCard', () => ({ BandleaderCard: () => null }));

import { PlanSection } from '../PlanSection';

const APPLE_HAS_ONE = 'This account already has an App Store subscription. Use Manage subscription to change it.';
const PLAY_HAS_ONE = 'This account already pays for this plan. Use Manage subscription to change it.';
const manageRow = () => screen.queryByTestId('plan-manage');

beforeEach(() => {
  h.ent = { plan: 'free', isAdmin: true, isPayer: false, source: null, enforced: true, checkout: true };
  h.store = 'apple';
  h.hasOne = false;
  h.buyInStore.mockReset();
  h.storeManageUrl.mockClear();
  h.openExternal.mockClear();
  h.portalUrl.mockClear();
});
afterEach(cleanup);

const buyBandleaderMonthly = () => {
  const card = screen.getByTestId('plan-checkout');
  const leader = within(card.querySelector('[data-plan="bandleader"]') as HTMLElement);
  fireEvent.click(leader.getByRole('button', { name: 'Monthly' }));
};

describe('Plan: Manage subscription is never out of reach in the store apps', () => {
  it('a free band shows no Manage row while the App Store account has none of our plans', () => {
    render(<PlanSection />);
    expect(manageRow()).toBeNull();
  });

  it('iOS, "already has an App Store subscription": Manage subscription sits right with the message and opens the store', async () => {
    h.buyInStore.mockResolvedValue({ status: 'error', error: APPLE_HAS_ONE, manage: true });
    render(<PlanSection />);
    buyBandleaderMonthly();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(APPLE_HAS_ONE);
    const row = manageRow();
    expect(row).not.toBeNull();
    expect(row).toHaveTextContent('Manage subscription');
    // Right with the message: the next element after it.
    expect(alert.nextElementSibling).toBe(row);
    fireEvent.click(row!);
    await waitFor(() => expect(h.openExternal).toHaveBeenCalledWith('https://apps.apple.com/account/subscriptions'));
    expect(h.storeManageUrl).toHaveBeenCalledWith('apple');
    expect(h.portalUrl).not.toHaveBeenCalled();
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
});
