import { describe, it, expect, vi, beforeEach } from 'vitest';

const native = { value: true };
vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => native.value,
    getPlatform: () => (native.value ? 'ios' : 'web'),
  },
  registerPlugin: () => ({ set: async () => {} }),
}));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false }));

describe('app lock', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    native.value = true;
  });

  // UX audit 12-15, E-12: off until the user says yes; the question is due once.
  it('a new install: no lock, and the question is due until answered', async () => {
    const m = await import('../appLock');
    m.adoptLegacyAppLock(false);
    expect(m.isAppLockEnabled()).toBe(false);
    expect(m.shouldLockOnLaunch(true)).toBe(false);
    expect(m.appLockAskDue()).toBe(true);
    m.setAppLockEnabled(false); // Not now
    expect(m.appLockAskDue()).toBe(false);
    expect(m.shouldLockOnLaunch(true)).toBe(false);
  });

  it('a yes locks the next cold start with a saved session', async () => {
    const m = await import('../appLock');
    m.adoptLegacyAppLock(false);
    m.setAppLockEnabled(true);
    expect(m.appLockAskDue()).toBe(false);
    expect(m.shouldLockOnLaunch(true)).toBe(true);
  });

  it('an install that was signed in with the old default keeps its lock, once', async () => {
    const m = await import('../appLock');
    m.adoptLegacyAppLock(true);
    expect(m.shouldLockOnLaunch(true)).toBe(true);
    expect(m.appLockAskDue()).toBe(false);
  });

  // Codex audit 12-17 #5: the cover was synced at module load (lock still off)
  // and never again, so the first session after the upgrade showed the last
  // screen in the app switcher.
  it('keeping the old lock also turns the app-switcher cover on, in this run', async () => {
    const post = vi.fn();
    (window as unknown as { webkit?: unknown }).webkit = { messageHandlers: { bwPrivacyCover: { postMessage: post } } };
    try {
      const m = await import('../appLock');
      expect(post).toHaveBeenLastCalledWith(false);
      const changed = vi.fn();
      window.addEventListener('bw:app-lock', changed);
      m.adoptLegacyAppLock(true);
      window.removeEventListener('bw:app-lock', changed);
      expect(post).toHaveBeenLastCalledWith(true);
      expect(changed).toHaveBeenCalled();
    } finally {
      delete (window as unknown as { webkit?: unknown }).webkit;
    }
  });

  it('after the first launch, a later signed-in launch is not taken for an old install', async () => {
    const m = await import('../appLock');
    m.adoptLegacyAppLock(false); // first launch, signed out
    m.adoptLegacyAppLock(true); // signed in, closed, opened again without answering
    expect(m.shouldLockOnLaunch(true)).toBe(false);
    expect(m.appLockAskDue()).toBe(true);
  });

  it('an old "off" stays off', async () => {
    localStorage.setItem('bw-app-lock-v1', 'off');
    const m = await import('../appLock');
    m.adoptLegacyAppLock(true);
    expect(m.shouldLockOnLaunch(true)).toBe(false);
    expect(m.appLockAskDue()).toBe(false);
  });

  it('never locks without a saved session (a fresh sign-in)', async () => {
    const m = await import('../appLock');
    expect(m.shouldLockOnLaunch(false)).toBe(false);
  });

  it('does not lock again in the same run once unlocked (back from background)', async () => {
    const m = await import('../appLock');
    m.setAppLockEnabled(true);
    m.markUnlocked();
    expect(m.shouldLockOnLaunch(true)).toBe(false);
  });

  it('can be turned off on the device', async () => {
    const m = await import('../appLock');
    m.setAppLockEnabled(false);
    expect(m.shouldLockOnLaunch(true)).toBe(false);
    m.setAppLockEnabled(true);
    expect(m.shouldLockOnLaunch(true)).toBe(true);
  });

  it('never locks on the web', async () => {
    native.value = false;
    const m = await import('../appLock');
    m.setAppLockEnabled(true);
    expect(m.appLockAskDue()).toBe(false);
    expect(m.appLockSupported()).toBe(false);
    expect(m.shouldLockOnLaunch(true)).toBe(false);
  });
});
