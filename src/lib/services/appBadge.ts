import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';

type BadgeHandler = { postMessage: (n: number) => void };

/**
 * iPhone: this number on the app icon (native bridge `bwBadge`; at 0 it empties Notification Center too).
 * Which one, and Android, whose launchers count the notices in the shade: useAppIconNumber.
 */
export function putIconNumber(count: number): void {
  if (!Capacitor.isNativePlatform()) return;
  const handler = (window as unknown as { webkit?: { messageHandlers?: { bwBadge?: BadgeHandler } } }).webkit
    ?.messageHandlers?.bwBadge;
  try {
    handler?.postMessage(Math.max(0, Math.floor(count || 0)));
  } catch {
    /* older native shell */
  }
}

/** The same, and at 0 every notification leaves the phone too (signed out). */
export function syncAppBadge(count: number): void {
  if (!Capacitor.isNativePlatform()) return;
  putIconNumber(count);
  if (count > 0) return;
  void PushNotifications.removeAllDeliveredNotifications().catch(() => {});
  void LocalNotifications.removeAllDeliveredNotifications().catch(() => {});
}
