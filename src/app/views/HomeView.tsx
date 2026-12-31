import { placeToReach } from '@/lib/placeToReach';
import type { AskNotice } from '@/lib/askedAgain';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { BarChart3, Box, CheckSquare, EyeOff, FileSignature, Music, Play, Users } from '@/app/components/icons';
import { NewBadge, useOptionalNewBadge } from '@/app/components/onboarding/NewBadge';
import { Metric, eventKindOf, BwSheet } from '@/app/components/bw';
import { LoadFailed, StaleCopyNote } from '@/app/components/bw/LoadFailed';
import { cn } from '@/app/components/ui/utils';
import { HomeSkeleton } from '@/app/components/ui/HomeSkeleton';
import { dashboardContainerVariants, dashboardItemVariants } from '@/styles/motion';
import { QUICK_ACTIONS } from '@/app/data/metrics';
import { assetStatusParts, statusPartText, type AssetCounts, type AssetId } from '@/lib/assetStatus';
import { EventItem } from '@/app/data/events';
import { Band } from '@/app/data/bands';
import { ExpandedCardType } from '@/app/types';
import { useBand } from '@/lib/BandContext';
import { useT, dateName, intlLocale, localDecimal, getLocale } from '@/lib/i18n';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';
import { canVoteInPoll } from '@/lib/pollPermissions';
import { parseLocalDate } from '@/lib/dates';
import { movedFromDay } from '@/lib/series';
import { useEventDrafts, type EventDraft } from '@/lib/wizardDrafts';
import { getActiveSymbol as sym, useCurrency, currencySymbol } from '@/lib/currency';
import { formatQuoteMoney } from '@/lib/services/quoteMath';
import { BandDeskMode, useLaptopPose, type DeskGig } from '@/app/components/duo';
import { shortDay } from '@/app/components/dashboard/ToPractiseCard';
import { useBandNotes } from '@/app/components/event/useBandNotes';
import { useBandFlag } from '@/lib/flags';
import { isAsk } from '@/lib/rehearsalNotes';
import { useSongPageV2 } from '@/lib/songPageV2';
import { leadNote, splitHidden, toPractise } from '@/lib/toPractise';
import { openToPractise } from '@/lib/toPractisePage';
import { openPracticeSong } from '@/lib/practiceOpen';
import { repeatDates } from '@/lib/recurrence';
import { usePayoutsStatus } from '@/app/hooks/usePayoutsDue';
import { useMoneyOverview } from '@/app/hooks/useMoneyOverview';
import { useAskClient } from '@/app/components/money/useAskClient';
import { money } from '@/lib/currency';
import { isSkippedOccurrence } from '@/lib/recurrenceSkips';
import { LaunchNoticeCard } from '@/app/components/plans/LaunchNoticeCard';
import { CardRefusedCard } from '@/app/components/plans/CardRefusedCard';
import { PlanEndingCard } from '@/app/components/plans/PlanEndingCard';
import { DateHoldSheet } from '@/app/components/dashboard/DateHoldCard';
import { useMyDateHolds, useMyQuoteReminders } from '@/app/hooks/useDateHolds';
import { ackQuoteReminder, confirmedEventIds, shownReminders } from '@/lib/quoteReminders';
import { holdDay, holdPlace, holdTime } from '@/lib/dateHolds';
import { mayStillPlay, nextTurnChange, yourTurn, TURN_PHONE_LIMIT } from '@/lib/yourTurn';
import { useMyTodos, useMyTodosUnread, useMyTodosWaiting } from '@/lib/services/myTodos';
import { todosChanged } from '@/lib/todos';
import { PAYOUTS_CHANGED } from '@/lib/payoutsDue';
import { DATE_HOLDS_CHANGED } from '@/lib/dateHolds';
import { BACK_MS, useBackInFront } from '@/app/hooks/useBackInFront';
import { useNowUntil } from '@/app/hooks/useNowUntil';
import { rehearsingNow } from '@/lib/leaveBy';
import { daySteps } from '@/lib/gigDaySteps';
import { toLocalDateString } from '@/lib/dates';
import { useLargeText } from '@/lib/textScale';
import type { QuoteTurn } from '@/lib/quoteTurn';
import { YourTurnList, type YourTurnHandlers } from '@/app/components/home/YourTurnList';
import { NextUpCard, NextUpEmpty, type NextUpKind } from '@/app/components/home/NextUpCard';
import { bandMarks } from '@/lib/bandColor';
import { ComingUpList, type ComingUpItem } from '@/app/components/home/ComingUpList';
import { GetStarted, InviteStep, useBandSongCount, useWaitingInvites } from '@/app/components/home/GetStarted';
import { requestInviteSheet } from '@/app/components/notifications/InviteNoticeActions';
import { useInviteStepAway } from '@/lib/inviteStep';
import { feeCurrency } from '@/lib/homeMoney';
import { HomeLabel } from '@/app/components/home/HomeLabel';
import { useSubPlaces, useSuggestionsToReview } from '@/app/components/home/useAdminAsks';
import { usePlugByHand } from '@/app/hooks/usePlugByHand';
import { plugWords } from '@/lib/plugNotice';
import { useQuoteSignals } from '@/app/components/quotes/useQuoteSignals';
import { dbQuoteToAppQuote } from '@/lib/services/quotes';
import { openSongSuggestions } from '@/lib/services/songSuggestions';
import { NumbersLine, type HomeNumber } from '@/app/components/home/NumbersLine';
import { PollPads } from '@/app/components/answers/PollPads';
import { useAskedBy } from '@/app/components/songs/useAskedBy';
import { beforeUndo, cantOn, givenFor, membersOn } from '@/lib/oneNight';
import { sendAnswerNow, useGivenAnswers, type RowAnswer } from '@/lib/rowAnswer';
import { BandTools, type BandTool } from '@/app/components/home/BandTools';
import { PillButton } from '@/app/components/bw/Form';
import { DeskFacts } from '@/app/components/home/DeskFacts';
import { openMaps } from '@/app/components/ui/MapsLink';
import { DayFirstStep, DayMine, DayNews, DayNext, Waiting, type DayChanges } from '@/app/components/home/HomeDay';
import { daysFromToday, relativeDays } from '@/app/components/duo/modes/shared';
import { askSpot, type SpotFocus } from '@/lib/spotlight';
import { askKeysOf, publishHomeAsks } from '@/lib/homeAsks';
import { useUntoldAnswers } from '@/app/hooks/useUntoldAnswers';
import { personName } from '@/lib/personName';
import { clockLabel } from '@/lib/clock';
import { subAsks, subEvents, subRequestOf } from '@/lib/subHome';
import type { DeputyGig } from '@/lib/services/deputies';
import { earliestOn, nextNight } from '@/lib/nextNight';
import { byFirstCall, endsAfterMidnightNow, firstCall, isToday, onePerEvent, rowTimes, stillOn } from '@/lib/upcomingList';
import { gigNow, runsLate } from '@/lib/gigTiming';
import { collapseResidencyNights } from '@/lib/residency';
import { useResidencyProblems } from '@/app/components/residency/useResidencyProblems';
import { homeFirst, myOtherDates, type OtherBands } from '@/lib/otherBands';
import type { PipelineTotal } from '@/lib/quotePipeline';


interface DashboardData {
  eventStats: {
    totalEvents: number;
    confirmedEvents: number;
    totalRevenue: number;
    upcomingEvents: number;
    revenueChange?: number;
    /** This year's fees of the admin's own personal gigs: never in totalRevenue (A-1). */
    personalRevenue?: number;
    /** This year's band gigs in other currencies, per currency: never in totalRevenue (Codex delta 12-17 M1). */
    otherRevenue?: Record<string, number>;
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
  } | null;
  memberStats?: {
    totalEarned: number;
    confirmedFee: number;
    pendingFee: number;
    revenueChange: number;
    confirmedCount: number;
    /** The year PLAYED counts (lib/homeMoney). */
    year?: number;
    /** Own pay on band gigs in other currencies, per currency: never in the tiles (Codex delta 12-17 M1). */
    otherPay?: Record<string, number>;
  } | null;
  upcomingEvents: any[];
  /** Yesterday's: when each ended. */
  lastNight?: any[];
  /** Gigs not confirmed yet: my own answer to them waits in Your turn. */
  possibleEvents?: any[];
  recentQuotes: any[];
}

/** What could not be read and has no kept copy: unknown, never 0 or "nothing". */
export interface HomeUnread {
  /** The dates: gigs and rehearsals. */
  dates?: boolean;
  /** An admin's "Booked". */
  revenue?: boolean;
  /** A member's own numbers. */
  mine?: boolean;
  quotes?: boolean;
  /** A read behind Your turn failed (dates, line-ups, polls, quotes). */
  turn?: boolean;
  /** They are being read the first time. */
  turnWaiting?: boolean;
}

