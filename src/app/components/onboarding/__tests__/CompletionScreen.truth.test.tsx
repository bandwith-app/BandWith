/**
 * Dec 20 feedback, last onboarding screen:
 * 200 each invite row says whether its email went ("Email not sent" + Share link);
 * 222 only the songs really saved are counted; the others are named, with Try again.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

const ob = vi.hoisted(() => ({ retry: vi.fn(async () => {}), saved: [] as string[], failed: [] as string[] }));
vi.mock('@/lib/OnboardingContext', () => ({
  useOnboarding: () => ({
    path: 'creator',
    bandId: 'band-1',
    bandData: { name: 'Hudson Street Band' },
    invites: [{ email: 'marta@example.com' }, { email: 'jonah@example.com' }],
    sentInvites: {
      'marta@example.com': { inviteUrl: 'https://app.bandwith.fun/?invite=a', emailSent: true },
      'jonah@example.com': { inviteUrl: 'https://app.bandwith.fun/?invite=b', emailSent: false },
    },
    songs: [{ id: 's1', title: 'One' }, { id: 's2', title: 'Two' }, { id: 's3', title: 'Three' }],
    savedSongIds: ob.saved,
    failedSongIds: ob.failed,
    failedInvites: [],
    profileData: { fullName: 'Alex Rivera' },
    inviteNow: vi.fn(),
    retryUnsaved: ob.retry,
  }),
}));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { email: 'alex.rivera@example.com' } }) }));
vi.mock('@/lib/systemBars', () => ({ setStatusBarTone: vi.fn() }));

import { CompletionScreen } from '../CompletionScreen';

beforeEach(() => {
  ob.retry.mockClear();
  ob.saved = [];
  ob.failed = [];
});

describe('Ready to rock tells the truth', () => {
  it('200: the row of an invite whose email failed says so, with Share link', () => {
    render(<CompletionScreen onComplete={() => {}} />);
    const rows = screen.getAllByRole('listitem');
    const jonah = rows.find((r) => r.textContent?.includes('jonah@example.com'))!;
    const marta = rows.find((r) => r.textContent?.includes('marta@example.com'))!;
    expect(within(jonah).getByText('Email not sent')).toBeTruthy();
    expect(within(jonah).getByRole('button', { name: 'Share link' })).toBeTruthy();
    expect(within(marta).getByText('Invite sent')).toBeTruthy();
    expect(screen.queryByText(/They get an email with a link to join/)).toBeNull();
  });

  it('222: 3 songs picked, none saved: 0 in the repertoire, "3 songs not saved", Try again', () => {
    ob.failed = ['s1', 's2', 's3'];
    render(<CompletionScreen onComplete={() => {}} />);
    expect(screen.getByText('3 songs not saved')).toBeTruthy();
    expect(screen.getAllByLabelText('Songs in repertoire: 0').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(ob.retry).toHaveBeenCalled();
  });
});
