/**
 * Partner, 12-11: "modo offline … non si può fare neanche il log in". On a
 * phone with no passcode and no biometrics the lock asks for the account,
 * which needs the network. Offline it says how to get in (turn on a screen
 * lock), and lets in as soon as the phone has one.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const lock = vi.hoisted(() => ({ info: { kind: 'none', canCheck: false }, auth: vi.fn() }));
vi.mock('@/lib/appLock', () => ({
  getDeviceAuthInfo: vi.fn(async () => lock.info),
  authenticateDevice: lock.auth,
}));
vi.mock('@/lib/splash', () => ({
  splashHold: () => () => {},
  splashPark: () => {},
  splashGone: () => true,
  onSplashGone: () => () => {},
  whenSplashStill: async () => undefined,
}));
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { signInWithPassword: vi.fn() } } }));
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { email: 'leo@example.test', identities: [{ provider: 'google' }] }, signOut: vi.fn() }),
}));

import { AppLockScreen } from '../AppLockScreen';

const online = (v: boolean) => Object.defineProperty(navigator, 'onLine', { value: v, configurable: true });
const comeBack = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')));

describe('the lock screen with no signal and no screen lock', () => {
  beforeEach(() => {
    lock.info = { kind: 'none', canCheck: false };
    lock.auth.mockReset().mockResolvedValue('ok');
    online(false);
  });

  it('says what to do, and opens once the phone has a passcode', async () => {
    const onUnlock = vi.fn();
    render(<AppLockScreen onUnlock={onUnlock} />);
    await screen.findByText(/Turn on a screen lock/);
    expect(screen.queryByText(/Sign in again/)).toBeNull();

    await comeBack(); // still none: nothing is asked
    expect(lock.auth).not.toHaveBeenCalled();
    expect(onUnlock).not.toHaveBeenCalled();

    lock.info = { kind: 'passcode', canCheck: true };
    await comeBack();
    await waitFor(() => expect(onUnlock).toHaveBeenCalledTimes(1));
    expect(lock.auth).toHaveBeenCalledTimes(1);
  });

  it('does not keep asking when the system refuses', async () => {
    lock.info = { kind: 'fingerprint', canCheck: true };
    lock.auth.mockResolvedValue('unavailable');
    render(<AppLockScreen onUnlock={vi.fn()} />);
    await screen.findByText(/Turn on a screen lock/);
    await comeBack();
    await comeBack();
    expect(lock.auth).toHaveBeenCalledTimes(1);
  });

  it('online it still asks for the account', async () => {
    online(true);
    render(<AppLockScreen onUnlock={vi.fn()} />);
    await screen.findByText('Sign in again to open your bands.');
  });
});
