// @vitest-environment jsdom
/**
 * UX audit 12-15 · E-14 / E-18: an invited member who signs in with Google or
 * Apple under another address (Apple "Hide My Email" always does) is told
 * before, and is never left with a "Try again" that can only fail again.
 * The start screen shows the way in for invited members as a real button.
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ signIn: vi.fn(), signUp: vi.fn(), signInWithGoogle: vi.fn(), signInWithApple: vi.fn(), authError: null, clearAuthError: vi.fn() }),
}));
vi.mock('@/lib/OnboardingContext', () => ({
  useOnboarding: () => ({ setAccountData: vi.fn(), path: 'joiner', profileData: { fullName: 'Sam O.' } }),
}));
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { verifyOtp: vi.fn(), resend: vi.fn() } },
  getAuthCallbackUrl: () => 'https://app.bandwith.fun/auth/callback',
}));

import { AccountCreation } from '../AccountCreation';
import { JoinerWelcomeBand } from '../JoinerWelcomeBand';
import welcomeSrc from '../WelcomeScreen.tsx?raw';

const invite = { band: { name: 'Velvet Static' }, inviter: { full_name: 'Maya R.' }, member_count: 4, email: 'sam@example.com' };
// Apple "Hide My Email": a relay address that never matches the invite.
const HIDDEN = 'x7k2pq9w@privaterelay.appleid.com';

describe('invite for another address (E-14)', () => {
  it('Create account says which address the invite needs, next to Google and Apple', () => {
    render(<AccountCreation onBack={() => {}} onComplete={() => {}} prefilledEmail="sam@example.com" />);
    expect(screen.getByText('Your invite is for sam@example.com. Use Google or Apple only if they use this address.')).toBeTruthy();
  });

  // Second walk, 2-A2: the usual password typed here made a second, empty account for the invited address.
  it('says what Continue does with that address, and has the way in for who already has an account with another one', () => {
    const onOther = vi.fn();
    render(<AccountCreation onBack={() => {}} onComplete={() => {}} prefilledEmail="sam@example.com" onOtherAccount={onOther} />);
    expect(screen.getByText('Continue signs you in as sam@example.com, or makes a new account for it.')).toBeTruthy();
    expect(screen.getByText('Already on BandWith with another email?')).toBeTruthy();
    expect(screen.getByText('Sign in with that one. The invite stays, and the band is asked to let that account in.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onOther).toHaveBeenCalled();
  });

  it('signed in with a hidden Apple address: switch account or ask the admin, never "Try again"', () => {
    const onSwitch = vi.fn();
    render(
      <JoinerWelcomeBand
        inviteData={invite}
        onComplete={() => {}}
        error="This invite was sent to a different email."
        mismatch={{ invited: 'sam@example.com', current: HIDDEN }}
        onSwitchAccount={onSwitch}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Sign out and use sam@example\.com$/ }));
    expect(onSwitch).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: `Ask for an invite: Ask Maya R. to invite ${HIDDEN}` })).toBeTruthy();
  });

  it('with the invite link (256): ask the admins to let this account in, then wait for them', () => {
    const onAsk = vi.fn();
    const { rerender } = render(
      <JoinerWelcomeBand
        inviteData={invite}
        onComplete={() => {}}
        mismatch={{ invited: 'sam@example.com', current: HIDDEN }}
        onSwitchAccount={() => {}}
        onAskToJoin={onAsk}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: `Ask to join as ${HIDDEN}` }));
    expect(onAsk).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Sign out and use sam@example\.com$/ })).toBeTruthy();
    const onCheck = vi.fn();
    rerender(
      <JoinerWelcomeBand
        inviteData={invite}
        onComplete={() => {}}
        mismatch={{ invited: 'sam@example.com', current: HIDDEN }}
        onSwitchAccount={() => {}}
        onAskToJoin={onAsk}
        request="pending"
        onCheckAgain={onCheck}
      />,
    );
    expect(screen.getByText('Waiting for an admin to approve')).toBeTruthy();
    expect(screen.getByText(`Velvet Static’s admins got your request to join with ${HIDDEN}. You’ll get a notification when they answer.`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: `Ask to join as ${HIDDEN}` })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(onCheck).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Sign out and use sam@example\.com$/ })).toBeTruthy();
  });

  it('any other failure keeps Try again', () => {
    render(<JoinerWelcomeBand inviteData={invite} onComplete={() => {}} error="No connection." />);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});

describe('start screen (E-18)', () => {
  it('the invite way in is a full outline button', () => {
    const i = welcomeSrc.indexOf("t('Join a band')");
    expect(i).toBeGreaterThan(0);
    expect(welcomeSrc.slice(Math.max(0, i - 400), i)).toMatch(/variant="outline"/);
  });
  it('Create account no longer assumes you run the band', () => {
    render(<AccountCreation onBack={() => {}} onComplete={() => {}} />);
    expect(screen.queryByText(/then your band/)).toBeNull();
  });
});
