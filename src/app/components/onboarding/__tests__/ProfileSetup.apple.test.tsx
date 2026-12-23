/**
 * Sign in with Apple gives the name once, or not at all, and its rules say not
 * to ask again for it: "Tell us about you" shows Apple's name, and without one
 * the person goes on (a "Member" for the band until they add it).
 */
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const h = vi.hoisted(() => ({
  provider: 'apple',
  email: 'x7k2pq9w@privaterelay.appleid.com',
  name: null as string | null,
  save: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/invitations', () => ({ inviteDetails: vi.fn(async () => null) }));
vi.mock('@/lib/OnboardingContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/OnboardingContext')>()),
  useOnboarding: () => ({ path: 'creator', profileData: null, bandData: { name: 'Night Owls' }, setProfileData: h.save, inviteToken: null }),
}));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({
    user: { email: h.email, app_metadata: { provider: h.provider, providers: [h.provider] }, user_metadata: {} },
    profile: { full_name: h.name },
  }),
}));

import { ProfileSetup } from '../ProfileSetup';

const go = vi.fn();
const screenUp = () => render(<ProfileSetup onBack={() => {}} onComplete={go} />);

beforeEach(() => {
  h.provider = 'apple';
  h.email = 'x7k2pq9w@privaterelay.appleid.com';
  h.name = null;
  h.save.mockClear();
  go.mockClear();
});

describe('Tell us about you, signed in with Apple', () => {
  it('goes on with no name: no field, no required mark', async () => {
    screenUp();
    expect(screen.queryByPlaceholderText('Your name')).toBeNull();
    expect(screen.getByText('No name yet')).toBeTruthy();
    expect(screen.getByText('Your band sees “Member” until you do.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Guitar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(go).toHaveBeenCalled());
    expect(h.save).toHaveBeenCalledWith(expect.objectContaining({ fullName: '', instruments: ['guitar'] }));
  });

  it('says the band sees the email when Apple shares the real one', () => {
    h.email = 'sam@example.com';
    screenUp();
    expect(screen.getByText('Your band sees your email until you do.')).toBeTruthy();
  });

  it('a name can be added, of any length', async () => {
    screenUp();
    fireEvent.click(screen.getByRole('button', { name: 'Add: Your name' }));
    fireEvent.change(screen.getByPlaceholderText('Your name'), { target: { value: 'J' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guitar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(h.save).toHaveBeenCalledWith(expect.objectContaining({ fullName: 'J' })));
  });

  it('shows the name Apple gave when it lands after the screen opened', () => {
    const { rerender } = screenUp();
    h.name = 'Sam Rivera';
    rerender(<ProfileSetup onBack={() => {}} onComplete={go} />);
    expect(screen.getByText('Sam Rivera')).toBeTruthy();
    expect(screen.queryByText('No name yet')).toBeNull();
  });

  it('an email account still gives its name', () => {
    h.provider = 'email';
    screenUp();
    expect(screen.getByPlaceholderText('Your name')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Guitar' }));
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
