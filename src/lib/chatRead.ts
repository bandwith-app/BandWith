/**
 * The one place that decides if the chat open on this device is being read: band chats, gig chats and direct ones.
 * Being on screen is not enough (someoneHere.ts): on a device nobody touched for 2 minutes a message stays unread,
 * with its badge and its notification as if the chat were closed, and is read at the next touch with the chat in view.
 */
import { isInFront, onTouch, touchedWithin } from './someoneHere';

export const HERE_MS = 2 * 60_000;
/** Somebody is here and the chat is not in view (it slides in, a page is over it): looked at again. */
const LOOK_AGAIN_MS = 700;

let open: { id: string; inView: () => boolean } | null = null;

export const isReadingChat = (chatId: string): boolean => open?.id === chatId && isInFront() && touchedWithin(HERE_MS) && open.inView();

/** Nothing of the app over it. */
export function inView(el: Element | null): boolean {
  if (!el || typeof document.elementFromPoint !== 'function') return !!el;
  const box = el.getBoundingClientRect();
  return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
}

/** The chat is open: what is in it is read (`read`) when somebody sees it, and so is what comes (`arrived`). */
export function watchChatRead(id: string, seen: () => boolean, read: () => void): { arrived: () => void; stop: () => void } {
  const mine = { id, inView: seen };
  open = mine;
  let unread = true;
  let again: ReturnType<typeof setTimeout> | undefined;
  const look = () => {
    clearTimeout(again);
    if (!unread) return;
    if (isReadingChat(id)) {
      unread = false;
      read();
    } else if (isInFront() && touchedWithin(HERE_MS)) again = setTimeout(look, LOOK_AGAIN_MS);
  };
  const off = onTouch(look);
  // What came while the app was away is read when somebody brings it back (a touch, someoneHere.ts).
  const left = () => {
    if (!isInFront()) unread = true;
  };
  document.addEventListener('visibilitychange', left);
  look();
  return {
    arrived: () => {
      unread = true;
      look();
    },
    stop: () => {
      off();
      document.removeEventListener('visibilitychange', left);
      clearTimeout(again);
      if (open === mine) open = null;
    },
  };
}
