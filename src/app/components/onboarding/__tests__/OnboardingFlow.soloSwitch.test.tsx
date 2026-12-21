/**
 * Dec 20 feedback 221: back on "What brings you here?" after the band was
 * made, "Just my own gigs" no longer deletes the band (its songs, the
 * invites already sent) in silence: it says what goes and asks.
 */
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const ob = vi.hoisted(() => ({
  discard: vi.fn(async () => {}),
  start: vi.fn(),
  goTo: vi.fn(),
}));
vi.mock('@/lib/supabase', () => ({ supabase: {}, getAuthCallbackUrl: () => '' }));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: true, user: { id: 'me', email: 'leo@example.com' }, authError: null, signOut: vi.fn() }),
}));
vi.mock('@/lib/OnboardingContext', () => ({
  shouldJoinEarly: () => false,
  useOnboarding: () => ({
    path: 'creator',
    currentStep: 1,
    startOnboarding: ob.start,
    goToStep: ob.goTo,
    bandId: 'band-1',
    bandData: { name: 'Velvet Static' },
    savedSongIds: ['s1', 's2', 's3', 's4', 's5', 's6'],
    sentInvites: { 'ana@example.com': { inviteUrl: null, emailSent: true }, 'sam@example.com': { inviteUrl: null, emailSent: true } },
    discardOnboardingBand: ob.discard,
    joinEarly: vi.fn(),
    resetOnboarding: vi.fn(),
    loadInviteData: vi.fn(),
  }),
}));
vi.mock('../IntentSelector', () => ({
  default: ({ onSelectSolo }: { onSelectSolo: () => void }) => (
    <button type="button" onClick={onSelectSolo}>
      Just my own gigs
    </button>
  ),
}));
vi.mock('@/app/components/notifications/PendingInvitesPrompt', () => ({ PendingInvitesPrompt: () => null }));

import { OnboardingFlow } from '../OnboardingFlow';

beforeEach(() => {
  ob.discard.mockClear();
  ob.start.mockClear();
  ob.goTo.mockClear();
});

describe('221: switching to solo asks before the band goes', () => {
  it('says what goes; Keep the band keeps it', () => {
    render(<OnboardingFlow onComplete={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Just my own gigs' }));
    expect(ob.discard).not.toHaveBeenCalled();
    expect(screen.getByText('Remove Velvet Static?')).toBeTruthy();
    expect(screen.getByText(/This removes 6 songs and 2 invites too\./)).toBeTruthy();
    const keep = screen.getAllByRole('button', { name: 'Keep the band' });
    fireEvent.click(keep[keep.length - 1]);
    expect(ob.discard).not.toHaveBeenCalled();
    expect(ob.start).not.toHaveBeenCalledWith('solo');
  });

  it('Remove it removes the band and goes on as solo', () => {
    render(<OnboardingFlow onComplete={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Just my own gigs' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove it' }));
    expect(ob.discard).toHaveBeenCalled();
    expect(ob.start).toHaveBeenCalledWith('solo');
  });
});
