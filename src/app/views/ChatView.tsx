import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Search, 
  User, 
  Music,
  Music2, 
  Mic,
  FileText,
  Calendar as CalendarIcon,
  MessageSquare,
  X,
  Loader2,
  EyeOff,
} from '@/app/components/icons';
import { RemoveChatSheet } from '@/app/components/chat/DeleteChatSheet';
import { haptic } from '@/lib/haptics';
import { ReceiptTicks } from '@/app/components/chat/ReceiptTicks';
import { cn } from '@/app/components/ui/utils';
import { EmptyState } from '@/app/components/ui/EmptyState';
import { eventKindOf, type EventKind } from '@/app/components/bw';
import { ChatItem, ChatFilterType, toTitleCase } from '@/app/data/chats';
import { eventTileStyle, type ChatEventKind } from '@/lib/chatEventLook';
import { searchChatsAndMessages, SearchResult } from '@/lib/services/chats';
import { useBlockedIds } from '@/lib/blockedPeople';
import { useRailSearch } from '@/lib/railActions';
import { SwipeRow } from '@/app/components/bw/SwipeRow';
import { useT, intlLocale } from '@/lib/i18n';
import { useOptionalAuth } from '@/lib/AuthContext';
import { FORM_DRAFTS_CHANGED, formDraftKey, readFormDraft } from '@/lib/formDraft';

interface ChatViewProps {
  chatFilter: ChatFilterType;
  setChatFilter: (filter: ChatFilterType) => void;
  chatSearch: string;
  setChatSearch: (search: string) => void;
  filteredChats: ChatItem[];
  unreadCounts?: { all: number; direct: number; band: number; event: number };
  onChatClick?: (chat: ChatItem) => void;
  onStartChat?: () => void;
  /** Swipe left → Remove. Removes the chat from my list only; nothing is erased (B-2). */
  onDeleteChat?: (chat: ChatItem) => Promise<void> | void;
  /** Tablet, two panes: the chat open beside the list (highlighted). */
  selectedChatUuid?: string | null;
  /** The list is being fetched (no empty state yet). */
  loading?: boolean;
  /** The last fetch failed (offline): the empty state says so. */
  loadFailed?: boolean;
}

const FILTERS = [
  { key: 'all' as const, label: 'ALL' },
  { key: 'direct' as const, label: 'DIRECT' },
  { key: 'band' as const, label: 'BANDS' },
  { key: 'event' as const, label: 'EVENTS' },
];

/** Icon shown on an event chat tile, per event kind (Figma: music / mic / file). */
const EVENT_ICON: Record<EventKind, React.ComponentType<{ className?: string }>> = {
  gig: Music,
  rehearsal: Mic,
  quote: FileText,
  personal: User,
  past: CalendarIcon,
};

/**
 * Leading avatar for a chat row: event chats get a round tile in the event
 * colour, band chats a dark initials disc, direct chats a white initials disc
 * with an online dot.
 */
const ChatAvatar: React.FC<{ chat: ChatItem }> = ({ chat }) => {
  const t = useT();
  if (chat.type === 'event') {
    const kind = eventKindOf({ eventType: chat.eventType }) as ChatEventKind;
    const Icon = EVENT_ICON[kind];
    return (
      <div
        data-testid={`chat-tile-${chat.name}`}
        className="w-11 h-11 rounded-full flex items-center justify-center shrink-0"
        style={eventTileStyle({ kind, past: !!chat.eventPast })}
      >
        <Icon className="w-5 h-5" />
      </div>
    );
  }

  const isBand = chat.type === 'band';
  return (
    <div className="relative shrink-0">
      <div className={cn(
        "w-11 h-11 rounded-full flex items-center justify-center overflow-hidden shrink-0",
        isBand
          ? "bg-surface-inverse text-surface-inverse-foreground"
          : "bg-white text-black border-[1.5px] border-border"
      )}>
        {chat.avatarUrl ? (
          <img
            src={chat.avatarUrl}
            alt={chat.name}
            className="w-full h-full object-cover"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        ) : (
          <span className="bw-h3 tracking-[-0.01em]">{chat.initials}</span>
        )}
      </div>
      {chat.isOnline && (
        <span
          className="absolute -bottom-1 -right-1 w-3 h-3 rounded-full bg-success ring-2 ring-background"
          aria-label={t('Online')}
        />
      )}
    </div>
  );
};

