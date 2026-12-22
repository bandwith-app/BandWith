import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { iconNumber } from '@/lib/iconNumber';
import { isDeviceAccount } from '@/lib/deviceAccount';
import { syncAppBadge } from '@/lib/services/appBadge';

/**
 * The app icon shows the numbers on screen: the bell's and the Chat tab's (owner, Dec 22).
 * Set again with every list read, also when nothing changed: the app opened, or back in
 * front, may find on the icon a number a push left there. `read`: both lists came from the
 * server at least once; before that what is on the icon is newer than what is known here.
 */
export function useAppIconNumber(o: {
  userId: string | undefined;
  bell: readonly { read: boolean }[];
  unreadMessages: number;
  /** The lists behind the two numbers: a new one each time they are read. */
  lists: readonly unknown[];
  read: () => boolean;
}) {
  const n = iconNumber(o.bell, o.unreadMessages);
  useEffect(() => {
    if (Capacitor.isNativePlatform() && o.read() && isDeviceAccount(o.userId)) syncAppBadge(n);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `read` is asked when a list lands
  }, [n, o.userId, ...o.lists]);
}
