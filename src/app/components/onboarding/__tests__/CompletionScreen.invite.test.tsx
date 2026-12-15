/**
 * "Ready to rock" with a band of one (UX review 12-13, #7): the moment of
 * most motivation asks for what is missing. Inviting bandmates is the main
 * button; the dashboard is still one tap away. With invites already sent the
 * dashboard is the main button again. Solo: no invite at all.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';

const onboarding = vi.hoisted(() => ({
  path: 'creator' as 'creator' | 'solo',
  bandId: 'band-1' as string | null,
  invites: [] as { email: string }[],
}));
vi.mock('@/lib/OnboardingContext', () => ({
  useOnboarding: () => ({
    path: onboarding.path,
    bandId: onboarding.bandId,
    bandData: onboarding.path === 'creator' ? { name: 'Night Owls' } : null,
    invites: onboarding.invites,
    sentInvites: Object.fromEntries(onboarding.invites.map((i) => [i.email, { inviteUrl: null, emailSent: true }])),
    songs: [],
    profileData: { fullName: 'Alex Rivera' },
    inviteNow: vi.fn(),
  }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { email: 'alex.rivera@example.com' } }) }));
vi.mock('@/lib/systemBars', () => ({ setStatusBarTone: vi.fn() }));

import { CompletionScreen } from '../CompletionScreen';

/** The screen's main button: the one drawn as primary. */
const main = () => {
  const primary = screen.getAllByRole('button').filter((b) => b.getAttribute('data-variant') === 'primary');
  expect(primary).toHaveLength(1);
  return primary[0];
};

beforeEach(() => {
  onboarding.path = 'creator';
  onboarding.bandId = 'band-1';
  onboarding.invites = [];
});

describe('Ready to rock: inviting the band', () => {
  it('with only you in the band, inviting is the main button and the dashboard stays', () => {
    render(<CompletionScreen onComplete={() => {}} />);
    const invite = screen.getByRole('button', { name: 'Invite your bandmates' });
    const dash = screen.getByRole('button', { name: 'Go to Home' });
    expect(invite.compareDocumentPosition(dash) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(main()).toBe(invite);
  });

  it('with invites sent, the dashboard is the main button and the invites are listed', () => {
    onboarding.invites = [{ email: 'sam.lee@example.com' }];
    render(<CompletionScreen onComplete={() => {}} />);
    expect(screen.getByText('sam.lee@example.com')).toBeTruthy();
    // What happens next (UX review 12-15): what they get and where they show.
    expect(screen.getByText(/They get an email with a link to join/).textContent).toMatch(/Invited in Band members/);
    expect(main()).toBe(screen.getByRole('button', { name: 'Go to Home' }));
  });

  it('solo: no invite', () => {
    onboarding.path = 'solo';
    onboarding.bandId = null;
    render(<CompletionScreen onComplete={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Invite your bandmates' })).toBeNull();
  });
});
