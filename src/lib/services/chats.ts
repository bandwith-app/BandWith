import { dropCopy, readCopy, readUnanswered } from '../offline/keptCopy';
import { getCacheKey, getOfflineItem } from '../offline/storage';
import { deviceAccount } from '../deviceAccount';
import { chatsGone } from '@/lib/chatsGone';
import { supabase, getSafeUser } from '../supabase';
import { CHAT_FILES_BUCKET } from '@/lib/chatFiles';
import { sendPushToUsers } from './notifications';
import { deletionRefusalMessage } from '@/lib/deletionRefusal';
import { personName } from '@/lib/personName';
import { lineupNames } from './lineupNames';
import { isDirectChatBetween, type DirectChatFacts } from '@/lib/directChat';
import { t, loadLocale, translate } from '@/lib/i18n';
import { mentionedUserIds } from '@/lib/chatMentions';
import { localeOf, groupByLocale } from '@/lib/recipientLocale';
import { clearedAtByChat, visibleAfterClear } from '@/lib/chatSearch';
import { attachReplies, replyTargetIds, type ReplyTarget } from '@/lib/chatMessages';
import type { ChatEventInfo } from '@/lib/chatEventLook';
import { hasBlockedWord } from '@/lib/chatWords';
import { blockedIdsHere, fetchBlockedIds, withoutBlocked } from '@/lib/blockedPeople';

/**
 * The database has no such function yet (migration not applied): use the
 * older path. Only when the error names `fn` (#281 r4): an unrelated
 * PGRST202 / 42883 (a function `fn` itself calls) is a real error.
 */
const isMissingFunction = (
  error: { code?: string; message?: string; details?: string; hint?: string } | null | undefined,
  fn: string,
): boolean =>
  !!error &&
  (error.code === 'PGRST202' || error.code === '42883') &&
  `${error.message ?? ''} ${error.details ?? ''} ${error.hint ?? ''}`.includes(fn);

// Lineup answers that take a musician off a gig (as the server's notices, 046).
const OFF_THE_GIG = new Set(['declined', 'dropped_out', 'removed']);

/**
 * Off the gig: 175's / 181's set, trimmed and in any case (#281, #289;
 * 'Dropped_Out' or ' Declined' is off too). Same name as #289's set.
 */
export const isOffTheGig = (status: string | null | undefined): boolean =>
  OFF_THE_GIG.has((status ?? '').trim().toLowerCase());

/** PostgREST filter: a band membership with is_active NULL counts as active (coalesce(is_active, true)). */
export const ACTIVE_MEMBER = 'is_active.is.null,is_active.eq.true';

/** A chat rule said no (who may write to whom). The message is translated and safe to show. */
export class ChatRuleError extends Error {}

/** What to say about a word that can't be sent (314, src/lib/chatWords.ts). */
export const wordsNotAllowed = (where: 'text' | 'file'): string =>
  where === 'file'
    ? t('This file’s name has a word that isn’t allowed on BandWith. Rename it to send it.')
    : t('This message has a word that isn’t allowed on BandWith. Change it to send it.');

/** Not sent for its words: the text stays. Not a loss of access: the chat stays open. */
export class ChatWordsError extends ChatRuleError {
  readonly words = true;
  constructor(where: 'text' | 'file' = 'text') {
    super(wordsNotAllowed(where));
  }
}

/** The server's own refusal of the same words (trigger bw_message_words). */
const isWordsRefusal = (error: unknown): boolean =>
  (error as { hint?: string } | null)?.hint === 'bw_message_words' || (error as { message?: string } | null)?.message === 'message_words';

/** Another account is signed in than the one that wrote the message: not sent, it waits for its writer. */
export class ChatSenderChangedError extends Error {
  constructor() {
    super('Signed in as someone else');
  }
}

/** What to show for a chat error: the rule when one said no, never raw server text. */
export const chatErrorMessage = (error: unknown, fallback: string): string =>
  error instanceof ChatRuleError ? error.message : deletionRefusalMessage(error) ?? fallback;

// ============================================
// TYPES
// ============================================

export type ChatType = 'direct' | 'group' | 'band' | 'event';

export interface Chat {
  id: string;
  band_id?: string;
  event_id?: string;
  type: ChatType;
  name?: string;
  created_by?: string;
  created_at: string;
  updated_at?: string;
}

export interface ChatWithDetails extends Chat {
  participants: ChatParticipant[];
  last_message?: Message;
  unread_count: number;
  /** The count could not be read (weak signal): 0 here is not "nothing unread". */
  unread_unknown?: boolean;
  /** Event chats: the event's type, status and dates (its colour in the list, P6). */
  event?: ChatEventInfo;
}

export interface ChatParticipant {
  id: string;
  chat_id: string;
  user_id: string;
  last_read_at?: string;
  last_delivered_at?: string;
  cleared_at?: string;
  muted: boolean;
  joined_at: string;
  profile?: {
    id: string;
    full_name?: string;
    email?: string;
    avatar_url?: string;
  };
}

export interface Message {
  id: string;
  chat_id: string;
  /** NULL: a former member (account deleted, migration 180). */
  sender_id: string | null;
  content: string;
  message_type: string;
  attachments?: unknown[];
  metadata?: Record<string, unknown>;
  edited: boolean;
  edited_at?: string;
  deleted: boolean;
  deleted_at?: string;
  created_at: string;
  reply_to_id?: string;
  reply_to?: Message; // The quoted message
  /** This device only: sending it failed; the bubble offers Try again. */
  failed?: boolean;
  /** This device only: no connection; sent by itself once back online. */
  queued?: boolean;
  /** This device only: why the server refused it (shown with "Not sent"). */
  fail_reason?: string;
  /** This device only: came by Realtime; no page has confirmed what came before it. */
  live?: boolean;
  /** Set by the sending device (192): Try again never saves a second copy. */
  client_id?: string | null;
  /** A file sent in the chat (299, feedback 12-20 #223): its path in the private bucket chat-files. */
  file_path?: string | null;
  /** The name the sender's device gave it. */
  file_name?: string | null;
  /** Bytes, as stored (the server measures it). */
  file_size?: number | null;
  file_mime?: string | null;
  /** This device only: its file is still going up. */
  uploading?: boolean;
  sender?: {
    id: string;
    full_name?: string;
    email?: string;
    avatar_url?: string;
  };
}

// ============================================
// RECEIPTS (WhatsApp-style ticks)
// ============================================

/** sending → clock · sent → ✓ · delivered → ✓✓ · read → ✓✓ coloured */
export type ReceiptStatus = 'sending' | 'sent' | 'delivered' | 'read';

const atOrAfter = (mark: string | null | undefined, createdAt: number) =>
  !!mark && new Date(mark).getTime() >= createdAt;

/**
 * Status of one of my messages given the OTHER participants of the chat.
 * Like WhatsApp groups: delivered/read only once everyone got/read it.
 */
export const receiptFor = (
  createdAt: string,
  others: Pick<ChatParticipant, 'last_read_at' | 'last_delivered_at' | 'joined_at'>[]
): ReceiptStatus => {
  const t = new Date(createdAt).getTime();
  // People who joined after the message was sent never "received" it.
  const audience = others.filter((p) => !p.joined_at || new Date(p.joined_at).getTime() <= t);
  if (audience.length === 0) return 'sent';
  if (audience.every((p) => atOrAfter(p.last_read_at, t))) return 'read';
  if (audience.every((p) => atOrAfter(p.last_delivered_at, t) || atOrAfter(p.last_read_at, t))) {
    return 'delivered';
  }
  return 'sent';
};

/**
 * UX audit B-6: who read one of my messages, who only got it, who not yet.
 * Same marks as receiptFor; people who joined after it are left out.
 */
export const readersOf = <P extends Pick<ChatParticipant, 'last_read_at' | 'last_delivered_at' | 'joined_at'>>(
  createdAt: string,
  others: P[],
): { read: P[]; delivered: P[]; waiting: P[] } => {
  const t = new Date(createdAt).getTime();
  const out = { read: [] as P[], delivered: [] as P[], waiting: [] as P[] };
  for (const p of others) {
    if (p.joined_at && new Date(p.joined_at).getTime() > t) continue;
    if (atOrAfter(p.last_read_at, t)) out.read.push(p);
    else if (atOrAfter(p.last_delivered_at, t)) out.delivered.push(p);
    else out.waiting.push(p);
  }
  return out;
};

let lastDeliveredMark = 0;

/** Tell senders that this device has received their messages (server time). */
export const markChatsDelivered = async (force = false): Promise<void> => {
  const now = Date.now();
  if (!force && now - lastDeliveredMark < 4000) return;
  lastDeliveredMark = now;
  try {
    await supabase.rpc('bw_mark_chats_delivered');
  } catch {
    // Non-critical: ticks just stay at "sent".
  }
};

// ============================================
// CHATS CRUD
// ============================================

