/** Settings › Privacy & account › Password (2.0): the link to change it, without signing out first. */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

const h = vi.hoisted(() => ({ user: {} as object, reset: vi.fn(async (_e: string): Promise<{ error: Error | null }> => ({ error: null })) }));
vi.mock('@/lib/supabase', () => ({ supabase: {} }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: h.user, resetPassword: h.reset }) }));

import { PasswordRow, passwordKeeper } from '../PasswordRow';

afterEach(() => {
  cleanup();
  h.reset.mockClear();
});
const tap = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });

describe('Password', () => {
  it('sends the link to their own address and says so', async () => {
    h.user = { email: 'leo@example.com', app_metadata: { provider: 'email', providers: ['email'] } };
    render(<PasswordRow />);
    expect(h.reset).not.toHaveBeenCalled();
    await tap('Send the link');
    expect(h.reset).toHaveBeenCalledWith('leo@example.com');
    expect(screen.getByRole('status')).toHaveTextContent('Sent to leo@example.com. The link works for 1 hour.');
  });
  it('tapped twice it sends one; the next can be asked after a minute', async () => {
    vi.useFakeTimers();
    h.user = { email: 'leo@example.com', app_metadata: { providers: ['email'] } };
    render(<PasswordRow />);
    const button = screen.getByRole('button', { name: 'Send the link' });
    await act(async () => {
      button.click();
      button.click();
    });
    expect(h.reset).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button')).toBeNull();
    await act(async () => { vi.advanceTimersByTime(60_000); });
    await tap('Send again');
    expect(h.reset).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
  it('not sent is never said to be sent', async () => {
    h.user = { email: 'leo@example.com', app_metadata: { providers: ['email', 'google'] } };
    h.reset.mockResolvedValueOnce({ error: new Error('Failed to fetch') });
    render(<PasswordRow />);
    await tap('Send the link');
    expect(screen.getByRole('alert')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('button', { name: 'Send the link' })).toBeTruthy();
  });
  it('with Google or Apple there is none here: it says who keeps it, with nothing to send', () => {
    h.user = { email: 'leo@example.com', app_metadata: { provider: 'google', providers: ['google'] } };
    render(<PasswordRow />);
    expect(screen.getByText('You sign in with Google, which keeps your password.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(passwordKeeper({ app_metadata: { provider: 'apple' } })).toBe('Apple');
    expect(passwordKeeper({})).toBeNull();
  });
});
