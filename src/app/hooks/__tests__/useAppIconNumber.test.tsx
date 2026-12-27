import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ShadeNotice } from '@/lib/shade';

const phone = vi.hoisted(() => ({
  icon: vi.fn(), tell: vi.fn(), off: vi.fn(), account: 'me', back: [] as (() => void)[], openedAt: 0,
  shade: [] as unknown[],
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@/lib/services/appBadge', () => ({ putIconNumber: phone.icon }));
vi.mock('@/lib/services/pushNotifications', () => ({ tellIconNumber: phone.tell, PUSH_IN_FRONT_EVENT: 'bw:push-in-front' }));
vi.mock('@/lib/services/shadeNotices', () => ({
  shadeNotices: async () => phone.shade,
  takeDown: async (gone: ShadeNotice[]) => {
    if (!gone.length) return;
    phone.off(gone.map((n) => n.id));
    phone.shade = phone.shade.filter((n) => !gone.includes(n as ShadeNotice));
  },
}));
vi.mock('@/lib/deviceAccount', () => ({ isDeviceAccount: (id?: string) => id === phone.account }));
vi.mock('@/lib/appResume', () => ({
  openedAt: () => phone.openedAt,
  onAppResume: (cb: () => void) => { phone.back.push(cb); return () => {}; },
}));
import { useAppIconNumber } from '../useAppIconNumber';

const T = Date.parse('2026-12-27T15:00:00Z');
const askAgain = vi.fn();
type Props = Parameters<typeof useAppIconNumber>[0];
/** The bell's rows and each chat's unread, read `at`. */
const app = (bell: { id: string; read: boolean }[], chats: { id: string; unread: number }[], at: number, more: Partial<Props> = {}): Props => ({
  userId: 'me', bell, unreadMessages: chats.reduce((s, c) => s + c.unread, 0),
  shown: { bell, bellAt: at, chats, chatsAt: at }, known: true, lists: [bell, chats, at], askAgain, ...more,
});
const notice = (id: string, about: Partial<ShadeNotice>, since = T): ShadeNotice => ({ id, since, ...about });
const pass = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const reopen = async () => { phone.openedAt = Date.now(); act(() => phone.back.forEach((cb) => cb())); await pass(); };

beforeEach(() => {
  vi.useFakeTimers({ now: T });
  phone.icon.mockClear(); phone.tell.mockClear(); phone.off.mockClear(); askAgain.mockClear();
  phone.back.length = 0; phone.shade = []; phone.openedAt = T;
});
afterEach(() => vi.useRealTimers());

describe('useAppIconNumber', () => {
  it('the bell and the unread messages, down with the tap, and said to the server', async () => {
    const { rerender } = renderHook((p) => useAppIconNumber(p), { initialProps: app([{ id: 'a', read: false }], [{ id: 'c', unread: 2 }], T) });
    expect(phone.icon.mock.calls).toEqual([[3]]);
    rerender(app([{ id: 'a', read: true }], [{ id: 'c', unread: 2 }], T));
    expect(phone.icon).toHaveBeenLastCalledWith(2);
    expect(phone.tell.mock.calls).toEqual([[3, true], [2, false]]);
  });

  it('something still new: the notices already read leave the phone, that one stays', async () => {
    phone.shade = [notice('1', { notice: 'a' }), notice('2', { notice: 'b' }), notice('3', { chat: 'c' })];
    renderHook(() => useAppIconNumber(app([{ id: 'a', read: false }, { id: 'b', read: true }], [{ id: 'c', unread: 0 }], T)));
    await pass();
    expect(phone.off.mock.calls).toEqual([[['2', '3']]]);
  });

  it('back in front: what came meanwhile stays until the lists asked since say so', async () => {
    const quiet = [{ id: 'c', unread: 0 }];
    const { rerender } = renderHook((p) => useAppIconNumber(p), { initialProps: app([], quiet, T) });
    await pass(60_000);
    phone.icon.mockClear();
    phone.shade = [notice('1', { chat: 'c' }, Date.now())];
    await reopen();
    expect(phone.off).not.toHaveBeenCalled();
    expect(phone.icon).not.toHaveBeenCalled();
    rerender(app([], [{ id: 'c', unread: 3 }], Date.now()));
    await pass();
    expect(phone.icon.mock.calls).toEqual([[3]]);
    expect(phone.tell).toHaveBeenLastCalledWith(3, true);
    expect(phone.off).not.toHaveBeenCalled();
    // Read on another device: the next list takes it off.
    await pass(1000);
    rerender(app([], quiet, Date.now()));
    await pass();
    expect(phone.off).toHaveBeenCalledWith(['1']);
    expect(phone.icon).toHaveBeenLastCalledWith(0);
  });

  it('opened and no answer (weak signal): asked again, and the icon says what the app shows within 2 seconds', async () => {
    const { rerender } = renderHook((p) => useAppIconNumber(p), { initialProps: app([{ id: 'a', read: true }], [], T) });
    await pass(60_000);
    phone.icon.mockClear();
    phone.shade = [notice('1', { notice: 'a' }, Date.now())];
    await reopen();
    // Known read: off at once, no list needed.
    expect(phone.off).toHaveBeenCalledWith(['1']);
    await pass(2000);
    expect(phone.icon.mock.calls).toEqual([[0]]);
    expect(askAgain).toHaveBeenCalledTimes(1);
    rerender(app([{ id: 'a', read: true }], [], Date.now()));
    await pass(60_000);
    expect(askAgain).toHaveBeenCalledTimes(1);
  });

  it('offline: a notice the app knows nothing of stays and counts', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    phone.openedAt = T + 1;
    phone.shade = [notice('1', { notice: 'new one' }, T + 1)];
    renderHook(() => useAppIconNumber(app([{ id: 'a', read: false }], [], 0)));
    await pass(2000);
    expect(phone.icon.mock.calls).toEqual([[2]]);
    expect(phone.off).not.toHaveBeenCalled();
    expect(askAgain).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it('nothing to go by yet (no list kept, whose admin not known): the icon stays as it is', async () => {
    phone.shade = [notice('1', { chat: 'c' })];
    renderHook(() => useAppIconNumber(app([], [], 0, { known: false })));
    await pass(20_000);
    expect(phone.icon).not.toHaveBeenCalled();
    expect(phone.off).not.toHaveBeenCalled();
    expect(askAgain).toHaveBeenCalledTimes(3);
  });

  it('a push while in front puts its own number on an iPhone: the one on screen goes back', async () => {
    renderHook(() => useAppIconNumber(app([], [], T)));
    phone.icon.mockClear();
    window.dispatchEvent(new CustomEvent('bw:push-in-front'));
    await pass(1000);
    expect(phone.icon.mock.calls).toEqual([[0]]);
  });

  it('another account on this phone: not its number, not its notices', async () => {
    phone.shade = [notice('1', { notice: 'a' })];
    renderHook(() => useAppIconNumber(app([{ id: 'a', read: true }], [], T, { userId: 'old' })));
    await pass(20_000);
    expect(phone.icon).not.toHaveBeenCalled();
    expect(phone.off).not.toHaveBeenCalled();
  });
});