export const getChats = async (
  bandId?: string
): Promise<{
  data: ChatWithDetails[] | null;
  error: Error | null;
  /**
   * Every chat this account may still use (before the band filter and the
   * cleared-history hiding). Only set when every lookup that decides it
   * succeeded (Claude #291 CR6 M3): "Not sent" texts outside it are pruned.
   */
  allChatIds?: string[];
  /** The bands whose chat I took off my list, with nothing written there since. */
  removedBandIds?: string[];
}> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');

    // Get chats where user is a participant
    const { data: participations, error: partError } = await supabase
      .from('chat_participants')
      .select('chat_id')
      .eq('user_id', user.id);

    if (partError) throw partError;
    if (!participations || participations.length === 0) {
      return { data: [], error: null, allChatIds: [], removedBandIds: [] };
    }

    const chatIds = participations.map(p => p.chat_id);
    // Who I blocked (314): the server already keeps their messages from me.
    const blocked = fetchBlockedIds(user.id);

    // Get chats (separate query - avoid Supabase join which may 400 on FK cache miss)
    const { data: chats, error: chatsError } = await supabase
      .from('chats')
      .select('*')
      .in('id', chatIds);

    if (chatsError) {
      console.error('[getChats] Chats query failed:', {
        message: chatsError.message,
        details: (chatsError as any).details,
        hint: (chatsError as any).hint,
        code: (chatsError as any).code,
      });
      throw chatsError;
    }

    // Sort by updated_at descending in code
    (chats || []).sort((a, b) => {
      const da = a.updated_at ? new Date(a.updated_at).getTime() : 0;
      const db = b.updated_at ? new Date(b.updated_at).getTime() : 0;
      return db - da;
    });

    // Fetch participants for all chats in one batch
    const { data: allParticipants, error: participantsError } = await supabase
      .from('chat_participants')
      .select('*')
      .in('chat_id', chatIds);

    if (participantsError) {
      console.error('[getChats] Participants query failed:', {
        message: participantsError.message,
        details: (participantsError as any).details,
        hint: (participantsError as any).hint,
        code: (participantsError as any).code,
      });
      throw participantsError;
    }

    // Fetch participant profiles for all participants
    const allUserIds = Array.from(new Set((allParticipants || []).map((p: any) => p.user_id)));
    let profileMap = new Map<string, any>();
    if (allUserIds.length > 0) {
      const { data: profilesData } = await supabase
        .from('profiles')
        .select('id, full_name, email, avatar_url')
        .in('id', allUserIds);
      if (profilesData) {
        profileMap = new Map(profilesData.map((pr: any) => [pr.id, pr]));
      }
    }

    // Group participants by chat_id with profiles attached
    const participantsByChat = new Map<string, any[]>();
    (allParticipants || []).forEach((p: any) => {
      const existing = participantsByChat.get(p.chat_id) || [];
      existing.push({
        ...p,
        profile: profileMap.get(p.user_id) || null,
      });
      participantsByChat.set(p.chat_id, existing);
    });

    // Enforce business rules:
    // Members should only be allowed to text admins or band/event they're in.
    // A membership with is_active NULL is active; a failed lookup fails the
    // list (it must not drop band chats, Claude #291 CR6 M3).
    const { data: myBandMemberships, error: myBandsError } = await supabase
      .from('band_members')
      .select('band_id, role, joined_at')
      .eq('user_id', user.id)
      .or(ACTIVE_MEMBER);
    if (myBandsError) throw myBandsError;

    const myBandIds = (myBandMemberships || []).map((b: any) => b.band_id);
    const myAdminBandIds = new Set((myBandMemberships || []).filter((b: any) => b.role === 'admin').map((b: any) => b.band_id));
    const allMyBandIds = new Set(myBandIds);
    const bandSince = new Map<string, string>((myBandMemberships || []).map((b: any) => [b.band_id, b.joined_at]));

    const { data: myEventMemberships, error: myEventsError } = await supabase
      .from('event_members')
      .select('event_id, status, created_at')
      .eq('user_id', user.id);
    if (myEventsError) throw myEventsError;
    const myEventIds = new Set(
      (myEventMemberships || [])
        .filter((m: any) => !isOffTheGig(m.status))
        .map((m: any) => m.event_id)
    );

    const lineupSince = new Map<string, string>((myEventMemberships || []).map((m: any) => [m.event_id, m.created_at]));

    const directOtherUserIds = Array.from(new Set(
      (chats || [])
        .filter(c => c.type === 'direct')
        .flatMap(c => (participantsByChat.get(c.id) || []).map((p: any) => p.user_id).filter((id: string) => id !== user.id))
    ));

    let otherAdminUserIdsInSharedBands = new Set<string>();
    if (directOtherUserIds.length > 0 && myBandIds.length > 0) {
      const { data: otherAdmins, error: otherAdminsError } = await supabase
        .from('band_members')
        .select('user_id, band_id')
        .in('user_id', directOtherUserIds)
        .in('band_id', myBandIds)
        .eq('role', 'admin')
        .or(ACTIVE_MEMBER);
      if (otherAdminsError) throw otherAdminsError;
      otherAdminUserIdsInSharedBands = new Set((otherAdmins || []).map((o: any) => o.user_id));
    }

    const allowedChats = (chats || []).filter(chat => {
      if (chat.type === 'band' || chat.type === 'group') {
        return chat.band_id ? allMyBandIds.has(chat.band_id) : true;
      }
      if (chat.type === 'event') {
        const isBandAdmin = chat.band_id ? myAdminBandIds.has(chat.band_id) : false;
        const isInEvent = chat.event_id ? myEventIds.has(chat.event_id) : false;
        return isBandAdmin || isInEvent;
      }
      if (chat.type === 'direct') {
        const otherId = (participantsByChat.get(chat.id) || []).find((p: any) => p.user_id !== user.id)?.user_id;
        if (!otherId) return true;
        const isCurrentUserAdmin = chat.band_id ? myAdminBandIds.has(chat.band_id) : myAdminBandIds.size > 0;
        const isOtherUserAdmin = otherAdminUserIdsInSharedBands.has(otherId);
        return isCurrentUserAdmin || isOtherUserAdmin;
      }
      return true;
    });

    // A direct chat with somebody I blocked leaves the list until I unblock them.
    const blockedIds = await blocked;
    const shownChats = blockedIds.size === 0 ? allowedChats : allowedChats.filter((c) =>
      c.type !== 'direct' || !(participantsByChat.get(c.id) || []).some((p: any) => p.user_id !== user.id && blockedIds.has(p.user_id)));
    const targetChats = bandId ? shownChats.filter(c => c.band_id === bandId) : shownChats;

    // Fetch band info for all chats with band_id in one batch
    const allBandIds = Array.from(new Set(targetChats.map(c => c.band_id).filter(Boolean))) as string[];
    let bandMap = new Map<string, { id: string; name: string; logo_url?: string }>();
    if (allBandIds.length > 0) {
      const { data: bandsData } = await supabase
        .from('bands')
        .select('id, name, logo_url')
        .in('id', allBandIds);
      if (bandsData) {
        bandMap = new Map(bandsData.map((b: any) => [b.id, b]));
      }
    }

    // The event of each event chat, in one batch: its kind and date colour
    // the chat (a rehearsal showed as a gig; a past event is desaturated).
    // Only columns members may read (081). A failed lookup keeps the list.
    const eventIds = Array.from(new Set(targetChats.filter((c) => c.type === 'event' && c.event_id).map((c) => c.event_id as string)));
    let eventMap = new Map<string, ChatEventInfo>();
    if (eventIds.length > 0) {
      const { data: eventsData, error: eventsError } = await supabase
        .from('events')
        .select('id, band_id, event_type, status, event_date, date, start_time, end_time, is_recurring, recurrence_rule')
        .in('id', eventIds);
      if (!eventsError && eventsData) {
        eventMap = new Map(
          (eventsData as Array<ChatEventInfo & { id: string }>).map(({ id, ...info }) => [id, info]),
        );
      }
    }

    // Get last message for each chat and unread count
    const chatsWithDetails = await Promise.all(
      targetChats.map(async (chat) => {
        const chatParticipants = participantsByChat.get(chat.id) || [];

        // Get last message
        const { data: messages } = await supabase
          .from('messages')
          .select('*')
          .eq('chat_id', chat.id)
          .order('created_at', { ascending: false })
          .limit(1);

        const lastMessage = messages?.[0];

        // Check if current user cleared / deleted this chat
        const userParticipant = chatParticipants.find(
          (p: ChatParticipant) => p.user_id === user.id
        );

        if (userParticipant?.cleared_at) {
          const clearedTime = new Date(userParticipant.cleared_at).getTime();
          const lastMsgTime = lastMessage ? new Date(lastMessage.created_at).getTime() : 0;
          // If no messages or last message was sent before/at the time user deleted the chat, hide it
          if (lastMsgTime <= clearedTime) {
            return null;
          }
        }

        // Get unread count (respecting both last_read_at and cleared_at)
        // Nothing read yet (a row made for them by someone's message): from the day
        // they were put on the gig's lineup, or joined the band.
        const lastReadAt = userParticipant?.last_read_at
          || (chat.event_id ? lineupSince.get(chat.event_id) : undefined)
          || (chat.band_id ? bandSince.get(chat.band_id) : undefined);
        const clearedAt = userParticipant?.cleared_at;

        let unreadQuery = supabase
          .from('messages')
          .select('*', { count: 'exact', head: true })
          .eq('chat_id', chat.id)
          // A former member's message has no sender and is still unread.
          .or(`sender_id.is.null,sender_id.neq.${user.id}`);

        if (lastReadAt && clearedAt) {
          const cutOff = new Date(lastReadAt) > new Date(clearedAt) ? lastReadAt : clearedAt;
          unreadQuery = unreadQuery.gt('created_at', cutOff);
        } else if (lastReadAt) {
          unreadQuery = unreadQuery.gt('created_at', lastReadAt);
        } else if (clearedAt) {
          unreadQuery = unreadQuery.gt('created_at', clearedAt);
        }

        const { count, error: unreadError } = await unreadQuery;
        const unreadCount = count || 0;

        const bandInfo = chat.band_id ? bandMap.get(chat.band_id) : null;
        const resolvedName = (chat.type === 'band' && bandInfo?.name) ? bandInfo.name : chat.name;

        return {
          ...chat,
          name: resolvedName,
          logo_url: bandInfo?.logo_url || (chat as any).logo_url,
          band: bandInfo || undefined,
          participants: chatParticipants,
          last_message: lastMessage || undefined,
          unread_count: unreadCount,
          ...(unreadError ? { unread_unknown: true } : {}),
          event: chat.type === 'event' && chat.event_id ? eventMap.get(chat.event_id) : undefined,
        } as ChatWithDetails;
      })
    );

    const validChats = chatsWithDetails.filter(Boolean) as ChatWithDetails[];
    // This device now has these messages: let the senders see ✓✓.
    void markChatsDelivered();
    // The band chats I took off my list, with nothing written since: the list doesn't put them back.
    const removedBandIds = targetChats.filter((c, i) => !chatsWithDetails[i] && (c.type === 'band' || c.type === 'group') && c.band_id).map((c) => c.band_id as string);
    return { data: validChats, error: null, allChatIds: allowedChats.map((c) => c.id), removedBandIds };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const getChat = async (
  chatId: string
): Promise<{ data: ChatWithDetails | null; error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');

    // Get chat (separate query - avoid Supabase join which may 400 on FK cache miss)
    const { data: chat, error } = await supabase
      .from('chats')
      .select('*')
      .eq('id', chatId)
      .single();

    if (error) throw error;

    let bandInfo: { id: string; name: string; logo_url?: string } | null = null;
    if (chat.band_id) {
      const { data: b } = await supabase
        .from('bands')
        .select('id, name, logo_url')
        .eq('id', chat.band_id)
        .maybeSingle();
      if (b) bandInfo = b;
    }

    const resolvedName = (chat.type === 'band' && bandInfo?.name) ? bandInfo.name : chat.name;

    // Fetch participants separately
    const { data: chatParticipants, error: partError } = await supabase
      .from('chat_participants')
      .select('*')
      .eq('chat_id', chatId);

    if (partError) throw partError;

    // Fetch participant profiles
    const partIds = (chatParticipants || []).map((p: any) => p.user_id);
    const { data: profilesData } = await supabase
      .from('profiles')
      .select('id, full_name, email, avatar_url')
      .in('id', partIds);
    const profileMap = new Map((profilesData || []).map((p: any) => [p.id, { id: p.id, full_name: p.full_name, avatar_url: p.avatar_url }]));

    // A direct chat's newest message (#282 round 9): its sender tells a live
    // account from a former member in the header (directChatName).
    let lastMessage: Message | undefined;
    if (chat.type === 'direct') {
      const { data: last } = await supabase
        .from('messages')
        .select('id, chat_id, sender_id, created_at')
        .eq('chat_id', chatId)
        .order('created_at', { ascending: false })
        .limit(1);
      if (Array.isArray(last) && last[0]) lastMessage = last[0] as unknown as Message;
    }

    return {
      data: {
        ...chat,
        name: resolvedName,
        last_message: lastMessage,
        logo_url: bandInfo?.logo_url || (chat as any).logo_url,
        band: bandInfo || undefined,
        participants: (chatParticipants || []).map((p: any) => ({
          ...p,
          profile: profileMap.get(p.user_id) || null,
        })),
        unread_count: 0,
      },
      error: null,
    };
  } catch (error: any) {
    return { data: null, error };
  }
};

