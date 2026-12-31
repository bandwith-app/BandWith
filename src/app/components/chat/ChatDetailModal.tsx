import { keepCopy, readCopy, readUnanswered } from '@/lib/offline/keptCopy';
import { LoadFailed, SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { useBackOnline } from '@/app/hooks/useBackOnline';
import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowLeft, 
  Send, 
  Trash2,
  Users,
  User,
  Calendar,
  Music,
  Mic,
  FileText,
  Loader2,
  X,
  Reply,
  ArrowUpRight,
  Lock,
  MoreHorizontal,
  EyeOff,
  Ban,
  Copy,
  Flag,
  CheckCheck,
  BellOff,
  Bell,
  Paperclip,
  Play,
  Image as ImageIcon,
  File as FileIcon,
  ChevronRight,
} from '@/app/components/icons';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { cn } from '@/app/components/ui/utils';
import { Facts } from '@/app/components/strong/Facts';
import { eventKindOf, type EventKind, HeaderAction, IconButton, NavBackButton, PillButton, OptionsSheet } from '@/app/components/bw';
import { eventTileStyle, type ChatEventKind } from '@/lib/chatEventLook';
import { supabase } from '@/lib/supabase';
import { createChatSync } from '@/lib/chatSync';
import { onAppResume } from '@/lib/appResume';
import { chatsGone, onChatsGone } from '@/lib/chatsGone';
import { getMessages, getQuotedNow, sendMessage, markChatAsRead, subscribeToChat, subscribeToReceipts, getChatParticipants, removeChatFromList, deleteMessageForEveryone, getChat, receiptFor, readersOf, setChatMuted, chatErrorMessage, isOffTheGig, ACTIVE_MEMBER, ChatSenderChangedError, wordsNotAllowed } from '@/lib/services/chats';
import type { Message, ChatParticipant, ReceiptStatus } from '@/lib/services/chats';
import { ReceiptTicks } from '@/app/components/chat/ReceiptTicks';
import { ChatPeopleSheet, ReadBySheet, type ChatPerson } from '@/app/components/chat/ChatPeopleSheet';
import { splitMentions } from '@/lib/chatMentions';
import { DeleteChatSheet, RemoveChatSheet } from '@/app/components/chat/DeleteChatSheet';
import { markChatNotificationsAsRead } from '@/lib/services/notifications';
import { inView, watchChatRead } from '@/lib/chatRead';
import { useAuth } from '@/lib/AuthContext';
import { useOnlinePresence } from '@/lib/services/presence';
import { getBandMembersForChat } from '@/lib/services/bands';
import { Capacitor } from '@capacitor/core';
import { dateName, useT, clockTime } from '@/lib/i18n';
import { CHAT_EVENT_COLUMNS, chatEventContext, type ChatEventContext } from '@/lib/chatEventContext';
import { createPortal } from 'react-dom';
import { useRailLayout } from '@/lib/deviceRegions';
import { useLineupSoFar } from '@/app/hooks/useLineupSoFar';
import { ChatEventContextPane } from '@/app/components/chat/ChatEventContextPane';
import { useLongPress } from '@/app/hooks/useLongPress';
import { CHAT_PAGE_SIZE, mergeLatestPage, restartFromLatest, prependOlder, appendIncoming, normalizeChatType, isReplySwipe, catchUpPage, markSendFailed, canReplyTo, markMessageErased, firstWords, newClientId, type ChatKind } from '@/lib/chatMessages';
import { isNoAnswer, isOfflineError } from '@/lib/offline/networkErrors';
import { offlinePermission, readChatPermission, saveChatPermission, type ChatPermission } from '@/lib/chatPermission';
import { CHAT_OUTBOX_EVENT, beginChatFileSend, chatWaitsAhead, beginChatSend, isUploadRefused, chatFileAgain, isChatFileNameTaken, dropChatOutbox, flushChatOutbox, holdUnsavedChatMessage, isDenied, isRefusal, isSignedInAs, listChatOutbox, putChatFileOutbox, putChatOutbox, type ChatOutboxItem, type ChatOutboxResult } from '@/lib/chatOutbox';
import { showAppToast } from '@/lib/appToast';
import { haptic } from '@/lib/haptics';
import { clearFormDraft, formDraftKey, readFormDraft, useFormDraft, writeFormDraft } from '@/lib/formDraft';
import { CHAT_FILE_ACCEPT, chatFileKind, chatFileLimit, chatFileName, chatFilePath, checkChatFile, formatFileSize, formatOverLimit, isMediaKind } from '@/lib/chatFiles';
import { LinkedText } from '@/app/components/ui/LinkedText';
import { prepareChatPhoto } from '@/lib/chatPhoto';
import { removeChatFile, uploadChatFile } from '@/lib/services/chatFileStorage';
import { ChatFileViewer, type ChatFileRef } from '@/app/components/chat/ChatFileViewer';
import { hasBlockedWord } from '@/lib/chatWords';
import { BLOCKS_CHANGED, blockedIdsHere, useBlockedIds } from '@/lib/blockedPeople';
import { openBlock, openReport } from '@/lib/moderation';
import { useBlockActions } from '@/app/components/moderation/ModerationHost';

type SendOutcome = 'sent' | 'queued' | 'failed';
/** The last send of each chat, while it goes: also with the chat closed, or opened again meanwhile. */
const chatSends = new Map<string, Promise<SendOutcome>>();
/** How many are going out in a chat, from this screen or from the one closed a moment ago. */
const chatSending = new Map<string, number>();
const sendingIn = (chatId: string) => chatSending.get(chatId) ?? 0;

/**
 * Chat keyboard: it stays up while you read and tap around the chat. It
 * closes with a swipe down on the messages (like iMessage), with Back on
 * Android, or when you leave the chat.
 */
const hideChatKeyboard = () => {
  const a = document.activeElement as HTMLElement | null;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) a.blur();
  if (Capacitor.isNativePlatform()) {
    import('@capacitor/keyboard').then(({ Keyboard }) => Keyboard.hide()).catch(() => {});
  }
};
import { personInitials, personName } from '@/lib/personName';
import { authorName, directChatName } from '@/lib/formerMember';
import { clockLabel } from '@/lib/clock';
import { pickerAccept } from '@/lib/filePick';
import { enterSends } from '@/lib/keyboardInsets';

type FullChat = NonNullable<Awaited<ReturnType<typeof getChat>>['data']>;

/** A file send to try again: the same message (client id) under the same name, its upload done or not. */
interface FileRetry {
  file: File;
  clientId: string;
  path: string;
  uploaded: boolean;
}

interface ChatDetailModalProps {
  chat: {
    id: string;
    type: 'direct' | 'band' | 'event';
    name: string;
    initials: string;
    avatarUrl?: string;
    unread: number;
    members?: number;
    isOnline?: boolean;
    /** Optional: tints/iconises event chats by event type (defaults to gig). */
    eventType?: string;
    /** Event chats: the event is over (the tile is desaturated, P6). */
    eventPast?: boolean;
    /** Band of a direct or event chat, shown when the user is in several. */
    bandLabel?: string;
    /** Event chats opened from the list: its event. */
    eventId?: string;
  };
  onClose: () => void;
  /** The chat is no longer there: it closes, said in words. `deleted`: its event is known to be deleted. */
  onGone?: (deleted: boolean) => void;
  /** Opens the chat's event (the pinned strip of an event chat). */
  onOpenEvent?: (eventId: string) => void;
  /**
   * A search result (feedback 12-20 #227): the chat opens at this message,
   * highlighted, loading older pages as needed. `at` tells two taps on the
   * same result apart.
   */
  focusMessage?: { id: string; createdAt?: string; at?: number };
}

/** Icon shown on an event chat tile, per event kind (Figma: music / mic / file). */
const EVENT_ICON: Record<EventKind, React.ComponentType<{ className?: string }>> = {
  gig: Music,
  rehearsal: Mic,
  quote: FileText,
  personal: User,
  past: Calendar,
};

/** A small button beside a message (Try again, Delete): 44 px, seen and tapped. */
const SMALL_ACTION =
  "inline-flex items-center justify-center min-h-11 px-4 rounded-full border-[1.5px] border-foreground text-foreground bw-label-xs uppercase font-semibold whitespace-nowrap active:scale-95 transition-transform cursor-pointer";

/** Feedback 12-20 #223: a link in a message is a link. */
const withLinks = (text: string, isMe: boolean) => <LinkedText text={text} linkClassName={isMe ? 'decoration-current' : 'text-accent-ink'} />;

/** UX audit B-8: @mentions bolded on the chat's own names (same rule as the notice). */
const renderMessageContent = (content: string, isMe: boolean, names: string[]) => {
  const parts = splitMentions(content, names);
  if (parts.length === 1 && !parts[0].mention) return <span>{withLinks(content, isMe)}</span>;
  return (
    <>
      {parts.map((part, index) =>
        part.mention ? (
          <span
            key={index}
            className={cn(
              "font-bold",
              isMe ? "underline decoration-current" : "text-accent-ink"
            )}
          >
            {part.text}
          </span>
        ) : (
          <span key={index}>{withLinks(part.text, isMe)}</span>
        )
      )}
    </>
  );
};

/** Wide enough for the gig beside its chat: with the list (420) and the gig (340) the thread keeps some 560 px. Narrower, it was a strip of 360. */
const roomForGig = () => typeof window !== 'undefined' && window.innerWidth >= 1400 && window.innerWidth > window.innerHeight;

