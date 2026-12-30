import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Search, 
  User, 
  Check,
  ChevronRight,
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
import { EmptyState, NoMatch } from '@/app/components/ui/EmptyState';
import { eventKindOf, type EventKind } from '@/app/components/bw';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { UnreadBadge } from '@/app/components/chat/UnreadBadge';
import { Facts } from '@/app/components/strong/Facts';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { parseLocalDate, showsYear } from '@/lib/dates';
import { ChatItem, ChatFilterType } from '@/app/data/chats';
import { eventTileStyle, type ChatEventKind } from '@/lib/chatEventLook';
import { searchChatsAndMessages, SearchResult } from '@/lib/services/chats';
import { useBlockedIds } from '@/lib/blockedPeople';
import { useRailSearch } from '@/lib/railActions';
import { SwipeRow } from '@/app/components/bw/SwipeRow';
import { dateName, useT } from '@/lib/i18n';
import { daysSince } from '@/lib/chatListTime';
import { useOptionalAuth } from '@/lib/AuthContext';
import { FORM_DRAFTS_CHANGED, formDraftKey, readFormDraft } from '@/lib/formDraft';
import { SaidBeside } from '@/app/components/bw/saidBeside';
import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { ChatStart, type ChatWays, type NewChatTab } from '@/app/components/chat/ChatStart';
import { useSideBySide } from '@/app/components/bw/StartPage';
import { useOfflineMark } from '@/lib/offlineMark';

interface ChatViewProps {
  chatFilter: ChatFilterType;
  setChatFilter: (filter: ChatFilterType) => void;
  chatSearch: string;
  setChatSearch: (search: string) => void;
  filteredChats: ChatItem[];
  unreadCounts?: { all: number; direct: number; band: number; event: number };
  onChatClick?: (chat: ChatItem) => void;
  onStartChat?: (tab?: NewChatTab) => void;
  /** The ways to start one that have somebody to write to (ChatStart). */
  ways?: ChatWays;
  /** Not one chat, on any tab: read, and there is none. */
  noChats?: boolean;
  /** Nothing is open over the tab: on two columns the right one says how to start. */
  resting?: boolean;
  /** Swipe left → Remove. Removes the chat from my list only; nothing is erased (B-2). */
  onDeleteChat?: (chat: ChatItem) => Promise<void> | void;
  /** Tablet, two panes: the chat open beside the list (highlighted). */
  selectedChatUuid?: string | null;
  /** The list is being fetched (no empty state yet). */
  loading?: boolean;
  /** The last fetch failed (offline): the empty state says so. */
  loadFailed?: boolean;
  onRetryLoad?: () => void;
}

const FILTERS = [
  { key: 'all' as const },
  { key: 'direct' as const },
  { key: 'band' as const },
  { key: 'event' as const },
];

