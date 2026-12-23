import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';

type BadgeHandler = { postMessage: (n: number) => void };

/**
 * Puts this number on the app icon (which one: useAppIconNumber).
 * - iOS: the number on the icon (native bridge `bwBadge`).
 * - iOS and Android: with nothing unread, the delivered notifications leave
 *   Notification Center / the shade, which also clears Android's launcher dot.
 */
export function syncAppBadge(count: number): void {
  if (!Capacitor.isNativePlatform()) return;
  const n = Math.max(0, Math.floor(count || 0));
  const handler = (window as unknown as { webkit?: { messageHandlers?: { bwBadge?: BadgeHandler } } }).webkit
    ?.messageHandlers?.bwBadge;
  try {
    handler?.postMessage(n);
  } catch {
    /* older native shell */
  }
  if (n === 0) {
    void PushNotifications.removeAllDeliveredNotifications().catch(() => {});
    void LocalNotifications.removeAllDeliveredNotifications().catch(() => {});
  }
}
