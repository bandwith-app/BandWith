/**
 * Dec 20 feedback 204: an invite link opened with no connection says so,
 * "No connection. Your invite is still good." with Try again; only a real
 * answer that the invite is gone says it isn't valid any more.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

const mocks = vi.hoisted(() => ({ loadInviteData: vi.fn(), startOnboarding: vi.fn(), at: { path: null as string | null, currentStep: 0, inviteToken: null as string | null } }));
vi.mock('@/lib/OnboardingContext', () => ({
  shouldJoinEarly: () => false,
  useOnboarding: () => ({
    path: mocks.at.path,
    currentStep: mocks.at.currentStep,
    startOnboarding: mocks.startOnboarding,
    goToStep: vi.fn(),
    completeOnboarding: vi.fn(),
    finishApprovedJoin: vi.fn(),
    acceptInviteCode: vi.fn(),
    loadInviteData: mocks.loadInviteData,
    inviteData: null,
    inviteToken: mocks.at.inviteToken,
    pendingInvitationId: null,
    joinEarly: vi.fn(),
    resetOnboarding: vi.fn(),
    bandId: null,
    discardOnboardingBand: vi.fn(),
  }),
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: false, user: null, authError: null, signOut: vi.fn(), clearAuthError: vi.fn() }),
}));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: [], error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: chain, getAuthCallbackUrl: () => 'https://app.example.com/auth/callback' };
});
vi.mock('../WelcomeScreen', () => ({
  default: (p: { inviteCodeError: string | null }) => <div data-testid="welcome">{p.inviteCodeError}</div>,
}));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { OnboardingFlow } from '../OnboardingFlow';

const TOKEN = '3f2b6c1e-8a4d-4c2e-9b7a-0d1e2f3a4b5c';

beforeEach(() => {
  mocks.loadInviteData.mockReset();
  mocks.startOnboarding.mockReset();
  mocks.at = { path: null, currentStep: 0, inviteToken: null };
});
afterEach(cleanup);

describe('invite link with no connection (204)', () => {
  it('says the invite is still good, with Try again that opens it', async () => {
    mocks.loadInviteData.mockResolvedValueOnce('network').mockResolvedValueOnce('ok');
    render(<OnboardingFlow onComplete={() => {}} inviteToken={TOKEN} />);
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('No connection. Your invite is still good.');
    expect(screen.queryByText(/isn’t valid any more/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(mocks.startOnboarding).toHaveBeenCalledWith('joiner'));
    expect(mocks.loadInviteData).toHaveBeenCalledTimes(2);
  });

  it('Duo laptop pose: the title holds the Display; Try again and Back start on the Deck', async () => {
    mocks.loadInviteData.mockResolvedValueOnce('network');
    render(<OnboardingFlow onComplete={() => {}} inviteToken={TOKEN} />);
    await screen.findByRole('alert');
    const display = document.querySelector('.bw-fold-form > :first-child') as HTMLElement;
    expect(display.contains(screen.getByRole('heading', { name: 'Join a band' }))).toBe(true);
    for (const name of ['Try again', 'Back']) expect(display.contains(screen.getByRole('button', { name }))).toBe(false);
  });

  it('a real "not valid" answer still says so', async () => {
    mocks.loadInviteData.mockResolvedValueOnce('invalid');
    render(<OnboardingFlow onComplete={() => {}} inviteToken={TOKEN} />);
    expect((await screen.findByTestId('welcome')).textContent).toBe('This invite link isn’t valid any more. Ask your band admin for a new one.');
  });

  it('the account just made from the invite: goes on, never back to the invitation (Dec 25)', async () => {
    mocks.loadInviteData.mockResolvedValue('ok');
    mocks.at = { path: 'joiner', currentStep: 2, inviteToken: TOKEN };
    render(<OnboardingFlow onComplete={() => {}} inviteToken={TOKEN} />);
    await new Promise((r) => setTimeout(r, 20));
    expect(mocks.loadInviteData).not.toHaveBeenCalled();
    expect(mocks.startOnboarding).not.toHaveBeenCalled();
    expect(screen.queryByTestId('welcome')).toBeNull();
  });
});
