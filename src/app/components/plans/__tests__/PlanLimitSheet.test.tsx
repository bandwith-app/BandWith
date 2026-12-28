import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, act, fireEvent } from '@testing-library/react';
import { PUBLIC_LIMITS, type Entitlements } from '@/lib/plans';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: true }));
let current: Entitlements | null = null;
vi.mock('@/lib/usePlan', () => ({ invalidatePlan: () => Promise.resolve(current) }));
let payment: { mine: boolean } | null = null;
vi.mock('@/lib/planArrival', () => ({ usePaymentOnItsWay: (id: string | null) => ({ payment: id ? payment : null, again: () => {} }) }));
let offer: { days: number } | null = null;
vi.mock('@/lib/trial', () => ({ useTrialOffer: () => offer, startTrial: vi.fn() }));

import { PlanLimitSheet } from '../PlanLimitSheet';
import { openPlanScreen, showPlanLimit, type PlanLimitHit } from '@/lib/planLimit';

const ent = (over: Partial<Entitlements> = {}): Entitlements => ({
  enforced: true,
  plan: 'free',
  source: null,
  status: null,
  trialEndsAt: null,
  grantUntil: null,
  isPayer: false,
  isAdmin: true,
  limits: { client_events_month: 1, storage_mb: 1024, admins: 1 },
  usage: { client_events_month: 1, storage_mb: 950, admins: 1 },
  checkout: false,
  notice: null,
  ...over,
});

const show = async (hit: PlanLimitHit) => {
  await act(async () => {
    showPlanLimit(hit);
    await Promise.resolve();
    await Promise.resolve();
  });
};
const actions = () => screen.getByTestId('plan-limit-actions');
const buttons = () => Array.from(actions().querySelectorAll('button')).map((b) => b.textContent?.trim());

