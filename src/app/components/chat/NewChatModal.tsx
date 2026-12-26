import { LoadFailed } from '@/app/components/bw/LoadFailed';
import { keptRead } from '@/lib/offline/keptCopy';
import { useBackOnline } from '@/app/hooks/useBackOnline';
import { SavedCopyLine } from '@/app/components/bw/LoadFailed';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, 
  Search,
  Loader2,
  ChevronRight,
} from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { Facts } from '@/app/components/strong/Facts';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { EventMark, eventKindOf, IconButton, PillButton } from '@/app/components/bw';
import { RailSheet } from '@/lib/railActions';
import { createChat, chatErrorMessage } from '@/lib/services/chats';
import { getBandMembersForChat, getBands } from '@/lib/services/bands';
import { getEvents } from '@/lib/services/events';
import { supabase } from '@/lib/supabase';
import type { BandWithMembers } from '@/lib/services/bands';
import type { Event } from '@/lib/services/events';
import { personName, personInitials } from '@/lib/personName';
import { useSheetDrag } from '@/app/components/bw/useSheetDrag';
import { useT, intlLocale } from '@/lib/i18n';
import { chatEventGroups } from '@/lib/chatBandRows';
import { parseLocalDate } from '@/lib/dates';
import { instrumentText } from '@/lib/instruments';
import { isCancelledGig, isQuoteRow } from '@/lib/eventStatus';

interface NewChatModalProps {
  onClose: () => void;
  onChatCreated: (chatId: string, details?: { type: 'direct' | 'band' | 'event'; name: string; initials: string; avatarUrl?: string }) => void;
}

interface MemberWithBand {
  id: string;
  email: string;
  full_name?: string;
  avatar_url?: string;
  role?: string;
  instrument?: string;
  bandId: string;
  bandName: string;
}

interface EventWithBand extends Event {
  bandName?: string;
}

type ChatTypeOption = 'direct' | 'band' | 'event';

