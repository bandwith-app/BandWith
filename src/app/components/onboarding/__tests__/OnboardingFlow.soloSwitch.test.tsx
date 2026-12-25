/**
 * Dec 20 feedback 221: on "Your band" after the band was
 * made, "No band yet" no longer deletes the band (its songs, the
 * invites already sent) in silence: it says what goes and asks.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const ob = vi.hoisted(() => ({
  discard: vi.fn(async () => true),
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
    setProfileData: vi.fn(),
    completeOnboarding: vi.fn(async () => {}),
    loadInviteData: vi.fn(),
  }),
}));
vi.mock('../YourBand', () => ({
  default: ({ onNoBand, onInvite }: { onNoBand: (you: object) => void; onInvite: () => void }) => (
    <>
      <button type="button" onClick={() => onNoBand({ fullName: 'Leo M.', instruments: [] })}>
        No band yet
      </button>
      <button type="button" onClick={onInvite}>
        I have an invite
      </button>
    </>
  ),
}));
vi.mock('../JoinMyBand', () => ({ default: () => <p>Paste your invite</p>, JoinMyBand: () => <p>Paste your invite</p> }));
vi.mock('@/app/components/notifications/PendingInvitesPrompt', () => ({ PendingInvitesPrompt: () => null }));

import { OnboardingFlow } from '../OnboardingFlow';

beforeEach(() => {
  ob.discard.mockClear();
  ob.start.mockClear();
  ob.goTo.mockClear();
});
afterEach(cleanup);

describe('221: switching to solo asks before the band goes', () => {
  it('says what goes; Keep the band keeps it', () => {
    render(<OnboardingFlow onComplete={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'No band yet' }));
    expect(ob.discard).not.toHaveBeenCalled();
    expect(screen.getByText('Remove Velvet Static?')).toBeTruthy();
    expect(screen.getByText(/This removes 6 songs and 2 invites too\./)).toBeTruthy();
    const keep = screen.getAllByRole('button', { name: 'Keep the band' });
    fireEvent.click(keep[keep.length - 1]);
    expect(ob.discard).not.toHaveBeenCalled();
    expect(ob.start).not.toHaveBeenCalledWith('solo');
  });

  it('Remove it removes the band and goes on as solo', async () => {
    render(<OnboardingFlow onComplete={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'No band yet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove it' }));
    expect(ob.discard).toHaveBeenCalled();
    await waitFor(() => expect(ob.start).toHaveBeenCalledWith('solo'));
  });

  // Re-review N3: closed while the removal runs, a refusal would be silent.
  it('cannot be closed while the band is being removed', async () => {
    let answer!: (ok: boolean) => void;
    ob.discard.mockImplementationOnce(() => new Promise<boolean>((resolve) => { answer = resolve; }));
    render(<OnboardingFlow onComplete={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'No band yet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove it' }));
    // The sheet's own close (same label as the button), and Escape.
    fireEvent.click(screen.getAllByRole('button', { name: 'Keep the band' })[0]);
    fireEvent.keyDown(window, { key: 'Escape' });
    await act(async () => answer(false));
    expect(screen.getByText('We couldn’t remove Velvet Static. Check your connection and try again.')).toBeTruthy();
  });

  // Review L6: a refused delete is told, and nothing moves on.
  it('a band that could not be removed says so and stays', async () => {
    ob.discard.mockResolvedValueOnce(false);
    render(<OnboardingFlow onComplete={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'No band yet' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove it' }));
    expect(await screen.findByText('We couldn’t remove Velvet Static. Check your connection and try again.')).toBeTruthy();
    expect(ob.start).not.toHaveBeenCalledWith('solo');
  });
});

// Review M4: "I have an invite" is the other way back from the band: it asks too.
describe('221: joining another band asks before this one goes', () => {
  it('I have an invite asks first; Keep the band keeps it', () => {
    render(<OnboardingFlow onComplete={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'I have an invite' }));
    expect(screen.getByText('Remove Velvet Static?')).toBeTruthy();
    expect(screen.queryByText('Paste your invite')).toBeNull();
    const keep = screen.getAllByRole('button', { name: 'Keep the band' });
    fireEvent.click(keep[keep.length - 1]);
    expect(ob.discard).not.toHaveBeenCalled();
    expect(screen.queryByText('Paste your invite')).toBeNull();
  });

  it('Remove it removes the band, then the invite can be pasted', async () => {
    render(<OnboardingFlow onComplete={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'I have an invite' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove it' }));
    expect(ob.discard).toHaveBeenCalled();
    expect(await screen.findByText('Paste your invite')).toBeTruthy();
  });
});
