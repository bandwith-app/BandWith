import { keepCopy, keptRead } from '@/lib/offline/keptCopy';
import { useCopyAsShown } from '@/lib/offline/useCopyAsShown';
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { BLOCKS_CHANGED, withoutBlocked } from '@/lib/blockedPeople';
import { chatsGone, isGone, onChatsGone, type ChatsGone } from '@/lib/chatsGone';
import { onAppResume } from '@/lib/appResume';
import { startCatchUp, startSafetyNetPoll } from '@/lib/safetyNetPoll';
import { createChatSync, CHAT_LIST_FALLBACK_POLL_MS } from '@/lib/chatSync';
import { useAuth } from '@/lib/AuthContext';
import { useFlag } from '@/lib/appFlags';
import { withInserted, withUpdated } from '@/lib/inboxDuplicates';
import { withSeen } from '@/lib/inboxSeen';
import * as bandsService from '@/lib/services/bands';
import * as eventsService from '@/lib/services/events';
import * as quotesService from '@/lib/services/quotes';
import * as songsService from '@/lib/services/songs';
import * as notificationsService from '@/lib/services/notifications';
import * as transactionsService from '@/lib/services/transactions';
import { getMoneyFlow } from '@/lib/services/moneyOverview';
import { MONEY_FLOW_CHANGED, type MoneyFlow } from '@/lib/moneyFlow';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';
import * as chatsService from '@/lib/services/chats';
import { CHAT_OUTBOX_EVENT, type ChatOutboxResult } from '@/lib/chatOutbox';
import { tellUnsentText, type KnownChat } from '@/lib/unsentText';
import * as rehearsalPollsService from '@/lib/services/rehearsalPolls';
import { supabase, getSafeUser } from '@/lib/supabase';
import { getOfflineItem, setOfflineItem, getCacheKey, onCachedRolesChanged } from '@/lib/offline/storage';
import { getPendingMutations } from '@/lib/offline/syncQueue';
import { isDeviceAccount } from '@/lib/deviceAccount';
import { getIsNetworkOnline } from '@/lib/offline/useNetworkStatus';
import { DATE_HOLDS_CHANGED, refreshesDateHolds } from '@/lib/dateHolds';
import { todosChanged } from '@/lib/todos';
import type { PipelineTotal } from '@/lib/quotePipeline';

// ============================================
// CACHE RULES
// ============================================

/**
 * The cache only fills in until the server answers. On a slow device the
 * cache read can land after the fetch: `freshKey` remembers which cache key
 * the server already answered for, so its older rows (maybe read for another
 * role) never replace the fresh ones.
 */
const useFreshKey = () => useRef<string | null>(null);

/**
 * The user's role in a band changed (offline/storage.ts syncCachedRoles):
 * the rows on screen were read for the old role, so fetch them again.
 */
const useRefetchOnRoleChange = (refetch: () => unknown) => {
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;
  useEffect(() => onCachedRolesChanged(() => { void refetchRef.current(); }), []);
};

/** A read that failed is asked again when the signal or the app comes back. */
const useCatchUpWhen = (failed: boolean, refresh: () => unknown) => {
  const ref = useRef(refresh);
  ref.current = refresh;
  useEffect(() => (failed ? startCatchUp(() => ref.current()) : undefined), [failed]);
};

// ============================================
// BANDS HOOKS
// ============================================