interface HomeViewProps {
  /** Unread "How do you plug in?" notices (361), and opening one. */
  plugNotices?: Array<{ id: string; band_id?: string | null; body?: string | null; data?: Record<string, unknown> | null }>;
  onPlugIn?: (noticeId: string) => void;
  /** The notices: "Are you in?" asked again says what changed. */
  askNotices?: readonly AskNotice[];
  unread?: HomeUnread;
  /** Ask again for what `unread` names. */
  onRetryUnread?: () => void;
  selectedBand: Band;
  /** The events read failed (Dec 20 feedback 87/303): Next up says so, never "No upcoming dates". */
  eventsLoadFailed?: boolean;
  eventsStaleSince?: number | null;
  onRetryEvents?: () => void;
  expandedCard: ExpandedCardType;
  /** The newest notice: what waits for an admin is read again. */
  newsKey?: string;
  setExpandedCard: (card: ExpandedCardType) => void;
  upcomingRehearsals: EventItem[];
  isHidden: boolean;
  /** A page of the menu (Members, Repertoire…) is over Home: what it may change is counted again when it goes. */
  pageOpen?: boolean;
  /** The Band page stands over Home: nothing here can be reached. */
  covered?: boolean;
  dashboardData?: DashboardData;
  dashboardLoading?: boolean;
  /** The dates (a member's: their lineups too) are being read for the first time on this phone: nothing is known yet. */
  datesWaiting?: boolean;
  /** The polls are still being read: what Home asks isn't all there yet. */
  pollsWaiting?: boolean;
  onQuickAction?: (action: string) => void;
  /** "New song" under Band tools (a member suggests one). */
  onNewSong?: () => void;
  onViewChange?: (tab: string) => void;
  onFilterEvents?: (filter: string) => void;
  /** date: the date tapped, for one date of a repeating rehearsal (Codex #297 B1). */
  onSelectEvent?: (eventId: string, date?: string) => void;
  /** Two columns: the gig or rehearsal open beside, its row is lit. */
  openEvent?: { eventId?: string; date?: string } | null;
  /** 250: open a residency's page. */
  onOpenResidency?: (seriesId: string) => void;
  /** "Go live" on the next gig: opens it in Stage mode. */
  onGoLive?: (eventId: string, date?: string) => void;
  isAdmin?: boolean;
  isSolo?: boolean;  // PLG: Solo mode hides collaborative features
  /** "Start here" (alone, no date yet) is above: the first date is added from there, not from an empty Next up too. */
  startHere?: boolean;
  /** In no band, with dates: the ways to their songs and to a band, under the dates (SoloWays). */
  ways?: React.ReactNode;
  /** What the app writes above Home (the band I left, the first steps with no band): on the Duo standing like a laptop the desk covers it, so it is on the desk too. */
  deskLead?: React.ReactNode;
  rehearsalPolls?: RehearsalPoll[];
  onConvertProposal?: (poll: RehearsalPoll) => void;
  onPollUpdated?: () => void;
  /** What the person's other bands ask: rows of Your turn too, with their name. */
  elsewhere?: OtherBands | null;
  /** What bands ask me as a sub, and the gigs I said yes to: they open in Sub gigs. */
  subGigs?: DeputyGig[];
  onOpenSub?: (requestId: string) => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
  currentUserId?: string;
  /** Member's own fee per event id (event_members.fee). Empty for admins. */
  userFeeMap?: Record<string, number>;
  /** Opens the Identity hub's "Band tools" (the ↗ of Home's Band tools). */
  onOpenAllAssets?: () => void;
  /** The band's library counts (the hub's), for one live line per band tool (W-4). */
  assetCounts?: AssetCounts;
  /** Opens Settings → Plan (the launch notice, paid plans P3a). */
  onOpenPlan?: () => void;
  // ── iPhone Duo · Laptop pose (BandDeskMode) ──
  /** Line-up per event id (AuthenticatedApp `eventMembersMap`): the poster's names and pending RSVPs. */
  eventMembersMap?: Record<string, { name: string; userId?: string; status?: string; cantNights?: readonly string[] }[]>;
  /** 2.0: an answer given on a row, sent once its Undo is over; `date`: the day the row showed. */
  onAnswerEvent?: (eventId: string, answer: RowAnswer, date?: string | null) => void;
  /** A possible date answered on its row. */
  onAnswerHold?: (eventId: string, answer: RowAnswer) => void;
  /** The answer sheet, with a note to write. */
  onAnswerNote?: (eventId: string, answer: RowAnswer, via: 'invite' | 'hold') => void;
  /** The admins weren't told of a saved answer: sends the notice again. */
  onTellAdmins?: () => void;
  /** A poll with nothing left to answer: its notices are done with. */
  onPollRead?: (pollId: string, poll: RehearsalPoll | null) => void;
  /** Opens a rehearsal poll (vote sheet) from the Band desk's action items. */
  onOpenPoll?: (poll: RehearsalPoll) => void;
  onCreateGig?: () => void;
  /** A new band's first date, a gig or a rehearsal: the + menu, where both are. */
  onAddDate?: () => void;
  onCreateRehearsal?: () => void;
  onCreateQuote?: () => void;
  onCreateTask?: () => void;
  /** Reopens an unfinished "New gig" saved as a draft. */
  onOpenEventDraft?: (draft: EventDraft) => void;
  /** "Review payouts": opens the gig on its Fee & payouts sheet. */
  onReviewPayouts?: (eventId: string, date?: string) => void;
  /** A quote accepted (246): opens it on the quotes card, where its gig is made. */
  /** `turn`: from a row of "Your turn", the step its button names. */
  onOpenQuote?: (quoteId: string, turn?: QuoteTurn) => void;
  /** Members: "My money", their own pay in this band (a gig to show first). */
  onOpenMyMoney?: (eventId?: string, date?: string) => void;
  /** Admins: a series ending in two weeks, 3 more months (owner request Dec 15). */
  onExtendSeries?: (eventId: string) => void;
  /** The band's rates and payment details, from the sheet that asks a late client (admins). */
  onOpenBandSettings?: (afterClose?: () => void) => void;
  /** Two panes: the next date and the numbers move to the right side, with what changed (HomeDay). */
  day?: {
    /** Where it is drawn; null until it is on the page. */
    host: HTMLElement | null;
    changes: DayChanges;
    /** Who is on an event: read, not yet, or it failed. A copy from before may be in eventMembersMap. */
    lineups: (eventId: string) => 'read' | 'waiting' | 'failed';
    /** No date to show, and that is not an answer yet: they weren't read. */
    datesUnread?: 'waiting' | 'failed';
    /** Someone who is not in the band (a sub), by name. */
    nameOf: (m: { userId?: string; name: string }) => string;
    onRetryLineups: () => void;
    onPersonalGig: () => void;
    /** Nothing is open over it. */
    inView: boolean;
  };
}

const NO_LINEUP: NonNullable<HomeViewProps['eventMembersMap']>[string] = [];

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

/**
 * Width of an element, followed as it changes (Home's one/two columns). Give it a line with no
 * height: the columns themselves grow as their rows arrive, and each time the browser said
 * "ResizeObserver loop completed with undelivered notifications" for a width that is the same.
 */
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

/** The menu's own icons, one per band tool. */
const TOOL_ICONS: Record<string, BandTool['icon']> = {
  'Setlist & Repertoire': Music,
  'Band Members': Users,
  Inventory: Box,
  'Task Templates': CheckSquare,
  'Contracts & Riders': FileSignature,
  'View Analytics': BarChart3,
};

