/**
 * The band's link (349) on the invite's own road (pendingInvite.ts): back from Google it goes on without a second Join; left
 * for now it isn't shown again to this account by itself; a dead one is forgotten.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({ user: null as { id: string; email: string } | null, look: vi.fn() }));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: !!h.user, user: h.user, profile: null, authError: null, signOut: vi.fn(), clearAuthError: vi.fn(), refreshProfile: async () => {},
    signIn: vi.fn(), signUp: vi.fn(), signInWithGoogle: vi.fn(), signInWithApple: vi.fn(),
  }),
}));
vi.mock('@/lib/deviceAccount', async (orig) => ({ ...(await orig<object>()), isDeviceAccount: () => true }));
vi.mock('@/lib/supabase', () => {
  const chain: any = new Proxy(function () {}, {
    get: (_t, prop) => (prop === 'then' ? (res: (v: unknown) => void) => res({ data: [], error: null }) : chain),
    apply: () => chain,
  });
  return { supabase: chain, getAuthCallbackUrl: () => 'https://app.example.com/auth/callback', updateOnboardingProgress: async () => {}, createOnboardingProgress: async () => {}, getOnboardingProgress: async () => null };
});
vi.mock('@/lib/services/bandLink', async (orig) => ({ ...(await orig<object>()), lookBandLink: h.look, myJoinRequests: async () => [] }));
vi.mock('../WelcomeScreen', () => ({ default: () => <div data-testid="welcome" /> }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { OnboardingFlow } from '../OnboardingFlow';
import { OnboardingProvider } from '@/lib/OnboardingContext';

const TOKEN = '3f2b6c1e-8a4d-4c2e-9b7a-0d1e2f3a4b5c';
const LOOK = { token: TOKEN, state: 'on', bandName: 'Hudson Street Band', bandLogoUrl: null, inviterName: 'Marta', expiresAt: null, me: null, bandId: null, requestId: null };
const keep = (over: object = {}) => localStorage.setItem('bw_invite', JSON.stringify({ token: TOKEN, at: Date.now(), ...over }));
const kept = () => JSON.parse(localStorage.getItem('bw_invite') ?? 'null');
const open = async (opened: number) => {
  render(
    <OnboardingProvider>
      <OnboardingFlow onComplete={() => {}} inviteToken={TOKEN} inviteOpened={opened} />
    </OnboardingProvider>,
  );
  await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
};

beforeEach(() => {
  h.look.mockReset().mockResolvedValue(LOOK);
  h.user = null;
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(cleanup);

describe('the band’s link, kept on the device', () => {
  it('Join, then Google (the page loads again): on to the name and the instrument, no second Join', async () => {
    keep();
    await open(1);
    fireEvent.click(await screen.findByRole('button', { name: /^Create account/ }));
    expect(screen.getByRole('heading', { name: 'Join Hudson Street Band' })).toBeInTheDocument();
    expect(kept().accepted).toBe(true);
    cleanup();
    h.user = { id: 'u1', email: 'ana@example.com' };
    await open(0);
    expect(await screen.findByRole('heading', { name: 'Tell us about you' })).toBeInTheDocument();
    expect(screen.getByText('Your request to Hudson Street Band')).toBeInTheDocument();
  });

  it('left for now, signed in: not shown again to this account by itself', async () => {
    keep();
    h.user = { id: 'u1', email: 'ana@example.com' };
    await open(1);
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
    expect(kept().setAsideBy).toBe('u1');
  });

  it('turned off: said once, then forgotten', async () => {
    keep();
    h.look.mockResolvedValue({ ...LOOK, state: 'off' });
    await open(1);
    expect(await screen.findByRole('heading', { name: 'This link no longer works' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Continue without the band' }));
    expect(kept()).toBeNull();
  });
});
