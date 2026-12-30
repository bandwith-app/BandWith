import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback, useMemo, useRef } from 'react';
import { DATE_HOLDS_CHANGED } from './dateHolds';
import { chatsGone } from './chatsGone';
import { useAuth } from './AuthContext';
import { getBands, getBand, BandWithMembers } from './services/bands';
import { getOfflineItem, setOfflineItem, getCacheKey, syncCachedRoles } from './offline/storage';
import { getBandPricing } from './services/pricing';
import { setActiveCurrency } from './currency';
import { onAppResume } from './appResume';
import { subscribeToNotifications } from './services/notifications';
import { bandsUnchanged, isJoinRequestNews, isRosterChange } from './bandMembership';
import { flushDeletes } from './deferredDelete';
import { LAST_BAND_PREFIX } from './deviceAccount';
import { setBandZones } from './gigTiming';

export type MemberRole = 'admin' | 'member';

/**
 * Last band the user had open, per account. Kept outside the `bw:` offline
 * cache (wiped on sign-out) so signing out and back in reopens the same band
 * instead of whichever band the server lists first.
 */
const lastBandKey = (userId: string) => `${LAST_BAND_PREFIX}${userId}`;
const readLastBand = (userId: string | undefined): string | null => {
  if (!userId) return null;
  try {
    return localStorage.getItem(lastBandKey(userId));
  } catch {
    return null;
  }
};
export const rememberLastBand = (userId: string | undefined, bandId: string | null | undefined) => {
  if (!userId || !bandId) return;
  try {
    localStorage.setItem(lastBandKey(userId), bandId);
  } catch {
    /* storage blocked */
  }
};

/** With no band on the device, how long the first load may take before the retry screen shows. */
const BANDS_WAIT_MS = 12000;
const NO_BANDS: BandWithMembers[] = [];

interface BandContextType {
  bands: BandWithMembers[];
  selectedBand: BandWithMembers | null;
  loading: boolean;
  error: Error | null;
  selectBand: (bandId: string) => void;
  refreshBands: () => Promise<void>;
  /**
   * Reloads the bands and their rosters without a loading state. Lineup,
   * invite and who-plays pickers call it when they open, so someone who just
   * joined (or left) is there without signing out and in again.
   */
  refreshMembers: () => Promise<void>;
  isAdmin: boolean;
  currentMemberRole: MemberRole | null;
}

const BandContext = createContext<BandContextType | undefined>(undefined);

export const useBand = () => {
  const context = useContext(BandContext);
  if (context === undefined) {
    throw new Error('useBand must be used within a BandProvider');
  }
  return context;
};

/** Like useBand, but undefined outside a BandProvider (shared hooks, tests). */
export const useOptionalBand = (): BandContextType | undefined => useContext(BandContext);

/**
 * The Repertoire's other places (2.0): what is inside works on this band, or
 * on My songs, as if it were the open one, with this person's role there. The
 * app's own band stays open around it, and `bands` stays the real ones. No
 * band given: still loading.
 */
export const BandScope: React.FC<{ on: boolean; band: BandWithMembers | null; role?: MemberRole | null; children: ReactNode }> = ({ on, band, role = null, children }) => {
  const outer = useBand();
  const value = useMemo<BandContextType>(
    () => (on ? { ...outer, selectedBand: band, loading: !band, error: null, isAdmin: role === 'admin', currentMemberRole: role } : outer),
    [on, band, role, outer],
  );
  return <BandContext.Provider value={value}>{children}</BandContext.Provider>;
};

interface BandProviderProps {
  children: ReactNode;
}

