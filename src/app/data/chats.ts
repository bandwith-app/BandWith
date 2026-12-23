import type { ReceiptStatus } from '@/lib/services/chats';
import type { ChatEventKind } from '@/lib/chatEventLook';
// Chat types
export type ChatType = 'direct' | 'band' | 'event';
export type ChatFilterType = 'all' | 'direct' | 'band' | 'event';
export type ChatStatus = 'received' | 'read' | 'sent';

export interface ChatItem {
  id: number;
  uuid?: string; // Real UUID from database
  /** Opened from a search result (feedback 12-20 #227): the chat opens at this message. */
  focusMessage?: { id: string; createdAt?: string; at?: number };
  type: ChatType;
  name: string;
  initials: string;
  avatarUrl?: string;
  lastMessage: string;
  time: string;
  unread: number;
  status: ChatStatus;
  role?: string;
  members?: number;
  date?: string;
  month?: string;
  // New fields for contextual info
  subtitle?: string;
  senderName?: string;
  bandName?: string;
  /**
   * Band shown next to a direct or event chat when the user is in several
   * bands, so it's clear where the conversation lives.
   */
  bandLabel?: string;
  /** Event chats: the event's day (a repeating rehearsal's next one), YYYY-MM-DD. */
  eventDate?: string;
  eventType?: ChatEventKind;
  /** Event chats: the event itself (deleted, its chat goes with it). */
  eventId?: string;
  /** Event chats: the event is over (its tile is desaturated). Today never is. */
  eventPast?: boolean;
  lastMessageAt?: Date;
  isOnline?: boolean;
  isLastMessageMine?: boolean;
  isLastMessageRead?: boolean;
  lastMessageStatus?: ReceiptStatus;
  /** A band chat not in the list yet (B-1): tapping opens it, created on the way. */
  openBandId?: string;
}

export const toTitleCase = (str?: string): string => {
  if (!str) return '';
  const isAllUpper = str === str.toUpperCase() && str !== str.toLowerCase();
  const isAllLower = str === str.toLowerCase() && str !== str.toUpperCase();
  if (isAllUpper || isAllLower) {
    return str.replace(
      /\b\w+/g,
      (txt) => txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase()
    );
  }
  return str.replace(/\b\w/g, (char) => char.toUpperCase());
};
