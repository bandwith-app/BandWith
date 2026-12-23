import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { onAppResume } from '@/lib/appResume';
import { iconNumber } from '@/lib/iconNumber';
import { isDeviceAccount } from '@/lib/deviceAccount';
import { syncAppBadge } from '@/lib/services/appBadge';
import { tellIconNumber } from '@/lib/services/pushNotifications';

/** The lists asked again on coming back are asked a moment before or after this hook hears of it. */
const SAME_RETURN_MS = 100;

/**
 * The app icon shows the numbers on screen: the bell's and the Chat tab's (owner, Dec 22).
 * Set again with every list read, also when nothing changed: the app opened, or back in
 * front, may find on the icon a number a push left there. But only once both lists were
 * read since then: until they are, the icon knows more than the lists, and a 0 would also
 * take off the phone the notices that just arrived.
 */
export function useAppIconNumber(o: {
  userId: string | undefined;
  bell: readonly { read: boolean }[];
  unreadMessages: number;
  /** The lists behind the two numbers: a new one each time they are read. */
  lists: readonly unknown[];
  /** When the older of the two was asked of the server; 0: not yet. */
  readAt: () => number;
}) {
  const n = iconNumber(o.bell, o.unreadMessages);
  const since = useRef(1);
  const again = useRef(true);
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    return onAppResume(() => {
      since.current = Date.now() - SAME_RETURN_MS;
      again.current = true;
    });
  }, []);
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || o.readAt() < since.current || !isDeviceAccount(o.userId)) return;
    syncAppBadge(n);
    tellIconNumber(n, again.current);
    again.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `readAt` is asked when a list lands
  }, [n, o.userId, ...o.lists]);
}
