import React, { useCallback, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { EyeOff } from '@/app/components/icons';
import { NewBadge, useOptionalNewBadge } from '@/app/components/onboarding/NewBadge';
import { Metric, SectionHeader, ActionTile, UpcomingRow, eventKindOf, BwSheet } from '@/app/components/bw';
import { cn } from '@/app/components/ui/utils';
import { HomeSkeleton } from '@/app/components/ui/HomeSkeleton';
import { dashboardContainerVariants, dashboardItemVariants } from '@/styles/motion';
import { QUICK_ACTIONS } from '@/app/data/metrics';
import { EventItem } from '@/app/data/events';
import { Band } from '@/app/data/bands';
import { ExpandedCardType } from '@/app/types';
import { useBand } from '@/lib/BandContext';
import { useT, dateName, intlLocale, localDecimal, getLocale } from '@/lib/i18n';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';
import { canVoteInPoll } from '@/lib/pollPermissions';
import { parseLocalDate } from '@/lib/dates';
import { useEventDrafts, type EventDraft } from '@/lib/wizardDrafts';
import { getActiveSymbol as sym, useCurrency } from '@/lib/currency';
import { BandDeskMode, useLaptopPose, type DeskActionItem, type DeskGig } from '@/app/components/duo';
import { shortDay } from '@/app/components/dashboard/ToPractiseCard';
import { useBandNotes } from '@/app/components/event/useBandNotes';
import { useBandFlag } from '@/lib/flags';
import { splitHidden, toPractise } from '@/lib/toPractise';
import { openToPractise } from '@/lib/toPractisePage';
import { openSongPage } from '@/lib/services/rehearsalNotes';
import { repeatDates } from '@/lib/recurrence';
import { usePayoutsStatus } from '@/app/hooks/usePayoutsDue';
import { money } from '@/lib/currency';
import { isSkippedOccurrence } from '@/lib/recurrenceSkips';
import { LaunchNoticeCard } from '@/app/components/plans/LaunchNoticeCard';
import { PlanEndingCard } from '@/app/components/plans/PlanEndingCard';
import { DateHoldCard } from '@/app/components/dashboard/DateHoldCard';
import { useMyDateHolds, useMyQuoteReminders } from '@/app/hooks/useDateHolds';
import { ackQuoteReminder, confirmedEventIds, shownReminders } from '@/lib/quoteReminders';
import { holdDay, holdPlace, holdTime } from '@/lib/dateHolds';
import { yourTurn, TURN_PHONE_LIMIT } from '@/lib/yourTurn';
import { YourTurnList, type YourTurnHandlers } from '@/app/components/home/YourTurnList';
import { NextUpCard, NextUpEmpty, type NextUpKind } from '@/app/components/home/NextUpCard';
import { bandMarks } from '@/lib/bandColor';
import { ComingUpList, type ComingUpItem } from '@/app/components/home/ComingUpList';
import { GetStarted, useBandSongCount } from '@/app/components/home/GetStarted';
import { HomeLabel } from '@/app/components/home/HomeLabel';
import { clockLabel } from '@/lib/clock';
import { collapseResidencyNights } from '@/lib/residency';
import { useResidencyProblems } from '@/app/components/residency/useResidencyProblems';


interface DashboardData {
  eventStats: {
    totalEvents: number;
    confirmedEvents: number;
    totalRevenue: number;
    upcomingEvents: number;
    revenueChange?: number;
    /** This year's fees of the admin's own personal gigs: never in totalRevenue (A-1). */
    personalRevenue?: number;
  } | null;
  quoteStats: {
    totalQuotes: number;
    pendingQuotes: number;
    acceptedQuotes: number;
    totalPipeline: number;
    acceptedRevenue: number;
  } | null;
  memberStats?: {
    totalEarned: number;
    confirmedFee: number;
    pendingFee: number;
    revenueChange: number;
    confirmedCount: number;
    /** The year PLAYED counts (lib/homeMoney). */
    year?: number;
  } | null;
  upcomingEvents: any[];
  recentQuotes: any[];
}

interface HomeViewProps {
  selectedBand: Band;
  expandedCard: ExpandedCardType;
  setExpandedCard: (card: ExpandedCardType) => void;
  upcomingRehearsals: EventItem[];
  currentRehearsal: EventItem | null;
  onRehearsalClick: () => void;
  isHidden: boolean;
  dashboardData?: DashboardData;
  dashboardLoading?: boolean;
  onQuickAction?: (action: string) => void;
  onViewChange?: (tab: string) => void;
  onFilterEvents?: (filter: string) => void;
  /** date: the date tapped, for one date of a repeating rehearsal (Codex #297 B1). */
  onSelectEvent?: (eventId: string, date?: string) => void;
  /** 250: open a residency's page. */
  onOpenResidency?: (seriesId: string) => void;
  /** "Go live" on the next gig: opens it in Stage mode. */
  onGoLive?: (eventId: string) => void;
  isAdmin?: boolean;
  isSolo?: boolean;  // PLG: Solo mode hides collaborative features
  rehearsalPolls?: RehearsalPoll[];
  onConvertProposal?: (poll: RehearsalPoll) => void;
  onPollUpdated?: () => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
  currentUserId?: string;
  /** Member's own fee per event id (event_members.fee). Empty for admins. */
  userFeeMap?: Record<string, number>;
  /** Opens the Identity hub "Band assets & workflows" (Quick actions ↗). */
  onOpenAllAssets?: () => void;
  /** Opens Settings → Plan (the launch notice, paid plans P3a). */
  onOpenPlan?: () => void;
  // ── iPhone Duo · Laptop pose (BandDeskMode) ──
  /** Line-up per event id (AuthenticatedApp `eventMembersMap`): the poster's names and pending RSVPs. */
  eventMembersMap?: Record<string, { name: string; userId?: string; status?: string }[]>;
  /** Opens a rehearsal poll (vote sheet) from the Band desk's action items. */
  onOpenPoll?: (poll: RehearsalPoll) => void;
  onCreateGig?: () => void;
  onCreateRehearsal?: () => void;
  onCreateQuote?: () => void;
  onCreateTask?: () => void;
  /** Reopens an unfinished "New gig" saved as a draft. */
  onOpenEventDraft?: (draft: EventDraft) => void;
  /** "Review payouts": opens the gig on its Fee & payouts sheet. */
  onReviewPayouts?: (eventId: string) => void;
  /** A quote accepted (246): opens it on the quotes card, where its gig is made. */
  onOpenQuote?: (quoteId: string) => void;
  /** Members: "My money", their own pay in this band (a gig to show first). */
  onOpenMyMoney?: (eventId?: string) => void;
  /** Admins: a series ending in two weeks, 3 more months (owner request Dec 15). */
  onExtendSeries?: (eventId: string) => void;
}

const formatEventTime = (timeStr?: string): string => {
  if (!timeStr) return '';
  const match = timeStr.match(/^(\d{1,2}):(\d{2})/);
  if (match) {
    let h = parseInt(match[1]);
    const m = parseInt(match[2]);
    // 24-hour clock outside English ("21:00"); English keeps "9 PM".
    if (getLocale() !== 'en') return `${String(h).padStart(2, '0')}:${match[2]}`;
    const ampm = h >= 12 ? 'PM' : 'AM';
    if (h > 12) h -= 12;
    if (h === 0) h = 12;
    return m > 0 ? `${h}:${match[2]} ${ampm}` : `${h} ${ampm}`;
  }
  return timeStr;
};

const toTitleCase = (str?: string | null): string => {
  if (!str) return '';
  return str
    .toLowerCase()
    .replace(/(?:^|\s|\/|-|\.)\S/g, (match) => match.toUpperCase());
};


/**
 * Logical rule for event location display in Upcoming Shows & Rehearsals:
 * The most important information shown to a performer is how far the gig is.
 *
 * Rule Hierarchy:
 * 1. Distance / Travel metric: If distance or travel time is available (calculated later or manually set),
 *    show distance first (with city context if present).
 * 2. City (Geographic Distance Context): If all venue info is being added (both venue and city are known),
 *    prioritize and show the CITY so members immediately know the destination city.
 * 3. Venue Name: If ONLY the venue is added (no city specified), show the VENUE.
 * 4. General fallback: Raw location string if neither city nor venue are explicitly parsed.
 */
const formatEventLocation = (event: any): string | null => {
  if (!event) return null;

  // 1. Distance / Travel time placeholder rule (for future distance calculation)
  const distance = (event.distance || event.travel_time || event.travelTime || '')?.toString().trim();

  // 2. Resolve city
  const city = (
    event.venue_city ||
    event.venueCity ||
    event.city ||
    (typeof event.location === 'string' && event.location.includes(',') ? event.location.split(',')[1].trim() : null)
  )?.toString().trim();

  // 3. Resolve venue
  const venue = (
    event.venue_name ||
    event.venueName ||
    (typeof event.location === 'string' && event.location !== 'TBD' ? event.location.split(',')[0].trim() : null)
  )?.toString().trim();

  const isCityValid = Boolean(city && city.toLowerCase() !== 'tbd');
  const isVenueValid = Boolean(venue && venue.toLowerCase() !== 'tbd');

  // Rule 1: How far the gig is (Distance / Travel time when available)
  if (distance) {
    if (isCityValid && city) {
      return `${distance} · ${toTitleCase(city)}`;
    }
    return distance;
  }

  // Rule 2: If all venue info is being added (both venue & city), or city is present -> shows city
  if (isCityValid && city) {
    return toTitleCase(city);
  }

  // Rule 3: If only venue is being added (no city) -> shows venue
  if (isVenueValid && venue) {
    return toTitleCase(venue);
  }

  // Fallback to raw location if not TBD
  const rawLocation = typeof event.location === 'string' ? event.location.trim() : null;
  if (rawLocation && rawLocation.toLowerCase() !== 'tbd') {
    return toTitleCase(rawLocation);
  }

  return null;
};

/** Width of an element, followed as it changes (Home's one/two columns). */
function useElementWidth(): [(el: HTMLElement | null) => void, number] {
  const [width, setWidth] = useState(0);
  const ro = React.useRef<ResizeObserver | null>(null);
  const ref = React.useCallback((el: HTMLElement | null) => {
    ro.current?.disconnect();
    ro.current = null;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    ro.current = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.current.observe(el);
  }, []);
  return [ref, width];
}

// --- Main Dashboard ---

export const HomeView: React.FC<HomeViewProps> = ({
  selectedBand,
  onOpenPlan,
  expandedCard: _expandedCard,
  setExpandedCard,
  upcomingRehearsals,
  currentRehearsal: _currentRehearsal,
  onRehearsalClick: _onRehearsalClick,
  isHidden,
  dashboardData,
  dashboardLoading,
  onQuickAction,
  onViewChange,
  onFilterEvents,
  onSelectEvent,
  onOpenResidency,
  onGoLive,
  isAdmin: _isAdminProp = true,
  isSolo = false,
  rehearsalPolls = [],
  onConvertProposal,
  onPollUpdated,
  onShowToast,
  currentUserId,
  userFeeMap,
  onOpenAllAssets,
  eventMembersMap,
  onOpenPoll,
  onCreateGig,
  onCreateRehearsal,
  onCreateQuote,
  onCreateTask,
  onOpenEventDraft,
  onReviewPayouts,
  onOpenQuote,
  onOpenMyMoney,
  onExtendSeries,
}) => {
  useCurrency(); // re-render money labels when the band currency changes
  const t = useT();
  // Use the band context for role, fall back to prop for backwards compatibility
  const { isAdmin: isAdminFromContext, selectedBand: contextBand, bands: myBands } = useBand();
  // People in several bands: whose event it is, on Next up and Coming up (lib/bandColor).
  const myBandMarks = useMemo(() => bandMarks(myBands), [myBands]);
  const bandMarkOf = (event: any) => (event?.band_id ? myBandMarks[event.band_id] : undefined);
  const isAdmin = isAdminFromContext ?? _isAdminProp;
  // Laptop pose: the Band desk covers the whole screen, so the Home under it
  // is out of reach (no taps, focus or screen reader), not just out of sight.
  const underDesk = useLaptopPose();
  const coveredProps = underDesk ? ({ inert: '', 'aria-hidden': true } as Record<string, unknown>) : {};
  // Unfinished wizards: gigs saved on this device, quotes saved as DRAFT.
  const eventDrafts = useEventDrafts(isAdmin && !isSolo ? currentUserId : null, contextBand?.id ?? null);



  // For admins: show all quick actions
  // For members: the same as the menu's band assets (Account hub): repertoire,
  // members, gear (their own personal gear, 110) and to-do lists (read-only);
  // contracts hold the client and the price, so they stay admin-only (075).
  // PLG: Solo users have no band, and every quick action (setlist, members,
  // gear, templates, contracts) is band-scoped — the host ignores them in solo
  // mode — so no tiles are shown rather than dead ones.
  const filteredQuickActions = QUICK_ACTIONS.filter(action => {
    if (isSolo) return false;
    if (!isAdmin) {
      const adminOnlyActions = [
        'Contracts & Riders',
      ];
      return !adminOnlyActions.includes(action.label);
    }
    return true;
  });
  // Part U: Analytics left Home's bottom buttons for a tile here (admins).
  if (isAdmin && !isSolo) filteredQuickActions.push({ id: 6, label: 'View Analytics', icon: QUICK_ACTIONS[0].icon });

  const formatRevenue = (value: number): string => {
    if (value >= 1000) {
      return `${sym()}${localDecimal((value / 1000).toFixed(1))}k`;
    }
    return `${sym()}${value}`;
  };

  const memberStats = dashboardData?.memberStats;
  const revenue = isAdmin ? (dashboardData?.eventStats?.totalRevenue || 0) : (memberStats?.totalEarned || 0);
  const confirmedCount = isAdmin
    ? (dashboardData?.eventStats?.confirmedEvents || 0)
    : (memberStats?.confirmedCount || 0);
  const personalRevenue = dashboardData?.eventStats?.personalRevenue || 0;
  const quotesCount = dashboardData?.quoteStats?.totalQuotes || 0;
  const quotesPipeline = dashboardData?.quoteStats?.totalPipeline || 0;
  const rehearsalCount = upcomingRehearsals.length;

  // Filter strictly to upcoming confirmed gigs and rehearsals (max 3 in schedule)
  // Residencies (250): Home shows a residency's next night only, plus a night
  // that needs attention (someone out, no deputy yet).
  const seriesOfRow = (e: any): string | undefined => e?.seriesId || e?.series_id || undefined;
  const residencyRows = React.useMemo(
    () => (dashboardData?.upcomingEvents || []).map((e: any) => ({ eventId: e.eventId || e.id, seriesId: seriesOfRow(e) })),
    [dashboardData?.upcomingEvents],
  );
  const residencyProblems = useResidencyProblems(residencyRows);
  const upcomingGigsAndRehearsals = React.useMemo(() => {
    const raw = dashboardData?.upcomingEvents || [];
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    // Combine raw upcoming events and upcoming rehearsals
    const combined: any[] = [...raw];
    if (Array.isArray(upcomingRehearsals)) {
      upcomingRehearsals.forEach((reh: any) => {
        const rehId = reh.eventId || reh.id;
        const exists = combined.some((e: any) => (e.id && e.id === rehId) || (e.eventId && e.eventId === rehId));
        if (!exists) {
          combined.push(reh);
        }
      });
    }

    const filtered = combined.filter((e: any) => {
      const s = (e.status || '').toLowerCase();
      const type = (e.event_type || e.eventType || '').toLowerCase();
      const dateRaw = e.event_date || e.date;
      const d = dateRaw ? (dateRaw.includes('T') ? dateRaw.split('T')[0] : dateRaw) : '';

      if (s === 'cancelled') return false;

      const isRehearsal = type === 'rehearsal' || s === 'rehearsal';
      if (isRehearsal) return true;

      const isConfirmedGig = (s === 'confirmed' || s === 'completed');
      const isQuoteOrDraft = s === 'quoted' || s === 'quote' || s === 'tentative' || s === 'draft' || s === 'pending';
      return isConfirmedGig && !isQuoteOrDraft && (!d || d >= todayStr);
    });

    // 1. Initial deduplication of identical database entries (e.g. duplicate title + date + time)
    const seenBase = new Set<string>();
    const uniqueBase: any[] = [];
    filtered.forEach((e: any) => {
      const rawDate = e.event_date || e.date || '';
      const normDate = rawDate.includes('T') ? rawDate.split('T')[0] : rawDate;
      const normTitle = (e.title || '').trim().toLowerCase();
      const normTime = (e.start_time || e.time || '').trim().slice(0, 5);
      const dedupeKey = `${normTitle}::${normDate}::${normTime}`;
      if (!seenBase.has(dedupeKey)) {
        seenBase.add(dedupeKey);
        uniqueBase.push(e);
      }
    });

    // 2. Expand recurring rehearsals into individual upcoming events (e.g. weekly rehearsals)
    const expandedList: any[] = [];
    uniqueBase.forEach((e: any) => {
      const rawDate = e.event_date || e.date || '';
      const d = rawDate.includes('T') ? rawDate.split('T')[0] : rawDate;
      const type = (e.event_type || e.eventType || '').toLowerCase();
      const s = (e.status || '').toLowerCase();
      const isRehearsal = type === 'rehearsal' || s === 'rehearsal';
      const isRecurring = Boolean(e.is_recurring || e.recurrence_rule || (e.recurrence && e.recurrence !== 'once'));

      // If base event date is today or future, add it
      if (d && d >= todayStr && !isSkippedOccurrence(e, d)) {
        expandedList.push(e);
      }

      // If recurring rehearsal, generate its future weekly occurrences. Only
      // from the series row: a date already expanded is not a new series
      // start (Codex #285 M1: Jan 31 monthly showed a phantom Mar 28).
      // AuthenticatedApp marks its dates with `occurrence_of`; the id check
      // stays for dates built without the mark (EventsView's `<id>-occ-<date>`).
      if (isRehearsal && isRecurring && d && !e.occurrence_of && !String(e.id ?? '').includes('-occ-')) {
        const rule = e.recurrence_rule || {};
        const freq = (rule.freq || rule.frequency || e.recurrence || 'weekly').toLowerCase();
        const until = rule.until ? new Date(rule.until) : new Date(now.getFullYear(), now.getMonth() + 4, 0);
        const maxCount = rule.count || 24;
        for (const cursor of repeatDates(d, { ...rule, frequency: freq }, until, maxCount)) {
          const occDate = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
          if (occDate >= todayStr && occDate !== d && !isSkippedOccurrence(e, occDate)) {
            expandedList.push({
              ...e,
              id: `${e.id || e.eventId}-occ-${occDate}`,
              eventId: e.eventId || e.id,
              occurrence_of: e.eventId || e.id,
              event_date: occDate,
              date: occDate,
            });
          }
        }
      }
    });

    // 3. Final deduplication (ensures generated occurrences don't duplicate existing events)
    const seenFinal = new Set<string>();
    const finalEvents: any[] = [];
    expandedList.forEach((e: any) => {
      const rawDate = e.event_date || e.date || '';
      const normDate = rawDate.includes('T') ? rawDate.split('T')[0] : rawDate;
      const normTitle = (e.title || '').trim().toLowerCase();
      const normTime = (e.start_time || e.time || '').trim().slice(0, 5);
      const dedupeKey = `${normTitle}::${normDate}::${normTime}`;
      if (!seenFinal.has(dedupeKey)) {
        seenFinal.add(dedupeKey);
        finalEvents.push(e);
      }
    });

    // 4. Sort chronologically: soonest date first; if same day, confirmed gig before rehearsal
    finalEvents.sort((a: any, b: any) => {
      const dateA = (a.event_date || a.date || '').replace(/T.*$/, '') || '9999-99-99';
      const dateB = (b.event_date || b.date || '').replace(/T.*$/, '') || '9999-99-99';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      const isGigA = a.event_type !== 'rehearsal' && a.eventType !== 'rehearsal';
      const isGigB = b.event_type !== 'rehearsal' && b.eventType !== 'rehearsal';
      if (isGigA && !isGigB) return -1;
      if (!isGigA && isGigB) return 1;
      const timeA = a.start_time || a.time || '';
      const timeB = b.start_time || b.time || '';
      return timeA.localeCompare(timeB);
    });

    // A repeating rehearsal once, on its next date (owner request Dec 15: a
    // weekly series with no end filled Next up and all of Coming up). Its
    // dates carry `occurrence_of`, or the series id as eventId / id.
    const seenSeries = new Set<string>();
    const nextOnly = finalEvents.filter((e: any) => {
      if (!e.is_recurring && !e.occurrence_of) return true;
      const key = String(e.occurrence_of || e.eventId || e.id);
      if (seenSeries.has(key)) return false;
      seenSeries.add(key);
      return true;
    });

    // A residency (250) once too, on its next night, unless a night needs
    // attention (someone out, no sub yet).
    const listed = collapseResidencyNights(nextOnly, {
      seriesOf: seriesOfRow,
      dateOf: (e: any) => String(e.event_date || e.date || '').slice(0, 10) || '9999-99-99',
      today: todayStr,
      problem: (e: any) => residencyProblems.has(String(e.eventId || e.id)),
    });

    // Next up + up to 3 coming up (Part U · Home A rev 2).
    return listed.slice(0, 4);
  }, [dashboardData?.upcomingEvents, upcomingRehearsals, residencyProblems]);



  const activePolls = useMemo(() => {
    if (!rehearsalPolls || isSolo) return [];
    return rehearsalPolls.filter((p) => {
      if (p.status === 'polling') return true;
      if (p.status === 'proposed') {
        return isAdmin || p.created_by === currentUserId;
      }
      return false;
    });
  }, [rehearsalPolls, isAdmin, currentUserId, isSolo]);

  // Payouts due after a show: admins see every musician, members only their own fee.
  // To practice (plan A3): open rehearsal notes for me or the band, by song.
  const notesOn = useBandFlag(isSolo ? null : contextBand?.id, 'rehearsal_notes');
  const bandNotes = useBandNotes(isSolo ? null : contextBand?.id, currentUserId, notesOn);
  // Practised is ticked on the song page (Your turn → Open); the row leaves
  // Home once every note of that song is practised.
  // Live v2 Q4: songs I hid from Home wait on the To practice page (See all).
  const practiseAll = useMemo(() => toPractise(bandNotes.notes, currentUserId), [bandNotes.notes, currentUserId]);
  // What's new (Part N): "New" on the way to the To practice page until it is opened.
  const practiseBadge = useOptionalNewBadge('to-practise');
  const practiseGroups = useMemo(() => splitHidden(practiseAll, bandNotes.hidden).home, [practiseAll, bandNotes.hidden]);
  // Possible gigs still at quote stage (178): members keep the date free.
  const [dateHolds] = useMyDateHolds(!isSolo);
  // Duo Laptop pose: Home sits under the desk, so a hold opens in a sheet.
  const [holdSheetId, setHoldSheetId] = useState<string | null>(null);
  const holdInSheet = dateHolds?.find((h) => h.eventId === holdSheetId) ?? null;
  // A quote accepted (246): admins "create the gig" (this band's quotes),
  // members "Date confirmed" until Got it. A confirmed date is no longer a
  // possible gig to answer.
  const [quoteReminders, setQuoteReminders] = useMyQuoteReminders(!isSolo);
  const dueReminders = useMemo(() => shownReminders(quoteReminders, contextBand?.id), [quoteReminders, contextBand?.id]);
  const confirmedIds = useMemo(() => confirmedEventIds(quoteReminders), [quoteReminders]);
  const ackDate = useCallback(
    async (quoteId: string) => {
      // Gone at once; back if the server did not take it.
      const mark = (acked: boolean) =>
        setQuoteReminders((cur) => (cur ?? []).map((r) => (r.quoteId === quoteId && r.kind === 'date_confirmed' ? { ...r, acked } : r)));
      mark(true);
      const { error } = await ackQuoteReminder(quoteId);
      if (error) {
        mark(false);
        onShowToast?.(t('Not saved. Check your connection and try again.'), 'error');
      }
    },
    [setQuoteReminders, onShowToast, t],
  );
  // Payouts still due and (M1) the ones sent that wait for a "Received".
  const payoutsStatus = usePayoutsStatus(isSolo ? null : contextBand?.id, currentUserId, !!isAdmin);
  const payoutsDueRaw = payoutsStatus.due;
  const payoutGigs = useMemo(() => payoutsDueRaw ?? [], [payoutsDueRaw]);
  const payoutsAwaitingReceipt = payoutsStatus.awaiting;

  // ── iPhone Duo · Laptop pose: Band desk (renders nothing in other postures) ──
  const deskNextGig = useMemo<DeskGig | null>(() => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const upcoming = (dashboardData?.upcomingEvents || [])
      .filter((e: any) => {
        const d = String(e.event_date || e.date || '').slice(0, 10);
        return !!d && d >= todayStr && (e.status || '').toLowerCase() !== 'cancelled';
      })
      .sort((a: any, b: any) =>
        String(a.event_date || a.date).slice(0, 10).localeCompare(String(b.event_date || b.date).slice(0, 10)) ||
        String(a.start_time || a.time || '').localeCompare(String(b.start_time || b.time || '')),
      );
    // A rehearsal by its type or, on calendar items, its status.
    const isRehearsal = (e: any) => eventKindOf(e) === 'rehearsal';
    // The next confirmed gig; with none, the next rehearsal (Figma "Band desk":
    // the Display is never an empty grey page while something is planned).
    const gig =
      upcoming.find((e: any) => !isRehearsal(e) && ['confirmed', 'completed'].includes((e.status || '').toLowerCase())) ||
      upcoming.find(isRehearsal);
    if (!gig) return null;
    const id = String(gig.eventId || gig.id);
    const lineup = (eventMembersMap?.[id] || [])
      .filter((m) => m.status !== 'declined')
      .map((m) => m.name)
      .filter(Boolean);
    const fee = Number(gig.fee);
    return {
      id,
      // Its own colour on the poster: a solo gig (no band) is personal, as in the calendar.
      kind: isRehearsal(gig) ? 'rehearsal' : !gig.band_id ? 'personal' : 'gig',
      title: gig.title || t('Untitled Event'),
      date: String(gig.event_date || gig.date).slice(0, 10),
      venue: gig.venue_name || gig.venueName || (typeof gig.location === 'string' && gig.location !== 'TBD' ? gig.location : null) || null,
      city: gig.venue_city || gig.venueCity || null,
      loadIn: gig.load_in_time || gig.loadInTime || null,
      soundcheck: gig.soundcheck_time || gig.soundcheckTime || null,
      start: gig.start_time || gig.time || null,
      lineup,
      fee: Number.isFinite(fee) && fee > 0 ? fee : null,
    };
  }, [dashboardData?.upcomingEvents, eventMembersMap, t]);

  const deskActionItems = useMemo<DeskActionItem[]>(() => {
    const items: DeskActionItem[] = [];
    // Open polls you have not voted on yet; proposals waiting on an admin.
    for (const p of activePolls) {
      const voted = (p.options || []).some((o) => o.has_voted);
      if (p.status === 'polling' && voted) continue;
      // A poll with an invite list that leaves you out: admins still see it
      // (to lock it in), but it is not theirs to vote on (as Home's card says).
      const invited = canVoteInPoll(p, currentUserId);
      items.push({
        id: `poll-${p.id}`,
        title: p.title || t('Rehearsal poll'),
        detail:
          p.status === 'proposed'
            ? t('Rehearsal proposal · build a poll')
            : invited
              ? t('Rehearsal poll · vote on dates')
              : `${t('Rehearsal poll')} · ${t('Not invited')}`,
        kind: 'rehearsal',
        urgent: p.status === 'polling' && invited,
        onSelect: onOpenPoll ? () => onOpenPoll(p) : undefined,
      });
    }
    // A quote accepted (246): admins make the gig; members take note of the date.
    for (const r of dueReminders) {
      items.push(
        r.kind === 'create_gig'
          ? {
              id: `accepted-${r.quoteId}`,
              title: t('Quote accepted – create the gig'),
              detail: [r.clientName || r.title, r.date ? holdDay(r.date) : ''].filter(Boolean).join(' · '),
              kind: 'quote',
              urgent: true,
              onSelect: onOpenQuote ? () => onOpenQuote(r.quoteId) : undefined,
            }
          : {
              id: `confirmed-${r.quoteId}`,
              title: t('Date confirmed'),
              detail: [r.date ? holdDay(r.date) : '', holdTime(r), holdPlace(r)].filter(Boolean).join(' · '),
              kind: 'gig',
              urgent: true,
              onSelect: () => void ackDate(r.quoteId),
            },
      );
    }
    // Possible gigs to keep free (178): day · time · place, nothing else.
    for (const h of dateHolds || []) {
      if (confirmedIds.has(h.eventId)) continue;
      items.push({
        id: `hold-${h.eventId}`,
        title: t('Possible gig – keep the date free'),
        detail: [holdDay(h.date), holdTime(h), holdPlace(h)].filter(Boolean).join(' · '),
        kind: 'gig',
        urgent: !h.myAnswer,
        onSelect: () => setHoldSheetId(h.eventId),
      });
    }
    // Payouts due after a show (admin: the musicians; member: their own fee).
    for (const g of payoutGigs) {
      items.push({
        id: `payout-${g.eventId}`,
        title: g.title || t('Untitled Event'),
        detail: isAdmin
          ? t('Payouts due · {count} · {amount}', { count: g.payouts.length, amount: money(g.total, 'auto') })
          : t("You're owed {amount}", { amount: money(g.total, 'auto') }),
        kind: 'gig',
        urgent: true,
        onSelect: !isAdmin && onOpenMyMoney
          ? () => onOpenMyMoney(g.eventId)
          : onReviewPayouts ? () => onReviewPayouts(g.eventId) : onSelectEvent ? () => onSelectEvent(g.eventId) : undefined,
      });
    }
    // Gigs waiting on your RSVP.
    if (currentUserId && eventMembersMap) {
      // One item per event. The dates of a repeating rehearsal (`occurrence_of`)
      // share the series' line-up; the first one listed (the list runs by date)
      // stands for it, also when the series row itself is already past.
      const asked = new Set<string>();
      for (const e of dashboardData?.upcomingEvents || []) {
        const id = String(e.occurrence_of || e.eventId || e.id || '');
        if (!id || id.includes('-occ-') || asked.has(id)) continue;
        asked.add(id);
        const me = (eventMembersMap[id] || []).find((m) => m.userId === currentUserId);
        if (me?.status !== 'pending') continue;
        const raw = e.event_date || e.date;
        const d = raw ? parseLocalDate(raw) : null;
        items.push({
          id: `rsvp-${id}`,
          title: e.title || t('Untitled Event'),
          detail: [t('RSVP'), d && !isNaN(d.getTime()) ? d.toLocaleDateString(intlLocale(), { weekday: 'short', month: 'short', day: 'numeric' }) : null]
            .filter(Boolean)
            .join(' · '),
          kind: (e.event_type || e.eventType) === 'rehearsal' ? 'rehearsal' : 'gig',
          urgent: true,
          onSelect: onSelectEvent ? () => onSelectEvent(id, raw || undefined) : undefined,
        });
      }
    }
    // To practice (A3): the songs with open rehearsal notes, each opens its page.
    for (const g of practiseGroups.slice(0, 3)) {
      items.push({
        id: `practise-${g.songId}`,
        title: g.title ?? t('Song'),
        detail: `${t('To practice')} · ${t('From the rehearsal of {date}', { date: shortDay(g.lastDate) })}`,
        kind: 'rehearsal',
        onSelect: contextBand?.id ? () => void openSongPage(g.songId, contextBand.id) : undefined,
      });
    }
    return items;
  }, [activePolls, dueReminders, confirmedIds, onOpenQuote, ackDate, dateHolds, onOpenPoll, payoutGigs, isAdmin, onReviewPayouts, onOpenMyMoney, currentUserId, eventMembersMap, dashboardData?.upcomingEvents, onSelectEvent, t, practiseGroups, contextBand?.id]);

  // ── Part U (U2.1): "Your turn", one list of what waits on me ──
  const todayIso = (() => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  })();
  const turnItems = useMemo(
    () =>
      yourTurn({
        today: todayIso,
        userId: currentUserId,
        isAdmin: !!isAdmin && !isSolo,
        events: dashboardData?.upcomingEvents || [],
        lineups: eventMembersMap,
        holds: (dateHolds || []).map((h) => ({
          eventId: h.eventId,
          date: h.date,
          myAnswer: h.myAnswer,
          bandName: h.bandName,
          place: holdPlace(h),
          time: holdTime(h),
        })),
        payouts: payoutGigs,
        awaiting: payoutsAwaitingReceipt,
        polls: activePolls,
        canVote: (p) => canVoteInPoll(p as RehearsalPoll, currentUserId),
        quotes: isAdmin ? dashboardData?.recentQuotes || [] : [],
        practise: practiseGroups,
        accepted: dueReminders
          .filter((r) => r.kind === 'create_gig')
          .map((r) => ({ quoteId: r.quoteId, client: r.clientName, title: r.title, date: r.date })),
        confirmed: dueReminders
          .filter((r) => r.kind === 'date_confirmed' && r.date)
          .map((r) => ({ quoteId: r.quoteId, date: r.date as string, place: holdPlace(r), time: holdTime(r), bandName: r.bandName, eventId: r.eventId })),
        confirmedEventIds: confirmedIds,
      }),
    [dueReminders, confirmedIds, todayIso, currentUserId, isAdmin, isSolo, dashboardData?.upcomingEvents, dashboardData?.recentQuotes, eventMembersMap, dateHolds, payoutGigs, payoutsAwaitingReceipt, activePolls, practiseGroups],
  );
  const turnHandlers: YourTurnHandlers = {
    onOpenEvent: (id, date) => onSelectEvent?.(id, date),
    onOpenHold: (id) => setHoldSheetId(id),
    // A member's own pay opens My money (per gig, status, Received); admins the gig's payouts.
    onPay: (id) => (!isAdmin && onOpenMyMoney ? onOpenMyMoney(id) : (onReviewPayouts ?? onSelectEvent)?.(id)),
    onVote: (pollId) => {
      const poll = activePolls.find((p) => p.id === pollId);
      if (poll) onOpenPoll?.(poll);
    },
    onBuildPoll: (pollId) => {
      const poll = activePolls.find((p) => p.id === pollId);
      if (poll) onConvertProposal?.(poll);
    },
    onFollowUp: () => setExpandedCard('quotes'),
    onOpenQuote: (quoteId) => (onOpenQuote ? onOpenQuote(quoteId) : setExpandedCard('quotes')),
    onAckDate: (quoteId) => void ackDate(quoteId),
    onExtendSeries,
    onOpenResidency: (seriesId) => onOpenResidency?.(seriesId),
    onPractise: (songId) => {
      if (contextBand?.id) void openSongPage(songId, contextBand.id);
    },
  };
  // One column on phones and narrow panes; two from 720 px (iPad, Duo open).
  const [columnsRef, columnsWidth] = useElementWidth();
  const twoCol = columnsWidth >= 720;
  // A new band (admin, nobody else, nothing planned): the Get started steps.
  const bandMembers = contextBand?.members?.length ?? 0;
  const maybeNewBand = !!isAdmin && !isSolo && !!contextBand?.id && (dashboardData?.upcomingEvents || []).length === 0;
  const songCount = useBandSongCount(contextBand?.id, maybeNewBand);

  // Each create button shows only when the host passes its handler (role rules live there).
  const bandDesk = (
    <>
    <BwSheet
      open={!!holdInSheet}
      onClose={() => setHoldSheetId(null)}
      overline={holdInSheet?.bandName || undefined}
      title={t('Possible gig')}
      portal
    >
      {holdInSheet && <DateHoldCard hold={holdInSheet} onShowToast={onShowToast} onGone={() => setHoldSheetId(null)} />}
    </BwSheet>
    <BandDeskMode
      nextGig={deskNextGig}
      isAdmin={!!isAdmin}
      actionItems={deskActionItems}
      loading={!!dashboardLoading && !deskNextGig}
      onOpenGig={deskNextGig?.id && onSelectEvent ? () => onSelectEvent(deskNextGig.id!) : undefined}
      onCreateGig={onCreateGig}
      onCreateRehearsal={onCreateRehearsal}
      onCreateQuote={onCreateQuote}
      onCreateTask={onCreateTask}
      onOpenAnalytics={isAdmin && onQuickAction ? () => onQuickAction('View Analytics') : undefined}
    />
    </>
  );

  if (dashboardLoading && !dashboardData?.eventStats && !dashboardData?.memberStats) {
    return (
      <div className={cn("flex flex-col gap-8 sm:gap-10 relative z-10", isHidden && "opacity-0 pointer-events-none")} {...coveredProps}>
        <HomeSkeleton />
        {bandDesk}
      </div>
    );
  }

  // ── Figma "Home" helpers ──────────────────────────────────────────────
  // Count metrics light one dot per item on the 4×12 meter.
  const countFill = (n: number) => n / 48;
  const revenueFill = revenue > 0 ? revenue / Math.max(revenue + quotesPipeline, revenue) : 0;
  const revenueDots = formatRevenue(revenue).replace('.0k', 'k');


  const QUICK_LABELS: Record<string, string> = {
    'Setlist & Repertoire': t('Repertoire'),
    'Band Members': t('Members'),
    Inventory: t('Gear list'),
    'Task Templates': t('To-do lists'),
    'Contracts & Riders': t('Contracts'),
    'View Analytics': t('Analytics'),
  };

  const shortMoney = (value: number) => formatRevenue(value).replace('.0k', 'k');

  const isRehearsalEvent = (event: any): boolean => {
    const s = (event.status || '').toLowerCase();
    const type = (event.event_type || event.eventType || '').toLowerCase();
    return type === 'rehearsal' || s === 'rehearsal';
  };

  // Personal gigs (band_id null) read as "personal", same rule as EventsView.
  // Each event keeps its type colour on Home, as in the calendar (owner, 30 Nov).
  const upcomingKind = (event: any): NextUpKind => {
    if (isRehearsalEvent(event)) return 'rehearsal';
    if (!event.band_id) return 'personal';
    const kind = eventKindOf(event);
    return kind === 'past' ? 'gig' : kind;
  };

  const venueOf = (event: any): string =>
    (event.venue_name || event.venueName || (typeof event.location === 'string' && event.location !== 'TBD' ? event.location.split(',')[0].trim() : '') || '').trim();

  /** The signed-in member's own fee for this event, if one is set. */
  const myFeeFor = (event: any): number | undefined => {
    if (!userFeeMap) return undefined;
    for (const id of [event.eventId, event.id]) {
      if (id == null) continue;
      const fee = Number(userFeeMap[String(id)]);
      if (fee > 0) return fee;
    }
    return undefined;
  };

  /** Personal gig fee: the user's own gig, so the event fee is theirs. */
  const personalFeeFor = (event: any): number | undefined => {
    const mine = myFeeFor(event);
    if (mine) return mine;
    const createdBy = event.created_by || event.createdBy;
    if (createdBy && currentUserId && createdBy !== currentUserId) return undefined;
    const fee = Number(event.fee);
    return fee > 0 ? fee : undefined;
  };

  const upcomingTime = (event: any): string | undefined => {
    const time = event.start_time || event.time;
    return time ? formatEventTime(time) || undefined : undefined;
  };

  const upcomingValue = (event: any): string | undefined => {
    if (isRehearsalEvent(event)) return upcomingTime(event);
    if (upcomingKind(event) === 'personal') {
      const fee = personalFeeFor(event);
      return fee ? shortMoney(fee) : upcomingTime(event);
    }
    if (isAdmin) {
      return event.fee != null && event.fee > 0 ? shortMoney(event.fee) : upcomingTime(event);
    }
    const fee = myFeeFor(event);
    return fee ? shortMoney(fee) : upcomingTime(event);
  };

  const upcomingMeta = (event: any): string | undefined => {
    const venue = venueOf(event);
    const where = formatEventLocation(event);
    const join = (parts: (string | null | undefined)[]) => {
      const list = parts.filter(Boolean) as string[];
      return list.length ? list.join(' · ') : undefined;
    };

    if (isRehearsalEvent(event)) {
      return join([venue || where, clockLabel(event.start_time || event.time)]);
    }
    if (upcomingKind(event) === 'personal') {
      return join([t('Solo gig'), where || venue]);
    }
    if (!isAdmin && myFeeFor(event)) {
      return join([t('Your fee'), venue || where]);
    }
    return join([venue, where && where.toLowerCase() !== venue.toLowerCase() ? where : '']);
  };

  // ── Part U · Home A rev 2 pieces ──
  const nextEvent = upcomingGigsAndRehearsals[0] as any | undefined;
  const nextId: string | undefined = nextEvent ? String(nextEvent.eventId || nextEvent.id) : undefined;
  const nextDate: string | undefined = nextEvent ? String(nextEvent.event_date || nextEvent.date || '').slice(0, 10) || undefined : undefined;
  const nextUpSection = (
    <div className="flex flex-col gap-3">
      <HomeLabel link={{ label: t('Calendar'), onClick: () => onViewChange?.('Events') }}>{t('Next up')}</HomeLabel>
      {nextEvent && nextId ? (
        <NextUpCard
          event={{ ...nextEvent, eventId: nextId, date: nextDate, event_type: isRehearsalEvent(nextEvent) ? 'rehearsal' : nextEvent.event_type || nextEvent.eventType }}
          kind={upcomingKind(nextEvent)}
          band={bandMarkOf(nextEvent)}
          isAdmin={!!isAdmin && upcomingKind(nextEvent) !== 'personal'}
          isToday={nextDate === todayIso}
          lineup={eventMembersMap ? eventMembersMap[String(nextEvent.occurrence_of || nextId)] ?? [] : undefined}
          myFee={upcomingKind(nextEvent) === 'personal' ? personalFeeFor(nextEvent) : myFeeFor(nextEvent)}
          onOpen={() => (onSelectEvent ? onSelectEvent(nextId, nextEvent.event_date || nextEvent.date || undefined) : onViewChange?.('Events'))}
          onLive={onGoLive ? () => onGoLive(String(nextEvent.occurrence_of || nextId)) : undefined}
        />
      ) : (
        <NextUpEmpty isAdmin={!!isAdmin && !isSolo} onNewGig={onCreateGig} onDateOnHold={onCreateQuote} />
      )}
    </div>
  );
  const comingUp: ComingUpItem[] = upcomingGigsAndRehearsals.slice(1).map((event: any, index: number) => {
    const eventId: string | undefined = event.eventId || event.id;
    const rawDate = event.event_date || event.date;
    return {
      key: String(event.id || event.eventId || index),
      kind: upcomingKind(event),
      band: bandMarkOf(event),
      title: event.title || t('Untitled Event'),
      meta: seriesOfRow(event) ? [t('Residency'), upcomingMeta(event)].filter(Boolean).join(' · ') : upcomingMeta(event),
      repeat: !!seriesOfRow(event),
      value: upcomingValue(event),
      date: rawDate ? String(rawDate).slice(0, 10) : undefined,
      onOpen: () => (onSelectEvent && eventId ? onSelectEvent(eventId, rawDate || undefined) : onViewChange?.('Events')),
    };
  });
  const getStartedSteps =
    maybeNewBand && songCount !== null && (songCount === 0 || bandMembers <= 1)
      ? [
          { key: 'songs' as const, done: songCount > 0, onGo: () => onQuickAction?.('Setlist & Repertoire') },
          { key: 'band' as const, done: bandMembers > 1, onGo: () => onQuickAction?.('Band Members') },
          { key: 'date' as const, done: false, onGo: () => onCreateGig?.() },
        ]
      : null;

  const metricsGrid = (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-8 gap-y-8">
        <Metric
          label={t('CONFIRMED GIGS')}
          kind="gig"
          value={dashboardLoading ? '-' : confirmedCount}
          fill={countFill(confirmedCount)}
          onClick={() => onFilterEvents ? onFilterEvents('GIGS') : onViewChange?.('Events')}
        />
        <Metric
          label={t('UPCOMING REHEARSALS')}
          kind="rehearsal"
          value={dashboardLoading ? '-' : rehearsalCount}
          fill={countFill(rehearsalCount)}
          onClick={() => onFilterEvents ? onFilterEvents('REHEARSALS') : onViewChange?.('Events')}
        />
        {isAdmin ? (
          <>
            <Metric
              label={t('ACTIVE QUOTES')}
              kind="quote"
              value={dashboardLoading ? '-' : quotesCount}
              fill={countFill(quotesCount)}
              onClick={() => setExpandedCard('quotes')}
            />
            <Metric
              label={t('REVENUE')}
              value={dashboardLoading ? '-' : revenueDots}
              fill={revenueFill}
              onClick={() => setExpandedCard('finance')}
            />
          </>
        ) : (
          <>
            <Metric
              label={t('PAY COMING UP')}
              value={dashboardLoading ? '-' : formatRevenue(memberStats?.confirmedFee || 0).replace('.0k', 'k')}
              fill={(memberStats?.confirmedFee || 0) / Math.max((memberStats?.confirmedFee || 0) + (memberStats?.pendingFee || 0), 1)}
              onClick={onOpenMyMoney ? () => onOpenMyMoney() : undefined}
            />
            <Metric
              label={t('PLAYED · {year}', { year: memberStats?.year ?? new Date().getFullYear() })}
              value={dashboardLoading ? '-' : formatRevenue(memberStats?.totalEarned || 0).replace('.0k', 'k')}
              fill={(memberStats?.totalEarned || 0) / Math.max((memberStats?.totalEarned || 0) + (memberStats?.confirmedFee || 0), 1)}
              onClick={onOpenMyMoney ? () => onOpenMyMoney() : undefined}
            />
          </>
        )}
        {isAdmin && !isSolo && personalRevenue > 0 && (
          // A-1: the admin's own personal gigs, apart from the band's revenue.
          <p className="col-span-2 -mt-4 bw-body-sm text-muted-foreground" data-testid="home-personal-revenue">
            {t('Your personal gigs this year: {amount}. Not in revenue.', { amount: shortMoney(personalRevenue) })}
          </p>
        )}
      </div>
  );

  return (
    <motion.div
      key={`dashboard-${selectedBand.id}`}
      variants={dashboardContainerVariants}
      initial="hidden"
      animate="show"
      exit="exit"
      className={cn(
        "flex flex-col gap-8 relative z-10 text-foreground",
        isHidden && "opacity-0 pointer-events-none"
      )}
      {...coveredProps}
    >
      {/* Paid plans: the launch notice for admins, while the plans are off (§5.3). */}
      {isAdmin && !isSolo && contextBand?.id && (
        // empty:hidden: with no notice to show, no extra gap above Your turn.
        <motion.div variants={dashboardItemVariants} className="empty:hidden">
          <LaunchNoticeCard bandId={contextBand.id} onOpenPlan={onOpenPlan} />
          <PlanEndingCard bandId={contextBand.id} onOpenPlan={onOpenPlan} />
        </motion.div>
      )}

      {/* ═══ PART U · HOME A REV 2 ═══
          Your turn → Next up → Coming up → (drafts) → dot cards → Quick actions.
          Wide (iPad, Duo open): two columns, Your turn + Coming up | Next up + dot cards. */}
      <motion.div variants={dashboardItemVariants} ref={columnsRef} className="flex gap-8 items-start" data-home-columns={twoCol ? 2 : 1}>
        <div className="flex-1 flex flex-col gap-8 min-w-0">
          {getStartedSteps && <GetStarted steps={getStartedSteps} />}
          <YourTurnList items={turnItems} isAdmin={!!isAdmin} handlers={turnHandlers} limit={twoCol ? undefined : TURN_PHONE_LIMIT} />
          {practiseAll.length > 0 && contextBand?.id && (
            // Q4: every song to practise, the hidden ones too (Show on Home there).
            <button
              type="button"
              onClick={() => openToPractise('home', contextBand.id)}
              aria-label={`${t('See all')}: ${t('To practice')}`}
              className="self-start -mt-6 min-h-11 px-1 inline-flex items-center gap-2 bw-label-sm text-muted-foreground underline-offset-4 hover:underline"
              data-testid="to-practise-see-all"
            >
              {t('To practice')} · {t('See all')}
              {practiseBadge.shown && <NewBadge />}
            </button>
          )}
          {!twoCol && nextUpSection}
          {comingUp.length > 0 && (
            <div className="flex flex-col gap-3">
              <HomeLabel>{t('Coming up')}</HomeLabel>
              <ComingUpList items={comingUp} />
            </div>
          )}
        </div>
        {twoCol && (
          <div className="flex-1 flex flex-col gap-8 min-w-0">
            {nextUpSection}
            {metricsGrid}
          </div>
        )}
      </motion.div>

      {/* ═══ DRAFTS (unfinished gigs, rehearsals and quotes: their own colours, desaturated) ═══ */}
      {(() => {
        const quoteDrafts = isAdmin
          ? (dashboardData?.recentQuotes || []).filter((q: any) => String(q?.status || '').toLowerCase() === 'draft')
          : [];
        if (eventDrafts.length === 0 && quoteDrafts.length === 0) return null;
        const tile = (raw?: string) => {
          const d = raw ? parseLocalDate(raw) : null;
          const ok = d && !isNaN(d.getTime());
          return {
            day: ok ? d!.getDate() : '–',
            month: ok ? dateName(d!, { month: 'short' }) : t('TBD'),
          };
        };
        const saved = (iso: string) => {
          const d = new Date(iso);
          return isNaN(d.getTime())
            ? t('Draft')
            : t('Draft · saved {date}', { date: d.toLocaleDateString(intlLocale(), { day: 'numeric', month: 'short' }) });
        };
        return (
          <motion.div variants={dashboardItemVariants} className="@container flex flex-col gap-4" aria-label={t('Drafts')}>
            <HomeLabel>{t('Drafts')}</HomeLabel>
            <p className="bw-body-sm text-muted-foreground -mt-1 flex items-start gap-2">
              <EyeOff className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
              <span>{t('Only you can see these. Members get nothing until you create them. Dated drafts are on the calendar too.')}</span>
            </p>
            <div className="grid grid-cols-1 @min-[640px]:grid-cols-2 gap-x-6 gap-y-4 pt-2">
              {eventDrafts.map((d) => {
                const isReh = d.eventType === 'rehearsal';
                return (
                  <div key={d.id} className="saturate-[0.3]">
                    <UpcomingRow
                      kind={isReh ? 'rehearsal' : 'gig'}
                      typeLabel={isReh ? t('Rehearsal · Draft') : t('Gig · Draft')}
                      title={d.title || (isReh ? t('New rehearsal') : t('New gig'))}
                      meta={[saved(d.savedAt), d.venue, d.date ? null : t('No date')].filter(Boolean).join(' · ')}
                      {...tile(d.date)}
                      onClick={() => onOpenEventDraft?.(d)}
                    />
                  </div>
                );
              })}
              {quoteDrafts.map((q: any) => (
                <div key={q.id} className="saturate-[0.3]">
                  <UpcomingRow
                    kind="quote"
                    typeLabel={t('Quote · Draft')}
                    title={q.event_name || q.client_name || t('New quote')}
                    meta={[q.quote_number, q.client_name].filter(Boolean).join(' · ') || t('Draft')}
                    {...tile(q.event_date)}
                    onClick={() => setExpandedCard('quotes')}
                  />
                </div>
              ))}
            </div>
          </motion.div>
        );
      })()}

      {/* Dot cards (one column: after the lists; two columns: on the right). */}
      {!twoCol && <motion.div variants={dashboardItemVariants}>{metricsGrid}</motion.div>}

      {/* ═══ QUICK ACTIONS ═══ */}
      {filteredQuickActions.length > 0 && (
        <motion.div variants={dashboardItemVariants} className="flex flex-col gap-8">
          {/* Figma: ↗ only, no "See all" text — the label stays for screen readers. */}
          <SectionHeader
            title={t('Quick Actions')}
            onSeeAll={onOpenAllAssets}
            seeAllLabel={t('Band assets & workflows')}
            className="[&_button>span]:sr-only"
          />
          <div
            className="grid gap-4 gap-y-6"
            style={{ gridTemplateColumns: `repeat(${Math.min(3, filteredQuickActions.length)}, minmax(0, 1fr))` }}
          >
            {filteredQuickActions.map((action) => (
              <ActionTile
                key={action.id}
                label={QUICK_LABELS[action.label] ?? action.label}
                onClick={() => onQuickAction?.(action.label)}
              />
            ))}
          </div>
        </motion.div>
      )}

      {bandDesk}

      {/* Bottom clearance spacer ensuring last card cleanly clears floating navbar */}
      <div
        className="bw-end-spacer shrink-0 pointer-events-none"
        style={{ height: 'var(--content-bottom-clearance, 136px)' }}
        aria-hidden="true"
      />
    </motion.div>
  );
};
