/**
 * 12-21: a notification tapped on the phone is read once its screen is open,
 * not at the tap: "Stay" in Live (or Keep editing) leaves it unread.
 */
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ tap: null as null | ((a: unknown) => void), read: vi.fn(async () => ({ error: null })) }));
vi.mock('@capacitor/core', async (orig) => ({ ...(await orig<object>()), Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios', isPluginAvailable: () => true } }));
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }));
vi.mock('@/lib/services/notifications', () => ({ markAsRead: h.read }));
vi.mock('@/lib/services/pushNotifications', () => ({
  isPushSupported: () => true,
  isNative: () => true,
  isNativePlatform: () => true,
  checkPushPermissions: async () => 'granted',
  createNotificationChannel: async () => {},
  pushTokenAge: () => 0,
  subscribeToPush: async () => ({ success: true }),
  setupNativePushListeners: (_seen: unknown, tap: (a: unknown) => void) => {
    h.tap = tap;
    return () => {};
  },
}));

import { usePushNotifications } from '../usePushNotifications';

describe('a notification tapped on the phone', () => {
  it('goes to the app with its id, still unread', async () => {
    const { result } = renderHook(() => usePushNotifications());
    await act(async () => void (await result.current.initialize()));
    const asked: unknown[] = [];
    const hear = (e: Event) => asked.push((e as CustomEvent).detail);
    window.addEventListener('push-navigate', hear);
    act(() => h.tap!({ actionId: 'tap', notification: { data: { type: 'event_update', event_id: 'e1', notification_id: 'n1' } } }));
    window.removeEventListener('push-navigate', hear);
    expect(asked).toEqual([expect.objectContaining({ screen: 'event', eventId: 'e1', notificationId: 'n1' })]);
    expect(h.read).not.toHaveBeenCalled();
  });
});