/** A row reaches 8 px past the column on both sides, so the open chat's row has room around its words. */
const ROW_ROOM = '-mx-2';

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
          <span data-held-size style={{ '--held-size': '18px' } as React.CSSProperties} className="bw-h3 tracking-[-0.01em]">{chat.initials}</span>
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
  onRetryLoad,
  ways = { direct: true, band: null, event: false },
  noChats = false,
  resting = false,
}) => {
  const t = useT();
  const side = useSideBySide();
  const offline = useOfflineMark();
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
  /** The words `searchResults` answers. */
  const [searchedFor, setSearchedFor] = useState('');
  /** Not every message was searched for them (no signal, or no answer). */
  const [notAll, setNotAll] = useState(false);
  const [searchTry, setSearchTry] = useState(0);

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
      // The same words typed again are searched again.
      setSearchResults([]);
      setSearchedFor('');
      setShowSearchResults(false);
      return;
    }
    
    let live = true;
    const timer = setTimeout(async () => {
      setIsSearching(true);
      const { data, error } = await searchChatsAndMessages(chatSearch, 15);
      // Other words since: their answer is the one to show.
      if (!live) return;
      setSearchResults(data);
      setNotAll(!!error);
      setSearchedFor(chatSearch);
      setShowSearchResults(true);
      setIsSearching(false);
    }, 300);
    
    return () => {
      live = false;
      clearTimeout(timer);
      setIsSearching(false);
    };
  }, [chatSearch, searchTry, loadFailed]);
  
  const answered = chatSearch.length >= 2 && searchedFor === chatSearch;
  /** Nothing in the list nor, once there is an answer, in the messages. One letter looks at the list alone. */
  const noMatch = !!chatSearch.trim() && filteredChats.length === 0 && (chatSearch.length < 2 || (answered && searchResults.length === 0));
  const resultsOpen = showSearchResults && searchResults.length > 0;
  /** What was not searched, beside what was found: tried again when the signal is back. Not twice where the chats didn't load either. */
  const messagesNotSearched = answered && notAll && !loadFailed && (
    <LoadFailed
      compact
      message={t('Couldn’t search all the messages')}
      noSignal={t('No signal. Only the messages kept on this device are searched. The rest are searched when it’s back.')}
      onRetry={() => setSearchTry((n) => n + 1)}
      retrying={isSearching}
      className="my-2"
    />
  );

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

  /** What the chat is about, in words: a band's chat, or an event's kind and day; then whose band, with more than one. */
  const chatFacts = (chat: ChatItem): string[] => {
    const kindName: Record<EventKind, string> = { gig: t('Gig'), rehearsal: t('Rehearsal'), quote: t('Possible gig'), personal: t('Personal'), past: t('Canceled') };
    const of = chat.type === 'band'
      ? [t('Band')]
      : chat.type === 'event'
        ? [
            kindName[eventKindOf({ eventType: chat.eventType })],
            chat.eventDate && dateName(parseLocalDate(chat.eventDate), { weekday: 'short', month: 'short', day: 'numeric', year: showsYear(parseLocalDate(chat.eventDate)) ? 'numeric' : undefined }),
          ]
        : [];
    return [...of, chat.bandLabel].filter((x): x is string => !!x);
  };

  const formatResultDate = (dateString?: string) => {
    if (!dateString) return '';
    const date = new Date(dateString);
    const days = daysSince(date);
    if (days < 1) return t('Today');
    if (days === 1) return t('Yesterday');
    if (days < 7) return t('{count}d ago', { count: days });
    return dateName(date, { month: 'short', day: 'numeric' });
  };


  /** What stands under "Start a conversation": only what is true of the list. */
  const startLine = loading
    ? t('Loading chats')
    : loadFailed
      ? undefined // said under it, with its retry
      : noMatch
        ? undefined // said by the list
        : noChats
          ? t('No chats yet')
          : filteredChats.length === 0 && chatFilter !== 'all'
            ? t('Nothing in “{name}”', { name: filterLabels[chatFilter] })
            : offline
              ? t('You’re offline. Tap a chat to read what is kept on this device.')
              : t('Or tap a chat to read it here.');
  /** No chat at all, on one column: the page itself is the way to start. */
  const startHere = !side && noChats && !loading && !loadFailed && !chatSearch.trim();

  return (
    <motion.div 
      key="chat"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -15 }}
      transition={{ duration: 0.25, ease: "easeInOut" }}
      className="flex flex-col gap-3 relative z-10 min-h-[50vh]"
    >
      {/* ═══ FILTERS ═══ (the picked one has the check; a filter with something new has the red count, as the tab has) */}
      <SegmentedTabs
        variant="chips"
        label={t('Chat filters')}
        value={chatFilter}
        onChange={setChatFilter}
        className="shrink-0 gap-1.5 [&>button]:px-3"
        tabs={FILTERS.map(({ key }) => {
          // The picked filter's list says which chats are unread: no second count over it.
          const count = key === chatFilter ? 0 : unreadCounts[key];
          return {
            value: key,
            label: count > 0 ? <span className="flex items-center gap-1.5">{filterLabels[key]}<UnreadBadge count={count} /></span> : filterLabels[key],
            ariaLabel: count > 0 ? t('{name}, {count} unread', { name: filterLabels[key], count }) : undefined,
          };
        })}
      />

      {/* ═══ SEARCH + NEW CHAT ═══ (on iPhone Duo only the results remain: the field is in the rail) */}
      <div className={cn('relative', searchInRail && !resultsOpen && 'hidden')}>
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
        
        {/* What was found, in the page and above the chats: the last one scrolls clear of the bar and its +. */}
        <AnimatePresence>
          {resultsOpen && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="mt-2 bg-card text-card-foreground rounded-[24px] border border-border max-h-80 overflow-y-auto py-2"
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
                            <span className={cn(LIST_TITLE, 'text-foreground min-w-0')}>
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
              {messagesNotSearched && <div className="px-4">{messagesNotSearched}</div>}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* ═══ CHAT LIST ═══ */}
      <div className="flex flex-col">
        <NoMatch
          read={!loading && !loadFailed}
          when={noMatch}
          query={chatSearch}
          onClear={() => setChatSearch('')}
          filter={chatFilter === 'all' ? null : { name: filterLabels[chatFilter], onClear: () => setChatFilter('all') }}
        />
        {!resultsOpen && messagesNotSearched}
        {filteredChats.length > 0 ? (
          filteredChats.map((chat, i) => {
            const hasUnread = chat.unread > 0;
            const selected = !!selectedChatUuid && chat.uuid === selectedChatUuid;
            const displayName = chat.name;
            const draft = chat.uuid ? drafts.get(chat.uuid) : undefined;
            const facts = chatFacts(chat);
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
                  'relative px-2 py-3.5 cursor-pointer active:scale-[0.99] transition-transform flex items-center gap-3',
                  !(onDeleteChat && chat.uuid) && ROW_ROOM,
                  selected
                    ? 'rounded-[16px] text-foreground bw-row-open'
                    : i < filteredChats.length - 1 && "after:absolute after:inset-x-2 after:bottom-0 after:h-px after:bg-border after:content-['']",
                )}
              >
                <ChatAvatar chat={chat} />

                <div className="flex-1 min-w-0 flex flex-col gap-1">
                  {/* First the name, then the last message, then what the chat is about. */}
                  <div className="flex items-start justify-between gap-3">
                    <h3 className={cn(LIST_TITLE, 'min-w-0 text-foreground')}>{displayName}</h3>
                    <span className={cn('shrink-0 pt-1 bw-label-sm whitespace-nowrap', hasUnread ? 'text-foreground' : 'text-muted-foreground')}>
                      {chat.time}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    {draft ? (
                      <p data-preview className="bw-body-sm min-w-0 truncate text-foreground font-medium">
                        {t('Draft: {text}', { text: draft })}
                      </p>
                    ) : (
                      <p data-preview className={cn('bw-body-sm min-w-0', hasUnread ? 'text-foreground line-clamp-2' : 'text-muted-foreground truncate')}>
                        {chat.lastMessage || t('No messages yet')}
                      </p>
                    )}
                    {hasUnread ? (
                      <UnreadBadge count={chat.unread} large />
                    ) : chat.isLastMessageMine ? (
                      <ReceiptTicks
                        status={chat.lastMessageStatus ?? (chat.isLastMessageRead ? 'read' : 'sent')}
                        className="w-3.5 h-3.5"
                      />
                    ) : null}
                  </div>
                  {facts.length > 0 && (
                    <Facts className="bw-label-sm text-muted-foreground">
                      {facts.map((x) => <span key={x}>{x}</span>)}
                    </Facts>
                  )}
                </div>
                {selected ? <Check className="w-5 h-5 shrink-0" aria-hidden /> : <ChevronRight className="w-5 h-5 shrink-0 text-foreground" aria-hidden />}
              </motion.div>
            );
            // A band chat not opened yet (B-1) has nothing to remove.
            if (!onDeleteChat || !chat.uuid) return row;
            return (
              <SwipeRow
                key={chat.id}
                className={ROW_ROOM}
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
        ) : loading ? (
          <div className="flex items-center justify-center py-16" role="status" aria-label={t('Loading chats')}>
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : loadFailed ? (
          <SaidBeside.Provider value={side && resting ? [t('Could not load your chats')] : []}>
            <LoadFailed message={t('Could not load your chats')} onRetry={onRetryLoad} />
          </SaidBeside.Provider>
        ) : chatSearch.trim() ? null : startHere ? (
          <ChatStart ways={ways} onStart={(tab) => onStartChat?.(tab)} />
        ) : side && noChats ? null /* said beside, with the ways to start */ : !noChats && chatFilter !== 'all' ? (
          <EmptyState title={t('Nothing in “{name}”', { name: filterLabels[chatFilter] })} />
        ) : (
          <EmptyState title={t('No chats yet')}>
            {t('Your band chat is where everyone on the roster talks. Gig chats show up here when you join a gig.')}
          </EmptyState>
        )}
      </div>

      {resting && (
        <ChatStart column ways={ways} onStart={(tab) => onStartChat?.(tab)} line={startLine}>
          {loadFailed && !loading ? <LoadFailed message={t('Could not load your chats')} onRetry={onRetryLoad} /> : undefined}
        </ChatStart>
      )}

      <RemoveChatSheet
        open={!!pendingDelete}
        chatName={pendingDelete?.name}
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