export const BandProvider: React.FC<BandProviderProps> = ({ children }) => {
  const { isAuthenticated, user } = useAuth();
  // Who is signed in now: an answer asked for before somebody else signed in, or a sign-out, is dropped.
  const userIdRef = useRef(user?.id);
  userIdRef.current = isAuthenticated ? user?.id : undefined;
  const [bands, setBands] = useState<BandWithMembers[]>([]);
  const [selectedBand, setSelectedBand] = useState<BandWithMembers | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const hasLoadedCacheRef = useRef(false);
  /**
   * Account whose band list the server has given (a failed request doesn't
   * count). The copy saved on the device, if read after that, is older: it
   * must not bring back a band the user is no longer in.
   */
  const serverAnsweredForRef = useRef<string | null>(null);
  /** The lists asked for, in order, and the newest that answered: an older one, late, no longer counts (a band joined in between). */
  const askedRef = useRef(0);
  const answeredRef = useRef(0);
  const bandsRef = useRef(bands);
  bandsRef.current = bands;
  // Before the dates below are drawn: whether a gig is over goes by its band's clock too (gigTiming).
  useMemo(() => setBandZones(bands), [bands]);
  /**
   * Account whose band list is known (fetched, or read from its cache, or the
   * fetch failed for good). Until it matches the signed-in user, `loading`
   * stays true: right after a sign-in the app must not take "no bands yet"
   * for "no bands" and send the user through onboarding again.
   */
  const [resolvedFor, setResolvedFor] = useState<string | null>(null);

  const bandsCacheKey = getCacheKey(user?.id, 'global', 'bands_context');
  const selectedBandCacheKey = getCacheKey(user?.id, 'global', 'selected_band_id');

  // Seed bands and selectedBand from offline cache immediately
  useEffect(() => {
    if (!isAuthenticated || !user?.id) return;
    let isMounted = true;
    Promise.all([
      getOfflineItem<BandWithMembers[]>(bandsCacheKey),
      getOfflineItem<string>(selectedBandCacheKey),
    ]).then(([cachedBands, cachedSelectedId]) => {
      if (!isMounted || !cachedBands?.length || serverAnsweredForRef.current === user.id) return;
      hasLoadedCacheRef.current = true;
      setBands(prev => (prev.length > 0 ? prev : cachedBands));
      setSelectedBand(prev => {
        if (prev) return prev;
        if (cachedSelectedId) {
          const match = cachedBands.find(b => b.id === cachedSelectedId);
          if (match) return match;
        }
        return cachedBands[0];
      });
      setResolvedFor(user.id);
      setLoading(false);
    }).catch(() => {});
    return () => { isMounted = false; };
  }, [isAuthenticated, user?.id, bandsCacheKey, selectedBandCacheKey]);

  // Robust RBAC calculation
  const currentMemberRole = useMemo(() => {
    if (!selectedBand) return null;
    return (selectedBand.user_role as MemberRole) || null;
  }, [selectedBand]);

  const isAdmin = useMemo(() => currentMemberRole === 'admin', [currentMemberRole]);

  // Fetch bands when authenticated with retry
  const fetchBands = useCallback(async (retryCount = 0) => {
    if (!isAuthenticated || !user) {
      setBands([]);
      setSelectedBand(null);
      setLoading(false);
      return;
    }

    // Asked again later (a lost connection) for an account that has left meanwhile.
    const here = () => userIdRef.current === user.id;
    // Right after a switch the state still holds the previous account's open band.
    const openBand = resolvedFor === user.id ? selectedBand : null;
    if (!here()) return;

    // Only set loading true on first attempt if we have no data in state or cache
    if (retryCount === 0 && bands.length === 0 && !hasLoadedCacheRef.current) {
      setLoading(true);
    }
    
    // A signal so weak that the request never answers, and nothing stored to
    // show: the retry screen, not a black one. A late answer still opens the app.
    const noAnswer = setTimeout(() => {
      if (!here() || bandsRef.current.length > 0 || hasLoadedCacheRef.current) return;
      setError(new Error('The bands did not load in time'));
      setResolvedFor(user.id);
      setLoading(false);
    }, BANDS_WAIT_MS);

    const asked = ++askedRef.current;
    try {
      const { data, error: fetchError } = await getBands().finally(() => clearTimeout(noAnswer));
      if (!here() || asked < answeredRef.current) return;

      if (fetchError) {
        const errorMsg = fetchError?.message || 'Unknown error';
        const errorCode = (fetchError as any)?.code || 'N/A';
        console.error('Bands fetch error:', { message: errorMsg, code: errorCode });
        
        // Retry on network errors when online
        if (retryCount < 2 && (typeof navigator === 'undefined' || navigator.onLine) && (
          errorMsg.includes('aborted') || 
          errorMsg.includes('fetch') ||
          errorCode === 'PGRST301'
        )) {
          setTimeout(() => fetchBands(retryCount + 1), 500 * (retryCount + 1));
          return;
        }
        
        // Offline / network fallback: preserve cached or current bands instead of wiping to []
        const cachedBands = await getOfflineItem<BandWithMembers[]>(bandsCacheKey);
        const cachedSelectedId = (await getOfflineItem<string>(selectedBandCacheKey)) || readLastBand(user.id);
        if (!here()) return;
        if (cachedBands && cachedBands.length > 0 && serverAnsweredForRef.current !== user.id) {
          setBands(prev => (prev.length > 0 ? prev : cachedBands));
          setSelectedBand(prev => {
            if (prev) return prev;
            if (cachedSelectedId) {
              const found = cachedBands.find(b => b.id === cachedSelectedId);
              if (found) return found;
            }
            return cachedBands[0];
          });
        }
        setError(fetchError);
        setResolvedFor(user.id);
        setLoading(false);
        return;
      }

      const fetchedBands = data || [];
      serverAnsweredForRef.current = user.id;
      answeredRef.current = asked;
      // The cached data was read for the roles of the last band list: a role
      // changed (member made admin, admin made member) drops it, and the data
      // hooks fetch again (offline/storage.ts syncCachedRoles).
      const syncRoles = () => syncCachedRoles(user.id, Object.fromEntries(fetchedBands.map((b) => [b.id, b.user_role || 'member'])));
      // A band I'm no longer in: what this device kept of it goes (offline/leftBands.ts), looked for
      // before a role change clears the copies that say which recordings are whose.
      const looked = import('./offline/leftBands')
        .then(async (m) => {
          const missing = await m.bandsMissing(user.id, fetchedBands.map((b) => b.id));
          return () => m.clearLeftBands(user.id, missing); // with none, only what waited from before
        })
        .catch(() => null);
      const rolesSynced = looked.then(syncRoles).catch(() => false);
      void Promise.all([looked, rolesSynced]).then(([clear]) => clear?.()).catch(() => undefined);
      // Same bands and rosters as on screen: keep the objects, so a refresh
      // (picker opened, app back in front) doesn't redraw or refetch anything.
      if (openBand && bandsUnchanged(bandsRef.current, fetchedBands)) {
        // The first answer since the launch may be this one, after a load that failed.
        // Only if none is known: the user may have switched band while this was asked.
        if (!readLastBand(user.id)) rememberLastBand(user.id, openBand.id);
        // Written again in case a role change just dropped the cache.
        void rolesSynced.then((dropped) => { if (dropped) setOfflineItem(bandsCacheKey, fetchedBands).catch(() => {}); });
        setError(null);
        setResolvedFor(user.id);
        setLoading(false);
        return;
      }
      // C6: a band gone from the list (left, removed): what was asked about its dates is read again, at once.
      const left = bandsRef.current.filter((b) => !fetchedBands.some((f) => f.id === b.id)).map((b) => b.id);
      if (left.length) {
        // Second walk H2: its chats and their unread number go now, on this device.
        chatsGone({ bandIds: left });
        window.setTimeout(() => window.dispatchEvent(new Event(DATE_HOLDS_CHANGED)), 0);
      }
      setBands(fetchedBands);
      // For whoever opens a band as soon as this is over, before it is drawn.
      bandsRef.current = fetchedBands;
      void rolesSynced.then(() => setOfflineItem(bandsCacheKey, fetchedBands).catch(() => {}));
      hasLoadedCacheRef.current = true;

      // Robust auto-selection logic
      if (fetchedBands.length > 0) {
        const cachedSelectedId = await getOfflineItem<string>(selectedBandCacheKey);
        if (!here()) return;
        // After a sign-out the cache is gone: fall back to the band last open on this device.
        const candidates = [openBand?.id, cachedSelectedId, readLastBand(user.id)];
        const updatedSelected = candidates
          .map((id) => (id ? fetchedBands.find(b => b.id === id) : undefined))
          .find(Boolean);
        const nextBand = updatedSelected || fetchedBands[0];
        setSelectedBand(nextBand);
        setOfflineItem(selectedBandCacheKey, nextBand.id).catch(() => {});
        rememberLastBand(user.id, nextBand.id);
      } else {
        setSelectedBand(null);
      }

      setError(null);
      setResolvedFor(user.id);
      setLoading(false);
    } catch (err: any) {
      if (!here()) return;
      if (err?.name !== 'AbortError' && !err?.message?.includes('aborted')) {
        console.error('Error fetching bands:', err);
        setError(err);
      }
      setResolvedFor(user.id);
      setLoading(false);
    }
  }, [isAuthenticated, user, selectedBand, resolvedFor, bands.length, bandsCacheKey, selectedBandCacheKey]);

  // The latest fetchBands, for listeners set up once.
  const fetchBandsRef = useRef(fetchBands);
  fetchBandsRef.current = fetchBands;
  const refreshMembers = useCallback(() => fetchBandsRef.current(), []);

  // Rosters change while the app is open: someone joins with an invite, leaves
  // or is removed. The database tells the rest of the band (member_joined /
  // member_left, migration 046), and the app reloads the rosters then and
  // when it comes back to the front (the notice may have been muted or missed).
  useEffect(() => {
    if (!isAuthenticated || !user?.id) return;
    const joinNews = (n: { type?: string; data?: unknown }) => {
      if (isJoinRequestNews(n.type, n.data as Record<string, unknown> | null | undefined)) window.dispatchEvent(new Event('bw:refresh-invites'));
    };
    const offNotice = subscribeToNotifications((n) => {
      if (isRosterChange(n.type, n.data as Record<string, unknown> | null | undefined)) void fetchBandsRef.current();
      joinNews(n);
    }, joinNews);
    const offResume = onAppResume(() => { void fetchBandsRef.current(); });
    return () => {
      offNotice();
      offResume();
    };
  }, [isAuthenticated, user?.id]);

  useEffect(() => {
    // A new account (or the same one after signing out and in): start clean
    // so nothing from the previous session decides what it sees.
    hasLoadedCacheRef.current = false;
    serverAnsweredForRef.current = null;
    setError(null);
    setBands([]);
    setSelectedBand(null);
    setResolvedFor(null);
    if (isAuthenticated) {
      fetchBands();
    } else {
      setLoading(false);
    }
  }, [isAuthenticated, user?.id]);

  // Keep the app-wide money labels in the selected band's currency.
  const selectedBandId = selectedBand?.id ?? null;
  // U2.5: deletes still waiting for their Undo run before another band shows.
  const lastBandRef = useRef(selectedBandId);
  useEffect(() => {
    if (lastBandRef.current !== selectedBandId) void flushDeletes();
    lastBandRef.current = selectedBandId;
  }, [selectedBandId]);
  useEffect(() => {
    setActiveCurrency((selectedBand as { pricing_currency?: string } | null)?.pricing_currency, selectedBandId, true);
    if (!selectedBandId) return;
    getBandPricing(selectedBandId).catch(() => {});
  }, [selectedBandId]);

  // Select a specific band
  const selectBand = useCallback(async (bandId: string) => {
    // The list as it is now: after a refresh, the caller may still hold this function from before it.
    const existingBand = bandsRef.current.find(b => b.id === bandId);
    if (existingBand) {
      setSelectedBand(existingBand);
      setOfflineItem(selectedBandCacheKey, existingBand.id).catch(() => {});
      rememberLastBand(user?.id, existingBand.id);
      return;
    }

    // With a band on screen it stays there: `loading` is the whole app going black (App).
    const nothingYet = bandsRef.current.length === 0;
    try {
      if (nothingYet) setLoading(true);
      const { data, error: fetchError } = await getBand(bandId);
      if (userIdRef.current !== user?.id) return;
      if (fetchError) throw fetchError;
      if (data) {
        setSelectedBand(data);
        setOfflineItem(selectedBandCacheKey, data.id).catch(() => {});
        rememberLastBand(user?.id, data.id);
        setBands(prev => {
          if (prev.find(b => b.id === bandId)) return prev;
          return [...prev, data];
        });
      }
    } catch (err: any) {
      if (userIdRef.current !== user?.id) return;
      console.error('Error selecting band:', err);
      setError(err);
    } finally {
      if (nothingYet && userIdRef.current === user?.id) setLoading(false);
    }
  }, [selectedBandCacheKey, user?.id]);

  const bandsKnown = !isAuthenticated || !user?.id || resolvedFor === user.id;

  // Until this account's own list is known, none: the first drawing after somebody else
  // signed in still has the previous account's bands in state.
  const value: BandContextType = {
    bands: bandsKnown ? bands : NO_BANDS,
    selectedBand: bandsKnown ? selectedBand : null,
    loading: loading || !bandsKnown,
    error,
    selectBand,
    refreshBands: fetchBands,
    refreshMembers,
    isAdmin: bandsKnown && isAdmin,
    currentMemberRole: bandsKnown ? currentMemberRole : null,
  };

  return <BandContext.Provider value={value}>{children}</BandContext.Provider>;
};

export default BandContext;
