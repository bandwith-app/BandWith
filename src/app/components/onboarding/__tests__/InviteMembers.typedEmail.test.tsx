/**
 * UX review 12-15: on "Invite your bandmates" a whole email typed in the field
 * left "Send invites" disabled until the small "+" was pressed, so it looked
 * broken. Send takes the typed address too. The sheet says what members see.
 */
import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';

const ob = vi.hoisted(() => ({ addInvite: vi.fn(), removeInvite: vi.fn() }));
vi.mock('@/lib/OnboardingContext', async (orig) => ({
  ...(await orig<typeof import('@/lib/OnboardingContext')>()),
  useOnboarding: () => ({ invites: [], addInvite: ob.addInvite, removeInvite: ob.removeInvite, path: 'creator', sentInvites: {} }),
}));
vi.mock('@/lib/haptics', () => ({
  haptic: { tap: vi.fn(), medium: vi.fn(), confirm: vi.fn(), delete: vi.fn(), selection: vi.fn(), success: vi.fn(), error: vi.fn() },
}));

import InviteMembers from '../InviteMembers';

afterEach(cleanup);

describe('onboarding: Invite your bandmates', () => {
  it('with an email typed and not added, Send invites sends it', async () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    render(<InviteMembers onBack={() => {}} onComplete={onComplete} />);
    expect((screen.getByRole('button', { name: /send invites/i }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'Sam.Lee@example.com ' } });
    const send = screen.getByRole('button', { name: /send 1 invite/i }) as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    expect(ob.addInvite).toHaveBeenCalledWith({ email: 'sam.lee@example.com', permission: 'member' });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(onComplete).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('says what the invitee gets and what members see', () => {
    render(<InviteMembers onBack={() => {}} onComplete={() => {}} />);
    expect(screen.getByText(/gets an email with a link to join/i).textContent).toMatch(/only their own fee/);
  });

  it('the details sheet says Instrument and Access, with what each access means', () => {
    render(<InviteMembers onBack={() => {}} onComplete={() => {}} />);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'ana@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add bandmate' }));
    expect(screen.getByText('Instrument')).toBeTruthy();
    expect(screen.getByText('Access')).toBeTruthy();
    expect(screen.getByText('Sees gigs, rehearsals and songs, and only their own fee')).toBeTruthy();
    expect(screen.getByRole('button', { name: /trumpet/i })).toBeTruthy();
  });
});