export const useBands = () => {
  const { isAuthenticated, user } = useAuth();
  const [bands, setBands] = useState<bandsService.BandWithMembers[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const cacheKey = getCacheKey(user?.id, 'global', 'bands_list');

  useEffect(() => {
    let isMounted = true;
    getOfflineItem<bandsService.BandWithMembers[]>(cacheKey).then((cached) => {
      if (isMounted && cached?.length) {
        setBands(cached);
        setLoading(false);
      }
    }).catch(() => {});
    return () => { isMounted = false; };
  }, [cacheKey]);

  const fetchBands = useCallback(async () => {
    if (!isAuthenticated) { setLoading(false); return; }
    
    const { data, error } = await bandsService.getBands();
    if (data) {
      setBands(data);
      setOfflineItem(cacheKey, data).catch(() => {});
    }
    setError(error);
    setLoading(false);
  }, [isAuthenticated, cacheKey]);

  useEffect(() => {
    fetchBands();
    // Back online or back in front: caught up silently (offline phase 1).
    return startCatchUp(() => fetchBands());
  }, [fetchBands]);

  return { bands, loading, error, refetch: fetchBands };
};

export const useBand = (bandId: string | null) => {
  const { user } = useAuth();
  const [band, setBand] = useState<bandsService.BandWithMembers | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const cacheKey = getCacheKey(user?.id, bandId, 'band_detail');

  useEffect(() => {
    let isMounted = true;
    if (bandId) {
      getOfflineItem<bandsService.BandWithMembers>(cacheKey).then((cached) => {
        if (isMounted && cached) {
          setBand(cached);
          setLoading(false);
        }
      }).catch(() => {});
    }
    return () => { isMounted = false; };
  }, [bandId, cacheKey]);

  const fetchBand = useCallback(async () => {
    if (!bandId) { setLoading(false); return; }
    
    const { data, error } = await bandsService.getBand(bandId);
    if (data) {
      setBand(data);
      setOfflineItem(cacheKey, data).catch(() => {});
    }
    setError(error);
    setLoading(false);
  }, [bandId, cacheKey]);

  useEffect(() => {
    fetchBand();
  }, [fetchBand]);

  const updatePricing = useCallback(async (pricingUpdates: Partial<bandsService.Band>) => {
    if (!bandId) return { data: null, error: new Error('No bandId provided') };
    const res = await bandsService.updateBandPricing(bandId, pricingUpdates);
    if (!res.error) {
      await fetchBand();
    }
    return res;
  }, [bandId, fetchBand]);

  return { band, loading, error, refetch: fetchBand, updatePricing };
};

export const useBandMembers = (bandId: string | null) => {
  const { user } = useAuth();
  const [members, setMembers] = useState<bandsService.BandMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const cacheKey = getCacheKey(user?.id, bandId, 'band_members');
  // The band shown now: answers for a band the user switched away from are dropped.
  const bandRef = useRef(bandId);
  bandRef.current = bandId;

  useEffect(() => {
    let isMounted = true;
    if (bandId) {
      getOfflineItem<bandsService.BandMember[]>(cacheKey).then((cached) => {
        if (isMounted && cached?.length) {
          setMembers(cached);
          setLoading(false);
        }
      }).catch(() => {});
    }
    return () => { isMounted = false; };
  }, [bandId, cacheKey]);

  const fetchMembers = useCallback(async () => {
    if (!bandId) { setLoading(false); return; }
    
    const { data, error } = await bandsService.getBandMembers(bandId);
    if (bandRef.current !== bandId) return;
    if (data) {
      setMembers(data);
      setOfflineItem(cacheKey, data).catch(() => {});
    }
    setError(error);
    setLoading(false);
  }, [bandId, cacheKey]);

  useEffect(() => {
    fetchMembers();
  }, [fetchMembers]);

  return { members, loading, error, refetch: fetchMembers };
};

// ============================================
// EVENTS HOOKS
// ============================================

export const useEvents = (
  bandId: string | string[] | null,
  options?: any,
  /** The band list is known and empty: an empty answer is the truth, not bands still loading. */
  noBands = false,
) => {
  const { user } = useAuth();
  const [events, setEvents] = useState<eventsService.Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  // Dec 20 feedback 303: after a failed read the list is the copy saved on
  // this device; when it was saved (null when not known).
  const [staleSince, setStaleSince] = useState<number | null>(null);
  // The list is an answer, an empty one too: read from the server, or the copy of such a read.
  // Kept with the list it is about: other bands, not known yet.
  const [knownFor, setKnownFor] = useState<string | null>(null);
  const hasLoadedOnce = useRef(false);
  const freshKey = useFreshKey();
  const eventsRef = useRef<eventsService.Event[]>([]);
  eventsRef.current = events;

  const bandKey = Array.isArray(bandId) ? bandId.slice().sort().join(',') : (bandId || 'all');
  const optionsKey = JSON.stringify(options || {});
  const cacheKey = getCacheKey(user?.id, bandKey || 'all', `events_${optionsKey}`);
  const fallbackCacheKey = getCacheKey(user?.id, 'global', `events_fallback_${optionsKey}`);

  // What is asked for now: an answer for another list of bands (none yet, say) that comes late is dropped.
  const askedFor = `${cacheKey} ${noBands}`;
  const askedForRef = useRef(askedFor);
  askedForRef.current = askedFor;

  const mergePendingEvents = useCallback(async (baseEvents: eventsService.Event[]) => {
    try {
      const mutations = await getPendingMutations();
      if (mutations.length === 0) return baseEvents;

      const deletedIds = new Set(
        mutations
          .filter(m => m.type === 'delete_event' && m.payload?.eventId)
          .map(m => m.payload.eventId as string)
      );

      const updatesMap = new Map<string, Partial<eventsService.Event>>();
      mutations
        .filter(m => m.type === 'update_event' && m.payload?.eventId && m.payload?.updates)
        .forEach(m => {
          const prev = updatesMap.get(m.payload.eventId) || {};
          // A waiting edit never shows another status than the server's (older builds queued one).
          const { status: _status, ...updates } = m.payload.updates;
          updatesMap.set(m.payload.eventId, { ...prev, ...updates, _isPendingSync: true });
        });
      // Cancelled with no signal: shown as cancelled, on this device alone.
      mutations
        .filter(m => m.type === 'cancel_gig')
        .forEach(m => updatesMap.set(m.payload.eventId, { ...updatesMap.get(m.payload.eventId), status: 'cancelled', _isPendingSync: true } as Partial<eventsService.Event>));

      const pendingEvents = mutations
        .filter(m => m.type === 'create_event' && m.payload?.eventData)
        .map(m => ({ ...m.payload.eventData, _isPendingSync: true } as eventsService.Event));

      const relevant = pendingEvents.filter(pe => {
        if (deletedIds.has(pe.id)) return false;
        if (!pe.band_id) return true;
        if (Array.isArray(bandId)) return bandId.length === 0 || bandId.includes(pe.band_id);
        if (bandId) return pe.band_id === bandId;
        return true;
      });

      const processedBase = baseEvents
        .filter(e => !deletedIds.has(e.id))
        .map(e => (updatesMap.has(e.id) ? { ...e, ...updatesMap.get(e.id) } : e));

      const existingIds = new Set(processedBase.map(e => e.id));
      const toAdd = relevant
        .filter(pe => !existingIds.has(pe.id))
        .map(pe => (updatesMap.has(pe.id) ? { ...pe, ...updatesMap.get(pe.id) } : pe));

      return [...toAdd, ...processedBase];
    } catch {
      return baseEvents;
    }
  }, [bandId]);

  // Seed from cache immediately on mount or key change
  useEffect(() => {
    let isMounted = true;
    Promise.all([
      getOfflineItem<eventsService.Event[]>(cacheKey),
      getOfflineItem<eventsService.Event[]>(fallbackCacheKey),
    ]).then(async ([cached, fallbackCached]) => {
      if (!isMounted || freshKey.current === cacheKey) return;
      const source = (cached && cached.length > 0) ? cached : fallbackCached;
      if (!source) return;
      const merged = await mergePendingEvents(source);
      if (isMounted && freshKey.current !== cacheKey) {
        setEvents(merged);
        // An empty copy is an answer for these bands only with both: "nothing" asked before the bands
        // were known is saved under its own key alone, other bands' "nothing" under the shared one.
        if (source.length > 0 || (cached && fallbackCached)) setKnownFor(cacheKey);
        hasLoadedOnce.current = true;
        setLoading(false);
      }
    }).catch(() => {});
    return () => { isMounted = false; };
  }, [cacheKey, fallbackCacheKey, mergePendingEvents]);

  /** Whether the events were read from the server. */
  const fetchEvents = useCallback(async (isBackground = false): Promise<boolean> => {
    const resolvedUser = user || (await getSafeUser()).data?.user;
    const hasBands = Array.isArray(bandId) ? bandId.length > 0 : !!bandId;
    if (!hasBands && !resolvedUser) {
      setLoading(false);
      return false;
    }
    
    // Skip visual loading indicator if we already have cached/loaded data
    if (!isBackground && !hasLoadedOnce.current && eventsRef.current.length === 0) {
      setLoading(true);
    }

    if (!getIsNetworkOnline()) {
      const own = await getOfflineItem<eventsService.Event[]>(cacheKey);
      const fallback = await getOfflineItem<eventsService.Event[]>(fallbackCacheKey);
      const cached = own || fallback || eventsRef.current.filter(e => !e._isPendingSync);
      const merged = await mergePendingEvents(cached || []);
      setEvents(merged);
      if (cached.length > 0 || (own && fallback)) setKnownFor(cacheKey);
      if (merged.length > 0) {
        hasLoadedOnce.current = true;
      }
      setLoading(false);
      return false;
    }

    const { data, error: fetchError } = await eventsService.getEvents(bandId || [], {
      ...options,
      userId: resolvedUser?.id,
    });
    if (askedForRef.current !== askedFor) return false;

    if (!fetchError && data) {
      // Guard against overwriting cached band events when bandId is temporarily [] while bands load or offline
      const isEmptyBandArray = Array.isArray(bandId) && bandId.length === 0;
      if (isEmptyBandArray && data.length === 0 && !noBands) {
        const fallback = await getOfflineItem<eventsService.Event[]>(fallbackCacheKey);
        if (fallback && fallback.length > 0) {
          const mergedFallback = await mergePendingEvents(fallback);
          setEvents(mergedFallback);
          hasLoadedOnce.current = true;
          setLoading(false);
          return false;
        }
      }

      const merged = await mergePendingEvents(data);
      setEvents(merged);
      if (data.length > 0 || hasBands || noBands) setKnownFor(cacheKey);
      freshKey.current = cacheKey;
      setOfflineItem(cacheKey, data).catch(() => {});
      setOfflineItem(`${cacheKey}:at`, Date.now()).catch(() => {});
      setStaleSince(null);
      if (data.length > 0 || hasBands || noBands) {
        setOfflineItem(fallbackCacheKey, data).catch(() => {});
      }
      hasLoadedOnce.current = true;
      setError(null);
    } else {
      // Offline or fetch error: preserve cached/current events and merge any newly enqueued offline events
      if (fetchError) {
        setError(fetchError);
        setStaleSince((await getOfflineItem<number>(`${cacheKey}:at`).catch(() => null)) ?? null);
      }
      const cached = (await getOfflineItem<eventsService.Event[]>(cacheKey))
        || (await getOfflineItem<eventsService.Event[]>(fallbackCacheKey))
        || eventsRef.current.filter(e => !e._isPendingSync);
      const merged = await mergePendingEvents(cached || []);
      setEvents(merged);
      if (merged.length > 0) {
        hasLoadedOnce.current = true;
      }
    }
    setLoading(false);
    return !fetchError && !!data;
  }, [bandId, user, optionsKey, cacheKey, fallbackCacheKey, mergePendingEvents, noBands, askedFor]);

  useEffect(() => {
    fetchEvents();
    // Realtime (below) keeps the list fresh; this is only a slow safety net,
    // plus a refresh when the app comes back (src/lib/safetyNetPoll.ts).
    return startSafetyNetPoll(() => fetchEvents(true));
  }, [fetchEvents, bandId]);

  useRefetchOnRoleChange(() => fetchEvents(true));

  // Subscribe to realtime events updates
  useEffect(() => {
    const uniqueChannelName = `events-list-${Math.random().toString(36).substring(2, 9)}`;

    const channel = supabase
      .channel(uniqueChannelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'events',
          filter: Array.isArray(bandId) ? undefined : (bandId ? `band_id=eq.${bandId}` : undefined),
        },
        (change) => {
          // Deleted, also by somebody else: its chat went with it.
          const deleted = change?.eventType === 'DELETE' ? (change.old as { id?: string } | null)?.id : undefined;
          if (deleted) chatsGone({ eventIds: [deleted] });
          // Refetch events on any insert/update/delete (silent background)
          fetchEvents(true);
        }
      )
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') {
          console.log('[useEvents] Realtime subscription status:', status);
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [bandId, fetchEvents]);

  return { events, loading, error, staleSince, known: knownFor === cacheKey, refetch: fetchEvents };
};

export const useEvent = (eventId: string | null) => {
  const { user } = useAuth();
  const [event, setEvent] = useState<eventsService.EventWithMembers | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const cacheKey = getCacheKey(user?.id, 'global', `event_detail_${eventId}`);

  useEffect(() => {
    let isMounted = true;
    if (eventId) {
      getOfflineItem<eventsService.EventWithMembers>(cacheKey).then((cached) => {
        if (isMounted && cached) {
          setEvent(cached);
          setLoading(false);
        }
      }).catch(() => {});
    }
    return () => { isMounted = false; };
  }, [eventId, cacheKey]);

  const fetchEvent = useCallback(async () => {
    if (!eventId) return;
    
    setLoading(true);
    const { data, error } = await eventsService.getEvent(eventId);
    if (data) {
      setEvent(data);
      setOfflineItem(cacheKey, data).catch(() => {});
    }
    setError(error);
    setLoading(false);
  }, [eventId, cacheKey]);

  useEffect(() => {
    fetchEvent();
  }, [fetchEvent]);

  return { event, loading, error, refetch: fetchEvent };
};

export const useUpcomingEvents = (bandId?: string, limit: number = 10) => {
  const { isAuthenticated, user } = useAuth();
  const [events, setEvents] = useState<eventsService.Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const hasLoadedOnce = useRef(false);
  const cacheKey = getCacheKey(user?.id, bandId || 'all', `upcoming_events_${limit}`);

  useEffect(() => {
    let isMounted = true;
    getOfflineItem<eventsService.Event[]>(cacheKey).then((cached) => {
      if (isMounted && cached?.length) {
        setEvents(cached);
        hasLoadedOnce.current = true;
        setLoading(false);
      }
    }).catch(() => {});
    return () => { isMounted = false; };
  }, [cacheKey]);

  const fetchEvents = useCallback(async (isBackground = false) => {
    if (!isAuthenticated) { setLoading(false); return; }
    
    // Skip visual loading indicator during background refreshes
    if (!isBackground || !hasLoadedOnce.current) {
      setLoading(true);
    }
    const { data, error } = await eventsService.getUpcomingEvents(bandId, limit);
    if (data) {
      setEvents(data);
      setOfflineItem(cacheKey, data).catch(() => {});
      hasLoadedOnce.current = true;
    }
    setError(error);
    setLoading(false);
  }, [isAuthenticated, bandId, limit, cacheKey]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  // Subscribe to realtime events updates
  useEffect(() => {
    if (!bandId || (Array.isArray(bandId) && bandId.length === 0)) return;

    const uniqueChannelName = `events-upcoming-${Math.random().toString(36).substring(2, 9)}`;

    const channel = supabase
      .channel(uniqueChannelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'events',
          filter: Array.isArray(bandId) ? undefined : `band_id=eq.${bandId}`,
        },
        () => {
          // Refetch events on any insert/update/delete (silent background)
          fetchEvents(true);
        }
      )
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') {
          console.log('[useUpcomingEvents] Realtime status:', status);
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [bandId, fetchEvents]);

  return { events, loading, error, refetch: fetchEvents };
};

export const useEventStats = (bandId: string | null, year?: number) => {
  const [stats, setStats] = useState<{
    totalEvents: number;
    confirmedEvents: number;
    totalRevenue: number;
    upcomingEvents: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchStats = useCallback(async () => {
    if (!bandId) { setLoading(false); return; }
    
    setLoading(true);
    const { data, error } = await eventsService.getEventStats(bandId, year);
    setStats(data);
    setError(error);
    setLoading(false);
  }, [bandId, year]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  return { stats, loading, error, refetch: fetchStats };
};

// ============================================
// QUOTES HOOKS
// ============================================

export const useQuotes = (
  bandId: string | null,
  options?: Parameters<typeof quotesService.getQuotes>[1]
) => {
  const { user } = useAuth();
  const [quotes, setQuotes] = useState<quotesService.Quote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const cacheKey = getCacheKey(user?.id, bandId, `quotes_${JSON.stringify(options || {})}`);

  useEffect(() => {
    let isMounted = true;
    if (bandId) {
      getOfflineItem<quotesService.Quote[]>(cacheKey).then((cached) => {
        if (isMounted && cached?.length) {
          setQuotes(cached);
          setLoading(false);
        }
      }).catch(() => {});
    }
    return () => { isMounted = false; };
  }, [bandId, cacheKey]);

  const fetchQuotes = useCallback(async (silent = false) => {
    if (!bandId) { setLoading(false); return; }
    
    if (!silent) setLoading(true);
    const { data, error } = await quotesService.getQuotes(bandId, options);
    if (data) {
      setQuotes(data);
      setOfflineItem(cacheKey, data).catch(() => {});
    }
    setError(error);
    setLoading(false);
  }, [bandId, JSON.stringify(options), cacheKey]);

  useEffect(() => {
    fetchQuotes();
    // Back online or back in front: caught up silently (offline phase 1).
    return startCatchUp(() => fetchQuotes(true));
  }, [fetchQuotes]);

  return { quotes, loading, error, refetch: fetchQuotes };
};

export const useQuote = (quoteId: string | null) => {
  const { user } = useAuth();
  const [quote, setQuote] = useState<quotesService.QuoteWithMusicians | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const cacheKey = getCacheKey(user?.id, 'global', `quote_${quoteId}`);

  useEffect(() => {
    let isMounted = true;
    if (quoteId) {
      getOfflineItem<quotesService.QuoteWithMusicians>(cacheKey).then((cached) => {
        if (isMounted && cached) {
          setQuote(cached);
          setLoading(false);
        }
      }).catch(() => {});
    }
    return () => { isMounted = false; };
  }, [quoteId, cacheKey]);

  const fetchQuote = useCallback(async () => {
    if (!quoteId) return;
    
    setLoading(true);
    const { data, error } = await quotesService.getQuote(quoteId);
    if (data) {
      setQuote(data);
      setOfflineItem(cacheKey, data).catch(() => {});
    }
    setError(error);
    setLoading(false);
  }, [quoteId, cacheKey]);

  useEffect(() => {
    fetchQuote();
  }, [fetchQuote]);

  return { quote, loading, error, refetch: fetchQuote };
};

export const useQuoteStats = (bandId: string | null) => {
  const { user } = useAuth();
  const [stats, setStats] = useState<{
    totalQuotes: number;
    pendingQuotes: number;
    acceptedQuotes: number;
    totalPipeline: number;
    acceptedRevenue: number;
    pipeline?: PipelineTotal[];
    /** 12-20 #155: the accepted quotes, one total per currency. */
    accepted?: PipelineTotal[];
    /** The currency of totalPipeline and acceptedRevenue (absent in caches from before). */
    currency?: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const cacheKey = getCacheKey(user?.id, bandId, 'quote_stats');

  useEffect(() => {
    let isMounted = true;
    if (bandId) {
      getOfflineItem<typeof stats>(cacheKey).then((cached) => {
        if (isMounted && cached) {
          setStats(cached);
          setLoading(false);
        }
      }).catch(() => {});
    }
    return () => { isMounted = false; };
  }, [bandId, cacheKey]);

  const fetchStats = useCallback(async () => {
    if (!bandId) { setLoading(false); return; }
    
    setLoading(true);
    const { data, error } = await quotesService.getQuoteStats(bandId);
    if (data) {
      setStats(data);
      setOfflineItem(cacheKey, data).catch(() => {});
    }
    setError(error);
    setLoading(false);
  }, [bandId, cacheKey]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  return { stats, loading, error, refetch: fetchStats };
};

// ============================================
// SONGS HOOKS
// ============================================

export const useSongs = (
  bandId: string | null,
  options?: Parameters<typeof songsService.getSongs>[1]
) => {
  const { user } = useAuth();
  const [songs, setSongs] = useState<songsService.Song[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const cacheKey = getCacheKey(user?.id, bandId, `songs_${JSON.stringify(options || {})}`);

  useEffect(() => {
    let isMounted = true;
    if (bandId) {
      getOfflineItem<songsService.Song[]>(cacheKey).then((cached) => {
        if (isMounted && cached?.length) {
          setSongs(cached);
          setLoading(false);
        }
      }).catch(() => {});
    }
    return () => { isMounted = false; };
  }, [bandId, cacheKey]);

  const fetchSongs = useCallback(async () => {
    if (!bandId) { setLoading(false); return; }
    
    setLoading(true);
    const { data, error } = await songsService.getSongs(bandId, options);
    if (data) {
      setSongs(data);
      setOfflineItem(cacheKey, data).catch(() => {});
    }
    setError(error);
    setLoading(false);
  }, [bandId, JSON.stringify(options), cacheKey]);

  useEffect(() => {
    fetchSongs();
  }, [fetchSongs]);

  return { songs, loading, error, refetch: fetchSongs };
};

export const useSetlists = (
  bandId: string | null,
  options?: Parameters<typeof songsService.getSetlists>[1]
) => {
  const { user } = useAuth();
  const [setlists, setSetlists] = useState<songsService.Setlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const cacheKey = getCacheKey(user?.id, bandId, `setlists_${JSON.stringify(options || {})}`);

  useEffect(() => {
    let isMounted = true;
    if (bandId) {
      getOfflineItem<songsService.Setlist[]>(cacheKey).then((cached) => {
        if (isMounted && cached?.length) {
          setSetlists(cached);
          setLoading(false);
        }
      }).catch(() => {});
    }
    return () => { isMounted = false; };
  }, [bandId, cacheKey]);

  const fetchSetlists = useCallback(async () => {
    if (!bandId) { setLoading(false); return; }
    
    setLoading(true);
    const { data, error } = await songsService.getSetlists(bandId, options);
    if (data) {
      setSetlists(data);
      setOfflineItem(cacheKey, data).catch(() => {});
    }
    setError(error);
    setLoading(false);
  }, [bandId, JSON.stringify(options), cacheKey]);

  useEffect(() => {
    fetchSetlists();
  }, [fetchSetlists]);

  return { setlists, loading, error, refetch: fetchSetlists };
};

export const useSetlist = (setlistId: string | null) => {
  const { user } = useAuth();
  const [setlist, setSetlist] = useState<songsService.SetlistWithSongs | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const cacheKey = getCacheKey(user?.id, 'global', `setlist_${setlistId}`);

  useEffect(() => {
    let isMounted = true;
    if (setlistId) {
      getOfflineItem<songsService.SetlistWithSongs>(cacheKey).then((cached) => {
        if (isMounted && cached) {
          setSetlist(cached);
          setLoading(false);
        }
      }).catch(() => {});
    }
    return () => { isMounted = false; };
  }, [setlistId, cacheKey]);

  const fetchSetlist = useCallback(async () => {
    if (!setlistId) return;
    
    setLoading(true);
    const { data, error } = await songsService.getSetlist(setlistId);
    if (data) {
      setSetlist(data);
      setOfflineItem(cacheKey, data).catch(() => {});
    }
    setError(error);
    setLoading(false);
  }, [setlistId, cacheKey]);

  useEffect(() => {
    fetchSetlist();
  }, [fetchSetlist]);

  return { setlist, loading, error, refetch: fetchSetlist };
};

// ============================================
// NOTIFICATIONS HOOKS
// ============================================

export const useNotifications = (options?: {
  unreadOnly?: boolean;
  limit?: number;
  /** Inbox only: chat rows stay out of the list (and of realtime inserts). */
  excludeChat?: boolean;
  /** Inbox only: unread items older than `limit` come too (up to this many). */
  withOlderUnread?: number;
  onNewEventInvite?: (notification: notificationsService.Notification) => void;
  onNewRehearsalPoll?: (notification: notificationsService.Notification) => void;
}) => {
  const { isAuthenticated, user } = useAuth();
  const userIdRef = useRef(user?.id);
  userIdRef.current = user?.id;
  const [notifications, setNotifications] = useState<notificationsService.Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const hasLoadedOnce = useRef(false);
  const onNewEventInviteRef = useRef(options?.onNewEventInvite);
  onNewEventInviteRef.current = options?.onNewEventInvite;
  const onNewRehearsalPollRef = useRef(options?.onNewRehearsalPoll);
  onNewRehearsalPollRef.current = options?.onNewRehearsalPoll;
  const excludeChatRef = useRef(options?.excludeChat);
  excludeChatRef.current = options?.excludeChat;
  // Kill switch live_pack (docs/flags.md): flipping it asks the list again
  // (the service leaves the "keep it offline" prompts out while it's off).
  const livePackOn = useFlag('live_pack');
  // Lists can come back out of order: one asked for before the list shown now is old.
  const askedRef = useRef(0);
  const shownRef = useRef(0);
  const readAtRef = useRef(0);
  /** The list is the copy kept on this device, from then (no signal). */
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const keptAs = `notifications:${JSON.stringify([options?.limit, options?.excludeChat, options?.unreadOnly, options?.withOlderUnread])}`;
  // Read, removed or arrived since: with no signal the bell opens as it was left.
  /** Whose list, and which, the one shown was read as: another account's is never kept as mine. */
  const loadedAs = useRef<string | null>(null);
  const readAs = `${user?.id}|${keptAs}`;
  useCopyAsShown(keptAs, null, notifications, { fresh: () => loadedAs.current === readAs });

  const fetchNotifications = useCallback(async (isBackground = false) => {
    if (!isAuthenticated) { setLoading(false); return; }
    
    // Skip visual loading indicator during background refreshes
    if (!isBackground || !hasLoadedOnce.current) {
      setLoading(true);
    }
    const turn = ++askedRef.current;
    const askedAt = Date.now();
    const { data, error, incomplete, savedAt: at } = await keptRead(keptAs, null, () => notificationsService.getNotifications(options));
    if (turn < shownRef.current) return;
    if (at) {
      // No signal: the ones seen last on this device, unless this session has read newer ones. Never "read": readAt stays.
      if (!hasLoadedOnce.current && data) {
        setNotifications(userIdRef.current ? withSeen(userIdRef.current, data) : data);
        setSavedAt(at);
      }
      setError(null);
      setLoading(false);
      return;
    }
    if (data) {
      setSavedAt(null);
      shownRef.current = turn;
      // A list that isn't whole says nothing to the icon, also after one that was.
      readAtRef.current = incomplete ? 0 : askedAt;
      setNotifications(data);
      loadedAs.current = readAs;
      hasLoadedOnce.current = true;
    }
    setError(error);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- livePackOn: asked again when it flips
  }, [isAuthenticated, JSON.stringify(options), livePackOn]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  // Somebody blocked: the server took their chat notices away.
  useEffect(() => {
    const again = () => { void fetchNotifications(true); };
    window.addEventListener(BLOCKS_CHANGED, again);
    return () => window.removeEventListener(BLOCKS_CHANGED, again);
  }, [fetchNotifications]);

  // Subscribe to realtime notifications (INSERT and UPDATE)
  useEffect(() => {
    if (!isAuthenticated) { setLoading(false); return; }

    const unsubscribe = notificationsService.subscribeToNotifications(
      // On INSERT - add new notification
      (notification) => {
        console.log('[useNotifications] Realtime INSERT:', notification.title);
        if (excludeChatRef.current && notificationsService.isChatNotificationType(notification.type)) return;
        // A re-sent invite becomes a copy of the one listed (Delete removes both).
        setNotifications(prev => withInserted(prev, notification));
        if (notification.type === 'event_invite' && onNewEventInviteRef.current) {
          onNewEventInviteRef.current(notification);
        }
        if ((notification.type === 'rehearsal_poll' || notification.type === 'rehearsal_proposal') && onNewRehearsalPollRef.current) {
          onNewRehearsalPollRef.current(notification);
        }
        // A date on hold came, changed or is free again (178): the Home card reloads.
        if (refreshesDateHolds(notification.type)) window.dispatchEvent(new CustomEvent(DATE_HOLDS_CHANGED));
        // A to-do given to me: in Home's "Your turn" at once.
        if ((notification.data as { kind?: string } | null)?.kind === 'task') todosChanged();
      },
      // On UPDATE - update existing notification (e.g., marked as read)
      (updatedNotification) => {
        console.log('[useNotifications] Realtime UPDATE:', updatedNotification.id);
        // What was opened here stays opened, whatever this update still says.
        const me = userIdRef.current;
        const [row] = me ? withSeen(me, [updatedNotification]) : [updatedNotification];
        setNotifications(prev => withUpdated(prev, row));
      }
    );

    console.log('[useNotifications] Realtime subscription set up, isAuthenticated:', isAuthenticated);
    return unsubscribe;
  }, [isAuthenticated]);

  // Realtime delivers new notifications; refresh when the app comes back and,
  // as a safety net for a dropped socket, every few minutes.
  useEffect(() => {
    if (!isAuthenticated) { setLoading(false); return; }
    return startSafetyNetPoll(() => fetchNotifications(true));
  }, [isAuthenticated, fetchNotifications]);

  // Off: out of the list at once, before the new answer comes.
  const visible = useSwitchedOffHidden(notifications);
  /** When the list shown was asked of the server; 0: never read. */
  const readAt = useCallback(() => readAtRef.current, []);
  return { notifications: visible, loading, error, savedAt, refetch: fetchNotifications, setNotifications, readAt };
};

/**
 * Kill switch live_pack off (docs/flags.md): its "keep it offline" prompts
 * leave a list at once, the inbox's or a snapshot of it. The same array until
 * the list or the switch changes, so effects keyed on it don't run again.
 */
export function useSwitchedOffHidden<T extends { type?: unknown }>(list: T[]): T[] {
  const livePackOn = useFlag('live_pack');
  return useMemo(() => (livePackOn ? list : list.filter((n) => String(n.type) !== 'live_pack_ready')), [list, livePackOn]);
}

export const useUnreadCount = () => {
  const { isAuthenticated } = useAuth();
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);

  // Kill switch live_pack (docs/flags.md): counted again when it flips.
  const livePackOn = useFlag('live_pack');
  const fetchCount = useCallback(async () => {
    if (!isAuthenticated) { setLoading(false); return; }
    
    setLoading(true);
    const { data } = await notificationsService.getUnreadCount();
    // Not read is not "none": the number stays.
    if (data !== null) setCount(data);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- livePackOn: counted again when it flips
  }, [isAuthenticated, livePackOn]);

  useEffect(() => {
    fetchCount();
  }, [fetchCount]);

  // Subscribe to realtime notifications
  useEffect(() => {
    if (!isAuthenticated) { setLoading(false); return; }

    const unsubscribe = notificationsService.subscribeToNotifications(() => {
      setCount(prev => prev + 1);
    });
    // Back from the background: recount what arrived meanwhile.
    const offResume = onAppResume(() => { fetchCount(); });

    console.log('[useNotifications] Realtime subscription set up, isAuthenticated:', isAuthenticated);
    return () => {
      unsubscribe();
      offResume();
    };
  }, [isAuthenticated, fetchCount]);

  return { count, loading, refetch: fetchCount };
};

// ============================================
// COMBINED DASHBOARD HOOK
// ============================================

export const useDashboardData = (bandId: string | null, userId?: string | null) => {
  const { isAuthenticated, user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const hasLoadedOnce = useRef(false);
  const freshKey = useFreshKey();
  const effectiveUserId = userId || user?.id;
  const cacheKey = getCacheKey(effectiveUserId, bandId, 'dashboard_data');
  const fallbackCacheKey = getCacheKey(effectiveUserId, 'global', 'dashboard_data_fallback');
  /** Goes up when someone's answer, fee or payout changed live (event_members). */
  const [membersNews, setMembersNews] = useState(0);
  
  const [data, setData] = useState<{
    eventStats: {
      totalEvents: number;
      confirmedEvents: number;
      totalRevenue: number;
      /** Fees in other currencies than the band's (Codex rev 2 #6); absent in caches from before. */
      otherRevenue?: Record<string, number>;
      /** The currency of totalRevenue (r3 #6); absent in caches from before. */
      currency?: string | null;
      upcomingEvents: number;
      revenueChange?: number;
    } | null;
    quoteStats: {
      totalQuotes: number;
      pendingQuotes: number;
      acceptedQuotes: number;
      totalPipeline: number;
      acceptedRevenue: number;
      pipeline?: PipelineTotal[];
      /** 12-20 #155: the accepted quotes, one total per currency. */
      accepted?: PipelineTotal[];
      /** The currency of totalPipeline and acceptedRevenue (absent in caches from before). */
      currency?: string | null;
    } | null;
    memberStats: {
      totalEarned: number;
      confirmedFee: number;
      pendingFee: number;
      revenueChange: number;
      confirmedCount: number;
    } | null;
    upcomingEvents: eventsService.Event[];
    recentQuotes: quotesService.Quote[];
    /** Band the data belongs to (the band-agnostic fallback cache needs it). */
    bandId?: string | null;
  }>({
    eventStats: null,
    quoteStats: null,
    memberStats: null,
    upcomingEvents: [],
    recentQuotes: [],
  });
  // The band shown now: answers for a band the user switched away from are dropped.
  const bandIdRef = useRef(bandId);
  bandIdRef.current = bandId;

  // Seed from cache immediately on mount and on a band switch
  useEffect(() => {
    let isMounted = true;
    // Another band: nothing of the previous one (drafts, quote stats) stays on screen.
    setData((prev) => (prev.bandId && bandId && prev.bandId !== bandId
      ? { eventStats: null, quoteStats: null, memberStats: null, upcomingEvents: [], recentQuotes: [], bandId }
      : prev));
    Promise.all([
      getOfflineItem<typeof data>(cacheKey),
      getOfflineItem<typeof data>(fallbackCacheKey),
    ]).then(([cached, fallbackCached]) => {
      if (!isMounted || freshKey.current === cacheKey) return;
      // The fallback is the last band fetched on this device: only for that
      // band, or before the band is known (cold start).
      const fallback = fallbackCached && (!bandId || fallbackCached.bandId === bandId) ? fallbackCached : null;
      const source = (cached && (cached.eventStats || cached.memberStats || cached.upcomingEvents?.length))
        ? cached
        : fallback;
      if (source && (source.eventStats || source.memberStats || source.upcomingEvents?.length)) {
        setData({ ...source, bandId: bandId ?? source.bandId ?? null });
        hasLoadedOnce.current = true;
        setLoading(false);
      }
    }).catch(() => {});
    return () => { isMounted = false; };
  }, [cacheKey, fallbackCacheKey, bandId]);

  const fetchData = useCallback(async (isBackground = false) => {
    if (!isAuthenticated || (!bandId && !userId)) { setLoading(false); return; }

    if (!getIsNetworkOnline()) {
      setLoading(false);
      return;
    }
    
    // Skip visual loading indicator if we already have cached/loaded data
    if (!isBackground && !hasLoadedOnce.current) {
      setLoading(true);
    }
    
    try {
      const promises: Promise<any>[] = [
        bandId ? eventsService.getEventStats(bandId) : Promise.resolve({ data: null, error: null, skipped: true }),
        bandId ? quotesService.getQuoteStats(bandId) : Promise.resolve({ data: null, error: null, skipped: true }),
        bandId ? eventsService.getUpcomingEvents(bandId, 5) : Promise.resolve({ data: [], error: null, skipped: true }),
        bandId ? quotesService.getQuotes(bandId, { limit: 5 }) : Promise.resolve({ data: [], error: null, skipped: true }),
      ];
      if (userId) {
        promises.push(eventsService.getMemberPersonalStats(bandId || null, userId));
      }

      const results = await Promise.all(promises);
      if (bandIdRef.current !== bandId) return;
      const [eventStatsRes, quoteStatsRes, upcomingEventsRes, recentQuotesRes] = results;
      const memberStatsRes = userId ? results[4] : null;

      const hasAnyError = Boolean(
        eventStatsRes?.error ||
        quoteStatsRes?.error ||
        upcomingEventsRes?.error ||
        recentQuotesRes?.error ||
        memberStatsRes?.error
      );
      // Something came from the server: the cache must not replace it now.
      if (results.some((r) => r && !r.error && !r.skipped)) freshKey.current = cacheKey;

      setData(prev => {
        // Parts that failed keep the previous value only if it is this band's.
        if (prev.bandId && bandId && prev.bandId !== bandId) {
          prev = { eventStats: null, quoteStats: null, memberStats: null, upcomingEvents: [], recentQuotes: [], bandId };
        }
        const nextData = {
          bandId: bandId ?? null,
          eventStats: (!eventStatsRes?.error && !eventStatsRes?.skipped && eventStatsRes?.data)
            ? eventStatsRes.data
            : prev.eventStats,
          quoteStats: (!quoteStatsRes?.error && !quoteStatsRes?.skipped && quoteStatsRes?.data)
            ? quoteStatsRes.data
            : prev.quoteStats,
          memberStats: (!memberStatsRes?.error && memberStatsRes?.data)
            ? memberStatsRes.data
            : prev.memberStats,
          upcomingEvents: (!upcomingEventsRes?.error && !upcomingEventsRes?.skipped && upcomingEventsRes?.data)
            ? upcomingEventsRes.data
            : prev.upcomingEvents,
          recentQuotes: (!recentQuotesRes?.error && !recentQuotesRes?.skipped && recentQuotesRes?.data)
            ? recentQuotesRes.data
            : prev.recentQuotes,
        };

        if (!hasAnyError && (nextData.eventStats || nextData.memberStats || nextData.upcomingEvents.length > 0)) {
          setOfflineItem(cacheKey, nextData).catch(() => {});
          setOfflineItem(fallbackCacheKey, nextData).catch(() => {});
        }
        return nextData;
      });

      hasLoadedOnce.current = true;
    } catch (err: any) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, bandId, userId, cacheKey, fallbackCacheKey]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Changes arrive through Realtime (events, event_members below) and when the
  // app comes back; the timer is only a slow safety net. It used to fetch the
  // five dashboard queries every 30 s.
  useEffect(() => {
    if (!bandId) return;
    return startSafetyNetPoll(() => fetchData(true));
  }, [bandId, fetchData]);

  useRefetchOnRoleChange(() => fetchData(true));

  // Subscribe to realtime changes on events table to refresh dashboard when event_members change
  // (event_members changes happen via persistMembers delete+reinsert triggered by event saves)
  useEffect(() => {
    if (!bandId) return;

    const uniqueChannelName = `dash-events-sync-${Math.random().toString(36).substring(2, 9)}`;
    // One refresh per burst: saving an event rewrites its line-up row by row.
    let burst: ReturnType<typeof setTimeout> | null = null;
    let members = false;
    const refresh = () => {
      if (burst) clearTimeout(burst);
      burst = setTimeout(() => {
        burst = null;
        if (members) setMembersNews((n) => n + 1);
        members = false;
        console.log('[useDashboardData] Events or fees changed, refreshing all counters...');
        fetchData(true).catch((err) => {
          console.error('[useDashboardData] Error refreshing:', err);
        });
      }, 800);
    };

    const channel = supabase
      .channel(uniqueChannelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'events',
          filter: Array.isArray(bandId) ? undefined : `band_id=eq.${bandId}`,
        },
        refresh
      )
      // Fees, payouts and line-ups live in event_members (RLS: only rows this
      // user may see), so a fee change shows at once instead of on a timer.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_members' }, () => {
        members = true;
        refresh();
      })
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') {
          console.log('[useDashboardData] Events subscription status:', status);
        } else {
          console.log('[useDashboardData] Events subscription active');
        }
      });

    return () => {
      if (burst) clearTimeout(burst);
      supabase.removeChannel(channel);
    };
  }, [bandId, fetchData]);

  return { data, loading, error, refetch: fetchData, membersNews };
};

// ============================================
// TRANSACTIONS HOOKS
// ============================================

export const useTransactions = (
  bandId: string | null,
  options?: Parameters<typeof transactionsService.getTransactions>[1]
) => {
  const { user } = useAuth();
  const [transactions, setTransactions] = useState<transactionsService.Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const cacheKey = getCacheKey(user?.id, bandId, `txs_${JSON.stringify(options || {})}`);

  useEffect(() => {
    let isMounted = true;
    if (bandId) {
      getOfflineItem<transactionsService.Transaction[]>(cacheKey).then((cached) => {
        if (isMounted && cached?.length) {
          setTransactions(cached);
          setLoading(false);
        }
      }).catch(() => {});
    }
    return () => { isMounted = false; };
  }, [bandId, cacheKey]);

  const fetchTransactions = useCallback(async () => {
    if (!bandId) { setLoading(false); return; }
    
    setLoading(true);
    const { data, error } = await transactionsService.getTransactions(bandId, options);
    if (data) {
      setTransactions(data);
      setOfflineItem(cacheKey, data).catch(() => {});
    }
    setError(error);
    setLoading(false);
  }, [bandId, JSON.stringify(options), cacheKey]);

  useEffect(() => {
    fetchTransactions();
  }, [fetchTransactions]);

  return { transactions, loading, error, refetch: fetchTransactions };
};

export const useFinancialStats = (bandId: string | null, year?: number, month?: number) => {
  const { user } = useAuth();
  const [stats, setStats] = useState<{
    totalIncome: number;
    totalExpenses: number;
    netProfit: number;
    transactionCount: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const cacheKey = getCacheKey(user?.id, bandId, `fin_stats_${year || 'curr'}_${month || 'all'}`);

  useEffect(() => {
    let isMounted = true;
    if (bandId) {
      getOfflineItem<typeof stats>(cacheKey).then((cached) => {
        if (isMounted && cached) {
          setStats(cached);
          setLoading(false);
        }
      }).catch(() => {});
    }
    return () => { isMounted = false; };
  }, [bandId, cacheKey]);

  const fetchStats = useCallback(async () => {
    if (!bandId) { setLoading(false); return; }
    
    setLoading(true);
    const { data, error } = await transactionsService.getFinancialStats(bandId, year, month);
    if (data) {
      setStats(data);
      setOfflineItem(cacheKey, data).catch(() => {});
    }
    setError(error);
    setLoading(false);
  }, [bandId, year, month, cacheKey]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  return { stats, loading, error, refetch: fetchStats };
};

// ============================================
// EXPANDED CARDS DATA HOOKS
// ============================================

export const useExpandedFinanceData = (bandId: string | null) => {
  const { isAuthenticated, user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const cacheKey = getCacheKey(user?.id, bandId, 'expanded_finance_data_v2');
  const freshKey = useFreshKey();
  // The band shown now: answers for a band the user switched away from are dropped.
  const bandRef = useRef(bandId);
  bandRef.current = bandId;
  const lastRead = useRef(0);
  /** The numbers last read, to tell Analytics only when they move. */
  const lastFlow = useRef('');
  
  type FinanceData = {
    /** What came in, went out and is left this year (moneyFlow.ts). */
    flow: MoneyFlow | null;
    recentTransactions: transactionsService.Transaction[];
  };
  const [loaded, setLoaded] = useState<{ key: string; data: FinanceData; savedAt: number | null }>({
    key: cacheKey,
    data: { flow: null, recentTransactions: [] },
    savedAt: null,
  });
  // Another band: its read must not be answered with the old band's totals (M4). The data
  // is dropped the moment the key changes, not only once an effect has run.
  const data: FinanceData = loaded.key === cacheKey ? loaded.data : { flow: null, recentTransactions: [] };
  /** When these totals were read from the server (ms); null for a cached copy (age unknown). */
  const savedAt = loaded.key === cacheKey ? loaded.savedAt : null;
  const setData = (next: FinanceData, at: number | null = null) => setLoaded({ key: cacheKey, data: next, savedAt: at });

  // The band `loading` and `error` speak of: until the effects have run for a new one,
  // they are still the old band's.
  const [statusKey, setStatusKey] = useState(cacheKey);
  const sameKey = statusKey === cacheKey;
  useEffect(() => {
    setStatusKey(cacheKey);
    setError(null);
  }, [cacheKey]);

  useEffect(() => {
    let isMounted = true;
    if (bandId) {
      getOfflineItem<FinanceData>(cacheKey).then((cached) => {
        if (isMounted && freshKey.current !== cacheKey && cached && (cached.flow || cached.recentTransactions?.length)) {
          setData(cached);
          setLoading(false);
        }
      }).catch(() => {});
    }
    return () => { isMounted = false; };
  }, [bandId, cacheKey]);

  const fetchData = useCallback(async () => {
    const read = ++lastRead.current;
    if (!isAuthenticated || !bandId) { setLoading(false); return; }
    // Two reads at once (a payout sent and undone): the one asked last counts, whoever answers last.
    const current = () => bandRef.current === bandId && lastRead.current === read;
    
    setLoading(true);
    
    try {
      const [flowRes, transactionsRes] = await Promise.all([
        getMoneyFlow(bandId),
        transactionsService.getTransactions(bandId, { limit: 10 }),
      ]);
      if (!current()) return;
      // An older entry left out of the totals is listed too: its row says which payment it is.
      const recent = transactionsRes.data || [];
      const once = flowRes.data?.once ?? {};
      const listed = new Set(recent.map((tr) => tr.id));
      let olderRes: Awaited<ReturnType<typeof transactionsService.getTransactions>> = { data: [], error: null };
      if (!flowRes.error && !transactionsRes.error && Object.keys(once).some((id) => !listed.has(id))) {
        olderRes = await transactionsService.getTransactions(bandId, { fromDate: `${flowRes.data!.year}-01-01`, toDate: `${flowRes.data!.year}-12-31` });
        if (!current()) return;
      }

      if (!flowRes.error && !transactionsRes.error && !olderRes.error) {
        const fresh = {
          flow: flowRes.data,
          recentTransactions: [...recent, ...(olderRes.data || []).filter((tr) => once[tr.id] && !listed.has(tr.id))],
        };

        setData(fresh, Date.now());
        const said = JSON.stringify([bandId, fresh.flow]);
        if (said !== lastFlow.current) {
          lastFlow.current = said;
          window.dispatchEvent(new Event(MONEY_FLOW_CHANGED));
        }
        freshKey.current = cacheKey;
        setOfflineItem(cacheKey, fresh).catch(() => {});
        setError(null);
      } else {
        // The old totals stay on screen, but the view is told the read failed.
        setError((flowRes.error || transactionsRes.error || olderRes.error) as Error);
      }
    } catch (err: any) {
      if (current()) setError(err);
    } finally {
      if (current()) setLoading(false);
    }
  }, [isAuthenticated, bandId, cacheKey]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // A payout sent, confirmed or undone on another screen moves these numbers.
  useEffect(() => {
    if (!bandId) return;
    window.addEventListener(PAYOUTS_CHANGED, fetchData);
    return () => window.removeEventListener(PAYOUTS_CHANGED, fetchData);
  }, [bandId, fetchData]);

  useRefetchOnRoleChange(fetchData);

  return { data, loading: sameKey ? loading : true, error: sameKey ? error : null, savedAt, refetch: fetchData };
};

export const useExpandedEventsData = (bandId: string | null, statusFilter?: string[]) => {
  const { isAuthenticated, user } = useAuth();
  const [events, setEvents] = useState<eventsService.Event[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const hasLoadedOnce = useRef(false);
  const cacheKey = getCacheKey(user?.id, bandId, `expanded_events_${JSON.stringify(statusFilter || [])}`);
  // Which list a read failed for, and which one is known (read, or kept on the device; empty too).
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const [knownFor, setKnownFor] = useState<string | null>(null);
  const freshKey = useFreshKey();
  // The band shown now: answers for a band the user switched away from are dropped.
  const bandRef = useRef(bandId);
  bandRef.current = bandId;

  useEffect(() => {
    let isMounted = true;
    if (bandId) {
      getOfflineItem<eventsService.Event[]>(cacheKey).then((cached) => {
        if (isMounted && cached) setKnownFor(cacheKey);
        if (isMounted && freshKey.current !== cacheKey && cached?.length) {
          setEvents(cached);
          hasLoadedOnce.current = true;
          setLoading(false);
        }
      }).catch(() => {});
    }
    return () => { isMounted = false; };
  }, [bandId, cacheKey]);

  const fetchEvents = useCallback(async (isBackground = false) => {
    if (!isAuthenticated || !bandId) { setLoading(false); return; }
    
    // Skip visual loading indicator during background refreshes
    if (!isBackground || !hasLoadedOnce.current) {
      setLoading(true);
    }
    
    try {
      const status = statusFilter as eventsService.EventStatus[] | undefined;
      const { data, error: fetchError } = await eventsService.getEvents(bandId, { 
        status,
        limit: 20 
      });
      if (bandRef.current !== bandId) return;

      if (fetchError) throw fetchError;
      if (data) {
        setEvents(data);
        setKnownFor(cacheKey);
        setFailedFor(null);
        setError(null);
        freshKey.current = cacheKey;
        setOfflineItem(cacheKey, data).catch(() => {});
        hasLoadedOnce.current = true;
      }
    } catch (err: any) {
      if (bandRef.current === bandId) {
        setError(err);
        setFailedFor(cacheKey);
      }
    } finally {
      if (bandRef.current === bandId) setLoading(false);
    }
  }, [isAuthenticated, bandId, JSON.stringify(statusFilter), cacheKey]);

  useEffect(() => {
    fetchEvents();
  }, [fetchEvents]);

  // Subscribe to realtime events updates
  useEffect(() => {
    if (!bandId || (Array.isArray(bandId) && bandId.length === 0)) return;

    const uniqueChannelName = `events-expanded-${Math.random().toString(36).substring(2, 9)}`;

    const channel = supabase
      .channel(uniqueChannelName)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'events',
          filter: Array.isArray(bandId) ? undefined : `band_id=eq.${bandId}`,
        },
        () => {
          // Refetch events on any insert/update/delete (silent background)
          fetchEvents(true);
        }
      )
      .subscribe((status) => {
        if (status !== 'SUBSCRIBED') {
          console.log('[useExpandedEventsData] Realtime status:', status);
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [bandId, fetchEvents]);

  useRefetchOnRoleChange(() => fetchEvents(true));

  useCatchUpWhen(failedFor === cacheKey, () => fetchEvents(true));

  return { events, loading, error, unread: failedFor === cacheKey && knownFor !== cacheKey, refetch: fetchEvents };
};

type QuotesData = {
  /** Null until the band's quotes were read (or a copy of them was on the device). */
  quotes: quotesService.Quote[] | null;
  stats: {
    totalQuotes: number;
    pendingQuotes: number;
    acceptedQuotes: number;
    totalPipeline: number;
    acceptedRevenue: number;
    pipeline?: PipelineTotal[];
    /** 12-20 #155: the accepted quotes, one total per currency. */
    accepted?: PipelineTotal[];
    /** The currency of totalPipeline and acceptedRevenue (absent in caches from before). */
    currency?: string | null;
  } | null;
};
const NO_QUOTES: QuotesData = { quotes: null, stats: null };

/**
 * The band's quotes. A read that failed is said (`error`), and `quotes` stays null when there is
 * nothing to show: never "no quotes" (audit of #754, M1). Kept by band, as useExpandedFinanceData:
 * the old band's quotes go the moment the band changes.
 */
export const useExpandedQuotesData = (bandId: string | null) => {
  const { isAuthenticated, user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const cacheKey = getCacheKey(user?.id, bandId, 'expanded_quotes_data');
  const freshKey = useFreshKey();
  // The band shown now: answers for a band the user switched away from are dropped.
  const bandRef = useRef(bandId);
  bandRef.current = bandId;
  const [loaded, setLoaded] = useState<{ key: string; data: QuotesData }>({ key: cacheKey, data: NO_QUOTES });
  const data = loaded.key === cacheKey ? loaded.data : NO_QUOTES;
  const dataRef = useRef(data);
  dataRef.current = data;

  // The band `loading` and `error` speak of: until the effects have run for a new one, the old one's.
  const [statusKey, setStatusKey] = useState(cacheKey);
  const sameKey = statusKey === cacheKey;
  useEffect(() => {
    setStatusKey(cacheKey);
    setError(null);
  }, [cacheKey]);

  useEffect(() => {
    let isMounted = true;
    if (bandId) {
      getOfflineItem<QuotesData>(cacheKey).then((cached) => {
        if (isMounted && freshKey.current !== cacheKey && cached && (cached.quotes?.length || cached.stats)) {
          setLoaded({ key: cacheKey, data: { quotes: cached.quotes || [], stats: cached.stats || null } });
          setLoading(false);
        }
      }).catch(() => {});
    }
    return () => { isMounted = false; };
  }, [bandId, cacheKey]);

  const fetchData = useCallback(async () => {
    if (!isAuthenticated || !bandId) { setLoading(false); return; }
    
    setLoading(true);
    
    try {
      const [quotesRes, statsRes] = await Promise.all([
        quotesService.getQuotes(bandId),
        quotesService.getQuoteStats(bandId),
      ]);
      if (bandRef.current !== bandId) return;

      if (quotesRes.error) {
        setError(quotesRes.error);
      } else {
        // The totals failing alone never hides the quotes that did load.
        const fresh: QuotesData = {
          quotes: quotesRes.data || [],
          stats: statsRes.error ? dataRef.current.stats : statsRes.data || null,
        };
        setLoaded({ key: cacheKey, data: fresh });
        setError(null);
        freshKey.current = cacheKey;
        setOfflineItem(cacheKey, fresh).catch(() => {});
      }
    } catch (err: any) {
      if (bandRef.current === bandId) setError(err);
    } finally {
      if (bandRef.current === bandId) setLoading(false);
    }
  }, [isAuthenticated, bandId, cacheKey]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useRefetchOnRoleChange(fetchData);
  useCatchUpWhen(sameKey && !!error, fetchData);

  return { quotes: data.quotes, stats: data.stats, loading: sameKey ? loading : true, error: sameKey ? error : null, refetch: fetchData };
};

// ============================================
// CHATS HOOKS
// ============================================

export const useChats = (bandId?: string) => {
  const { isAuthenticated, user } = useAuth();
  const [chats, setChats] = useState<chatsService.ChatWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const shownRef = useRef(chats);
  const triedAgain = useRef(false);
  const againRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(againRef.current), []);
  shownRef.current = chats;
  // Last list on this device (per account), shown offline and while loading.
  const cacheKey = getCacheKey(user?.id, bandId, 'chats_list');
  const freshKey = useFreshKey();
  // The band shown now: answers for a band the user switched away from are dropped.
  const bandRef = useRef(bandId);
  const readAtRef = useRef(0);
  bandRef.current = bandId;
  // Gone since the last list was asked for (src/lib/chatsGone.ts). A chat may come
  // back (its person put back on the gig, a gig made offline sent again under
  // the same id): a list asked for later settles it.
  const goneRef = useRef<ChatsGone[]>([]);
  const asksRef = useRef(0);
  const shownAskRef = useRef(0);
  // Every chat a list had, also once it is gone: whose event it was (src/lib/unsentText.ts).
  const knownRef = useRef(new Map<string, KnownChat>());
  const heardRef = useRef(new Set<string>());
  const know = (list: readonly KnownChat[]) => list.forEach((c) => knownRef.current.set(c.id, { id: c.id, event_id: c.event_id }));

  useEffect(() => {
    let isMounted = true;
    getOfflineItem<chatsService.ChatWithDetails[]>(cacheKey).then((cached) => {
      if (cached?.length) know(cached);
      if (isMounted && freshKey.current !== cacheKey && cached?.length) {
        setChats((prev) => (prev.length ? prev : withoutBlocked(cached, user?.id)));
        setLoading(false);
      }
    }).catch(() => {});
    return () => { isMounted = false; };
  }, [cacheKey, user?.id]);

  const fetchChats = useCallback(async () => {
    if (!isAuthenticated) { setLoading(false); return; }
    
    setLoading(true);
    const askedAt = Date.now();
    const ask = ++asksRef.current;
    const goneBefore = goneRef.current;
    const { data: answer, error, allChatIds } = await chatsService.getChats(bandId);
    if (bandRef.current !== bandId) return;
    // Signed out, or somebody else is in: read under their session my chats look like none, and
    // my messages that weren't sent would go with them (below).
    if (!isDeviceAccount(user?.id)) return;
    // Older than the list shown (two reads crossed): that one knows better.
    if (answer && ask < shownAskRef.current) return;
    // Gone while this answer was on its way: it may still have it.
    const goneSince = goneRef.current.filter((g) => !goneBefore.includes(g));
    const read = answer?.filter((c) => !goneSince.some((g) => isGone(c, g))) ?? answer;
    if (answer) {
      shownAskRef.current = ask;
      goneRef.current = goneSince;
    }
    // A failed refetch (offline, network blip) keeps the list on screen.
    const known = !read?.some((c) => c.unread_unknown);
    // A count that could not be read: the one shown stays.
    const data = known ? read : read!.map((c) => (c.unread_unknown ? { ...c, unread_count: shownRef.current.find((s) => s.id === c.id)?.unread_count ?? 0 } : c));
    if (data) {
      setChats(data);
      if (known) readAtRef.current = Math.max(readAtRef.current, askedAt);
      // Once more in a moment: nothing else asks for them again while the connection holds.
      clearTimeout(againRef.current);
      if (known) triedAgain.current = false;
      else if (!triedAgain.current) {
        triedAgain.current = true;
        againRef.current = setTimeout(() => { void fetchChats(); }, 4000);
      }
      freshKey.current = cacheKey;
      setOfflineItem(cacheKey, data).catch(() => {});
    }
    // "Not sent" messages for a chat this account can no longer use are shown,
    // to copy, only after a complete list (CR6 M3: every chat of the account,
    // whatever band is shown).
    if (data) know(data);
    if (data && allChatIds && user?.id) void tellUnsentText(user.id, allChatIds, knownRef.current, heardRef.current).catch(() => {});
    setError(error);
    setLoading(false);
  }, [isAuthenticated, bandId, cacheKey, user?.id]);

  useEffect(() => {
    fetchChats();
  }, [fetchChats]);

  // A message written offline that its chat no longer takes: is the chat still there?
  useEffect(() => {
    const onRefused = (e: Event) => {
      const r = (e as CustomEvent<ChatOutboxResult>).detail;
      if (r?.userId === user?.id && r?.refused.some((x) => x.denied)) void fetchChats();
    };
    window.addEventListener(CHAT_OUTBOX_EVENT, onRefused);
    return () => window.removeEventListener(CHAT_OUTBOX_EVENT, onRefused);
  }, [fetchChats, user?.id]);

  // Off the list at once, here and in the copy kept on the phone (also when the
  // read that follows fails): no number that opens onto nothing.
  const drop = useCallback((left: (list: chatsService.ChatWithDetails[]) => chatsService.ChatWithDetails[]) => {
    setChats((prev) => left(prev));
    getOfflineItem<chatsService.ChatWithDetails[]>(cacheKey)
      .then((kept) => (kept?.length ? setOfflineItem(cacheKey, left(kept)) : undefined))
      .catch(() => {})
      .then(() => fetchChats());
  }, [cacheKey, fetchChats]);

  // Somebody blocked or unblocked: their direct chat leaves the list or comes back.
  useEffect(() => {
    const again = () => drop((list) => withoutBlocked(list, user?.id));
    window.addEventListener(BLOCKS_CHANGED, again);
    return () => window.removeEventListener(BLOCKS_CHANGED, again);
  }, [drop, user?.id]);

  // An event deleted takes its chat with it (src/lib/chatsGone.ts). Every event
  // deleted by any band is told here: the list is read again only when one of
  // its chats went, once for a whole series.
  useEffect(() => {
    let again: ReturnType<typeof setTimeout> | undefined;
    const off = onChatsGone((now) => {
      // With all that went before: two at once never write each other's chat back.
      const all = [...goneRef.current, now];
      goneRef.current = all;
      now.eventIds?.forEach((id) => heardRef.current.add(id));
      const left = (c: chatsService.ChatWithDetails) => all.some((g) => isGone(c, g));
      const stay = (list: chatsService.ChatWithDetails[]) => (list.some(left) ? list.filter((c) => !left(c)) : list);
      // No list read yet: the one on its way may still have it.
      let went = freshKey.current !== cacheKey || stay(shownRef.current) !== shownRef.current;
      setChats(stay);
      void getOfflineItem<chatsService.ChatWithDetails[]>(cacheKey)
        .then((kept) => {
          if (!kept?.length || stay(kept) === kept) return undefined;
          went = true;
          return setOfflineItem(cacheKey, stay(kept));
        })
        .catch(() => {})
        .then(() => {
          if (!went) return;
          clearTimeout(again);
          again = setTimeout(() => { void fetchChats(); }, 300);
        });
    });
    return () => {
      off();
      clearTimeout(again);
    };
  }, [cacheKey, fetchChats]);

  // Subscribe to new messages for real-time updates
  useEffect(() => {
    if (!isAuthenticated) { setLoading(false); return; }

    // The list (last message, unread badge) follows Realtime. A message that
    // arrived while the socket was down was never refetched (audit 07 #8):
    // now the list is fetched again when the channel (re)joins and slowly
    // while it is down (src/lib/chatSync.ts).
    const sync = createChatSync(fetchChats, CHAT_LIST_FALLBACK_POLL_MS);
    const unsubscribe = chatsService.subscribeToNewMessages(() => {
      // Refetch chats to update last message and unread counts
      fetchChats();
    }, {
      onStatus: (status) => sync.onStatus(status),
      // A message deleted for everyone leaves the list's preview too (Codex audit 12-17 #4).
      onDeleted: () => { fetchChats(); },
    });

    // Ticks in the list: refresh (debounced) when someone receives/reads.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribeReceipts = chatsService.subscribeToReceipts(() => {
      clearTimeout(timer);
      timer = setTimeout(() => { fetchChats(); }, 1200);
    });

    // Back from the background: the realtime connection was asleep, so pick
    // up what arrived meanwhile (and tell senders it reached this device).
    const offResume = onAppResume(() => {
      triedAgain.current = false;
      fetchChats();
    });

    return () => {
      sync.stop();
      unsubscribe();
      unsubscribeReceipts();
      clearTimeout(timer);
      offResume();
    };
  }, [isAuthenticated, fetchChats]);

  /** When this list, every count in it, was asked of the server; 0: never (what the phone kept from last time). */
  const readAt = useCallback(() => (freshKey.current === cacheKey ? readAtRef.current : 0), [cacheKey]);
  return { chats, loading, error, refetch: fetchChats, readAt };
};

export const useChat = (chatId: string | null) => {
  const { isAuthenticated } = useAuth();
  const [chat, setChat] = useState<chatsService.ChatWithDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchChat = useCallback(async () => {
    if (!isAuthenticated || !chatId) { setLoading(false); return; }
    
    setLoading(true);
    const { data, error } = await chatsService.getChat(chatId);
    setChat(data);
    setError(error);
    setLoading(false);
  }, [isAuthenticated, chatId]);

  useEffect(() => {
    fetchChat();
  }, [fetchChat]);

  return { chat, loading, error, refetch: fetchChat };
};

export const useMessages = (chatId: string | null, options?: { limit?: number }) => {
  const { isAuthenticated } = useAuth();
  const [messages, setMessages] = useState<chatsService.Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchMessages = useCallback(async () => {
    if (!isAuthenticated || !chatId) { setLoading(false); return; }
    
    setLoading(true);
    const { data, error } = await chatsService.getMessages(chatId, options);
    setMessages(data || []);
    setError(error);
    setLoading(false);
    
    // Mark chat as read when messages are loaded
    await chatsService.markChatAsRead(chatId);
  }, [isAuthenticated, chatId, JSON.stringify(options)]);

  useEffect(() => {
    fetchMessages();
  }, [fetchMessages]);

  // Subscribe to new messages in this chat
  useEffect(() => {
    if (!isAuthenticated || !chatId) { setLoading(false); return; }

    const unsubscribe = chatsService.subscribeToChat(chatId, (newMessage) => {
      setMessages(prev => [...prev, newMessage]);
      // Mark as read when new message arrives and chat is open
      chatsService.markChatAsRead(chatId);
    });

    return unsubscribe;
  }, [isAuthenticated, chatId]);

  const sendMessage = useCallback(async (content: string) => {
    if (!chatId) return { error: new Error('No chat selected') };
    return await chatsService.sendMessage(chatId, content);
  }, [chatId]);

  return { messages, loading, error, refetch: fetchMessages, sendMessage };
};

// ============================================
// REHEARSAL POLLS HOOKS
// ============================================

export const useRehearsalPolls = (bandId: string | null, userId?: string | null, viewerIsAdmin = false) => {
  const { isAuthenticated } = useAuth();
  const [polls, setPolls] = useState<rehearsalPollsService.RehearsalPoll[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  // Only the latest request lands: switching band while the last band's polls
  // are still loading must not show them on the new band's Home.
  const requestRef = useRef(0);
  const shownBandRef = useRef(bandId);
  const freshForRef = useRef<string | null>(null);
  /** The polls are the copy kept on this device, from then (no signal): read again when it is back. */
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const fetchPolls = useCallback(async () => {
    const request = ++requestRef.current;
    if (!isAuthenticated || !bandId) {
      setPolls([]);
      setError(null);
      setLoading(false);
      return;
    }

    if (shownBandRef.current !== bandId) {
      shownBandRef.current = bandId;
      setPolls([]);
      setError(null);
    }
    setLoading(true);
    const { data, error: fetchErr, savedAt: at } = await keptRead(`polls:${viewerIsAdmin ? 'admin' : 'member'}`, bandId, () => rehearsalPollsService.getRehearsalPolls(bandId, userId, viewerIsAdmin), () => freshForRef.current === bandId);
    if (request !== requestRef.current) return;
    if (data && !at) {
      freshForRef.current = bandId;
      // Each one on its own too: its sheet opens with no signal.
      for (const p of data) void keepCopy(`poll:${p.id}`, null, p);
    }
    setSavedAt(at ?? null);
    // A failed refresh keeps the polls already read.
    if (data) setPolls(data);
    setError(fetchErr);
    setLoading(false);
  }, [isAuthenticated, bandId, userId, viewerIsAdmin]);

  useEffect(() => {
    fetchPolls();
  }, [fetchPolls]);

  // Realtime subscription
  useEffect(() => {
    if (!isAuthenticated || !bandId) return;

    const unsubscribe = rehearsalPollsService.subscribeToRehearsalPolls(bandId, () => {
      fetchPolls();
    });

    return unsubscribe;
  }, [isAuthenticated, bandId, fetchPolls]);

  useCatchUpWhen(!!error || savedAt !== null, fetchPolls);

  return { polls, loading, error, savedAt, refetch: fetchPolls };
};