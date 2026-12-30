import { isFlagOn } from '@/lib/appFlags';
import { englishClock } from '@/lib/noticeText';
import { asksAnswer, foldSeen, STILL_TO_DO, type InboxRow, type Seen } from '@/lib/inboxClear';
import { forgetSaved, markSaved, noteSeen, seenIds, unsavedSeen, withSeen, type SeenRow } from '@/lib/inboxSeen';
import { inviteKey, inviteRowId } from '@/lib/inviteIds';
import { supabase, getSafeUser } from '../supabase';
import { parseLocalDate } from '@/lib/dates';
import { eventNoticeDay } from '@/lib/eventNoticeDay';
import { EVERY_DATE_EN } from '@/lib/everyDate';
import { bandToday } from '@/lib/residency';
import { isDeviceAccount } from '@/lib/deviceAccount';
import { getActiveSymbol } from '@/lib/currency';
import { LANGUAGES, dateName, loadLocale, translate, type Locale } from '@/lib/i18n';

// Types
export type NotificationType =
  // Invites
  | 'invite_sent'
  | 'invite_received'
  | 'invite_accepted'
  | 'invite_declined'
  | 'invite_expired'
  // Events
  | 'event_created'
  | 'event_invite'
  | 'event_reminder'
  | 'event_update'
  | 'event_cancelled'
  | 'event_confirmed'
  | 'member_dropped_out'
  // A possible gig (still a quote) to keep free, its new details, and the
  // date free again (migration 178). Server-written, translated.
  | 'date_hold'
  | 'date_hold_changed'
  | 'date_hold_released'
  // A deputy answered from the reply link (migration 084)
  | 'deputy_reply'
  // A deputy opened the app from their link (086): to the band's admins
  | 'deputy_joined'
  // To a deputy with the app (086): a band asks them, or their gig changed
  | 'deputy_request'
  | 'deputy_gig_changed'
  // Quotes
  | 'quote_received'
  | 'quote_accepted'
  | 'quote_declined'
  | 'quote_expired'
  // The client opened or wrote on the quote page (migration 099)
  | 'quote_viewed'
  | 'quote_message'
  // Payments
  | 'payment_received'
  | 'payment_due'
  | 'payment_overdue'
  // Your own fee on an event changed (migration 068)
  | 'fee_changed'
  // Members
  | 'member_joined'
  | 'member_left'
  | 'member_role_changed'
  // Content
  | 'song_added'
  // A song edited in the band's repertoire: one push with what changed (107)
  | 'song_updated'
  // A member's suggestion for a song, to the admins; its outcome, to the member (108)
  | 'song_suggestion'
  | 'song_suggestion_reviewed'
  | 'setlist_updated'
  | 'task_assigned'
  | 'task_completed'
  // Rehearsal
  | 'rehearsal_reminder'
  | 'rehearsal_notes_added'
  | 'rehearsal_proposal'
  | 'rehearsal_poll'
  | 'rehearsal_poll_finalized'
  // A poll deleted or cancelled while open (b8 12-20 #287, migration 301)
  | 'rehearsal_poll_cancelled'
  // New band files, one line for the band (b8 12-20 #292, migration 301)
  | 'band_files_added'
  // Chat
  | 'chat_message'
  | 'chat_mention'
  // System
  | 'system'
  | 'custom';

// Priority levels for notifications
export type NotificationPriority = 'low' | 'medium' | 'high' | 'urgent';

// Action types for quick actions
export type NotificationAction = 
  | 'view'
  | 'accept'
  | 'decline'
  | 'cancel'
  | 'complete'
  | 'dismiss';

export interface Notification {
  id: string;
  user_id: string;
  band_id?: string;
  
  type: NotificationType;
  title: string;
  body?: string;
  data?: Record<string, unknown>;
  
  read: boolean;
  /** On a row still unread: opened, its answer still missing (src/lib/inboxClear.ts). */
  read_at?: string;
  archived?: boolean;
  /** This device only: the copies of this invite the list hides (opening the bell marks them all read too). */
  duplicate_ids?: string[];
  
  // Actions
  action_url?: string;
  primary_action?: NotificationAction;
  secondary_action?: NotificationAction;
  
  // Metadata
  priority?: NotificationPriority;
  expires_at?: string;
  reference_id?: string; // ID of related entity (invite, event, etc.)
  reference_type?: string; // Type of related entity
  
  created_at: string;
}

// Notification category for UI grouping
export type NotificationCategory = 'invites' | 'events' | 'finance' | 'members' | 'content' | 'system';

// Get category from notification type
export const getNotificationCategory = (type: NotificationType): NotificationCategory => {
  if (type.startsWith('invite_')) return 'invites';
  if (type.startsWith('event_') || type.startsWith('rehearsal_') || type.startsWith('deputy_') || type.startsWith('date_hold')) return 'events';
  if (type.startsWith('quote_') || type.startsWith('payment_') || type === 'fee_changed') return 'finance';
  if (type.startsWith('member_')) return 'members';
  if (type.startsWith('song_') || type.startsWith('setlist_') || type.startsWith('task_')) return 'content';
  return 'system';
};

// Get icon for notification type
export const getNotificationIcon = (type: NotificationType): string => {
  const icons: Record<string, string> = {
    // Invites
    invite_sent: 'send',
    invite_received: 'user-plus',
    invite_accepted: 'check-circle',
    invite_declined: 'x-circle',
    invite_expired: 'clock',
    // Events
    event_invite: 'calendar-plus',
    event_reminder: 'bell',
    event_update: 'calendar',
    event_cancelled: 'calendar-x',
    event_confirmed: 'calendar-check',
    date_hold: 'calendar',
    date_hold_changed: 'calendar',
    date_hold_released: 'calendar-x',
    // Quotes
    quote_received: 'file-text',
    quote_accepted: 'check',
    quote_declined: 'x',
    quote_expired: 'clock',
    quote_viewed: 'eye',
    quote_message: 'message-circle',
    // Payments
    payment_received: 'dollar-sign',
    payment_due: 'credit-card',
    payment_overdue: 'alert-circle',
    fee_changed: 'dollar-sign',
    // Members
    member_joined: 'user-plus',
    member_left: 'user-minus',
    member_role_changed: 'shield',
    // Content
    song_added: 'music',
    song_updated: 'music',
    song_suggestion: 'message-circle',
    song_suggestion_reviewed: 'check-circle',
    setlist_updated: 'list-music',
    task_assigned: 'clipboard',
    task_completed: 'check-square',
    // Rehearsal
    rehearsal_reminder: 'clock',
    rehearsal_notes_added: 'file-text',
    rehearsal_proposal: 'help-circle',
    rehearsal_poll: 'check-square',
    rehearsal_poll_finalized: 'calendar-check',
    // Chat
    chat_message: 'message-circle',
    chat_mention: 'at-sign',
    // System
    system: 'info',
    custom: 'bell',
  };
  return icons[type] || 'bell';
};

// ============================================
// NOTIFICATIONS CRUD
// ============================================

/** Chat rows: one per message per recipient, read when the chat is opened. */
export const CHAT_NOTIFICATION_TYPES = ['chat_message', 'chat_mention'] as const;
const CHAT_TYPES_FILTER = `(${CHAT_NOTIFICATION_TYPES.join(',')})`;
export const isChatNotificationType = (type: string | null | undefined): boolean =>
  (CHAT_NOTIFICATION_TYPES as readonly string[]).includes(String(type || ''));

