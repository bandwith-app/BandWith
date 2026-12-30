/** The layer over the app: what it puts on screen when the lock comes, and how it asks for Live again. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React from 'react';
import { act, cleanup, render } from '@testing-library/react';

vi.mock('@capacitor/core', async (orig) => ({ ...(await orig<object>()), Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => false, getPlatform: () => 'ios' }, registerPlugin: () => ({ setShowWhenLocked: async () => {} }) }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true }) }));
const server = vi.hoisted(() => ({ mine: (_id?: string): Promise<string> => Promise.resolve('unknown') }));
vi.mock('@/lib/liveLockStillMine', () => ({ stillMine: (id: string) => server.mine(id) }));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false }));
vi.mock('@/lib/appLock', () => ({
  isAppLockedNow: () => false,
  getDeviceAuthInfo: async () => ({ canCheck: true, method: 'faceId' }),
  authenticateDevice: async () => 'ok',
}));
vi.mock('@/app/components/livelock/LockScreen', () => ({ LockScreen: () => <div data-testid="lock-screen" data-bw-lock-screen="" /> }));

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

const load = async () => {
  const lock = await import('@/lib/liveLock');
  const layer = await import('@/app/components/livelock/LiveLockLayer');
  return { lock, ...layer };
};

describe('the lock’s layer', () => {
  it('the first lock never puts "BandWith is locked" over a Live that is there', async () => {
    const { lock, LiveLockLayer } = await load();
    render(<LiveLockLayer />);
    const live = document.body.appendChild(document.createElement('div'));
    live.setAttribute('data-bw-live-root', '');
    live.setAttribute('data-bw-lock-ok', '');
    lock.enterLive({ eventId: 'e1' });
    await act(() => vi.advanceTimersByTimeAsync(0));
    let shown = 0;
    const seen = new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => (n as Element).matches?.('[data-bw-lock-screen]') && shown++)));
    seen.observe(document.body, { childList: true, subtree: true });
    act(() => lock.lockNow());
    await act(async () => {});
    seen.disconnect();
    expect(shown).toBe(0);
  });

  it('while Live is on its way it is not asked to give up: a slow open still arrives', async () => {
    localStorage.setItem('bw-live-lock-v1', JSON.stringify({ eventId: 'e1', at: Date.now(), locked: true }));
    const { lock, LiveLockLayer, REOPEN_LIVE_EVENT } = await load();
    let asked = 0;
    const slow = (e: Event) => {
      asked++;
      (e as CustomEvent<{ waiting?: boolean }>).detail.waiting = asked > 1;
    };
    window.addEventListener(REOPEN_LIVE_EVENT, slow);
    const { queryByTestId } = render(<LiveLockLayer />);
    for (let i = 0; i < 20; i++) await act(() => vi.advanceTimersByTimeAsync(1_500));
    window.removeEventListener(REOPEN_LIVE_EVENT, slow);
    expect(asked).toBeGreaterThan(12);
    expect(lock.isLiveLocked()).toBe(true);
    // Still to be had: "BandWith is locked" would offer Back to Live.
    const { renderHook } = await import('@testing-library/react');
    expect(renderHook(() => lock.useLiveLock()).result.current.current).toBe(true);
    void queryByTestId;
  });

  it('once it gives up, the way asked for is called off: no Live arrives later by itself', async () => {
    localStorage.setItem('bw-live-lock-v1', JSON.stringify({ eventId: 'e1', at: Date.now(), locked: true }));
    const { LiveLockLayer } = await load();
    const off = vi.fn();
    const asked = vi.fn();
    window.addEventListener('bw:reopen-live-off', off);
    window.addEventListener('bw:reopen-live', asked);
    render(<LiveLockLayer />);
    for (let i = 0; i < 8; i++) await act(() => vi.advanceTimersByTimeAsync(1_500));
    expect(off).not.toHaveBeenCalled();
    for (let i = 0; i < 2; i++) await act(() => vi.advanceTimersByTimeAsync(1_500));
    const times = asked.mock.calls.length;
    for (let i = 0; i < 20; i++) await act(() => vi.advanceTimersByTimeAsync(1_500));
    expect(asked).toHaveBeenCalledTimes(times);
    window.removeEventListener('bw:reopen-live', asked);
    window.removeEventListener('bw:reopen-live-off', off);
    expect(off).toHaveBeenCalledTimes(1);
  });

  // The order that left Live up for good: back from the kept lists first, the server's "no" after.
  it('Live back from what the phone kept, then the server says the gig is not mine: it is closed', async () => {
    localStorage.setItem('bw-live-lock-v1', JSON.stringify({ eventId: 'e1', at: Date.now(), locked: true }));
    let answer: (m: string) => void = () => undefined;
    server.mine = () => new Promise((r) => (answer = r));
    const { lock, LiveLockLayer } = await load();
    const gone = vi.fn();
    window.addEventListener('bw:reopen-live-gone', gone);
    render(<LiveLockLayer />);
    const live = document.body.appendChild(document.createElement('div'));
    live.setAttribute('data-bw-live-root', '');
    live.setAttribute('data-bw-lock-ok', '');
    let close = () => {};
    await act(async () => void (close = lock.enterLive({ eventId: 'e1' })));
    expect(gone).not.toHaveBeenCalled();
    await act(async () => answer('no'));
    window.removeEventListener('bw:reopen-live-gone', gone);
    expect((gone.mock.calls[0][0] as CustomEvent).detail).toEqual({ eventId: 'e1' });
    await act(async () => close());
    const { renderHook } = await import('@testing-library/react');
    expect(renderHook(() => lock.useLiveLock()).result.current.current).toBe(false);
    server.mine = () => Promise.resolve('unknown');
  });

  it('a later lock in another gig asks nothing about the one before', async () => {
    localStorage.setItem('bw-live-lock-v1', JSON.stringify({ eventId: 'e1', at: Date.now(), locked: true }));
    const asked: (string | undefined)[] = [];
    server.mine = (id) => (asked.push(id), Promise.resolve('unknown'));
    const { lock, LiveLockLayer } = await load();
    render(<LiveLockLayer />);
    const live = document.body.appendChild(document.createElement('div'));
    live.setAttribute('data-bw-live-root', '');
    live.setAttribute('data-bw-lock-ok', '');
    let close = () => {};
    await act(async () => void (close = lock.enterLive({ eventId: 'e1' })));
    expect(asked).toContain('e1');
    await act(async () => void (await lock.unlockLive('', { cancel: '', title: '' })));
    await act(async () => close());
    asked.length = 0;
    await act(async () => void (close = lock.enterLive({ eventId: 'e2' })));
    act(() => lock.lockNow());
    await act(async () => {});
    expect(lock.isLiveLocked()).toBe(true);
    expect(asked).not.toContain('e1');
    server.mine = () => Promise.resolve('unknown');
  });
});