// Find existing direct chat between two users (handles case where one user cleared/left).
// Only a chat that was only ever between these two is reused (see directChat.ts):
// reusing another one would add the new person to someone else's history.
const directChatFacts = async (chat: Chat, participantIds: string[], userId1: string, userId2: string): Promise<DirectChatFacts | null> => {
  const pair = [userId1, userId2];
  // Cheap checks first: someone else in it or who created it.
  if (participantIds.some((id) => !pair.includes(id))) return null;
  if (chat.created_by && !pair.includes(chat.created_by)) return null;
  const { data: foreign, error: foreignErr } = await supabase
    .from('messages')
    .select('id')
    .eq('chat_id', chat.id)
    .not('sender_id', 'in', `(${userId1},${userId2})`)
    .limit(1);
  if (foreignErr) return null;
  const writers: string[] = [];
  for (const id of pair) {
    if (participantIds.includes(id) || chat.created_by === id) continue;
    const { data: wrote, error } = await supabase
      .from('messages')
      .select('id')
      .eq('chat_id', chat.id)
      .eq('sender_id', id)
      .limit(1);
    if (error) return null;
    if (wrote && wrote.length > 0) writers.push(id);
  }
  return { participantIds, createdBy: chat.created_by, writers, foreignWriter: (foreign || []).length > 0 };
};

const findExistingDirectChat = async (userId1: string, userId2: string): Promise<Chat | null> => {
  try {
    // Find all direct chats where either user is currently a participant
    const { data: participations } = await supabase
      .from('chat_participants')
      .select('chat_id, user_id')
      .in('user_id', [userId1, userId2]);

    const chatIds = Array.from(new Set((participations || []).map(p => p.chat_id)));
    if (chatIds.length === 0) return null;

    // Get direct chats from this list
    const { data: directChats } = await supabase
      .from('chats')
      .select('*')
      .in('id', chatIds)
      .eq('type', 'direct');

    if (!directChats || directChats.length === 0) return null;

    // Fetch all participants for these candidate direct chats
    const candidateIds = directChats.map(c => c.id);
    const { data: allParts, error: partsErr } = await supabase
      .from('chat_participants')
      .select('chat_id, user_id')
      .in('chat_id', candidateIds);
    if (partsErr) return null;

    const partsByChat = new Map<string, string[]>();
    (allParts || []).forEach(p => {
      const list = partsByChat.get(p.chat_id) || [];
      list.push(p.user_id);
      partsByChat.set(p.chat_id, list);
    });

    // Chats where both are still in first, then the ones missing a row.
    const ordered = [...directChats].sort((x, y) => (partsByChat.get(y.id)?.length || 0) - (partsByChat.get(x.id)?.length || 0));
    for (const chat of ordered) {
      const facts = await directChatFacts(chat, partsByChat.get(chat.id) || [], userId1, userId2);
      if (facts && isDirectChatBetween(facts, userId1, userId2)) return chat;
    }

    return null;
  } catch (error) {
    console.error('[findExistingDirectChat] Error:', error);
    return null;
  }
};

/**
 * Of `userIds`, the active members of the band. Band and gig chats are for
 * the band's current members (175): anyone else is skipped by the server,
 * and older servers refused the whole insert because of them.
 *
 * `failClosed` (the restore path in sendMessage, round 9): when the
 * membership can't be read, or the band itself couldn't be read
 * (`bandId` undefined, see gigBandId), nobody is returned. Other callers
 * keep the list and let the server trim it.
 */
const stillInBand = async (
  bandId: string | null | undefined,
  userIds: string[],
  { failClosed = false }: { failClosed?: boolean } = {},
): Promise<string[]> => {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (failClosed && bandId === undefined) return [];
  if (!bandId || ids.length === 0) return ids;
  const { data, error } = await supabase
    .from('band_members')
    .select('user_id')
    .eq('band_id', bandId)
    // NULL counts as active, as in the database (coalesce(is_active, true)).
    .or('is_active.is.null,is_active.eq.true')
    .in('user_id', ids);
  if (error) {
    // The server applies the same rule: better a list it trims than none
    // (except on the restore path, which then restores nobody).
    console.warn('[chats] Could not check band membership:', error.message);
    return failClosed ? [] : ids;
  }
  const active = new Set((data || []).map((m: { user_id: string }) => m.user_id));
  return ids.filter((id) => active.has(id));
};

