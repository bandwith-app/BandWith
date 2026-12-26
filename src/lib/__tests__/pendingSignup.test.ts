/**
 * Off to the mail app for the code, and back: the phone may have closed the app meanwhile. The page,
 * the address and the digits typed are kept on the device for the code's hour, never the password.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const cap = vi.hoisted(() => ({ native: true }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => cap.native } }));

import { clearPendingSignup, loadPendingSignup, savePendingSignup, type PendingSignup } from '../pendingSignup';

const NOW = Date.UTC(2026, 11, 25, 20, 0, 0);
const entry = (over: Partial<PendingSignup> = {}): PendingSignup => ({
  from: 'sign-up',
  path: 'creator',
  invite: null,
  email: 'alex@example.com',
  code: '482',
  sentAt: NOW,
  sentKnown: true,
  resendAt: NOW + 60_000,
  ...over,
});

beforeEach(() => {
  cap.native = true;
  localStorage.clear();
  sessionStorage.clear();
});

describe('the sign-up waiting for its code', () => {
  it('comes back as it was after the app was closed', () => {
    savePendingSignup(entry());
    expect(loadPendingSignup(NOW + 5 * 60_000)).toEqual(entry());
  });

  it('is forgotten after the code’s hour, and when asked', () => {
    savePendingSignup(entry());
    expect(loadPendingSignup(NOW + 61 * 60_000)).toBeNull();
    // Gone from the device too.
    expect(JSON.stringify({ ...localStorage })).not.toContain('alex@example.com');
    savePendingSignup(entry());
    clearPendingSignup();
    expect(loadPendingSignup(NOW)).toBeNull();
  });

  it('a clock set back, or an entry that isn’t one, is not trusted', () => {
    savePendingSignup(entry());
    expect(loadPendingSignup(NOW - 10 * 60_000)).toBeNull();
    savePendingSignup({ ...entry(), email: '' });
    expect(loadPendingSignup(NOW)).toBeNull();
  });

  it('in a browser it stays in this tab: nothing for the next person on a shared computer', () => {
    cap.native = false;
    savePendingSignup(entry());
    expect(localStorage.length).toBe(0);
    expect(loadPendingSignup(NOW)).toEqual(entry());
    clearPendingSignup();
    expect(sessionStorage.length).toBe(0);
  });
});
