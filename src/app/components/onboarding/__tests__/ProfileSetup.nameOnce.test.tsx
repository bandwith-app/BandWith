/**
 * The name is asked once (UX review 12-13, #5): "Full name" on Create account
 * (or the name Google / Apple give) is not asked again on "Tell us about you".
 * It shows there with a way to change it; with no name known, the field is
 * there as before.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';

const auth = vi.hoisted(() => ({ fullName: 'Alex Rivera' as string | null }));
vi.mock('@/lib/OnboardingContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/OnboardingContext')>()),
  useOnboarding: () => ({ path: 'creator', profileData: null, bandData: { name: 'Night Owls' }, setProfileData: vi.fn(), saveCreatorProfile: vi.fn() }),
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({
    user: { email: 'alex.rivera@example.com', user_metadata: { full_name: auth.fullName ?? undefined } },
    profile: { full_name: auth.fullName },
  }),
}));

import { ProfileSetup } from '../ProfileSetup';

beforeEach(() => {
  auth.fullName = 'Alex Rivera';
});

describe('Tell us about you', () => {
  it('does not ask again for a name given at sign-up', () => {
    render(<ProfileSetup onBack={() => {}} onComplete={() => {}} />);
    expect(screen.queryByPlaceholderText('Your name')).toBeNull();
    expect(screen.getByText('Alex Rivera')).toBeTruthy();
  });

  it('lets the name be changed', () => {
    render(<ProfileSetup onBack={() => {}} onComplete={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: /Change your name/ }));
    expect((screen.getByPlaceholderText('Your name') as HTMLInputElement).value).toBe('Alex Rivera');
  });

  it('asks for the name when none is known', () => {
    auth.fullName = null;
    render(<ProfileSetup onBack={() => {}} onComplete={() => {}} />);
    expect(screen.getByPlaceholderText('Your name')).toBeTruthy();
  });
});
