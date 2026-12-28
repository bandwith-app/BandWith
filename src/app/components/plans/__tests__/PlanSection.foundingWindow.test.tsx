import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';

/**
 * Feedback 12-20 #174 (migration 280): a founding band can subscribe at the
 * founding price during its free months. The payment starts at once and ends
 * the free months, so the checkout says so before the buyer pays, on the web
 * and in the store apps alike. Outside the months the note is as before.
 */
const h = vi.hoisted(() => ({
  ent: { plan: 'pro', isAdmin: true, isPayer: false, source: 'grant' as string | null, enforced: true, checkout: true },
  status: { founder: true, partner: false, windowUntil: null as string | null, bandleaderFounder: true },
  offering: 'founder' as 'founder' | 'standard',
  store: null as 'apple' | 'google' | null,
}));

vi.mock('@capacitor/core', async (orig) => ({
  ...(await orig<typeof import('@capacitor/core')>()),
  Capacitor: { getPlatform: () => (h.store === 'apple' ? 'ios' : h.store === 'google' ? 'android' : 'web'), isNativePlatform: () => !!h.store },
}));
vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: false }));
vi.mock('@/lib/BandContext', () => ({ useOptionalBand: () => ({ selectedBand: { id: 'b1', name: 'Velvet Static' } }) }));
vi.mock('@/lib/usePlan', () => ({ planAccount: () => null, usePlan: () => h.ent, invalidatePlan: vi.fn(async () => {}) }));
vi.mock('@/lib/trial', () => ({ useTrialOffer: () => null, startTrial: vi.fn() }));
vi.mock('@/lib/bandleader', () => ({ bandleaderTakesOver: () => false, useBandleaderOffer: () => ({ eligible: false, cap: 5 }), bandleaderAdvice: () => null }));
vi.mock('@/lib/founding', async (orig) => ({
  ...(await orig<typeof import('@/lib/founding')>()),
  useFounderStatus: () => h.status,
}));
vi.mock('@/lib/planText', async (orig) => ({
  ...(await orig<typeof import('@/lib/planText')>()),
  planLine: () => 'Pro',
  planName: () => 'Pro',
  planStart: () => null,
  planUsageRows: () => [],
  planIncludes: (plan: string) => `includes ${plan}`,
}));
vi.mock('@/lib/checkout', async (orig) => ({
  ...(await orig<typeof import('@/lib/checkout')>()),
  checkoutHere: () => !h.store,
  useWebPrices: () => ({}),
  useCheckoutOffer: (_band: string | null, plan: string, on: boolean) =>
    on && plan === 'pro' ? { ok: true, reason: null, plan, offering: h.offering, sandbox: false } : null,
}));
vi.mock('@/lib/storePurchase', () => ({
  buyInStore: vi.fn(),
  restoreInStore: vi.fn(),
  storeFor: (p: string) => (p === 'ios' ? 'apple' : p === 'android' ? 'google' : null),
  storeHere: () => h.store,
  storeHasNone: () => false,
  useStoreHasOne: () => false,
  priceNeeded: true,
  pricesWhole: () => true,
  useStorePrices: (s: unknown, offers: { plan: string }[]) => ({ prices: !s ? {} : Object.fromEntries(offers.map((o) => [o.plan, { month: '$1.00', year: '$10.00' }])), loading: false, retry: () => {} }),
}));
vi.mock('@/lib/nativeFiles', () => ({ openExternal: vi.fn() }));
vi.mock('@/lib/androidStore', () => ({ isPlayBuild: () => false }));
vi.mock('@/lib/storeManage', () => ({ openStoreManage: vi.fn() }));
vi.mock('@/app/components/legal/LegalSheet', () => ({ LegalSheet: () => null }));
vi.mock('../BandleaderCard', () => ({ BandleaderCard: () => null }));
vi.mock('../OtherSubscriptions', () => ({ OtherSubscriptions: () => null }));

import { PlanSection } from '../PlanSection';

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();
const IN_WINDOW = 'The founding price stays for as long as you subscribe. Subscribing ends the free months: the first payment is today. The price and any taxes show before you pay.';
const note = () => within(screen.getByTestId('plan-checkout')).getByTestId('plan-checkout-price-note');

beforeEach(() => {
  h.ent = { plan: 'pro', isAdmin: true, isPayer: false, source: 'grant', enforced: true, checkout: true };
  h.status = { founder: true, partner: false, windowUntil: inDays(60), bandleaderFounder: true };
  h.offering = 'founder';
  h.store = null;
});
afterEach(cleanup);

describe('Plan: a founding band subscribes during its free months (12-20 #174)', () => {
  it('web: Choose Pro shows, and says the founding price stays and the first payment is today', () => {
    render(<PlanSection />);
    expect(screen.getByTestId('plan-founding')).toHaveTextContent('Founding band');
    expect(screen.getByText('Choose Pro for this band')).toBeInTheDocument();
    expect(note()).toHaveTextContent(IN_WINDOW);
    expect(screen.getByRole('button', { name: 'Monthly' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Yearly' })).toBeEnabled();
  });

  it('iPhone and Android apps: the same note above the store buttons', () => {
    for (const s of ['apple', 'google'] as const) {
      h.store = s;
      render(<PlanSection />);
      expect(note()).toHaveTextContent(IN_WINDOW);
      expect(screen.getByTestId('plan-store-terms')).toBeInTheDocument();
      cleanup();
    }
  });

  it('a band already paying at the founding price: no word about free months', () => {
    h.ent = { ...h.ent, source: 'paddle', isPayer: true };
    render(<PlanSection />);
    expect(note()).toHaveTextContent('Your founding price applies. The price and any taxes show before you pay.');
  });

  it('after the window (standard price): the plain note', () => {
    h.status = { ...h.status, founder: false, windowUntil: null };
    h.offering = 'standard';
    render(<PlanSection />);
    expect(note()).toHaveTextContent('The price and any taxes show before you pay.');
    expect(note()).not.toHaveTextContent(/free months|founding/i);
  });
});
