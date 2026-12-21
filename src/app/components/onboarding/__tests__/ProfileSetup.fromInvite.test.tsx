/**
 * Dec 20 feedback 220: the name and instrument the admin typed for the
 * invite arrive: joining from it, "Tell us about you" starts with them,
 * marked "from your invite".
 */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

const details = vi.fn();
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/services/invitations', () => ({ inviteDetails: (...a: unknown[]) => details(...a) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { user_metadata: {} }, profile: null }) }));
vi.mock('@/lib/OnboardingContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/OnboardingContext')>()),
  useOnboarding: () => ({ setProfileData: vi.fn(), profileData: null, path: 'joiner', bandData: null, inviteToken: 'tok-1' }),
}));

import { ProfileSetup } from '../ProfileSetup';

describe('ProfileSetup from an invite (220)', () => {
  it('fills the name and instrument typed by the admin', async () => {
    details.mockResolvedValue({ name: 'Marta Cole', instrument: 'Drums' });
    render(<ProfileSetup onBack={() => {}} onComplete={() => {}} />);
    expect(await screen.findByText('Marta Cole')).toBeTruthy();
    expect(screen.getByText('Your name · from your invite')).toBeTruthy();
    expect(screen.getByText('Your instrument * · from your invite')).toBeTruthy();
    expect(details).toHaveBeenCalledWith('tok-1');
    expect(screen.getByRole('button', { name: /Drums/ }).getAttribute('aria-pressed')).toBe('true');
  });
});
