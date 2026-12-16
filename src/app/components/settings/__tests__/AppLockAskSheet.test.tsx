import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';

// UX audit 12-15, E-12: after the first sign-in on a phone, one question
// introduces the app lock; it is never on without a yes.
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' },
  registerPlugin: () => ({ set: async () => {} }),
}));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false }));

import { AppLockAskSheet } from '../AppLockAskSheet';
import { useAppLockAsk, useAppLockAskOpen } from '@/app/hooks/useAppLockAsk';
import * as appLock from '@/lib/appLock';

const Host: React.FC<{ blocked?: boolean }> = ({ blocked = false }) => {
  const ask = useAppLockAsk();
  const open = useAppLockAskOpen(ask, blocked);
  return <AppLockAskSheet open={open} kind={ask.kind} onAnswer={ask.answer} onDismiss={ask.dismiss} />;
};

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.spyOn(appLock, 'getDeviceAuthInfo').mockResolvedValue({ kind: 'faceId', canCheck: true });
});

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
  });
  await act(async () => {
    vi.advanceTimersByTime(1600);
  });
};

describe('App lock question (E-12)', () => {
  it('asks with the phone’s own check, and Turn on stores the yes', async () => {
    render(<Host />);
    await flush();
    expect(screen.getByRole('dialog', { name: 'Lock BandWith with Face ID?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Turn on' }));
    expect(appLock.isAppLockEnabled()).toBe(true);
    expect(appLock.appLockAskDue()).toBe(false);
  });

  it('Not now stores off, and the question does not come back', async () => {
    render(<Host />);
    await flush();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(appLock.isAppLockEnabled()).toBe(false);
    expect(appLock.appLockAskDue()).toBe(false);
  });

  it('waits while something else is up, and never asks a phone with no screen lock', async () => {
    const { unmount } = render(<Host blocked />);
    await flush();
    expect(screen.queryByRole('dialog')).toBeNull();
    unmount();
    vi.mocked(appLock.getDeviceAuthInfo).mockResolvedValue({ kind: 'none', canCheck: false });
    render(<Host />);
    await flush();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
