/**
 * Feedback 12-20 #141: after "Try Pro free" the sheet closed and nothing said
 * Pro was on, nor that the refused send had not gone. Now the sheet tells the
 * refused screen (announceTrialStarted): the quote's send sheet says "Pro is
 * on" with "Send now" itself (QuoteShareModal.sendFirst1220.test.tsx); with no
 * screen to take it, the app says "Pro is on".
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, fireEvent, waitFor } from '@testing-library/react';
import type { Entitlements } from '@/lib/plans';

vi.mock('@/lib/supabase', () => ({ supabase: {}, isDemoMode: true }));
const current: Entitlements = {
  enforced: true, plan: 'free', source: null, status: null, trialEndsAt: null, grantUntil: null, isPayer: false, isAdmin: true,
  limits: { client_events_month: 1, storage_mb: 1024, admins: 1 },
  usage: { client_events_month: 1, storage_mb: 950, admins: 1 },
  checkout: false, notice: null,
};
vi.mock('@/lib/usePlan', () => ({ invalidatePlan: () => Promise.resolve(current) }));
vi.mock('@/lib/planArrival', () => ({ usePaymentOnItsWay: () => ({ payment: null, again: () => {} }) }));
const startTrial = vi.fn(async () => ({ error: null }));
vi.mock('@/lib/trial', () => ({ useTrialOffer: () => ({ days: 14 }), startTrial: (...a: unknown[]) => startTrial(...(a as [])) }));

import { PlanLimitSheet } from '../PlanLimitSheet';
import { onTrialStarted, showPlanLimit } from '@/lib/planLimit';
import { APP_TOAST_EVENT } from '@/lib/appToast';

vi.setConfig({ testTimeout: 30_000 });

let toasts: { message: string; type: string }[] = [];
const onToast = (e: Event) => toasts.push((e as CustomEvent).detail);
beforeEach(() => {
  toasts = [];
  startTrial.mockClear();
  window.addEventListener(APP_TOAST_EVENT, onToast);
});
afterEach(() => window.removeEventListener(APP_TOAST_EVENT, onToast));

const hitAndTry = async () => {
  render(<PlanLimitSheet bandId="b1" onOpenPlan={vi.fn()} />);
  await act(async () => {
    showPlanLimit({ key: 'client_events_month', used: 1, limit: 1, bandId: 'b1' });
    await Promise.resolve();
    await Promise.resolve();
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Try Pro free for 14 days' }));
  await waitFor(() => expect(startTrial).toHaveBeenCalledWith('b1'));
};

describe('PlanLimitSheet: Pro is on (#141)', () => {
  it('no screen takes it: the app says "Pro is on"', async () => {
    await hitAndTry();
    await waitFor(() => expect(toasts).toEqual([expect.objectContaining({ message: 'Pro is on', type: 'success' })]));
  });

  it('the refused screen takes it (the band and the limit): it says so itself, no second toast', async () => {
    const heard: unknown[] = [];
    const off = onTrialStarted((d, e) => {
      heard.push(d);
      e.preventDefault();
    });
    await hitAndTry();
    await waitFor(() => expect(heard).toEqual([{ bandId: 'b1', key: 'client_events_month' }]));
    expect(toasts).toEqual([]);
    off();
  });
});