export const HomeView: React.FC<HomeViewProps> = ({
  selectedBand,
  eventsLoadFailed = false,
  eventsStaleSince = null,
  onRetryEvents,
  onOpenPlan,
  expandedCard: _expandedCard,
  newsKey,
  setExpandedCard,
  upcomingRehearsals,
  isHidden,
  pageOpen = false,
  covered = false,
  dashboardData,
  dashboardLoading,
  datesWaiting,
  pollsWaiting,
  onQuickAction,
  onNewSong,
  onViewChange,
  onFilterEvents,
  onSelectEvent: onSelectOwn,
  openEvent,
  onOpenResidency,
  onGoLive,
  isAdmin: _isAdminProp = true,
  isSolo = false,
  startHere = false,
  ways,
  deskLead,
  rehearsalPolls = [],
  onConvertProposal,
  onPollUpdated,
  elsewhere,
  subGigs,
  onOpenSub,
  plugNotices,
  onPlugIn,
  askNotices,
  onShowToast,
  currentUserId,
  userFeeMap,
  onOpenAllAssets,
  assetCounts,
  eventMembersMap,
  onAnswerEvent,
  onAnswerHold,
  onAnswerNote,
  onTellAdmins,
  onPollRead,
  onOpenPoll,
  onCreateGig,
  onAddDate,
  onCreateRehearsal,
  onCreateQuote,
  onCreateTask,
  onOpenEventDraft,
  onReviewPayouts,
  onOpenQuote,
  onOpenMyMoney,
  onExtendSeries,
  onOpenBandSettings,
  day,
  unread,
  onRetryUnread,
}) => {
  useCurrency(); // re-render money labels when the band currency changes
  const t = useT();
  // Use the band context for role, fall back to prop for backwards compatibility
  const { isAdmin: isAdminFromContext, selectedBand: contextBand, bands: myBands } = useBand();
  // People in several bands: whose event it is, on Next up and Coming up (lib/bandColor).
  const myBandMarks = useMemo(() => bandMarks(myBands), [myBands]);
  const bandMarkOf = (event: any) => event?.sub?.band ?? (event?.band_id ? myBandMarks[event.band_id] : undefined);
  // A date as a sub has no page in a band of mine: Sub gigs, on that gig.
  const subDates = useMemo(() => subEvents(subGigs), [subGigs]);
  // My dates in my other bands (walk C3): with that band's name, and nothing of its money.
  const given = useGivenAnswers();
  /** Which date is whose: a no still to be undone moves nothing under the finger. */
  const dateLineups = useMemo(() => eventMembersMap && beforeUndo(eventMembersMap, given, currentUserId), [eventMembersMap, given, currentUserId]);
  const otherDates = useMemo(() => myOtherDates(elsewhere?.events ?? [], dateLineups, currentUserId, toLocalDateString(new Date())), [elsewhere?.events, dateLineups, currentUserId]);
  /** Not the band on screen: a band I play for as a sub, or another of mine. */
  const awayBand = (event: any): string | undefined => event?.sub?.band.name ?? event?.other;
  const onSelectEvent = onSelectOwn && ((id: string, date?: string) => {
    const request = subRequestOf(id);
    if (request) onOpenSub?.(request);
    else onSelectOwn(id, date);
  });
  const isAdmin = isAdminFromContext ?? _isAdminProp;
  // Laptop pose: the Band desk covers the whole screen, so the Home under it
  // is out of reach (no taps, focus or screen reader), not just out of sight.
  const underDesk = useLaptopPose();
  const coveredProps = underDesk || covered ? ({ inert: '', 'aria-hidden': true } as Record<string, unknown>) : {};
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

  const formatRevenue = (value: number, code?: string | null): string => {
    const symbol = code ? currencySymbol(code) : sym();
    if (value >= 1000) {
      return `${symbol}${localDecimal((value / 1000).toFixed(1))}k`;
    }
    return `${symbol}${value}`;
  };

  const memberStats = dashboardData?.memberStats;
  const revenue = isAdmin ? (dashboardData?.eventStats?.totalRevenue || 0) : (memberStats?.totalEarned || 0);
  const confirmedCount = isAdmin
    ? (dashboardData?.eventStats?.confirmedEvents || 0)
    : (memberStats?.confirmedCount || 0);
  const personalRevenue = dashboardData?.eventStats?.personalRevenue || 0;
  // Codex delta 12-17 (M1): money in another currency than the band's is never added to the tiles.
  const otherMoney = Object.entries((isAdmin ? dashboardData?.eventStats?.otherRevenue : memberStats?.otherPay) || {})
    .filter(([, v]) => v > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, v]) => formatQuoteMoney(v, currencySymbol(code), intlLocale()))
    .join(' · ');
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
  /**
   * A date I said no to is not mine, for an admin too: never Next up, Coming up or the desk's
   * gig (the calendar hides it by the same rule, lib/eventVisibility). What the band still
   * needs from its admins there stays in Your turn.
   */
  const saidNo = useCallback(
    (e: any) => !!currentUserId && !!eventMembersMap?.[String(e.occurrence_of || e.eventId || e.id)]?.some((m) => m.userId === currentUserId && m.status === 'declined'),
    [eventMembersMap, currentUserId],
  );
  /** Nor is the one night of a repeating rehearsal I can't make (355): its next one is. */
  const nightOff = useCallback(
    (e: any) => cantOn(dateLineups?.[String(e.occurrence_of || e.eventId || e.id)]?.find((m) => m.userId === currentUserId), e.event_date || e.date),
    [dateLineups, currentUserId],
  );
  const upcomingGigsAndRehearsals = React.useMemo(() => {
    const raw = [...(dashboardData?.upcomingEvents || []), ...subDates, ...otherDates];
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

      if (s === 'cancelled' || saidNo(e)) return false;

      const isRehearsal = type === 'rehearsal' || s === 'rehearsal';
      if (isRehearsal) return true;

      const isConfirmedGig = (s === 'confirmed' || s === 'completed');
      const isQuoteOrDraft = s === 'quoted' || s === 'quote' || s === 'tentative' || s === 'draft' || s === 'pending';
      // 85: until it ends (a show past midnight stays), not until its day ends.
      return isConfirmedGig && !isQuoteOrDraft && (!d || d >= todayStr || stillOn(e, now) || nextNight(e, now) !== null);
    });

    // 1. The same event read twice (its row and the app's rehearsal item) once.
    // 89: by the event, never by title, day and time (two lessons at 5 PM are two).
    const uniqueBase: any[] = onePerEvent(filtered);

    // 2. Expand recurring rehearsals into individual upcoming events (e.g. weekly rehearsals)
    const expandedList: any[] = [];
    uniqueBase.forEach((e: any) => {
      const rawDate = e.event_date || e.date || '';
      const d = rawDate.includes('T') ? rawDate.split('T')[0] : rawDate;
      const type = (e.event_type || e.eventType || '').toLowerCase();
      const s = (e.status || '').toLowerCase();
      const isRehearsal = type === 'rehearsal' || s === 'rehearsal';
      const isRecurring = Boolean(e.is_recurring || e.recurrence_rule || (e.recurrence && e.recurrence !== 'once'));

      // If base event date is today or future (or it is still on past midnight, 85), add it
      if (d && (d >= todayStr || stillOn(e, now)) && !isSkippedOccurrence(e, d)) {
        expandedList.push(e);
      }

      // One that repeats: its dates to come. Only
      // from the series row: a date already expanded is not a new series
      // start (Codex #285 M1: Jan 31 monthly showed a phantom Mar 28).
      // AuthenticatedApp marks its dates with `occurrence_of`; the id check
      // stays for dates built without the mark (EventsView's `<id>-occ-<date>`).
      if ((isRehearsal ? isRecurring : e.is_recurring && e.recurrence_rule) && d && !e.occurrence_of && !String(e.id ?? '').includes('-occ-')) {
        const rule = e.recurrence_rule || {};
        const freq = (rule.freq || rule.frequency || e.recurrence || 'weekly').toLowerCase();
        const until = rule.until ? new Date(rule.until) : new Date(now.getFullYear(), now.getMonth() + 4, 0);
        const maxCount = rule.count || 24;
        for (const cursor of repeatDates(d, { ...rule, frequency: freq }, until, maxCount, earliestOn(now))) {
          const occDate = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
          if ((occDate >= todayStr || stillOn({ ...e, event_date: occDate, date: occDate }, now)) && occDate !== d && !isSkippedOccurrence(e, occDate)) {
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

    // 3. Generated dates never twice with a row already there (same series, same date).
    const finalEvents: any[] = onePerEvent(expandedList.filter((e) => !nightOff(e)));

    // 4. What the band has to be at first comes first (B4), rehearsals too.
    finalEvents.sort(byFirstCall(now));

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
    return homeFirst(listed, todayStr).slice(0, 4);
  }, [dashboardData?.upcomingEvents, subDates, otherDates, upcomingRehearsals, residencyProblems, saidNo, nightOff]);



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
  const songPages = useSongPageV2();
  const notesOn = useBandFlag(isSolo ? null : contextBand?.id, 'rehearsal_notes');
  const bandNotes = useBandNotes(isSolo ? null : contextBand?.id, currentUserId, notesOn);
  // Practised is ticked on the song page (Your turn → Open); the row leaves
  // Home once every note of that song is practised.
  // Live v2 Q4: songs I hid from Home wait on the To practice page (See all).
  const practiseAll = useMemo(() => toPractise(bandNotes.notes, currentUserId), [bandNotes.notes, currentUserId]);
  // What's new (Part N): "New" on the way to the To practice page until it is opened.
  const askedBy = useAskedBy();
  const practiseBadge = useOptionalNewBadge('to-practise');
  const practiseGroups = useMemo(() => splitHidden(practiseAll, bandNotes.hidden).home, [practiseAll, bandNotes.hidden]);
  // Possible gigs still at quote stage (178): members keep the date free.
  const [dateHolds, , holdsUnread] = useMyDateHolds(!isSolo);
  // Duo Laptop pose: Home sits under the desk, so a hold opens in a sheet.
  const [holdSheetId, setHoldSheetId] = useState<string | null>(null);
  const holdInSheet = dateHolds?.find((h) => h.eventId === holdSheetId) ?? null;
  // A quote accepted (246): admins "create the gig" (this band's quotes),
  // members "Date confirmed" until Close. A confirmed date is no longer a
  // possible gig to answer.
  const [quoteReminders, setQuoteReminders, remindersUnread] = useMyQuoteReminders(!isSolo);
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
  // Who waits for it, by the name the lineup shows; a member who has left the lineup by the band's.
  const payoutName = (a: { eventId: string; userId: string }) =>
    eventMembersMap?.[a.eventId]?.find((m) => m.userId === a.userId)?.name ||
    personName((contextBand?.members as { user_id?: string; profile?: Parameters<typeof personName>[0] }[] | undefined)?.find((m) => m.user_id === a.userId)?.profile, '');

  // ── iPhone Duo · Laptop pose: Band desk (renders nothing in other postures) ──
  const deskNextGig = useMemo<DeskGig | null>(() => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const upcoming = [...(dashboardData?.upcomingEvents || []), ...subDates]
      .filter((e: any) => {
        const d = String(e.event_date || e.date || '').slice(0, 10);
        // 85: a show past midnight is still the next one until it ends.
        return !!d && (d >= todayStr || stillOn(e, now)) && (e.status || '').toLowerCase() !== 'cancelled' && !saidNo(e) && !nightOff(e);
      })
      .sort(byFirstCall(now));
    // A rehearsal by its type or, on calendar items, its status.
    const isRehearsal = (e: any) => eventKindOf(e) === 'rehearsal';
    // The date in Next up: half folded or open, Home shows the same one. (Before the lists are there: the
    // next confirmed gig, or the next rehearsal.)
    const gig =
      upcomingGigsAndRehearsals[0] ||
      upcoming.find((e: any) => !isRehearsal(e) && ['confirmed', 'completed'].includes((e.status || '').toLowerCase())) ||
      upcoming.find(isRehearsal);
    if (!gig) return null;
    const id = String(gig.eventId || gig.id);
    const lineup = membersOn(eventMembersMap?.[String(gig.occurrence_of || id)] || [], gig.event_date || gig.date)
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
      band: gig.band_id ?? null,
      venue: gig.venue_name || gig.venueName || (typeof gig.location === 'string' && gig.location !== 'TBD' ? gig.location : null) || null,
      city: gig.venue_city || gig.venueCity || null,
      loadIn: gig.load_in_time || gig.loadInTime || null,
      soundcheck: gig.soundcheck_time || gig.soundcheckTime || null,
      start: gig.start_time || gig.time || null,
      end: gig.end_time || gig.endTime || null,
      // As a sub: whose gig it is. Their line-up isn't mine to read, nor is my pay the gig's fee.
      lineup: gig.sub ? [gig.sub.band.name] : gig.other ? [gig.other] : lineup,
      fee: !gig.sub && !gig.other && Number.isFinite(fee) && fee > 0 ? fee : null,
      currency: feeCurrency(gig),
    };
  }, [dashboardData?.upcomingEvents, upcomingGigsAndRehearsals, subDates, eventMembersMap, saidNo, nightOff, t]);

  // ── Part U (U2.1): "Your turn", one list of what waits on me ──
  // To-dos given to me: read again whenever Home is.
  const myTodos = useMyTodos(currentUserId, isSolo ? null : contextBand?.id, dashboardData?.upcomingEvents);
  const todosUnread = useMyTodosUnread(currentUserId, isSolo ? null : contextBand?.id);
  const todosWaiting = useMyTodosWaiting(currentUserId, isSolo ? null : contextBand?.id);
  // 2.0: answered on the row. A poll stays while its dates are tapped, until Done.
  const [voting, setVoting] = useState<ReadonlySet<string>>(() => new Set());
  const untold = useUntoldAnswers(currentUserId);
  // Admins: what a client or a member asked.
  const asksOf = isAdmin && !isSolo ? contextBand?.id ?? null : null;
  // The quotes as the Quotes list has them, and where each stands, by the same read. Again when a notice comes in,
  // when Quotes closes, and when a gig's day, hours or state change (a quote can be of another day than its gig).
  const turnQuotes = useMemo(() => (asksOf ? (dashboardData?.recentQuotes ?? []).map((q) => dbQuoteToAppQuote(q)) : []), [asksOf, dashboardData?.recentQuotes]);
  const gigDays = useMemo(
    () => [...(dashboardData?.upcomingEvents ?? []), ...(dashboardData?.possibleEvents ?? [])].map((e) => [e.eventId || e.id, e.event_date || e.date, e.start_time || e.time, e.end_time, e.status].join()).join('|'),
    [dashboardData?.upcomingEvents, dashboardData?.possibleEvents],
  );
  const { signals: quoteSignals, failed: quotesUnread } = useQuoteSignals(asksOf, turnQuotes, `${_expandedCard ?? ''}:${newsKey ?? ''}:${gigDays}`);
  // Admins: a client late to pay, asked from its row with Money's own sheet. Read again when a notice comes in ("paid").
  const { overview: money, status: moneyStatus, reload: reloadMoney } = useMoneyOverview(asksOf);
  const moneyUnread = moneyStatus === 'error';
  // Anything of these not read: never "all caught up". Try again reads them all (the quotes with the dates).
  const turnUnread = !!(unread?.turn || (payoutsStatus.failed && !payoutsDueRaw) || holdsUnread || remindersUnread || todosUnread || (quotesUnread && !quoteSignals) || moneyUnread);
  // Being read the first time: "all caught up" is only said once everything is known.
  const turnWaiting = !!(unread?.turnWaiting || dateHolds === null || quoteReminders === null || !payoutsDueRaw || todosWaiting || (asksOf && turnQuotes.length > 0 && !quoteSignals) || moneyStatus === 'loading');
  const retryTurn = () => {
    onRetryUnread?.();
    window.dispatchEvent(new CustomEvent(PAYOUTS_CHANGED));
    window.dispatchEvent(new CustomEvent(DATE_HOLDS_CHANGED));
    todosChanged();
  };
  const suggestions = useSuggestionsToReview(asksOf, newsKey, currentUserId);
  const plugByHand = usePlugByHand((plugNotices ?? []).map((n) => String(n.band_id || n.data?.band_id || '')).filter(Boolean));
  const plugAsks = (plugNotices ?? []).map((n) => {
    const bandId = String(n.band_id || n.data?.band_id || '');
    return {
      id: n.id,
      bandId,
      words: plugWords(n.data, plugByHand[bandId] ?? null, t, n.body ?? ''),
      bandName: bandId === contextBand?.id ? '' : String(n.data?.band_name ?? ''),
    };
  });
  const plugKey = JSON.stringify(plugAsks);
  // The gigs somebody can't make: a sub's yes comes in with a notice, or by the admin's hand on the gig's page.
  const shortGigs = useMemo(
    () => (dashboardData?.upcomingEvents ?? []).map((e) => String(e.eventId || e.id || '')).filter((id) => eventMembersMap?.[id]?.some((m) => String(m.status || '').toLowerCase() === 'declined')),
    [dashboardData?.upcomingEvents, eventMembersMap],
  );
  const subPlaces = useSubPlaces(asksOf, shortGigs, `${!!isHidden}:${newsKey ?? ''}`);
  const owing = money?.owing;
  const lastNews = useRef(newsKey);
  useEffect(() => {
    // The first list of notices is not news: the money is being read already.
    if (lastNews.current && newsKey !== lastNews.current) reloadMoney();
    lastNews.current = newsKey;
  }, [newsKey, reloadMoney]);
  // Marked paid, or asked, by another admin meanwhile: at the pace of the quotes' own read, the two are one row.
  useBackInFront(reloadMoney, BACK_MS, !!asksOf);
  // The list and "all caught up" go by the same time: new when a show ends, at noon after one with no hours, at midnight.
  const shows = { events: dashboardData?.upcomingEvents || [], lastNight: dashboardData?.lastNight, quoteSignals };
  // The day's Live comes at its minute (liveTime below); with nothing on today, an hour is enough.
  const onToday = upcomingGigsAndRehearsals[0] ? String((upcomingGigsAndRehearsals[0] as any).event_date || (upcomingGigsAndRehearsals[0] as any).date || '').slice(0, 10) <= toLocalDateString(new Date()) : false;
  const minute = useNowUntil((at) => new Date(at.getTime() + (onToday ? 30_000 : 3_600_000)));
  const now = useNowUntil((at) => nextTurnChange(at, { ...shows, owing, quotes: turnQuotes, polls: activePolls, elsewhere: elsewhere ?? undefined, possible: dashboardData?.possibleEvents, holds: dateHolds ?? undefined }));
  const todayIso = toLocalDateString(now);
  const moneyDay = useRef(todayIso);
  useEffect(() => {
    // What is owed is read by its day: tonight's gig is to collect from tomorrow.
    if (moneyDay.current !== todayIso) reloadMoney();
    moneyDay.current = todayIso;
  }, [todayIso, reloadMoney]);
  const { ask: askClient, layer: askClientLayer } = useAskClient({
    bandId: asksOf ?? '',
    bandName: contextBand?.name || '',
    wayBack: 'home',
    onChanged: reloadMoney,
    onOpenEvent: (id) => onSelectEvent?.(id),
    onOpenBandSettings,
  });
  const allTurnItems = useMemo(
    () =>
      yourTurn({
        today: todayIso,
        now,
        userId: currentUserId,
        untold,
        isAdmin: !!isAdmin && !isSolo,
        ...shows,
        possible: dashboardData?.possibleEvents,
        lineups: dateLineups,
        covered: subPlaces?.covered,
        asked: subPlaces?.asked,
        holds: (dateHolds || []).map((h) => ({
          eventId: h.eventId,
          date: h.date,
          startTime: h.startTime,
          endTime: h.endTime,
          bandId: h.bandId,
          myAnswer: h.myAnswer,
          bandName: h.bandName,
          place: holdPlace(h),
          goTo: placeToReach({ venue: h.venueName, city: h.venueCity }),
          time: holdTime(h),
        })),
        payouts: payoutGigs,
        awaiting: payoutsAwaitingReceipt.map((a) => (a.flaggedAt ? { ...a, name: payoutName(a) } : a)),
        polls: activePolls,
        elsewhere: elsewhere ?? undefined,
        subs: subAsks(subGigs),
        voting,
        canVote: (p) => canVoteInPoll(p as RehearsalPoll, currentUserId),
        quotes: turnQuotes,
        suggestions,
        plugAsks,
        owing,
        practise: practiseGroups.map((g) => {
          const lead = leadNote(g.notes);
          return isAsk(lead) ? { ...g, asked: { by: lead.onlyMe ? '' : askedBy(lead) ?? t('An admin'), words: lead.body || t('Practice this song') } } : { ...g, notes: g.notes.filter((n) => !n.onlyMe), lastDate: lead.date };
        }),
        todos: myTodos,
        accepted: dueReminders
          .filter((r) => r.kind === 'create_gig')
          .map((r) => ({ quoteId: r.quoteId, eventId: r.eventId, client: r.clientName, title: r.title, date: r.date })),
        confirmed: dueReminders
          .filter((r) => r.kind === 'date_confirmed' && r.date)
          .map((r) => ({ quoteId: r.quoteId, date: r.date as string, place: holdPlace(r), time: holdTime(r), bandName: r.bandName, eventId: r.eventId })),
        confirmedEventIds: confirmedIds,
      }),
    [dueReminders, confirmedIds, now, todayIso, currentUserId, isAdmin, isSolo, dashboardData?.upcomingEvents, dashboardData?.lastNight, dashboardData?.possibleEvents, turnQuotes, dateLineups, contextBand?.members, dateHolds, payoutGigs, payoutsAwaitingReceipt, activePolls, voting, practiseGroups, myTodos, untold, quoteSignals, suggestions, plugKey, owing, elsewhere, subGigs, subPlaces],
  );
  // Sent: off the list at once, whatever is still being read again.
  const turnItems = useMemo(
    () => allTurnItems.filter((i) => givenFor(given, i.kind === 'rsvp' ? i.event.id : i.kind === 'hold' ? i.eventId : '')?.state !== 'sent'),
    [allTurnItems, given],
  );
  // Money that comes on the list once the show is over: until then nobody is "all caught up".
  const moneyToCome = !turnItems.length && !!owing?.some((c) => mayStillPlay(c, { ...shows, now }));
  const pollOf = (id: string) => activePolls.find((p) => p.id === id) ?? elsewhere?.polls.find((p) => p.id === id);
  const turnHandlers: YourTurnHandlers = {
    // Its page shows the answer given: sent before it opens.
    onOpenEvent: (id, date) => {
      void sendAnswerNow(id);
      onSelectEvent?.(id, date);
    },
    onOpenSub,
    onOpenHold: (id) => {
      void sendAnswerNow(id);
      setHoldSheetId(id);
    },
    ...(onAnswerEvent
      ? {
          onAnswer: (item, answer) => (item.kind === 'hold' ? onAnswerHold?.(item.eventId, answer) : onAnswerEvent(item.event.id, answer, item.event.date)),
          onAnswerNote: onAnswerNote && ((item, answer) => (item.kind === 'hold' ? onAnswerNote(item.eventId, answer, 'hold') : onAnswerNote(item.event.id, answer, 'invite'))),
        }
      : {}),
    onTellAdmins,
    renderPoll: (pollId) => {
      const poll = pollOf(pollId);
      if (!poll || !currentUserId || !poll.options?.length) return null;
      return (
        <PollPads
          poll={poll}
          userId={currentUserId}
          touched={voting.has(pollId)}
          onTouched={() => setVoting((v) => (v.has(pollId) ? v : new Set(v).add(pollId)))}
          onDone={() => {
            setVoting((v) => new Set([...v].filter((id) => id !== pollId)));
            onPollRead?.(pollId, pollOf(pollId) ?? null);
          }}
          onOpen={() => onOpenPoll?.(poll)}
          onUpdated={onPollUpdated}
          onShowToast={onShowToast}
        />
      );
    },
    // A member's own pay opens My money (per gig, status, Received); admins the gig's payouts.
    onPay: (id, date) => (!isAdmin && onOpenMyMoney ? onOpenMyMoney(id, date) : (onReviewPayouts ?? onSelectEvent)?.(id, date)),
    onVote: (pollId) => {
      const poll = pollOf(pollId);
      if (poll) onOpenPoll?.(poll);
    },
    onBuildPoll: (pollId) => {
      const poll = pollOf(pollId);
      if (poll) onConvertProposal?.(poll);
    },
    // A-11: the quote itself, not the list.
    onReviewSuggestions: () => {
      onQuickAction?.('Setlist & Repertoire');
      openSongSuggestions({});
    },
    onOpenQuote: (quoteId, turn) => (onOpenQuote ? onOpenQuote(quoteId, turn) : setExpandedCard('quotes')),
    onAckDate: (quoteId) => void ackDate(quoteId),
    onExtendSeries,
    onAskClient: askClient,
    onOpenResidency: (seriesId) => onOpenResidency?.(seriesId),
    // Case 57: the reader opens at once (loading, then the song; offline, the copy on this phone; or why not).
    onPlugIn,
    notices: askNotices,
    onPractise: (songId, title) => {
      if (contextBand?.id) void openPracticeSong(songId, contextBand.id, { title, userId: currentUserId, page: songPages });
    },
  };
  // One column on phones and narrow panes; two from 720 px (iPad, Duo open).
  const [columnsRef, columnsWidth] = useElementWidth();
  const twoCol = !day && columnsWidth >= 720;
  /** With the phone's text enlarged the header takes that room: the first title went under it (walk 12-R2). */
  const largeText = useLargeText();
  // The questions asked here: no pop-up opens by itself over their row.
  const datesRead = !datesWaiting && !dashboardLoading && !pollsWaiting && (isSolo || dateHolds !== null);
  useEffect(() => {
    publishHomeAsks({ bandId: contextBand?.id ?? null, settled: datesRead, keys: askKeysOf(turnItems) });
  }, [contextBand?.id, datesRead, turnItems]);
  useEffect(() => () => publishHomeAsks(null), []);
  // A new band (admin, nobody else, nothing planned): the Get started steps.
  const bandMembers = contextBand?.members?.length ?? 0;
  const maybeNewBand = !!isAdmin && !isSolo && !!contextBand?.id && (dashboardData?.upcomingEvents || []).length === 0;
  const songCount = useBandSongCount(contextBand?.id, maybeNewBand, pageOpen);
  // With a date the first steps are over, but a band of one still has its band to invite: until somebody
  // joins, or the leader puts it away. An empty roster is one not read.
  const [inviteAway, putInviteAway] = useInviteStepAway(currentUserId, contextBand?.id);
  const inviteAlone = !!isAdmin && !isSolo && !maybeNewBand && !eventsLoadFailed && bandMembers === 1 && !inviteAway;
  const waitingInvites = useWaitingInvites(contextBand?.id, (maybeNewBand && bandMembers <= 1) || inviteAlone, pageOpen);
  const inviteBand = () => {
    requestInviteSheet();
    onQuickAction?.('Band Members');
  };

  // The plan's cards at the top of Home. On the Duo standing like a laptop the desk covers Home, so they are on the desk.
  const planCards = (
    <>
      {/* Whoever pays, admin or not: a refused card (walk 12-28, G5). */}
      {contextBand?.id && (
        <motion.div variants={dashboardItemVariants} className="empty:hidden">
          <CardRefusedCard bandId={contextBand.id} onOpenPlan={onOpenPlan} />
        </motion.div>
      )}
      {/* Paid plans: the launch notice for admins, while the plans are off (§5.3). */}
      {isAdmin && !isSolo && contextBand?.id && (
        // empty:hidden: with no notice to show, no extra gap above Your turn.
        <motion.div variants={dashboardItemVariants} className="empty:hidden">
          <LaunchNoticeCard bandId={contextBand.id} onOpenPlan={onOpenPlan} />
          <PlanEndingCard bandId={contextBand.id} onOpenPlan={onOpenPlan} />
        </motion.div>
      )}
    </>
  );

  // Each create button shows only when the host passes its handler (role rules live there).
  // `more`: the rest of Home, so every pose reaches the quotes, the money and the tools.
  const bandDesk = (more?: { calm?: boolean; lead?: React.ReactNode; next?: React.ReactNode; numbers?: React.ReactNode; rest?: React.ReactNode; facts?: React.ReactNode }) => (
    <>
    <DateHoldSheet
      hold={holdInSheet}
      onClose={() => setHoldSheetId(null)}
      onNote={onAnswerNote ? (id, answer) => { setHoldSheetId(null); onAnswerNote(id, answer, 'hold'); } : undefined}
      onShowToast={onShowToast}
    />
    <BandDeskMode
      nextGig={deskNextGig}
      isAdmin={!!isAdmin}
      facts={more?.facts}
      onDirections={deskNextGig ? () => openMaps([deskNextGig.venue, deskNextGig.city].filter(Boolean).join(', ')) : undefined}
      // A-2: Home's own Your turn (same rows, same actions, "Close" included).
      turn={
        <>
          {deskLead}
          {underDesk && planCards}
          {more?.lead}
          {(turnItems.length > 0 || turnUnread || !more?.next) && <YourTurnList items={turnItems} isAdmin={!!isAdmin} handlers={turnHandlers} calm={more?.calm} unread={turnUnread} waiting={turnWaiting || moneyToCome} onRetry={retryTurn} />}
          {more?.next}
          {more?.numbers}
        </>
      }
      rest={more?.rest}
      // A-4: what the buttons open for this role (BottomNavigation's create menu says the same).
      gigIsPersonal={!isAdmin || isSolo}
      rehearsalIsProposal={!isAdmin && !isSolo}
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

  // Never "You're all caught up" or "No upcoming dates" before the dates are read.
  if ((datesWaiting && upcomingGigsAndRehearsals.length === 0) || (dashboardLoading && !dashboardData?.eventStats && !dashboardData?.memberStats)) {
    return (
      <div className={cn("flex flex-col gap-8 sm:gap-10 relative z-10", isHidden && "opacity-0 pointer-events-none")} {...coveredProps}>
        <HomeSkeleton />
        {day?.host && !underDesk && createPortal(<HomeSkeleton />, day.host)}
        {bandDesk()}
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
    // The names of the Band page: the same place has the same name.
    Inventory: t('Gear'),
    'Task Templates': t('To-dos'),
    'Contracts & Riders': t('Contracts & docs'),
    'View Analytics': t('Analytics'),
  };
  // W-4: one live line per band tool, the same counts and words as the menu's band tools.
  const assetParts = assetCounts
    ? assetStatusParts(assetCounts.status, assetCounts)
    : null;
  const bandTools: BandTool[] = filteredQuickActions.map(({ label }) => {
    const base = { key: label, label: QUICK_LABELS[label] ?? label, icon: TOOL_ICONS[label] ?? Music, onOpen: () => onQuickAction?.(label) };
    if (label === 'View Analytics') return { ...base, state: 'filled', line: t('Money and gigs this year') };
    if (label === 'Band Members') {
      if (bandMembers === 0) return { ...base, state: 'unknown' };
      // An admin alone in the band: the band is still to invite.
      if (bandMembers === 1 && isAdmin) return { ...base, state: 'empty', line: t('Invite the people you play with') };
      return { ...base, state: 'filled', line: bandMembers === 1 ? t('1 member') : t('{count} members', { count: bandMembers }) };
    }
    // The to-dos of every gig: nothing to set up, only what is due.
    if (label === 'Task Templates') {
      if (assetCounts?.templates === undefined || assetCounts.unread?.includes('TEMPLATES')) return { ...base, state: 'unknown' };
      const due = assetParts?.TEMPLATES ?? [];
      const words = due.map(statusPartText).join(' · ');
      return { ...base, state: 'filled', line: words || t('What each gig still needs'), attention: due.filter((p) => p.attention).map(statusPartText).join(' · ') || undefined };
    }
    const tool = (
      {
        'Setlist & Repertoire': ['REPERTOIRE', assetCounts?.repertoire, t('songs'), t('1 song'), t('The songs you play, with keys and lyrics')],
        Inventory: ['INVENTORY', assetCounts?.inventory, t('items'), t('1 item'), t('What you bring to every gig')],
        'Contracts & Riders': ['DOCUMENTS', assetCounts?.documents, t('files'), t('1 file'), t('Contracts and riders, ready to sign')],
      } as Record<string, [AssetId, number | undefined, string, string, string]>
    )[label];
    // Not read yet, or the read failed: the name only, never "Set up" on a guess.
    if (!tool || tool[1] === undefined || assetCounts?.unread?.includes(tool[0])) return { ...base, state: 'unknown' };
    const [id, count, unit, one, purpose] = tool;
    if (count === 0) return { ...base, state: 'empty', line: isAdmin ? purpose : t('Nothing here yet') };
    const parts = assetParts?.[id] ?? [];
    return {
      ...base,
      state: 'filled',
      line: [count === 1 ? one : `${count} ${unit}`, ...parts.map(statusPartText)].join(' · '),
      attention: parts.filter((p) => p.attention).map(statusPartText).join(' · ') || undefined,
    };
  });
  const shortMoney = (value: number, code?: string | null) => formatRevenue(value, code).replace('.0k', 'k');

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
    if (event.sub) return Number(event.fee) > 0 ? Number(event.fee) : undefined;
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
    if (isAdmin && !awayBand(event)) {
      return event.fee != null && event.fee > 0 ? shortMoney(event.fee, feeCurrency(event)) : upcomingTime(event);
    }
    const fee = myFeeFor(event);
    return fee ? shortMoney(fee, feeCurrency(event)) : upcomingTime(event);
  };

  const upcomingMeta = (event: any): string | undefined => {
    const venue = venueOf(event);
    const where = formatEventLocation(event);
    const join = (parts: (string | null | undefined)[]) => {
      const list = parts.filter(Boolean) as string[];
      return list.length ? list.join(' · ') : undefined;
    };

    if (isRehearsalEvent(event)) {
      // Its time is at the end of the row.
      return join([event.sub?.band.name, venue || where]);
    }
    if (upcomingKind(event) === 'personal') {
      return join([t('Personal gig'), where || venue]);
    }
    if ((!isAdmin || awayBand(event)) && myFeeFor(event)) {
      return join([event.sub?.band.name, t('Your fee'), venue || where]);
    }
    if (event.sub) return join([event.sub.band.name, venue || where]);
    return join([venue, where && where.toLowerCase() !== venue.toLowerCase() ? where : '']);
  };

  // ── Part U · Home A rev 2 pieces ──
  const nextEvent = upcomingGigsAndRehearsals[0] as any | undefined;
  const nextId: string | undefined = nextEvent ? String(nextEvent.eventId || nextEvent.id) : undefined;
  const nextDate: string | undefined = nextEvent ? String(nextEvent.event_date || nextEvent.date || '').slice(0, 10) || undefined : undefined;
  // 85: began yesterday and still on (a show past midnight): today's, with Live, until its end.
  // One of a band behind this phone's clock is simply today's.
  const todayThere = !!nextEvent && isToday(nextEvent);
  const onPastMidnight = !!nextEvent && !todayThere && endsAfterMidnightNow(nextEvent);
  // Past its written end, the band maybe still on: Live stays, and nothing says "until".
  const late = !!nextEvent && runsLate(rowTimes(nextEvent));
  // Not my band's page and tools: my own answer and fee only, as a personal gig.
  const nextIsMine = !!nextEvent && (!!awayBand(nextEvent) || upcomingKind(nextEvent) === 'personal');
  const nextIsToday = nextDate === todayIso || todayThere || onPastMidnight;
  // A-9: the next date is today and it isn't a rehearsal.
  const gigDay = !!nextEvent && nextIsToday && !isRehearsalEvent(nextEvent);
  // Live (Rehearse) on Home follows the event's own page: everybody has Live all the day of a gig (the leader may
  // have opened it already, and Home does not listen to it); a rehearsal at its own times (lib/leaveBy).
  const nextSteps = nextEvent && nextIsToday
    ? daySteps(nextDate, { loadIn: nextEvent.load_in_time || nextEvent.loadInTime, soundcheck: nextEvent.soundcheck_time || nextEvent.soundcheckTime, show: nextEvent.start_time || nextEvent.time, end: nextEvent.end_time || nextEvent.endTime })
    : [];
  const liveTime = !!nextEvent && nextIsToday && (late || !isRehearsalEvent(nextEvent) || rehearsingNow(nextSteps, gigNow(rowTimes(nextEvent), minute)));
  const nextFee = !nextEvent ? undefined : upcomingKind(nextEvent) === 'personal' ? personalFeeFor(nextEvent) : myFeeFor(nextEvent);
  const openNext = () => (onSelectEvent && nextId ? onSelectEvent(nextId, nextEvent.event_date || nextEvent.date || undefined) : onViewChange?.('Events'));
  const nextUpSection = (
    <div className="flex flex-col gap-3">
      <HomeLabel link={{ label: t('Calendar'), onClick: () => onViewChange?.('Events') }}>{t('Next up')}</HomeLabel>
      {eventsLoadFailed && nextEvent && nextId && <StaleCopyNote savedAt={eventsStaleSince} onRetry={onRetryEvents} />}
      {eventsLoadFailed && !(nextEvent && nextId) ? (
        <LoadFailed compact message={t('Couldn’t load your dates')} onRetry={onRetryEvents} />
      ) : nextEvent && nextId ? (
        <NextUpCard
          event={{ ...nextEvent, eventId: nextId, date: nextDate, movedFrom: movedFromDay({ date: nextDate, parentEventId: nextEvent.parentEventId ?? nextEvent.parent_event_id, movedFrom: nextEvent.movedFrom ?? nextEvent.moved_from }), event_type: isRehearsalEvent(nextEvent) ? 'rehearsal' : nextEvent.event_type || nextEvent.eventType }}
          kind={upcomingKind(nextEvent)}
          band={bandMarkOf(nextEvent)}
          isAdmin={!!isAdmin && !nextIsMine}
          isToday={nextIsToday}
          until={onPastMidnight && !late ? clockLabel(nextEvent.end_time || nextEvent.endTime) || undefined : undefined}
          late={late}
          lineup={eventMembersMap ? membersOn(eventMembersMap[String(nextEvent.occurrence_of || nextId)] ?? [], nextDate) : undefined}
          myFee={nextFee}
          feeCurrency={feeCurrency(nextEvent)}
          day={day && { when: relativeDays(daysFromToday(nextDate, nextEvent ? gigNow(rowTimes(nextEvent)) : undefined)) ?? t('TBD') }}
          onOpen={openNext}
          onOpenReadiness={() => {
            openNext();
            if (nextId) askSpot({ kind: 'readiness' }, { scope: String(nextId) });
          }}
          onLive={onGoLive && liveTime && !nextEvent.sub ? () => onGoLive(String(nextEvent.occurrence_of || nextId), nextDate) : undefined}
        />
      ) : (
        <NextUpEmpty isAdmin={!!isAdmin && !isSolo} onNewGig={onCreateGig} onDateOnHold={onCreateQuote} onPersonalGig={isSolo ? day?.onPersonalGig ?? onCreateGig : undefined} quiet={startHere} />
      )}
    </div>
  );
  // On the same day as Next up, its time is said: "Load-in 5 PM" (B4).
  const sameDayCall = (event: any): string => {
    const call = String(event.event_date || event.date || '').slice(0, 10) === nextDate ? firstCall(event) : null;
    if (!call) return '';
    const time = clockLabel(call.time);
    return call.at === 'loadIn' ? t('Load-in {time}', { time }) : call.at === 'soundcheck' ? t('Soundcheck {time}', { time }) : upcomingValue(event) === upcomingTime(event) ? '' : time; // at the end of the row already
  };
  const comingUp: ComingUpItem[] = upcomingGigsAndRehearsals.slice(1).map((event: any, index: number) => {
    const eventId: string | undefined = event.eventId || event.id;
    const rawDate = event.event_date || event.date;
    return {
      key: String(event.id || event.eventId || index),
      kind: upcomingKind(event),
      // A sub's band is one they aren't in: its name is in the facts, not only a dot.
      band: event.sub ? undefined : bandMarkOf(event),
      nameBand: !!event.other,
      title: event.title || t('Untitled Event'),
      meta: [sameDayCall(event), seriesOfRow(event) && t('Residency'), upcomingMeta(event)].filter(Boolean).join(' · ') || undefined,
      repeat: !!seriesOfRow(event),
      value: upcomingValue(event),
      date: rawDate ? String(rawDate).slice(0, 10) : undefined,
      open: !!openEvent?.eventId && openEvent.eventId === eventId && String(openEvent.date ?? '').slice(0, 10) === String(rawDate ?? '').slice(0, 10),
      onOpen: () => (onSelectEvent && eventId ? onSelectEvent(eventId, rawDate || undefined) : onViewChange?.('Events')),
    };
  });
  const getStartedSteps =
    maybeNewBand && songCount !== null && (songCount === 0 || (bandMembers <= 1 && !inviteAway))
      ? [
          { key: 'songs' as const, done: songCount > 0, onGo: () => onQuickAction?.('Setlist & Repertoire') },
          { key: 'band' as const, done: bandMembers > 1, waiting: waitingInvites ?? 0, onGo: inviteBand },
          { key: 'date' as const, done: false, onGo: () => (onAddDate ?? onCreateGig)?.() },
        ]
      : null;

  // A new band's one next step is in Get started: no second "New gig" under it.
  const nextUpShown = (!getStartedSteps && !startHere) || !!nextEvent || !!eventsLoadFailed;
  // Alone with no date yet: a row of zeros says nothing.
  const numbersShown = !getStartedSteps && !(isSolo && (!nextEvent || !!nextEvent.sub) && confirmedCount === 0 && !(memberStats?.confirmedFee || memberStats?.totalEarned) && !unread?.dates && !unread?.mine);

  // The engine of a new band: why to set it up, and how much is done, until it has songs.
  // Then the empty rows speak for themselves (a band may never use contracts, or be one person).
  const setUpTools = bandTools.filter((tool) => tool.key !== 'View Analytics');
  const setUpKnown = setUpTools.every((tool) => tool.state !== 'unknown');
  const noSongs = setUpTools.some((tool) => tool.key === 'Setlist & Repertoire' && tool.state === 'empty');
  const newEngine = !!isAdmin && setUpKnown && (noSongs || !!getStartedSteps);
  // To-dos come with the dates: nothing to set up there.
  const toSetUp = setUpTools.filter((tool) => tool.key !== 'Task Templates');
  const setUpProgress = newEngine && !getStartedSteps
    ? { done: toSetUp.filter((tool) => tool.state === 'filled').length, total: toSetUp.length }
    : null;

  // Unread numbers show "—" with an empty meter.
  const gigsUnread = !!(unread?.dates || (!isAdmin && unread?.mine));
  const rehearsalsUnread = !!unread?.dates && rehearsalCount === 0;
  const metric = (isUnread: boolean | undefined, value: string | number) => (dashboardLoading ? '-' : isUnread ? '—' : value);
  const openGigs = () => (onFilterEvents ? onFilterEvents('GIGS') : onViewChange?.('Events'));
  const openRehearsals = () => (onFilterEvents ? onFilterEvents('REHEARSALS') : onViewChange?.('Events'));
  const year = memberStats?.year ?? new Date().getFullYear();
  // The money not in the line above: an admin's own gigs, other currencies.
  const moneyNotes = (
    <>
      {isAdmin && !isSolo && personalRevenue > 0 && (
        // A-1: the admin's own personal gigs, apart from the band's revenue.
        <p className="bw-body-sm text-muted-foreground" data-testid="home-personal-revenue">
          {t('Your personal gigs this year: {amount}. Not in this total.', { amount: shortMoney(personalRevenue) })}
        </p>
      )}
      {!isSolo && otherMoney && (
        <p className="bw-body-sm text-muted-foreground" data-testid="home-other-currencies">
          {t('Not in the totals above, in other currencies: {amounts}.', { amounts: otherMoney })}
        </p>
      )}
    </>
  );
  const allNumbers: HomeNumber[] = [
    { key: 'gigs', value: metric(gigsUnread, confirmedCount), label: t('Gigs'), name: t('Confirmed gigs'), tone: 'gig', onOpen: openGigs },
    { key: 'rehearsals', value: metric(rehearsalsUnread, rehearsalCount), label: t('Rehearsals'), name: t('Upcoming rehearsals'), tone: 'rehearsal', onOpen: openRehearsals },
    ...(isAdmin
      ? ([
          { key: 'quotes', value: metric(unread?.quotes, quotesCount), label: t('Quotes'), name: t('Active quotes'), tone: 'quote', onOpen: () => setExpandedCard('quotes') },
          { key: 'booked', value: metric(unread?.revenue, revenueDots), label: t('Booked {year}', { year }), name: t('Booked {year}', { year }), tone: 'muted', onOpen: onQuickAction ? () => onQuickAction('View Analytics') : undefined },
        ] as HomeNumber[])
      : ([
          { key: 'coming', value: metric(unread?.mine, shortMoney(memberStats?.confirmedFee || 0)), label: t('Coming up'), name: t('Pay coming up'), tone: 'muted', onOpen: onOpenMyMoney ? () => onOpenMyMoney() : undefined },
          { key: 'played', value: metric(unread?.mine, shortMoney(memberStats?.totalEarned || 0)), label: t('Played {year}', { year }), name: t('Played {year}', { year }), tone: 'muted', onOpen: onOpenMyMoney ? () => onOpenMyMoney() : undefined },
        ] as HomeNumber[])),
  ];
  // No band, no rehearsals to count.
  const numbers = isSolo ? allNumbers.filter((n) => n.key !== 'rehearsals') : allNumbers;
  const numbersLine = <NumbersLine numbers={numbers} title={t('Numbers')}>{moneyNotes}</NumbersLine>;
  // A band waits for their yes: said before the steps of a new band, whose button is then not the main one.
  const subsAsk = turnItems.some((i) => i.kind === 'sub');
  const getStartedList = getStartedSteps && <GetStarted steps={getStartedSteps} main={!subsAsk && (!day?.host || underDesk || !!eventsLoadFailed)} />;
  const inviteStep = inviteAlone && <InviteStep waiting={waitingInvites ?? 0} main={turnItems.length === 0 && !gigDay} onGo={inviteBand} onLater={putInviteAway} />;
  const comingUpList = comingUp.length > 0 && (
    <div className="flex flex-col gap-3">
      <HomeLabel>{t('Coming up')}</HomeLabel>
      <ComingUpList items={comingUp} />
    </div>
  );
  // ═══ DRAFTS (unfinished gigs, rehearsals and quotes: their own colours, desaturated) ═══
  const drafts = (() => {
    const quoteDrafts = isAdmin
      ? (dashboardData?.recentQuotes || []).filter((q: any) => String(q?.status || '').toLowerCase() === 'draft')
      : [];
    if (eventDrafts.length === 0 && quoteDrafts.length === 0) return null;
    const saved = (iso: string) => {
      const d = new Date(iso);
      return isNaN(d.getTime())
        ? t('Draft')
        : t('Draft · saved {date}', { date: dateName(d, { day: 'numeric', month: 'short' }) });
    };
    return (
      <motion.div variants={dashboardItemVariants} className="@container flex flex-col gap-4" aria-label={t('Drafts')}>
        <HomeLabel>{t('Drafts')}</HomeLabel>
        <p className="bw-body-sm text-muted-foreground -mt-1 flex items-start gap-2">
          <EyeOff className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
          <span>{/* A quote's draft is the band's: its other admins see it too, when there are any. */}
            {quoteDrafts.length > 0
              ? (contextBand?.members as { user_id?: string; role?: string }[] | undefined)?.some((m) => m.role === 'admin' && m.user_id !== currentUserId)
                ? t('The band’s other admins see the quotes too. Of a quote with a date, members see only the day, time and place to keep free. Dated drafts are on the calendar too.')
                : t('Of a quote with a date, members see only the day, time and place to keep free. Dated drafts are on the calendar too.')
              : t('Only you can see these. Members get nothing until you create them. Dated drafts are on the calendar too.')}</span>
        </p>
        {/* The rows of "Coming up", paler: nobody else has them yet. */}
        <ComingUpList
          data-testid="home-drafts"
          className="[&_[data-part=bar]]:saturate-[0.3]"
          items={[
            ...eventDrafts.map((d): ComingUpItem => {
              const isReh = d.eventType === 'rehearsal';
              return {
                key: d.id,
                kind: isReh ? 'rehearsal' : 'gig',
                title: d.title || (isReh ? t('New rehearsal') : t('New gig')),
                meta: [isReh ? t('Rehearsal') : t('Gig'), saved(d.savedAt), d.venue, d.date ? null : t('No date')].filter(Boolean).join(' · '),
                date: d.date || undefined,
                onOpen: () => onOpenEventDraft?.(d),
              };
            }),
            ...quoteDrafts.map((q: any): ComingUpItem => ({
              key: q.id,
              kind: 'quote',
              title: q.event_name || q.client_name || t('New quote'),
              meta: [t('Possible gig'), t('Quote not sent yet'), q.quote_number, q.client_name].filter(Boolean).join(' · '),
              date: q.event_date || undefined,
              onOpen: () => (onOpenQuote ? onOpenQuote(q.id) : setExpandedCard('quotes')),
            })),
          ]}
        />
      </motion.div>
    );
  })();
  const tools = (list: typeof bandTools) =>
    filteredQuickActions.length > 0 && (
      <motion.div variants={dashboardItemVariants} className="flex flex-col gap-8">
        <BandTools
          title={t('Band tools')}
          tools={list}
          canSetUp={!!isAdmin}
          intro={newEngine}
          progress={setUpProgress}
          onSeeAll={onOpenAllAssets}
          compact={!twoCol && !day && setUpKnown && !newEngine && !(isAdmin && setUpTools.some((tool) => tool.state === 'empty'))}
          // Not twice: while "Get started" asks for the first songs, that is the way.
          newSong={onNewSong && !(getStartedSteps && !songCount) ? { label: isAdmin ? t('New song') : t('Suggest a song'), onClick: onNewSong } : undefined}
        />
      </motion.div>
    );
  const metricsGrid = (
    <div className={cn('grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-x-8 gap-y-8', day && '@min-[760px]:grid-cols-4')}>
        <Metric
          label={t('CONFIRMED GIGS')}
          kind="gig"
          value={metric(gigsUnread, confirmedCount)}
          fill={gigsUnread ? 0 : countFill(confirmedCount)}
          onClick={() => onFilterEvents ? onFilterEvents('GIGS') : onViewChange?.('Events')}
        />
        {!isSolo && (
          <Metric
            label={t('UPCOMING REHEARSALS')}
            kind="rehearsal"
            value={metric(rehearsalsUnread, rehearsalCount)}
            fill={countFill(rehearsalCount)}
            onClick={() => onFilterEvents ? onFilterEvents('REHEARSALS') : onViewChange?.('Events')}
          />
        )}
        {isAdmin ? (
          <>
            <Metric
              label={t('ACTIVE QUOTES')}
              kind="quote"
              value={metric(unread?.quotes, quotesCount)}
              fill={unread?.quotes ? 0 : countFill(quotesCount)}
              onClick={() => setExpandedCard('quotes')}
            />
            <Metric
              // The band's fees of the year, called Booked in Analytics too: it opens there.
              label={t('BOOKED · {year}', { year: memberStats?.year ?? new Date().getFullYear() })}
              value={metric(unread?.revenue, revenueDots)}
              fill={unread?.revenue ? 0 : revenueFill}
              onClick={onQuickAction ? () => onQuickAction('View Analytics') : undefined}
            />
          </>
        ) : (
          <>
            <Metric
              label={t('PAY COMING UP')}
              value={metric(unread?.mine, formatRevenue(memberStats?.confirmedFee || 0).replace('.0k', 'k'))}
              fill={unread?.mine ? 0 : (memberStats?.confirmedFee || 0) / Math.max((memberStats?.confirmedFee || 0) + (memberStats?.pendingFee || 0), 1)}
              onClick={onOpenMyMoney ? () => onOpenMyMoney() : undefined}
            />
            <Metric
              label={t('PLAYED · {year}', { year: memberStats?.year ?? new Date().getFullYear() })}
              value={metric(unread?.mine, formatRevenue(memberStats?.totalEarned || 0).replace('.0k', 'k'))}
              fill={unread?.mine ? 0 : (memberStats?.totalEarned || 0) / Math.max((memberStats?.totalEarned || 0) + (memberStats?.confirmedFee || 0), 1)}
              onClick={onOpenMyMoney ? () => onOpenMyMoney() : undefined}
            />
          </>
        )}
        {isAdmin && !isSolo && personalRevenue > 0 && (
          // A-1: the admin's own personal gigs, apart from the band's revenue.
          <p className="col-span-full -mt-4 bw-body-sm text-muted-foreground" data-testid="home-personal-revenue">
            {t('Your personal gigs this year: {amount}. Not in this total.', { amount: shortMoney(personalRevenue) })}
          </p>
        )}
        {!isSolo && otherMoney && (
          <p className="col-span-full -mt-4 bw-body-sm text-muted-foreground" data-testid="home-other-currencies">
            {t('Not in the totals above, in other currencies: {amounts}.', { amounts: otherMoney })}
          </p>
        )}
      </div>
  );

  // ── Two panes: the band's day, on the right ──
  const openNextAt = (focus: SpotFocus) => {
    openNext();
    askSpot(focus, { scope: nextId });
  };
  const runsNext = !!nextEvent && !!isAdmin && !isSolo && !nextIsMine;
  const lineupId = nextEvent ? String(nextEvent.occurrence_of || nextId) : '';
  const lineupRead = day && nextEvent ? day.lineups(lineupId) : 'waiting';
  const shownLineup = eventMembersMap?.[lineupId] && membersOn(eventMembersMap[lineupId], nextDate);
  const readLineup = nextEvent ? shownLineup ?? (lineupRead === 'read' ? NO_LINEUP : undefined) : undefined;
  const nameOf = day?.nameOf;
  const nextLineup = nameOf ? readLineup?.map((m) => ({ ...m, name: nameOf(m) })) : readLineup;
  // A failed read of the events has its own message, in Next up.
  const datesUnread = day && !nextEvent && !eventsLoadFailed ? day.datesUnread : undefined;
  const theDay = day?.host && !underDesk && createPortal(
    <div className="@container mx-auto w-full max-w-[920px] flex flex-col gap-8" data-testid="home-day">
      {/* A gig ahead as a sub is no step of the band's: it comes after the first one, as on a phone. */}
      {getStartedSteps && nextEvent && !eventsLoadFailed && <DayFirstStep steps={getStartedSteps} main={!subsAsk} />}
      {datesUnread === 'waiting' ? <Waiting label={t('Loading…')} />
        : getStartedSteps && !nextEvent && !eventsLoadFailed ? <DayFirstStep steps={getStartedSteps} main={!subsAsk} />
        : datesUnread ? <LoadFailed message={t('Couldn’t load your dates')} onRetry={day.onRetryLineups} />
        : nextUpSection}
      {nextEvent && nextId && (runsNext ? (
        <DayNext
          key={nextId}
          gig={isRehearsalEvent(nextEvent) ? null : { ...nextEvent, eventId: nextId }}
          lineup={nextLineup}
          unread={lineupRead === 'read' ? undefined : lineupRead}
          onRetryLineup={day.onRetryLineups}
          me={currentUserId}
          inView={day.inView}
          onOpen={openNextAt}
        />
      ) : (
        <DayMine
          answer={nextIsMine ? undefined : nextLineup?.find((m) => m.userId === currentUserId)?.status}
          fee={nextFee}
          feeCurrency={feeCurrency(nextEvent)}
          practise={isSolo || nextIsMine ? 0 : practiseGroups.length}
          unread={isSolo || nextIsMine || lineupRead === 'read' ? undefined : lineupRead}
          onRetry={day.onRetryLineups}
          onAnswer={() => openNextAt({ kind: 'answer' })}
          onFee={!isSolo && !nextIsMine && onOpenMyMoney ? () => onOpenMyMoney(nextId, nextDate) : undefined}
          onPractise={contextBand?.id ? () => openToPractise('home', contextBand.id) : undefined}
        />
      ))}
      <DayNews changes={day.changes} above={runsNext && nextId && nextLineup?.length ? { eventIds: [nextId, String(nextEvent.occurrence_of || nextId)], kinds: ['in', 'out'], night: nextDate } : null} />
      {numbersShown && (
        <section className="flex flex-col gap-4">
          <HomeLabel>{t('Numbers')}</HomeLabel>
          {metricsGrid}
        </section>
      )}
    </div>,
    day.host,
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
      {!underDesk && planCards}

      {/* ═══ PART U · HOME A REV 2 ═══
          Your turn → Next up → Coming up → (drafts) → dot cards → Quick actions.
          Wide (iPad, Duo open): two columns, Your turn + Coming up | Next up + dot cards. */}
      <motion.div variants={dashboardItemVariants} className="relative flex gap-8 items-start" data-home-columns={twoCol ? 2 : 1}>
        <span ref={columnsRef} aria-hidden="true" data-testid="home-columns-width" className="absolute inset-x-0 top-0 h-0 pointer-events-none" />
        <div className="flex-1 flex flex-col gap-8 min-w-0">
          {!subsAsk && getStartedList}
          {/* A-9: on the day of the next gig, it comes first on one column (its Live button in sight). */}
          {/* Closer to the header and to Your turn: the first answer is in sight above the menu. */}
          {!twoCol && !day && gigDay && <div className={cn('-mb-4', !largeText && '-mt-6')}>{nextUpSection}</div>}
          {/* A-5: under Get started, no "You're all caught up" for a band with nothing in it yet. */}
          {(turnItems.length > 0 || turnUnread || (!getStartedSteps && !isSolo && !inviteStep)) && (
            <YourTurnList className={!twoCol && !day && !gigDay && !getStartedSteps && !largeText ? '-mt-3' : undefined} items={turnItems} isAdmin={!!isAdmin} handlers={turnHandlers} calm={gigDay} limit={twoCol ? undefined : TURN_PHONE_LIMIT} unread={turnUnread} waiting={turnWaiting || moneyToCome} onRetry={retryTurn} />
          )}
          {subsAsk && getStartedList}
          {inviteStep}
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
          {!twoCol && !day && !gigDay && nextUpShown && nextUpSection}
          {comingUpList}
          {twoCol && ways}
        </div>
        {twoCol && (nextUpShown || numbersShown) && (
          <div className="flex-1 flex flex-col gap-8 min-w-0">
            {nextUpShown && nextUpSection}
            {numbersShown && numbersLine}
          </div>
        )}
      </motion.div>

      {drafts}

      {/* Dot cards (one column: after the lists; two columns: on the right). */}
      {/* A-5: a new band's four zeros wait until a step is done. */}
      {!twoCol && !day && numbersShown && <motion.div variants={dashboardItemVariants}>{numbersLine}</motion.div>}

      {!twoCol && ways}

      {/* ═══ BAND TOOLS ═══ */}
      {tools(bandTools)}

      {theDay}
      {bandDesk({
        calm: gigDay,
        lead: (
          <>
            {gigDay && liveTime && onGoLive && nextId && !nextEvent.sub && (
              <PillButton size="lg" icon={<Play aria-hidden className="w-5 h-5" />} onClick={() => onGoLive(String(nextEvent.occurrence_of || nextId), nextDate)}>{t('Live')}</PillButton>
            )}
            {getStartedList}
          </>
        ),
        next: inviteStep,
        facts: nextEvent && nextId && (
          <DeskFacts
            key={nextId}
            gig={isRehearsalEvent(nextEvent) ? null : { ...nextEvent, eventId: nextId }}
            lineup={shownLineup}
            runs={runsNext}
            answer={nextIsMine ? undefined : shownLineup?.find((m) => m.userId === currentUserId)?.status}
            fee={nextFee}
            feeCurrency={feeCurrency(nextEvent)}
            band={awayBand(nextEvent)}
          />
        ),
        numbers: numbersShown && numbersLine,
        rest: (
          <>
            {comingUpList}
            {ways}
            {drafts}
            {/* Analytics is the desk's own button. */}
            {tools(setUpTools)}
          </>
        ),
      })}

      {askClientLayer}

      {/* Bottom clearance spacer ensuring last card cleanly clears floating navbar */}
      <div
        className="bw-end-spacer shrink-0 pointer-events-none"
        style={{ height: 'var(--content-bottom-clearance, 136px)' }}
        aria-hidden="true"
      />
    </motion.div>
  );
};
