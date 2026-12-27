import type { InboxRow } from './inboxClear';
import { isNew } from './inboxClear';

/** A notification of ours on this phone: in Android's shade, in Notification Center. */
export interface ShadeNotice {
  /** Android: its number and tag; iPhone: its identifier. */
  id: string | number;
  tag?: string;
  /** The row of the bell it tells about. */
  notice?: string;
  chat?: string;
  /** On this phone's clock, by when it was here. */
  since: number;
}

/** What the app shows, and when it was asked of the server (0: not known, or not whole). */
export interface Shown {
  bell: readonly (Pick<InboxRow, 'read' | 'read_at'> & { id: string; duplicate_ids?: string[] })[];
  bellAt: number;
  chats: readonly { id: string; unread: number }[];
  chatsAt: number;
}

/**
 * Does it leave the phone? Android's launchers put the count of these on the icon, so one about
 * something already read, or that is nowhere in the app any more, is a number with nothing to find.
 * - `goes`: read here or on another device, or gone (deleted, withdrawn, a band one has left).
 * - `stays`: still new in the app.
 * - `newer`: it came after the lists were asked: they can't tell yet, it stays.
 */
export function noticeVerdict(n: ShadeNotice, app: Shown): 'goes' | 'stays' | 'newer' {
  if (n.chat) {
    const chat = app.chats.find((c) => c.id === n.chat);
    if (chat && chat.unread > 0) return 'stays';
    return n.since <= app.chatsAt ? 'goes' : 'newer';
  }
  if (n.notice) {
    const row = app.bell.find((r) => r.id === n.notice || r.duplicate_ids?.includes(n.notice!));
    if (row) return isNew(row) ? 'stays' : 'goes';
    return n.since <= app.bellAt ? 'goes' : 'newer';
  }
  // About nothing the app counts: seen once the app is open and up to date.
  return n.since <= Math.min(app.bellAt, app.chatsAt) ? 'goes' : 'stays';
}
