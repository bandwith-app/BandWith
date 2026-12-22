import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const icon = vi.hoisted(() => ({ set: vi.fn(), account: 'me' }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@/lib/services/appBadge', () => ({ syncAppBadge: icon.set }));
vi.mock('@/lib/deviceAccount', () => ({ isDeviceAccount: (id?: string) => id === icon.account }));
import { useAppIconNumber } from '../useAppIconNumber';

const row = (read = false) => ({ read });
const start = { userId: 'me', bell: [row(), row(true)], unreadMessages: 2, lists: [[1], [1]] as unknown[], read: () => true };
beforeEach(() => icon.set.mockClear());

describe('useAppIconNumber', () => {
  it('the bell and the unread messages, and down with the tap', () => {
    const { rerender } = renderHook((p) => useAppIconNumber(p), { initialProps: start });
    expect(icon.set.mock.calls).toEqual([[3]]);
    rerender({ ...start, bell: [row(true), row(true)] });
    expect(icon.set).toHaveBeenLastCalledWith(2);
  });

  it('back in front with the same number: set again, a push may have left another there', () => {
    const { rerender } = renderHook((p) => useAppIconNumber(p), { initialProps: start });
    rerender({ ...start });
    expect(icon.set).toHaveBeenCalledTimes(1);
    rerender({ ...start, lists: [[1], start.lists[1]] });
    expect(icon.set.mock.calls).toEqual([[3], [3]]);
  });

  it('lists not read yet (no signal, last time\'s chats): the icon stays as it is', () => {
    let read = false;
    const p = { ...start, bell: [], unreadMessages: 0, read: () => read };
    const { rerender } = renderHook((x) => useAppIconNumber(x), { initialProps: p });
    expect(icon.set).not.toHaveBeenCalled();
    read = true;
    rerender({ ...p, lists: [[2], [2]] });
    expect(icon.set.mock.calls).toEqual([[0]]);
  });

  it('another account on this phone: not its number', () => {
    renderHook(() => useAppIconNumber({ ...start, userId: 'old' }));
    expect(icon.set).not.toHaveBeenCalled();
  });
});
