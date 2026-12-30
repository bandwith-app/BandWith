import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

/** 349: the band's link, for who taps it. Every end of the road has its page. */
const m = vi.hoisted(() => ({
  look: vi.fn(),
  ask: vi.fn(),
  status: vi.fn(),
  saved: vi.fn(),
  who: { user: null as null | { id: string; email: string }, profile: null as null | Record<string, unknown> },
  step: 0,
}));
vi.mock('@/lib/services/bandLink', async (orig) => ({ ...(await orig<object>()), lookBandLink: m.look, askByBandLink: m.ask }));
vi.mock('@/lib/services/invitations', async (orig) => ({ ...(await orig<object>()), joinRequestStatus: m.status }));
vi.mock('@/lib/supabase', () => ({
  supabase: { from: () => ({ update: (v: unknown) => ({ eq: async () => (m.saved(v), { error: null }) }) }) },
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: !!m.who.user, user: m.who.user, profile: m.who.profile, refreshProfile: vi.fn(async () => {}) }),
}));
vi.mock('@/lib/OnboardingContext', async () => {
  const { useState } = await import('react');
  return {
    useOnboarding: () => {
      const [currentStep, goToStep] = useState(m.step);
      return { currentStep, goToStep, finishApprovedJoin: vi.fn(async () => {}) };
    },
  };
});
vi.mock('../AccountCreation', () => ({ default: () => <p>account page</p> }));
vi.mock('../ProfileSetup', () => ({
  default: (p: { onComplete: (y: unknown) => void; send?: { words: string; about: string }; note?: React.ReactNode }) => (
    <div>
      <p>{p.send?.about}</p>
      {p.note}
      <button onClick={() => p.onComplete({ fullName: 'Ana Ruiz', instruments: ['Bass'] })}>{p.send?.words}</button>
    </div>
  ),
}));

import { BandLinkFlow } from '../BandLinkFlow';
import { InviteError } from '@/lib/services/invitations';
import { forgetInvite, keptInvite, noteConfirmReturn, openInvite } from '@/lib/pendingInvite';
import type { BandLinkLook } from '@/lib/services/bandLink';

const LOOK: BandLinkLook = {
  token: 'tok', state: 'on', bandName: 'Hudson Street Band', bandLogoUrl: null, inviterName: 'Marta', expiresAt: null, me: null, bandId: null, requestId: null,
};
const onIn = vi.fn();
const onLeave = vi.fn();
const open = (look: Partial<BandLinkLook> = {}) =>
  render(<BandLinkFlow look={{ ...LOOK, ...look }} onIn={onIn} onLeave={onLeave} onMeanwhile={() => {}} onForgotPassword={() => {}} onSignIn={() => {}} />);
const signedIn = (profile: Record<string, unknown> | null = null) => {
  m.who = { user: { id: 'ana', email: 'ana@example.com' }, profile };
};

