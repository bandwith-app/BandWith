// The real sign-up flow and its provider, with the account changing under them.
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, act, screen, cleanup, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  user: null as { id: string; email: string } | null,
  previews: 0,
  accountDone: null as null | (() => void),
  finish: null as null | (() => void),
  steps: null as null | ReturnType<typeof import('@/lib/OnboardingContext').useOnboarding>,
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: h.user, isAuthenticated: !!h.user, loading: false, authError: null, refreshProfile: async () => {}, signOut: async () => ({ error: null }) }),
}));
vi.mock('@/lib/supabase', () => {
  const answer = { data: { sub_tier: 'single_band' }, error: null };
  const from = () => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'eq', 'update', 'upsert', 'insert', 'in', 'order', 'limit']) q[m] = () => q;
    q.single = async () => answer;
    q.maybeSingle = async () => ({ data: null, error: null });
    q.then = (ok: (v: unknown) => unknown) => Promise.resolve(answer).then(ok);
    return q;
  };
  return {
    supabase: { from, rpc: async () => ({ data: null, error: null }), auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } },
    isDemoMode: false,
    getAuthCallbackUrl: () => '',
    getOnboardingProgress: vi.fn(),
    updateOnboardingProgress: vi.fn(() => new Promise((r) => { h.finish = () => r({}); })),
    createOnboardingProgress: vi.fn(),
  };
});
vi.mock('@/lib/services/invitations', async (orig) => ({
  ...(await orig<object>()),
  parseInviteCode: (code: string) => code,
  previewInvitation: async () => {
    h.previews += 1;
    return { id: 'inv', email: 'new@example.test', band: { name: 'Hudson Horns' }, member_count: 4 };
  },
  acceptInvitation: async () => 'b1',
}));
vi.mock('@/app/components/onboarding/JoinerInviteLanding', () => {
  const C = (p: { onAccept: () => void }) => <button onClick={p.onAccept}>invite landing</button>;
  return { default: C, JoinerInviteLanding: C };
});
vi.mock('@/app/components/onboarding/AccountCreation', () => {
  const C = (p: { onComplete: () => void }) => { h.accountDone = p.onComplete; return <p>account</p>; };
  return { default: C, AccountCreation: C };
});
vi.mock('@/app/components/onboarding/ProfileSetup', () => {
  const C = () => <p>profile</p>;
  return { default: C, ProfileSetup: C };
});
vi.mock('@/app/components/onboarding/CompletionScreen', () => {
  const C = (p: { onComplete: () => void }) => <button onClick={p.onComplete}>go to dashboard</button>;
  return { default: C, CompletionScreen: C };
});

import { OnboardingProvider, useOnboarding } from '@/lib/OnboardingContext';
import { OnboardingFlow } from '@/app/components/onboarding/OnboardingFlow';
import { setDeviceAccount, __resetDeviceAccount } from '@/lib/deviceAccount';

const onComplete = vi.fn();
const Peek = () => { h.steps = useOnboarding(); return null; };
const tree = (inviteToken?: string) => <OnboardingProvider><Peek /><OnboardingFlow onComplete={onComplete} inviteToken={inviteToken} /></OnboardingProvider>;
const settle = (ms = 60) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const be = async (view: ReturnType<typeof render>, id: string | null, inviteToken?: string) => {
  setDeviceAccount(id);
  h.user = id ? { id, email: 'new@example.test' } : null;
  await act(async () => { view.rerender(tree(inviteToken)); });
};

beforeEach(() => {
  localStorage.clear();
  onComplete.mockClear();
  Object.assign(h, { user: null, previews: 0, accountDone: null, finish: null });
  __resetDeviceAccount();
});
afterEach(() => {
  cleanup();
  __resetDeviceAccount();
});

describe('sign-up', () => {
  it('from an invite link: making the account goes on to the profile, not back to the invite', async () => {
    setDeviceAccount(null);
    const view = render(tree('tok'));
    const landing = await screen.findByText('invite landing', undefined, { timeout: 5000 });
    await act(async () => { landing.click(); });
    await screen.findByText('account');
    await be(view, 'N', 'tok');
    await act(async () => { h.accountDone?.(); });
    await settle(400);
    expect(screen.queryByText('invite landing')).toBeNull();
    expect(await screen.findByText('profile')).toBeInTheDocument();
    expect(h.previews).toBe(1);
  });

  const lastStep = async () => {
    setDeviceAccount('A');
    h.user = { id: 'A', email: 'a@example.test' };
    const view = render(tree());
    await settle();
    await act(async () => {
      h.steps?.startOnboarding('solo');
      h.steps?.setProfileData({ fullName: 'Lena Moss', instruments: ['bass'] });
      h.steps?.goToStep(99);
    });
    const last = await screen.findByText('go to dashboard', undefined, { timeout: 5000 });
    await act(async () => { last.click(); });
    await waitFor(() => expect(h.finish).toBeTruthy());
    return view;
  };

  it.each([[null], ['B']])('the last step saved after A left (now: %s): the app isn’t opened as if they had finished', async (next) => {
    const view = await lastStep();
    await be(view, next);
    await act(async () => { h.finish?.(); });
    await settle();
    expect(onComplete).not.toHaveBeenCalled();
  });

  it('the last step saved for the same account opens the app', async () => {
    await lastStep();
    await act(async () => { h.finish?.(); });
    await settle();
    expect(onComplete).toHaveBeenCalledTimes(1);
  });
});
