import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

/**
 * Owner, 12-13: the paid plans sat in a sub-page of Settings; they belong on
 * the first level, set apart and visible at once, like other apps do. The
 * plan card shows the band's plan at the top of the Account hub and of App
 * settings: an admin of a Free band gets an Upgrade call, a member sees the
 * plan only (no billing), and the plans switched off sell nothing.
 */
const h = vi.hoisted(() => ({
  ent: null as null | Record<string, unknown>,
  payment: null as null | { mine: boolean },
}));

vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/usePlan', () => ({ usePlan: () => h.ent }));
vi.mock('@/lib/planArrival', () => ({ usePaymentOnItsWay: (id: string | null) => ({ payment: id ? h.payment : null, again: () => {} }) }));

import { PlanCard } from '../PlanCard';

const ent = (over: Record<string, unknown> = {}) => ({
  enforced: true,
  plan: 'free',
  source: null,
  status: null,
  trialEndsAt: null,
  grantUntil: null,
  isPayer: false,
  isAdmin: true,
  limits: {},
  usage: {},
  checkout: true,
  notice: null,
  ...over,
});

beforeEach(() => {
  h.ent = ent();
  h.payment = null;
});
afterEach(cleanup);

const card = () => screen.getByTestId('plan-card');

describe('PlanCard', () => {
  // Walk 12-28 (G3, G5): the card beside the plan's page still sold a second one.
  it('just paid: the plan is on its way, no Upgrade', () => {
    h.payment = { mine: true };
    render(<PlanCard bandId="b1" bandName="Velvet Static" onOpen={vi.fn()} />);
    expect(card()).toHaveTextContent('Payment received, turning your plan on');
    expect(screen.queryByTestId('plan-card-upgrade')).toBeNull();
  });

  it('their own subscription is refused or paused: that one goes on, no Upgrade', () => {
    for (const state of ['unpaid', 'paused']) {
      h.ent = ent({ billing: { plan: 'pro', source: 'paddle', state, until: null, renewsAt: null, holds: true } });
      render(<PlanCard bandId="b1" bandName="Velvet Static" onOpen={vi.fn()} />);
      expect(screen.queryByTestId('plan-card-upgrade')).toBeNull();
      cleanup();
    }
  });

  it('admin of a Free band, plans on: the plan, the band and an Upgrade call that opens the plan', () => {
    const onOpen = vi.fn();
    render(<PlanCard bandId="b1" bandName="Velvet Static" onOpen={onOpen} />);
    expect(card()).toHaveTextContent('Velvet Static');
    expect(card()).toHaveTextContent('Free');
    expect(screen.getByTestId('plan-card-upgrade')).toHaveTextContent('Upgrade');
    fireEvent.click(card());
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('owner 12-13: Upgrade sits under the text, after the line, and spans the card', () => {
    render(<PlanCard bandId="b1" bandName="Velvet Static" onOpen={vi.fn()} />);
    const line = screen.getByText('Everything you need to play, with a few limits.');
    const upgrade = screen.getByTestId('plan-card-upgrade');
    expect(line.compareDocumentPosition(upgrade) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(upgrade.parentElement).toBe(card());
    expect(upgrade.className).toContain('w-full');
  });

  it('a member sees the plan only: no Upgrade, the admin looks after it', () => {
    h.ent = ent({ isAdmin: false });
    render(<PlanCard bandId="b1" bandName="Velvet Static" onOpen={vi.fn()} />);
    expect(card()).toHaveTextContent('Your admin manages the plan; you never pay for the band.');
    expect(screen.queryByTestId('plan-card-upgrade')).toBeNull();
  });

  it('a Pro band: its name and how it is paid, no Upgrade', () => {
    h.ent = ent({ plan: 'pro', source: 'paddle', status: 'active', isPayer: true });
    render(<PlanCard bandId="b1" bandName="Velvet Static" onOpen={vi.fn()} />);
    expect(card()).toHaveTextContent('Pro');
    expect(card()).toHaveTextContent('Paid by you.');
    expect(screen.queryByTestId('plan-card-upgrade')).toBeNull();
  });

  it('plans switched off: Free for now, nothing to sell', () => {
    h.ent = ent({ enforced: false });
    render(<PlanCard bandId="b1" bandName="Velvet Static" onOpen={vi.fn()} />);
    expect(card()).toHaveTextContent('Free for now');
    expect(screen.queryByTestId('plan-card-upgrade')).toBeNull();
  });

  it('shows as selected in a two-pane list', () => {
    render(<PlanCard bandId="b1" bandName="Velvet Static" onOpen={vi.fn()} selected />);
    expect(card()).toHaveAttribute('aria-current', 'page');
  });
});