/**
 * The band of a gig chat: the chat's own, else its event's. null: no band
 * (a personal gig); undefined: the event couldn't be read.
 */
const gigBandId = async (eventId: string | null | undefined, bandId: string | null | undefined): Promise<string | null | undefined> => {
  if (bandId) return bandId;
  if (!eventId) return null;
  const { data, error } = await supabase.from('events').select('band_id').eq('id', eventId).maybeSingle();
  if (error) {
    console.warn("[chats] Could not read the gig's band:", error.message);
    return undefined;
  }
  return (data as { band_id?: string | null } | null)?.band_id ?? null;
};

export const createChat = async (
  data: {
    type: ChatType;
    name?: string;
    band_id?: string;
    event_id?: string;
    participant_ids: string[];
  }
): Promise<{ data: Chat | null; error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');

    const allParticipants = [...new Set([user.id, ...data.participant_ids])];

    // Enforce business rules:
    // Members should only be allowed to text admins or band/event they're in.
    if (data.type === 'direct') {
      const targetUserId = data.participant_ids.find(id => id !== user.id);
      if (!targetUserId) throw new Error('Recipient is required');

      const { data: sharedMemberships, error: memErr } = await supabase
        .from('band_members')
        .select('band_id, role, user_id')
        .in('user_id', [user.id, targetUserId])
        .or(ACTIVE_MEMBER);

      if (memErr) throw memErr;

      const userBands = new Map<string, string>();
      const targetBands = new Map<string, string>();
      (sharedMemberships || []).forEach((m: any) => {
        if (m.user_id === user.id) userBands.set(m.band_id, m.role);
        if (m.user_id === targetUserId) targetBands.set(m.band_id, m.role);
      });

      let allowed = false;
      for (const [bandId, userRole] of userBands.entries()) {
        const targetRole = targetBands.get(bandId);
        if (targetRole && (userRole === 'admin' || targetRole === 'admin')) {
          allowed = true;
          break;
        }
      }

      if (!allowed) {
        return { data: null, error: new ChatRuleError(t('Direct messaging is only available with band admins.')) };
      }
    } else if (data.type === 'band' && data.band_id) {
      const { data: bm, error: bmError } = await supabase
        .from('band_members')
        .select('id')
        .eq('band_id', data.band_id)
        .eq('user_id', user.id)
        .or(ACTIVE_MEMBER)
        .maybeSingle();
      if (bmError) throw bmError;

      if (!bm) {
        return { data: null, error: new ChatRuleError(t('You can only message in bands you are an active member of.')) };
      }
    } else if (data.type === 'event' && data.event_id) {
      let allowed = false;
      if (data.band_id) {
        const { data: bm, error: bmError } = await supabase
          .from('band_members')
          .select('role')
          .eq('band_id', data.band_id)
          .eq('user_id', user.id)
          .or(ACTIVE_MEMBER)
          .maybeSingle();
        if (bmError) throw bmError;
        if (bm?.role === 'admin') allowed = true;
      }
      if (!allowed) {
        const { data: em, error: emError } = await supabase
          .from('event_members')
          .select('id, status')
          .eq('event_id', data.event_id)
          .eq('user_id', user.id)
          .maybeSingle();
        if (emError) throw emError;
        if (em && !isOffTheGig(em.status)) allowed = true;
      }
      if (!allowed) {
        return { data: null, error: new ChatRuleError(t('You can only message in events you are participating in.')) };
      }
    }

    // For direct chats, check if one already exists between these exact participants
    if (data.type === 'direct' && allParticipants.length === 2) {
      const existingChat = await findExistingDirectChat(allParticipants[0], allParticipants[1]);
      if (existingChat) {
        console.log('[createChat] Found existing direct chat:', existingChat.id);
        const targetUserId = data.participant_ids.find(id => id !== user.id) || allParticipants[1];
        // Ensure both participants exist in chat_participants. `cleared_at`
        // stays: it is when this user deleted the chat, and messages before
        // it must never come back (resetting it reloaded the whole history).
        await supabase
          .from('chat_participants')
          .upsert([
            { chat_id: existingChat.id, user_id: user.id },
            { chat_id: existingChat.id, user_id: targetUserId },
          ], { onConflict: 'chat_id,user_id' });

        return { data: existingChat, error: null };
      }
    }

    // Band and gig chats: one per band / gig, found or created on the server
    // in one step (193). The lookup below could not see a chat the caller had
    // not joined yet, so a band admin outside a gig's lineup made a second
    // gig chat (audit 07 #6). It stays only for a database without 193.
    if ((data.type === 'band' && data.band_id) || (data.type === 'event' && data.event_id)) {
      const { data: opened, error: openError } = await supabase.rpc('bw_open_group_chat', {
        p_type: data.type,
        p_band_id: data.band_id ?? null,
        p_event_id: data.event_id ?? null,
        p_name: data.name ?? null,
      });
      if (!openError && opened) {
        const { created, ...chat } = opened as Chat & { created?: boolean };
        const others = allParticipants.filter((id) => id !== user.id);
        if (created && others.length > 0) {
          const { error: partError } = await supabase
            .from('chat_participants')
            .upsert(others.map((userId) => ({ chat_id: chat.id, user_id: userId })), { onConflict: 'chat_id,user_id', ignoreDuplicates: true });
          if (partError) console.warn('[createChat] Participant insert warning:', partError.message);
        }
        return { data: chat as Chat, error: null };
      }
      if (openError && !isMissingFunction(openError, 'bw_open_group_chat')) {
        if ((openError as { code?: string }).code === '42501') {
          return {
            data: null,
            error: new ChatRuleError(
              data.type === 'band'
                ? t('You can only message in bands you are an active member of.')
                : t('You can only message in events you are participating in.'),
            ),
          };
        }
        throw openError;
      }
    }

    // For band chats, check if one already exists for this band
    if (data.type === 'band' && data.band_id) {
      const { data: existingBandChat } = await supabase
        .from('chats')
        .select('*')
        .eq('type', 'band')
        .eq('band_id', data.band_id)
        .maybeSingle();
      
      if (existingBandChat) {
        console.log('[createChat] Found existing band chat:', existingBandChat.id);
        // Ensure user is in chat_participants (cleared_at kept: deleted history stays deleted)
        await supabase
          .from('chat_participants')
          .upsert(
            { chat_id: existingBandChat.id, user_id: user.id },
            { onConflict: 'chat_id,user_id' }
          );
        return { data: existingBandChat, error: null };
      }
    }

    // For event chats, check if one already exists for this event
    if (data.type === 'event' && data.event_id) {
      const { data: existingEventChat } = await supabase
        .from('chats')
        .select('*')
        .eq('type', 'event')
        .eq('event_id', data.event_id)
        .maybeSingle();
      
      if (existingEventChat) {
        console.log('[createChat] Found existing event chat:', existingEventChat.id);
        // Ensure user is in chat_participants (cleared_at kept: deleted history stays deleted)
        await supabase
          .from('chat_participants')
          .upsert(
            { chat_id: existingEventChat.id, user_id: user.id },
            { onConflict: 'chat_id,user_id' }
          );
        return { data: existingEventChat, error: null };
      }
    }

    // Round 4: never a second band / gig chat. Without 193 the lookups above
    // see only chats the caller is already in, so ask the server (175)
    // whether one exists anyway, and stop when it does or can't say. (No
    // such function: a database before 175, the older behaviour.)
    if ((data.type === 'band' && data.band_id) || (data.type === 'event' && data.event_id)) {
      const { data: exists, error: existsError } = await supabase.rpc('bw_group_chat_exists', {
        p_type: data.type,
        p_band_id: data.band_id ?? null,
        p_event_id: data.event_id ?? null,
      });
      if (exists === true || (existsError && !isMissingFunction(existsError, 'bw_group_chat_exists'))) {
        if (existsError) console.warn('[createChat] Could not check for an existing chat:', existsError.message);
        return { data: null, error: new ChatRuleError(t("Couldn't open the chat right now. Please try again in a moment.")) };
      }
    }

    // Create new chat
    console.log('[createChat] Creating new chat of type:', data.type);
    const { data: chat, error: chatError } = await supabase
      .from('chats')
      .insert({
        type: data.type,
        name: data.name,
        band_id: data.band_id,
        event_id: data.event_id,
        created_by: user.id,
      })
      .select()
      .single();

    if (chatError) throw chatError;

    // The creator first, on their own: without that row nobody can use the
    // new chat (one former member in a single insert of the whole lineup
    // used to make it fail, Codex #281 r2). Then the others, for band and
    // gig chats only those still in the band.
    const { error: selfError } = await supabase
      .from('chat_participants')
      .insert([{ chat_id: chat.id, user_id: user.id, cleared_at: null }]);
    if (selfError) {
      console.warn('[createChat] Could not join the new chat:', selfError.message);
      return { data: null, error: new Error(selfError.message) };
    }

    let others = allParticipants.filter((id) => id !== user.id);
    if (data.type === 'band' || data.type === 'event') {
      others = await stillInBand(data.type === 'event' ? await gigBandId(data.event_id, data.band_id) : data.band_id, others);
    }
    if (others.length > 0) {
      const { error: partError } = await supabase
        .from('chat_participants')
        .insert(others.map((userId) => ({ chat_id: chat.id, user_id: userId, cleared_at: null })));
      if (partError) {
        console.warn('[createChat] Could not add the other participants:', partError.message);
      }
    }

    return { data: chat, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

// ============================================
// MESSAGES CRUD
// ============================================

/**
 * Loads the quoted message (text and author) of every reply in `rows`
 * (audit 07 #11). `clearedAt`: when the reader deleted this chat; left out,
 * it is looked up (only when a row is a reply).
 */
/**
 * Whoever left the band closed their profile to it, and their old messages said "Member": the name alone comes from the
 * gigs they played with it. A message never waits for more than its own reading, and never fails for a name.
 */
const namesOfThoseGone = async (ids: string[]): Promise<Map<string, string>> => {
  try {
    return ids.length > 0 ? await lineupNames(ids) : new Map();
  } catch {
    return new Map();
  }
};

const withReplies = async (chatId: string, rows: Message[], clearedAt?: string | null): Promise<Message[]> => {
  const ids = replyTargetIds(rows);
  if (ids.length === 0) return rows;
  try {
    let cut = clearedAt;
    if (cut === undefined) {
      // Fail closed (Codex review #291 r3): without the reader's cut-off a
      // quote from before they deleted the chat could show. No quotes then.
      const { data: { user } } = await getSafeUser();
      if (!user) return rows;
      const { data: mine, error: cutError } = await supabase
        .from('chat_participants')
        .select('cleared_at')
        .eq('chat_id', chatId)
        .eq('user_id', user.id)
        .maybeSingle();
      if (cutError) return rows;
      cut = (mine as { cleared_at?: string | null } | null)?.cleared_at ?? null;
    }
    // '*': messages.deleted may be missing on older databases.
    const { data: quoted } = await supabase
      .from('messages')
      .select('*')
      .eq('chat_id', chatId)
      .in('id', ids);
    // A deleted message's text is never quoted (Codex review #291 r3).
    const targets = ((quoted || []) as ReplyTarget[]).map((q): ReplyTarget => ({
      id: q.id,
      sender_id: q.sender_id,
      created_at: q.created_at,
      ...(q.deleted === true ? { content: t('Message deleted'), deleted: true } : { content: q.content }),
    }));
    const authorIds = [...new Set(targets.map((q) => q.sender_id).filter(Boolean))];
    if (authorIds.length > 0) {
      const known = new Map(rows.filter((m) => m.sender).map((m) => [m.sender_id, m.sender]));
      const missing = authorIds.filter((a) => !known.has(a));
      if (missing.length > 0) {
        const { data: people } = await supabase.from('profiles').select('id, full_name, email, avatar_url').in('id', missing);
        for (const p of (people || []) as NonNullable<Message['sender']>[]) known.set(p.id, p);
        for (const [id, full_name] of await namesOfThoseGone(missing.filter((a) => !!a && !known.has(a)) as string[])) known.set(id, { id, full_name } as NonNullable<Message['sender']>);
      }
      for (const q of targets) q.sender = known.get(q.sender_id);
    }
    return attachReplies(rows, targets, cut);
  } catch {
    return rows;
  }
};

/**
 * A quoted message as the server has it now, for a reply kept on the device: 'gone' when it was deleted for
 * everyone, null when there is no answer (offline).
 */
export const getQuotedNow = async (chatId: string, id: string): Promise<{ content: string } | 'gone' | null> => {
  try {
    const { data, error } = await supabase.from('messages').select('*').eq('chat_id', chatId).eq('id', id).maybeSingle();
    if (error) return null;
    return !data || data.deleted === true ? 'gone' : { content: data.content };
  } catch {
    return null;
  }
};

export const getMessages = async (
  chatId: string,
  options?: {
    limit?: number;
    before?: string;
    /** Forward from this time (inclusive), oldest first: catching up after a gap (07 #7). */
    after?: string;
  }
): Promise<{ data: Message[] | null; error: Error | null }> => {
  try {
    console.log('[getMessages] Fetching messages for chat:', chatId);
    const { data: { user } } = await getSafeUser();

    // Check if current user previously cleared / deleted this chat
    let clearedAt: string | null = null;
    if (user) {
      const { data: myPart, error: cutError } = await supabase
        .from('chat_participants')
        .select('cleared_at')
        .eq('chat_id', chatId)
        .eq('user_id', user.id)
        .maybeSingle();
      // Unknown cut-off: show nothing rather than history the reader deleted.
      if (cutError) throw cutError;
      if (myPart?.cleared_at) clearedAt = myPart.cleared_at;
    }
    
    // Note: removed .eq('deleted', false) - column doesn't exist in DB
    // Include reply_to message for quoting feature
    let query = supabase
      .from('messages')
      .select(`*`)
      .eq('chat_id', chatId)
      .order('created_at', { ascending: !!options?.after });

    if (clearedAt) {
      query = query.gt('created_at', clearedAt);
    }

    if (options?.limit) {
      query = query.limit(options.limit);
    }

    if (options?.before) {
      query = query.lt('created_at', options.before);
    }

    if (options?.after) {
      query = query.gte('created_at', options.after);
    }

    const { data, error } = await query;

    if (error) {
      console.error('[getMessages] Query error:', error);
      throw error;
    }

    console.log('[getMessages] Found', data?.length || 0, 'messages');

    // Attach sender profiles in one batch: the chat UI shows `sender.full_name`
    // above each message in group chats, and falls back to "Member" without it.
    const rows = data || [];
    const senderIds = [...new Set(rows.map((m: any) => m.sender_id).filter(Boolean))];
    if (senderIds.length > 0) {
      const { data: senders } = await supabase
        .from('profiles')
        .select('id, full_name, email, avatar_url')
        .in('id', senderIds);
      const byId = new Map((senders || []).map((p: any) => [p.id, p]));
      for (const [id, full_name] of await namesOfThoseGone(senderIds.filter((id) => !byId.has(id)))) byId.set(id, { id, full_name });
      for (const m of rows as any[]) {
        if (!m.sender && byId.has(m.sender_id)) m.sender = byId.get(m.sender_id);
      }
    }

    // Replies carry their quote (audit 07 #11).
    const quoted = await withReplies(chatId, rows as Message[], clearedAt);

    // Return in ascending order for display
    return { data: options?.after ? quoted : quoted.reverse(), error: null };
  } catch (error: any) {
    console.error('[getMessages] Exception:', error);
    return { data: null, error };
  }
};

/** A database without 192's messages.client_id (or its unique index): send as before. */
const isMissingClientId = (e: { code?: string; message?: string }) =>
  e.code === 'PGRST204' || e.code === '42703' || e.code === '42P10'
  || /client_id|no unique or exclusion constraint/i.test(e.message || '');

export const sendMessage = async (
  chatId: string,
  content: string,
  messageType: string = 'text',
  replyToId?: string, // Optional: ID of message being replied to
  clientId?: string, // This bubble's id on the device: Try again never saves a second copy
  // Who wrote it: never sent as anyone else (Claude #291 r5). Null (a
  // message whose sender is gone, #282) counts as not given, like undefined.
  expectedSenderId?: string | null,
  // A file already in the bucket chat-files (299): the message carries it.
  extra?: {
    file?: { path: string; name: string; size: number; mime: string };
    /** The server has it: said before the others are told, which takes a moment more. */
    onSaved?: (message: Message) => void;
  },
): Promise<{ data: Message | null; error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');
    if (expectedSenderId && user.id.toLowerCase() !== expectedSenderId.toLowerCase()) {
      return { data: null, error: new ChatSenderChangedError() };
    }
    if (hasBlockedWord(extra?.file?.name)) return { data: null, error: new ChatWordsError('file') };
    if (hasBlockedWord(content)) return { data: null, error: new ChatWordsError() };

    // Get chat to find band_id, type, event_id, name, created_by
    const { data: chat, error: chatError } = await supabase
      .from('chats')
      .select('band_id, type, event_id, name, created_by')
      .eq('id', chatId)
      .single();

 // The chat is not there for this account (gone, or no longer theirs):
    // a no, so the composer locks (Claude #291 r5), not a hiccup.
    if (chatError && (chatError as { code?: string }).code === 'PGRST116') {
      return { data: null, error: new ChatRuleError(t('You no longer have access to this chat.')) };
    }
    if (chatError) throw chatError;
    
    // Ensure the sender is an active participant (keeping cleared_at: older
    // messages stay deleted for them; the new message makes the chat reappear)
    const seated = supabase
      .from('chat_participants')
      .upsert(
        { chat_id: chatId, user_id: user.id },
        { onConflict: 'chat_id,user_id' }
      );
    // Get ALL participants for this chat
    const people = () => supabase
      .from('chat_participants')
      .select('user_id')
      .eq('chat_id', chatId);
    // Asked together: one after the other, a message took a second and a half to leave.
    const inBand = chat.band_id && (chat.type === 'band' || chat.type === 'event')
      ? supabase.from('band_members').select('user_id, joined_at, role').eq('band_id', chat.band_id).or(ACTIVE_MEMBER)
      : null;
    const onLineup = chat.type === 'event' && chat.event_id
      ? supabase.from('event_members').select('user_id, status, created_at').eq('event_id', chat.event_id)
      : null;
    const [, seats, bandRead, lineupRead] = await Promise.all([seated, people(), inBand, onLineup]);
    let { data: participants, error: partError } = seats;
    // Read before this account had its place back, the list may be short: read again.
    if (!partError && !(participants || []).some((p: any) => p.user_id === user.id)) ({ data: participants, error: partError } = await people());
    
    if (partError) {
      console.warn('[sendMessage] Could not get participants:', partError);
    }

    // Ensure missing participants are restored based on chat type
    const there = new Set((participants || []).map((p: any) => p.user_id));
    if (chat.type === 'band' && chat.band_id) {
      const missing = (bandRead?.data || []).filter((bm) => !there.has(bm.user_id));
      if (missing.length > 0) {
        const { error: addError } = await supabase
          .from('chat_participants')
          .upsert(
            // Read up to the day they joined: a new row with nothing read counted
            // the chat's whole history on their icon. Rows already there are kept.
            missing.map(bm => ({ chat_id: chatId, user_id: bm.user_id, last_read_at: bm.joined_at ?? null })),
            { onConflict: 'chat_id,user_id', ignoreDuplicates: true }
          );
        if (addError) console.warn('[sendMessage] Could not add the band to its chat:', addError.message);
      }
    } else if (chat.type === 'event' && chat.event_id) {
      // Still on the gig (OFF_THE_GIG, trimmed and in any case, as #289 and
      // the server) and still in the band: a lineup row outlives leaving the
      // band (175 / 181; Codex review #291 r3; the server skips them too,
      // 193). Lineup, membership or the gig's band unknown: nobody is restored.
      const { data: eMembers = null, error: lineupError = null } = lineupRead ?? {};
      if (lineupError) console.warn('[sendMessage] Could not read the lineup:', lineupError.message);
      const onGig = lineupError
        ? []
        : ((eMembers || []) as { user_id: string | null; status: string | null; created_at?: string | null }[])
            .filter((em) => !!em.user_id && !isOffTheGig(em.status))
            .map((em) => em.user_id as string);
      // Membership or the gig's band unknown: nobody is restored (round 9).
      const missing = onGig.filter((id) => !there.has(id));
      const lineup = missing.length > 0 ? await stillInBand(await gigBandId(chat.event_id, chat.band_id), missing, { failClosed: true }) : [];
      if (lineup.length > 0) {
        const { error: addError } = await supabase
          .from('chat_participants')
          .upsert(
            // Read up to when they were put on the lineup, as for the band above.
            lineup.map((userId) => ({ chat_id: chatId, user_id: userId, last_read_at: eMembers?.find((em: any) => em.user_id === userId)?.created_at ?? null })),
            { onConflict: 'chat_id,user_id', ignoreDuplicates: true }
          );
        if (addError) console.warn('[sendMessage] Could not add the lineup to the gig chat:', addError.message);
      }
    } else if (chat.type === 'direct') {
      const otherParticipant = (participants || []).find((p: any) => p.user_id !== user.id);
      if (!otherParticipant) {
        // If other participant was removed in an old hard delete, restore them from message history or creator
        const { data: priorMsgs } = await supabase
          .from('messages')
          .select('sender_id')
          .eq('chat_id', chatId)
          .neq('sender_id', user.id)
          .limit(1);
        const otherUserId = priorMsgs?.[0]?.sender_id || (chat.created_by !== user.id ? chat.created_by : null);
        if (otherUserId) {
          await supabase
            .from('chat_participants')
            .upsert({ chat_id: chatId, user_id: otherUserId }, { onConflict: 'chat_id,user_id' });
        }
      }
    }

    // Permission enforcement:
    // Members should only be allowed to text admins or band/event they're in.
    if (chat.type === 'direct') {
      const otherParticipant = (participants || []).find((p: any) => p.user_id !== user.id);
      if (otherParticipant) {
        const { data: sharedMemberships, error: sharedError } = await supabase
          .from('band_members')
          .select('band_id, role, user_id')
          .in('user_id', [user.id, otherParticipant.user_id])
          .or(ACTIVE_MEMBER);
        // Not checked (no connection) is not a no: the send fails as a
        // network error and waits, it never says "only with admins".
        if (sharedError) throw sharedError;

        const userBands = new Map<string, string>();
        const otherBands = new Map<string, string>();
        (sharedMemberships || []).forEach((m: any) => {
          if (m.user_id === user.id) userBands.set(m.band_id, m.role);
          if (m.user_id === otherParticipant.user_id) otherBands.set(m.band_id, m.role);
        });

        let allowed = false;
        for (const [bandId, userRole] of userBands.entries()) {
          const otherRole = otherBands.get(bandId);
          if (otherRole && (userRole === 'admin' || otherRole === 'admin')) {
            allowed = true;
            break;
          }
        }

        if (!allowed) {
          return { data: null, error: new ChatRuleError(t('Direct messaging is only available with band admins.')) };
        }
      }
    } else if (chat.type === 'band' && chat.band_id) {
      if (bandRead?.error) throw bandRead.error;

      if (!(bandRead?.data || []).some((m) => m.user_id === user.id)) {
        return { data: null, error: new ChatRuleError(t('You can only message in bands you are an active member of.')) };
      }
    } else if (chat.type === 'event' && chat.event_id) {
      if (bandRead?.error) throw bandRead.error;
      let allowed = (bandRead?.data || []).some((m) => m.user_id === user.id && m.role === 'admin');
      if (!allowed) {
        if (lineupRead?.error) throw lineupRead.error;
        allowed = (lineupRead?.data || []).some((em) => em.user_id === user.id && !isOffTheGig(em.status));
      }
      if (!allowed) {
        return { data: null, error: new ChatRuleError(t('You can only message in events you are participating in.')) };
      }
    }

    const row = {
      chat_id: chatId,
      sender_id: user.id,
      content,
      band_id: chat.band_id,
      reply_to_id: replyToId || null,
      ...(extra?.file
        ? { file_path: extra.file.path, file_name: extra.file.name, file_size: extra.file.size, file_mime: extra.file.mime, message_type: 'file' }
        : {}),
    };
    const insertPlain = () => supabase.from('messages').insert(row).select('*').single();
    let data: Message | null = null;
    let error: unknown = null;
    if (clientId) {
      // One copy per bubble (Claude review #291 r4): a send that timed out
      // after the insert landed, then Try again, saved it twice. The unique
      // (sender_id, client_id) index (192) skips the copy; the saved one is
      // read back and the rest runs again (send-push announces it once).
      const up = await supabase
        .from('messages')
        .upsert({ ...row, client_id: clientId }, { onConflict: 'sender_id,client_id', ignoreDuplicates: true })
        .select('*');
      if (up.error && isMissingClientId(up.error)) {
        ({ data, error } = await insertPlain());
      } else if (up.error) {
        error = up.error;
      } else if (Array.isArray(up.data) && up.data.length > 0) {
        data = up.data[0] as Message;
      } else {
        ({ data, error } = await supabase
          .from('messages')
          .select('*')
          .eq('chat_id', chatId)
          .eq('sender_id', user.id)
          .eq('client_id', clientId)
          .maybeSingle());
        if (!error && !data) error = new Error('Message not saved');
      }
    } else {
      ({ data, error } = await insertPlain());
    }

    if (isWordsRefusal(error)) return { data: null, error: new ChatWordsError(extra?.file ? 'file' : 'text') };
    if (error) throw error;
    if (!data) throw new Error('Message not saved');
    extra?.onSaved?.(data as Message);

    // Send push notifications AND create in-app notifications for other participants
    try {
      // Re-fetch all participants to ensure restored members are notified
      const [{ data: updatedParts }] = await Promise.all([
        supabase.from('chat_participants').select('user_id').eq('chat_id', chatId),
        // Update chat's updated_at
        supabase.from('chats').update({ updated_at: new Date().toISOString() }).eq('id', chatId),
      ]);

      const otherParticipants = (updatedParts || participants || [])
        .map((p: any) => p.user_id)
        .filter((id: string) => id !== user.id);

      if (otherParticipants.length > 0) {
        // Sender's name; the others' names (for @mentions) and languages.
        const { data: people } = await supabase
          .from('profiles')
          .select('id, full_name, email, preferred_language')
          .in('id', [user.id, ...otherParticipants]);
        const byId = new Map(((people || []) as { id: string; full_name?: string | null; email?: string | null; preferred_language?: string | null }[]).map((p) => [p.id, p]));
        const profile = byId.get(user.id);

        const senderName = personName({ full_name: profile?.full_name, email: user.email }, 'Someone');

        // Resolve latest band name for notification
        let bandName = chat.name || undefined;
        if (chat.band_id) {
          const { data: b } = await supabase
            .from('bands')
            .select('name')
            .eq('id', chat.band_id)
            .maybeSingle();
          if (b?.name) bandName = b.name;
        }

        const isDirect = chat.type === 'direct';
        const subtitle = isDirect ? 'Private Message' : (bandName || 'Band Chat');
        const tag = isDirect ? 'Direct Message' : 'Band Message';

        // @mentions (the composer inserts "@{name}"): those people get
        // "{sender} mentioned you" instead of the plain message notice.
        const mentioned = mentionedUserIds(
          content,
          otherParticipants.map((id: string) => ({ id, name: personName(byId.get(id), '') })),
          user.id,
        );
        const plain = otherParticipants.filter((id: string) => !mentioned.includes(id));
        // Who and which message (180, round 5): an account deletion finds
        // its notices by these ids, never by the sender's name.
        const ids = { sender_id: user.id, message_id: data?.id };
        const common = {
          ...ids,
          senderName,
          content: content.substring(0, 120),
          chatId,
          chat_id: chatId,
          band_id: chat.band_id,
          chatType: chat.type,
          bandName,
          subtitle,
          channel_id: 'bandwith_messages',
          // The server checks this is our own new message (audit 02 #7).
          message_id: data?.id,
        };

        // Send push notification (Edge Function also creates in-app notifications)
        // Uses service role so RLS is bypassed
        try {
          if (plain.length > 0) {
            await sendPushToUsers(plain, 'chat_message', { ...common, tag });
          }
          if (mentioned.length > 0) {
            const langs = new Map(mentioned.map((id) => [id, localeOf(byId.get(id)?.preferred_language)]));
            for (const [lang, ids] of groupByLocale(mentioned, langs)) {
              // The mentioned person's language, maybe not the app's.
              await loadLocale(lang);
              await sendPushToUsers(ids, 'chat_mention', {
                ...common,
                title: translate(lang, '{name} mentioned you', { name: senderName }),
                tag: 'Mention',
              });
            }
          }
        } catch (pushErr) {
          console.warn('[sendMessage] Push notification error (non-critical):', pushErr);
        }
      }
    } catch (notifErr) {
      console.warn('[sendMessage] Notification error (non-critical):', notifErr);
    }

    const [saved] = await withReplies(chatId, [data as Message]);
    return { data: saved, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

export const markChatAsRead = async (
  chatId: string
): Promise<{ error: Error | null }> => {
  try {
    // Server time, and only when there is something unread (no realtime churn).
    const { error } = await supabase.rpc('bw_mark_chat_read', { p_chat_id: chatId });
    if (error) {
      // Older database without migration 049: fall back to a direct update.
      const { data: { user } } = await getSafeUser();
      if (!user) throw new Error('Not authenticated');
      await supabase
        .from('chat_participants')
        .update({ last_read_at: new Date().toISOString() } as any)
        .eq('chat_id', chatId)
        .eq('user_id', user.id);
    }
    return { error: null };
  } catch (error: any) {
    // Read receipts are non-critical.
    console.warn('[markChatAsRead] Non-critical exception:', error);
    return { error: null };
  }
};

// Get chat participants with their last_read_at for message read status
export const getChatParticipants = async (
  chatId: string
): Promise<{ data: ChatParticipant[] | null; error: Error | null }> => {
  try {
    const { data, error } = await supabase
      .from('chat_participants')
      .select('*')
      .eq('chat_id', chatId);

    if (error) throw error;

    const userIds = Array.from(new Set((data || []).map((p: any) => p.user_id)));
    let profileMap = new Map<string, any>();
    if (userIds.length > 0) {
      const { data: profilesData } = await supabase
        .from('profiles')
        .select('id, full_name, email, avatar_url')
        .in('id', userIds);
      if (profilesData) {
        profileMap = new Map(profilesData.map((pr: any) => [pr.id, pr]));
      }
    }

    const mapped = (data || []).map((p: any) => ({
      ...p,
      profile: profileMap.get(p.user_id) || null,
    })) as ChatParticipant[];

    return { data: mapped, error: null };
  } catch (error: any) {
    return { data: null, error };
  }
};

/**
 * UX audit B-10 (phase 1): "Mute this chat". Only my own row: no device rings
 * for its messages (send-push reads chat_participants.muted), the bell still
 * gets them, and a mention still rings.
 */
export const setChatMuted = async (chatId: string, muted: boolean): Promise<{ error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not signed in');
    const { error } = await supabase
      .from('chat_participants')
      .update({ muted })
      .eq('chat_id', chatId)
      .eq('user_id', user.id);
    if (error) throw error;
    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

/** The server answered, and this chat isn't there (or is no longer mine to read). A failed read is not that. */
const isChatGone = async (chatId: string): Promise<boolean> => {
  const { data, error } = await supabase.from('chats').select('id').eq('id', chatId).maybeSingle();
  return !error && !data;
};

/**
 * "Remove from my list" (UX audit 12-15 · B-2): only my own cut-off moves.
 * The chat leaves my list and messages up to now no longer load for me;
 * everyone else keeps every message. A new message brings the chat back
 * with what was written after. Nothing is erased: erasing for everyone is
 * one message at a time, my own only (deleteMessageForEveryone).
 */
export const removeChatFromList = async (
  chatId: string
): Promise<{ error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');

    const { error: partError } = await supabase
      .from('chat_participants')
      .upsert(
        {
          chat_id: chatId,
          user_id: user.id,
          cleared_at: new Date().toISOString(),
        },
        { onConflict: 'chat_id,user_id' }
      );
    if (partError) {
      // Deleted meanwhile (its event was): nothing left to remove but the row here.
      if (!(await isChatGone(chatId))) throw partError;
      chatsGone({ chatIds: [chatId] });
    }
    // Its messages leave the device too: they must not come back when there is no signal.
    await dropCopy(`chat:${chatId}`, null);

    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

/**
 * Delete one of my own messages for everyone (B-2). The row stays, marked
 * deleted with its text dropped: replies to it read "Message deleted", and
 * 192's trigger takes its notification previews with it. Someone else's
 * message is never touched (sender_id filter here, RLS on the server).
 */
export const deleteMessageForEveryone = async (
  messageId: string,
  // Its file (299): nobody reads it once the message is deleted. Before 314
  // the sender removes it here; since then the server's ten-minute job does.
  filePath?: string | null,
): Promise<{ error: Error | null }> => {
  try {
    const { data: { user } } = await getSafeUser();
    if (!user) throw new Error('Not authenticated');
    const { error } = await supabase
      .from('messages')
      .update({ deleted: true, deleted_at: new Date().toISOString(), content: '' })
      .eq('id', messageId)
      .eq('sender_id', user.id);
    if (error) throw error;
    if (filePath) {
      try {
        await supabase.storage.from(CHAT_FILES_BUCKET).remove([filePath]);
      } catch {
        /* the policy already keeps it from everyone */
      }
    }
    return { error: null };
  } catch (error: any) {
    return { error };
  }
};

// ============================================
// REALTIME SUBSCRIPTION
// ============================================

export const subscribeToChat = (
  chatId: string,
  onMessage: (message: Message) => void,
  options?: {
    /** Every status the channel reports: 'SUBSCRIBED' once joined (again after a drop), others when down. */
    onStatus?: (status: string) => void;
    /** A message in this chat was deleted for everyone (B-2): its id. */
    onDeleted?: (messageId: string) => void;
  }
) => {
  console.log('[subscribeToChat] Subscribing to chat:', chatId);
  
  let channel = supabase.channel(`chat-${chatId}`);
  if (options?.onDeleted) {
    const onDeleted = options.onDeleted;
    channel = channel.on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'messages', filter: `chat_id=eq.${chatId}` },
      (payload: { new?: { id?: string; deleted?: boolean } }) => {
        if (payload.new?.deleted && payload.new.id) onDeleted(payload.new.id);
      }
    );
  }
  channel = channel
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `chat_id=eq.${chatId}`,
      },
      async (payload) => {
        console.log('[subscribeToChat] Received realtime message:', payload.new.id);
        // Get full message with sender info
        const { data } = await supabase
          .from('messages')
          .select('*')
          .eq('id', payload.new.id)
          .single();

        if (data) {
          console.log('[subscribeToChat] Delivering message to UI');
          const [message] = await withReplies(chatId, [data as Message]);
          onMessage(message);
        }
      }
    )
    .subscribe((status) => {
      console.log('[subscribeToChat] Subscription status:', status);
      options?.onStatus?.(status);
    });

  return () => {
    supabase.removeChannel(channel);
  };
};

export const subscribeToNewMessages = (
  onMessage: (message: Message & { chat_id: string }) => void,
  options?: {
    /** Every status the channel reports ('SUBSCRIBED' when joined, again after a drop). */
    onStatus?: (status: string) => void;
    /** A message was deleted for everyone: the list's preview changes (Codex audit 12-17 #4). */
    onDeleted?: (messageId: string, chatId: string) => void;
  }
) => {
  // Realtime postgres_changes respects RLS, so only messages from chats the
  // user participates in are delivered (requires RLS enabled on messages —
  // see migration 042). Unique channel name avoids collisions on remount.
  let channel = supabase.channel(`new-messages-${Math.random().toString(36).slice(2, 10)}`);
  if (options?.onDeleted) {
    const onDeleted = options.onDeleted;
    channel = channel.on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'messages' },
      (payload: { new?: { id?: string; chat_id?: string; deleted?: boolean } }) => {
        if (payload.new?.deleted && payload.new.id) onDeleted(payload.new.id, payload.new.chat_id ?? '');
      }
    );
  }
  channel = channel
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
      },
      async (payload) => {
        const { data } = await supabase
          .from('messages')
          .select('*')
          .eq('id', payload.new.id)
          .maybeSingle();

        if (data) {
          // Received while the app is open → delivered right away.
          void markChatsDelivered(true);
          onMessage(data as Message & { chat_id: string });
        }
      }
    )
    .subscribe((status) => options?.onStatus?.(status));

  return () => {
    supabase.removeChannel(channel);
  };
};

