/** The number on the app icon. */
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

describe('syncAppBadge', () => {
  it('puts the number on the icon, and at 0 takes the notices off the phone too', async () => {
    const { syncAppBadge } = await import('../appBadge');
    syncAppBadge(3);
    expect(off.removeAllDeliveredNotifications).not.toHaveBeenCalled();
    syncAppBadge(-1);
    expect(icon).toEqual([3, 0]);
    expect(off.removeAllDeliveredNotifications).toHaveBeenCalledTimes(2);
  });

  it('putIconNumber: the number alone, the notices are the shade\'s business', async () => {
    const { putIconNumber } = await import('../appBadge');
    putIconNumber(0);
    expect(icon).toEqual([0]);
    expect(off.removeAllDeliveredNotifications).not.toHaveBeenCalled();
  });
});