export const NewChatModal: React.FC<NewChatModalProps> = ({ onClose, onChatCreated }) => {
  const t = useT();
  const drag = useSheetDrag(onClose);
  // The band chat first: the one everyone on the roster shares (B-1).
  const [chatType, setChatType] = useState<ChatTypeOption>('band');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  /** The row being opened. */
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [allMembers, setAllMembers] = useState<MemberWithBand[]>([]);
  const [allBands, setAllBands] = useState<BandWithMembers[]>([]);
  const [allEvents, setAllEvents] = useState<EventWithBand[]>([]);


  /** Something could not be read, now or before: an empty list is not "nobody". */
  const [notRead, setNotRead] = useState(false);
  /** The oldest copy kept on this device among what is shown (no signal). */
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
    const loadAllData = async () => {
      setIsLoading(true);
      setError(null);
      let missing = false;
      let oldest: number | null = null;
      // With no signal, what this device read last: a chat with somebody can still be picked.
      const read = async <T,>(name: string, bandId: string | null, ask: () => Promise<{ data: T | null; error: unknown }>): Promise<T | null> => {
        const res = await keptRead(name, bandId, ask);
        if (res.error || !res.data) missing = true;
        if (res.savedAt) oldest = Math.min(oldest ?? res.savedAt, res.savedAt);
        return res.data;
      };

      try {
        const user = (await supabase.auth.getSession()).data.session?.user;
        const bandsData = await read<BandWithMembers[]>('chat-bands', null, getBands);
        
        if (bandsData) {
          setAllBands(bandsData);

          // Fetch event memberships for the current user to restrict event chats
          let myEventIdSet = new Set<string>();
          if (user?.id) {
            const myMemberships = await read<{ event_id: string; status: string }[]>('chat-my-events', null, async () => {
              const { data, error: failed } = await supabase.from('event_members').select('event_id, status').eq('user_id', user.id);
              return { data, error: failed };
            });
            myEventIdSet = new Set(
              (myMemberships || [])
                .filter((m: any) => m.status !== 'declined')
                .map((m: any) => m.event_id)
            );
          }
          
          const membersPromises = bandsData.map(async (band) => {
            const members = await read('chat-members', band.id, () => getBandMembersForChat(band.id));
            const isUserAdminInBand = band.user_role === 'admin';

            // Members can ONLY text band admins. Admins can text anyone in their band.
            const allowedMembers = (members || []).filter(m => {
              if (isUserAdminInBand) return true;
              return m.role === 'admin';
            });

            return allowedMembers.map(m => ({
              ...m,
              bandId: band.id,
              bandName: band.name
            }));
          });
          
          const allMembersArrays = await Promise.all(membersPromises);
          setAllMembers(allMembersArrays.flat());
          
          const eventsPromises = bandsData.map(async (band) => {
            // Band events only: a personal event has no chat (B-4).
            const events = await read('chat-events', band.id, () => getEvents(band.id, { includePersonal: false }));
            const isUserAdminInBand = band.user_role === 'admin';

            // Members can ONLY text in events they're participating in. Admins can access all band events.
            const allowedEvents = (events || []).filter(e => {
              if (isUserAdminInBand) return true;
              return myEventIdSet.has(e.id);
            });

            // A personal event (no band) is not the band's.
            return allowedEvents.map(e => ({
              ...e,
              bandName: e.band_id ? band.name : undefined
            }));
          });
          
          const allEventsArrays = await Promise.all(eventsPromises);
          setAllEvents(allEventsArrays.flat());
        }
      } catch (err) {
        console.error('Error loading data:', err);
        missing = true;
      }
      if (!alive.current) return;
      setNotRead(missing);
      setSavedAt(oldest);
      setIsLoading(false);
    };
  useEffect(() => {
    void loadAllData();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, and again below
  }, []);
  useBackOnline(loadAllData, notRead || savedAt !== null);

  const filteredMembers = useMemo(() => {
    if (!searchQuery) return allMembers;
    const q = searchQuery.toLowerCase();
    return allMembers.filter(m => 
      m.full_name?.toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q) ||
      m.bandName.toLowerCase().includes(q)
    );
  }, [allMembers, searchQuery]);

  const filteredBands = useMemo(() => {
    if (!searchQuery) return allBands;
    const q = searchQuery.toLowerCase();
    return allBands.filter(b => b.name.toLowerCase().includes(q));
  }, [allBands, searchQuery]);

  const filteredEvents = useMemo(() => {
    if (!searchQuery) return allEvents;
    const q = searchQuery.toLowerCase();
    return allEvents.filter(e => 
      e.title.toLowerCase().includes(q) ||
      e.bandName?.toLowerCase().includes(q)
    );
  }, [allEvents, searchQuery]);

  // B-4: upcoming first (soonest on top), the past behind "Past events".
  const [showPastEvents, setShowPastEvents] = useState(false);
  const eventGroups = useMemo(() => {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return chatEventGroups(filteredEvents, today);
  }, [filteredEvents]);

  const initialsOf = (name?: string, none = '??') => (name || '').split(' ').filter(Boolean).map((n) => n[0]).join('').slice(0, 2).toUpperCase() || none;

  const formatEventDate = (dateStr: string) => {
    // "2026-11-14" is a calendar day: read it in local time, not as UTC
    // midnight (which is the day before west of Greenwich).
    const date = parseLocalDate(dateStr);
    return date.toLocaleDateString(intlLocale(), { 
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined
    });
  };

  /** The BAND tab; with only one band, its chat at once (B-5). */
  const openBandTab = () => {
    if (allBands.length === 1) {
      void openChat('band', allBands[0]);
      return;
    }
    setChatType('band');
    setSearchQuery('');
  };

  /** One tap: the chat with this person, of this band or of this event opens (made on the way if it is new). */
  const openChat = async (type: ChatTypeOption, item: any) => {
    if (opening) return;
    setOpening(`${type}:${item.id}:${item.bandId ?? ''}`);
    setError(null);

    try {
      if (type === 'direct') {
        const { data, error: createError } = await createChat({
          type: 'direct',
          band_id: item.bandId,
          participant_ids: [item.id],
        });
        if (createError) throw createError;
        if (data) onChatCreated(data.id, {
          type: 'direct',
          name: personName(item, 'User'),
          initials: personInitials(item, 'U'),
          avatarUrl: item.avatar_url,
        });
      } else if (type === 'band') {
        const { data, error: createError } = await createChat({
          type: 'band',
          name: item.name,
          band_id: item.id,
          participant_ids: item.members?.map((m: { user_id: string }) => m.user_id) || [],
        });
        if (createError) throw createError;
        const bandName = item.name || 'Band';
        if (data) onChatCreated(data.id, { type: 'band', name: bandName, initials: initialsOf(bandName, 'B') });
      } else {
        const { data, error: createError } = await createChat({
          type: 'event',
          name: item.title,
          band_id: item.band_id || undefined,
          event_id: item.id,
          participant_ids: [],
        });
        if (createError) throw createError;
        const eventTitle = item.title || t('Event');
        if (data) onChatCreated(data.id, { type: 'event', name: eventTitle, initials: initialsOf(eventTitle, 'E') });
      }
    } catch (err: any) {
      setError(chatErrorMessage(err, t('Failed to create chat')));
    }

    if (alive.current) setOpening(null);
  };

  const canMessageAnyMember = allBands.some(b => b.user_role === 'admin');

  /** Every row opens a chat: an arrow at its end, a spinner while it opens. */
  const rowClass = 'w-full min-h-16 py-3 border-b border-foreground/15 last:border-0 flex items-center gap-3 text-left cursor-pointer active:scale-[0.99] transition-transform disabled:opacity-50';
  const rowEnd = (key: string) =>
    opening === key ? <Loader2 className="w-5 h-5 shrink-0 animate-spin" aria-hidden /> : <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />;

  const avatarClass = "w-11 h-11 rounded-full bg-white text-black border-[1.5px] border-border flex items-center justify-center shrink-0 overflow-hidden";
  const avatarInitialsClass = "bw-h3";

  return (
    <>
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.25 }}
        className="bw-rail-sheet fixed inset-0 z-[90] bg-black/50"
        onClick={onClose}
      />

      {/* Bottom sheet, as light or dark as the app */}
      <motion.div
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={{ type: 'tween', duration: 0.35, ease: [0.32, 0.72, 0, 1] }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-chat-title"
        className="bw-rail-sheet bw-sheet-card fixed bottom-0 left-0 right-0 z-[91] bg-background text-foreground rounded-t-[32px] flex flex-col"
        style={{ 
          maxHeight: '85vh',
          paddingBottom: 'calc(var(--safe-bottom) + 16px)',
        }}
        onClick={e => e.stopPropagation()}
        {...drag.sheet}
      >
        {/* Sheet header: grabber, overline, title, close */}
        <div className="flex flex-col items-center gap-3 px-5 pt-3 pb-2 shrink-0" {...drag.handle}>
          <div className="bw-grabber w-10 h-[5px] rounded-[3px] bg-muted-foreground/55" aria-hidden="true" />
          <div className="flex items-center gap-3 w-full">
            <div className="flex-1 min-w-0 flex flex-col gap-1">
              <span className="bw-label-sm text-foreground/85">{t('Start chat')}</span>
              <h2 id="new-chat-title" className="bw-h1 text-foreground">{t('New chat')}</h2>
            </div>
            <RailSheet onClose={onClose} />
            <IconButton label={t('Close')} variant="outline" size="sm" icon={<X />} onClick={onClose} />
          </div>
        </div>

        <div className="flex flex-col gap-3 px-5 pt-4 min-h-0 flex-1">
          <SavedCopyLine savedAt={savedAt} className="shrink-0" />
          {/* Who with: one person, a band, an event */}
          <SegmentedTabs
            variant="chips"
            label={t('Chat type')}
            value={chatType}
            onChange={(v) => {
              setChatType(v);
              setSearchQuery('');
            }}
            className="shrink-0"
            tabs={[
              { value: 'direct' as const, label: t('DIRECT') },
              { value: 'band' as const, label: t('BAND') },
              { value: 'event' as const, label: t('EVENT') },
            ]}
          />

          {/* Search */}
          <div className="bg-field border border-border rounded-full flex items-center px-4 gap-2 h-12 shrink-0">
            <Search className="w-[18px] h-[18px] text-foreground shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={t('Search')}
              placeholder={
                chatType === 'direct' 
                  ? (canMessageAnyMember ? t('Search members…') : t('Search admins…')) 
                  : chatType === 'band' ? t('Search bands…') :
                  t('Search events…')
              }
              className="w-full min-w-0 h-full bg-transparent bw-body-md text-foreground placeholder:text-foreground/70 focus:outline-none"
            />
          </div>

          {/* Error */}
          <AnimatePresence>
            {error && (
              <motion.div 
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="shrink-0"
              >
                <div role="alert" className="px-4 py-3 rounded-[16px] bg-destructive-solid text-white bw-body-sm">
                  {error}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Content Area */}
          <div className="flex-1 overflow-y-auto min-h-0 -mx-5 px-5">
            {isLoading ? (
              <div className="flex items-center justify-center py-16">
                <Loader2 className="w-6 h-6 text-foreground/50 animate-spin" />
              </div>
            ) : notRead && (chatType === 'direct' ? allMembers : chatType === 'band' ? allBands : allEvents).length === 0 ? (
              // Not read, so not "No one else is in your bands yet".
              <LoadFailed message={t('Couldn’t load your band')} onRetry={() => void loadAllData()} />
            ) : (
              <>
                {/* DIRECT TAB */}
                {chatType === 'direct' && (
                  <div className="flex flex-col gap-4">
                    {allBands.map(band => {
                      const bandMembers = filteredMembers.filter(m => m.bandId === band.id);
                      if (bandMembers.length === 0) return null;
                      
                      return (
                        <div key={band.id} className="flex flex-col gap-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="bw-label-sm text-foreground/85 truncate">
                              {band.name}
                            </span>
                            {band.user_role !== 'admin' && (
                              <span className="bw-label-xs text-foreground/85 shrink-0">
                                {t('Admins')}
                              </span>
                            )}
                          </div>
                          
                          <div className="flex flex-col">
                            {bandMembers.map(member => {
                              return (
                                <button
                                  key={`${member.id}-${member.bandId}`}
                                  type="button"
                                  disabled={!!opening}
                                  onClick={() => void openChat('direct', member)}
                                  className={rowClass}
                                >
                                  <div className={avatarClass}>
                                    {member.avatar_url ? (
                                      <img
                                        src={member.avatar_url}
                                        alt={personName(member, '')}
                                        className="w-full h-full object-cover"
                                        onError={(e) => {
                                          e.currentTarget.style.display = 'none';
                                        }}
                                      />
                                    ) : (
                                      <span className={avatarInitialsClass}>{personInitials(member)}</span>
                                    )}
                                  </div>
                                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                                    <p className={cn(LIST_TITLE, 'text-foreground')}>
                                      {personName(member, '')}
                                    </p>
                                    <p className="bw-label-sm text-foreground/70 truncate">
                                      {[member.instrument && instrumentText(member.instrument), member.role === 'admin' ? t('Admin') : !member.instrument && t('Member')].filter(Boolean).join(' · ')}
                                    </p>
                                  </div>
                                  {rowEnd(`direct:${member.id}:${member.bandId}`)}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                    
                    {filteredMembers.length === 0 && searchQuery.trim() ? (
                      <p className="text-center py-12 bw-body-md text-foreground/85">
                        {t('No one matches "{query}".', { query: searchQuery.trim() })}
                      </p>
                    ) : filteredMembers.length === 0 && canMessageAnyMember ? (
                      <p className="text-center py-12 bw-body-md text-foreground/85">
                        {t('No one else is in your bands yet.')}
                      </p>
                    ) : !canMessageAnyMember && (
                      // B-5: what a member can do, not "you can't".
                      <div className={cn('flex flex-col gap-3', filteredMembers.length === 0 && 'py-8 items-center text-center')}>
                        <p className="bw-body-sm text-foreground/85">
                          {t("You can message your band's admins directly. To reach another member, write in the band chat.")}
                        </p>
                        <PillButton variant="outline" size="sm" fullWidth={false} onClick={openBandTab}>
                          {t('Open band chat')}
                        </PillButton>
                      </div>
                    )}
                  </div>
                )}

                {/* BAND TAB */}
                {chatType === 'band' && (
                  <div className="flex flex-col">
                    {filteredBands.map(band => {
                      const memberCount = band.members?.length || 0;
                      
                      return (
                        <button
                          key={band.id}
                          type="button"
                          disabled={!!opening}
                          onClick={() => void openChat('band', band)}
                          className={rowClass}
                        >
                          <div className={avatarClass}>
                            <span className={avatarInitialsClass}>{initialsOf(band.name)}</span>
                          </div>
                          <div className="flex-1 min-w-0 flex flex-col gap-1">
                            <p className={cn(LIST_TITLE, 'text-foreground')}>
                              {band.name}
                            </p>
                            <p className="bw-label-sm text-foreground/70">
                              {memberCount === 1 ? t('{count} member', { count: memberCount }) : t('{count} members', { count: memberCount })}
                            </p>
                          </div>
                          {rowEnd(`band:${band.id}:`)}
                        </button>
                      );
                    })}

                    {filteredBands.length === 0 && (
                      <div className="text-center py-12">
                        <p className="bw-label-md text-foreground/85">{t('NO BANDS FOUND')}</p>
                      </div>
                    )}
                  </div>
                )}

                {/* EVENT TAB */}
                {chatType === 'event' && (
                  <div className="flex flex-col">
                    {[...eventGroups.upcoming, ...(showPastEvents || searchQuery.trim() ? eventGroups.past : [])].map(event => {
                      const startOfToday = new Date();
                      startOfToday.setHours(0, 0, 0, 0);
                      const kind = eventKindOf(event, parseLocalDate(event.event_date) < startOfToday);
                      
                      return (
                        <button
                          key={event.id}
                          type="button"
                          disabled={!!opening}
                          onClick={() => void openChat('event', event)}
                          className={rowClass}
                        >
                          <span className="w-11 h-11 flex items-center justify-center shrink-0">
                            <EventMark kind={kind} size={32} />
                          </span>
                          <div className="flex-1 min-w-0 flex flex-col gap-1">
                            <p className={cn(LIST_TITLE, 'text-foreground')}>
                              {event.title}
                            </p>
                            <Facts className="bw-label-sm text-foreground/70">
                              <span>{event.event_type === 'rehearsal' ? t('Rehearsal') : isCancelledGig(event as { status?: string }) ? t('Canceled') : !event.band_id ? t('Personal') : isQuoteRow(event as { status?: string }) ? t('Possible gig') : t('Gig')}</span>
                              <span>{formatEventDate(event.event_date)}</span>
                              {event.bandName && allBands.length > 1 && <span>{event.bandName}</span>}
                            </Facts>
                          </div>
                          {rowEnd(`event:${event.id}:`)}
                        </button>
                      );
                    })}

                    {eventGroups.past.length > 0 && !showPastEvents && !searchQuery.trim() && (
                      <PillButton variant="outline" size="sm" fullWidth={false} className="self-center my-4" onClick={() => setShowPastEvents(true)}>
                        {t('Past events ({count})', { count: eventGroups.past.length })}
                      </PillButton>
                    )}
                    {filteredEvents.length === 0 && (
                      <div className="text-center py-12 flex flex-col items-center gap-1.5">
                        <p className="bw-label-md text-foreground/85">{t('NO EVENTS FOUND')}</p>
                        <p className="bw-body-sm text-foreground/60">{t('You can only chat in events you are participating in.')}</p>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </motion.div>
    </>
  );
};

export default NewChatModal;