/** Upgrade nudges (owner 12-13): the heads-up, Upgrade to Pro, and the copy fixes. */
describe('PlanLimitSheet: upgrade nudges', () => {
  beforeEach(() => {
    current = ent();
    offer = null;
    payment = null;
  });

  it('checkout on: "Upgrade to Pro" first, it opens the plan screen, then "Not now"', async () => {
    current = ent({ checkout: true });
    const onOpenPlan = vi.fn();
    render(<PlanLimitSheet bandId="b1" onOpenPlan={onOpenPlan} />);
    await show({ key: 'client_events_month', used: 1, limit: 1 });
    expect(buttons()).toEqual(['Upgrade to Pro', 'Not now']);
    fireEvent.click(screen.getByRole('button', { name: 'Upgrade to Pro' }));
    expect(onOpenPlan).toHaveBeenCalledTimes(1);
  });

  // Walk 12-28, G13: "room for 1, and 1 are already there" said nothing of what Pro changes.
  it('a second admin on Free: Free has one, Pro has room for more', async () => {
    render(<PlanLimitSheet bandId="b1" onOpenPlan={vi.fn()} />);
    await show({ key: 'admins', used: 1, limit: 1 });
    expect(screen.getByText(`Free includes one admin. Pro has room for ${PUBLIC_LIMITS.pro.admins}. Everything already there stays.`)).toBeTruthy();
  });

  it('just paid, or a refused subscription of theirs: "See your plan", never a second purchase', async () => {
    payment = { mine: true };
    current = ent({ checkout: true });
    render(<PlanLimitSheet bandId="b1" onOpenPlan={vi.fn()} />);
    await show({ key: 'client_events_month', used: 1, limit: 1 });
    expect(buttons()).toEqual(['See your plan', 'Not now']);
    payment = null;
    current = ent({ checkout: true, billing: { plan: 'pro', source: 'paddle', state: 'unpaid', until: null, renewsAt: null, holds: true } });
    await show({ key: 'client_events_month', used: 1, limit: 1 });
    expect(buttons()).toEqual(['See your plan', 'Not now']);
  });

  it('checkout off: "See your plan", as before', async () => {
    render(<PlanLimitSheet bandId="b1" onOpenPlan={vi.fn()} />);
    await show({ key: 'client_events_month', used: 1, limit: 1 });
    expect(buttons()).toEqual(['See your plan', 'Not now']);
  });

  it('a member never gets Upgrade, even with checkout on', async () => {
    current = ent({ isAdmin: false, checkout: true });
    render(<PlanLimitSheet bandId="b1" onOpenPlan={vi.fn()} />);
    await show({ key: 'client_events_month', used: 1, limit: 1 });
    expect(buttons()).toEqual(['Close']);
  });

  // UX audit 12-15 E-4: "ask your band admin" with no name and no way to reach them.
  it('a member is told who the admin is and can message them', async () => {
    current = ent({ isAdmin: false });
    const onMessageAdmin = vi.fn();
    render(<PlanLimitSheet bandId="b1" onOpenPlan={vi.fn()} admin={{ userId: 'u-alex', name: 'Alex Kim' }} onMessageAdmin={onMessageAdmin} />);
    await show({ key: 'client_events_month', used: 1, limit: 1 });
    expect(screen.getByText('Your band’s plan has no room for this. Alex Kim, the admin, looks after the plan.')).toBeTruthy();
    expect(buttons()).toEqual(['Message', 'Close']);
    fireEvent.click(screen.getByRole('button', { name: 'Message Alex Kim' }));
    expect(onMessageAdmin).toHaveBeenCalledWith('u-alex');
  });

  it('heads-up after the month’s last client event: says when the next one opens', async () => {
    current = ent({ checkout: true });
    render(<PlanLimitSheet bandId="b1" onOpenPlan={vi.fn()} />);
    await show({ key: 'client_events_month', bandId: 'b1', used: 1, limit: 1, near: true });
    expect(screen.getByText('That was this month’s client event')).toBeTruthy();
    expect(screen.getByTestId('plan-limit-sheet').textContent).toMatch(/Free includes one client event a month\. The next one opens on [A-Z][a-z]+ 1\. Pro has no monthly limit on client events\./);
    expect(screen.getByTestId('plan-limit-sheet').getAttribute('data-near')).toBe('true');
    expect(buttons()).toEqual(['Upgrade to Pro', 'Not now']);
  });

  it('heads-up near full storage: the amounts, files stay', async () => {
    render(<PlanLimitSheet bandId="b1" onOpenPlan={vi.fn()} />);
    await show({ key: 'storage_mb', bandId: 'b1', used: 950, limit: 1024, near: true });
    expect(screen.getByText('Your band’s storage is almost full')).toBeTruthy();
    expect(screen.getByTestId('plan-limit-sheet').textContent).toContain('Your band uses 0.9 of 1 GB.');
  });

  it('the heads-up never offers the trial (that stays for the first limit reached)', async () => {
    offer = { days: 14 };
    render(<PlanLimitSheet bandId="b1" onOpenPlan={vi.fn()} />);
    await show({ key: 'storage_mb', bandId: 'b1', used: 950, limit: 1024, near: true });
    expect(buttons()).toEqual(['See your plan', 'Not now']);
  });

  it('a second Free band: the real number of Free bands, not "one"', async () => {
    render(<PlanLimitSheet bandId={null} onOpenPlan={vi.fn()} />);
    await show({ key: 'bands_as_admin', used: 2, limit: 2 });
    expect(screen.getByText('No room for another Free band')).toBeTruthy();
    expect(screen.getByTestId('plan-limit-sheet').textContent).toContain('Your account already runs 2 Free bands as admin.');
    expect(screen.queryByText('One Free band per account')).toBeNull();
  });

  it('a heads-up that reaches a member is not shown at all', async () => {
    current = ent({ isAdmin: false });
    render(<PlanLimitSheet bandId="b1" onOpenPlan={vi.fn()} />);
    await show({ key: 'client_events_month', bandId: 'b1', used: 1, limit: 1, near: true });
    expect(screen.queryByTestId('plan-limit-sheet')).toBeNull();
  });

  it('openPlanScreen (Analytics, anywhere) opens the plan screen', () => {
    const onOpenPlan = vi.fn();
    render(<PlanLimitSheet bandId="b1" onOpenPlan={onOpenPlan} />);
    act(() => openPlanScreen());
    expect(onOpenPlan).toHaveBeenCalledTimes(1);
  });
});