/**
 * Fires when someone in one of my chats receives or reads messages
 * (chat_participants updates, filtered by RLS to my chats).
 */
export const subscribeToReceipts = (onChange: (chatId: string) => void) => {
  const channel = supabase
    .channel(`receipts-${Math.random().toString(36).slice(2, 10)}`)
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'chat_participants' },
      (payload) => {
        const chatId = (payload.new as { chat_id?: string })?.chat_id;
        if (chatId) onChange(chatId);
      }
    )
    .subscribe();

  return () => {
    supabase.removeChannel(channel);
  };
};

// ============================================
// SEARCH
// ============================================

export interface SearchResult {
  type: 'chat' | 'message' | 'participant';
  chat_id: string;
  chat_name?: string;
  chat_type?: ChatType;
  message_id?: string;
  message_content?: string;
  message_sender?: string;
  message_sender_id?: string | null;
  message_date?: string;
  participant_name?: string;
  match_text: string;
}

/** One message as a result. */
const asResult = (msg: Pick<Message, 'id' | 'chat_id' | 'sender_id' | 'content' | 'created_at'>, chat: ChatWithDetails | undefined, me: string, nameOf: (senderId: string) => string | undefined): SearchResult => ({
  type: 'message',
  chat_id: msg.chat_id,
  chat_name: chat?.name || 'Chat',
  chat_type: chat?.type as ChatType,
  message_id: msg.id,
  message_content: msg.content,
  message_sender: msg.sender_id === me ? t('You') : !msg.sender_id ? t('Former member') : nameOf(msg.sender_id) || t('Unknown'),
  message_sender_id: msg.sender_id,
  message_date: msg.created_at,
  match_text: msg.content,
});

