import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { onAppResume, openedAt } from '@/lib/appResume';
import { iconNumber } from '@/lib/iconNumber';
import { isDeviceAccount } from '@/lib/deviceAccount';
import { noticeVerdict, type Shown } from '@/lib/shade';
import { putIconNumber } from '@/lib/services/appBadge';
import { shadeNotices, takeDown } from '@/lib/services/shadeNotices';
import { PUSH_IN_FRONT_EVENT, tellIconNumber } from '@/lib/services/pushNotifications';

/** Opened, and the lists not read yet: what is known goes on the icon, and they are asked again. */
const NOT_READ_MS = [2000, 6000, 15_000];
/** The system puts a push's number on the icon after telling the app of it. */
const AFTER_PUSH_MS = 1000;

/** Both lists were asked since the app was opened. */
const upToDate = (s: Shown) => Math.min(s.bellAt, s.chatsAt) >= openedAt();

/**
 * The icon shows the numbers on screen: the bell's and the Chat tab's (owner, Dec 22). iPhone has a
 * number of its own; Android's launchers count the notices in the shade. So, on opening and with
 * every list read, also when nothing changed:
 * - a notice about something read here or elsewhere, or no longer in the app, leaves the phone. One that
 *   came after the lists were asked is newer than they are: it stays (noticeVerdict);
 * - iPhone: the number is put again, a push may have left another. Both lists read since the app was
 *   opened: theirs. Not read within 2 s (weak signal, or none): what the app shows plus the notices it
 *   knows nothing of, and the lists are asked again.
 */
export function useAppIconNumber(o: {
  userId: string | undefined;
  /** The bell, a repeated row once. */
  bell: readonly { read: boolean }[];
  unreadMessages: number;
  /** The same two lists row by row, and when they were asked. */
  shown: Shown;
  /** Something to go by: both lists were read, or kept from last time. */
  known: boolean;
  /** The lists behind the two numbers: a new one each time they are read. */
  lists: readonly unknown[];
  /** Asks for both lists again. */
  askAgain: () => void;
}) {
  const n = iconNumber(o.bell, o.unreadMessages);
  const now = useRef({ ...o, n });
  now.current = { ...o, n };
  const again = useRef(true);
  const put = useRef<(late?: boolean) => void>(() => {});
  put.current = (late = false) => {
    if (!Capacitor.isNativePlatform() || !isDeviceAccount(o.userId)) return;
    const mine = () => isDeviceAccount(now.current.userId) && now.current.userId === o.userId;
    const say = (number: number) => {
      putIconNumber(number);
      tellIconNumber(number, again.current);
      again.current = false;
    };
    const fresh = upToDate(o.shown);
    if (fresh) say(n);
    void shadeNotices().then(async (list) => {
      if (!mine()) return;
      // As it is now: something may have been read while the phone was answering.
      const app = now.current;
      const told = list.map((notice) => ({ notice, is: noticeVerdict(notice, app.shown) }));
      await takeDown(told.filter((x) => x.is === 'goes').map((x) => x.notice));
      const read = upToDate(app.shown);
      if (late && !read && app.known && mine()) say(app.n + told.filter((x) => x.is === 'newer').length);
    }).catch(() => { /* the phone didn't say: with the next list */ });
  };

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let timers: ReturnType<typeof setTimeout>[] = [];
    const opened = () => {
      again.current = true;
      timers.forEach(clearTimeout);
      timers = NOT_READ_MS.map((ms) => setTimeout(() => {
        const app = now.current;
        if (document.visibilityState === 'hidden' || !isDeviceAccount(app.userId) || upToDate(app.shown)) return;
        put.current(true);
        if (navigator.onLine !== false) app.askAgain();
      }, ms));
    };
    const back = () => { opened(); put.current(); };
    const pushed = () => { timers.push(setTimeout(() => put.current(), AFTER_PUSH_MS)); };
    opened();
    const off = onAppResume(back);
    window.addEventListener(PUSH_IN_FRONT_EVENT, pushed);
    return () => {
      off();
      window.removeEventListener(PUSH_IN_FRONT_EVENT, pushed);
      timers.forEach(clearTimeout);
    };
  }, []);
  useEffect(() => {
    put.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the dates are read when a list lands
  }, [n, o.userId, ...o.lists]);
}
