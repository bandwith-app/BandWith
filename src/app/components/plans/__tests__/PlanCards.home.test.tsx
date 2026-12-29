import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

/** Walk 12-28: the refused card on Home for whoever pays (G5), the founding price that ends (G7), what Free is limited to (G12). */
const h = vi.hoisted(() => ({
  ent: null as unknown,
  founder: null as unknown,
  door: 'portal' as string | null,
  openBilling: vi.fn(async (_s: unknown, _b: string) => 'portal' as string | null),
}));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false, supabase: {} }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => h.ent }));
vi.mock('@/lib/planArrival', () => ({ usePaymentOnItsWay: () => ({ payment: null }) }));
vi.mock('@/lib/founding', () => ({ useFounderStatus: (_b: string, on: boolean) => (on ? h.founder : null) }));
vi.mock('@/lib/billingDoor', () => ({ billingDoor: () => h.door, openBilling: h.openBilling }));

import { CardRefusedCard } from '../CardRefusedCard';
import { PlanCard } from '../PlanCard';
import { PlanEndingCard } from '../PlanEndingCard';
import { PlansAhead } from '../PlansAhead';
import { PUBLIC_LIMITS as LIMITS } from '@/lib/plans';

const refused = (state: string, over = {}) => ({
  enforced: true, plan: state === 'unpaid' ? 'free' : 'pro', source: 'paddle', status: 'past_due', isAdmin: false, isPayer: true, limits: {}, usage: {},
  billing: { plan: 'pro', source: 'paddle', state, until: '2027-02-07T12:00:00Z', renewsAt: null, holds: true }, ...over,
});
const card = () => screen.queryByTestId('plan-card-refused-home');

beforeEach(() => {
  localStorage.clear();
  h.door = 'portal';
  h.founder = null;
  h.openBilling.mockClear();
});
afterEach(cleanup);

describe('the refused card on Home', () => {
  it('a payer who is no admin: the last day and the way to the card; it can’t be put away', async () => {
    h.ent = refused('card_refused');
    render(<CardRefusedCard bandId="b1" />);
    expect(card()!.textContent).toContain('Update the card by February 7, 2027 to keep Pro.');
    expect(within(card()!).queryByRole('button', { name: 'Dismiss plan reminder' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Update card' }));
    await waitFor(() => expect(h.openBilling).toHaveBeenCalledWith('paddle', 'b1'));
  });
  it('the plan is off by now: says so, and can be put away for good', () => {
    h.ent = refused('unpaid');
    render(<CardRefusedCard bandId="b1" />);
    expect(card()!.textContent).toContain('so Pro is off. Update the card to turn it back on.');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss plan reminder' }));
    expect(card()).toBeNull();
    cleanup();
    render(<CardRefusedCard bandId="b1" />);
    expect(card()).toBeNull();
  });
  it('bought where this device can’t open it: to the plan’s page', async () => {
    h.ent = refused('card_refused');
    h.door = null;
    const onOpenPlan = vi.fn();
    render(<CardRefusedCard bandId="b1" onOpenPlan={onOpenPlan} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'See your plan' })); });
    expect(onOpenPlan).toHaveBeenCalled();
    expect(h.openBilling).not.toHaveBeenCalled();
  });
  it('nobody else sees it, nor before the plans start', () => {
    for (const ent of [null, refused('active'), refused('card_refused', { billing: null, isAdmin: true }), refused('card_refused', { enforced: false })]) {
      h.ent = ent;
      render(<CardRefusedCard bandId="b1" />);
      expect(card()).toBeNull();
      cleanup();
    }
  });
});

// Second walk 12-28, G7: beside its own page (tablet, Duo) the card's lime button led to what was already open.
describe('the plan card', () => {
  it('has its Upgrade button on a list, and none next to the plan it opens', () => {
    h.ent = { enforced: true, plan: 'free', source: null, status: null, isAdmin: true, isPayer: false, limits: {}, usage: {} };
    render(<PlanCard bandId="b1" bandName="Velvet Static" onOpen={() => {}} />);
    expect(screen.getByTestId('plan-card-upgrade')).toBeTruthy();
    cleanup();
    render(<PlanCard bandId="b1" bandName="Velvet Static" onOpen={() => {}} selected />);
    expect(screen.queryByTestId('plan-card-upgrade')).toBeNull();
  });
});

describe('Pro offered by BandWith is ending', () => {
  const inDays = (n: number) => new Date(Date.now() + n * 86400e3).toISOString();
  const grant = () => ({ enforced: true, plan: 'pro', source: 'grant', status: 'active', isAdmin: true, limits: {}, usage: {}, grantUntil: inDays(5), trialEndsAt: null });
  it('a founding band: the price goes too, so choose by that day', () => {
    h.ent = grant();
    h.founder = { founder: true };
    render(<PlanEndingCard bandId="b1" />);
    expect(screen.getByTestId('plan-ending').textContent).toMatch(/Choose a plan by .+ to keep the founding price/);
  });
  it('another band: as before', () => {
    h.ent = grant();
    h.founder = { founder: false };
    render(<PlanEndingCard bandId="b1" />);
    expect(screen.getByTestId('plan-ending').textContent).toMatch(/Pro offered by BandWith ends on .+Then the band is on Free/);
  });
});

describe('before the plans start', () => {
  it('says what Free is limited to, from the plans’ own numbers', () => {
    render(<PlansAhead plans={['pro']} prices={{}} />);
    const text = screen.getByTestId('plans-ahead-free').textContent!;
    expect(text).toContain(`Client events a month${LIMITS.free.clientEvents}`);
    expect(text).toContain(`Admins${LIMITS.free.admins}`);
    expect(text).toContain('Free bands you can run as admin');
    // Free is not every tool: the click on one side is Pro's.
    expect(text).toContain('Click apart from the backing trackWith Pro');
    expect(text).not.toMatch(/every tool/i);
  });
});
