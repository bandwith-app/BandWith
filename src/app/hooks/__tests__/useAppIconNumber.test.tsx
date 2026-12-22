import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const icon = vi.hoisted(() => ({ set: vi.fn(), tell: vi.fn(), account: 'me', back: [] as (() => void)[] }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@/lib/services/appBadge', () => ({ syncAppBadge: icon.set }));
vi.mock('@/lib/services/pushNotifications', () => ({ tellIconNumber: icon.tell }));
vi.mock('@/lib/deviceAccount', () => ({ isDeviceAccount: (id?: string) => id === icon.account }));
vi.mock('@/lib/appResume', () => ({ onAppResume: (cb: () => void) => { icon.back.push(cb); return () => {}; } }));
import { useAppIconNumber } from '../useAppIconNumber';

const row = (read = false) => ({ read });
let readAt = 0;
const start = { userId: 'me', bell: [row(), row(true)], unreadMessages: 2, lists: [[1], [1]] as unknown[], readAt: () => readAt };
beforeEach(() => {
  icon.set.mockClear();
  icon.tell.mockClear();
  icon.back.length = 0;
  readAt = Date.now();
});

describe('useAppIconNumber', () => {
  it('the bell and the unread messages, down with the tap, and said to the server', () => {
    const { rerender } = renderHook((p) => useAppIconNumber(p), { initialProps: start });
    expect(icon.set.mock.calls).toEqual([[3]]);
    rerender({ ...start, bell: [row(true), row(true)] });
    expect(icon.set).toHaveBeenLastCalledWith(2);
    expect(icon.tell.mock.calls).toEqual([[3, true], [2, false]]);
  });

  it('back in front: nothing until both lists were read since, then set even if it is the same', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(Date.now() + 60_000);
      readAt = Date.now();
      // Everything read; then messages arrive while it is in the background.
      const p = { ...start, bell: [], unreadMessages: 0 };
      const { rerender } = renderHook((x) => useAppIconNumber(x), { initialProps: p });
      expect(icon.set.mock.calls).toEqual([[0]]);
      vi.setSystemTime(Date.now() + 60_000);
      icon.back.forEach((cb) => cb());
      // The bell lands first: a 0 here would take the new chat notices off the phone.
      rerender({ ...p, lists: [[2], p.lists[1]] });
      expect(icon.set).toHaveBeenCalledTimes(1);
      readAt = Date.now();
      rerender({ ...p, unreadMessages: 3, lists: [[2], [2]] });
      expect(icon.set.mock.calls).toEqual([[0], [3]]);
      expect(icon.tell).toHaveBeenLastCalledWith(3, true);
      // The same number after another list: set again, a push may have left another there.
      rerender({ ...p, unreadMessages: 3, lists: [[3], [2]] });
      expect(icon.set).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("lists not read yet (no signal, last time's chats, whose admin not known): the icon stays as it is", () => {
    readAt = 0;
    const p = { ...start, bell: [], unreadMessages: 0 };
    const { rerender } = renderHook((x) => useAppIconNumber(x), { initialProps: p });
    rerender({ ...p, lists: [[2], [2]] });
    expect(icon.set).not.toHaveBeenCalled();
  });

  it('another account on this phone: not its number', () => {
    renderHook(() => useAppIconNumber({ ...start, userId: 'old' }));
    expect(icon.set).not.toHaveBeenCalled();
  });
});
