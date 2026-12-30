/** The lock in Live: when it comes, what it stops, and that nothing but the device's unlock takes it off. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const device = { native: true, canCheck: true, result: 'ok' };
vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => device.native, getPlatform: () => (device.native ? 'ios' : 'web') },
  registerPlugin: () => ({ setShowWhenLocked: async () => {} }),
}));
vi.mock('@/lib/supabase', () => ({ isDemoMode: false }));
vi.mock('@/lib/appLock', () => ({
  getDeviceAuthInfo: async () => ({ canCheck: device.canCheck, method: 'faceId' }),
  authenticateDevice: async () => device.result,
}));

const PLACE = { eventId: 'e1', bandId: 'b1', userId: 'u1' };
const labels = { cancel: 'Cancel', title: 'Unlock' };

const open = async () => {
  const m = await import('../liveLock');
  const close = m.enterLive(PLACE);
  await vi.advanceTimersByTimeAsync(0);
  return { m, close };
};

describe('lock in Live', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    localStorage.clear();
    Object.assign(device, { native: true, canCheck: true, result: 'ok' });
  });
  afterEach(() => vi.useRealTimers());

  it('locks after a minute without a touch, not before', async () => {
    const { m } = await open();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(m.isLiveLocked()).toBe(false);
    await vi.advanceTimersByTimeAsync(1_500);
    expect(m.isLiveLocked()).toBe(true);
  });

  it('a touch starts the minute again; the first touch after a minute away finds it locked', async () => {
    const { m } = await open();
    await vi.advanceTimersByTimeAsync(50_000);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(50_000);
    expect(m.isLiveLocked()).toBe(false);
    vi.setSystemTime(Date.now() + 120_000); // the timers slept
    m.liveTouched();
    expect(m.isLiveLocked()).toBe(true);
  });

  it('putting the clock back does not keep it open', async () => {
    const { m } = await open();
    vi.setSystemTime(Date.now() - 3_600_000);
    expect(m.lockGate()).toBe(true);
  });

  it('the song said before Live has said it is there is kept', async () => {
    const m = await import('../liveLock');
    const { renderHook } = await import('@testing-library/react');
    // The screen's effect runs before its page's.
    m.bandNow(false, 's1');
    const close = m.enterLive(PLACE);
    const state = renderHook(() => m.useLiveLock());
    expect(state.result.current.songNow).toBe('s1');
    close();
    expect(renderHook(() => m.useLiveLock()).result.current.songNow).toBeNull();
    state.unmount();
  });

  it('a device with nothing to ask is never locked', async () => {
    device.canCheck = false;
    const { m } = await open();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(m.isLiveLocked()).toBe(false);
    expect(m.lockGate()).toBe(false);
  });

  it('a computer or a browser has no lock', async () => {
    device.native = false;
    const { m } = await open();
    await vi.advanceTimersByTimeAsync(120_000);
    m.lockNow();
    expect(m.isLiveLocked()).toBe(false);
  });

  it('a tapped link is kept past Back to Live, and opens at whichever unlock comes', async () => {
    const { m } = await open();
    m.lockNow();
    const link = vi.fn();
    expect(m.lockGate(link, 'https://example.test/invite/a')).toBe(true);
    // The same one tapped twice opens once.
    m.lockGate(link, 'https://example.test/invite/a');
    m.backToLive();
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(link).not.toHaveBeenCalled();
    await m.unlockLive('why', labels);
    expect(link).toHaveBeenCalledTimes(1);
  });

  it('a link that came while the app was opening is not lost on a device with nothing to ask', async () => {
    const { m } = await open();
    m.lockNow();
    const link = vi.fn();
    device.canCheck = false;
    m.restoreLiveLock();
    m.lockGate(link, 'x');
    await vi.advanceTimersByTimeAsync(0);
    expect(m.isLiveLocked()).toBe(false);
    expect(link).toHaveBeenCalledTimes(1);
  });

  it('the band moving on takes away what covers Live', async () => {
    const { m } = await open();
    m.lockNow();
    m.openLockedRepertoire();
    m.lockGate(() => {});
    m.bandNow(true, 's1');
    expect(m.isLiveLocked()).toBe(true);
    const { renderHook } = await import('@testing-library/react');
    const { result } = renderHook(() => m.useLiveLock());
    expect(result.current).toMatchObject({ asked: false, repertoire: false });
  });

  it('the band starting leaves a repertoire in somebody’s hands, and says so there; another song alone does nothing', async () => {
    const { m } = await open();
    m.lockNow();
    m.openLockedRepertoire();
    const { renderHook } = await import('@testing-library/react');
    const { result, rerender } = renderHook(() => m.useLiveLock());
    m.bandNow(false, 's2');
    rerender();
    expect(result.current).toMatchObject({ repertoire: true, songNow: 's2' });
    const release = m.holdRepertoire(() => true);
    m.bandNow(true, 's2');
    rerender();
    expect(result.current).toMatchObject({ repertoire: true, playing: true });
    release();
    m.bandNow(false, 's2');
    m.bandNow(true, 's2');
    rerender();
    expect(result.current.repertoire).toBe(false);
  });

  it('a new date or new times move the lock’s place, without counting as a touch', async () => {
    const { m } = await open();
    await vi.advanceTimersByTimeAsync(30_000);
    m.placeMoved({ ...PLACE, date: '2026-11-24', start: '20:00', end: '22:00' });
    expect(JSON.parse(localStorage.getItem('bw-live-lock-v1')!)).toMatchObject({ date: '2026-11-24', start: '20:00' });
    await vi.advanceTimersByTimeAsync(31_000);
    expect(m.isLiveLocked()).toBe(true);
  });

  it('the app’s own lock proving the person opens the kept links too', async () => {
    const { m } = await open();
    m.lockNow();
    const link = vi.fn();
    m.lockGate(link, 'a');
    m.releaseLiveLock();
    await vi.advanceTimersByTimeAsync(0);
    expect(m.isLiveLocked()).toBe(false);
    expect(link).toHaveBeenCalledTimes(1);
  });

  it('a sign-in link goes first, and is waited for', async () => {
    const { m } = await open();
    m.lockNow();
    const done: string[] = [];
    m.lockGate(() => void done.push('invite'), 'invite');
    m.lockGate(async () => {
      await new Promise((r) => setTimeout(r, 100));
      done.push('sign-in');
    }, 'auth', true);
    await m.unlockLive('why', labels);
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toEqual(['sign-in', 'invite']);
  });

  it('a kept link is forgotten after a day', async () => {
    const { m } = await open();
    m.lockNow();
    const link = vi.fn();
    m.lockGate(link, 'a');
    vi.setSystemTime(Date.now() + 25 * 3_600_000);
    await m.unlockLive('why', labels);
    expect(link).not.toHaveBeenCalled();
  });

  it('a kept link is the account’s that got it: another one never opens it', async () => {
    const { m } = await open();
    const account = await import('../deviceAccount');
    account.setDeviceAccount('u1');
    m.lockNow();
    const link = vi.fn();
    m.lockGate(link, 'a');
    account.setDeviceAccount('u2');
    m.releaseLiveLock();
    await vi.advanceTimersByTimeAsync(0);
    expect(link).not.toHaveBeenCalled();
  });

  it('what is asked for waits for the unlock, and is dropped by Back to Live', async () => {
    const { m } = await open();
    m.lockNow();
    const go = vi.fn();
    expect(m.lockGate(go)).toBe(true);
    m.backToLive();
    await m.unlockLive('r', labels);
    expect(go).not.toHaveBeenCalled();
    m.lockNow();
    m.lockGate(go);
    expect(go).not.toHaveBeenCalled();
    await m.unlockLive('r', labels);
    expect(go).toHaveBeenCalledTimes(1);
    expect(m.isLiveLocked()).toBe(false);
  });

  it.each(['cancelled', 'failed'])('a check that was %s unlocks nothing', async (result) => {
    const { m } = await open();
    m.lockNow();
    device.result = result;
    const go = vi.fn();
    m.lockGate(go);
    expect(await m.unlockLive('r', labels)).toBe(result);
    expect(m.isLiveLocked()).toBe(true);
    expect(go).not.toHaveBeenCalled();
  });

  it('a code taken off the device meanwhile leaves nothing to ask', async () => {
    const { m } = await open();
    m.lockNow();
    Object.assign(device, { result: 'failed', canCheck: false });
    await m.unlockLive('r', labels);
    expect(m.isLiveLocked()).toBe(false);
  });

  it('closing Live by itself does not take the lock off', async () => {
    const { m, close } = await open();
    m.lockNow();
    close();
    expect(m.isLiveLocked()).toBe(true);
    expect(localStorage.getItem('bw-live-lock-v1')).toContain('"locked":true');
  });

  it('Live left open when the app closed comes back locked, however soon', async () => {
    await open();
    vi.resetModules();
    const again = await import('../liveLock');
    expect(again.isLiveLocked()).toBe(true);
    expect(again.lockGate()).toBe(true);
  });

  it('Live closed by the person before the minute leaves nothing behind', async () => {
    const { m, close } = await open();
    close();
    expect(m.isLiveLocked()).toBe(false);
    expect(localStorage.getItem('bw-live-lock-v1')).toBeNull();
  });

  it('opening Live again while locked does not unlock it', async () => {
    const { m } = await open();
    m.lockNow();
    m.enterLive(PLACE);
    expect(m.isLiveLocked()).toBe(true);
  });

  it('Back is the lock’s before any chain of the app', async () => {
    const stack = await import('../backStack');
    const app = vi.fn(() => true);
    stack.setAppBack(app);
    const off = stack.setLockBack(() => true);
    expect(stack.runBack('native')).toBe(true);
    expect(stack.runLockBack()).toBe(true);
    expect(app).not.toHaveBeenCalled();
    off();
    stack.runBack('native');
    expect(app).toHaveBeenCalledTimes(1);
  });

  it('no link and no file leaves the app', async () => {
    const { m } = await open();
    m.lockNow();
    const opened = vi.spyOn(window, 'open').mockImplementation(() => null);
    const { openLinkInApp } = await import('../openLink');
    await openLinkInApp('https://example.com/');
    const { openSongResource } = await import('../services/songFiles');
    await openSongResource({ name: 'a', url: 'https://example.com/a.pdf' } as never);
    expect(opened).not.toHaveBeenCalled();
    expect(m.isLiveLocked()).toBe(true);
    opened.mockRestore();
  });
});

describe('the repertoire behind the lock', () => {
  it('is only for the band the person belongs to: a sub or somebody with no band gets none', async () => {
    const { bandForRepertoire } = await import('../liveLock');
    expect(bandForRepertoire('b1', [{ id: 'b1' }])).toBe('b1');
    expect(bandForRepertoire('b1', [{ id: 'b2' }])).toBeUndefined();
    expect(bandForRepertoire('b1', [])).toBeUndefined();
    expect(bandForRepertoire(undefined, [{ id: 'b1' }])).toBeUndefined();
  });
});

describe('an account that leaves the device', () => {
  it('takes the lock with it: nothing of it is left to protect, and the next sign-in is not met by it', async () => {
    const lock = await import('../liveLock');
    const { setDeviceAccount } = await import('../deviceAccount');
    setDeviceAccount('u1');
    lock.enterLive({ userId: 'u1', eventId: 'e1', bandId: 'b1' } as never);
    lock.lockNow();
    expect(lock.isLiveLocked()).toBe(true);
    setDeviceAccount(null);
    expect(lock.isLiveLocked()).toBe(false);
  });

});
