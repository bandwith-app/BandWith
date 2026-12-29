/** 2.0, "one system": a field left empty is said under it, as on every other page, not by the browser's own bubble. */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const signUp = vi.hoisted(() => vi.fn());
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ signIn: vi.fn(), signUp, signInWithGoogle: vi.fn(), signInWithApple: vi.fn(), authError: null, clearAuthError: vi.fn() }),
}));
vi.mock('@/lib/OnboardingContext', () => ({ useOnboarding: () => ({ setAccountData: vi.fn(), path: 'creator' }) }));

import { AccountCreation } from '../AccountCreation';

describe('Create account: what is missing', () => {
  it('says it under each field, goes to the first and sends nothing', () => {
    const { container } = render(<AccountCreation onBack={() => {}} onComplete={() => {}} />);
    const form = container.querySelector('form')!;
    expect(form.noValidate).toBe(true);
    fireEvent.submit(form);
    expect(screen.getByText('Enter your name.')).toBeTruthy();
    expect(screen.getByText('Enter a valid email address.')).toBeTruthy();
    expect(screen.getByText('Use at least 8 characters.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByPlaceholderText('Your name'));
    expect(signUp).not.toHaveBeenCalled();

    fireEvent.change(screen.getByPlaceholderText('Your name'), { target: { value: 'Alex Kim' } });
    expect(screen.queryByText('Enter your name.')).toBeNull();
    expect(screen.getByText('Enter a valid email address.')).toBeTruthy();
    fireEvent.submit(form);
    expect(document.activeElement).toBe(screen.getByPlaceholderText('you@email.com'));
    expect(signUp).not.toHaveBeenCalled();
  });
});

describe('an address that has an account already', () => {
  it('says so with Sign in under it, and takes the address along', async () => {
    cleanup();
    signUp.mockResolvedValue({ error: null, session: null, existing: true });
    const onSignIn = vi.fn();
    const { container } = render(<AccountCreation onBack={() => {}} onComplete={() => {}} onSignIn={onSignIn} />);
    fireEvent.change(screen.getByPlaceholderText('Your name'), { target: { value: 'Alex Kim' } });
    fireEvent.change(screen.getByPlaceholderText('you@email.com'), { target: { value: 'alex@example.com' } });
    fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'long enough' } });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText('This email is already registered. Try signing in.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(onSignIn).toHaveBeenCalledWith('alex@example.com');
  });
});