const byName = (chats: ChatWithDetails[], query: string): SearchResult[] =>
  chats
    .filter((c) => c.name?.toLowerCase().includes(query.toLowerCase()))
    .map((c) => ({ type: 'chat', chat_id: c.id, chat_name: c.name || 'Chat', chat_type: c.type as ChatType, match_text: c.name || 'Chat' }));

/** With no answer: the chats as last listed here (a removed one isn't), and the messages kept of the ones opened (offline/keptCopy.ts). */
const searchKept = async (query: string, limit: number): Promise<SearchResult[]> => {
  const me = deviceAccount();
  if (!me) return [];
  const blocked = await blockedIdsHere(me);
  const chats = withoutBlocked((await getOfflineItem<ChatWithDetails[]>(getCacheKey(me, undefined, 'chats_list')).catch(() => null)) ?? [], me, blocked);
  const clearedAt = clearedAtByChat(chats, me);
  const q = query.toLowerCase();
  const found = await Promise.all(
    chats.map(async (chat) =>
      ((await readCopy<Message[]>(`chat:${chat.id}`, null))?.value ?? [])
        .filter((m) => !m.deleted && !(m.sender_id && blocked.has(m.sender_id)) && m.content?.toLowerCase().includes(q) && visibleAfterClear(m.created_at, clearedAt.get(chat.id)))
        .map((m) => {
          const sender = (m as { sender?: { full_name?: string | null; email?: string | null } }).sender;
          return asResult(m, chat, me, () => (sender ? personName(sender, t('Unknown')) : undefined));
        }),
    ),
  );
  if (me !== deviceAccount()) return [];
  const newest = found.flat().sort((a, b) => String(b.message_date).localeCompare(String(a.message_date)));
  return [...byName(chats, query), ...newest].slice(0, limit);
};

