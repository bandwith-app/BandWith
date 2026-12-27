/**
 * Release 2.0 (owner, 12-25): the unlock is the end of the launch splash. The
 * lock keeps the splash's still logo on screen, the system check comes over it,
 * and a yes opens the app with no page in between. Only a check that didn't go
 * through shows the choices, under the same logo.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const lock = vi.hoisted(() => ({ info: { kind: 'faceId', canCheck: true }, auth: vi.fn() }));
const splash = vi.hoisted(() => ({ release: vi.fn(), hold: vi.fn(), park: vi.fn(), still: Promise.resolve(), shown: true }));
const signIn = vi.hoisted(() => vi.fn());
vi.mock('@/lib/appLock', () => ({ getDeviceAuthInfo: vi.fn(async () => lock.info), authenticateDevice: lock.auth }));
vi.mock('@/lib/splash', () => ({
  splashHold: () => { splash.hold(); return splash.release; },
  splashPark: splash.park,
  splashGone: () => !splash.shown,
  onSplashGone: () => () => {},
  whenSplashStill: () => splash.still,
}));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { signInWithPassword: signIn } } }));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'leo@example.test', identities: [{ provider: 'email' }] }, signOut: vi.fn() }),
}));

import { AppLockScreen } from '../AppLockScreen';

const buttons = () => screen.queryAllByRole('button').map((b) => b.textContent);

beforeEach(() => {
  lock.info = { kind: 'faceId', canCheck: true };
  lock.auth.mockReset();
  signIn.mockReset();
  splash.release.mockReset();
  splash.hold.mockReset();
  splash.park.mockReset();
  splash.still = Promise.resolve();
  splash.shown = true;
});

describe('the lock is the still logo of the splash', () => {
  it('asks once the logo stands still, with no page of its own', async () => {
    let still = () => {};
    splash.still = new Promise<void>((r) => { still = r; });
    let answer: (v: string) => void = () => {};
    lock.auth.mockImplementation(() => new Promise((r) => { answer = r; }));
    const onUnlock = vi.fn();
    const { unmount } = render(<AppLockScreen onUnlock={onUnlock} />);
    expect(splash.hold).toHaveBeenCalledTimes(1);
    await act(async () => {});
    expect(lock.auth).not.toHaveBeenCalled();
    await act(async () => still());
    await waitFor(() => expect(lock.auth).toHaveBeenCalledTimes(1));
    expect(buttons()).toEqual([]);
    expect(splash.park).not.toHaveBeenCalled();
    await act(async () => answer('ok'));
    expect(onUnlock).toHaveBeenCalledTimes(1);
    expect(buttons()).toEqual([]);
    unmount();
    expect(splash.release).toHaveBeenCalledTimes(1);
  });

  it('canceled: the logo moves up and the three choices show; trying again opens', async () => {
    lock.auth.mockResolvedValueOnce('cancelled').mockResolvedValueOnce('ok');
    const onUnlock = vi.fn();
    render(<AppLockScreen onUnlock={onUnlock} />);
    const again = await screen.findByRole('button', { name: 'Unlock with Face ID' });
    expect(buttons()).toEqual(['Unlock with Face ID', 'Use password', 'Sign out']);
    // The logo is parked right after the choices are drawn: on a loaded machine that is a moment later.
    await waitFor(() => expect(splash.park).toHaveBeenCalled());
    fireEvent.click(again);
    await waitFor(() => expect(onUnlock).toHaveBeenCalledTimes(1));
  });

  it('the right password opens the same way', async () => {
    lock.auth.mockResolvedValue('cancelled');
    signIn.mockResolvedValue({ error: null });
    const onUnlock = vi.fn();
    render(<AppLockScreen onUnlock={onUnlock} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use password' }));
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    await waitFor(() => expect(onUnlock).toHaveBeenCalledTimes(1));
  });

  it('no splash on screen: the lock draws the logo itself', async () => {
    splash.shown = false;
    lock.auth.mockResolvedValue('cancelled');
    render(<AppLockScreen onUnlock={vi.fn()} />);
    await screen.findByRole('button', { name: 'Unlock with Face ID' });
    expect(screen.getByTestId('lock-mark').querySelector('svg')).not.toBeNull();
  });
});
