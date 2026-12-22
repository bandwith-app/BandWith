/**
 * Dec 20 feedback 200 (review M2): a second invite to the same address within
 * 10 minutes is refused by send-email (emailSent false, emailRecent true). The
 * first email went: the row keeps "Invite sent" and the sheet says so.
 */
import React from 'react';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../AuthContext', () => ({
  useAuth: () => ({ user: { id: 'u1', email: 'leo@example.com' }, refreshProfile: vi.fn().mockResolvedValue(undefined) }),
}));
const chain: Record<string, unknown> = {};
for (const m of ['select', 'eq', 'single', 'insert', 'upsert', 'update']) chain[m] = () => chain;
chain.then = (ok: (v: unknown) => unknown, ko?: (e: unknown) => unknown) =>
  Promise.resolve({ data: { sub_tier: 'single_band' }, error: null }).then(ok, ko);
vi.mock('../supabase', () => ({
  supabase: { from: () => chain, storage: { from: () => ({}) } },
  getOnboardingProgress: vi.fn(),
  updateOnboardingProgress: vi.fn().mockResolvedValue({ data: null, error: null }),
  createOnboardingProgress: vi.fn(),
}));
vi.mock('../services/bands', () => ({ createBand: vi.fn(async () => ({ data: { id: 'b1', name: 'The Lines' }, error: null })) }));
vi.mock('../onboardingBandLogo', () => ({ storeOnboardingBandLogo: vi.fn().mockResolvedValue(undefined) }));
const invite = vi.hoisted(() => vi.fn());
vi.mock('../services/invitations', () => ({
  acceptInvitation: vi.fn(),
  InviteError: class extends Error {},
  inviteErrorMessage: () => '',
  inviteToBand: invite,
  parseInviteCode: vi.fn(),
  previewInvitation: vi.fn(),
}));
vi.mock('../systemBars', () => ({ setStatusBarTone: vi.fn() }));

import { OnboardingProvider, useOnboarding } from '../OnboardingContext';
import { UserError } from '../userError';
import { CompletionScreen } from '@/app/components/onboarding/CompletionScreen';

let ob: ReturnType<typeof useOnboarding>;
function Screen() {
  ob = useOnboarding();
  return ob.bandId ? <CompletionScreen onComplete={() => {}} /> : null;
}

const url = 'https://app.bandwith.fun/?invite=tok';
const sendFromSheet = async (address: string) => {
  fireEvent.change(screen.getByPlaceholderText('bandmate@email.com'), { target: { value: address } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Send invite' }));
  });
};

const bandSaved = async () => {
  render(
    <OnboardingProvider>
      <Screen />
    </OnboardingProvider>,
  );
  await act(async () => {
    ob.startOnboarding('creator');
    ob.setBandData({ name: 'The Lines' });
    ob.setProfileData({ fullName: 'Leo M.', instruments: ['guitar'] });
  });
  await act(async () => {
    await ob.saveBand({ name: 'The Lines' });
  });
};
const openSheet = () => fireEvent.click(screen.getByRole('button', { name: /^Invite (your bandmates|another bandmate)$/ }));

beforeEach(() => {
  cleanup();
  invite.mockReset();
});

describe('Ready to rock: inviting the same address again', () => {
  it('keeps "Invite sent" and says the email already went', async () => {
    invite
      .mockResolvedValueOnce({ kind: 'invited', token: 'tok', inviteUrl: url, emailSent: true })
      .mockResolvedValueOnce({ kind: 'invited', token: 'tok', inviteUrl: url, emailSent: false, emailRecent: true });
    await bandSaved();
    openSheet();
    await sendFromSheet('marta@example.com');
    expect(screen.getByText('Invite sent to marta@example.com.')).toBeTruthy();
    await sendFromSheet('marta@example.com');

    expect(invite).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Email already sent to marta@example.com a few minutes ago.')).toBeTruthy();
    expect(screen.queryByText(/Email not sent/)).toBeNull();
    expect(screen.getByText('Invite sent')).toBeTruthy();
  });

  it('an admin invited in the step before stays an admin, with the name and instrument typed there', async () => {
    invite
      .mockResolvedValueOnce({ kind: 'invited', token: 'tok', inviteUrl: url, emailSent: true })
      .mockResolvedValueOnce({ kind: 'invited', token: 'tok', inviteUrl: url, emailSent: false, emailRecent: true });
    await bandSaved();
    await act(async () => {
      await ob.inviteNow({ email: 'marta@example.com', name: 'Marta Ruiz', instruments: ['vocals'], permission: 'admin' });
    });
    openSheet();
    await sendFromSheet('Marta@example.com');
    expect(invite.mock.calls.map(([i]) => i.role)).toEqual(['admin', 'admin']);
    expect(invite.mock.calls[1][0]).toMatchObject({ inviteeName: 'Marta Ruiz', inviteeInstrument: 'vocals' });
    await sendFromSheet('jonah@example.com');
    expect(invite.mock.calls[2]?.[0].role).toBe('member');
  });

  it('a refused invite says why; only no signal is said as a connection problem', async () => {
    invite.mockRejectedValueOnce(new UserError('Already in this band')).mockRejectedValueOnce(new Error('Failed to fetch'));
    await bandSaved();
    openSheet();
    await sendFromSheet('leo@example.com');
    expect(screen.getByText('Already in this band')).toBeTruthy();
    expect(screen.queryByText(/Check your connection/)).toBeNull();
    await sendFromSheet('sam@example.com');
    expect(screen.getByText('We couldn’t send the invite. Check your connection and try again.')).toBeTruthy();
  });
});