export const ChatDetailModal: React.FC<ChatDetailModalProps> = ({ chat, onClose, onGone, onOpenEvent, focusMessage }) => {
  const { user } = useAuth();
  const t = useT();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const swipeStartY = useRef<number | null>(null);
  const [sending, setSending] = useState(false);
  // Dec 20 feedback 226: each chat keeps its own draft on the device (another
  // chat, Home, the gig and back find the half-typed text). The key names the
  // chat whose text is in the composer, set together with the text.
  const [draftKey, setDraftKey] = useState(() => formDraftKey('chat', user?.id, chat.id));
  const [newMessage, setNewMessage] = useState(() => readFormDraft<string>(draftKey)?.value ?? '');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  // UX audit B-3 / B-6: who is in this chat; who read one of my messages.
  const [showPeople, setShowPeople] = useState(false);
  const [readByTarget, setReadByTarget] = useState<Message | null>(null);
  // UX audit B-10: my own "Mute this chat" (no ring; the bell and mentions stay).
  const [muted, setMuted] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [otherParticipants, setOtherParticipants] = useState<ChatParticipant[]>([]);
  const [replyingTo, setReplyingTo] = useState<Message | null>(null);
  const [chatParticipants, setChatParticipants] = useState<Array<{id: string; name: string}>>([]);
  const [showMentionSuggestions, setShowMentionSuggestions] = useState(false);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionStartIndex, setMentionStartIndex] = useState(-1);
  const [chatName, setChatName] = useState<string>(
    chat.name && chat.name !== 'New Chat' ? chat.name : ''
  );
  const [chatInitials, setChatInitials] = useState<string>(
    chat.initials && chat.initials !== 'NC' ? chat.initials : ''
  );
  const [chatAvatarUrl, setChatAvatarUrl] = useState<string | undefined>(chat.avatarUrl);
  // Event chats: the event pinned at the top (date, load-in, venue).
  const [eventContext, setEventContext] = useState<ChatEventContext | null>(null);
  const [canText, setCanText] = useState<boolean>(true);
  // Whether the composer is on screen now (a send that ends later reads it).
  const canTextRef = useRef(canText);
  canTextRef.current = canText;
  const [restrictionReason, setRestrictionReason] = useState<string>('');
  // Band admins (user ids) for the chat's band: drives the " · Admin" sender label.
  const [bandAdminIds, setBandAdminIds] = useState<Set<string>>(() => new Set());
  // Band chats: everyone in the band. A participant row only appears once someone has opened the chat.
  const [bandMates, setBandMates] = useState<Array<{id: string; name: string}>>([]);
  // The thread could not be loaded (offline): not the same as an empty chat.
  const [loadError, setLoadError] = useState(false);
  // The messages on screen are the copy kept on this device, from then (no signal). And whose messages the
  // server gave since this chat was opened: only those are kept, as they are on screen (a deleted one leaves the copy too).
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const freshChatRef = useRef<string | null>(null);
  // Shown above the composer when a message was not sent (the text stays).
  const [sendError, setSendError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  // Your own message held (or its More button): Reply / Delete for everyone (B-2).
  const [messageMenu, setMessageMenu] = useState<Message | null>(null);
  const [eraseTarget, setEraseTarget] = useState<Message | null>(null);
  const [erasing, setErasing] = useState(false);
  const [eraseError, setEraseError] = useState('');
  // Files (feedback 12-20 #223-#225): the one open over the chat; a file
  // too large or of a kind the chat doesn't take (said before anything is
  // sent); an upload that failed (with Try again).
  const [viewerFile, setViewerFile] = useState<ChatFileRef | null>(null);
  const [fileNotice, setFileNotice] = useState<{ reason: 'too-big' | 'type' | 'empty'; name: string; size?: number; limit?: number } | null>(null);
  const [fileError, setFileError] = useState<{ text: string; retry?: FileRetry } | null>(null);
  // Chats with a file being made smaller or going up (an upload keeps going if another chat is opened meanwhile).
  const [uploadingChats, setUploadingChats] = useState<ReadonlySet<string>>(() => new Set());
  const uploading = uploadingChats.has(chat.id);
  const [linkMode, setLinkMode] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // A search result (#227): the message to open the chat at, until found;
  // then highlighted for a moment.
  const focusPendingRef = useRef<{ id: string; createdAt?: string } | null>(focusMessage ? { id: focusMessage.id, createdAt: focusMessage.createdAt } : null);
  /** That message couldn't be reached (no signal, no answer): it still waits, and the page says so. */
  const [notReached, setNotReached] = useState(false);
  const notReachedRef = useRef(notReached);
  notReachedRef.current = notReached;
  const [highlightId, setHighlightId] = useState<string | null>(null);
  /** One more for each jump: the same result tapped again scrolls again (#227). */
  const [jumpCount, setJumpCount] = useState(0);
  const highlightRef = useRef<string | null>(null);
  const scrollToIdRef = useRef<string | null>(null);
  const loadedChatRef = useRef<string | null>(null);
  // The chat on screen. The same screen shows another chat when one is picked
  // beside it (two panes) or a push opens one: answers for the old chat are dropped.
  const chatIdRef = useRef(chat.id);
  // False once this screen is closed (Codex 11-22): a send that answers
  // later has no composer and no bubble to put its text back in.
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);
  const onlineUserIds = useOnlinePresence(user?.id);

  // Event chats on the open Duo and on a landscape tablet: the event's times,
  // place and lineup sit beside the thread (Figma "Duo · Next / Chat – event
  // context", "iPad · 07 / Chat · Landscape"). Elsewhere the pinned strip does it.
  const { twoPane, wide } = useRailLayout();
  const [landscapeWide, setLandscapeWide] = useState(roomForGig);
  useEffect(() => {
    const onResize = () => setLandscapeWide(roomForGig());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  const showContextPane = !!eventContext && twoPane && (!wide || landscapeWide);
  const contextLineup = useLineupSoFar(showContextPane || showPeople ? eventContext?.id : null, eventContext?.details.bandId, user?.id);
  useEffect(() => {
    if (!showContextPane) return;
    const root = document.documentElement;
    root.setAttribute('data-bw-chat-context', '');
    return () => root.removeAttribute('data-bw-chat-context');
  }, [showContextPane]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // UX audit B-7: the composer grows with its text (CSS caps it at 6 lines).
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [newMessage]);
  // Push and notification opens don't know the chat type: getChat corrects it.
  const [chatType, setChatType] = useState<ChatKind>(chat.type);
  const chatTypeRef = useRef<ChatKind>(chat.type);
  const typeResolvedRef = useRef(false);
  // History: the first request brings the last CHAT_PAGE_SIZE messages.
  const [hasOlder, setHasOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const nearBottomRef = useRef(true);
  // How far from the newest message, in px: kept when the box changes size.
  const gapRef = useRef(0);
  const lastTopRef = useRef(0);
  const lastIdRef = useRef<string | null>(null);
  const prependAnchorRef = useRef<{ height: number; top: number } | null>(null);
  // Read by async handlers: what is on screen and in the composer right now.
  const messagesRef = useRef<Message[]>(messages);
  messagesRef.current = messages;
  const draftRef = useRef(newMessage);
  draftRef.current = newMessage;
  const draftKeyRef = useRef(draftKey);
  draftKeyRef.current = draftKey;
  const composerDraft = useFormDraft(draftKey, newMessage, !!newMessage.trim());
  // Sent or emptied: the chat has no draft any more.
  const clearComposerDraft = composerDraft.clear;
  useEffect(() => {
    if (!newMessage.trim()) clearComposerDraft();
  }, [newMessage, draftKey, clearComposerDraft]);
  const replyingToRef = useRef<Message | null>(replyingTo);
  replyingToRef.current = replyingTo;
  // What the kept text answers is kept with it: sent later without its quote, it answered nobody (walk 12-R2).
  const replyKeyOf = (chatId: string) => formDraftKey('chat-reply', user?.id, chatId);
  const hadReplyRef = useRef(false);
  useEffect(() => {
    const reply = replyingToRef.current;
    if (reply) writeFormDraft(replyKeyOf(reply.chat_id), reply);
    else if (hadReplyRef.current) clearFormDraft(replyKeyOf(chatIdRef.current));
    hadReplyRef.current = !!reply;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the key reads the user, who doesn't change in an open chat
  }, [replyingTo?.id]);
  // A message whose send failed went back into the composer: its client id.
  // replyGone: the app took its quote away (deleted for everyone): sending
  // the same text again is the same message (final re-audit 12-18 #9).
  const returnedRef = useRef<{ chatId: string; content: string; replyToId?: string; clientId: string; replyGone?: boolean } | null>(null);

  useEffect(() => {
    if (chat.name && chat.name !== 'New Chat') {
      setChatName(chat.name);
      const initials = chat.name.split(' ').filter(Boolean).map((w: string) => w[0]).join('').slice(0, 2).toUpperCase();
      if (initials) setChatInitials(initials);
    }
    if (chat.avatarUrl) setChatAvatarUrl(chat.avatarUrl);
  }, [chat.name, chat.initials, chat.avatarUrl]);
  
  const filteredParticipants = chatParticipants.filter(p => 
    p.name.toLowerCase().includes(mentionQuery.toLowerCase()) && p.id !== user?.id
  );
  
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    const cursorPos = e.target.selectionStart || 0;
    setNewMessage(value);
    if (sendError) setSendError('');
    
    const textBeforeCursor = value.substring(0, cursorPos);
    const lastAtIndex = textBeforeCursor.lastIndexOf('@');
    
    if (lastAtIndex !== -1) {
      const textAfterAt = textBeforeCursor.substring(lastAtIndex + 1);
      if (!textAfterAt.includes('\n') && (!textAfterAt.includes(' ') || textAfterAt.split(' ').length <= 2)) {
        setMentionQuery(textAfterAt);
        setMentionStartIndex(lastAtIndex);
        setShowMentionSuggestions(true);
        return;
      }
    }
    
    setShowMentionSuggestions(false);
    setMentionQuery('');
  };
  
  const insertMention = (participant: {id: string; name: string}) => {
    const beforeMention = newMessage.substring(0, mentionStartIndex);
    const afterMention = newMessage.substring(mentionStartIndex + mentionQuery.length + 1);
    setNewMessage(`${beforeMention}@${participant.name} ${afterMention}`);
    setShowMentionSuggestions(false);
    setMentionQuery('');
    inputRef.current?.focus();
  };
  
  const handleReply = (message: Message) => {
    // Not saved yet: its temp id is no reply_to_id (Codex review #291).
    if (!canReplyTo(message)) return;
    setReplyingTo(message);
    inputRef.current?.focus();
  };
  /** The words of a message, to the clipboard: the bubble itself can't be selected by touch. */
  const copyMessage = async (message: Message) => {
    try {
      await navigator.clipboard.writeText(message.content);
      showAppToast(t('Copied'), 'success');
    } catch {
      showAppToast(t('That didn’t work. Try again.'), 'error');
    }
  };
  // Touch screens have no hover to reveal Reply: swipe a message to the right
  // instead (the button stays for the mouse, the keyboard and VoiceOver).
  const [touchReply] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(hover: none)').matches);
  
  // Remove from my list (B-2): nothing is erased for anyone.
  const handleDeleteChat = async () => {
    setDeleting(true);
    setDeleteError('');
    const { error } = await removeChatFromList(chat.id);
    setDeleting(false);
    if (!error) {
      onClose();
    } else {
      setDeleteError(t('Could not remove the chat. Try again.'));
    }
  };

  // The event of this chat was deleted, here or by somebody else: the chat went
  // with it, so this screen closes instead of an empty thread.
  const openEventIdRef = useRef<string | undefined>(undefined);
  openEventIdRef.current = eventContext?.id ?? chat.eventId;
  const closeGoneRef = useRef<(deleted: boolean) => void>(onClose);
  closeGoneRef.current = onGone ?? onClose;
  useEffect(() => onChatsGone((gone) => {
    if (openEventIdRef.current && gone.eventIds?.includes(openEventIdRef.current)) closeGoneRef.current(true);
  }), []);

  // Who I blocked: nothing of theirs shows, and a direct chat with them only offers Unblock.
  const blockedIds = useBlockedIds(user?.id);
  // A kept reply to somebody blocked since: its quote goes, the text stays.
  useEffect(() => {
    if (replyingTo?.sender_id && blockedIds.has(replyingTo.sender_id)) setReplyingTo(null);
  }, [blockedIds, replyingTo]);
  const { unblock } = useBlockActions(user?.id);
  const [unblocking, setUnblocking] = useState(false);
  useEffect(() => {
    // Blocked: their quote in the composer goes. Unblocked: their messages come back.
    const onChange = () => {
      setReplyingTo(null);
      void loadMessagesRef.current();
    };
    window.addEventListener(BLOCKS_CHANGED, onChange);
    return () => window.removeEventListener(BLOCKS_CHANGED, onChange);
  }, []);

  /** Your own saved message: one more thing to do than reply (B-2). */
  const canErase = (m: Message) => m.sender_id === user?.id && canReplyTo(m);

  const markErased = (id: string) => {
    // Its file, if open, closes with it (deleted for everyone elsewhere too).
    const gone = messagesRef.current.find((m) => m.id === id)?.file_path;
    if (gone) setViewerFile((v) => (v?.path === gone ? null : v));
    setMessages(prev => markMessageErased(prev, id));
  };
  /** The quoted message was deleted for everyone: its own row or a quote of it says so. */
  const replyGone = (id: string, list: Message[] = messagesRef.current) =>
    list.some((m) => (m.id === id && m.deleted) || (m.reply_to_id === id && !!m.reply_to?.deleted));
  /** The message a reply quotes, unless it was deleted meanwhile (final audit 12-18 #18). */
  const replyStillThere = (reply?: Message | null): Message | null =>
    reply && !reply.deleted && !replyGone(reply.id) ? reply : null;
  /** A message back in the composer: its client id, and whether its quote is gone. */
  const returnTo = (chatId: string, pending: Message) => {
    const restored = replyStillThere(pending.reply_to);
    setReplyingTo(restored);
    returnedRef.current = {
      chatId,
      content: pending.content,
      replyToId: pending.reply_to_id,
      clientId: pending.client_id ?? newClientId(),
      replyGone: !!pending.reply_to_id && !restored,
    };
  };
  /** Deleted for everyone: a reply to it in the composer goes (final audit 12-18 #18, re-audit #5, #9). */
  const dropGoneReply = (id: string) => {
    if (replyingToRef.current?.id === id) {
      replyingToRef.current = null;
      setReplyingTo(null);
    }
    if (returnedRef.current?.replyToId === id) returnedRef.current = { ...returnedRef.current, replyGone: true };
  };
  /** The reply in the composer, asked of the server: deleted further back than a page, no refresh says so. */
  const checkReply = async (chatId: string, id: string) => {
    const now = await getQuotedNow(chatId, id);
    if (!now || chatIdRef.current !== chatId) return;
    if (now === 'gone') dropGoneReply(id);
    else setReplyingTo((r) => (r && r.id === id ? { ...r, content: now.content } : r));
  };
  // Deleted while the connection was down: the refresh brings its tombstone,
  // and the reply in the composer goes with it (final re-audit 12-18 #5).
  const replyingToId = replyingTo?.id;
  useEffect(() => {
    if (replyingToId && replyGone(replyingToId, messages)) dropGoneReply(replyingToId);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- helpers read refs only
  }, [messages, replyingToId]);

  const handleEraseMessage = async () => {
    if (!eraseTarget) return;
    setErasing(true);
    setEraseError('');
    const { error } = eraseTarget.file_path
      ? await deleteMessageForEveryone(eraseTarget.id, eraseTarget.file_path)
      : await deleteMessageForEveryone(eraseTarget.id);
    setErasing(false);
    if (error) {
      setEraseError(t('Could not delete the message. Try again.'));
      return;
    }
    markErased(eraseTarget.id);
    if (replyingTo?.id === eraseTarget.id) setReplyingTo(null);
    setEraseTarget(null);
    haptic.tap();
  };

  const toggleMuted = async (next: boolean) => {
    setMuted(next);
    const { error } = await setChatMuted(chat.id, next);
    if (error) {
      setMuted(!next);
      showAppToast(t('Could not save. Try again.'), 'error');
      return;
    }
    showAppToast(next ? t('Chat muted') : t('Chat unmuted'), 'success');
  };

  /** UX audit B-6: "Read by 4 of 5" for one of my messages. */
  const readCount = (message: Message) => {
    const r = readersOf(message.created_at, otherParticipants);
    return { count: r.read.length, total: r.read.length + r.delivered.length + r.waiting.length };
  };

  const statusFor = (message: Message): ReceiptStatus =>
    message.id.startsWith('temp-') ? 'sending' : receiptFor(message.created_at, otherParticipants);

  const loadParticipants = async () => {
    const id = chat.id;
    const { data: participants } = await getChatParticipants(id);
    if (chatIdRef.current !== id) return;
    if (participants && user) {
      const otherParticipants = participants.filter(p => p.user_id !== user.id);
      setMuted(!!participants.find(p => p.user_id === user.id)?.muted);
      setChatParticipants(
        otherParticipants.map(p => ({
          id: p.user_id,
          name: personName((p.profile as any))
        }))
      );
      
      // Only once getChat confirmed the type: a band chat opened from a push or a
      // notification arrives as "direct" and must not take a member's name.
      if (typeResolvedRef.current && chatTypeRef.current === 'direct' && otherParticipants.length > 0) {
        const otherProfile = (otherParticipants[0] as any)?.profile;
        const otherName = personName(otherProfile, '');
        if (otherName) {
          setChatName(otherName);
          const initials = otherName.split(' ').filter(Boolean).map((w: string) => w[0]).join('').slice(0, 2).toUpperCase();
          if (initials) setChatInitials(initials);
        }
        if (otherProfile?.avatar_url) {
          setChatAvatarUrl(otherProfile.avatar_url);
        }
      }
      
      setOtherParticipants(otherParticipants);
    }
  };

  useEffect(() => {
    const id = chat.id;
    chatIdRef.current = id;
    const live = () => chatIdRef.current === id;
    // Nothing from the previous chat stays: reply, event, permissions. Its
    // draft is kept for it, and this chat's own draft comes back (226).
    const prevKey = draftKeyRef.current;
    const nextKey = formDraftKey('chat', user?.id, id);
    if (prevKey !== nextKey) {
      if (draftRef.current.trim()) writeFormDraft(prevKey, draftRef.current);
      else clearFormDraft(prevKey);
    }
    const restored = readFormDraft<string>(nextKey)?.value ?? '';
    draftKeyRef.current = nextKey;
    draftRef.current = restored;
    setDraftKey(nextKey);
    const propName = chat.name && chat.name !== 'New Chat' ? chat.name : '';
    setChatName(propName);
    setChatInitials(
      (propName ? propName.split(' ').filter(Boolean).map((w: string) => w[0]).join('').slice(0, 2).toUpperCase() : '') ||
        (chat.initials && chat.initials !== 'NC' ? chat.initials : '')
    );
    setChatAvatarUrl(chat.avatarUrl);
    setMessages([]);
    setHasOlder(false);
    setLoadingOlder(false);
    setLoadError(false);
    setNewMessage(restored);
    if (!restored) clearFormDraft(replyKeyOf(id));
    // Its words wait for the server: the message may be deleted for everyone by now.
    const keptReply = readFormDraft<Message>(replyKeyOf(id))?.value;
    setReplyingTo(keptReply ? { ...keptReply, content: '' } : null);
    if (keptReply) {
      replyingToRef.current = { ...keptReply, content: '' };
      void checkReply(id, keptReply.id);
    }
    setShowMentionSuggestions(false);
    setMentionQuery('');
    setSendError('');
    setDeleteError('');
    setShowDeleteConfirm(false);
    setEventContext(null);
    setCanText(true);
    setRestrictionReason('');
    setBandAdminIds(new Set());
    setBandMates([]);
    setOtherParticipants([]);
    setChatParticipants([]);
    setChatType(chat.type);
    chatTypeRef.current = chat.type;
    typeResolvedRef.current = false;
    lastIdRef.current = null;
    nearBottomRef.current = true;
    gapRef.current = 0;
    lastTopRef.current = 0;
    loadedChatRef.current = null;
    setViewerFile(null);
    setFileNotice(null);
    setFileError(null);
    setLinkMode(false);
    setHighlightId(null);
    setNotReached(false);
    highlightRef.current = null;
    // A search result's message waits only for its own chat.
    if (focusPendingRef.current && focusPendingRef.current.id !== focusMessage?.id) focusPendingRef.current = null;
    loadMessages();
    loadParticipants();
    // Read only while somebody sees it: the sender must not see read ticks for a chat left open.
    const reading = watchChatRead(chat.id, () => inView(scrollRef.current), () => {
      void markChatNotificationsAsRead(id);
      void markChatAsRead(id);
    });

    const uid = user?.id;
    const apply = (p: ChatPermission) => {
      if (!live()) return;
      setCanText(p.permitted);
      setRestrictionReason(p.reason ? t(p.reason, p.name ? { name: p.name } : undefined) : '');
    };
    // Online, the server's answer wins and is kept for next time. No answer
    // (offline): the last one kept for this chat and account, or open; the
    // server still decides when the message goes out (main, #291 r4).
    const answered = (p: ChatPermission) => {
      apply(p);
      void saveChatPermission(uid, id, p);
    };
    const unanswered = async () => {
      const cached = await readChatPermission(uid, id);
      if (!live()) return;
      apply(offlinePermission(cached));
    };
    const checkPermission = async (fullChat: FullChat) => {
      // Business rule check: members can only text admins or band/event they're in
      if (user) {
        let permitted = true;
        let reason = '';
        let named: string | undefined;
        // A lookup that failed is no answer (offline), never a no.
        let unknown = false;

        if (fullChat.type === 'direct') {
          const other = fullChat.participants.find(p => p.user_id !== user.id);
          if (other) {
            const { data: sharedMemberships, error: sharedError } = await supabase
              .from('band_members')
              .select('band_id, role, user_id')
              .in('user_id', [user.id, other.user_id])
              .or(ACTIVE_MEMBER);
            if (sharedError) unknown = true;

            const userBands = new Map<string, string>();
            const otherBands = new Map<string, string>();
            (sharedMemberships || []).forEach((m: any) => {
              if (m.user_id === user.id) userBands.set(m.band_id, m.role);
              if (m.user_id === other.user_id) otherBands.set(m.band_id, m.role);
            });

            let hasAdmin = false;
            for (const [bId, userRole] of userBands.entries()) {
              const otherRole = otherBands.get(bId);
              if (otherRole && (userRole === 'admin' || otherRole === 'admin')) {
                hasAdmin = true;
                break;
              }
            }

            if (!hasAdmin) {
              permitted = false;
              // In my bands, and they are in none of them: they left (or
              // were removed), which is not about admins (walk I3).
              if (userBands.size > 0 && ![...userBands.keys()].some((b) => otherBands.has(b))) {
                reason = '{name} is no longer in the band.';
                named = personName(other.profile as any, t('Former member'));
              } else {
                reason = 'Direct messaging is only available with band admins.';
              }
            }
          }
        } else if (fullChat.type === 'band' && fullChat.band_id) {
          const { data: bm, error: bmError } = await supabase
            .from('band_members')
            .select('id')
            .eq('band_id', fullChat.band_id)
            .eq('user_id', user.id)
            .or(ACTIVE_MEMBER)
            .maybeSingle();
          if (bmError) unknown = true;

          if (!bm) {
            permitted = false;
            reason = 'You can only message in bands you are an active member of.';
          }
        } else if (fullChat.type === 'event' && fullChat.event_id) {
          let hasAccess = false;
          if (fullChat.band_id) {
            const { data: bm, error: bmError } = await supabase
              .from('band_members')
              .select('role')
              .eq('band_id', fullChat.band_id)
              .eq('user_id', user.id)
              .or(ACTIVE_MEMBER)
              .maybeSingle();
            if (bmError) unknown = true;
            if (bm?.role === 'admin') hasAccess = true;
          }
          if (!hasAccess) {
            const { data: em, error: emError } = await supabase
              .from('event_members')
              .select('id, status')
              .eq('event_id', fullChat.event_id)
              .eq('user_id', user.id)
              .maybeSingle();
            if (emError) unknown = true;
            if (em && !isOffTheGig(em.status)) hasAccess = true;
          }
          if (!hasAccess) {
            permitted = false;
            reason = 'You can only message in events you are participating in.';
          }
        }

        if (!live()) return;
        // A yes found is a yes; a no is only a no when every lookup answered.
        if (permitted || !unknown) answered(named ? { permitted, reason, name: named } : { permitted, reason });
        else await unanswered();
      }
    };
    // The channel joined again (reconnect, app back from the background):
    // ask again, a band or gig may have dropped this account meanwhile
    // (Claude #291 r5).
    const notFound = async () => {
      // Off the list either way. Its event isn't there for me either: nothing to
      // show, so it closes. The answer is the same for an event deleted and one
      // I can't see any more (left the band, a private quote again): the words
      // say neither.
      const eventId = openEventIdRef.current;
      const ev = eventId ? await supabase.from('events').select('id').eq('id', eventId).maybeSingle() : null;
      if (!live()) return;
      chatsGone({ chatIds: [id] });
      if (ev && !ev.error && !ev.data) closeGoneRef.current(false);
      else answered({ permitted: false, reason: 'You no longer have access to this chat.' });
    };
    const recheck = async () => {
      const { data: again, error: againError } = await getChat(id);
      if (!live()) return;
      if (!again && (againError as { code?: string } | null)?.code === 'PGRST116') {
        await notFound();
        return;
      }
      if (again) await checkPermission(again);
    };

    // Fetch full chat record to ensure real title and avatar
    (async () => {
      const { data: fullChat, error: chatError } = await getChat(chat.id);
      if (!live()) return;
      // Not found for this user (left the band, dropped from the gig, another
      // account's push): say so instead of a composer that can't send.
      if (!fullChat && (chatError as { code?: string } | null)?.code === 'PGRST116') {
        await notFound();
        return;
      }
      if (!fullChat) {
        await unanswered();
        return;
      }
      if (fullChat) {
        const kind = normalizeChatType(fullChat.type);
        if (kind) {
          chatTypeRef.current = kind;
          setChatType(kind);
        }
        typeResolvedRef.current = true;
        if (fullChat.type === 'direct') {
          const others = fullChat.participants.filter(p => p.user_id !== user?.id);
          const other = others[0];
          // The same rule as the chat list (#282 round 8): "Former member"
          // only when no other account is there at all, not a participant,
          // not the creator, not the last sender.
          const name = directChatName({
            others,
            storedName: fullChat.name,
            fallback: '',
            former: t('Former member'),
            me: user?.id,
            otherIds: [(fullChat as any).created_by, fullChat.last_message?.sender_id],
          });
          if (!other) setChatAvatarUrl(undefined);
          if (name) {
            setChatName(name);
            const initials = name.split(' ').filter(Boolean).map((w: string) => w[0]).join('').slice(0, 2).toUpperCase();
            if (initials) setChatInitials(initials);
          }
          if (other?.profile?.avatar_url) {
            setChatAvatarUrl(other.profile.avatar_url);
          }
        } else if (fullChat.type === 'band' || fullChat.type === 'event') {
          if (fullChat.type === 'band' && fullChat.band_id) {
            const { data: bData } = await supabase
              .from('bands')
              .select('name, logo_url')
              .eq('id', fullChat.band_id)
              .maybeSingle();
            if (!live()) return;
            const bName = bData?.name || fullChat.name;
            if (bName && bName !== 'New Chat') {
              setChatName(bName);
              const initials = bName.split(' ').filter(Boolean).map((w: string) => w[0]).join('').slice(0, 2).toUpperCase();
              if (initials) setChatInitials(initials);
            }
            if (bData?.logo_url || (fullChat as any).logo_url || (fullChat as any).avatar_url) {
              setChatAvatarUrl(bData?.logo_url || (fullChat as any).logo_url || (fullChat as any).avatar_url);
            }
          } else if (fullChat.name && fullChat.name !== 'New Chat') {
            setChatName(fullChat.name);
            const initials = fullChat.name.split(' ').filter(Boolean).map((w: string) => w[0]).join('').slice(0, 2).toUpperCase();
            if (initials) setChatInitials(initials);
            if ((fullChat as any).logo_url || (fullChat as any).avatar_url) {
              setChatAvatarUrl((fullChat as any).logo_url || (fullChat as any).avatar_url);
            }
          }
        }

        if (fullChat.type === 'event' && fullChat.event_id) {
          const { data: ev } = await supabase.from('events').select(CHAT_EVENT_COLUMNS).eq('id', fullChat.event_id).maybeSingle();
          if (!live()) return;
          if (ev) setEventContext(chatEventContext(ev as Parameters<typeof chatEventContext>[0]));
        }

        // One lookup per chat (not per message) for the band's admins.
        if ((fullChat.type === 'band' || fullChat.type === 'event') && fullChat.band_id) {
          const { data: admins } = await supabase
            .from('band_members')
            .select('user_id')
            .eq('band_id', fullChat.band_id)
            .eq('role', 'admin')
            .or(ACTIVE_MEMBER);
          if (!live()) return;
          setBandAdminIds(new Set((admins || []).map((a: { user_id: string }) => a.user_id)));
        }

        if (fullChat.type === 'band' && fullChat.band_id) {
          const { data: mates } = await getBandMembersForChat(fullChat.band_id);
          if (!live()) return;
          setBandMates((mates || []).map((m) => ({ id: m.id, name: personName(m) })));
        }

        await checkPermission(fullChat);
      }
    })();
    
    // Realtime first: the latest page is fetched again only when the channel
    // (re)joins, when the app comes back, or slowly while the channel is down
    // (src/lib/chatSync.ts). Never on a fast timer: that was most of our egress.
    const refreshLatest = async () => {
      // On screen now: anything else in the list when the page lands came by
      // Realtime meanwhile and is kept (Codex review #291 r3).
      const known = new Set(messagesRef.current.map((m) => m.id));
      const { data } = await getMessages(chat.id, { limit: CHAT_PAGE_SIZE });
      if (!live()) return;
      if (data) {
        setLoadError(false);
        freshChatRef.current = id;
        setSavedAt(null);
        if (known.size && data.some((m) => !known.has(m.id) && m.sender_id !== user?.id)) reading.arrived();
        // More than a page arrived meanwhile: fetch forward from the newest
        // message on screen so no block of history goes missing (07 #7).
        const caught = await catchUpPage(messagesRef.current, data, async (after) =>
          (await getMessages(id, { limit: CHAT_PAGE_SIZE, after })).data,
        );
        if (!live()) return;
        if (caught.complete) {
          setMessages(prev => mergeLatestPage(prev, caught.page, known));
        } else {
          // Too far behind: the latest page, and "Load earlier" from there.
          setMessages(prev => restartFromLatest(prev, data, known));
          setHasOlder(true);
        }
      }
      loadParticipants();
      // The server answered: bubbles that waited for the network go now
      // (the 'online' event alone misses a connection that came back quietly).
      if (data) void flushRef.current();
      if (data && replyingToRef.current) void checkReply(id, replyingToRef.current.id);
    };
    const sync = createChatSync(refreshLatest);
    let joinedOnce = false;
    const offResume = onAppResume(() => sync.catchUp());

    const unsubscribe = subscribeToChat(chat.id, (message) => {
      if (!live()) return;
      setMessages(prev => appendIncoming(prev, message));
      reading.arrived();
    }, {
      onDeleted: (id) => {
        if (!live()) return;
        markErased(id);
        // Final audit 12-18 #18: a reply to it in the composer goes too (as
        // when you delete your own), so the deleted words don't come back.
        dropGoneReply(id);
      },
      onStatus: (status) => {
        sync.onStatus(status);
        if (status !== 'SUBSCRIBED') return;
        if (joinedOnce) void recheck();
        joinedOnce = true;
        // Connected again: what waits in the outbox goes now (Claude #291 r5),
        // also when 'online' never fired (the connection came back quietly).
        void flushRef.current();
      },
    });

    const unsubscribeReceipts = subscribeToReceipts((changedChatId) => {
      if (changedChatId === chat.id) loadParticipants();
    });

    return () => {
      reading.stop();
      sync.stop();
      offResume();
      unsubscribe();
      unsubscribeReceipts();
    };
  }, [chat.id, user?.id]);

  // Scroll to the bottom only when a message arrives at the bottom and the reader
  // is already there (or sent it), never because the poll refreshed the list.
  useEffect(() => {
    // Not on screen yet (Realtime can answer before the first read is done): nothing to scroll, and the
    // chat would open in the middle of its history. It runs again when the messages are drawn.
    if (loading) return;
    const last = messages[messages.length - 1];
    const lastId = last?.id ?? null;
    if (lastId === lastIdRef.current) return;
    const firstLoad = lastIdRef.current === null;
    lastIdRef.current = lastId;
    if (!last) return;
    // Opened at a search result (#227): that message, not the end.
    if (firstLoad && (focusPendingRef.current || highlightRef.current)) return;
    const mine = last.sender_id === user?.id || last.id.startsWith('temp-');
    // Writing here now (not on another device): nobody is taken away to the message looked for before.
    if (last.id.startsWith('temp-') && !firstLoad && notReached) {
      focusPendingRef.current = null;
      setNotReached(false);
    }
    if (firstLoad || mine || nearBottomRef.current) {
      nearBottomRef.current = true;
      gapRef.current = 0;
      messagesEndRef.current?.scrollIntoView({ behavior: firstLoad ? 'auto' : 'smooth' });
    }
  }, [messages, loading, user?.id]);

  // The room for the messages changes (a fold, the keyboard, the panes settling), or the messages
  // themselves (the app's font arriving, a line above them): someone at the newest message stays there
  // (12-25: on the Duo laptop a chat opened with its last one hidden).
  const listShown = !loading && messages.length > 0;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const seen = new ResizeObserver(() => {
      if (!nearBottomRef.current || scrollToIdRef.current || (focusPendingRef.current && !notReachedRef.current)) return;
      el.scrollTop = el.scrollHeight - el.clientHeight - gapRef.current;
      lastTopRef.current = el.scrollTop;
    });
    seen.observe(el);
    if (listShown && el.firstElementChild) seen.observe(el.firstElementChild);
    return () => seen.disconnect();
  }, [listShown]);

  // The message found (#227) in the middle of the screen.
  useLayoutEffect(() => {
    const id = scrollToIdRef.current;
    if (!id) return;
    const el = scrollRef.current?.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(id)}"]`);
    if (!el) return;
    scrollToIdRef.current = null;
    prependAnchorRef.current = null;
    el.scrollIntoView({ block: 'center', behavior: 'auto' });
    nearBottomRef.current = false;
  }, [messages, highlightId, jumpCount]);
  // The highlight fades after a moment.
  useEffect(() => {
    if (!highlightId) return;
    const timer = window.setTimeout(() => {
      setHighlightId(null);
      highlightRef.current = null;
    }, 8000);
    return () => window.clearTimeout(timer);
  }, [highlightId]);
  // Another search result in the chat already open (two panes): go there.
  const focusKey = focusMessage ? `${focusMessage.id}|${focusMessage.at ?? ''}` : '';
  const firstFocusKey = useRef(focusKey);
  useEffect(() => {
    if (!focusMessage || focusKey === firstFocusKey.current) return;
    firstFocusKey.current = '';
    focusPendingRef.current = { id: focusMessage.id, createdAt: focusMessage.createdAt };
    setNotReached(false);
    if (loadedChatRef.current === chat.id) void jumpToFocus(chat.id, messagesRef.current, savedAt === null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one jump per tap on a result
  }, [focusKey]);

  // Older messages go above: keep the ones on screen where they were.
  useLayoutEffect(() => {
    const anchor = prependAnchorRef.current;
    const el = scrollRef.current;
    if (!anchor || !el) return;
    prependAnchorRef.current = null;
    el.scrollTop = anchor.top + (el.scrollHeight - anchor.height);
  }, [messages]);

  // This account's messages for this chat still on the device (outbox):
  // waiting ones and "Not sent" ones, as bubbles after the history.
  // `outbox` is listChatOutbox's answer (the store is async), read first.
  const withOutbox = (list: Message[], outbox: ChatOutboxItem[], chatId: string): Message[] => {
    const uid = user?.id;
    if (!uid) return list;
    // Only this account's rows stand for its outbox items (Claude #291 r5).
    const mine = (m: Message) => !!m.sender_id && m.sender_id.toLowerCase() === uid.toLowerCase();
    const onScreen = new Set(list.filter(mine).map((m) => m.client_id).filter(Boolean) as string[]);
    const bubbles: Message[] = [];
    for (const o of outbox) {
      if (o.chatId !== chatId) continue;
      // Saved already (a reply that was lost): nothing waits any more.
      if (onScreen.has(o.clientId)) {
        if (list.some((m) => mine(m) && m.client_id === o.clientId && !m.id.startsWith('temp-'))) void dropChatOutbox(uid, o.clientId);
        continue;
      }
      bubbles.push({
        id: `temp-${o.clientId}`,
        client_id: o.clientId,
        chat_id: o.chatId,
        sender_id: uid,
        content: o.body,
        message_type: o.file ? 'file' : 'text',
        ...(o.file ? { file_path: null, file_name: o.file.name, file_size: o.file.size, file_mime: o.file.mime } : {}),
        edited: false,
        deleted: false,
        created_at: o.createdAt,
        reply_to_id: o.replyToId ?? undefined,
        failed: true,
        queued: o.refused === undefined,
        fail_reason: o.refused || undefined,
        sender: { id: uid, full_name: t('You') },
      });
    }
    return bubbles.length ? [...list, ...bubbles] : list;
  };

  const loadMessages = async () => {
    const id = chat.id;
    setLoading(true);
    const known = new Set(messagesRef.current.map((m) => m.id));
    const { data, error } = await getMessages(id, { limit: CHAT_PAGE_SIZE });
    const outbox = await listChatOutbox(user?.id);
    const kept = !data && freshChatRef.current !== id && readUnanswered(error) ? await readCopy<Message[]>(`chat:${id}`, null) : null;
    if (kept && user?.id) await blockedIdsHere(user.id);
    if (chatIdRef.current !== id) return;
    if (data) freshChatRef.current = id;
    setSavedAt(kept?.savedAt ?? null);
    // What was written, or came in, while the page was on its way stays: a message
    // sent as soon as the chat opened was saved, and gone from the screen.
    if (data ?? kept) setMessages(prev => withOutbox(restartFromLatest(prev, data ?? kept!.value, known), outbox, id));
    else setMessages(prev => withOutbox(prev, outbox, id));
    // Opened online: what waited goes now.
    if (data) void flushRef.current();
    setLoadError(!data && !kept);
    setHasOlder((data?.length ?? 0) >= CHAT_PAGE_SIZE);
    setLoading(false);
    loadedChatRef.current = id;
    if (focusPendingRef.current) void jumpToFocus(id, data ?? kept?.value ?? messagesRef.current.filter((m) => m.chat_id === id), !!data);
  };

  // Not twice: with a message not reached, its own line reads again.
  useBackOnline(loadMessages, (savedAt !== null && !notReached) || (loadError && messages.length === 0));
  // The last page as it is on screen: what this chat opens with when there is no signal.
  useEffect(() => {
    if (loading || freshChatRef.current !== chat.id) return;
    void keepCopy(`chat:${chat.id}`, null, messages.filter((m) => !m.id.startsWith('temp-') && m.chat_id === chat.id).slice(-CHAT_PAGE_SIZE));
  }, [messages, loading, chat.id]);

  const loadMessagesRef = useRef(loadMessages);
  loadMessagesRef.current = loadMessages;

  // A search result (feedback 12-20 #227): the chat opens AT that message,
  // older pages loaded as needed (up to 40 pages back), highlighted; never at
  // the end. A message no longer there (deleted, cleared): the end, as before.
  // `answered`: `onScreen` is what the server has now. Only then a message that
  // isn't there is gone; otherwise it waits (notReached).
  const jumpToFocus = async (chatId: string, onScreen: Message[], answered: boolean) => {
    const target = focusPendingRef.current;
    if (!target) return;
    const want = target.createdAt ? new Date(target.createdAt).getTime() : NaN;
    let reached = answered;
    let found = onScreen.some((m) => m.id === target.id);
    let older: Message[] = [];
    let more = onScreen.filter((m) => !m.id.startsWith('temp-')).length >= CHAT_PAGE_SIZE;
    let oldest = onScreen.find((m) => !m.id.startsWith('temp-'))?.created_at;
    for (let page = 0; !found && more && oldest && page < 40; page++) {
      // Newer than what is on screen and not there: it is gone.
      if (!Number.isNaN(want) && want >= new Date(oldest).getTime()) break;
      if (page === 0) setLoadingOlder(true);
      const { data } = await getMessages(chatId, { limit: CHAT_PAGE_SIZE, before: oldest });
      if (chatIdRef.current !== chatId) return;
      if (!data) {
        reached = false;
        break;
      }
      older = [...data, ...older];
      more = data.length >= CHAT_PAGE_SIZE;
      oldest = data[0]?.created_at;
      found = data.some((m) => m.id === target.id);
    }
    if (chatIdRef.current !== chatId) return;
    setLoadingOlder(false);
    // Only this request: a newer tap has replaced it meanwhile.
    if (focusPendingRef.current !== target) return;
    const waits = !found && !reached;
    if (!waits) focusPendingRef.current = null;
    setNotReached(waits);
    if (older.length) {
      setMessages((prev) => prependOlder(prev, older));
      setHasOlder(more);
    }
    if (found) {
      highlightRef.current = target.id;
      scrollToIdRef.current = target.id;
      setHighlightId(target.id);
      setJumpCount((n) => n + 1);
    } else if (waits && oldest && want < new Date(oldest).getTime()) {
      // Older than all that is here: the first of it is the nearest.
      nearBottomRef.current = false;
      requestAnimationFrame(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; });
    } else {
      requestAnimationFrame(() => messagesEndRef.current?.scrollIntoView({ behavior: 'auto' }));
    }
  };

  const loadOlder = async () => {
    const oldest = messages.find(m => !m.id.startsWith('temp-'));
    if (!oldest || loadingOlder) return;
    const id = chat.id;
    setLoadingOlder(true);
    const { data } = await getMessages(id, { limit: CHAT_PAGE_SIZE, before: oldest.created_at });
    if (chatIdRef.current !== id) return;
    setLoadingOlder(false);
    if (!data) return;
    setHasOlder(data.length >= CHAT_PAGE_SIZE);
    const el = scrollRef.current;
    if (el) prependAnchorRef.current = { height: el.scrollHeight, top: el.scrollTop };
    setMessages(prev => prependOlder(prev, data));
  };

  // Sends a bubble already on screen (new, Try again, or one that waited for
  // the network: `fromQueue`). Says how it went.
  // The server said this account may not write here (a rule, or 42501): the
  // composer locks with the reason, kept for offline too (Claude #291 r5).
  const lockChat = (chatId: string, reason: string) => {
    const p: ChatPermission = { permitted: false, reason: reason || 'You no longer have access to this chat.' };
    void saveChatPermission(user?.id, chatId, p);
    if (chatIdRef.current !== chatId) return;
    setCanText(false);
    setRestrictionReason(t(p.reason));
  };

  const deliver = async (pending: Message, opts: { fromQueue?: boolean } = {}): Promise<SendOutcome> => {
    const sentFrom = pending.chat_id;
    const author = pending.sender_id;
    setSendError('');
    // Kept on this device (the outbox) before the first try, until saved
    // (Claude #291 CR6 M4): a send that hangs, then the app closed, loses
    // nothing; the next flush sends it with the same client id.
    const keep = (refusedReason?: string) =>
      pending.client_id && author
        ? putChatOutbox(author, {
            chatId: sentFrom,
            clientId: pending.client_id,
            body: pending.content,
            createdAt: pending.created_at,
            replyToId: pending.reply_to_id ?? null,
            refused: refusedReason,
          })
        : Promise.resolve(false);
    // Storage full or blocked (Codex #291 r7 B6): nothing waits on this
    // device, so the chat never says "Waiting for connection" for it.
    const notSaved = t('Couldn’t save this message offline: it hasn’t been sent.');
    const unsaved = () => {
      setSendError(notSaved);
      if (!opts.fromQueue && sendingIn(sentFrom) <= 1 && canTextRef.current && !draftRef.current.trim() && !replyingToRef.current) {
        // The text goes back into the composer, nothing is lost.
        setMessages(prev => prev.filter(m => m.id !== pending.id));
        setNewMessage(pending.content);
        returnTo(sentFrom, pending);
      } else {
        setMessages(prev => markSendFailed(prev, pending.id, { reason: notSaved }));
      }
    };
    // Another chat is on screen and nothing could be kept on the device
    // (Claude review #291 round 8, finding 2): the message is held in
    // memory as "Not sent" for its chat, and a toast says so.
    const strand = (reason?: string) => {
      if (!author) return;
      holdUnsavedChatMessage(author, {
        chatId: sentFrom,
        clientId: pending.client_id ?? newClientId(),
        body: pending.content,
        createdAt: pending.created_at,
        replyToId: pending.reply_to_id ?? null,
        refused: reason || notSaved,
      });
      showAppToast(t('Message not saved on this device: {text}', { text: firstWords(pending.content) }), 'error');
    };
    try {
      const kept = await keep();
      // Only as the account that wrote it (Claude #291 r5): another account
      // signed in meanwhile, or no answer, and it waits in the writer's outbox.
      if (!(await isSignedInAs(author))) {
        if (chatIdRef.current === sentFrom) {
          if (!kept) {
            unsaved();
            return 'failed';
          }
          setMessages(prev => markSendFailed(prev, pending.id, { queued: true }));
          if (typeof navigator !== 'undefined' && !navigator.onLine) setSendError(t('No connection. It’s sent when you’re back online.'));
        } else if (!kept) {
          strand();
          return 'failed';
        }
        return 'queued';
      }
      // Its bubble says "sent" as soon as the server has it: telling the others takes a moment more.
      const settle = (data: Message) => {
        if (chatIdRef.current !== sentFrom) return;
        setMessages(prev => {
          if (!prev.some(m => m.id === pending.id)) return prev;
          // Realtime may have brought it first (a database without client_id:
          // nothing matched the bubble): one row, never two.
          if (prev.some(m => m.id === data.id)) return prev.filter(m => m.id !== pending.id);
          // Keep the quote on screen if the saved row came back without it:
          // the bubble's quote as it is now, never the words as they were
          // when it was sent (deleted meanwhile, final re-audit 12-18 #5).
          const quote = prev.find(m => m.id === pending.id)?.reply_to ?? pending.reply_to;
          const saved = data.reply_to_id && !data.reply_to?.content && quote ? { ...data, reply_to: quote } : data;
          const settled = prev.map(m => m.id === pending.id ? saved : m);
          return saved.reply_to_id && replyGone(saved.reply_to_id, prev) ? markMessageErased(settled, saved.reply_to_id) : settled;
        });
      };
      const { data, error } = await sendMessage(sentFrom, pending.content, 'text', pending.reply_to_id, pending.client_id ?? undefined, author, { onSaved: settle });
      // Someone else signed in between the check above and the send: it was
      // not sent; it waits in its writer's outbox.
      if (error instanceof ChatSenderChangedError) {
        if (chatIdRef.current === sentFrom) {
          if (!kept) {
            unsaved();
            return 'failed';
          }
          setMessages(prev => markSendFailed(prev, pending.id, { queued: true }));
        } else if (!kept) {
          strand();
          return 'failed';
        }
        return 'queued';
      }
      if (isDenied(error)) lockChat(sentFrom, chatErrorMessage(error, ''));
      if (!error && data) void dropChatOutbox(author, pending.client_id);
      // Another chat is on screen now: its composer is not this one. A
      // refusal is kept as "Not sent"; anything else keeps waiting.
      if (chatIdRef.current !== sentFrom) {
        if (error && isRefusal(error)) {
          const reason = chatErrorMessage(error, '');
          if (!(await keep(reason))) strand(reason);
        } else if (error && !kept) {
          strand();
        }
        return error ? 'failed' : 'sent';
      }

      let outcome: SendOutcome = 'sent';
      if (error) {
        const offline = (typeof navigator !== 'undefined' && !navigator.onLine) || isOfflineError(error) || isNoAnswer(error);
        const refused = chatErrorMessage(error, '');
        if (offline && !kept) {
          outcome = 'failed';
          unsaved();
        } else if (offline) {
          // No connection: the bubble waits, kept on this device (chatOutbox:
          // closing the chat or the app loses nothing), and goes out by itself
          // when the network is back, with the same client id (main, #291 r4).
          outcome = 'queued';
          setSendError(t('No connection. It’s sent when you’re back online.'));
          setMessages(prev => markSendFailed(prev, pending.id, { queued: true }));
        } else if (kept && sendingIn(sentFrom) > 1 && !isRefusal(error)) {
          // A hiccup with others written after it: it waits, and so do they, for the outbox to send them in order.
          outcome = 'queued';
          setMessages(prev => markSendFailed(prev, pending.id, { queued: true }));
        } else if (opts.fromQueue) {
          // A bubble already on screen (Try again) and the server said no, or
          // a hiccup: "Not sent" with the reason; the text stays, kept too.
          outcome = 'failed';
          await keep(refused);
          setSendError(refused || t('Message not sent. Try again.'));
          setMessages(prev => markSendFailed(prev, pending.id, { reason: refused }));
        } else {
        outcome = 'failed';
        setSendError(refused || t('Message not sent. Try again.'));
        // A refusal (the composer may be locked by it) stays in the "Not
        // sent" list with its reason, never in a hidden composer (Codex #291
        // r7 B7). A hiccup with the composer on screen and empty: back there.
        // Never once the chat was closed (Codex 11-22): there is no composer,
        // so it is kept as "Not sent" below, not dropped.
        if (mountedRef.current && sendingIn(sentFrom) <= 1 && (!isRefusal(error) || (error as { words?: boolean }).words) && canTextRef.current && !draftRef.current.trim() && !replyingToRef.current) {
          // Nothing new typed: the text goes back into the composer.
          setMessages(prev => prev.filter(m => m.id !== pending.id));
          setNewMessage(pending.content);
          // Sent again as it is: same client id (the first insert may have
          // landed before the error), so the server keeps one copy.
          returnTo(sentFrom, pending);
          void dropChatOutbox(author, pending.client_id);
        } else {
          // A refusal, or a new draft is in the composer (never overwritten,
          // 07 #5): a "Not sent" bubble with Try again (kept). The same when
          // the chat was closed meanwhile: "Not sent" when it is opened
          // again, never sent again by itself; with nothing kept on the
          // device and no bubble left, held in memory with a toast.
          const saved = await keep(refused);
          if (!saved && !mountedRef.current) strand(refused);
          setMessages(prev => markSendFailed(prev, pending.id, { reason: refused }));
        }
        }
      } else if (data) {
        settle(data);
      }

      return outcome;
    } catch (e) {
      // Nothing else is expected to end here: the bubble says so, with Try again, never "sending" for good.
      console.warn('[chat] send', e);
      const reason = t('Message not sent. Try again.');
      if (chatIdRef.current === sentFrom) setMessages(prev => markSendFailed(prev, pending.id, { reason }));
      return 'failed';
    }
  };

  // One at a time, in the order they were written: the composer is free at once, and a message
  // written while the one before is still going waits its turn (kept on this device meanwhile).
  const sendsWaiting = useRef(0);
  const send = (pending: Message, opts: { fromQueue?: boolean } = {}) => {
    // A send from the screen: an outbox flush waits for it (Claude #291 r5).
    const release = beginChatSend();
    sendsWaiting.current += 1;
    chatSending.set(pending.chat_id, sendingIn(pending.chat_id) + 1);
    setSending(true);
    const { chat_id: chatId, client_id: clientId, sender_id: author } = pending;
    const before = chatSends.get(chatId);
    const keep = () => putChatOutbox(author, { chatId, clientId: clientId ?? '', body: pending.content, createdAt: pending.created_at, replyToId: pending.reply_to_id ?? null });
    const inTurn = !opts.fromQueue && !!clientId && !!author;
    const kept = before && inTurn ? keep() : null;
    let behind = !!before;
    const turn = async (): Promise<SendOutcome> => {
      const last = await before;
      const onDevice = !!(await kept);
      if (onDevice) {
        const mine = (await listChatOutbox(author)).find((x) => x.clientId === clientId);
        // Deleted while it waited (the chat was closed and opened again), or gone out with the outbox.
        if (!mine || mine.refused !== undefined) return last ?? 'sent';
      }
      // One written before it still waits for the network: this one after it, never ahead.
      if (inTurn && (last === 'queued' || (await chatWaitsAhead(author, { chatId, clientId: clientId!, createdAt: pending.created_at }))) && (onDevice || (await keep()))) {
        behind = true;
        if (chatIdRef.current === chatId) setMessages(prev => markSendFailed(prev, pending.id, { queued: true }));
        return 'queued';
      }
      return deliver(pending, opts);
    };
    const done = turn().finally(() => {
      release();
      sendsWaiting.current -= 1;
      if (sendingIn(chatId) > 1) chatSending.set(chatId, sendingIn(chatId) - 1);
      else chatSending.delete(chatId);
      if (sendsWaiting.current === 0) setSending(false);
    });
    const mine = done.catch((): SendOutcome => 'failed');
    chatSends.set(chatId, mine);
    void mine.then((outcome) => {
      if (chatSends.get(chatId) !== mine) return;
      chatSends.delete(chatId);
      // Several wait, with the network there: the outbox sends them, in order.
      if (behind && outcome === 'queued' && author && navigator.onLine) void flushChatOutbox(author);
    });
    return done;
  };

  // Back online (or the chat opened): what waits in this account's outbox
  // goes out, oldest first (chatOutbox, one flush at a time on the device;
  // useChatOutboxFlush does the same with the chat closed). The result comes
  // back as an event, also from that hook: saved bubbles become the message,
  // refused ones "Not sent" with the reason.
  const flushQueued = async () => {
    if (!user?.id) return;
    await flushChatOutbox(user.id);
  };
  const flushRef = useRef(flushQueued);
  flushRef.current = flushQueued;
  useEffect(() => {
    const onOnline = () => {
      void flushRef.current();
      if (replyingToRef.current) void checkReply(chatIdRef.current, replyingToRef.current.id);
    };
    const onResult = (e: Event) => {
      const r = (e as CustomEvent<ChatOutboxResult>).detail;
      if (!r || r.userId !== user?.id) return;
      const here = chatIdRef.current;
      const sent = new Map(r.sent.filter((x) => x.chatId === here).map((x) => [x.clientId, x.message]));
      const refused = new Map(r.refused.filter((x) => x.chatId === here).map((x) => [x.clientId, x.reason]));
      if (!sent.size && !refused.size) return;
      if (refused.size) setSendError([...refused.values()].find(Boolean) || t('Message not sent. Try again.'));
      // What waited has gone out: the "No connection" line goes with it
      // (walk I2), unless something else in this chat is still waiting.
      else if (!messagesRef.current.some((m) => m.queued && !sent.has(m.client_id ?? ''))) {
        setSendError((e) => (e === t('No connection. It’s sent when you’re back online.') ? '' : e));
      }
      const denied = r.refused.find((x) => x.chatId === here && x.denied);
      if (denied) lockChat(here, denied.reason);
      setMessages(prev => {
        const ids = new Set(prev.map((m) => m.id));
        return prev.flatMap((m) => {
          const cid = m.client_id ?? '';
          if (m.id.startsWith('temp-') && sent.has(cid)) {
            const saved = sent.get(cid)!;
            return ids.has(saved.id) ? [] : [{ ...saved, reply_to: saved.reply_to ?? m.reply_to }];
          }
          if (m.id.startsWith('temp-') && refused.has(cid)) {
            return [{ ...m, failed: true, queued: false, fail_reason: refused.get(cid) || undefined }];
          }
          return [m];
        });
      });
    };
    window.addEventListener('online', onOnline);
    window.addEventListener(CHAT_OUTBOX_EVENT, onResult);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener(CHAT_OUTBOX_EVENT, onResult);
    };
  }, [user?.id]);

  const handleSend = async () => {
    if (!canText) return;
    if (!newMessage.trim()) return;
    if (!chat.id || chat.id === 'undefined' || chat.id === 'null') return;

    const messageText = newMessage.trim();
    // Said before anything is sent; the text stays in the box to change.
    if (hasBlockedWord(messageText)) {
      setSendError(wordsNotAllowed('text'));
      inputRef.current?.focus();
      return;
    }
    const replyToMessage = replyingTo;
    setLinkMode(false);
    setNewMessage('');
    setReplyingTo(null);
    draftRef.current = '';
    replyingToRef.current = null;

    const back = returnedRef.current;
    returnedRef.current = null;
    // The same message: same text and quote, or its quote was taken away by
    // the app because it was deleted (final re-audit 12-18 #9).
    const sameQuote = back && (back.replyToId === replyToMessage?.id
      || (!replyToMessage && !!back.replyToId && (back.replyGone || replyGone(back.replyToId))));
    const clientId = back && sameQuote && back.chatId === chat.id && back.content === messageText
      ? back.clientId
      : newClientId();
    const optimisticMessage: Message = {
      // Unique per bubble (two sends in one millisecond), and the same id the
      // bubble gets back from the outbox when the chat is opened again.
      id: `temp-${clientId}`,
      client_id: clientId,
      chat_id: chat.id,
      sender_id: user?.id || '',
      content: messageText,
      message_type: 'text',
      edited: false,
      deleted: false,
      created_at: new Date().toISOString(),
      reply_to_id: replyToMessage?.id,
      reply_to: replyToMessage || undefined,
      sender: { id: user?.id || '', full_name: t('You') }
    };
    setMessages(prev => [...prev, optimisticMessage]);
    inputRef.current?.focus();
    await send(optimisticMessage);
  };

  const retrySend = (message: Message) => {
    if (sending || !canText) return;
    if (message.message_type === 'file') {
      const uid = user?.id;
      if (!uid || !message.client_id) return;
      setMessages(prev => prev.map(m => m.id === message.id ? { ...m, queued: true, fail_reason: undefined } : m));
      void chatFileAgain(uid, message.client_id).then(() => flushRef.current());
      return;
    }
    const again = { ...message, failed: false, queued: false, fail_reason: undefined };
    setMessages(prev => prev.map(m => m.id === message.id ? again : m));
    void send(again, { fromQueue: true });
  };

  const discardFailed = (message: Message) => {
    void dropChatOutbox(user?.id, message.client_id);
    setMessages(prev => prev.filter(m => m.id !== message.id));
    setSendError('');
  };

  // ── Files (feedback 12-20 #223, #225) ──
  const markUploading = (chatId: string, on: boolean) =>
    setUploadingChats(prev => {
      const next = new Set(prev);
      if (on) next.add(chatId);
      else next.delete(chatId);
      return next;
    });

  // Picked: a photo is made smaller first, so from here on its name, type and
  // size are those of the file that goes. Then checked (kind, size against its
  // limit), said in the composer when it can't go; otherwise it goes up and
  // its message follows.
  const pickFile = async (picked: File | undefined) => {
    if (!picked) return;
    setFileError(null);
    setFileNotice(null);
    const chatId = chat.id;
    let file = picked;
    let check = checkChatFile(picked);
    if ('kind' in check && check.kind === 'image') {
      markUploading(chatId, true);
      file = await prepareChatPhoto(picked);
      markUploading(chatId, false);
      check = checkChatFile(file);
      // Taken off the chat meanwhile: the composer says so, nothing goes.
      if (mountedRef.current && chatIdRef.current === chatId && !canTextRef.current) return;
    }
    if (!check.ok) {
      if (!mountedRef.current || chatIdRef.current !== chatId) {
        showAppToast(t('Couldn’t send {name}.', { name: file.name }), 'error');
        return;
      }
      setFileNotice(check.reason === 'too-big'
        ? { reason: 'too-big', name: file.name, size: file.size, limit: check.limit }
        : { reason: check.reason, name: file.name });
      return;
    }
    void sendFile(file);
  };

  const sendFile = async (file: File, again?: FileRetry) => {
    const check = checkChatFile(file);
    const uid = user?.id;
    const chatId = chat.id;
    if (!check.ok || !uid || !canText || uploadingChats.has(chatId)) return;
    // Another chat picked, or this one closed, while a photo was made smaller
    // or the file was going up: nothing of it shows in the chat on screen.
    const onScreen = () => mountedRef.current && chatIdRef.current === chatId;
    if (onScreen()) setFileError(null);
    // Try again sends the same message (its client id: the server keeps one
    // copy) under the same name, and skips an upload that already landed.
    const clientId = again?.clientId ?? newClientId();
    let path = again?.path ?? chatFilePath(chatId, uid, file.name);
    let uploaded = again?.uploaded ?? false;
    const retry = (): FileRetry => ({ file, clientId, path, uploaded });
    const name = chatFileName(file.name);
    if (hasBlockedWord(name)) {
      if (onScreen()) setFileError({ text: wordsNotAllowed('file') });
      else showAppToast(t('Couldn’t send {name}.', { name }), 'error');
      return;
    }
    const offline = typeof navigator !== 'undefined' && !navigator.onLine;
    const content = t('Sent a file: {name}', { name });
    const pending: Message = {
      id: `temp-${clientId}`,
      client_id: clientId,
      chat_id: chatId,
      sender_id: uid,
      content,
      message_type: 'file',
      edited: false,
      deleted: false,
      created_at: new Date().toISOString(),
      file_path: null,
      file_name: name,
      file_size: file.size,
      file_mime: check.mime,
      uploading: true,
      sender: { id: uid, full_name: t('You') },
    };
    if (onScreen()) setMessages(prev => [...prev, pending]);
    markUploading(chatId, true);
    // On this device before it goes up: with no signal, or the app closed half way, it still goes later.
    const sendEnds = beginChatFileSend(clientId);
    const kept = await putChatFileOutbox(uid, { chatId, clientId, body: content, createdAt: pending.created_at, file: { path, name, size: file.size, mime: check.mime } }, file);
    /** No signal: it waits here, and goes by itself. */
    const waits = () => {
      if (onScreen()) setMessages(prev => prev.map(m => (m.id === pending.id ? { ...m, uploading: false, failed: true, queued: true } : m)));
      else showAppToast(t('{name} is sent when you’re back online.', { name }), 'info');
    };
    if (offline) {
      sendEnds();
      markUploading(chatId, false);
      if (kept) return waits();
      if (onScreen()) {
        setMessages(prev => prev.filter(m => m.id !== pending.id));
        setFileError({ text: t('No connection. Try again when you’re back online.'), retry: retry() });
      } else showAppToast(t('Couldn’t send {name}.', { name }), 'error');
      return;
    }
    const drop = () => setMessages(prev => prev.filter(m => m.id !== pending.id));
    // A failure in a chat no longer on screen (another one picked, or the
    // chat closed) is said as a toast, never lost; Try again is offered only
    // where it can be tapped.
    const fail = (text: string, withRetry: boolean, error?: unknown) => {
      if (kept && withRetry && (isOfflineError(error) || isNoAnswer(error))) return waits();
      // The chat is closed, with no Try again to tap: only a real refusal takes the file off this device.
      if (kept && withRetry && !onScreen() && !isRefusal(error) && !isUploadRefused(error)) return waits();
      // Said here, with Try again: not sent by itself too.
      if (kept) void dropChatOutbox(uid, clientId);
      if (!onScreen()) {
        showAppToast(t('Couldn’t send {name}.', { name }), 'error');
        // No Try again to tap: an upload that landed is taken back (the
        // server keeps it if a lost answer did save its message).
        if (uploaded) void removeChatFile(path);
        return;
      }
      drop();
      setFileError({ text, retry: withRetry ? retry() : undefined });
    };
    const tryAgainText = (error: unknown) =>
      isOfflineError(error) ? t('No connection. Try again when you’re back online.') : t('Couldn’t send {name}. Try again.', { name });
    try {
      // An earlier try's upload, sent as it is: it may have been cleaned up since.
      let reused = uploaded;
      for (let renewed = false; ; renewed = true) {
        if (!uploaded) {
          const up = await uploadChatFile(path, file, check.mime);
          // On Try again, "the name is taken" is the earlier upload that landed
          // (its answer lost): the message goes on, and the server says if its
          // file isn't there. Any other failure keeps its Try again.
          if (up.error && !(again && !renewed && isChatFileNameTaken(up.error))) {
            fail(tryAgainText(up.error), true, up.error);
            return;
          }
          reused = !!up.error;
          uploaded = true;
        }
        // The words written before it go first.
        if (kept && ((await chatSends.get(chatId)) === 'queued' || (await chatWaitsAhead(uid, { chatId, clientId, createdAt: pending.created_at })))) {
          queueMicrotask(() => void flushChatOutbox(uid));
          return waits();
        }
        const { data, error } = await sendMessage(chatId, content, 'file', undefined, clientId, uid, {
          file: { path, name, size: file.size, mime: check.mime },
        });
        if (error || !data) {
          const raw = String((error as { message?: string } | null)?.message ?? '');
          // Try again of an upload the server cleaned up since (a day old): it
          // goes up once more, under a new name, for the same message.
          if (reused && !renewed && /chat_file_missing/.test(raw)) {
            void removeChatFile(path);
            path = chatFilePath(chatId, uid, file.name);
            uploaded = false;
            continue;
          }
          const refused = /chat_file_/.test(raw) || isRefusal(error);
          // Taken back only when the server said no: a lost answer may have
          // saved the message, and its file must stay.
          if (refused) void removeChatFile(path);
          if (isDenied(error)) lockChat(chatId, chatErrorMessage(error, ''));
          if (/chat_file_too_large/.test(raw) && onScreen()) {
            // The server measured it over its limit (the stored file, not what
            // the app saw): its limit, with "Send a link instead".
            drop();
            if (kept) void dropChatOutbox(uid, clientId);
            setFileNotice({ reason: 'too-big', name, limit: chatFileLimit(check.kind) });
          } else if (refused) {
            fail(chatErrorMessage(error, '') || t('Couldn’t send {name}.', { name }), false);
          } else {
            fail(tryAgainText(error), true, error);
          }
          return;
        }
        if (kept) void dropChatOutbox(uid, clientId);
        if (chatIdRef.current !== chatId) return;
        setMessages(prev => (prev.some(m => m.id === data.id) ? prev.filter(m => m.id !== pending.id) : prev.map(m => (m.id === pending.id ? data : m))));
        haptic.tap();
        return;
      }
    } finally {
      sendEnds();
      markUploading(chatId, false);
    }
  };

  const openFileOf = (message: Message) => {
    if (!message.file_path || !message.file_name) return;
    hideChatKeyboard();
    setShowMentionSuggestions(false);
    setViewerFile({ path: message.file_path, name: message.file_name, size: message.file_size, mime: message.file_mime });
  };

  const formatTime = (dateString: string) => {
    return clockTime(new Date(dateString));
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return t('Today');
    if (date.toDateString() === yesterday.toDateString()) return t('Yesterday');
    return dateName(date, { month: 'short', day: 'numeric' });
  };

  const groupMessagesByDate = (msgs: Message[]) => {
    const groups: { date: string; messages: Message[] }[] = [];
    let currentDate = '';
    msgs.forEach(msg => {
      const msgDate = new Date(msg.created_at).toDateString();
      if (msgDate !== currentDate) {
        currentDate = msgDate;
        groups.push({ date: msg.created_at, messages: [msg] });
      } else {
        groups[groups.length - 1].messages.push(msg);
      }
    });
    return groups;
  };

  const messageGroups = groupMessagesByDate(blockedIds.size ? messages.filter((m) => !m.sender_id || !blockedIds.has(m.sender_id)) : messages);
  const chatTypeLabel = chatType === 'direct' ? t('DM') : chatType === 'band' ? t('BAND') : t('EVENT');
  // Group chats: "N members · N online". Online comes from realtime presence and is
  // only shown once presence has synced (our own id is tracked) and participants are loaded.
  // Who is in the chat: its participants and, in a band chat, the rest of the band.
  const inChat = [...chatParticipants, ...bandMates.filter((m) => !chatParticipants.some((p) => p.id === m.id))];
  const memberCount = inChat.length > 0 ? inChat.length + 1 : (chat.members ?? 0) > 1 ? chat.members : 0; // a list saved before the others came in: "1 member" is never true of a band
  const onlineCount =
    user?.id && onlineUserIds.has(user.id) && inChat.length > 0
      ? 1 + inChat.filter(p => onlineUserIds.has(p.id)).length
      : null;
  // Read the others' status live from presence. chat.isOnline is the list's
  // snapshot from when the chat was opened and never updates.
  const presenceReady = !!user?.id && onlineUserIds.has(user.id);
  const isOtherOnline =
    presenceReady && chatParticipants.length > 0
      ? chatParticipants.some(p => onlineUserIds.has(p.id))
      : !!chat.isOnline;
  // Under the name. "Online" only when they are: the opposite is not news.
  const headFacts = [
    ...(chatType === 'direct'
      ? [isOtherOnline ? t('Online') : null]
      : memberCount
        ? [
            memberCount === 1 ? t('{count} member', { count: memberCount }) : t('{count} members', { count: memberCount }),
            onlineCount !== null ? t('{count} online', { count: onlineCount }) : null,
          ]
        : [chatType === 'band' ? t('Band chat') : t('Event chat')]),
    chat.bandLabel,
  ].filter((x): x is string => !!x);
  // UX audit B-8: mentions are bolded on the names of the people in this chat.
  const mentionNames = chatParticipants.map(p => p.name);
  // UX audit B-3: who is in this chat (gig chats: with each one's answer).
  const isGroup = chatType === 'band' || chatType === 'event';
  const lineupAnswer = new Map((contextLineup?.people ?? []).map(p => [p.userId, p.status] as const));
  const toPerson = (id: string, name: string, you = false): ChatPerson => ({
    id,
    name,
    you,
    admin: bandAdminIds.has(id),
    online: presenceReady && onlineUserIds.has(id),
    answer: chatType === 'event' ? lineupAnswer.get(id) ?? null : null,
  });
  const chatPeople: ChatPerson[] = [
    ...(user?.id ? [{ ...toPerson(user.id, t('You'), true), initials: personInitials({ full_name: user.user_metadata?.full_name, email: user.email }, '') }] : []),
    ...inChat.map(p => toPerson(p.id, p.name)),
  ];
  // UX audit B-6: who read one of my messages (band and gig chats).
  // A message that arrives live has no profile on it: the name comes from who is in the chat.
  // Mine, just sent, has none either: my own name, as it reads once the chat is opened again.
  const nameOf = (id?: string | null) => inChat.find(p => p.id === id)?.name || (id && id === user?.id && user.user_metadata?.full_name) || t('Member');
  const readBy = readByTarget ? readersOf(readByTarget.created_at, otherParticipants) : null;
  const asPeople = (list: ChatParticipant[]) => list.map(p => toPerson(p.user_id, nameOf(p.user_id)));
  const eventKind = eventKindOf({ eventType: chat.eventType }) as ChatEventKind;
  const EventIcon = EVENT_ICON[eventKind];
  const eventTile = eventTileStyle({ kind: eventKind, past: !!chat.eventPast });
  const displayTitle = chatName || (chat.name && chat.name !== 'New Chat' ? chat.name : '') || (chatType === 'direct' ? t('Member') : chatType === 'band' ? t('Band Chat') : t('Event Chat'));

  // A direct chat's other person: Block here too, and Unblock when they are blocked.
  const directId = chatType === 'direct' ? otherParticipants[0]?.user_id : undefined;
  const directWith = directId ? { id: directId, name: displayTitle } : null;
  const directBlocked = !!directId && blockedIds.has(directId);
  const unblockDirect = async () => {
    if (!directWith || unblocking) return;
    setUnblocking(true);
    const problem = await unblock(directWith);
    setUnblocking(false);
    if (problem) showAppToast(problem, 'error');
  };
  const reportMessage = (m: Message) =>
    openReport({
      kind: 'message',
      id: m.id,
      person: m.sender_id ? { id: m.sender_id, name: authorName(m.sender_id, m.sender, nameOf(m.sender_id), t('Former member')) } : null,
    });

  return (
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      className="bw-pane-detail bw-chat-detail outline-none fixed inset-0 z-[80] bg-background text-foreground flex flex-col"
      data-keep-keyboard=""
    >
      {/* Header and messages; in Laptop pose they fill the Display (index.css). */}
      <div className="bw-chat-top flex-1 min-h-0 flex flex-col">
      {/* ── Header ── */}
      <div
        className="relative flex items-center gap-3 px-4 pb-3 bg-background shrink-0 bw-status-clear"
        style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}
      >
        <NavBackButton pane onClick={onClose} />

        <div className="flex-1 flex items-center gap-3 min-w-0">
          <div data-chat-face className="relative shrink-0">
            {chatType === 'event' ? (
              <div
                data-testid="chat-header-tile"
                className="w-11 h-11 rounded-full flex items-center justify-center"
                style={eventTile}
              >
                <EventIcon className="w-5 h-5" />
              </div>
            ) : (
              <div className={cn(
                "w-11 h-11 rounded-full flex items-center justify-center overflow-hidden",
                chatType === 'band'
                  ? "bg-surface-inverse text-surface-inverse-foreground"
                  : "bg-white text-black border-[1.5px] border-border"
              )}>
                {chatAvatarUrl ? (
                  <img
                    src={chatAvatarUrl}
                    alt={chatName}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <span className="bw-h3">
                    {chatInitials || (chat.initials && chat.initials !== 'NC' ? chat.initials : chatType === 'band' ? 'B' : 'U')}
                  </span>
                )}
              </div>
            )}
            {isOtherOnline && (
              <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-success ring-2 ring-background" />
            )}
          </div>

          <div className="flex-1 min-w-0 flex flex-col">
            <h3 data-chat-name className="bw-h3 text-foreground line-clamp-3 [overflow-wrap:anywhere]">
              {displayTitle}
            </h3>
            {/* UX audit B-3: the count opens who is in this chat. Its 44 px reach over the title and the row's padding. */}
            <div
              data-chat-people
              className={cn(isGroup && "relative pt-1 after:absolute after:inset-x-0 after:-inset-y-3 after:min-h-11 after:content-[''] flex items-center gap-1 min-w-0 cursor-pointer text-muted-foreground hover:text-foreground")}
              {...(isGroup ? {
                role: 'button',
                tabIndex: 0,
                'aria-haspopup': 'dialog' as const,
                'aria-label': t('People in this chat'),
                onClick: () => setShowPeople(true),
                onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setShowPeople(true); } },
              } : {})}
            >
              <div className={cn('min-w-0 bw-label-sm', !isGroup && 'pt-1.5 text-muted-foreground', headFacts.length === 0 && 'sr-only')}>
                <span className="sr-only">{chatTypeLabel} · </span>
                <Facts>
                  {headFacts.map((x) => (
                    <span key={x}>
                      {x === t('Online') && <span className="w-2 h-2 mr-1.5 rounded-full bg-success inline-block" aria-hidden />}
                      {x}
                    </span>
                  ))}
                </Facts>
              </div>
              {isGroup && <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden />}
            </div>
          </div>
        </div>

        {/* Part U · U1.1: no bin in the header; Delete chat is the red row in Options. */}
        <HeaderAction pane label={t('Options')} variant="outline" icon={<MoreHorizontal />} aria-haspopup="dialog" onClick={() => setShowOptions(true)} />
      </div>

      {/* The third column has the gig, larger, and its way in. */}
      {chatType === 'event' && eventContext && !(showContextPane && wide) && (
        <ChatEventStrip context={eventContext} onOpen={onOpenEvent ? () => onOpenEvent(eventContext.id) : undefined} />
      )}

      {chatType === 'event' && eventContext && showContextPane &&
        createPortal(
          <motion.aside
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="bw-pane-detail bw-chat-context-pane fixed inset-0 z-[80] bg-background text-foreground overflow-y-auto overflow-x-hidden"
            style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
            aria-label={t('Event context')}
          >
            <ChatEventContextPane
              context={eventContext}
              lineup={contextLineup}
              onlineCount={onlineCount}
              onOpen={onOpenEvent ? () => onOpenEvent(eventContext.id) : undefined}
              variant={wide ? 'tablet' : 'duo'}
            />
          </motion.aside>,
          document.body,
        )}

      <OptionsSheet
        open={showOptions}
        onClose={() => setShowOptions(false)}
        overline={displayTitle}
        zIndex={101}
        actions={[
          ...(isGroup ? [{ key: 'people', label: t('People in this chat'), icon: <Users />, onSelect: () => setShowPeople(true) }] : []),
          muted
            ? { key: 'unmute', label: t('Unmute this chat'), icon: <Bell />, onSelect: () => void toggleMuted(false) }
            : { key: 'mute', label: t('Mute this chat'), hint: t('No sound for its messages. Mentions still notify you.'), icon: <BellOff />, onSelect: () => void toggleMuted(true) },
          ...(directWith ? [directBlocked
            ? { key: 'unblock', label: t('Unblock {name}', { name: directWith.name }), icon: <Ban />, onSelect: () => void unblockDirect() }
            : { key: 'block', label: t('Block {name}', { name: directWith.name }), icon: <Ban />, onSelect: () => openBlock(directWith, { from: 'chat', chatId: chat.id }) }] : []),
          { key: 'remove', label: t('Remove from my list'), hint: t('Others keep every message'), icon: <EyeOff />, onSelect: () => setShowDeleteConfirm(true) },
        ]}
      />

      <ChatPeopleSheet open={showPeople} onClose={() => setShowPeople(false)} chatName={displayTitle || undefined} people={chatPeople} />

      <ReadBySheet
        open={!!readBy}
        onClose={() => setReadByTarget(null)}
        overline={readByTarget ? firstWords(readByTarget.content) : undefined}
        read={readBy ? asPeople(readBy.read) : []}
        delivered={readBy ? asPeople(readBy.delivered) : []}
        waiting={readBy ? asPeople(readBy.waiting) : []}
      />

      <RemoveChatSheet
        open={showDeleteConfirm}
        chatName={displayTitle || undefined}
        removing={deleting}
        error={deleteError || undefined}
        onCancel={() => { setShowDeleteConfirm(false); setDeleteError(''); }}
        onConfirm={handleDeleteChat}
      />

      <OptionsSheet
        open={!!messageMenu}
        onClose={() => setMessageMenu(null)}
        overline={messageMenu ? firstWords(messageMenu.content) : undefined}
        zIndex={101}
        actions={messageMenu ? [
          { key: 'reply', label: t('Reply'), icon: <Reply />, onSelect: () => handleReply(messageMenu) },
          ...(!messageMenu.file_name && messageMenu.content.trim() ? [{ key: 'copy', label: t('Copy'), icon: <Copy />, onSelect: () => void copyMessage(messageMenu) }] : []),
          ...(messageMenu.sender_id !== user?.id ? [{ key: 'report', label: t('Report'), icon: <Flag />, onSelect: () => reportMessage(messageMenu) }] : [
          ...(isGroup && !messageMenu.id.startsWith('temp-') ? [{ key: 'info', label: t('Message info'), hint: t('Read by {count} of {total}', { ...readCount(messageMenu) }), icon: <CheckCheck />, onSelect: () => setReadByTarget(messageMenu) }] : []),
          { key: 'erase', label: t('Delete for everyone'), icon: <Trash2 />, danger: true, onSelect: () => setEraseTarget(messageMenu) },
          ]),
        ] : []}
      />

      <DeleteChatSheet
        open={!!eraseTarget}
        deleting={erasing}
        error={eraseError || undefined}
        onCancel={() => { setEraseTarget(null); setEraseError(''); }}
        onConfirm={handleEraseMessage}
        title={t('Delete this message for everyone?')}
        body={t('Everyone in this chat sees "Message deleted" instead. This can\'t be undone.')}
        confirmLabel={t('Delete for everyone')}
      />

      {/* ── Messages ── (swipe down to hide the keyboard) */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto px-4 pt-2 pb-4 bg-background"
        onScroll={(e) => {
          const el = e.currentTarget;
          const gap = Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight);
          const up = el.scrollTop < lastTopRef.current;
          lastTopRef.current = el.scrollTop;
          // At the newest message, or on the way down to it: only going up leaves it (messages that got
          // taller meanwhile are not the reader's doing).
          if (nearBottomRef.current && !up) {
            gapRef.current = Math.min(gapRef.current, gap);
            return;
          }
          gapRef.current = gap;
          nearBottomRef.current = gap < 120;
        }}
        onTouchStart={(e) => {
          swipeStartY.current = e.touches[0]?.clientY ?? null;
        }}
        onTouchMove={(e) => {
          const y0 = swipeStartY.current;
          const y = e.touches[0]?.clientY;
          if (y0 != null && y != null && y - y0 > 36) {
            swipeStartY.current = null;
            hideChatKeyboard();
          }
        }}
        onTouchEnd={() => {
          swipeStartY.current = null;
        }}
      >
        {loading ? (
          <div className="flex items-center justify-center h-full">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : messages.length === 0 && loadError ? (
          <LoadFailed message={t('Could not load the messages')} onRetry={() => void loadMessages()} />
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center gap-4">
            {chatType === 'event' ? (
              <div
                className="w-16 h-16 rounded-full flex items-center justify-center"
                style={eventTile}
              >
                <EventIcon className="w-7 h-7" />
              </div>
            ) : (
              <div className="w-16 h-16 rounded-full border-[1.5px] border-foreground flex items-center justify-center text-foreground">
                {chatType === 'band' ? (
                  <Users className="w-7 h-7" />
                ) : (
                  <ArrowUpRight className="w-7 h-7" />
                )}
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <h4 className="bw-h3 text-foreground">{t('No messages yet')}</h4>
              <p className="bw-label-sm text-muted-foreground">
                {t('Start the conversation')}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {notReached && (
              <div className="sticky top-0 z-10 -mx-4 -mt-2 px-4 py-2 bg-background">
                <LoadFailed
                  compact
                  message={t('Couldn’t open that message')}
                  noSignal={t('No signal. That message isn’t kept on this device. It opens when the signal is back.')}
                  onRetry={() => void loadMessages()}
                />
              </div>
            )}
            <SavedCopyLine savedAt={savedAt} className="text-center" />
            {hasOlder && (
              <div className="flex justify-center">
                <PillButton
                  variant="outline"
                  size="sm"
                  fullWidth={false}
                  loading={loadingOlder}
                  onClick={loadOlder}
                >
                  {t('Load earlier messages')}
                </PillButton>
              </div>
            )}
            {messageGroups.map((group, groupIndex) => (
              <div key={groupIndex} className="flex flex-col gap-3">
                {/* Date separator */}
                <div className="flex items-center justify-center">
                  <span className="bw-label-sm text-muted-foreground">{formatDate(group.date)}</span>
                </div>

                {group.messages.map((message) => {
                  const isMe = message.sender_id === user?.id;
                  // What a blocked person wrote isn't quoted either.
                  const replyTo = message.reply_to?.sender_id && blockedIds.has(message.reply_to.sender_id) ? undefined : message.reply_to;

                  // Mouse, keyboard and VoiceOver: what holding the bubble opens. Your own: Reply, Copy, Delete
                  // for everyone (B-2); somebody else's: Reply, Copy, Report.
                  const moreButton = canReplyTo(message) && (
                    <button
                      type="button"
                      onClick={() => setMessageMenu(message)}
                      aria-label={t('Message options: {text}', { text: firstWords(message.content) })}
                      aria-haspopup="dialog"
                      className="relative after:absolute after:-inset-1.5 after:content-[''] opacity-0 group-hover:opacity-100 focus:opacity-100 w-8 h-8 rounded-full border border-border bg-card text-muted-foreground hover:text-foreground flex items-center justify-center transition-opacity active:scale-90 self-center shrink-0 cursor-pointer"
                    >
                      <MoreHorizontal className="w-3.5 h-3.5" />
                    </button>
                  );
                  const replyButton = canReplyTo(message) && (
                    <button
                      type="button"
                      onClick={() => handleReply(message)}
                      aria-label={t('Reply to message')}
                      className="relative after:absolute after:-inset-1.5 after:content-[''] opacity-0 group-hover:opacity-100 focus:opacity-100 w-8 h-8 rounded-full border border-border bg-card text-muted-foreground hover:text-foreground flex items-center justify-center transition-opacity active:scale-90 self-center shrink-0 cursor-pointer"
                    >
                      <Reply className="w-3.5 h-3.5" />
                    </button>
                  );
                  
                  return (
                    <motion.div
                      key={message.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.15 }}
                      drag={touchReply && canReplyTo(message) ? 'x' : false}
                      dragDirectionLock
                      dragConstraints={{ left: 0, right: 0 }}
                      dragElastic={{ left: 0, right: 0.5 }}
                      dragSnapToOrigin
                      onDragEnd={(_, info) => {
                        if (!isReplySwipe(info.offset.x, info.offset.y)) return;
                        haptic.tap();
                        handleReply(message);
                      }}
                      data-message-id={message.id}
                      data-highlighted={highlightId === message.id ? 'true' : undefined}
                      className={cn(
                        "flex group gap-1.5 rounded-[24px] transition-colors duration-500",
                        isMe ? "justify-end" : "justify-start",
                        highlightId === message.id && "bg-foreground/[0.12] outline outline-8 outline-foreground/[0.12]"
                      )}
                    >
                      {/* Mouse and keyboard: your own message's More (Reply / Delete for everyone, B-2). */}
                      {isMe && moreButton}
                      {/* Reply button for sent messages */}
                      {isMe && replyButton}

                      <div className={cn(
                        "flex flex-col gap-1 min-w-0 max-w-[78%]",
                        isMe ? "items-end" : "items-start"
                      )}>
                        {!isMe && (chatType === 'band' || chatType === 'event') && (
                          <p className="px-1 text-[13px] leading-[1.3] text-muted-foreground">
                            <span data-sender="" className="font-semibold text-foreground">{authorName(message.sender_id, message.sender, nameOf(message.sender_id), t('Former member'))}</span>
                            {message.sender_id && bandAdminIds.has(message.sender_id) ? ' · ' + t('Admin') : ''}
                          </p>
                        )}

                        <HoldForMenu
                          enabled={canReplyTo(message)}
                          touch={touchReply}
                          onHold={() => {
                            haptic.tap();
                            setMessageMenu(message);
                          }}
                          className={cn(
                          "flex flex-col gap-2 px-4 py-3 rounded-[20px] max-w-full",
                          isMe
                            // Mine: black. Lime is the action (Send) and what is live.
                            ? "bg-surface-inverse text-surface-inverse-foreground"
                            : "bg-card text-card-foreground"
                        )}>
                          {replyTo && message.reply_to_id && (replyTo.content || replyTo.deleted) && (
                            <div data-quoted="" className={cn("flex flex-col gap-0.5 pl-3 border-l-[3px] border-current min-w-0", !isMe && "text-foreground")}>
                              <p data-sender="" className="text-[13px] leading-[1.3] font-semibold truncate">
                                {authorName(replyTo.sender_id, replyTo.sender, nameOf(replyTo.sender_id), t('Former member'))}
                              </p>
                              <p className={cn("bw-body-sm line-clamp-1 opacity-80", replyTo.deleted && "italic")}>
                                {replyTo.deleted ? t('Message deleted') : replyTo.content}
                              </p>
                            </div>
                          )}

                          {message.deleted ? (
                            <p className="bw-body-md italic opacity-70">{t('Message deleted')}</p>
                          ) : message.file_name && (message.file_path || message.uploading || message.failed) ? (
                            <ChatFileRow message={message} isMe={isMe} onOpen={() => openFileOf(message)} />
                          ) : (
                            <p className="bw-body-md break-words whitespace-pre-wrap">
                              {renderMessageContent(message.content, isMe, mentionNames)}
                            </p>
                          )}
                        </HoldForMenu>

                        {/* Not sent: Try again / Delete are 44 px touch targets (Claude review #291 r4). */}
                        {message.failed ? (
                          <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 py-2">
                            <span role="status" aria-live="polite" className={cn("bw-label-xs", message.queued ? "text-muted-foreground" : "text-destructive")}>
                              {message.queued ? t('Waiting for connection') : t('Not sent')}
                            </span>
                            {message.fail_reason && (
                              <span className="basis-full text-right bw-label-xs text-muted-foreground">{message.fail_reason}</span>
                            )}
                            <button
                              type="button"
                              aria-label={t('Try again: {text}', { text: firstWords(message.content) })}
                              onClick={() => retrySend(message)}
                              disabled={sending}
                              className={cn(SMALL_ACTION, 'disabled:opacity-50')}
                            >
                              {t('Try again')}
                            </button>
                            <button
                              type="button"
                              aria-label={t('Delete unsent message: {text}', { text: firstWords(message.content) })}
                              onClick={() => discardFailed(message)}
                              className={SMALL_ACTION}
                            >
                              {t('Delete')}
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 text-muted-foreground">
                            <span className="bw-label-xs">{formatTime(message.created_at)}</span>
                            {isMe && <ReceiptTicks status={statusFor(message)} className="w-3.5 h-3.5" />}
                          </div>
                        )}
                      </div>

                      {/* Received messages: Reply (on touch it is in the menu, and a swipe away) and More. */}
                      {!isMe && !touchReply && replyButton}
                      {!isMe && moreButton}
                    </motion.div>
                  );
                })}
              </div>
            ))}
            {/* The last message rests above the mini player (12-20 case 26). */}
            <div ref={messagesEndRef} />
          </div>
        )}
      </div>
      </div>

      {/* Laptop pose: the fold stays empty; the composer opens the Deck. */}
      <div className="bw-chat-fold hidden" aria-hidden="true" />

      {/* ── Composer ── */}
      <div
        className="bw-chat-composer bg-background flex-shrink-0"
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)' }}
      >
        {directBlocked && directWith ? (
          <div className="px-4 pt-3 flex flex-wrap items-center justify-center gap-3">
            <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{t('You blocked {name}.', { name: directWith.name })}</span>
            <PillButton variant="outline" size="sm" fullWidth={false} className="min-h-11" loading={unblocking} onClick={() => void unblockDirect()}>
              {t('Unblock')}
            </PillButton>
          </div>
        ) : !canText ? (
          <div className="px-4 pt-3 flex items-center justify-center">
            <div className="inline-flex items-center gap-2 px-4 py-2.5 text-muted-foreground">
              <Lock className="w-4 h-4 shrink-0" />
              <span className="bw-body-sm">{restrictionReason || t('Messaging is restricted')}</span>
            </div>
          </div>
        ) : (
          <>
            {/* Reply preview */}
            <AnimatePresence>
              {replyingTo && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div className="bg-card px-4 py-3 flex items-center gap-3">
                    <span className="w-[3px] h-8 rounded-full bg-foreground shrink-0" aria-hidden="true" />
                    <div className="flex-1 min-w-0 flex flex-col">
                      <span className="text-[13px] leading-[1.3] font-semibold text-foreground truncate">
                        {t('Replying to {name}', { name: authorName(replyingTo.sender_id, replyingTo.sender, nameOf(replyingTo.sender_id), t('Former member')) })}
                      </span>
                      {replyingTo.content && <p className="bw-body-sm text-muted-foreground line-clamp-1">{replyingTo.content}</p>}
                    </div>
                    <IconButton label={t('Cancel reply')} variant="ghost" size="sm" icon={<X />} onClick={() => setReplyingTo(null)} className="-mr-2 text-muted-foreground" />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            
            {sendError && (
              <p role="alert" className="px-5 pt-2 bw-label-xs text-destructive">{sendError}</p>
            )}

            {/* A file that can't go, said before anything is sent (#225). */}
            {fileNotice && (
              <div role="alert" className="mx-4 mt-3 px-4 py-3 rounded-[20px] bg-card flex flex-col gap-2">
                <div className="flex items-start gap-2">
                  <p className="flex-1 min-w-0 bw-body-sm text-foreground break-words">
                    {fileNotice.reason === 'too-big'
                      ? fileNotice.size == null
                        ? t('{name} is over the limit of {limit}.', { name: fileNotice.name, limit: formatFileSize(fileNotice.limit ?? 0) })
                        : t('{name} is {size}. The limit is {limit}.', { name: fileNotice.name, size: formatOverLimit(fileNotice.size, fileNotice.limit ?? 0), limit: formatFileSize(fileNotice.limit ?? 0) })
                      : fileNotice.reason === 'empty'
                        ? t('{name} is empty.', { name: fileNotice.name })
                        : t('{name} can’t be sent here. Send a PDF, Word, Excel, PowerPoint, text, picture, audio or video file.', { name: fileNotice.name })}
                  </p>
                  <IconButton label={t('Close', { context: 'notice' })} variant="ghost" size="sm" icon={<X />} onClick={() => setFileNotice(null)} className="-mr-2 -mt-1 text-muted-foreground" />
                </div>
                {fileNotice.reason === 'too-big' && (
                  <PillButton
                    variant="outline"
                    size="sm"
                    fullWidth={false}
                    className="self-start"
                    onClick={() => {
                      setFileNotice(null);
                      setLinkMode(true);
                      inputRef.current?.focus();
                    }}
                  >
                    {t('Send a link instead')}
                  </PillButton>
                )}
              </div>
            )}

            {/* An upload that failed: next to the button, with Try again. */}
            {fileError && (
              // The shared "not done" (block 2): the reason and Try again, plus
              // Don’t send to give up on this file.
              <div className="px-4 pt-2 flex flex-col gap-1">
                <ActionError
                  message={fileError.text}
                  onRetry={fileError.retry ? () => fileError.retry && void sendFile(fileError.retry.file, fileError.retry) : undefined}
                  retrying={uploading}
                  className="p-3"
                />
                <button
                  type="button"
                  onClick={() => {
                    // Not sent after all: an upload that landed is taken back
                    // (the server keeps it if a lost answer did save its message).
                    if (fileError.retry?.uploaded) void removeChatFile(fileError.retry.path);
                    setFileError(null);
                  }}
                  className={cn(SMALL_ACTION, 'self-start my-2')}
                >
                  {t('Don’t send')}
                </button>
              </div>
            )}

            {/* Touches here keep the keyboard up (see AuthenticatedApp's
                touchstart handler): sending a message doesn't close it. */}
            <div className="px-4 pt-3 flex items-center gap-2" data-keep-keyboard="">
              {/* "+ File" (#223): Word, Excel, PowerPoint, text, PDF, pictures, audio, video. */}
              <IconButton
                label={t('Attach a file')}
                variant="outline"
                icon={uploading ? <Loader2 className="animate-spin" /> : <Paperclip />}
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
              />
              <input
                ref={fileInputRef}
                type="file"
                accept={pickerAccept(CHAT_FILE_ACCEPT)}
                className="hidden"
                tabIndex={-1}
                aria-hidden="true"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  void pickFile(f);
                }}
              />
              <div className="flex-1 relative min-w-0">
                <AnimatePresence>
                  {showMentionSuggestions && filteredParticipants.length > 0 && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 8 }}
                      className="absolute bottom-full left-0 right-0 mb-2 bg-card rounded-[16px] border border-border max-h-40 overflow-y-auto z-10 py-1"
                    >
                      {filteredParticipants.map((participant) => (
                        <button
                          type="button"
                          key={participant.id}
                          onClick={() => insertMention(participant)}
                          className="w-full px-4 py-2 text-left hover:bg-foreground/[0.06] flex items-center gap-3 transition-colors cursor-pointer"
                        >
                          <div className="w-7 h-7 rounded-full bg-white text-black border-[1.5px] border-border flex items-center justify-center bw-label-xs shrink-0">
                            {participant.name.split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase()}
                          </div>
                          <span className="bw-body-md font-semibold text-foreground truncate">{participant.name}</span>
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
                
                {/* UX audit B-7: a textarea that grows (up to 6 lines), so a pasted
                    address or set list keeps its lines. A keyboard of its own (a
                    computer's, an iPad's) sends with Enter (Shift+Enter: new line); on the
                    keys of the screen, Return is a new line. */}
                <textarea
                  ref={inputRef}
                  rows={1}
                  value={newMessage}
                  onChange={handleInputChange}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      // Escape closes the suggestions first, then the chat.
                      if (showMentionSuggestions) e.preventDefault();
                      setShowMentionSuggestions(false);
                    }
                    else if (e.key === 'Enter' && !showMentionSuggestions && !e.shiftKey && !e.nativeEvent.isComposing && enterSends(e)) {
                      e.preventDefault();
                      void handleSend();
                    }
                    else if (e.key === 'Enter' && showMentionSuggestions && filteredParticipants.length > 0) {
                      e.preventDefault();
                      insertMention(filteredParticipants[0]);
                    }
                  }}
                  placeholder={replyingTo ? t('Write a reply…') : linkMode ? t('Paste a link to the file…') : t('Write a message…')}
                  aria-label={t('Message')}
                  // A half-written message keeps its caret: a tap must never select it.
                  data-select-on-focus="off"
                  className="block w-full min-h-12 max-h-36 resize-none overflow-y-auto px-4 py-3 rounded-[24px] bg-field text-foreground bw-body-md placeholder:text-muted-foreground/60 border border-border focus:border-2 focus:border-foreground focus:outline-none transition-colors"
                />
              </div>
              
              <IconButton
                label={t('Send message')}
                // Lime once there is something to send: before that nothing is to be done here.
                variant={newMessage.trim() ? 'accent' : 'filled'}
                onClick={handleSend}
                // A tap used to blur the input first: the keyboard closed, the
                // composer moved down and the click missed, so it took two taps.
                // Keep the focus on the input and send on the touch itself.
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onTouchEnd={(e) => {
                  e.preventDefault();
                  const touch = e.changedTouches[0];
                  const r = e.currentTarget.getBoundingClientRect();
                  if (touch && touch.clientX >= r.left && touch.clientX <= r.right && touch.clientY >= r.top && touch.clientY <= r.bottom) {
                    void handleSend();
                  }
                }}
                disabled={!newMessage.trim()}
                icon={<Send />}
              />
            </div>
          </>
        )}
      </div>

      {/* A file opened (#224): over this chat only; Close comes back to the same message. */}
      <AnimatePresence>
        {viewerFile && (
          <ChatFileViewer key={viewerFile.path} file={viewerFile} chatName={displayTitle} onClose={() => setViewerFile(null)} />
        )}
      </AnimatePresence>
    </motion.div>
  );
};