beforeEach(() => {
  vi.clearAllMocks();
  m.who = { user: null, profile: null };
  m.step = 0;
  forgetInvite();
  sessionStorage.clear();
  m.look.mockResolvedValue(LOOK);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the band’s link, opened', () => {
  it('signed out, said first: who is on BandWith already signs in with the same email; two ways in', () => {
    const onSignIn = vi.fn();
    openInvite('tok');
    render(<BandLinkFlow look={LOOK} onIn={onIn} onLeave={onLeave} onMeanwhile={() => {}} onForgotPassword={() => {}} onSignIn={onSignIn} />);
    const already = screen.getByText('Already on BandWith? Sign in with the same email.');
    expect(already.compareDocumentPosition(screen.getByText(/Marta invited you/)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('button', { name: /Create account/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onSignIn).toHaveBeenCalled();
    expect(keptInvite()).toMatchObject({ token: 'tok', link: true });
  });

  it('back from the confirmation email on another device: the email is confirmed, sign in here', () => {
    noteConfirmReturn('https://app.bandwith.fun/join?band=x&code=abc');
    const onSignIn = vi.fn();
    render(<BandLinkFlow look={LOOK} onIn={onIn} onLeave={onLeave} onMeanwhile={() => {}} onForgotPassword={() => {}} onSignIn={onSignIn} />);
    expect(screen.getByText('Your email is confirmed. Go back to the page where you started, or sign in here.')).toBeTruthy();
    // The main button does what the page says: Sign in, never a second account.
    expect(screen.getByRole('button', { name: 'Sign in' }).getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create account' }).getAttribute('aria-describedby')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onSignIn).toHaveBeenCalled();
  });

  it('a link just opened says nothing about an email', () => {
    noteConfirmReturn('https://app.bandwith.fun/join?band=x');
    noteConfirmReturn('https://app.bandwith.fun/join?band=x&error_code=otp_expired');
    open();
    expect(screen.queryByText(/Your email is confirmed/)).toBeNull();
  });

  it('signed out: which band, who invites, how to get in, then an account with any address', () => {
    open();
    expect(screen.getByRole('heading', { name: 'Hudson Street Band' })).toBeTruthy();
    expect(screen.getByText(/Marta invited you to the band on BandWith/)).toBeTruthy();
    expect(screen.getByText('Create your account or sign in, with any email.')).toBeTruthy();
    expect(screen.getByText('Marta lets you in.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Create account/ }));
    expect(screen.getByText('account page')).toBeTruthy();
  });

  it('a new account: the name and the instrument are saved before the band is asked, and it says who sees them', async () => {
    signedIn();
    m.step = 2;
    m.ask.mockResolvedValue({ status: 'pending', requestId: 'r1', bandId: null });
    open();
    expect(screen.getByText('The admins of Hudson Street Band see your name, what you play and ana@example.com.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(await screen.findByText('Waiting for an admin')).toBeTruthy();
    expect(m.saved).toHaveBeenCalledWith({ full_name: 'Ana Ruiz', instrument: 'Bass' });
    expect(m.saved.mock.invocationCallOrder[0]).toBeLessThan(m.ask.mock.invocationCallOrder[0]);
  });

  it('an account that is known asks with one tap', async () => {
    signedIn({ full_name: 'Ana Ruiz', instrument: 'Bass' });
    m.ask.mockResolvedValue({ status: 'pending', requestId: 'r1', bandId: null });
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(await screen.findByText('Waiting for an admin')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Get the app' })).toBeTruthy();
    expect(screen.getByText('Have BandWith on your phone? The band appears there too once an admin says yes.')).toBeTruthy();
  });

  it('waiting: the yes opens the band by itself', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    signedIn({ full_name: 'Ana Ruiz', instrument: 'Bass' });
    m.look.mockResolvedValue({ ...LOOK, me: 'pending', requestId: 'r1' });
    m.status.mockResolvedValue('approved');
    open({ me: 'pending', requestId: 'r1' });
    expect(onIn).not.toHaveBeenCalled();
    await act(async () => void (await vi.advanceTimersByTimeAsync(6_500)));
    expect(onIn).toHaveBeenCalled();
  });

  it('waiting: a no is said politely, with nothing to ask again', async () => {
    signedIn({ full_name: 'Ana Ruiz', instrument: 'Bass' });
    m.look.mockResolvedValue({ ...LOOK, me: 'pending', requestId: 'r1' });
    m.status.mockResolvedValue('declined');
    open({ me: 'pending', requestId: 'r1' });
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByRole('heading', { name: 'Not this time' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ask' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    expect(onLeave).toHaveBeenCalled();
  });

  it('in the band already: straight in', async () => {
    signedIn({ full_name: 'Ana Ruiz', instrument: 'Bass' });
    m.look.mockResolvedValue({ ...LOOK, me: 'member', bandId: 'b1' });
    open();
    await waitFor(() => expect(onIn).toHaveBeenCalled());
  });

  it.each([
    ['off', 'This link no longer works'],
    ['expired', 'This link has expired'],
  ] as const)('%s: says so, whom to ask, and a message to send them', async (state, title) => {
    const share = vi.fn(async (_: { text: string }) => {});
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    open({ state });
    expect(screen.getByRole('heading', { name: title })).toBeTruthy();
    expect(screen.getByText('Ask Marta for a new link to Hudson Street Band.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Create account/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await waitFor(() => expect(share.mock.calls[0]?.[0].text).toContain('Can you send me a new one?'));
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
  });

  it('turned off, or too many requests, or no connection, just as they ask: said there', async () => {
    signedIn({ full_name: 'Ana Ruiz', instrument: 'Bass' });
    m.ask.mockRejectedValueOnce(new InviteError('too_many_requests')).mockRejectedValueOnce(new InviteError('network')).mockRejectedValueOnce(new InviteError('invite_not_found'));
    open();
    const ask = () => fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    ask();
    expect(await screen.findByText('Too many requests for now. Try again tomorrow, or ask an admin to invite you by email.')).toBeTruthy();
    ask();
    await waitFor(() => expect(screen.queryByText('Too many requests for now. Try again tomorrow, or ask an admin to invite you by email.')).toBeNull());
    expect(await screen.findByRole('alert')).toBeTruthy();
    ask();
    expect(await screen.findByRole('heading', { name: 'This link no longer works' })).toBeTruthy();
  });

  it('a link that is off, to a stranger: names nobody and says whom to ask', () => {
    open({ state: 'off', bandName: '', inviterName: null });
    expect(screen.getByRole('heading', { name: 'This link no longer works' })).toBeTruthy();
    expect(screen.getByText('Ask the person who sent it for a new one.')).toBeTruthy();
    expect(document.body.textContent).not.toContain('Hudson');
  });
});
