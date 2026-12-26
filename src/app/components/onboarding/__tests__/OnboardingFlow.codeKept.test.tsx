/**
 * The phone closed the app while the person was in the mail app: it opens on "Check your email"
 * again, with the address and the digits, instead of Welcome.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const auth = vi.hoisted(() => ({ isAuthenticated: false, verifyOtp: vi.fn(), preview: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: auth.isAuthenticated, user: null, authError: null, signOut: vi.fn(), clearAuthError: vi.fn(),
    signIn: vi.fn(), signUp: vi.fn(), signInWithGoogle: vi.fn(), signInWithApple: vi.fn(),
  }),
}));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: [], error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: chain, getAuthCallbackUrl: () => 'https://app.example.com/auth/callback' };
});
vi.mock('@/lib/services/invitations', async (orig) => ({ ...(await orig<object>()), previewInvitation: auth.preview }));
vi.mock('../WelcomeScreen', () => ({ default: () => <div data-testid="welcome" /> }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { OnboardingFlow } from '../OnboardingFlow';
import { OnboardingProvider, useOnboarding } from '@/lib/OnboardingContext';
import { loadPendingSignup, savePendingSignup, type PendingSignup } from '@/lib/pendingSignup';

const EMAIL = 'alex@example.com';
const INVITE = '3f2b6c1e-8a4d-4c2e-9b7a-0d1e2f3a4b5c';
const waiting = (over: Partial<PendingSignup> = {}) =>
  savePendingSignup({ from: 'sign-up', path: 'creator', invite: null, email: EMAIL, code: '4829', sentAt: Date.now(), sentKnown: true, resendAt: Date.now() + 60_000, ...over });

let state: ReturnType<typeof useOnboarding>;
const Peek = () => {
  state = useOnboarding();
  return null;
};
const open = async (props: Partial<React.ComponentProps<typeof OnboardingFlow>> = {}) => {
  render(
    <OnboardingProvider>
      <Peek />
      <OnboardingFlow onComplete={() => {}} {...props} />
    </OnboardingProvider>,
  );
  await act(async () => {
    for (let i = 0; i < 6; i++) await Promise.resolve();
  });
};
const field = () => screen.getByLabelText('Confirmation code') as HTMLInputElement;

beforeEach(() => {
  auth.isAuthenticated = false;
  auth.preview.mockReset().mockResolvedValue({ id: 'i1', email: EMAIL, bandName: 'Velvet Static' });
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(cleanup);

describe('the app was closed while waiting for the code', () => {
  it('creating an account: the same page, the address and the digits', async () => {
    waiting();
    await open();
    expect(screen.getByRole('heading', { name: 'Check your email' })).toBeInTheDocument();
    expect(screen.getByRole('status').textContent).toContain(EMAIL);
    expect(field().value).toBe('4829');
    expect(state.path).toBe('creator');
    // The minute between two emails goes on from where it was.
    expect(screen.getByRole('button', { name: /^Send a new code \(\d+ s\)$/ })).toBeDisabled();
  });

  it('from an invite: the invite is still there for after the code', async () => {
    waiting({ path: 'joiner', invite: INVITE });
    await open();
    expect(field().value).toBe('4829');
    expect(state.path).toBe('joiner');
    expect(state.currentStep).toBe(1);
    expect(state.inviteToken).toBe(INVITE);
  });

  it('from an invite, no connection: the invite is not lost', async () => {
    auth.preview.mockRejectedValue(new Error('offline'));
    waiting({ path: 'joiner', invite: INVITE });
    await open();
    expect(field()).toBeInTheDocument();
    expect(state.inviteToken).toBe(INVITE);
  });

  it('from Sign in: its page again, and Back is Sign in', async () => {
    waiting({ from: 'sign-in', path: null, sentKnown: false });
    await open();
    expect(field().value).toBe('4829');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(loadPendingSignup()).toBeNull();
  });

  it('Back leaves it for good: the form with the address, and Welcome next time', async () => {
    waiting();
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { name: 'Create account' })).toBeInTheDocument();
    expect((screen.getByPlaceholderText('you@email.com') as HTMLInputElement).value).toBe(EMAIL);
    cleanup();
    await open();
    expect(screen.getByTestId('welcome')).toBeInTheDocument();
  });

  it('an invite link opened now comes first', async () => {
    waiting();
    await open({ inviteToken: INVITE });
    expect(screen.queryByLabelText('Confirmation code')).toBeNull();
    expect(loadPendingSignup()).toBeNull();
  });

  it('already signed in: nothing left to confirm', async () => {
    waiting();
    auth.isAuthenticated = true;
    await open();
    expect(screen.queryByLabelText('Confirmation code')).toBeNull();
    expect(loadPendingSignup()).toBeNull();
  });
});