/** A message with a file (#223): its kind, name, size and Open / Play. */
const ChatFileRow: React.FC<{ message: Message; isMe: boolean; onOpen: () => void }> = ({ message, isMe, onOpen }) => {
  const t = useT();
  const name = message.file_name || '';
  const kind = chatFileKind(message.file_mime, name);
  const media = isMediaKind(kind);
  const Icon = kind === 'audio' ? Music : kind === 'video' ? Play : kind === 'image' ? ImageIcon : kind ? FileText : FileIcon;
  const size = message.file_size ? formatFileSize(message.file_size) : '';
  return (
    <div data-chat-file="" className="flex items-center gap-3 min-w-0 w-[min(260px,60vw)] max-w-full">
      <span
        className="w-8 h-10 flex items-center justify-center shrink-0"
        aria-hidden="true"
      >
        <Icon className="w-5 h-5" />
      </span>
      <div className="flex-1 min-w-0 flex flex-col">
        <span className="bw-body-sm font-semibold truncate">{name}</span>
        <span className={cn("bw-label-xs", isMe ? "opacity-75" : "text-muted-foreground")}>
          {message.uploading ? t('Sending…') : size}
        </span>
      </div>
      {message.uploading ? (
        <Loader2 className="w-5 h-5 animate-spin shrink-0" aria-hidden="true" />
      ) : message.failed ? null : (
        <button
          type="button"
          onClick={onOpen}
          aria-label={media ? t('Play {name}', { name }) : t('Open {name}', { name })}
          className="relative after:absolute after:-inset-1.5 after:content-[''] shrink-0 min-h-9 px-3.5 rounded-full bw-label-xs uppercase font-semibold border-[1.5px] border-current active:scale-95 transition-transform cursor-pointer"
        >
          {media ? t('Play', { context: 'verb' }) : t('Open', { context: 'verb' })}
        </button>
      )}
    </div>
  );
};