export const ChatView: React.FC<ChatViewProps> = ({
  chatFilter,
  setChatFilter,
  chatSearch,
  setChatSearch,
  filteredChats,
  unreadCounts = { all: 0, direct: 0, band: 0, event: 0 },
  onChatClick,
  onStartChat,
  onDeleteChat,
  selectedChatUuid = null,
  loading = false,
  loadFailed = false,
}) => {
  const t = useT();
  const [openRowId, setOpenRowId] = useState<ChatItem['id'] | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ChatItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Dec 20 feedback 226: a chat with a half-typed message says so on its row
  // (the drafts ChatDetailModal keeps on this device, this account's only).
  const userId = useOptionalAuth()?.user?.id;
  const [draftsVersion, setDraftsVersion] = useState(0);
  useEffect(() => {
    const changed = () => setDraftsVersion((n) => n + 1);
    window.addEventListener(FORM_DRAFTS_CHANGED, changed);
    window.addEventListener('storage', changed);
    return () => {
      window.removeEventListener(FORM_DRAFTS_CHANGED, changed);
      window.removeEventListener('storage', changed);
    };
  }, []);
  const drafts = useMemo(() => {
    const out = new Map<string, string>();
    for (const c of filteredChats) {
      const text = readFormDraft<string>(formDraftKey('chat', userId, c.uuid))?.value;
      const line = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim() : '';
      if (line && c.uuid) out.set(c.uuid, line);
    }
    return out;
    // draftsVersion: a draft was written or cleared.
  }, [filteredChats, userId, draftsVersion]);

  const confirmDelete = async () => {
    if (!pendingDelete || !onDeleteChat) return;
    setDeleting(true);
    try {
      await onDeleteChat(pendingDelete);
      haptic.tap();
    } finally {
      setDeleting(false);
      setPendingDelete(null);
      setOpenRowId(null);
    }
  };

  const [foundResults, setSearchResults] = useState<SearchResult[]>([]);
  // Blocked after the search: what they wrote leaves the results too.
  const blockedIds = useBlockedIds(userId);
  const searchResults = blockedIds.size ? foundResults.filter((r) => !r.message_sender_id || !blockedIds.has(r.message_sender_id)) : foundResults;
  const [isSearching, setIsSearching] = useState(false);
  const [showSearchResults, setShowSearchResults] = useState(false);

  // iPhone Duo: the chat search lives in the side rail (Figma "Duo/Rail Search Field").
  const searchInRail = useRailSearch({
    label: t('Search chats'),
    placeholder: t('Search chats…'),
    base: true,
    value: chatSearch,
    busy: isSearching,
    onChange: setChatSearch,
  });

  // The "+" lives in the screen header (Figma "Chat / Inbox"); Header.tsx signals it.
  useEffect(() => {
    const open = () => onStartChat?.();
    window.addEventListener('bw:new-chat', open);
    return () => window.removeEventListener('bw:new-chat', open);
  }, [onStartChat]);
  
  useEffect(() => {
    if (chatSearch.length < 2) {
      setSearchResults([]);
      setShowSearchResults(false);
      return;
    }
    
    const timer = setTimeout(async () => {
      setIsSearching(true);
      const { data } = await searchChatsAndMessages(chatSearch, 15);
      setSearchResults(data || []);
      setShowSearchResults(true);
      setIsSearching(false);
    }, 300);
    
    return () => clearTimeout(timer);
  }, [chatSearch]);
  
  const handleSearchResultClick = (result: SearchResult) => {
    const chatItem: ChatItem = {
      id: Date.now(),
      uuid: result.chat_id,
      type: (result.chat_type === 'group' ? 'band' : result.chat_type) || 'direct' as any,
      name: result.chat_name || 'Chat',
      initials: (result.chat_name || 'C').substring(0, 2).toUpperCase(),
      lastMessage: result.message_content || '',
      time: '',
      unread: 0,
      status: 'read',
      // A message found: the chat opens at it, not at the end (#227).
      ...(result.type === 'message' && result.message_id
        ? { focusMessage: { id: result.message_id, createdAt: result.message_date, at: Date.now() } }
        : {}),
    };
    onChatClick?.(chatItem);
    setChatSearch('');
    setShowSearchResults(false);
  };
  
  // Pill labels, translated at render (FILTERS keeps the logic keys).
  const filterLabels: Record<ChatFilterType, string> = {
    all: t('ALL'),
    direct: t('DIRECT'),
    band: t('BANDS'),
    event: t('EVENTS'),
  };

  const formatResultDate = (dateString?: string) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const now = new Date();
    const diff = now.getTime() - date.getTime();
    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    if (days === 0) return t('Today');
    if (days === 1) return t('Yesterday');
    if (days < 7) return t('{count}d ago', { count: days });
    return date.toLocaleDateString(intlLocale(), { month: 'short', day: 'numeric' });
  };


  return (
    <motion.div 
      key="chat"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -15 }}
      transition={{ duration: 0.25, ease: "easeInOut" }}
      className="flex flex-col gap-3 relative z-10 min-h-[50vh]"
    >
      {/* ═══ FILTER SELECTORS ═══ */}
      <div className="flex gap-1.5 items-center shrink-0 overflow-x-auto scrollbar-hide -mx-4 px-4" role="tablist" aria-label={t('Chat filters')}>
        {FILTERS.map(({ key, label }) => {
          const count = unreadCounts[key];
          const isActive = chatFilter === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => setChatFilter(key)}
              className={cn(
                "min-h-11 px-4 rounded-full bw-label-sm whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer active:scale-[var(--press-scale,0.97)]",
                isActive
                  ? "bg-surface-inverse text-surface-inverse-foreground"
                  : "border border-foreground/25 text-foreground"
              )}
            >
              <span>{filterLabels[key] ?? label}</span>
              {count > 0 && (
                <span className="opacity-60">{count > 99 ? '99+' : count}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* ═══ SEARCH + NEW CHAT ═══ (on iPhone Duo only the results remain: the field is in the rail) */}
      <div className={cn('relative', searchInRail && !(showSearchResults && searchResults.length > 0) && 'hidden')}>
        {!searchInRail && <div className="flex items-center gap-3">
          <div className="flex-1 min-w-0 h-[52px] bg-field border border-border rounded-full flex items-center px-4 gap-3">
            {isSearching ? (
              <Loader2 className="w-5 h-5 text-muted-foreground animate-spin shrink-0" />
            ) : (
              <Search className="w-5 h-5 text-foreground shrink-0" />
            )}
            <input 
              type="text" 
              placeholder={t('Search chats…')}
              aria-label={t('Search chats')}
              value={chatSearch}
              onChange={(e) => setChatSearch(e.target.value)}
              onFocus={() => chatSearch.length >= 2 && setShowSearchResults(true)}
              className="w-full min-w-0 h-full bg-transparent bw-body-lg text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
            />
            {chatSearch && (
              <button
                type="button"
                onClick={() => {
                  setChatSearch('');
                  setShowSearchResults(false);
                }}
                aria-label={t('Clear search')}
                className="relative after:absolute after:-inset-2 after:content-[''] w-7 h-7 -mr-1 rounded-full flex items-center justify-center hover:bg-foreground/10 shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4 text-muted-foreground" />
              </button>
            )}
          </div>
        </div>}
        
        {/* Search Results Dropdown */}
        <AnimatePresence>
          {showSearchResults && searchResults.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="absolute top-full left-0 right-0 mt-2 bg-card text-card-foreground rounded-[24px] border border-border max-h-80 overflow-y-auto z-50 py-2"
            >
              {['chat', 'participant', 'message'].map(type => {
                const typeResults = searchResults.filter(r => r.type === type);
                if (typeResults.length === 0) return null;
                
                return (
                  <div key={type}>
                    <div className="px-4 pt-2 pb-1 bg-card bw-label-xs text-muted-foreground sticky top-0">
                      {type === 'chat' ? t('CHATS') : type === 'participant' ? t('PEOPLE') : t('MESSAGES')}
                    </div>
                    {typeResults.map((result, i) => (
                      <button
                        key={`${result.chat_id}-${result.message_id || i}`}
                        type="button"
                        onClick={() => handleSearchResultClick(result)}
                        className="w-full px-4 py-2.5 text-left hover:bg-foreground/[0.06] flex items-center gap-3 transition-colors cursor-pointer"
                      >
                        <div className={cn(
                          "w-9 h-9 rounded-full flex items-center justify-center shrink-0",
                          result.type === 'message' ? "bg-field border-[1.5px] border-border text-foreground" :
                          result.chat_type === 'band' ? "bg-surface-inverse text-surface-inverse-foreground" :
                          result.chat_type === 'event' ? "bg-accent-gig text-accent-gig-foreground" :
                          "bg-field border-[1.5px] border-border text-foreground"
                        )}>
                          {result.type === 'message' ? (
                            <MessageSquare className="w-4 h-4" />
                          ) : result.chat_type === 'band' ? (
                            <Music2 className="w-4 h-4" />
                          ) : result.chat_type === 'event' ? (
                            <CalendarIcon className="w-4 h-4" />
                          ) : (
                            <User className="w-4 h-4" />
                          )}
                        </div>
                        
                        <div className="flex-1 min-w-0 flex flex-col gap-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="bw-label-md text-foreground truncate">
                              {result.type === 'participant' ? result.participant_name : result.chat_name}
                            </span>
                            {result.message_date && (
                              <span className="bw-label-xs text-muted-foreground shrink-0">
                                {formatResultDate(result.message_date)}
                              </span>
                            )}
                          </div>
                          {result.type === 'message' && result.message_content && (
                            <p className="bw-body-sm text-muted-foreground truncate">
                              <span className="text-foreground">{result.message_sender}:</span> {result.message_content}
                            </p>
                          )}
                          {result.type === 'participant' && (
                            <p className="bw-body-sm text-muted-foreground truncate">
                              {t('in {chat}', { chat: result.chat_name ?? '' })}
                            </p>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ═══ CHAT LIST ═══ */}
      <div className="flex flex-col">
        {filteredChats.length > 0 ? (
          filteredChats.map((chat, i) => {
            const hasUnread = chat.unread > 0;
            const selected = !!selectedChatUuid && chat.uuid === selectedChatUuid;
            const displayName = toTitleCase(chat.name);
            const draft = chat.uuid ? drafts.get(chat.uuid) : undefined;
            const row = (
              <motion.div 
                key={chat.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.02 }}
                onClick={() => onChatClick?.(chat)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onChatClick?.(chat);
                  }
                }}
                aria-label={hasUnread ? t('{name}, {count} unread', { name: displayName, count: chat.unread }) : displayName}
                aria-current={selected ? 'true' : undefined}
                className={cn(
                  'py-3 cursor-pointer active:scale-[0.99] transition-transform flex items-center gap-3',
                  selected && '-mx-3 px-3 rounded-[16px] bg-foreground/[0.06]',
                )}
              >
                <ChatAvatar chat={chat} />

                <div className="flex-1 min-w-0 flex flex-col gap-1">
                  {/* Top row: name + time */}
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="bw-label-md text-foreground truncate">
                      {displayName}
                      {chat.type === 'band' && <span> · {t('Band')}</span>}
                      {chat.bandLabel && (
                        <span className="text-muted-foreground"> · {chat.bandLabel}</span>
                      )}
                    </h3>
                    <span className={cn(
                      "bw-label-sm whitespace-nowrap shrink-0",
                      hasUnread ? "text-foreground" : "text-muted-foreground"
                    )}>
                      {chat.time || t('now')}
                    </span>
                  </div>

                  {/* Bottom row: last message + unread badge / read state */}
                  <div className="flex items-center gap-2">
                    {draft ? (
                      <p className="bw-body-sm flex-1 min-w-0 truncate text-foreground font-medium">
                        {t('Draft: {text}', { text: draft })}
                      </p>
                    ) : (
                      <p className={cn(
                        "bw-body-sm flex-1 min-w-0",
                        hasUnread ? "text-foreground line-clamp-2" : "text-muted-foreground truncate"
                      )}>
                        {chat.lastMessage || t('No messages yet')}
                      </p>
                    )}

                    {hasUnread ? (
                      <span className="bg-accent text-accent-foreground bw-label-xs h-5 min-w-5 px-1.5 rounded-full inline-flex items-center justify-center shrink-0">
                        {chat.unread > 99 ? '99+' : chat.unread}
                      </span>
                    ) : chat.isLastMessageMine ? (
                      <ReceiptTicks
                        status={chat.lastMessageStatus ?? (chat.isLastMessageRead ? 'read' : 'sent')}
                        className="w-3.5 h-3.5"
                      />
                    ) : null}
                  </div>
                </div>
              </motion.div>
            );
            // A band chat not opened yet (B-1) has nothing to remove.
            if (!onDeleteChat || !chat.uuid) return row;
            return (
              <SwipeRow
                key={chat.id}
                deleteLabel={t('Remove {name} from your list', { name: displayName })}
                actionText={t('Remove')}
                actionIcon={<EyeOff className="w-5 h-5" aria-hidden />}
                actionClassName="bg-foreground text-background"
                open={openRowId === chat.id}
                onOpenChange={(o) => setOpenRowId(o ? chat.id : null)}
                onDelete={() => setPendingDelete(chat)}
              >
                {row}
              </SwipeRow>
            );
          })
        ) : loading && !chatSearch.trim() ? (
          <div className="flex items-center justify-center py-16" role="status" aria-label={t('Loading chats')}>
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <EmptyState
            icon={<MessageSquare className="w-8 h-8" />}
            title={loadFailed ? t('Could not load your chats') : chatSearch.trim() ? t('No chats or messages match.') : t('No chats yet')}
            description={loadFailed ? t('Check your connection and try again.') : chatSearch.trim() ? t('Try another name or word.') : t('Your band chat is where everyone on the roster talks. Gig chats show up here when you join a gig.')}
            action={!loadFailed && !chatSearch.trim() && onStartChat ? { label: t('New chat'), onClick: onStartChat } : undefined}
          />
        )}
      </div>

      <RemoveChatSheet
        open={!!pendingDelete}
        chatName={pendingDelete ? toTitleCase(pendingDelete.name) : undefined}
        removing={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
      />

      {/* Bottom clearance spacer ensuring last chat cleanly clears floating navbar */}
      <div
        className="bw-end-spacer shrink-0 pointer-events-none"
        style={{ height: 'var(--content-bottom-clearance, 136px)' }}
        aria-hidden="true"
      />
    </motion.div>
  );
};