/**
 * Chats by name, and what is written in them. `error`: not every message was searched, so nothing may be said
 * not to be there; `data` is what was found all the same (with no signal, in what this device keeps).
 */
export const searchChatsAndMessages = async (
  query: string,
  limit: number = 20
): Promise<{ data: SearchResult[]; error: Error | null }> => {
  if (!query || query.length < 2) return { data: [], error: null };
  try {
    const { data: { user }, error: notKnown } = await getSafeUser();
    if (!user) throw notKnown ?? new Error('Not authenticated');

    const searchPattern = `%${query.toLowerCase()}%`;

    // 1. Search in chat names
    // Only search within chats the user has permission to access
    const { data: allowedChats, error: allowedChatsErr } = await getChats();
    if (allowedChatsErr) throw allowedChatsErr;

    if (!allowedChats || allowedChats.length === 0) {
      return { data: [], error: null };
    }

    const userChatIds = allowedChats.map(c => c.id);
    const chatMap = new Map(allowedChats.map(c => [c.id, c]));

    const { data: chatNameResults, error: namesErr } = await supabase
      .from('chats')
      .select('id, name, type')
      .in('id', userChatIds)
      .ilike('name', searchPattern)
      .limit(limit);
    if (namesErr) throw namesErr;

    const results: SearchResult[] = (chatNameResults || []).map((chat) => ({
      type: 'chat',
      chat_id: chat.id,
      chat_name: chat.name || 'Chat',
      chat_type: chat.type as ChatType,
      match_text: chat.name || 'Chat',
    }));

    // 2. Search in messages content. Messages from before you deleted a chat
    // (cleared_at) stay deleted for you, as in the chat itself; read a few
    // more so the results still fill up after dropping them.
    const clearedAt = clearedAtByChat(allowedChats, user.id);
    const { data: messageResults, error: messagesErr } = await supabase
      .from('messages')
      .select(`
        id,
        chat_id,
        sender_id,
        content,
        created_at
      `)
      .in('chat_id', userChatIds)
      .ilike('content', searchPattern)
      .order('created_at', { ascending: false })
      .limit(clearedAt.size > 0 ? limit * 3 : limit);
    if (messagesErr) {
      console.error('[searchChatsAndMessages] Messages:', messagesErr);
      if (readUnanswered(messagesErr)) throw messagesErr;
      return { data: results, error: messagesErr as unknown as Error };
    }

    const visibleMessages = (messageResults || [])
      .filter((msg: { chat_id: string; created_at: string }) => visibleAfterClear(msg.created_at, clearedAt.get(msg.chat_id)))
      .slice(0, limit);

    // Who wrote each message.
    const senderIds = Array.from(new Set(visibleMessages.map((m: { sender_id?: string | null }) => m.sender_id).filter(Boolean))) as string[];
    const senders = new Map<string, string>();
    if (senderIds.length > 0) {
      const { data: senderProfiles } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .in('id', senderIds);
      (senderProfiles || []).forEach((p: { id: string; full_name?: string | null; email?: string | null }) => senders.set(p.id, personName(p, t('Unknown'))));
      for (const [id, name] of await namesOfThoseGone(senderIds.filter((id) => !senders.has(id)))) senders.set(id, name);
    }
    results.push(...visibleMessages.map((msg) => asResult(msg, chatMap.get(msg.chat_id), user.id, (id) => senders.get(id))));

    // The chats first, then the messages.
    return { data: results.slice(0, limit), error: null };
  } catch (error: any) {
    console.error('[searchChatsAndMessages] Error:', error);
    return { data: readUnanswered(error) ? await searchKept(query, limit).catch(() => []) : [], error };
  }
};

/** Which of these events I can't read any more: deleted, or no longer mine to see. None when it can't be asked. */
export const eventsNotThere = async (ids: string[]): Promise<Set<string>> => {
  const { data, error } = await supabase.from('events').select('id').in('id', ids);
  if (error || !data) return new Set();
  const there = new Set(data.map((e) => e.id as string));
  return new Set(ids.filter((id) => !there.has(id)));
};
