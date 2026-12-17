/**
 * UX audit 12-15 · sign-in recovery:
 * - E-13: an unconfirmed email asks for its 6-digit code right here, offers a
 *   new code at once, and the code signs the person in.
 * - E-15: "Forgot password?" carries the typed email.
 * - E-16: wrong password hints at Google / Apple.
 * - E-17: quick sign-in is never asked before the password is checked; it is
 *   offered only after a sign-in that worked.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

const signIn = vi.fn();
const verifyOtp = vi.fn();
const resend = vi.fn();

vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({
    signIn,
    signInWithGoogle: vi.fn(),
    signInWithApple: vi.fn(),
    isAuthenticated: false,
    authError: null,
    clearAuthError: vi.fn(),
  }),
}));
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { verifyOtp: (...a: unknown[]) => verifyOtp(...a), resend: (...a: unknown[]) => resend(...a), getSession: vi.fn(async () => ({ data: { session: null } })) } },
  getAuthCallbackUrl: () => 'https://app.bandwith.fun/auth/callback',
}));
vi.mock('@/lib/services/biometric', () => ({
  checkBiometricAvailability: vi.fn(async () => ({ isAvailable: true, hasCredentials: false, biometryType: 'faceId' })),
}));

import { SignInScreen } from '../SignInScreen';
import { takeQuickSignInOffer } from '@/lib/quickSignInOffer';

function fill(email: string, password: string) {
  fireEvent.change(screen.getByPlaceholderText('you@yourband.com'), { target: { value: email } });
  fireEvent.change(screen.getByPlaceholderText('Your password'), { target: { value: password } });
  fireEvent.click(screen.getByRole('button', { name: /^Sign in$/i }));
}

describe('Sign in: recovery paths (UX audit E-13, E-15, E-16, E-17)', () => {
  beforeEach(() => {
    signIn.mockReset();
    verifyOtp.mockReset();
    resend.mockReset();
    sessionStorage.clear();
  });

  it('unconfirmed email: asks for the code here, resends at once, and the code signs in', async () => {
    signIn.mockResolvedValue({ error: { code: 'email_not_confirmed', message: 'Email not confirmed' } });
    resend.mockResolvedValue({ error: null });
    verifyOtp.mockResolvedValue({ data: { session: { access_token: 'x' } }, error: null });
    const onSuccess = vi.fn();
    render(<SignInScreen onBack={() => {}} onSuccess={onSuccess} onForgotPassword={() => {}} />);

    fill('drummer@nybands.com', 'secret123');

    expect(await screen.findByText(/Confirm your email first\. Enter the 6-digit code we emailed to/)).toBeTruthy();
    expect(screen.getByText('drummer@nybands.com')).toBeTruthy();

    const resendButton = screen.getByRole('button', { name: /new code/i });
    expect((resendButton as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(resendButton);
    await waitFor(() => expect(resend).toHaveBeenCalledWith(expect.objectContaining({ email: 'drummer@nybands.com' })));

    fireEvent.change(screen.getByLabelText('Confirmation code'), { target: { value: '123456' } });
    await waitFor(() => expect(verifyOtp).toHaveBeenCalledWith(expect.objectContaining({ email: 'drummer@nybands.com', token: '123456' })));
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  }, 20000);

  it('wrong password: says so and points people who used Google or Apple to those buttons', async () => {
    signIn.mockResolvedValue({ error: { code: 'invalid_credentials', message: 'Invalid login credentials' } });
    render(<SignInScreen onBack={() => {}} onSuccess={() => {}} onForgotPassword={() => {}} />);
    fill('drummer@nybands.com', 'guess');
    expect(await screen.findByText('Wrong email or password.')).toBeTruthy();
    expect(screen.getByText('Signed up with Google or Apple? Use that button above. Or reset your password.')).toBeTruthy();
  });

  it('"Forgot password?" carries the email already typed', () => {
    const onForgot = vi.fn();
    render(<SignInScreen onBack={() => {}} onSuccess={() => {}} onForgotPassword={onForgot} />);
    fireEvent.change(screen.getByPlaceholderText('you@yourband.com'), { target: { value: ' drummer@nybands.com ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(onForgot).toHaveBeenCalledWith('drummer@nybands.com');
  });

  it('quick sign-in: no Face ID question before the password is checked', async () => {
    signIn.mockResolvedValue({ error: { code: 'invalid_credentials', message: 'Invalid login credentials' } });
    render(<SignInScreen onBack={() => {}} onSuccess={() => {}} onForgotPassword={() => {}} />);
    await waitFor(() => expect(screen.getByRole('button', { name: /^Sign in$/i })).toBeTruthy());
    await new Promise((r) => setTimeout(r, 0));
    fill('drummer@nybands.com', 'guess');
    expect(await screen.findByText('Wrong email or password.')).toBeTruthy();
    expect(screen.queryByText(/Enable Face ID/)).toBeNull();
    expect(takeQuickSignInOffer()).toBeNull();
  });

  it('quick sign-in: offered only after a sign-in that worked', async () => {
    signIn.mockResolvedValue({ error: null });
    const onSuccess = vi.fn();
    render(<SignInScreen onBack={() => {}} onSuccess={onSuccess} onForgotPassword={() => {}} />);
    await new Promise((r) => setTimeout(r, 0));
    fill('Drummer@NYBands.com', 'right');
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
    expect(screen.queryByText(/Enable Face ID/)).toBeNull();
    expect(takeQuickSignInOffer()).toEqual({ email: 'drummer@nybands.com', replacing: undefined });
  });
});