/** An invite sent again shows once, with the ids of its copies. */
export function foldInvites(rows: readonly Notification[]): Notification[] {
  const out: Notification[] = [];
  const seen = new Map<string, Notification>();
  for (const notif of rows) {
    const invite = inviteKey(notif);
    const kept = invite ? seen.get(invite) : undefined;
    if (kept) {
      kept.duplicate_ids = [...(kept.duplicate_ids ?? []), notif.id];
      Object.assign(kept, foldSeen(kept, notif));
      continue;
    }
    if (!invite) {
      out.push(notif);
      continue;
    }
    const own = { ...notif };
    seen.set(invite, own);
    out.push(own);
  }
  return out;
}

export const getNotifications = async (options?: {
  unreadOnly?: boolean;
  limit?: number;
  offset?: number;
  /** The inbox: leave chat rows out, so `limit` counts inbox items only. */
  excludeChat?: boolean;
  /**
   * The inbox: also unread items older than the latest `limit` (up to this
   * many), so opening the bell shows every unread item it marks read and
   * the bell counts them all (audit 07 #10).
   */
  withOlderUnread?: number;
}): Promise<{ data: Notification[] | null; error: Error | null; incomplete?: boolean }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');
    const asked = Date.now();
    // Opened with no signal, or its save failed: sent again now.
    void saveSeen(user.id);

    let query = supabase
      .from('notifications')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (options?.unreadOnly) {
      query = query.eq('read', false);
    }

    if (options?.excludeChat) {
      query = query.not('type', 'in', CHAT_TYPES_FILTER);
    }

    // Kill switch live_pack off (docs/flags.md): no "Download for offline" prompts.
    if (!isFlagOn('live_pack')) {
      query = query.neq('type', 'live_pack_ready');
    }

    if (options?.limit) {
      query = query.limit(options.limit);
    }

    if (options?.offset) {
      query = query.range(options.offset, options.offset + (options.limit || 20) - 1);
    }

    const { data: page, error } = await query;

    if (error) throw error;

    let data = page || [];
    let incomplete = false;
    const oldest = data[data.length - 1]?.created_at;
    if (options?.withOlderUnread && options.limit && !options.offset && !options.unreadOnly && data.length >= options.limit && oldest) {
      let older = supabase
        .from('notifications')
        .select('*')
        .eq('user_id', user.id)
        .eq('read', false)
        // Looked at, nothing left to do: it leaves the list with its age, as a read one does.
        .or(STILL_TO_DO)
        // lte: unread rows with the same time as the last row on the page
        // would fall between the two requests (dupes are dropped below).
        .lte('created_at', oldest)
        .order('created_at', { ascending: false })
        .limit(options.withOlderUnread);
      if (options.excludeChat) older = older.not('type', 'in', CHAT_TYPES_FILTER);
      const { data: unreadOlder, error: olderError } = await older;
      incomplete = !!olderError;
      if (unreadOlder?.length) {
        const have = new Set(data.map((n: Notification) => n.id));
        data = [...data, ...unreadOlder.filter((n: Notification) => !have.has(n.id))];
      }
    }

    // This list may have been read before a tap was saved: the tap stands.
    data = withSeen(user.id, data as Notification[]);
    forgetSaved(user.id, asked);

    // Deduplicate notifications (e.g. if push edge function and app both inserted an invite for the same event)
    // A hidden copy still counts in the badge: the one shown carries every
    // copy's id, is new while any copy is, and opening it opens them all
    // (Codex review #291 r3, r4).
    // incomplete: the older unread ones could not be read, so there may be more new than these.
    return { data: foldInvites(data || []), error: null, ...(incomplete ? { incomplete } : {}) };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const getUnreadCount = async (): Promise<{ data: number | null; error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');

    let query = supabase
      .from('notifications')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('read', false)
      // Opened, still to answer: under "Needs your answer", not in the number.
      .is('read_at', null);
    // Opened here a moment ago: the server may not have it yet.
    const opened = seenIds(user.id);
    if (opened.length) query = query.not('id', 'in', `(${opened.join(',')})`);
    if (!isFlagOn('live_pack')) query = query.neq('type', 'live_pack_ready');
    const { count, error } = await query;

    if (error) throw error;

    return { data: count || 0, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * Saves what this phone opened or dealt with (src/lib/inboxSeen.ts), what
 * failed before too. The first error, if any: the rest waits for the next list.
 */
const saveSeen = async (userId: string): Promise<{ error: Error | null }> => {
  const waiting = unsavedSeen(userId);
  if (!waiting.length) return { error: null };
  let failed: Error | null = null;
  const attempt = async (run: () => Promise<void>) => {
    try {
      await run();
    } catch (error: any) {
      failed = failed ?? error;
    }
  };
  const ids = (list: typeof waiting) => list.map((e) => e.id);
  /** One moment for all of them: when they were opened matters only as "opened". */
  const at = new Date().toISOString();
  const read = async (list: typeof waiting, how: Seen) => {
    // More may have come into a row since it was seen (337): only as it was seen, each on its own.
    const groups = [{ held: undefined as string | undefined, ids: ids(list.filter((e) => !e.held)) }, ...list.filter((e) => e.held).map((e) => ({ held: e.held, ids: [e.id] }))];
    await Promise.all(groups.filter((g) => g.ids.length).map((g) => attempt(async () => {
      const write = supabase.from('notifications').update({ read: true, read_at: at }).eq('user_id', userId).in('id', g.ids);
      const { error } = await (g.held ? write.eq('created_at', g.held) : write);
      if (error) throw error;
      markSaved(userId, g.ids, how, g.held);
    })));
  };
  /** Opened, still to answer, or looked at in the list: `read` stays false (inboxClear.ts). */
  const readAt = async (ids: string[], how: Seen) => {
    if (!ids.length) return;
    const { error } = await supabase.from('notifications').update({ read_at: at })
      .eq('user_id', userId).eq('read', false).is('read_at', null).in('id', ids);
    if (error) throw error;
    markSaved(userId, ids, how);
  };
  await Promise.all([
    attempt(() => readAt(ids(waiting.filter((e) => e.how === 'looked')), 'looked')),
    read(waiting.filter((e) => e.how === 'done'), 'done'),
    attempt(async () => {
      const opened = waiting.filter((e) => e.how === 'opened');
      // Opened by its push before the list had it: the row says whether it asks for an answer.
      const unknown = ids(opened.filter((e) => e.asks === undefined));
      const asking = new Set(ids(opened.filter((e) => e.asks)));
      if (unknown.length) {
        const { data, error } = await supabase.from('notifications').select('id, type, data').eq('user_id', userId).in('id', unknown);
        if (error) throw error;
        for (const n of (data ?? []) as InboxRow[]) if (asksAnswer(n)) asking.add(n.id);
      }
      await read(opened.filter((e) => !asking.has(e.id)), 'opened');
      await readAt([...asking], 'opened');
    }),
  ]);
  return { error: failed };
};

/** These were seen in the list ('looked'), opened ('opened'), or need nothing more ('done': answered, "Mark all read"). Kept on this phone until saved. */
export const markSeen = async (rows: SeenRow[], how: Seen): Promise<{ error: Error | null }> => {
  try {
    if (!rows.length) return { error: null };
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');
    noteSeen(user.id, rows, how);
    return await saveSeen(user.id);
  } catch (error: any) {
    return { error };
  }
};

export const markAsRead = (notificationId: string): Promise<{ error: Error | null }> => markSeen([{ id: notificationId }], 'done');

/** Unread inbox items (not chat rows) among those loaded: what opening the bell shows. */
export const unreadInboxIds = (list: Array<{ id: string; type: string; read: boolean; duplicate_ids?: string[] }>): string[] =>
  [...new Set(list
    .filter((n) => !n.read && !isChatNotificationType(n.type))
    .flatMap((n) => [n.id, ...(n.duplicate_ids ?? [])]))];

/** Marks these notifications read, and only these (audit 07 #10). */
export const markIdsAsRead = (ids: string[]): Promise<{ error: Error | null }> => markSeen(ids.map((id) => ({ id })), 'done');

/**
 * The bell's "mark all as read". Chat rows are not in the bell: they stay
 * unread until their chat is opened, so the icon badge keeps counting them.
 */
export const markAllAsRead = async (): Promise<{ error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');

    let query = supabase
      .from('notifications')
      .update({
        read: true,
        read_at: new Date().toISOString(),
      })
      .eq('user_id', user.id)
      .eq('read', false)
      .not('type', 'in', CHAT_TYPES_FILTER);
    // Kill switch live_pack off: the prompts are hidden from the inbox, so
    // opening it doesn't read them (back on, they are still unread).
    if (!isFlagOn('live_pack')) query = query.neq('type', 'live_pack_ready');

    const { error } = await query;
    if (error) throw error;

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

// Mark all chat notifications for a specific chat as read
export const markChatNotificationsAsRead = async (chatId: string): Promise<{ error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');

    // Find and update all unread chat notifications (messages, mentions) for this chat
    const { error } = await supabase
      .from('notifications')
      .update({
        read: true,
        read_at: new Date().toISOString(),
      })
      .eq('user_id', user.id)
      .in('type', [...CHAT_NOTIFICATION_TYPES])
      .eq('read', false)
      .contains('data', { chat_id: chatId });

    if (error) throw error;

    console.log('[Notifications] Marked chat notifications as read for chat:', chatId);
    return { error: null };
  } catch (error: any) {
    console.warn('[Notifications] Error marking chat notifications as read:', error);
    return { error };
  }
};

export const deleteNotification = async (notificationId: string): Promise<{ error: Error | null }> => {
  try {
    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('id', notificationId);

    if (error) throw error;

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

export const deleteAllNotifications = async (): Promise<{ error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');

    const { error } = await supabase
      .from('notifications')
      .delete()
      .eq('user_id', user.id);

    if (error) throw error;

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

// ============================================
// PUSH NOTIFICATION LOGIC
// ============================================

// Push is sent by the database (migration 046): every new notification row of a
// push-worthy type triggers the `send-push` edge function server-side. The app
// only writes rows; `sendPush: false` marks a row so the server skips the push.
const withPushFlag = <T extends { data?: Record<string, unknown> }>(n: T, sendPush?: boolean): T =>
  sendPush === false ? { ...n, data: { ...(n.data || {}), skip_push: true } } : n;

// ============================================
// CREATE NOTIFICATIONS (Internal use)
// ============================================

export const createNotification = async (
  userId: string,
  notification: {
    type: NotificationType;
    title: string;
    body?: string;
    data?: Record<string, unknown>;
    band_id?: string;
    action_url?: string;
    },
  options?: { sendPush?: boolean }
): Promise<{ data: Notification | null; error: Error | null }> => {
  try {
    // No `.select()`: reading the row back needs SELECT rights on it, and a
    // notification for someone else (e.g. a member alerting the band admin)
    // is only readable by its recipient, so the insert failed RLS.
    const { error } = await supabase
      .from('notifications')
      .insert({
        user_id: userId,
        ...withPushFlag(notification, options?.sendPush),
      });

    if (error) throw error;

    return { data: null, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

const TAKEN = '23505';
/**
 * Rows with ids of their own (inviteRowId): sent again, nobody is told twice. Some may be there from
 * an earlier try (its answer was lost, or another device sent it). One statement, so none of this one
 * went in: the rest go one by one, and a duplicate counts as sent.
 */
const insertOnce = async (rows: readonly object[]): Promise<{ error: { code?: string } | null }> => {
  const { error } = await supabase.from('notifications').insert([...rows]);
  if ((error as { code?: string } | null)?.code !== TAKEN) return { error };
  let failed: { code?: string } | null = null;
  for (const row of rows) {
    const { error: rowError } = await supabase.from('notifications').insert([row]);
    if (rowError && (rowError as { code?: string }).code !== TAKEN) failed = rowError;
  }
  return { error: failed };
};

/** `id` on every one: each is told once, however often it is sent. */
export const createBulkNotifications = async (
  notifications: Array<{
    id?: string;
    user_id: string;
    type: NotificationType;
    title: string;
    body?: string;
    data?: Record<string, unknown>;
    band_id?: string;
    action_url?: string;
    }>,
  options?: { sendPush?: boolean }
): Promise<{ error: Error | null }> => {
  try {
    const rows = notifications.map((n) => withPushFlag(n, options?.sendPush));
    const { error } = rows.every((n) => n.id) ? await insertOnce(rows) : await supabase.from('notifications').insert(rows);

    if (error) throw error;

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

// ============================================
// REALTIME SUBSCRIPTION
// ============================================

export const subscribeToNotifications = (
  callback: (notification: Notification) => void,
  onUpdate?: (notification: Notification) => void
) => {
  // Subscribe only once the user is known, with a server-side filter, so the
  // client never receives other users' notification rows.
  let channel: ReturnType<typeof supabase.channel> | null = null;
  let cancelled = false;

  getSafeUser().then(({ data: { user } }) => {
    if (cancelled || !user) return;
    const filter = `user_id=eq.${user.id}`;
    channel = supabase
      .channel(`notifications-realtime-${user.id}-${Math.random().toString(36).slice(2, 8)}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter },
        (payload) => {
          const notification = payload.new as Notification;
          if (String(notification.type) === 'live_pack_ready' && !isFlagOn('live_pack')) return;
          if (notification.user_id === user.id) callback(notification);
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'notifications', filter },
        (payload) => {
          const notification = payload.new as Notification;
          if (onUpdate && notification.user_id === user.id) onUpdate(notification);
        }
      )
      .subscribe();
  });

  return () => {
    cancelled = true;
    if (channel) supabase.removeChannel(channel);
  };
};

// ============================================
// ARCHIVE NOTIFICATIONS
// ============================================

export const archiveNotification = async (notificationId: string): Promise<{ error: Error | null }> => {
  try {
    // Mark as read (archived column is optional enhancement)
    const { error } = await supabase
      .from('notifications')
      .update({ read: true, read_at: new Date().toISOString() })
      .eq('id', notificationId);
    if (error) throw error;
    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

// ============================================
// NOTIFICATION HELPERS - Create specific notifications
// ============================================

// Invite notifications
export const notifyInviteSent = async (
  adminUserId: string,
  bandId: string,
  bandName: string,
  inviteeEmail: string,
  options?: {
    inviteId?: string;
    role?: 'admin' | 'member';
    inviterName?: string;
  }
): Promise<{ error: Error | null }> => {
  return createNotification(adminUserId, {
    type: 'invite_sent',
    title: 'Invite Sent',
    body: `Invitation sent to ${inviteeEmail} to join ${bandName}`,
    band_id: bandId,
    data: { 
      invitee_email: inviteeEmail, 
      band_name: bandName,
      invite_id: options?.inviteId,
      role: options?.role || 'member',
      inviter_name: options?.inviterName,
      sent_at: new Date().toISOString(),
    },
  }).then(r => ({ error: r.error }));
};

export const notifyInviteAccepted = async (
  adminUserId: string,
  bandId: string,
  bandName: string,
  newMemberName: string
): Promise<{ error: Error | null }> => {
  return createNotification(adminUserId, {
    type: 'invite_accepted',
    title: 'Invite Accepted!',
    body: `${newMemberName} has joined ${bandName}`,
    band_id: bandId,
    data: { member_name: newMemberName, band_name: bandName },
  }).then(r => ({ error: r.error }));
};

export const notifyEventCreated = async (
  memberIds: string[],
  bandId: string,
  eventId: string,
  eventTitle: string,
  eventDate: string,
  eventType: 'gig' | 'rehearsal'
): Promise<{ error: Error | null }> => {
  const notifications = memberIds.map(userId => ({
    user_id: userId,
    type: (eventType === 'rehearsal' ? 'rehearsal_reminder' : 'event_invite') as NotificationType,
    title: eventType === 'rehearsal' ? 'New Rehearsal' : 'New Gig',
    body: `${eventTitle} on ${noticeDay(eventDate)}`,
    band_id: bandId,
    data: { event_id: eventId, event_title: eventTitle, event_date: eventDate },
  }));
  return createBulkNotifications(notifications);
};

export const notifyEventReminder = async (
  memberIds: string[],
  bandId: string,
  eventId: string,
  eventTitle: string,
  hoursUntil: number
): Promise<{ error: Error | null }> => {
  const timeText = hoursUntil <= 1 ? 'in 1 hour' : hoursUntil <= 24 ? `in ${hoursUntil} hours` : 'tomorrow';
  const notifications = memberIds.map(userId => ({
    user_id: userId,
    type: 'event_reminder' as NotificationType,
    title: 'Event Reminder',
    body: `${eventTitle} starts ${timeText}`,
    band_id: bandId,
    data: { event_id: eventId, hours_until: hoursUntil },
  }));
  return createBulkNotifications(notifications);
};

// Quote notifications
export const notifyQuoteReceived = async (
  adminUserId: string,
  bandId: string,
  quoteId: string,
  clientName: string,
  amount: number
): Promise<{ error: Error | null }> => {
  return createNotification(adminUserId, {
    type: 'quote_received',
    title: 'New Quote Request',
    body: `${clientName} requested a quote for ${getActiveSymbol()}${amount.toLocaleString()}`,
    band_id: bandId,
    data: { quote_id: quoteId, client_name: clientName, amount },
  }).then(r => ({ error: r.error }));
};

export const notifyQuoteAccepted = async (
  memberIds: string[],
  bandId: string,
  quoteId: string,
  eventTitle: string,
  amount: number
): Promise<{ error: Error | null }> => {
  const notifications = memberIds.map(userId => ({
    user_id: userId,
    type: 'quote_accepted' as NotificationType,
    title: 'Quote Accepted!',
    body: `${eventTitle} confirmed for ${getActiveSymbol()}${amount.toLocaleString()}`,
    band_id: bandId,
    data: { quote_id: quoteId, event_title: eventTitle, amount },
  }));
  return createBulkNotifications(notifications);
};

export const notifyTaskAssigned = async (
  userId: string,
  bandId: string,
  taskId: string,
  taskTitle: string,
  assignedBy: string
): Promise<{ error: Error | null }> => {
  return createNotification(userId, {
    type: 'task_assigned',
    title: 'New to-do',
    body: `${assignedBy} assigned you: "${taskTitle}"`,
    band_id: bandId,
    data: { task_id: taskId, task_title: taskTitle, assigned_by: assignedBy },
  }).then(r => ({ error: r.error }));
};

// Chat notifications
export const notifyNewMessage = async (
  userId: string,
  bandId: string,
  chatId: string,
  senderName: string,
  messagePreview: string
): Promise<{ error: Error | null }> => {
  return createNotification(userId, {
    type: 'chat_message',
    title: senderName,
    body: messagePreview.substring(0, 100) + (messagePreview.length > 100 ? '...' : ''),
    band_id: bandId,
    data: { chat_id: chatId, sender_name: senderName },
  }).then(r => ({ error: r.error }));
};

// ============================================
// EVENT NOTIFICATIONS (Unified for all event types)
// ============================================

// Event type configurations for notifications
type EventTypeConfig = {
  label: string;
  requiresRsvp: boolean;
};

const EVENT_TYPE_CONFIG: Record<string, EventTypeConfig> = {
  rehearsal: { label: 'Rehearsal', requiresRsvp: true },
  gig: { label: 'Gig', requiresRsvp: true },
  wedding: { label: 'Wedding Gig', requiresRsvp: true },
  corporate: { label: 'Corporate Event', requiresRsvp: true },
  private: { label: 'Private Event', requiresRsvp: true },
  festival: { label: 'Festival', requiresRsvp: true },
  // A club or pub night is a gig, as 369 says it in the other languages.
  club: { label: 'Gig', requiresRsvp: true },
  pub: { label: 'Gig', requiresRsvp: true },
  other: { label: 'Event', requiresRsvp: true },
};

/**
 * The day an invite or "taken off the lineup" names: only rehearsals repeat, and one that does is told
 * by its next night, whatever date the page or the queue had. Not readable: the date given.
 */
const dayToTell = async <D extends string | null | undefined>(bandId: string, eventId: string, eventType: string, given: D): Promise<D | string> => {
  if (eventType !== 'rehearsal') return given;
  try {
    const { data: event } = await supabase.from('events').select('event_date, is_recurring, recurrence_rule').eq('id', eventId).maybeSingle();
    if (!event?.is_recurring) return given;
    const { data: band } = await supabase.from('bands').select('time_zone').eq('id', bandId).maybeSingle();
    return eventNoticeDay(event, bandToday((band as { time_zone?: string | null } | null)?.time_zone)) ?? given;
  } catch {
    return given;
  }
};

// Unified notification for all event types
export const notifyEventMembersCreated = async (
  bandId: string,
  eventId: string,
  eventTitle: string,
  givenDate: string,
  /** No start time yet: null, and the text gives the day only (urgent 12-20 #73). */
  eventTime: string | null,
  eventType: string,
  creatorId: string,
  creatorName: string,
  invitedMemberIds?: string[], // If empty, notify all band members
  additionalData?: {
    venue?: string;
    memberFees?: Record<string, number>;
    /** The fee is still to be discussed ("Fee TBD"). */
    feeTbd?: boolean;
    /** Quote stage: asks for availability before the client confirms. */
    tentative?: boolean;
    /** One notification per person on the event's lineup, however often this is sent (inviteIds). */
    once?: boolean;
  }
): Promise<{ error: Error | null }> => {
  try {
    // Get members to notify
    let userIds: string[] = [];
    
    if (invitedMemberIds && invitedMemberIds.length > 0) {
      userIds = invitedMemberIds.filter(id => id !== creatorId);
    } else {
      // Get all band members
      const { data: members, error: membersError } = await supabase
        .from('band_members')
        .select('user_id')
        .eq('band_id', bandId)
        .eq('is_active', true);
      
      if (membersError) throw membersError;
      userIds = members?.map(m => m.user_id).filter(id => id !== creatorId) || [];
    }
    
    if (userIds.length === 0) return { error: null };
    const eventDate = await dayToTell(bandId, eventId, eventType, givenDate);
    
    // Get event type config
    const config = EVENT_TYPE_CONFIG[eventType] || EVENT_TYPE_CONFIG.other;
    
    // The text is English (090 rewrites it, date included, for it/es/fr/de/pt
    // readers), so the date is English too ("Sat, Dec 12").
    const dateObj = parseLocalDate(eventDate);
    const formattedDate = dateObj.toLocaleDateString('en-US', {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    });
    
    // Build per-member notification body (shows their personal fee, not total)
    const tentative = !!additionalData?.tentative;
    // The English clock (309: "at 8 PM", as the app says it); data.event_time keeps HH:MM for 090.
    // No start time yet: it says so (Dec 20 feedback 72), never an hour made up.
    const clock = englishClock(eventTime);
    const when = clock ? `${formattedDate} at ${clock}` : `${formattedDate} (time TBD)`;
    const buildBody = (userId: string) => {
      let b = tentative
        ? `${creatorName} is quoting "${eventTitle}" for ${when}. Not confirmed yet: the client hasn't accepted.`
        : `${creatorName} scheduled "${eventTitle}" for ${when}.`;
      // Each thing is a sentence (12-25: "… at 8 PM. @ Blue Note | Your fee: $250 Confirm your availability."); 323 for the other languages.
      const place = additionalData?.venue?.replace(/[\s.]+$/, ''); // "St. Mark's Pl." ends with its own
      if (place) b += ` ${place}.`;
      const personalFee = additionalData?.memberFees?.[userId];
      if (additionalData?.feeTbd && eventType !== 'rehearsal') {
        b += ' Fee: to be discussed.';
      } else if (personalFee && personalFee > 0 && eventType !== 'rehearsal') {
        b += ` Your fee: ${getActiveSymbol()}${personalFee.toLocaleString()}.`;
      }
      if (tentative) b += ' Are you available?';
      else if (config.requiresRsvp) b += ' Confirm your availability.';
      return b;
    };
    
    // Create notifications for invited members (each with their own member_fee and body)
    const notifications = userIds.map(userId => ({
      user_id: userId,
      type: 'event_invite' as NotificationType,
      title: tentative ? `Availability check: ${eventTitle}` : `New ${config.label}`,
      body: buildBody(userId),
      band_id: bandId,
      data: { 
        event_id: eventId, 
        event_title: eventTitle,
        event_date: eventDate,
        event_time: eventTime || null,
        event_type: eventType,
        creator_id: creatorId,
        creator_name: creatorName,
        venue: additionalData?.venue,
        // Only the recipient's own fee: members never see the gig total.
        // Rehearsals have no member fee (116).
        member_fee: eventType !== 'rehearsal' ? additionalData?.memberFees?.[userId] ?? undefined : undefined,
        requires_rsvp: tentative || config.requiresRsvp,
        ...(tentative ? { tentative: true } : {}),
        ...(additionalData?.feeTbd ? { fee_tbd: true } : {}),
      },
      primary_action: 'accept' as NotificationAction,
      secondary_action: 'decline' as NotificationAction,
      read: false,
    }));
    
    if (additionalData?.once) {
      const { data: rows, error: rowsError } = await supabase.from('event_members').select('id, user_id').eq('event_id', eventId);
      if (rowsError) throw rowsError;
      const placeOf = new Map(((rows || []) as { id: string; user_id: string }[]).map((r) => [r.user_id, r.id]));
      for (const n of notifications) Object.assign(n, { id: inviteRowId(eventId, n.user_id, placeOf.get(n.user_id) ?? '') });
    }

    const { error: insertError } = additionalData?.once ? await insertOnce(notifications) : await supabase.from('notifications').insert(notifications);

    if (insertError) throw insertError;
    
    
    return { error: null };
  } catch (error: any) {
    console.error('Error notifying event members:', error);
    return { error };
  }
};

const asLocale = (v: unknown): Locale => {
  const l = String(v || '').trim().slice(0, 2).toLowerCase();
  return LANGUAGES.some((x) => x.id === l) ? (l as Locale) : 'en';
};

/**
 * To musicians taken off a gig's lineup on edit. Written in each recipient's
 * profiles.preferred_language here (the database has no text for it), date
 * included; English when it can't be read. No screen to open: the gig is no
 * longer theirs.
 */
export const notifyEventMembersRemoved = async (
  bandId: string,
  eventId: string,
  eventTitle: string,
  givenDate: string | null | undefined,
  eventType: string,
  actorId: string,
  actorName: string,
  removedUserIds: string[],
  /** Sent from the queue: one notice per person for this id, however often it is sent. */
  once?: string,
): Promise<{ error: Error | null }> => {
  try {
    const userIds = [...new Set(removedUserIds)].filter((id) => id && id !== actorId);
    if (userIds.length === 0) return { error: null };
    const eventDate = await dayToTell(bandId, eventId, eventType, givenDate);
    const { data: profiles } = await supabase.from('profiles').select('id, preferred_language').in('id', userIds);
    const langOf = new Map<string, Locale>(
      ((profiles || []) as { id: string; preferred_language?: string | null }[]).map((p) => [p.id, asLocale(p.preferred_language)]),
    );
    // Each recipient's language, maybe not the app's.
    await Promise.all([...new Set(langOf.values())].map(loadLocale));
    const isRehearsal = eventType === 'rehearsal';
    const day = eventDate ? parseLocalDate(eventDate) : null;
    const rows = userIds.map((userId) => {
      const lang = langOf.get(userId) ?? 'en';
      const when = day && !isNaN(day.getTime())
        ? dateName(day, { weekday: 'short', day: 'numeric', month: 'short' }, lang)
        : '';
      // t('Lineup changed: {title}')
      // t('{name} took you off the lineup of “{title}” ({when}). You no longer need to keep the date free.')
      // t('{name} took you off the lineup of “{title}”. You no longer need to keep the date free.')
      // t('{name} took you off the rehearsal “{title}” ({when}). You no longer need to keep the date free.')
      // t('{name} took you off the rehearsal “{title}”. You no longer need to keep the date free.')
      const bodyKey = isRehearsal
        ? when
          ? '{name} took you off the rehearsal “{title}” ({when}). You no longer need to keep the date free.'
          : '{name} took you off the rehearsal “{title}”. You no longer need to keep the date free.'
        : when
          ? '{name} took you off the lineup of “{title}” ({when}). You no longer need to keep the date free.'
          : '{name} took you off the lineup of “{title}”. You no longer need to keep the date free.';
      return {
        ...(once ? { id: inviteRowId(eventId, userId, `off:${once}`) } : {}),
        user_id: userId,
        type: 'event_update' as NotificationType,
        title: translate(lang, 'Lineup changed: {title}', { title: eventTitle }).slice(0, 255),
        body: translate(lang, bodyKey, { name: actorName, title: eventTitle, when }),
        band_id: bandId,
        data: {
          kind: 'lineup_removed',
          event_id: eventId,
          event_title: eventTitle,
          event_date: eventDate || undefined,
          event_type: eventType,
          removed_by: actorId,
        },
        read: false,
      };
    });
    const { error } = once ? await insertOnce(rows) : await supabase.from('notifications').insert(rows);
    if (error) throw error;
    return { error: null };
  } catch (error: any) {
    console.error('Error notifying removed members:', error);
    return { error };
  }
};

// Notify creator that event is pending confirmations
export const notifyEventPendingConfirmations = async (
  creatorId: string,
  bandId: string,
  eventId: string,
  eventTitle: string,
  eventType: string,
  invitedCount: number
): Promise<{ error: Error | null }> => {
  try {
    const config = EVENT_TYPE_CONFIG[eventType] || EVENT_TYPE_CONFIG.other;
    
    const { error } = await supabase
      .from('notifications')
      .insert({
        user_id: creatorId,
        type: 'event_created' as NotificationType,
        title: `${config.label} Created`,
        body: `"${eventTitle}" is pending. Waiting for ${invitedCount} member${invitedCount > 1 ? 's' : ''} to confirm.`,
        band_id: bandId,
        data: { 
          event_id: eventId, 
          event_title: eventTitle,
          event_type: eventType,
          pending_confirmations: invitedCount,
        },
        // What I've just made myself is a record, not news: no dot, no number on the bell.
        read: true,
      });
    
    if (error) throw error;
    
    return { error: null };
  } catch (error: any) {
    console.error('Error notifying event creator:', error);
    return { error };
  }
};

/**
 * The admins' notices of one answer, each admin once (265's notifications_answer_request_once,
 * Codex rev4 of #703 #7): inserted again for the same request (a reply replayed, two tabs, a pass
 * after a crash) they are already there, and nothing more is sent.
 */
const insertAnswerNotices = async (rows: Record<string, any>[], answerRequest?: string): Promise<{ error: any }> => {
  const { error } = await supabase
    .from('notifications')
    .insert(answerRequest ? rows.map((r) => ({ ...r, data: { ...(r.data || {}), answer_request: answerRequest } })) : rows);
  if (error && answerRequest && (error as { code?: string }).code === '23505') return { error: null };
  return { error };
};

/** The answer a notice is for (265's request id): told once. */
export interface AnswerNoticeOnce { answerRequest?: string; /** For every date of a repeating rehearsal: no one day is named (second walk C1). */ allDates?: boolean }
/** With the note written with the answer, when there is one. */
type AnswerNoticeWithNote = AnswerNoticeOnce & { note?: string; /** Who answered: their lineup row is the spot to light. */ memberUserId?: string };

/** The day a notice is about, which the server says in the other languages: none for an answer on every date of a series. */
const answerDay = (date: string | undefined, all?: boolean) => (all ? { all_dates: true } : { event_date: date });

/** A member's note under the notice's own line (cases 115, 116). */
const withNote = (body: string, note?: string) => (note ? `${body}\n“${note}”` : body);

// Notify admin when a member responds to an event
export const notifyEventResponse = async (
  adminIds: string[],
  bandId: string,
  eventId: string,
  eventTitle: string,
  eventType: string,
  memberName: string,
  response: 'confirmed' | 'declined' | 'tentative',
  alternativeDate?: string,
  once: AnswerNoticeWithNote = {},
): Promise<{ error: Error | null }> => {
  try {
    const config = EVENT_TYPE_CONFIG[eventType] || EVENT_TYPE_CONFIG.other;
    
    const responseTitle = {
      confirmed: `${config.label} Confirmed`,
      declined: `${config.label} Declined`,
      tentative: `${config.label} Tentative`
    };
    
    const responseText = {
      confirmed: `${memberName} confirmed for "${eventTitle}"${once.allDates ? `. ${EVERY_DATE_EN}` : ''}`,
      declined: `${memberName} dropped out of "${eventTitle}"${alternativeDate ? ` (proposed: ${alternativeDate})` : ''}`,
      tentative: `${memberName} is tentative for "${eventTitle}"`
    };
    
    const notifType: NotificationType = response === 'declined' ? 'member_dropped_out' : 'event_confirmed';
    const tag = response === 'declined' ? 'Gig Alert' : 'Gig RSVP';
    const subtitle = `${config.label} · ${eventTitle}`;

    const notifications = adminIds.map(adminId => ({
      user_id: adminId,
      type: notifType,
      title: responseTitle[response],
      body: withNote(responseText[response], once.note),
      band_id: bandId,
      data: { 
        ...(once.note ? { note: once.note } : {}),
        event_id: eventId, 
        event_title: eventTitle,
        event_type: eventType,
        member_name: memberName,
        ...(once.memberUserId ? { member_user_id: once.memberUserId } : {}),
        ...(once.allDates ? { all_dates: true } : {}),
        response,
        alternative_date: alternativeDate,
        subtitle,
        tag,
      },
      read: false,
    }));
    
    const { error } = await insertAnswerNotices(notifications, once.answerRequest);
    
    if (error) throw error;
    
    
    return { error: null };
  } catch (error: any) {
    console.error('Error notifying admins of response:', error);
    return { error };
  }
};

/**
 * UX audit B-13: who hears what when a member says no. Someone who had said
 * Going and now can't is a dropout (red, "Roster replacement needed"); an
 * invite never accepted is a calm "can't make it".
 */
export const declineNotice = (previous: string | null | undefined): 'dropout' | 'declined' =>
  String(previous || '').toLowerCase() === 'confirmed' ? 'dropout' : 'declined';

/** "2027-03-14" → "Sun, Mar 14" (US English: the text the app writes is English). */
const noticeDay = (date?: string): string => {
  if (!date) return '';
  const d = new Date(`${String(date).slice(0, 10)}T12:00:00`);
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
};

/**
 * Who hears a member's answer: the band's active admins (not the member), and the band itself.
 * The band not given (an answer on a row with no invitation notice): the event's own. The event's
 * creator only when it has no band: a creator who handed the admin role on is a member now,
 * refused by 194 (Codex audit 12-17 #6).
 */
const answerRecipients = async (bandId: string, eventId: string, memberUserId: string): Promise<{ recipients: string[]; band: string }> => {
  const ids = new Set<string>();
  let band = bandId;
  if (!band && eventId) {
    const { data: ev, error } = await supabase.from('events').select('band_id, created_by').eq('id', eventId).maybeSingle();
    if (error) throw error;
    // Not found is not "nobody to tell": the caller says the admins weren't told.
    if (!ev) throw new Error("The event's band could not be read");
    band = ev.band_id || '';
    if (!band && ev.created_by && ev.created_by !== memberUserId) ids.add(ev.created_by);
  }
  if (band) {
    const { data: bandAdmins, error } = await supabase
      .from('band_members')
      .select('user_id')
      .eq('band_id', band)
      .eq('role', 'admin')
      .eq('is_active', true);
    // Not read is not "nobody to tell" (12-20 #288): the caller says the admins weren't told.
    if (error) throw error;
    (bandAdmins || []).forEach((a: any) => {
      if (a.user_id && a.user_id !== memberUserId) ids.add(a.user_id);
    });
  }
  // The account changed while this was read: the answer isn't told as somebody else.
  if (!isDeviceAccount(memberUserId)) throw new Error('Signed out before the admins were told');
  return { recipients: Array.from(ids), band };
};

/** A member's Going (or Maybe) told to the band's admins (Codex audit 12-17: was the creator only). */
export const notifyAdminsOfAnswer = async (
  bandId: string,
  eventId: string,
  eventTitle: string,
  eventType: string,
  memberName: string,
  memberUserId: string,
  response: 'confirmed' | 'tentative',
  once: AnswerNoticeWithNote = {},
): Promise<{ error: Error | null }> => {
  try {
    const { recipients, band } = await answerRecipients(bandId, eventId, memberUserId);
    if (recipients.length === 0) return { error: null };
    return await notifyEventResponse(recipients, band, eventId, eventTitle, eventType, memberName, response, undefined, { ...once, memberUserId });
  } catch (error: any) {
    return { error };
  }
};

/**
 * UX audit B-13: a member can't make an invite they never accepted. Same type
 * as a dropout (the only one members may send admins, 071) with
 * data.response = 'declined': the label reads "Declined", not "Dropout alert",
 * and other languages get the calm line (090 'dropout.declined').
 */
export const notifyMemberDeclined = async (
  bandId: string,
  eventId: string,
  eventTitle: string,
  eventDate: string | undefined,
  memberName: string,
  memberUserId: string,
  note?: string,
  once: AnswerNoticeOnce = {},
): Promise<{ error: Error | null }> => {
  try {
    const { recipients, band } = await answerRecipients(bandId, eventId, memberUserId);
    if (recipients.length === 0) return { error: null };

    const day = once.allDates ? 'all its dates' : noticeDay(eventDate);
    const title = `${memberName} can't make ${eventTitle}${day ? ` · ${day}` : ''}`;
    const trimmed = (note || '').trim();
    const body = trimmed ? `"${trimmed}"` : `${memberName} can't make "${eventTitle}".${once.allDates ? ` ${EVERY_DATE_EN}` : ''}`;
    const { error } = await insertAnswerNotices(recipients.map((adminId) => ({
      user_id: adminId,
      type: 'member_dropped_out' as NotificationType,
      title,
      body,
      band_id: band || null,
      data: {
        event_id: eventId,
        event_title: eventTitle,
        ...answerDay(eventDate, once.allDates),
        member_name: memberName,
        member_user_id: memberUserId,
        response: 'declined',
        ...(trimmed ? { note: trimmed } : {}),
        subtitle: `Gig · ${eventTitle}`,
      },
      read: false,
    })), once.answerRequest);
    if (error) throw error;
    return { error: null };
  } catch (error: any) {
    console.error('Error notifying admins of a declined invite:', error);
    return { error };
  }
};

/**
 * Cases 115, 116: a note written after the answer was told (the answer unchanged). One short notice
 * to the admins, an 'event_update' (a type members may send admins, 194; 273 leaves it as written),
 * once per admin for the answer's request.
 */
export const notifyMemberNote = async (
  bandId: string,
  eventId: string,
  eventTitle: string,
  eventDate: string | undefined,
  memberName: string,
  memberUserId: string,
  /** free / busy: on a possible date, which has no name for the member. */
  status: 'confirmed' | 'declined' | 'free' | 'busy',
  note: string,
  once: AnswerNoticeOnce = {},
): Promise<{ error: Error | null }> => {
  try {
    const { recipients, band } = await answerRecipients(bandId, eventId, memberUserId);
    if (recipients.length === 0) return { error: null };
    const day = noticeDay(eventDate);
    const { error } = await insertAnswerNotices(recipients.map((adminId) => ({
      user_id: adminId,
      type: 'event_update' as NotificationType,
      title: `Note from ${memberName}${day ? ` · ${day}` : ''}`,
      body: `“${note}”\n${status === 'confirmed' ? 'Going' : status === 'free' ? 'Free' : "Can't make it"}${eventTitle || day ? `: ${eventTitle || day}` : ''}`,
      band_id: band || null,
      data: { kind: 'answer_note', event_id: eventId, ...(eventTitle ? { event_title: eventTitle, subtitle: eventTitle } : {}), event_date: eventDate, member_name: memberName, member_user_id: memberUserId, note },
      read: false,
    })), once.answerRequest);
    if (error) throw error;
    return { error: null };
  } catch (error: any) {
    console.error('Error sending a member\'s note to the admins:', error);
    return { error };
  }
};

// Explicit notification when a band member drops out of a gig
export const notifyMemberDroppedOut = async (
  bandId: string,
  eventId: string,
  eventTitle: string,
  eventDate: string | undefined,
  memberName: string,
  memberUserId: string,
  once: AnswerNoticeWithNote = {},
): Promise<{ error: Error | null }> => {
  try {
    const { recipients, band } = await answerRecipients(bandId, eventId, memberUserId);
    if (recipients.length === 0) return { error: null };

    const title = `${memberName} dropped out`;
    const subtitle = `Gig Alert · ${eventTitle}`;
    const dateFormatted = eventDate && !once.allDates ? ` on ${noticeDay(eventDate) || eventDate}` : '';
    const body = `${memberName} dropped out of "${eventTitle}"${dateFormatted}.${once.allDates ? ` ${EVERY_DATE_EN}` : ''} Roster replacement needed.`;

    const notifications = recipients.map(adminId => ({
      user_id: adminId,
      type: 'member_dropped_out' as NotificationType,
      title,
      body: withNote(body, once.note),
      band_id: band || null,
      data: {
        event_id: eventId,
        event_title: eventTitle,
        ...answerDay(eventDate, once.allDates),
        member_name: memberName,
        member_user_id: memberUserId,
        // 'dropout' keeps the translator's dropout line (273); it marks the note as the answer's.
        ...(once.note ? { note: once.note, response: 'dropout' } : {}),
        subtitle,
        tag: 'Gig Alert',
      },
      read: false,
    }));

    // Not saved is not sent (12-20 #288): the member is told, and can send it again.
    const { error } = await insertAnswerNotices(notifications, once.answerRequest);
    if (error) throw error;
    return { error: null };
  } catch (error: any) {
    console.error('Error notifying admins of member dropout:', error);
    return { error };
  }
};

// ============================================
// LEGACY WRAPPERS (for backward compatibility)
// ============================================

// Wrapper for rehearsal notifications (backward compatible)
export const notifyRehearsalCreated = async (
  bandId: string,
  eventId: string,
  rehearsalTitle: string,
  rehearsalDate: string,
  rehearsalTime: string,
  creatorId: string,
  creatorName: string,
  invitedMemberIds?: string[]
): Promise<{ error: Error | null }> => {
  return notifyEventMembersCreated(
    bandId,
    eventId,
    rehearsalTitle,
    rehearsalDate,
    rehearsalTime,
    'rehearsal',
    creatorId,
    creatorName,
    invitedMemberIds
  );
};

// Wrapper for rehearsal pending confirmations (backward compatible)
export const notifyRehearsalPendingConfirmations = async (
  creatorId: string,
  bandId: string,
  eventId: string,
  rehearsalTitle: string,
  invitedCount: number
): Promise<{ error: Error | null }> => {
  return notifyEventPendingConfirmations(
    creatorId,
    bandId,
    eventId,
    rehearsalTitle,
    'rehearsal',
    invitedCount
  );
};

// Wrapper for rehearsal response (backward compatible)
export const notifyRehearsalResponse = async (
  adminIds: string[],
  bandId: string,
  eventId: string,
  rehearsalTitle: string,
  memberName: string,
  response: 'confirmed' | 'declined' | 'tentative',
  alternativeDate?: string
): Promise<{ error: Error | null }> => {
  return notifyEventResponse(
    adminIds,
    bandId,
    eventId,
    rehearsalTitle,
    'rehearsal',
    memberName,
    response,
    alternativeDate
  );
};

// Notify all band members (except optionally one user)
export const notifyBandMembers = async (
  bandId: string,
  notification: {
    type: NotificationType;
    title: string;
    body: string;
    band_id?: string;
    data?: Record<string, unknown>;
    excludeUserId?: string;
  }
): Promise<{ error: Error | null }> => {
  try {
    // Get all band members
    const { data: members, error: membersError } = await supabase
      .from('band_members')
      .select('user_id')
      .eq('band_id', bandId)
      .eq('is_active', true);
    
    if (membersError) throw membersError;
    if (!members || members.length === 0) return { error: null };
    
    // Filter out the excluded user and create notifications
    const userIds = members
      .map(m => m.user_id)
      .filter(id => id !== notification.excludeUserId);
    
    if (userIds.length === 0) return { error: null };
    
    // Create notifications for all members
    const notifications = userIds.map(userId => ({
      user_id: userId,
      type: notification.type,
      title: notification.title,
      body: notification.body,
      band_id: bandId,
      data: notification.data,
      read: false,
    }));
    
    const { error: insertError } = await supabase
      .from('notifications')
      .insert(notifications);
    
    if (insertError) throw insertError;
    
    return { error: null };
  } catch (error: any) {
    console.error('Error notifying band members:', error);
    return { error };
  }
};

// Send push notifications to specific users via Edge Function
export const sendPushToUsers = async (
  userIds: string[],
  type: NotificationType,
  data: Record<string, any>
): Promise<{ success: boolean; error: Error | null }> => {
  try {
    if (!userIds || userIds.length === 0) {
      return { success: true, error: null };
    }

    // Create notification content based on type
    let title = 'BandWith';
    let subtitle = data.subtitle || '';
    let tag = data.tag || '';
    let channelId = data.channel_id || 'bandwith_general';
    let body = '';

    switch (type) {
      case 'chat_message':
        title = data.senderName || 'New message';
        const isDirect = data.chatType === 'direct' || !data.band_id;
        subtitle = data.subtitle || (isDirect ? 'Private Message' : (data.bandName || 'Band Chat'));
        tag = isDirect ? 'Direct Message' : 'Band Message';
        channelId = 'bandwith_messages';
        body = data.content?.substring(0, 120) || 'New message';
        break;
      case 'chat_mention':
        // data.title: already in the recipient's language (chats.ts sendMessage).
        title = data.title || (data.senderName ? `${data.senderName} mentioned you` : 'You were mentioned');
        subtitle = data.subtitle || data.bandName || 'Band Chat';
        tag = 'Mention';
        channelId = 'bandwith_messages';
        body = data.content?.substring(0, 120) || 'You were mentioned in chat';
        break;
      case 'event_invite':
        title = 'Gig Invitation';
        subtitle = data.bandName || data.venue || 'New Gig';
        tag = 'Gig Invitation';
        channelId = 'bandwith_events';
        body = data.eventTitle ? `You're invited to "${data.eventTitle}"` : (data.body || 'You have a new gig invitation');
        break;
      case 'member_dropped_out':
        title = `${data.memberName || 'Member'} dropped out`;
        subtitle = `Gig Alert · ${data.eventTitle || 'Event'}`;
        tag = 'Gig Alert';
        channelId = 'bandwith_events';
        body = data.body || `${data.memberName || 'A member'} dropped out of "${data.eventTitle || 'the gig'}". Roster action needed.`;
        break;
      case 'event_confirmed':
        title = `${data.memberName || 'Member'} confirmed`;
        subtitle = `Gig RSVP · ${data.eventTitle || 'Event'}`;
        tag = 'Gig RSVP';
        channelId = 'bandwith_events';
        body = data.body || `${data.memberName || 'Member'} confirmed attendance.`;
        break;
      case 'event_cancelled':
        title = 'Gig Canceled';
        subtitle = data.eventTitle || 'Event Update';
        tag = 'Gig Alert';
        channelId = 'bandwith_events';
        body = `"${data.eventTitle || 'Event'}" has been canceled.`;
        break;
      case 'event_reminder':
        title = 'Call Time Reminder';
        subtitle = data.eventTitle || 'Upcoming Gig';
        tag = 'Reminder';
        channelId = 'bandwith_events';
        body = data.body || `Reminder: "${data.eventTitle || 'Gig'}" is scheduled soon.`;
        break;
      case 'quote_accepted':
        title = 'Booking Confirmed!';
        subtitle = data.eventTitle || data.bandName || 'Finance';
        tag = 'Booking Confirmed';
        channelId = 'bandwith_finance';
        body = data.body || `Client accepted quote for "${data.eventTitle || 'event'}"`;
        break;
      case 'payment_received':
        title = 'Payment Received';
        subtitle = data.eventTitle || data.bandName || 'Finance';
        tag = 'Payment';
        channelId = 'bandwith_finance';
        body = data.body || `Payment processed for "${data.eventTitle || 'event'}"`;
        break;
      case 'invite_received':
        title = 'Band Invitation';
        subtitle = data.bandName || 'New Band';
        tag = 'Band Invitation';
        channelId = 'bandwith_general';
        body = `You've been invited to join ${data.bandName || 'a new band'}`;
        break;
      default:
        title = data.title || 'BandWith';
        subtitle = data.subtitle || '';
        tag = data.tag || 'Alert';
        body = data.body || data.content || 'New notification';
    }

    // Call the Edge Function
    
    const { data: result, error } = await supabase.functions.invoke('send-push', {
      body: {
        user_ids: userIds,
        title,
        subtitle,
        tag,
        channel_id: channelId,
        body,
        data: { type, subtitle, tag, channel_id: channelId, ...data },
      },
    });

    if (error) {
      console.error('[sendPushToUsers] Edge function error:', error);
      
      // Try to get more info
      if ('context' in error && error.context) {
        try {
          const text = await error.context.text?.();
          console.error('[sendPushToUsers] Response body:', text);
        } catch (e) {
          // ignore
        }
      }
      
      return { success: false, error: new Error(error.message || 'Edge function failed') };
    }

    return { success: true, error: null };
  } catch (error: any) {
    console.error('[sendPushToUsers] Error:', error);
    return { success: false, error };
  }
};
