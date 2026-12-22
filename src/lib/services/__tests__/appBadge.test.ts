/** The number on the app icon goes down with the tap, before the server answers (owner, Dec 22). */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const off = vi.hoisted(() => ({ removeAllDeliveredNotifications: vi.fn(async () => {}) }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('@capacitor/push-notifications', () => ({ PushNotifications: off }));
vi.mock('@capacitor/local-notifications', () => ({ LocalNotifications: off }));

const icon: number[] = [];
beforeEach(() => {
  vi.resetModules();
  icon.length = 0;
  off.removeAllDeliveredNotifications.mockClear();
  (window as unknown as Record<string, unknown>).webkit = { messageHandlers: { bwBadge: { postMessage: (n: number) => icon.push(n) } } };
});

describe('lowerAppBadge', () => {
  it('takes what was opened off the last count, never below zero', async () => {
    const { syncAppBadge, lowerAppBadge } = await import('../appBadge');
    syncAppBadge(3);
    lowerAppBadge(1);
    expect(off.removeAllDeliveredNotifications).not.toHaveBeenCalled();
    lowerAppBadge(0);
    lowerAppBadge(5);
    expect(icon).toEqual([3, 2, 0]);
  });

  it('nothing counted yet: the icon is left to the first count', async () => {
    const { lowerAppBadge } = await import('../appBadge');
    lowerAppBadge(1);
    expect(icon).toEqual([]);
  });
});
