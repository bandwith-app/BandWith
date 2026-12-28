/**
 * An invite, from its link to the band: back from Google (the page loads again) it goes on; another address is told at once;
 * a used one says so; Decline asks, says what happened and can be taken back.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  user: null as { id: string; email: string } | null, preview: vi.fn(), state: vi.fn(), accept: vi.fn(), declineByToken: vi.fn(), undecline: vi.fn(), ask: vi.fn(),
}));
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
vi.mock('@/lib/services/invitations', async (orig) => ({
  ...(await orig<object>()), previewInvitation: h.preview, invitationState: h.state, acceptInvitation: h.accept, declineInvitationByToken: h.declineByToken,
  undeclineInvitation: h.undecline, requestJoinWithInvite: h.ask, inviteDetails: async () => null, getMyPendingInvitations: async () => [], joinRequestStatus: async () => 'pending',
}));
vi.mock('../WelcomeScreen', () => ({ default: (p: { inviteCodeError: string | null }) => <div data-testid="welcome">{p.inviteCodeError}</div> }));

globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

import { OnboardingFlow } from '../OnboardingFlow';
import { OnboardingProvider } from '@/lib/OnboardingContext';
import { InviteError } from '@/lib/services/invitations';

const TOKEN = '3f2b6c1e-8a4d-4c2e-9b7a-0d1e2f3a4b5c';
const SAM = 'sam@example.com';
const invite = { id: 'i1', band_id: 'b1', email: SAM, role: 'member', status: 'pending', created_at: '2026-12-20', expires_at: '2026-12-30', band: { id: 'b1', name: 'Velvet Static' }, member_count: 4, inviter: { full_name: 'Maya R.' } };
const keep = (over: object = {}) => localStorage.setItem('bw_invite', JSON.stringify({ token: TOKEN, at: Date.now(), ...over }));
const kept = () => localStorage.getItem('bw_invite');
const open = async (opened = 1) => {
  render(
    <OnboardingProvider>
      <OnboardingFlow onComplete={() => {}} inviteToken={TOKEN} inviteOpened={opened} />
    </OnboardingProvider>,
  );
  await act(async () => void (await new Promise((r) => setTimeout(r, 30))));
};
const gone = () => h.preview.mockRejectedValue(new InviteError('invite_not_found'));

beforeEach(() => {
  for (const f of [h.preview, h.state, h.accept, h.declineByToken, h.undecline, h.ask]) f.mockReset().mockResolvedValue(undefined);
  h.preview.mockResolvedValue(invite);
  h.state.mockResolvedValue(null);
  h.user = null;
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(cleanup);

describe('an invite taken, then Google (the page loads again)', () => {
  it('signed in with the invited address: joined, and on to the last step', async () => {
    keep({ accepted: true });
    h.user = { id: 'u1', email: SAM };
    await open(0);
    expect(h.accept).toHaveBeenCalledWith({ token: TOKEN });
    expect(await screen.findByRole('heading', { name: 'Tell us about you' })).toBeInTheDocument();
    expect(kept()).toBeNull();
  });

  it('with another address: told at once, no form first, no confetti, the addresses whole; the band can be asked', async () => {
    keep({ accepted: true });
    h.user = { id: 'u1', email: 'x7k2pq9w@privaterelay.appleid.com' };
    h.ask.mockResolvedValue({ status: 'pending', requestId: 'r1' });
    await open(0);
    expect(await screen.findByText(`This invite is for ${SAM}`)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tell us about you' })).toBeNull();
    expect(document.querySelectorAll('.w-3.h-3.rounded-full')).toHaveLength(0);
    expect(document.querySelector('button .truncate')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Ask to join/ }));
    expect(await screen.findByText('Waiting for an admin to approve')).toBeInTheDocument();
    expect(h.accept).not.toHaveBeenCalled();
    // Closed while waiting: it goes on waiting.
    cleanup();
    await open(0);
    expect(await screen.findByText('Waiting for an admin to approve')).toBeInTheDocument();
    expect(h.ask).toHaveBeenCalledTimes(1);
  });

  it('not taken yet: the invite, to say yes or no', async () => {
    keep();
    h.user = { id: 'u1', email: SAM };
    await open(0);
    expect(await screen.findByText("You're invited")).toBeInTheDocument();
    expect(h.accept).not.toHaveBeenCalled();
  });
});

// Second walk, 2-A2.
describe('an account with another address, signed out', () => {
  it('Accept, then Sign in instead: the invite is kept, Back and "Create an account" return to it', async () => {
    keep();
    await open();
    fireEvent.click(await screen.findByRole('button', { name: /Accept/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    expect(screen.getByText('Your invite to Velvet Static is kept. Once you’re in, ask to join with this account.')).toBeInTheDocument();
    expect((screen.getByLabelText('Email') as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));
    expect(await screen.findByRole('heading', { name: 'Join a band' })).toBeInTheDocument();
    expect(screen.getByDisplayValue(SAM)).toBeInTheDocument();
    expect(kept()).toContain('"accepted":true');
  });
});

describe('a link that no longer opens', () => {
  it('used, signed out: the sign-in page, and why', async () => {
    gone();
    h.state.mockResolvedValue({ state: 'accepted', bandName: 'Velvet Static', bandId: null, canUndo: false });
    await open();
    expect(await screen.findByText('This invite was already used. Sign in to open Velvet Static.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('expired: says so', async () => {
    gone();
    h.state.mockResolvedValue({ state: 'expired', bandName: 'Velvet Static', bandId: null, canUndo: false });
    await open();
    expect((await screen.findByTestId('welcome')).textContent).toBe('This invite has expired. Ask your band admin for a new one.');
  });

  it('found from before, used meanwhile: not a word, the first page', async () => {
    keep();
    gone();
    h.state.mockResolvedValue({ state: 'accepted', bandName: 'Velvet Static', bandId: null, canUndo: false });
    await open(0);
    expect((await screen.findByTestId('welcome')).textContent).toBe('');
    expect(kept()).toBeNull();
  });

  it('signed in: how to start, never the page that offers to sign in', async () => {
    gone();
    h.user = { id: 'u1', email: SAM };
    await open();
    expect(await screen.findByText('This invite link isn’t valid any more. Ask your band admin for a new one.')).toBeInTheDocument();
    expect(screen.queryByTestId('welcome')).toBeNull();
  });
});

describe('Decline', () => {
  it('asks first; then says what happened; Open it again brings the invite back', async () => {
    keep();
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Decline invitation' }));
    expect(h.declineByToken).not.toHaveBeenCalled();
    fireEvent.click((await screen.findAllByRole('button', { name: 'Keep the invite' })).pop()!);
    expect(h.declineByToken).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Decline invitation' }));
    h.state.mockResolvedValue({ state: 'declined', bandName: 'Velvet Static', bandId: null, canUndo: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Decline invite' }));
    expect(await screen.findByRole('heading', { name: 'Invite declined' })).toBeInTheDocument();
    expect(h.declineByToken).toHaveBeenCalledWith(TOKEN);
    expect(kept()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Open it again' }));
    await waitFor(() => expect(h.undecline).toHaveBeenCalledWith(TOKEN));
    expect(await screen.findByText("You're invited")).toBeInTheDocument();
    expect(kept()).toContain(TOKEN);
  });

  it('signed in with another address, it is still declined (by its link)', async () => {
    h.user = { id: 'u1', email: 'other@example.com' };
    keep();
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Decline invitation' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Decline invite' }));
    await waitFor(() => expect(h.declineByToken).toHaveBeenCalledWith(TOKEN));
  });
});

it('the band’s page left half typed opens again on it, not on How do you start?', async () => {
  const { writeFormDraft } = await import('@/lib/formDraft');
  h.user = { id: 'u1', email: SAM };
  writeFormDraft('your-band:u1', { band: 'The Late Trains', plays: ['guitar'], name: '' });
  render(<OnboardingProvider><OnboardingFlow onComplete={() => {}} /></OnboardingProvider>);
  expect(await screen.findByLabelText('Band name')).toHaveValue('The Late Trains');
});