export default ChatDetailModal;

/** Event chats: the event pinned under the header; tapping it opens the event. */
const ChatEventStrip: React.FC<{ context: ChatEventContext; onOpen?: () => void }> = ({ context, onOpen }) => {
  const t = useT();
  const dateLabel = context.day
    ? context.when === 'today'
      ? t('Today')
      : context.when === 'tomorrow'
        ? t('Tomorrow')
        : dateName(new Date(`${context.day}T12:00:00`), { weekday: 'short', day: 'numeric', month: 'short' })
    : null;
  const timeLabel = context.time
    ? context.time.kind === 'loadIn'
      ? t('Load-in {time}', { time: clockLabel(context.time.value) })
      : t('Start {time}', { time: clockLabel(context.time.value) })
    : null;
  const line = [context.when === 'past' ? t('Past event') : null, dateLabel, timeLabel].filter(Boolean).join(' · ');
  const body = (
    <>
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="flex items-center gap-2 min-w-0">
          <span className={cn('text-[17px] leading-[1.15] font-bold tracking-[-0.01em] [overflow-wrap:anywhere]', context.cancelled && 'line-through text-muted-foreground')}>{line || context.title}</span>
          {context.cancelled && <span className="bw-label-sm text-muted-foreground">{t('Canceled')}</span>}
        </span>
        {context.place && <span className="bw-body-sm text-muted-foreground truncate">{context.place}</span>}
      </span>
      {onOpen && <ArrowUpRight aria-hidden className="w-4 h-4 shrink-0 text-foreground" />}
    </>
  );
  const cls = 'w-full flex items-center gap-3 px-4 py-3 rounded-[20px] bg-card text-card-foreground text-left';
  return (
    <div data-chat-pinned className="px-4 pb-2 bg-background shrink-0">
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          aria-label={[t('Open event'), context.title, line, context.place].filter(Boolean).join(', ')}
          className={cn(cls, 'active:scale-[0.99] transition-transform focus:outline-none focus-visible:ring-2 focus-visible:ring-ring')}
        >
          {body}
        </button>
      ) : (
        <div className={cls}>{body}</div>
      )}
    </div>
  );
};

/**
 * A message bubble you can hold (touch) or right-click (mouse) for what can
 * be done with it: Reply, Copy, Report or Delete for everyone. A swipe still replies
 * at once. Holding never opens the system's text menu on the bubble; with a
 * mouse, text that is selected keeps the browser's own menu (Copy).
 */
const HoldForMenu: React.FC<{ enabled: boolean; touch: boolean; onHold: () => void; className?: string; children: React.ReactNode }> = ({
  enabled,
  touch,
  onHold,
  className,
  children,
}) => {
  const press = useLongPress(onHold, { enabled: enabled && touch });
  const mouse = enabled && !touch
    ? {
        onContextMenu: (e: React.MouseEvent) => {
          if (window.getSelection()?.toString()) return;
          e.preventDefault();
          onHold();
        },
      }
    : {};
  return (
    <div {...press} {...mouse} data-hold-reply={enabled && touch ? '' : undefined} className={cn(className, enabled && touch && 'select-none [-webkit-touch-callout:none]')}>
      {children}
    </div>
  );
};
