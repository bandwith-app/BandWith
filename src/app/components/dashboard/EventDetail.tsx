import { LinkedText } from '@/app/components/ui/LinkedText';
import { inPlay, withSetMarks } from '@/lib/setMarks';
import { inSetCount } from '@/lib/stageLive';
import { leftScroll, useLeftOpen } from '@/app/nav/leftOpen';
import { linkParts } from '@/lib/chatFiles';
import { TravelLine } from '@/app/components/travel/Travel';
import { placeToReach } from '@/lib/placeToReach';
import React, { useState, useMemo, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { AboveButton, AboveButtonHome, AboveButtonSlot } from '@/app/components/bw/AboveButton';
import { motion, AnimatePresence, useIsPresent } from 'motion/react';
import {
  ArrowUpRight,
  MapPin,
  MessageSquare,
  Check,
  Pencil,
  Music,
  RotateCcw,
  Play,
  ArrowLeft,
  Plus,
  Trash2,
  AlertCircle,
  Copy,
  Share2,
  MoreHorizontal,
  LogOut,
  EyeOff,
  Send,
  CheckCircle2,
  XCircle,
  ListChecks,
  Wallet,
  CalendarPlus,
  Repeat,
  ChevronRight,
  Clock,
} from '@/app/components/icons';
import { springs } from '@/styles/motion';
import { EventData } from './EventCard';
import { insetPx } from '@/app/components/bw/AnchoredMenu';
import { WeatherWidget } from '@/app/components/ui/WeatherWidget';
import { isOwedPayout } from '@/lib/payoutsDue';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { supabase } from '@/lib/supabase';
import { useBand } from '@/lib/BandContext';
import { isStageManager, stageManagerChoices } from '@/lib/stageManager';
import { startOf } from '@/lib/stageResume';
import { setEventStageManager } from '@/lib/services/stageManager';
import { StageManagerRow } from '@/app/components/event/StageManagerRow';
import { personName } from '@/lib/personName';
import { stageUnitsFor } from '@/lib/stageUnits';
import { agreedFromQuote, differsFromAgreed, feeNoteOf } from '@/lib/gigAmount';
import { StatusDot } from '@/app/components/bw/StatusDot';
import { cn } from '@/app/components/ui/utils';
import { HomeLabel, PERSON_NAME } from '@/app/components/home/HomeLabel';
import { useRailAction, useRailOwnsChrome } from '@/lib/railActions';
import { BottomAction, DotText } from '@/app/components/bw';
import { IconButton, NavBackButton, BwSheet } from '@/app/components/bw/Screen';
import { PillButton, Selector } from '@/app/components/bw/Form';
import { PollSongsNotSaved } from '@/app/components/rehearsal/PollSongsNotSaved';
import { usePollSongsWaiting } from '@/lib/pollSongsRetry';
import { UnsavedPartsCard } from '@/app/components/event/UnsavedPartsCard';
import { ActionSheet, ConfirmSheet, OptionsButton, OptionsSheet, useConfirm, type SheetAction } from '@/app/components/bw/Sheets';
import { useGigExpenses } from '@/app/hooks/useGigExpenses';
import { measureToastClear, useToastClear } from '@/app/hooks/useToastClear';
import { useWayBack } from '@/app/hooks/useAfterClose';
import { GigExpenseSheet } from '@/app/components/event/GigExpenseSheet';
import { PayoutSheet } from '@/app/components/event/PayoutSheet';
import { shortDay } from '@/app/components/event/payoutWords';
import { askedAgainChanges, type AskNotice } from '@/lib/askedAgain';
import { getEventPayoutPrefs, getPayoutNotes, type PayoutNote, type PayoutPref } from '@/lib/services/payouts';
import { payNote } from '@/lib/payLinks';
import { StatementSheet } from '@/app/components/event/StatementSheet';
import { payoutState, sharesLocked, type PayoutDetails } from '@/lib/payouts';
import { distanceUnitFor, gigBandFund, moneyWithCents } from '@/lib/gigExpenses';
import { anyCents } from '@/lib/moneyTogether';
import { isUsBand } from '@/lib/moneyExports';
import { onceOnGig } from '@/lib/moneyFlow';
import { AddToCalendar, OptionsWithCalendar, type CalendarEventInfo } from '@/app/components/calendar/AddToCalendar';
import { ShareGigSheet } from '@/app/components/event/ShareGigSheet';
import { usePublicGig } from '@/app/components/event/usePublicGig';
import { canShareGig, isShareableGig, publicGigSource } from '@/lib/publicGig';
import { haptic } from '@/lib/haptics';
import { feeState } from '@/lib/feeSet';
import { useT, dateName, intlLocale, getLocale } from '@/lib/i18n';
import { useBarSizes } from '@/lib/textScale';
import { instrumentText } from '@/lib/instruments';
import { QuoteShareModal } from '@/app/components/quotes/QuoteShareModal';
import { BalanceRequestSheet } from '@/app/components/quotes/BalanceRequestSheet';
import { StageMode } from './StageMode';
import { enterLive, bandForRepertoire, placeMoved } from '@/lib/liveLock';
import { LiveLayerContext } from '@/lib/liveLockLayer';
import { FloorWedgeMode, useLaptopPose } from '@/app/components/duo';
import { parseLocalDate, showsYear, todayLocal } from '@/lib/dates';
import { setStatusBarTone, toneForForeground } from '@/lib/systemBars';
import { FIT, FitText } from '@/app/components/bw/FitText';
import { currencySymbol, getActiveCurrency, useCurrency } from '@/lib/currency';
import { openMaps } from '@/app/components/ui/MapsLink';
import type { RsvpStatus } from '@/app/components/notifications/EventRSVPSheet';
import { AskDeputySheet, deputyMessageMode, deputyStatusLabel, type DeputyRequestContext } from '@/app/components/band/AskDeputySheet';
import { armTellAfterDelete } from '@/app/components/band/TellAfterDelete';
import { saveEventFields } from '@/lib/services/eventEdits';
import { openedRow } from '@/lib/eventRowChange';
import { userMessage } from '@/lib/userError';
import { TellSubsSheet, changeByEmail, gigChangeForSubs, NOTICE_WINDOW_MS, peopleToldCount, savedAfterChange, savedAndEmailed, subsToTell, type SubToTell } from '@/app/components/band/TellSubsSheet';
import { WaitingChangesTag } from '@/app/components/event/WaitingChangesTag';
import { bookedSubs, coveredByDeputies, listCovers, listDeputyRequests, type DeputyRequest } from '@/lib/services/deputies';
import { coverOf, placeTaken, withCovers, type Cover } from '@/lib/covers';
import { startSafetyNetPoll } from '@/lib/safetyNetPoll';
import { KeyValueRow, LINK_CLASS, MemberRow, SectionTitle, type ResolvedMember } from '@/app/components/event/parts';
import { useEventMembers } from '@/app/components/event/useEventMembers';
import { useEventLiveRefresh } from '@/app/components/event/useEventLiveRefresh';
import { useStageLive, SETLIST_ORDER_SAVED, type StageRegiaBridge, type StageSessionBridge } from '@/app/components/event/useStageLive';
import { useRehearsalSession } from '@/app/components/event/useRehearsalSession';
import { useStageRegia } from '@/app/components/event/useStageRegia';
import { useRegiaCue } from '@/app/components/event/useRegiaCue';
import { CountInSheet, useCountInUi } from '@/app/components/dashboard/StageCountIn';
import { Capacitor } from '@capacitor/core';
import { OfflineAudioCard } from '@/app/components/event/OfflineAudioCard';
import { audioAutoFor, inPrefetchWindow, localToday } from '@/lib/audioPrefetch';
import { RehearsalSessionCard } from './RehearsalSession';
import { NoteSheetsHost, RehearsalNotesSection, useNoteSheets, type LiveNotes } from './RehearsalNotes';
import { useRehearsalNotes } from '@/app/components/event/useRehearsalNotes';
import { useBandNotes } from '@/app/components/event/useBandNotes';
import type { EarlierNotes } from './FromLastTime';
import { toldWho } from '@/lib/toldWho';
import { rehearsalSongsTitle } from '@/lib/rehearsalSongsTitle';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { fromLastTime } from '@/lib/toPractise';
import { useBandFlag } from '@/lib/flags';
import { useLiveV2 } from '@/lib/liveV2';
import { isFlagOn } from '@/lib/appFlags';
import { elapsedSeconds, occurrenceDate } from '@/lib/rehearsalSession';
import { isSkippedOccurrence, nextDayOf, skippedDates } from '@/lib/recurrenceSkips';
import { seriesSeen } from '@/lib/inviteWhen';
import { mayOpen, movedFromDay, movedNights, ownNights, seriesUpcomingDates } from '@/lib/series';
import { cantNightText, cantOn, cantThatNight, myNight, nightAsked, shortNight, type Nightly } from '@/lib/oneNight';
import { waitingNights } from '@/lib/services/nightAnswers';
import { MAX_TIMES, readSeriesEnd } from '@/lib/seriesEnds';
import { clockLabel, clockRange } from '@/lib/clock';
import { SeriesUpcomingDates } from '@/app/components/series/SeriesUpcomingDates';
import { prefetchStageKey, stageBleReady } from '@/lib/stageBleNative';
import { liveLine } from '@/lib/liveLine';
import { LiveBoundary } from '@/app/components/dashboard/LiveBoundary';
import { getSong } from '@/lib/services/songs';
import { isPackReady, packRowFromItem, songFromRow, type LiveSong } from '@/lib/livePack';
import { fetchSetlistRows, packOpenedEvent, readPack, readPackBySetlist } from '@/lib/livePackStore';
import { packAllowed, readChoice } from '@/lib/livePackConsent';
import { playsUntil, useBandPlays } from '@/lib/bandPlays';
import { parseDurationText } from '@/lib/songFields';
import { savedLiveSongs, withKeptSongs } from '@/lib/offline/keptLiveSetlist';
import { useLivePack, useOnline } from '@/app/components/event/useLivePack';
import { OfflineReadyRow } from '@/app/components/event/OfflineReadyRow';
import { RsvpWaitingLine } from '@/app/components/event/RsvpWaitingLine';
import { SetlistReadinessRow } from '@/app/components/songs/LiveReadiness';
import { LIVE_STEP_OF_CHECK } from '@/app/components/songs/SongLiveSection';
import type { SetlistPlace, SongTarget } from '@/lib/songEdit';
import { OfflineMembersRow } from '@/app/components/event/OfflineMembersRow';
import { LivePackConsentSheet, downloadPackNow } from '@/app/components/event/LivePackConsentSheet';
import { AcceptedEarlierCard } from '@/app/components/quotes/AcceptedEarlier';
import { useLinkedQuote, QuoteSummaryCard, QuoteLineItems, QuoteClientSection } from '@/app/components/event/QuoteSections';
import { RsvpChoiceCard, type RsvpAnswer } from '@/app/components/event/RsvpChoiceCard';
import { ResidencyAnswerBar } from '@/app/components/residency/ResidencyAnswerBar';
import {
  PersonalPrivacyCard,
  ScheduleConflictCard,
  PaidToggleRow,
  findBandConflict,
} from '@/app/components/event/PersonalGigParts';
import { FeePayoutsContent } from '@/app/components/event/FeePayoutsContent';
import { useMarkPaid } from '@/app/components/money/useMarkPaid';
import { askWhenOpen } from '@/lib/askAboutChange';
import { KeptMoney, useReceivedOnQuote } from '@/app/components/money/KeptMoney';
import { clientPaidOf } from '@/app/components/money/clientPaid';
import { PaidPriceSheet } from '@/app/components/money/PaidPriceSheet';
import { RecordPaymentSheet } from '@/app/components/money/RecordPaymentSheet';
import { cameInOf, cameInSoFar, depositCameIn, keptOverPrice, paidGap } from '@/lib/paidAmount';
import { settleOwed } from '@/lib/services/gigPayment';
import { useGigTodos } from '@/lib/services/gigTodos';
import { GigTodos } from '@/app/components/tasks/GigTodos';
import { useGigRehearsals } from '@/lib/services/rehearsalSubs';
import { RehearsalSubsSection } from '@/app/components/rehearsal/RehearsalSubsSection';
import { bandTaskPeople, mergeTaskPeople } from '@/app/components/tasks/people';
import { gigNow, isGigOver, runsLate, isLiveDay, wallClockIn } from '@/lib/gigTiming';
import { liveKind } from '@/lib/liveMode';
import { hasSomethingToRead } from '@/lib/songFormat';
import { computeReadiness, notNeededOf, riderReadinessInput } from '@/lib/readiness';
import { knownNotNeeded } from '@/lib/gigNeeds';
import { eventContractState } from '@/lib/services/contracts';
import { keptRead } from '@/lib/offline/keptCopy';
import { useBackOnline } from '@/app/hooks/useBackOnline';
import { NoSignal, SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { READINESS_ROW_ACTION, ReadinessSection } from '@/app/components/event/ReadinessSection';
import { type EventPrimary, eventPrimary } from '@/lib/eventPrimary';
import type { ReadinessInput, ReadinessKey } from '@/lib/readiness';
import { DetailTile, DetailTiles } from '@/app/components/event/DetailTiles';
import { CardGrow, cardLeft } from '@/app/components/strong/CardGrow';
import { BigDate } from '@/app/components/strong/BigDate';
import { Facts } from '@/app/components/strong/Facts';
import { DISPLAY, MusicDisplay, TimesRow, type DisplayTime } from '@/app/components/strong/MusicDisplay';
import { GigKitSection } from '@/app/components/event/GigKitSection';
import {
  dayBefore,
  daysUntil,
  formatDayShort,
  formatTime12,
  parseAmount,
  rehearsalCadence,
  shortPlace,
  timeTileParts,
} from '@/app/components/event/format';
import { stageSongOf } from '@/lib/stageSongs';
import { useSongScores } from '@/lib/score/store';
import { withScore } from '@/lib/score/stage';
import { useEventStage } from '@/app/components/event/rider/useEventStage';
import { RiderStageCard } from '@/app/components/event/rider/RiderParts';
import { RiderStageContent, RiderStageScreen } from '@/app/components/event/rider/RiderStage';
import { useRailLayout } from '@/lib/deviceRegions';
import { songSeen, type GigInside } from '@/lib/offline/gigInside';
import { waitingGigSetlist, withWaitingSongs } from '@/lib/offline/gigSetlistKept';
import { waitingLiveOrder, withWaitingOrder } from '@/lib/offline/liveOrderKept';
import { LIVE_OUTBOX_EVENT } from '@/lib/liveOutbox';
import { subscribeToSyncQueue } from '@/lib/offline/syncQueue';
import { quoteStands } from '@/lib/possibleGig';
import { GigSetlistEditor, useGigSetlistDraft } from '@/app/components/event/GigSetlistEditor';
import { GigDayCard } from '@/app/components/event/GigDayCard';
import { BoardCards } from '@/app/components/event/BoardCards';
import { AttendanceLine } from '@/app/components/event/AttendanceLine';
import { RehearsalSongs } from '@/app/components/event/RehearsalSongs';
import { rekeyRow, useGigSetlist } from '@/app/components/event/GigSetlist';
import { SetlistPreviewCard, type PreviewSong } from '@/app/components/event/SetlistPreview';
import { UnsavedChangesBar, UnsavedChangesSheet } from '@/app/components/bw/UnsavedChanges';
import { useSystemBack } from '@/lib/backStack';
import { useUnsavedGuard } from '@/lib/unsavedGuard';
import { useCloseOnNavigate } from '@/app/nav/useNav';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { OverviewEditSheets, type EditScope } from '@/app/components/event/edit/OverviewEditSheets';
import { useWaitingFees } from '@/app/hooks/useWaitingFees';
import { withWaitingFees } from '@/lib/services/eventFees';
import { useOverviewEdit, type OverviewToast } from '@/app/components/event/edit/useOverviewEdit';
import { EventSpots, LINEUP_ON_PAGE, oneFrame, useEventSpotsReady } from '@/app/components/event/EventSpots';
import { AlsoThatDay, alsoOn } from '@/app/components/event/AlsoThatDay';
import { WhyYouAreHere } from '@/app/components/notifications/WhyYouAreHere';
import { spot, spotScope, type SpotLoaded } from '@/lib/spotlight';
import { EDIT_CARDS, type EditCard, type EditKind } from '@/lib/eventOverviewEdit';
import { editedAs } from '@/lib/services/cancelledMeanwhile';
import { requestEventEdit, subscribeEventEdit, takeEventEdit } from '@/lib/pendingEventEdit';
import { useDateHoldAnswersRead } from '@/app/hooks/useDateHolds';
import { dateLineup, type DateLineupRow } from '@/lib/dateLineup';
import { RemindWaiting } from '@/app/components/event/RemindWaiting';
import { useRemind } from '@/app/hooks/useRemind';
import { DateHoldAnswers } from '@/app/components/dashboard/DateHoldAnswers';
import { durationLabel, windowMinutes } from '@/lib/gigDuration';
import { dressWords, forBandRows, forBandSeen, mealWords, onSiteWords, setsWords } from '@/lib/forBand';
import { daySteps } from '@/lib/gigDaySteps';
import { useGigChanges } from '@/lib/gigSeen';
import { dayButton, rehearsingNow, atTheVenue, stillToArrive, stillToGetIn } from '@/lib/leaveBy';
import { playsEarlier } from '@/lib/leaveNotice';
import { GettingInCard, GettingThereSheet, GettingThereTile, GigBandList, GigChangedCard, GigRehearsalTile, LeaveLine, tripHow, useTrip, type GigContact } from '@/app/components/event/MemberGig';
import { useNowUntil } from '@/app/hooks/useNowUntil';
import { FactsCard } from '@/app/components/event/ForBand';
import { usePosture } from '@/lib/posture';
import { EmptyState } from '@/app/components/ui/EmptyState';
import { AtRehearsal } from '@/lib/atRehearsal';

interface EventDetailProps {
  event: EventData;
  /** 2.0: the quote this gig comes from (admins): opened over it. */
  onOpenQuote?: (quoteId: string) => void;
  /** This night is part of a residency (250): open the residency's page. */
  onOpenResidency?: (seriesId: string) => void;
  /** Walk H3: Band members over this gig, with the invite (admins of the band on screen). */
  onInviteMember?: () => void;
  membersOpen?: boolean;
  onClose: () => void;
  /** Goes up when a notice about a sub comes (a yes, a no): who plays for whom is read again. */
  subNews?: number;
  /** The viewer's own answer (an older 'maybe' asks for I'm in / I can't on the rehearsal RSVP card). */
  userResponse?: RsvpAnswer;
  /** The bell's rows: the one that asks again after a move says what the gig was (eighth walk A5). */
  notices?: readonly AskNotice[];
  /** Resolves `false` when the answer was not saved: the page stays open. */
  onAccept?: () => Promise<boolean | void>;
  onDecline?: () => Promise<boolean | void>;
  /**
   * One handler for I'm in / I can't (rehearsal RSVP card). When set it is used
   * instead of onAccept / onDecline there.
   */
  onRespond?: (status: RsvpStatus, note?: string) => Promise<boolean | void>;
  /** The viewer has an event_members row (shows the rehearsal RSVP card). Defaults to !isAdmin. */
  canRespond?: boolean;
  /** The viewer's answer given with no signal, still waiting on this phone (C-14). */
  rsvpWaiting?: 'confirmed' | 'declined' | null;
  /** The lineup's nights somebody can't make, of a rehearsal that repeats (355). */
  lineupNights?: readonly (Nightly & { userId: string })[];
  /** This date is one I can't make, in for the others; and the way back. */
  nightOut?: boolean;
  onNightIn?: () => void;
  onEdit?: () => void;
  /** Start a rehearsal for this gig, filled in with its band, subs and songs (190). */
  onAddRehearsal?: () => void;
  /** "New rehearsal" in the setlist's Options, as in Setlists (admins). */
  onNewRehearsal?: (bandId: string, songIds: string[], keys?: Record<string, string>) => void;
  /**
   * Delete. On a repeating rehearsal the admin picks: 'date' takes only this
   * date out of the series, 'series' deletes every date (audit 05 #4).
   */
  /** `inside`: its to-dos and songs as they are here, for a delete that waits for the signal. */
  onDelete?: (scope?: 'date' | 'series', subs?: DeputyRequestContext, inside?: GigInside) => void;
  /**
   * Admins: "Cancel gig" (Dec 20 feedback #75): the gig stays, with its lineup,
   * money and notes; the lineup is told. Undone with onRestoreGig.
   */
  /** The gig's context for its subs: the ones our email doesn't reach are listed once it is off. */
  onCancelGig?: (subs: DeputyRequestContext) => Promise<void> | void;
  /** Admins: a cancelled gig back on ("Put the gig back"); the lineup is told. */
  onRestoreGig?: (subs: DeputyRequestContext) => Promise<void> | void;
  /**
   * Admins: put a date deleted on its own back in the series (the cancelled
   * date's banner and the series' "Deleted dates", Claude #297 r5 minor 5).
   */
  onRestoreDate?: (date: string) => Promise<void> | void;
  /**
   * A repeating rehearsal's "Upcoming dates" (owner request Dec 15): open
   * another date of the series, or cancel one date alone (admins).
   */
  onOpenSeriesDate?: (date: string) => void;
  onCancelSeriesDate?: (date: string) => Promise<void> | void;
  /** One date changed on its own (B1) is an event of its own now: its page takes the place of the one on `from`. */
  onDateAlone?: (eventId: string, from: string) => void;
  onChat?: () => void | Promise<void>;
  onConfirmQuote?: (event: EventData) => Promise<void> | void;
  onRevertQuote?: (event: EventData) => Promise<void> | void;
  onShareQuote?: (event: EventData) => void;
  /** Opens Pricing; `afterClose` runs when it closes (183: back to the balance sheet). */
  onOpenBandSettings?: (afterClose?: () => void) => void;
  /** Opens another gig (the balance sheet's deposit step may have made a new one). */
  onOpenEvent?: (eventId: string) => void;
  /** A rehearsal for this gig: Back from it is this gig again. */
  onOpenRehearsal?: (eventId: string, date?: string) => void;
  /**
   * Show readiness "No contract yet" / "Contract not signed yet": opens
   * Contracts & docs, with a new contract for this gig when it has none.
   */
  onOpenContract?: (newForThisGig: boolean) => void;
  /** Case 248: opens a setlist song at the step that fixes it (not given: no Open there). */
  onOpenSong?: (target: SongTarget, from?: SetlistPlace) => void;
  /** Back from a song opened from this gig's setlist: the setlist again, at that song. */
  startOnSetlist?: SetlistPlace | null;
  onSetlistShown?: () => void;
  /** Calendar events (for the personal-gig schedule conflict). */
  allEvents?: EventData[];
  /** Every event on this phone, listed or not (`allEvents` is my own): where a series' nights went. */
  everyNight?: EventData[];
  /** The nights with something of mine to open (lib/series.mayOpen). */
  nightsICanOpen?: ReadonlySet<string>;
  /** Personal gig clashes with a band event: tell that band's admin. */
  onNotifyConflict?: (bandId: string, eventId: string) => Promise<void> | void;
  /** Something on the event was saved from here (personal gig "Paid", a card edit). */
  onEventUpdated?: () => void | Promise<unknown>;
  /** Reads the user's own answer again; false: it could not be read. */
  onReadAnswer?: () => Promise<boolean>;
  /** A card edit was saved (or queued offline), or it failed. */
  onToast?: OverviewToast;
  memberFee?: number;
  /** Opened with "Go live": start in Stage mode. */
  startInStage?: boolean;
  /** The person left Live. */
  onLiveClosed?: () => void;
  /** Opened from Home's "Review payouts": start on the Fee & payouts sheet. */
  startOnFee?: boolean;
  /** Opened from the live_pack_ready push: show the offline consent sheet. */
  startOnLivePack?: boolean;
  isAdmin?: boolean;
  currentUserId?: string;
}

const formatEventDateShort = (dateStr: string): string => {
  if (!dateStr) return 'TBD';
  const d = parseLocalDate(dateStr);
  if (isNaN(d.getTime())) return 'TBD';
  // Other languages put the day first ("20 MAR"); English stays "MAR 20".
  if (getLocale() !== 'en') return dateName(d, { day: 'numeric', month: 'short' }).toUpperCase();
  const month = dateName(d, { month: 'short' }).toUpperCase();
  const day = d.getDate();
  return `${month} ${day}`;
};

const formatEventDateFull = (dateStr: string): string => {
  if (!dateStr) return 'DATE TBD';
  const d = parseLocalDate(dateStr);
  if (isNaN(d.getTime())) return 'DATE TBD';
  if (getLocale() !== 'en') return dateName(d, { weekday: 'short', day: 'numeric', month: 'short', ...(showsYear(d) ? { year: 'numeric' } : {}) }).toUpperCase();
  const weekday = dateName(d, { weekday: 'short' }).toUpperCase();
  const month = dateName(d, { month: 'short' }).toUpperCase();
  const day = d.getDate();
  return `${weekday}, ${month} ${day}${showsYear(d) ? `, ${d.getFullYear()}` : ''}`;
};

const formatRehearsalDay = (day: string): string =>
  day ? dateName(parseLocalDate(day), { weekday: 'short', month: 'short', day: 'numeric' }) : '';
/** The notes card: one button, or with links in the words a plain card (tapped, it opens all the same). */
const NotesCard = ({ links, ...rest }: React.HTMLAttributes<HTMLElement> & { links: boolean }) =>
  links ? <div {...rest} /> : <button type="button" {...rest} />;

const formatEventTime = (timeStr?: string): string => formatTime12(timeStr);

/** Fee & payouts with expenses (F2): cents when there are some (mileage), whole dollars otherwise; `cents`: next to an amount that has them. */
const formatMoneyCentsIn = (symbol: string, amount: number, cents = false): string => moneyWithCents(amount, symbol, intlLocale(), cents);

/** The same for a price as the gig has it, a number or its text. */
const formatCurrencyExactIn = (symbol: string, price?: string | number, cents = false): string => {
  if (price === undefined || price === null || price === '') return formatMoneyCentsIn(symbol, 0, cents);
  const raw = typeof price === 'number' ? price : parseFloat(String(price).replace(/[^0-9.]/g, ''));
  return isNaN(raw) ? String(price) : formatMoneyCentsIn(symbol, raw, cents);
};

type EventCategory = 'rehearsal' | 'gig' | 'quote' | 'draft';
type ActiveSheetType = 'fee' | 'setlist' | 'lineup' | 'notes' | null;

const getEventType = (status?: string): EventCategory => {
  const s = status?.toUpperCase();
  if (s === 'REHEARSAL') return 'rehearsal';
  if (s === 'CONFIRMED' || s === 'COMPLETED') return 'gig';
  if (s === 'QUOTED' || s === 'QUOTE') return 'quote';
  return 'draft';
};

/** The phone jump row's sections (the tablet's gig workspace tabs). */
/** The bar pinned over a scrolled page (its buttons and the jump row, under the safe area), kept clear by a jump from the top. */
const PINNED_BAR_ROOM = 120;

type JumpKey = 'overview' | 'setlist' | 'rider' | 'money';

const THEME = {
  rehearsal: {
    accentColor: 'var(--accent-rehearsal)',
    accentFg: 'var(--accent-rehearsal-fg)',
  },
  gig: {
    accentColor: 'var(--accent-gig)',
    accentFg: 'var(--accent-gig-fg)',
  },
  quote: {
    accentColor: 'var(--accent-quote)',
    accentFg: 'var(--accent-quote-fg)',
  },
  draft: {
    accentColor: 'var(--muted-fg)',
    accentFg: 'var(--bg)',
  },
};

/* ─────────────── Figma kit pieces local to the event detail ─────────────── */

const parseDurationSeconds = (d?: string): number => {
  const m = d?.match(/^(\d+):(\d{2})$/);
  return m ? parseInt(m[1], 10) * 60 + parseInt(m[2], 10) : 0;
};

/** Time tiles: the same clock as the hero (U1.8), the AM/PM as a small suffix. */
const splitTimeDisplay = timeTileParts;

const TimeTile: React.FC<{ label: string; value: string; text?: boolean; onEdit?: () => void; editLabel?: string; /** What "The time changed" lights. */ part?: 'time' | 'load-in / soundcheck' }> = ({
  label,
  value,
  text,
  onEdit,
  editLabel,
  part,
}) => {
  const [main, suffix] = text ? [value, ''] : splitTimeDisplay(value);
  // Admins: the tile opens its card editor.
  const Tile = onEdit ? 'button' : 'div';
  return (
    <Tile
      {...(onEdit ? { type: 'button' as const, onClick: onEdit, 'aria-label': `${label} ${[main, suffix].filter(Boolean).join(' ')} · ${editLabel || ''}`.trim() } : {})}
      {...(part ? spot('details', null, part) : {})}
      className={cn(
        '@container bg-card rounded-[16px] p-4 flex flex-col gap-1 min-w-0 text-left',
        onEdit && 'cursor-pointer active:scale-[0.98] transition-transform',
      )}
    >
      <span className="flex items-center justify-between gap-1 min-w-0">
        <span className="bw-label-xs text-muted-foreground truncate">{label}</span>
        {/* A 360 phone and the Duo's closed screen have room for the whole word, not for both. */}
        {onEdit && <Pencil className="w-3 h-3 shrink-0 text-muted-foreground @max-[82px]:hidden" aria-hidden />}
      </span>
      {/* A word break between label and value for text readers (none on screen: flex). */}
      {' '}
      {text ? (
        <span className="bw-num truncate">{main}</span>
      ) : (
        <span className="flex flex-wrap items-baseline gap-x-1 gap-y-0.5 min-w-0 whitespace-nowrap overflow-hidden">
          {/* Narrow tiles (390px phones, the Duo's closed screen) step the digits down; when
              AM/PM still doesn't fit beside them (320px) it goes under them, never away (U1.8). */}
          <span className="bw-num @max-[100px]:text-[20px]">{main}</span>
          {/* The space is for text readers: "8:30 PM", as the tile's name says (flex shows none). */}
          {suffix && <>{' '}<span className="bw-label-xs">{suffix}</span></>}
        </span>
      )}
    </Tile>
  );
};

/** The date and hours in the hero, in words; with onEdit (a rehearsal's admins) a pencil, and a tap changes them. */
const HeroWhen: React.FC<React.HTMLAttributes<HTMLElement> & { onEdit?: () => void }> = ({ onEdit, children, ...rest }) => {
  const t = useT();
  const look = 'min-h-5 bw-label-xs max-w-full text-left';
  if (!onEdit) return <span {...rest} className={cn(look, 'inline-flex items-center')}><span>{children}</span></span>;
  return (
    <button
      {...rest}
      type="button"
      onClick={onEdit}
      title={t('Edit date & times')}
      className={cn(look, 'relative inline-flex items-center gap-2 cursor-pointer active:opacity-70 after:absolute after:inset-x-0 after:-inset-y-3 after:content-[""]')}
    >
      <span>{children}</span>
      <Pencil className="w-4 h-4 shrink-0" aria-hidden />
      <span className="sr-only">{t('Edit date & times')}</span>
    </button>
  );
};

/** The whole live pack (my notes and files, band notes) is fetched again at most this often per event. */
const FULL_PACK_MS = 5 * 60 * 1000;
const fullPackAt = new Map<string, number>();
// Mine have come down: the next account's have not.
onDeviceAccountLeaves(() => {
  fullPackAt.clear();
});
const fullPackDue = (eventId: string) => {
  const last = fullPackAt.get(eventId) ?? 0;
  if (Date.now() - last < FULL_PACK_MS) return false;
  fullPackAt.set(eventId, Date.now());
  return true;
};

/** A sheet is off the screen this long after it is closed. */
const SHEET_GONE_MS = 400;
/** The setlist just saved is read again before Live opens on it; this long at most. */
const LIVE_AFTER_SAVE_MS = 3_000;

export const EventDetail: React.FC<EventDetailProps> = ({
  event: eventProp,
  onClose: onCloseProp,
  userResponse = 'accepted',
  notices,
  onAccept,
  rsvpWaiting,
  lineupNights,
  nightOut = false,
  onNightIn,
  onDecline,
  onRespond,
  canRespond,
  onEdit: onEditProp,
  onAddRehearsal,
  onNewRehearsal,
  onDelete,
  onCancelGig,
  onRestoreGig,
  onRestoreDate,
  onOpenSeriesDate,
  onCancelSeriesDate,
  onDateAlone,
  onChat,
  onConfirmQuote,
  onRevertQuote,
  onShareQuote,
  onOpenBandSettings,
  onOpenEvent,
  onOpenRehearsal,
  onOpenContract,
  onOpenSong,
  startOnSetlist,
  onSetlistShown,
  allEvents,
  everyNight,
  nightsICanOpen,
  onNotifyConflict,
  onEventUpdated,
  onReadAnswer,
  onToast,
  memberFee,
  startInStage,
  onLiveClosed,
  startOnFee,
  subNews,
  startOnLivePack,
  isAdmin = true,
  currentUserId,
  onOpenQuote,
  onOpenResidency,
  onInviteMember,
  membersOpen,
}) => {
  const t = useT();
  // A card edit shows at once; the next copy from the events list takes over.
  const [patched, setPatched] = useState<Partial<EventData>>({});
  useEffect(() => setPatched({}), [eventProp]);
  const event = useMemo<EventData>(() => ({ ...eventProp, ...patched }), [eventProp, patched]);
  useCurrency(); // re-render money labels when the band currency changes
  // Final total audit #1: the gig's money is in the currency it was stored in
  // (events.currency), not the band's current one; older rows fall back to it.
  const eventCurrency = /^[A-Za-z]{3}$/.test(String(event.currency || '')) ? String(event.currency).toUpperCase() : getActiveCurrency();
  const eventSymbol = currencySymbol(eventCurrency);
  const formatCurrencyExact = (price?: string | number): string => formatCurrencyExactIn(eventSymbol, price, centsHere);
  const formatMoneyCents = (amount: number): string => formatMoneyCentsIn(eventSymbol, amount, centsHere);
  const railChrome = useRailOwnsChrome();
  const { selectedBand, bands } = useBand();
  const [grownFrom] = useState(() => cardLeft([event.eventId, event.id]));
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Counts the times this detail was closed. ACCEPT / DECLINE close it at
  // once and then wait for the background sync: by then the user may have
  // opened an event again, which onClose (whatever is open) must not close.
  const isPresent = useIsPresent();
  // The chat is asked for once: a second press while it opens is the same press.
  const openingChat = useRef(false);
  const openChat = async () => {
    if (openingChat.current) return;
    openingChat.current = true;
    try {
      await onChat?.();
    } finally {
      openingChat.current = false;
    }
  };
  const closedCount = useRef(0);
  // N3: when the last gig change that told people was saved (the server sends one notice per 2 minutes).
  const lastNoticeAt = useRef<number | null>(null);
  useEffect(() => {
    if (!isPresent) closedCount.current += 1;
  }, [isPresent]);
  const [isConfirming, setIsConfirming] = useState(false);
  const [isReverting, setIsReverting] = useState(false);
  const [activeSheet, setActiveSheet] = useState<ActiveSheetType>(null);
  /** The setlist is read first, as in Setlists (tab and sheet); EDIT and Edit open its editor. */
  const [setlistViewOnly, setSetlistViewOnly] = useState(true);
  const sheetWas = useRef<ActiveSheetType>(null);
  useEffect(() => {
    if (sheetWas.current === 'setlist' && activeSheet !== 'setlist') setSetlistViewOnly(true);
    sheetWas.current = activeSheet;
  }, [activeSheet]);
  /** Member who declined, being replaced by a deputy ("Find a sub"). */
  const [deputyFor, setDeputyFor] = useState<ResolvedMember | null>(null);
  // Walk H3: a sub for nobody in particular; and what to open again, back from Members.
  const [addingSub, setAddingSub] = useState(false);
  const backFromMembers = useRef(false);
  /** Deputies asked for this gig and their answers (084, admins only). */
  const [deputyRequests, setDeputyRequests] = useState<DeputyRequest[]>([]);
  /** Members: who plays for whom, names and parts only (the requests, with the fees, are the admins'). */
  const [bandCovers, setBandCovers] = useState<Cover[]>([]);
  const [subsRead, setSubsRead] = useState<SpotLoaded>(false);
  // Case 194: booked subs with no account, to tell of a new date, time or place.
  // `ctx`: about another event than the open one (a moved night moved back).
  const [tellSubs, setTellSubs] = useState<{ tell: SubToTell[]; emailed: SubToTell[]; ctx?: DeputyRequestContext } | null>(null);
  const emailSubs = useRef<SubToTell[]>([]);
  // Review of #736, M2: deleting a gig with booked subs the server can't
  // reach (no account, no email): tell them first, then delete.
  const [tellOff, setTellOff] = useState<SubToTell[] | null>(null);
  // "Delete the whole series" waits for the subs to be told.
  const [seriesOff, setSeriesOff] = useState(false);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [isShareQuoteOpen, setIsShareQuoteOpen] = useState(false);
  // The page's one Options sheet (U2.2 part 2), what it asks before acting, and Add to calendar.
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [optionsSeen, setOptionsSeen] = useState(false);
  const [ask, setAsk] = useState<null | 'delete' | 'series' | 'cancel' | 'revert' | 'drop'>(null);
  // Delete first reads the gig's subs (N4): reading, or the read failed.
  const [deleteCheck, setDeleteCheck] = useState<'idle' | 'loading' | 'failed'>('idle');
  const deleteSeq = useRef(0);
  /** Subs told by the app or our email when the gig is deleted (the question's count). */
  const [subsTold, setSubsTold] = useState(0);
  /** The date of a rehearsal "Cancel this date" is asking about; null: the gig. */
  const [cancelDay, setCancelDay] = useState<string | null>(null);
  /** The subs "This date or all of them?" counts, read behind the question. */
  const [dateSubs, setDateSubs] = useState<'reading' | 'read' | 'failed'>('read');
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [isStageOpen, setIsStageOpen] = useState(false);
  // Laptop pose (case 245): the rehearsal summary is up in Stage mode, so the floor wedge steps
  // aside; the wedge's Summary asks Stage mode for it (a bump). Its Exit goes through Stage mode's (241).
  const [stageSummaryUp, setStageSummaryUp] = useState(false);
  const [stageSummaryAsk, setStageSummaryAsk] = useState(0);
  const stageExitRef = useRef<(() => void) | null>(null);
  // Stage mode's song view (lyrics / chords), shared by Book and Laptop pose.
  const [stageSongOpen, setStageSongOpen] = useState(false);
  /** The Rider & stage screen is open (phone, iPhone Duo). */
  const [riderOpen, setRiderOpen] = useState(false);
  /** iPad gig workspace tab (Figma "iPad · 03"). */
  const [gigTab, setGigTab] = useState<'overview' | 'setlist' | 'rider' | 'money'>('overview');
  useLeftOpen('event', 'tab', gigTab, setGigTab, { inList: true });
  const { rail, wide } = useRailLayout();

  // A residency answer (250) given here, before the parent reloads this night.
  const [residencyAnswer, setResidencyAnswer] = useState<RsvpAnswer | null>(null);
  const isPending = (residencyAnswer ?? userResponse) === 'pending';
  // Personal gigs have no band (RLS only lets their creator read them).
  const isPersonalGig = !event.band_id;
  // Dec 20 feedback #75: a band gig cancelled with "Cancel gig" (the calendar
  // maps it to DRAFT) is still the gig, shown as cancelled, with all it holds.
  const gigCancelled =
    !!event.cancelled && !isPersonalGig && String(event.eventType || '').toLowerCase() !== 'rehearsal' &&
    String(event.status || '').toUpperCase() !== 'REHEARSAL';
  const eventType = gigCancelled ? 'gig' : getEventType(event.status);
  const isQuote = eventType === 'quote' && !isPersonalGig;
  const isRehearsal = eventType === 'rehearsal';

  // The real quote saved with this event: shown on quotes, and used by the
  // PDF so it carries its number, line items and VAT instead of a stand-in.
  const {
    quote: linkedQuote,
    loading: quoteLoading,
    error: quoteError,
    reload: reloadLinkedQuote,
  } = useLinkedQuote(
    event.eventId,
    event.quoteId,
    // Admins of a confirmed gig made from a quote: the final balance (168).
    isQuote || isShareQuoteOpen || (isAdmin && eventType === 'gig' && !isPersonalGig),
  );
  const [isBalanceOpen, setIsBalanceOpen] = useState(false);
  // 183, review M2: a new value only when the balance sheet opens again on the way back from Pricing.
  const [balanceResume, setBalanceResume] = useState(0);
  const reopenBalance = useWayBack(`balance:event:${event.eventId}`, () => {
    setBalanceResume((n) => n + 1);
    setIsBalanceOpen(true);
  });
  // F1 (D5): one amount per gig, the accepted quote's total (admins only).
  const agreed = isAdmin && eventType === 'gig' && !isPersonalGig && event.paymentStatus !== 'tbd' ? agreedFromQuote(linkedQuote) : null;
  const feeAmount = Number(event.price) || 0;
  const feeNote = feeNoteOf(event.internalNotes);
  const offQuote = !!agreed && feeAmount > 0 && differsFromAgreed(feeAmount, agreed);
  // The final balance: admins, a confirmed/completed band gig whose quote the client accepted.
  // Not on a gig called off with "Cancel gig" (Dec 20 feedback #75): its money is kept, nothing is asked.
  const canAskBalance =
    isAdmin && eventType === 'gig' && !gigCancelled && !isPersonalGig && !!event.band_id && linkedQuote?.status === 'ACCEPTED';
  // Dec 26: with no accepted quote (most bar gigs) the client's payment is marked in Fee & payouts.
  const payment = useMarkPaid(onEventUpdated);
  const clientPaid = String(event.paymentStatus ?? '').toLowerCase() === 'paid';
  const canMarkPaid =
    isAdmin && eventType === 'gig' && !isPersonalGig && !!event.band_id && !!event.eventId && !quoteLoading && !quoteError &&
    // Called off: nothing is asked any more, but a payment marked before can still be taken back.
    (gigCancelled ? clientPaid : !canAskBalance);
  // 338: marked paid, then the price changed; called off, how much of the client's money was kept.
  // A deposit over the price is asked about too: the amount its quote recorded comes first, as in Money.
  // What they paid besides the deposit is on the quote too: "still to collect" is Money's own.
  const onQuote = useReceivedOnQuote(isAdmin && eventType === 'gig' && !isPersonalGig && !gigCancelled ? event.quoteId : null);
  const clientMoney = {
    fee: feeAmount, paymentStatus: event.paymentStatus, cancelled: gigCancelled, paidAmount: event.paidAmount, paidLaterAmount: event.paidLaterAmount, keptAmount: event.keptAmount,
    deposit: event.depositPaid ? onQuote.deposit ?? event.depositAmount : null, other: onQuote.other, cameIn: cameInOf(event.internalNotes),
  };
  const clientGap = event.paidAmount === undefined ? null : paidGap(clientMoney);
  const [howMuchOpen, setHowMuchOpen] = useState(false);
  // A part of the price came in (a deposit): said with what is left, never "Not paid yet".
  const clientCame = isAdmin && (clientPaid || event.depositPaid || onQuote.other > 0) ? cameInSoFar(clientMoney) : 0;
  const clientPart = !clientPaid && !gigCancelled && clientCame > 0 && (onQuote.other > 0 || clientCame < feeAmount) ? { paid: clientCame, rest: Math.max(0, Math.round((feeAmount - clientCame) * 100) / 100) } : null;
  const canRecordPart = canMarkPaid && !gigCancelled && feeAmount > 0 && (clientPaid ? !!clientGap?.owed : !clientGap);
  const [recordOpen, setRecordOpen] = useState(false);
  // What this device still has to say of the client's money goes before its figures are read.
  const moneyOpen = activeSheet === 'fee' && isAdmin ? event.eventId : undefined;
  useEffect(() => {
    if (moneyOpen) void settleOwed([moneyOpen]).catch(() => undefined);
  }, [moneyOpen]);
  const askKept = isAdmin && gigCancelled && !isPersonalGig && !!event.eventId && event.keptAmount !== undefined && (clientPaid || !!event.depositPaid);

  // Setlist state
  const laptopPose = useLaptopPose();
  const [setlistSongs, setSetlistSongs] = useState<LiveSong[]>([]);
  // 119: songs a poll's lock-in could not save, kept for Try again.
  const pollSongsLeft = usePollSongsWaiting(isRehearsal ? event.eventId : null);
  // The live pack (plan §3.1): this event's setlist kept on the device.
  const packRow = useMemo(() => packRowFromItem({ ...event, eventType }), [event, eventType]);
  const livePack = useLivePack(currentUserId, event.band_id, event.eventId);
  // The consent sheet (plan §3.3): from the live_pack_ready push, or the first "Download for offline".
  const [packSheetOpen, setPackSheetOpen] = useState(false);
  const [packPending, setPackPending] = useState<Promise<boolean> | null>(null);
  useEffect(() => {
    // Live pack switched off (app_flags live_pack): the push just opens the event.
    if (!startOnLivePack || !isFlagOn('live_pack')) return;
    // Already a yes (automatic, or this event): no sheet again, just bring it down.
    if (currentUserId && event.eventId && packAllowed(readChoice(currentUserId), event.eventId)) {
      setPackPending(
        downloadPackNow({ userId: currentUserId, event: packRow, occurrenceDate: occurrenceDate(event.date) ?? undefined, unknownTitle: t('Unknown Song') }),
      );
    } else setPackSheetOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the push opens it
  }, [startOnLivePack]);
  const online = useOnline();
  const [setlistLoading, setSetlistLoading] = useState(false);
  /** The setlist couldn't be fetched and no copy is kept on the device (offline). */
  const [setlistError, setSetlistError] = useState(false);
  /** The songs on screen came from the live pack (no signal): when it was downloaded. */
  const [songsFromPack, setSongsFromPack] = useState<string | null>(null);

  // The admin's setlist edits in the overview: kept here until Save, then one
  // notification to the lineup (GigSetlistEditor, migration 107).
  const setlistDraft = useGigSetlistDraft({
    songs: setlistSongs,
    setlistId: event.setlistId,
    eventId: event.eventId,
    bandId: event.band_id,
    eventTitle: event.title,
    onSaved: (songs, savedId) => {
      setSetlistViewOnly(true);
      setSetlistSongs(songs as typeof setlistSongs);
      // The new songs kept at once; a song added is completed right after (its notes, files and
      // band notes), not left partial until the next full refresh (Mirage, 12-16). These rows are
      // the editor's (titles only): the pack is completed from the setlist read back (H14).
      if (currentUserId && savedId === event.setlistId)
        void packOpenedEvent({
          userId: currentUserId,
          event: packRow,
          occurrenceDate: occurrenceDate(event.date) ?? undefined,
          songs: songs as LiveSong[],
          livePackOn: isFlagOn('live_pack'),
          fullDue: false,
          allowFiles: !!event.eventId && packAllowed(readChoice(currentUserId), event.eventId),
          optimistic: true,
        }).catch(() => undefined);
      // A new setlist was linked to the gig (a rehearsal's first focus songs): the events
      // list picks up its id, and the new id fetches it. Reloading now would read the
      // old, empty id and show "· 0" for a moment (12-11 Duo pass).
      if (savedId !== event.setlistId) onEventUpdated?.();
      else setSetlistReloadKey((k) => k + 1);
    },
  });
  // The setlist as Setlists shows it. A key changed for this night is shown at once.
  // Only that row: an edit waiting for Save keeps its order, its removed and added songs.
  const setlistView = useGigSetlist((rowId, key) => {
    const rekey = <T extends Record<string, unknown>>(row: T): T => rekeyRow(row, rowId, key);
    if (setlistDraft.dirty) setlistDraft.rekey(rekey);
    else setlistDraft.discard();
    setSetlistSongs((songs) => songs.map((s) => rekey(s as unknown as Record<string, unknown>) as unknown as typeof s));
  });
  /** What opens something else from the setlist's sheet: the sheet goes first, or that would be under it. */
  const sheetGone = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(sheetGone.current), []);
  const outOfSheet = (run: () => void) => {
    if (!activeSheet) return run();
    setActiveSheet(null);
    window.clearTimeout(sheetGone.current);
    sheetGone.current = window.setTimeout(run, SHEET_GONE_MS);
  };
  // "Remove setlist": the setlist stays in Setlists; the gig has none until one is added. Not offered for a
  // rehearsal (its songs are its own), with changes waiting, or with no signal.
  const takeOffSetlist = isAdmin && online && eventType !== 'rehearsal' && !!event.eventId && !!event.setlistId
    ? async () => {
        // Only the setlist on screen: another one linked meanwhile stays.
        const { data, error } = await supabase.from('events').update({ setlist_id: null }).eq('id', event.eventId!).eq('setlist_id', event.setlistId!).select('id');
        if (error) return void onToast?.(t('Couldn’t remove the setlist from the gig. Try again.'), 'error');
        if (!data?.length) {
          onToast?.(t('The gig’s setlist was changed meanwhile. Nothing was removed.'), 'error');
          return void onEventUpdated?.();
        }
        setSetlistViewOnly(true);
        setSetlistSongs([]);
        setActiveSheet(null);
        onEventUpdated?.();
      }
    : undefined;
  // Leaving (Back, the scrim) or opening Edit with setlist changes not saved: ask first.
  const [leaveAction, setLeaveAction] = useState<null | (() => void)>(null);
  const guardUnsaved = (action: () => void) => {
    if (setlistDraft.dirty) setLeaveAction(() => action);
    else action();
  };
  /** A song of the setlist on its own page; its Back is this one. Changes not saved: asked first. */
  const openSongPage = onOpenSong
    ? (id: string, start?: boolean) =>
        guardUnsaved(() => {
          const from = { songId: id, view: setlistViewOnly };
          // From the setlist, Back is the setlist; from the page's own list, the page.
          onOpenSong({ id, page: true, gig: eventType !== 'rehearsal', ...(start ? { start } : {}) }, activeSheet === 'setlist' ? { ...from, on: 'sheet' } : gigTab === 'setlist' ? { ...from, on: 'tab' } : undefined);
        })
    : undefined;
  // The tab bar or another event in the list (iPad, Duo open) ask first too.
  const navCancel = useRef<(() => void) | null>(null);
  useUnsavedGuard(setlistDraft.dirty, (proceed, cancel) => {
    navCancel.current?.();
    navCancel.current = cancel;
    setLeaveAction(() => proceed);
  });
  const onClose = () => guardUnsaved(onCloseProp);
  const closeLive = () => {
    setIsStageOpen(false);
    onLiveClosed?.();
  };
  // Live plays the saved setlist: with changes waiting it asks, from every door (E3).
  const [liveAsks, setLiveAsks] = useState(false);
  const openLive = () => {
    if (setlistDraft.dirty) setLiveAsks(true);
    else setIsStageOpen(true);
  };
  // The lock in Live (lib/liveLock.ts) holds while Live is on screen.
  useEffect(() => {
    if (!isStageOpen || !event.eventId) return;
    return enterLive({
      userId: currentUserId,
      eventId: event.eventId,
      date: occurrenceDate(event.date) ?? undefined,
      start: gigTimes.start,
      end: gigTimes.end,
      gigBandId: event.band_id,
      bandId: bandForRepertoire(event.band_id, bands),
      bandName: event.band_name || bands.find((b) => b.id === event.band_id)?.name,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the same Live for as long as it is open
  }, [isStageOpen, event.eventId]);
  /** Just saved: Live opens on the rows as the setlist has them now (a new song's comes with the next read), or without waiting any longer. */
  const [liveAfterSave, setLiveAfterSave] = useState(false);
  const rowsRead = setlistSongs.every((s) => !!s.id);
  useEffect(() => {
    if (!liveAfterSave) return;
    const go = () => {
      setLiveAfterSave(false);
      setLiveAsks(false);
      setIsStageOpen(true);
    };
    if (rowsRead) return go();
    const late = setTimeout(go, LIVE_AFTER_SAVE_MS);
    return () => clearTimeout(late);
  }, [liveAfterSave, rowsRead]);
  // The Edit page's way in: only for who may change the event, an admin or the owner of a personal gig. Who asks is
  // here once: everything below that offers to change something has nothing to offer to anybody else.
  // A rehearsal is edited from its own page (its cards); the old Edit page is gone (234).
  const onEdit = onEditProp && (isAdmin || isPersonalGig) && eventType !== 'rehearsal' ? () => guardUnsaved(onEditProp) : undefined;
  // Android Back with changes waiting: a sheet open over them closes first, then ask.
  useSystemBack(setlistDraft.dirty, () => {
    if (activeSheet) setActiveSheet(null);
    else setLeaveAction(() => onCloseProp);
    return true;
  });

  // event_members (declined kept), names from the band roster
  const {
    members: dbMembers,
    loading: membersLoading,
    error: membersError,
    stale: membersStale,
    savedAt: lineupSavedAt,
    payoutsOld,
    paidSupported,
    payoutDetailsSupported,
    receiptsSupported,
    markAllPaid,
    markingPaid,
    markError,
    reload: reloadMembers,
    setPaid,
    settingPaid,
    confirmReceived,
    confirming: confirmingReceived,
    closeUnconfirmed,
    closing: closingPayout,
  } = useEventMembers({
    eventId: event.eventId,
    bandId: event.band_id,
    createdBy: event.createdBy,
    currentUserId,
    disabled: isPersonalGig,
    bands,
    selectedBand,
  });

  useEffect(() => {
    if (!isAdmin && !isPersonalGig && (eventType === 'quote' || userResponse === 'declined')) {
      onCloseProp();
    }
  }, [isAdmin, isPersonalGig, eventType, userResponse, onCloseProp]);

  // Event to-dos (from the create form or a task template).
  const todos = useGigTodos(isPersonalGig ? null : event.eventId, { date: event.date, title: event.title, openedAs: editedAs(event) });
  const { tasks: eventTasks, reload: reloadTasks } = todos;
  // Read before, no signal now (or being read again): the list on screen is good, and the offline bar already says so.
  const eventTasksError = todos.loaded && (!online || todos.loading) ? null : todos.error;
  /** Not read now: what is here (nothing, theirs or this device's copy) is all there is. */
  const todosAsKept = !todos.loading && (!!todos.error || !!todos.savedAt);
  const todosUnread = useRef(false);
  todosUnread.current = !!todos.error;
  // Before the paint: the error is not on screen for a moment as the signal comes back.
  useLayoutEffect(() => {
    if (online && todosUnread.current) void reloadTasks();
  }, [online, reloadTasks]);
  // A night that left its series for a day of its own (F8): the series' to-dos are on every date, this
  // one too. Read and ticked where they are, on the series: nothing is copied, so nothing is doubled.
  const seriesOfNight = !isPersonalGig && !event.is_recurring && event.parentEventId
    ? (everyNight ?? allEvents)?.find((e) => e.eventId === event.parentEventId && e.is_recurring)
    : undefined;
  const shared = useGigTodos(seriesOfNight?.eventId ?? null, { date: event.date, title: event.title });
  const shownTasks = shared.tasks.length ? [...shared.tasks, ...eventTasks] : eventTasks;
  const todosLoaded = todos.loaded && (!seriesOfNight || shared.loaded);
  /** "Add a to-do" asked for from elsewhere on the page: its field, in view. */
  const [askTodo, setAskTodo] = useState(0);
  const tasksDone = shownTasks.filter((task) => task.is_completed).length;

  // Admins edit a band gig or a rehearsal right here, one card at a time
  // (same fields, saves and notifications as the Edit page it replaces).
  const editKind: EditKind | null = isPersonalGig || isQuote ? null : eventType === 'gig' ? 'gig' : isRehearsal ? 'rehearsal' : null;
  const canEditOverview = isAdmin && !!editKind && !!event.eventId && !!event.band_id;
  // Lineup and fee edits start from the saved lineup: only once it has loaded.
  const lineupReady = !!dbMembers && !membersError && !membersStale;
  const [editCard, setEditCard] = useState<EditCard | null>(null);
  const [editScope, setEditScope] = useState<EditScope | null>(null);
  useEffect(() => {
    if (membersOpen || !backFromMembers.current) return;
    setEditCard('lineup');
    backFromMembers.current = false;
  }, [membersOpen]);
  // What the event was before a sheet opened. Cancelled by someone else while it is open: the sheet
  // stays, with what was typed, and its save is refused.
  const nowAs = editedAs(event);
  const [opened, setOpened] = useState({ kind: editKind, as: nowAs });
  if (!editCard && (opened.kind !== editKind || opened.as !== nowAs)) setOpened({ kind: editKind, as: nowAs });
  const sheetKind = editKind ?? (editCard ? opened.kind : null);
  // Another card's editor asked for while one is open: the open one asks first.
  const [switchTo, setSwitchTo] = useState<EditCard | null>(null);
  const editApi = useOverviewEdit({
    event,
    kind: sheetKind ?? 'gig',
    currentUserId,
    openedAs: opened.as,
    onPatched: (p) => setPatched((prev) => ({ ...prev, ...p })),
    onSaved: onEventUpdated,
    onFieldsSaved: (patch) => {
      if (!canTellSubs || !event.eventId || !event.band_id || !gigChangeForSubs(patch)) return false;
      const bandId = event.band_id;
      // N3: when this save was made, to tell whether the server's 2-minute throttle swallowed its notice.
      const savedAt = Date.now();
      const prevNotice = lastNoticeAt.current;
      if (prevNotice == null || savedAt - prevNotice >= NOTICE_WINDOW_MS) lastNoticeAt.current = savedAt;
      // Who hears of it in the app now: the lineup (as loaded) and the subs on BandWith.
      const lineup = dbMembers;
      void (async () => {
        const reqs = await listDeputyRequests(event.eventId!);
        const subs = reqs.error ? { data: [] as SubToTell[], linked: 0, error: reqs.error } : await subsToTell(bandId, reqs.data);
        if (subs.error) {
          // Never "nobody to tell" when the subs could not be read.
          onToast?.(t('Couldn’t check the booked subs: tell them about the change yourself.'), 'error');
          return;
        }
        // The server emails the subs with no account (298): only the others are left to the admin.
        const byEmail = await changeByEmail(subs.data, patch);
        // Case 194 as drawn: "Saved. 4 people told".
        onToast?.(savedAndEmailed(savedAfterChange(peopleToldCount(lineup, currentUserId, subs.linked), prevNotice, savedAt, t), byEmail.emailed, t), 'success');
        if (!reqs.error) setDeputyRequests(reqs.data);
        if (byEmail.tell.length > 0) setTellSubs(byEmail);
      })();
      return true;
    },
    onToast,
    reloadMembers,
    onDateAlone: onDateAlone ? (id) => onDateAlone(id, event.date) : undefined,
  });
  // The fee and lineup sheets start from this person's own fees still waiting to be sent (282).
  const feesWaiting = useWaitingFees(canEditOverview ? event.eventId : null, reloadMembers);
  const sheetLineup = useMemo(() => withWaitingFees<ResolvedMember>(dbMembers || [], feesWaiting), [dbMembers, feesWaiting]);
  const sheetEvent = useMemo(
    () =>
      feesWaiting
        ? {
            ...event,
            ...(feesWaiting.gig !== undefined ? { price: feesWaiting.gig == null ? '' : String(feesWaiting.gig) } : {}),
            ...(feesWaiting.paymentStatus ? { paymentStatus: feesWaiting.paymentStatus as typeof event.paymentStatus } : {}),
          }
        : event,
    [event, feesWaiting],
  );
  /** `scope`: a repeating rehearsal's sheet opened for one date alone or for all of them; else it asks (B1). */
  const openEdit = (card: EditCard, scope: EditScope | null = null) => {
    haptic.tap();
    setActiveSheet(null);
    setEditScope(scope);
    // To-dos have no sheet: they are written on the page.
    if (card === 'tasks') return setAskTodo((n) => n + 1);
    if (editCard && editCard !== card) setSwitchTo(card);
    else setEditCard(card);
  };
  // "Missing info" on the calendar card (Dec 20 feedback 91): the field's
  // editor opens with the event, once what it edits has loaded.
  const [askedEdit, setAskedEdit] = useState<EditCard | 'delete' | null>(() => takeEventEdit(event.eventId));
  useEffect(() => {
    const take = () => {
      const card = takeEventEdit(event.eventId);
      if (card) setAskedEdit(card);
    };
    take();
    return subscribeEventEdit(take);
  }, [event.eventId]);
  useEffect(() => {
    if (!askedEdit) return;
    if (askedEdit === 'delete') {
      if (!canManage || !onDelete) return;
      setAskedEdit(null);
      return void askDelete();
    }
    if (editKind && !EDIT_CARDS[editKind].includes(askedEdit)) {
      setAskedEdit(null);
      return;
    }
    // Waits for the role and, for lineup and fee, the lineup (no editor for who can't edit).
    if (!canEditOverview || ((askedEdit === 'lineup' || askedEdit === 'fee') && !lineupReady)) return;
    setAskedEdit(null);
    if (askedEdit === 'tasks') return setAskTodo((n) => n + 1);
    // Another editor open: it asks about what was typed first.
    if (editCard && editCard !== askedEdit) setSwitchTo(askedEdit);
    else setEditCard(askedEdit);
  }, [askedEdit, canEditOverview, editKind, lineupReady, editCard]);
  const onEditSwitch = useCallback(
    (go: boolean) => {
      if (go && switchTo) setEditCard(switchTo);
      setSwitchTo(null);
    },
    [switchTo],
  );

  // Lineup, to-dos and setlist reload as soon as someone changes them.
  const [setlistReloadKey, setSetlistReloadKey] = useState(0);
  // Try again after a failed load: shows it is loading (233 review, item 10;
  // a live reload keeps the songs on screen instead).
  const retrySetlist = () => {
    setSetlistLoading(true);
    setSetlistReloadKey((k) => k + 1);
  };
  useEventLiveRefresh({
    eventId: event.eventId,
    setlistId: event.setlistId,
    disabled: isPersonalGig,
    onMembers: reloadMembers,
    onTasks: reloadTasks,
    onSetlist: () => setSetlistReloadKey((k) => k + 1),
  });
  // Confirmed, back to possible, another day or hour: the server writes the answers again with that save (258, 350).
  const answersFor = [event.status, event.date, event.time].join();
  const answersRead = useRef({ id: event.eventId, of: answersFor });
  useEffect(() => {
    const was = answersRead.current;
    answersRead.current = { id: event.eventId, of: answersFor };
    if (was.id === event.eventId && was.of !== answersFor) void reloadMembers();
  }, [event.eventId, answersFor, reloadMembers]);
  // The signal is back while the songs on screen are the saved ones, or none could be read: ask the server again
  // (Live kept saying "Offline · content from 1:54 PM" with the band connected, Dec 25).
  const savedSongsShown = useRef(false);
  savedSongsShown.current = !!songsFromPack || setlistError;
  useEffect(() => {
    if (online && savedSongsShown.current) setSetlistReloadKey((k) => k + 1);
  }, [online]);
  // Reordered in Stage mode (opened from here): show the new order at once.
  useEffect(() => {
    if (!event.setlistId) return;
    const onSaved = (e: Event) => {
      if ((e as CustomEvent<{ setlistId?: string }>).detail?.setlistId === event.setlistId) setSetlistReloadKey((k) => k + 1);
    };
    window.addEventListener(SETLIST_ORDER_SAVED, onSaved);
    return () => window.removeEventListener(SETLIST_ORDER_SAVED, onSaved);
  }, [event.setlistId]);

  // Its setlist changed here with no signal: read again once that is sent (or refused).
  const setlistWaits = useRef(false);
  const onEventUpdatedRef = useRef(onEventUpdated);
  onEventUpdatedRef.current = onEventUpdated;
  useEffect(() => {
    if (!event.eventId || isPersonalGig) return;
    let alive = true;
    const off = subscribeToSyncQueue(() => {
      void waitingGigSetlist(event.eventId, event.setlistId).then((waits) => {
        if (!alive) return;
        if (setlistWaits.current && !waits) {
          if (event.setlistId) setSetlistReloadKey((k) => k + 1);
          else onEventUpdatedRef.current?.();
        }
        setlistWaits.current = !!waits;
      });
    });
    return () => {
      alive = false;
      off();
    };
  }, [event.eventId, event.setlistId, isPersonalGig]);

  // Its order changed in Live with no signal: the page has it once Live is closed, and is read again if it is let go.
  const liveOrderWaits = useRef(false);
  useEffect(() => {
    if (!event.setlistId || isPersonalGig) return;
    const check = () => {
      const order = waitingLiveOrder(currentUserId, event.setlistId);
      if (order) {
        liveOrderWaits.current = true;
        // Live holds it itself while it is open.
        if (!isStageOpen) setSetlistSongs((songs) => withWaitingOrder(songs, order));
      } else if (liveOrderWaits.current) {
        liveOrderWaits.current = false;
        setSetlistReloadKey((k) => k + 1);
      }
    };
    check();
    window.addEventListener(LIVE_OUTBOX_EVENT, check);
    return () => window.removeEventListener(LIVE_OUTBOX_EVENT, check);
  }, [event.setlistId, isPersonalGig, currentUserId, isStageOpen]);

  // Taken off the gig while Live is open ("Remove setlist" elsewhere): Live keeps its songs until it is closed.
  const lastSetlist = useRef(event.setlistId);
  if (!isStageOpen || event.setlistId) lastSetlist.current = event.setlistId;
  const shownSetlistId = lastSetlist.current;
  // Fetch setlist songs
  useEffect(() => {
    const waiting = async (songs: LiveSong[]) => {
      const edited = await waitingGigSetlist(event.eventId, shownSetlistId);
      const shown = edited ? withWaitingSongs(songs, edited) : withWaitingOrder(songs, waitingLiveOrder(currentUserId, shownSetlistId));
      return withKeptSongs(shown, currentUserId, event.band_id);
    };
    let cancelled = false;
    if (!shownSetlistId || isPersonalGig) {
      setSetlistSongs([]);
      setSetlistError(false);
      // Its first setlist, made with no signal: on this device until it is sent.
      if (!isPersonalGig) void waiting([]).then((songs) => { if (!cancelled && songs.length > 0) setSetlistSongs(songs); });
      return () => {
        cancelled = true;
      };
    }
    // A live reload keeps the songs on screen while it fetches.
    if (setlistReloadKey === 0) setSetlistLoading(true);
    const fetchSetlist = async () => {
      const setlistId = shownSetlistId!;
      // The live pack kept on the device comes first (Codex review 12-13
      // A12): at a venue the connection often hangs instead of failing, and
      // Stage mode must have the songs (and Bluetooth sync) at once. The
      // server's answer replaces them when it comes; a failure keeps them.
      // No pack (this gig was never opened with a signal): the setlist as the band's repertoire
      // kept on this phone has it, with its lyrics and chords (offline study, Dec 24). So does one read after the pack.
      const readSaved = async (): Promise<{ songs: LiveSong[]; savedAt: string } | null> => {
        try {
          const pack =
            (await readPack(currentUserId, event.band_id, event.eventId)) ?? (await readPackBySetlist(currentUserId, setlistId));
          return await savedLiveSongs(pack, currentUserId, event.band_id ?? '', setlistId, t('Unknown Song'));
        } catch {
          return null;
        }
      };
      let shownFromPack = false;
      // The network answered (rows or an error): the pack no longer shows over it.
      let answered = false;
      const showSaved = async () => {
        const pack = await readSaved();
        const songs = pack ? await waiting(pack.songs) : [];
        // An empty saved setlist waits for the network (no empty flash).
        if (cancelled || !pack || !songs.length || answered) return;
        shownFromPack = true;
        setSetlistSongs(songs);
        setSetlistError(false);
        setSongsFromPack(pack.savedAt);
        setSetlistLoading(false);
      };
      // No answer from the network: the pack if there is one, else empty.
      const fromPack = async () => {
        if (shownFromPack) return;
        const pack = await readSaved();
        const songs = await waiting(pack?.songs ?? []);
        if (cancelled) return;
        setSetlistSongs(songs);
        setSetlistError(!pack);
        setSongsFromPack(pack ? pack.savedAt : null);
      };
      // A live reload already has songs on screen: no need to flash the pack.
      if (setlistReloadKey === 0) void showSaved();
      try {
        const { rows, error } = await fetchSetlistRows(setlistId);
        answered = true;
        if (cancelled) return;
        if (error || !rows) {
          await fromPack();
          return;
        }
        setSetlistError(false);
        setSongsFromPack(null);
        // An empty or failed query clears the list instead of keeping the
        // songs of the setlist shown before.
        const songs = await waiting(withSetMarks(rows.map((r: any) => songFromRow(r, t('Unknown Song')))));
        if (cancelled) return;
        setSetlistSongs(songs);
        if (currentUserId && event.band_id && event.eventId) {
          // Songs at once; my notes and files, band notes, the key at most
          // every few minutes. Switched off (live_pack): tidied, nothing new
          // downloaded, the pack stays partial (never "Offline ready").
          void packOpenedEvent({
            userId: currentUserId,
            event: packRow,
            occurrenceDate: occurrenceDate(event.date) ?? undefined,
            songs,
            livePackOn: isFlagOn('live_pack'),
            fullDue: songs.length > 0 && fullPackDue(event.eventId),
            allowFiles: packAllowed(readChoice(currentUserId), event.eventId),
          }).catch(() => undefined);
        }
      } catch {
        answered = true;
        if (cancelled) return;
        await fromPack();
      } finally {
        if (!cancelled) setSetlistLoading(false);
      }
    };
    fetchSetlist();
    return () => {
      cancelled = true;
    };
    // packRow follows the event; the setlist reloads on its own keys.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shownSetlistId, isPersonalGig, t, setlistReloadKey, currentUserId]);

  // Times of this gig on its day; `time` is a 19:00 default when none was set.
  const gigTimes = useMemo(
    () => ({ date: event.date, start: event.timeSet === false ? undefined : event.time, end: event.endTime, band: event.band_id }),
    [event.date, event.timeSet, event.time, event.endTime, event.band_id],
  );
  // Another date of it, or new times, while Live is open.
  useEffect(() => {
    if (!isStageOpen || !event.eventId) return;
    placeMoved({ eventId: event.eventId, date: occurrenceDate(event.date) ?? undefined, start: gigTimes.start, end: gigTimes.end });
  }, [isStageOpen, event.eventId, event.date, gigTimes.start, gigTimes.end]);
  // Past once its day is over, or once a show that runs past midnight ends, here and on the band's clock.
  const isPast = isGigOver(gigTimes);
  // First review L2: the delete question says who is told, and the server decides
  // "past" on the band's clock (290). Read when it is asked; unread: this device's.
  const [bandZone, setBandZone] = useState<{ bandId: string; zone: string | null } | null>(null);
  useEffect(() => {
    const bandId = event.band_id;
    if (ask !== 'delete' || !bandId) return;
    let current = true;
    void supabase.from('bands').select('time_zone').eq('id', bandId).maybeSingle().then(({ data, error }) => {
      if (current && !error) setBandZone({ bandId, zone: (data as { time_zone?: string | null } | null)?.time_zone ?? null });
    });
    return () => {
      current = false;
    };
  }, [ask, event.band_id]);
  const isPastForBand = bandZone && bandZone.bandId === event.band_id ? isGigOver({ ...gigTimes, band: null }, wallClockIn(bandZone.zone)) : isPast;

  // "Share this gig" (226): a band's confirmed gig still to come. Admins
  // always; members once an admin made it public, so their link is read on
  // opening the gig and an admin's only when they open Share.
  const [shareOpen, setShareOpen] = useState(false);
  const shareableGig = isShareableGig({ status: event.status, eventType: event.eventType, bandId: event.band_id, eventId: event.eventId, isPast });
  const publicGig = usePublicGig(event.eventId, shareableGig && (!isAdmin || shareOpen));
  const canShare = shareableGig && canShareGig({ isAdmin }, publicGig.read?.state === 'ready' ? publicGig.read.link : null);
  const shareSource = useMemo(
    () => publicGigSource(event, (bands ?? []).find((b) => b.id === event.band_id)?.name),
    [event, bands],
  );

  // Status bar icons follow the hero colour while the hero sits under the bar
  // (white on rehearsal blue / personal pink / past), then the theme default.
  const heroFg = isPast
    ? 'var(--accent-past-fg)'
    : isPersonalGig
      ? 'var(--accent-personal-fg)'
      : THEME[eventType].accentFg;
  const heroRef = React.useRef<HTMLElement>(null);
  const scrimRef = React.useRef<HTMLDivElement>(null);
  const [heroUnderBar, setHeroUnderBar] = useState(true);
  // The hero's top bar (Back, stage mode, options) scrolled away: it stays
  // pinned at the top instead, like Rider & stage's, so Back is always in
  // reach (coming back from Rider & stage lands mid-page).
  const [topBarPinned, setTopBarPinned] = useState(false);
  /** Its name has gone under that bar: the bar says it. */
  const [nameUnderBar, setNameUnderBar] = useState(false);
  /** Words of the hero are passing under the bar, of the same color: over how many px they fade, instead of being cut. */
  const [heroFade, setHeroFade] = useState(0);
  /** The name in that bar: its last size first. */
  const [barLast, ...barSizes] = useBarSizes([13, 18, 16, 14]);
  // Phones: the pinned bar's jump row (Overview · Setlist · Rider & stage ·
  // Money) scrolls to these sections and follows the one on screen.
  const jumpRefs = React.useRef<Partial<Record<JumpKey, HTMLElement | null>>>({});
  const pinnedRef = React.useRef<HTMLDivElement>(null);
  const [jumpAt, setJumpAt] = useState<JumpKey>('overview');
  // A tapped chip stays lit while its own scroll heads to the section and once
  // it's there: a section the page can't bring up to the bar (the last ones)
  // would otherwise light the one above it. The first scroll that moves away
  // from where the jump was going (a finger, the wheel, the scrollbar, keys, a
  // focused field) lets the row follow the page again, and so does the section
  // going away (role or event change). When the page comes to rest short of
  // where the jump was going (the jump was interrupted, or the page moved under
  // it), the row follows the page too.
  const jumpLockRef = React.useRef<{ key: JumpKey; target: number; gap: number } | null>(null);
  const jumpRestTimer = React.useRef<number | undefined>(undefined);
  // A lock the rest check let go while the page was short of the target. A slow phone
  // can pause a smooth scroll for longer than the check (no frame, no scroll event):
  // if the page then carries on toward the target, the chip takes the lock back
  // (12-16: RIDER & STAGE tapped, the page stopped on it and SETLIST was lit).
  const jumpRestedRef = React.useRef<{ key: JumpKey; target: number; gap: number; at: number } | null>(null);
  useEffect(() => () => window.clearTimeout(jumpRestTimer.current), []);
  const handleScrollRef = React.useRef<() => void>(() => {});
  // Checks the lock once the page has rested (armed by every scroll on the jump's way, 400 ms;
  // by the tap itself, 1 s: a slow device can take a while to start the smooth scroll).
  const armJumpRest = React.useCallback((scroller: HTMLElement, wait = 400) => {
    const lock = jumpLockRef.current;
    window.clearTimeout(jumpRestTimer.current);
    jumpRestTimer.current = window.setTimeout(() => {
      if (!lock || jumpLockRef.current !== lock) return;
      const gap = Math.abs(scroller.scrollTop - lock.target);
      if (gap <= 2) return;
      jumpLockRef.current = null;
      jumpRestedRef.current = { key: lock.key, target: lock.target, gap, at: Date.now() };
      handleScrollRef.current();
    }, wait);
  }, []);
  const handleScroll = React.useCallback(() => {
    const bottom = heroRef.current?.getBoundingClientRect().bottom ?? 0;
    const barHeight = scrimRef.current?.offsetHeight || 24;
    setHeroUnderBar(bottom > barHeight);
    const scroller = heroRef.current?.parentElement;
    setTopBarPinned((scroller?.scrollTop ?? 0) > 2);
    const barEnd = pinnedRef.current?.getBoundingClientRect().bottom ?? 0;
    const name = heroRef.current?.querySelector('h1')?.getBoundingClientRect();
    setNameUnderBar(!!pinnedRef.current && !!name && name.bottom <= barEnd);
    // The sheet stands 32 px over the hero's end: never a shade of the bar over it.
    setHeroFade(pinnedRef.current ? Math.round(Math.min(16, Math.max(0, bottom - 32 - barEnd))) : 0);
    if (scroller) {
      const lock = jumpLockRef.current;
      if (lock) {
        const gap = Math.abs(scroller.scrollTop - lock.target);
        const stillThere = lock.key === 'overview' || !!jumpRefs.current[lock.key];
        if (stillThere && gap <= lock.gap + 2) {
          lock.gap = Math.min(lock.gap, gap);
          setJumpAt(lock.key);
          armJumpRest(scroller);
          return;
        }
        jumpLockRef.current = null;
      }
      // Still heading for the target a moment after the rest check gave up: take the lock back.
      const rested = jumpLockRef.current ? null : jumpRestedRef.current;
      if (rested) {
        const gap = Math.abs(scroller.scrollTop - rested.target);
        const stillThere = rested.key === 'overview' || !!jumpRefs.current[rested.key];
        if (stillThere && gap < rested.gap - 2 && Date.now() - rested.at < 2000) {
          jumpRestedRef.current = null;
          jumpLockRef.current = { key: rested.key, target: rested.target, gap };
          setJumpAt(rested.key);
          armJumpRest(scroller);
          return;
        }
        if (gap > rested.gap + 2 || Date.now() - rested.at >= 2000) jumpRestedRef.current = null;
      }
      // The section on screen: the last one whose top is above a line 40% down the
      // visible area (not just under the bar: with Rider & stage's short card going
      // off the top and SETLIST filling the screen, RIDER stayed lit, 12-14). At the
      // bottom of the page, the last section in view: Setlist, the last one, can
      // never bring its top up to the line.
      const box = scroller.getBoundingClientRect();
      const bar = pinnedRef.current?.offsetHeight ?? 0;
      const line = box.top + bar + (scroller.clientHeight - bar) * 0.4;
      // (A page too short to scroll is at its top, not its bottom.)
      const atBottom = scroller.scrollTop > 2 && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2;
      let at: JumpKey = 'overview';
      let best = -Infinity;
      for (const [key, el] of Object.entries(jumpRefs.current) as [JumpKey, HTMLElement | null][]) {
        const top = el?.getBoundingClientRect().top;
        if (top != null && (top <= line || (atBottom && top < box.bottom)) && top > best) {
          best = top;
          at = key;
        }
      }
      setJumpAt(at);
    }
  }, [armJumpRest]);
  handleScrollRef.current = handleScroll;
  // The bar has just come: what is under it is known only now, and the page may not scroll again.
  React.useLayoutEffect(() => {
    if (topBarPinned) handleScrollRef.current();
  }, [topBarPinned]);
  // A locked chip whose section went away (role or event change): follow the page now.
  useEffect(() => {
    const lock = jumpLockRef.current;
    if (lock && lock.key !== 'overview' && !jumpRefs.current[lock.key]) {
      jumpLockRef.current = null;
      handleScroll();
    }
  });
  /** A rehearsal's "Change" pressed: its two answers are at the top of the page. */
  const [changingAnswer, setChangingAnswer] = useState(false);
  const changeAnswerRef = React.useRef<HTMLButtonElement>(null);
  const answerChanged = () => {
    setChangingAnswer(false);
    changeAnswerRef.current?.focus({ preventScroll: true });
  };
  /** "See what's open" pressed: the readiness list opens in its place. */
  const [openListAsked, setOpenListAsked] = useState(0);
  /** A rehearsal's Notes and To-dos, further down the page: its tiles go there. */
  const belowRefs = React.useRef<{ notes?: HTMLElement | null; todos?: HTMLElement | null; open?: HTMLElement | null }>({});
  const goBelow = (key: 'notes' | 'todos' | 'open') => {
    const el = belowRefs.current[key];
    const scroller = heroRef.current?.parentElement;
    if (!el || !scroller) return;
    const top = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - Math.max(PINNED_BAR_ROOM + Math.max(insetPx('--safe-top'), 44), (pinnedRef.current?.offsetHeight ?? 0) + 8);
    scroller.scrollTo?.({ top: Math.max(0, top), behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  /** Its list on the page: the page goes to it, and a screen reader with it. */
  const openListShown = (el: HTMLElement | null) => {
    belowRefs.current.open = el;
    goBelow('open');
    el?.querySelector<HTMLElement>(tab ? '[data-state="to-do"] button' : 'button')?.focus({ preventScroll: true });
    // Said once: opening its tab again must not take the page there.
    setOpenListAsked(0);
  };
  const jumpTo = (key: JumpKey) => {
    const scroller = heroRef.current?.parentElement;
    if (!scroller) return;
    haptic.tap();
    const behavior: ScrollBehavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    const el = key === 'overview' ? null : jumpRefs.current[key];
    if (key !== 'overview' && !el) return;
    const top = el
      ? el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - (pinnedRef.current?.offsetHeight ?? 0) - 8
      : 0;
    // Where the scroll will really stop: a late section can't come up past the page's end.
    const target = Math.min(Math.max(0, top), Math.max(0, scroller.scrollHeight - scroller.clientHeight));
    jumpLockRef.current = { key, target, gap: Math.abs(scroller.scrollTop - target) };
    jumpRestedRef.current = null;
    setJumpAt(key);
    scroller.scrollTo?.({ top: Math.max(0, top), behavior });
    // A jump cancelled before its first scroll event can't hold the chip either.
    armJumpRest(scroller, 1000);
  };
  useEffect(() => {
    if (!heroUnderBar) return;
    return setStatusBarTone(toneForForeground(heroFg));
  }, [heroUnderBar, heroFg]);

  // Only real event_members rows: no invented "Member N" rows or even splits.
  // My yes given on this page counts at once (it stays open on it, case 77), on the lineup it was given
  // over: read again (the server's live update), the lineup stands. Not one waiting for the signal.
  const [saidYesOver, setSaidYesOver] = useState<ResolvedMember[] | null>(null);
  const myYesCounts = !!dbMembers && saidYesOver === dbMembers && userResponse === 'accepted' && !rsvpWaiting && !!currentUserId;
  const isBandGig = !isRehearsal && !isPersonalGig && !!event.band_id;
  // D-15: the booked subs count in the band fund after the gig too, when the payouts happen.
  const canSeeSubs = isAdmin && isBandGig;
  const nightShown = occurrenceDate(event.date);
  const cantThen = (lineupNights ?? []).filter((m) => cantOn(m, nightShown)).map((m) => m.userId).join();
  // The lineup for all its dates; `resolvedMembers` is it on the night this page is open on.
  const allDates: ResolvedMember[] = useMemo(
    () => withCovers(
      myYesCounts ? (dbMembers || []).map((m) => (m.userId === currentUserId ? { ...m, status: 'confirmed' as const } : m)) : dbMembers || [],
      canSeeSubs ? coveredByDeputies(deputyRequests) : bandCovers,
    ),
    [dbMembers, myYesCounts, currentUserId, canSeeSubs, deputyRequests, bandCovers],
  );
  const resolvedMembers: ResolvedMember[] = useMemo(
    () => cantThatNight(cantThen ? cantThen.split(',') : [], nightShown, allDates),
    [cantThen, nightShown, allDates],
  );
  // A possible gig (admins): one list, each person's word is their answer about the date.
  const dateAnswers = useDateHoldAnswersRead(event.eventId, isQuote && isAdmin);
  const dateRows: DateLineupRow[] = useMemo(
    () => (isQuote && isAdmin ? dateLineup(resolvedMembers, dateAnswers.rows, currentUserId) : resolvedMembers),
    [isQuote, isAdmin, resolvedMembers, dateAnswers.rows, currentUserId],
  );
  const dateCount = (s: ResolvedMember['status']) => dateRows.filter((m) => !m.unread && !m.leftBand && m.status === s).length;
  const dateSays = dateAnswers.rows
    ? [
        dateCount('confirmed') > 0 && t('Free ({count})', { count: dateCount('confirmed') }),
        dateCount('declined') > 0 && t("Can't ({count})", { count: dateCount('declined') }),
        dateCount('pending') > 0 && t('No answer yet ({count})', { count: dateCount('pending') }),
      ].filter((x): x is string => !!x)
    : [];
  // Who hasn't answered is asked again from here (350): the server says who, and how often.
  const remind = useRemind('event', event.eventId, isAdmin && !isPast && !gigCancelled && !isPersonalGig && !!event.band_id && (dateRows.some((m) => m.status === 'pending') || (isQuote && resolvedMembers.length === 0)), dateRows.map((m) => `${m.userId}:${m.status}`).join());
  const saidFree = new Set(remind.waiting?.filter((w) => w.saidFree).map((w) => w.userId));
  /** Under the name: said yes to the date while it was only possible, still to confirm. */
  const rowDetail = (m: DateLineupRow) => (m.offLineup ? t('Not on the lineup') : m.userId && m.status === 'pending' && saidFree.has(m.userId) ? t('Said they’re free on this date') : undefined);
  // A member said no: the admin can ask one of the band's deputies instead.
  const canFindDeputy = isAdmin && !isPast && !gigCancelled && !isRehearsal && !isPersonalGig && !!event.band_id;
  // A change or a delete tells the subs: of a gig, or of a rehearsal they are asked to.
  const canTellSubs = isAdmin && !isPast && !gigCancelled && !isPersonalGig && !!event.band_id;
  // 190: the rehearsals made for this gig, on the gig's page (admins, until it is over).
  // Everyone in the band sees them; a sub's gig is of a band that isn't theirs.
  const showGigRehearsals = !event.subOf && eventType === 'gig' && !isPersonalGig && !!event.band_id && !!event.eventId && !isPast;
  const {
    rehearsals: gigRehearsals,
    loading: gigRehearsalsLoading,
    error: gigRehearsalsError,
    reload: reloadGigRehearsals,
    savedAt: gigRehearsalsSavedAt,
  } = useGigRehearsals(event.eventId, showGigRehearsals, isAdmin);
  const subsShown = React.useRef(false);
  const loadDeputyRequests = React.useCallback(async () => {
    if (!canSeeSubs || !event.eventId) return;
    const { data, error, savedAt } = await keptRead(`gig-subs:${event.eventId}`, event.band_id, () => listDeputyRequests(event.eventId!), () => subsShown.current);
    if (!error) {
      if (!savedAt) subsShown.current = true;
      setDeputyRequests(data);
    }
    // The copy on this device is shown; a notification about a sub waits for the real answer.
    setSubsRead(error || savedAt ? 'failed' : true);
  }, [canSeeSubs, event.eventId, event.band_id]);
  useBackOnline(loadDeputyRequests, subsRead === 'failed');
  // Reload when the lineup opens: answers arrive from the reply page.
  useEffect(() => {
    if (activeSheet === 'lineup' || activeSheet === null) void loadDeputyRequests();
  }, [activeSheet, loadDeputyRequests]);
  const someoneOut = resolvedMembers.some((m) => m.status === 'declined');
  const loadCovers = React.useCallback(async () => {
    if (canSeeSubs) return loadDeputyRequests();
    if (!isBandGig || !event.eventId) return;
    try {
      const { data } = await keptRead(`gig-covers:${event.eventId}`, event.band_id, async () => ({ data: await listCovers(event.eventId!), error: null }));
      setBandCovers(data);
    } catch {
      // What is known stays; read again with the signal, or on the next look.
    }
  }, [canSeeSubs, loadDeputyRequests, isBandGig, event.eventId, event.band_id]);
  useEffect(() => {
    if (someoneOut && !canSeeSubs) void loadCovers();
  }, [someoneOut, canSeeSubs, loadCovers, subNews]);
  // A sub answers on a page of their own: a notice says so, and coming back to the app looks again.
  useEffect(() => {
    if (subNews && canSeeSubs) void loadDeputyRequests();
  }, [subNews, canSeeSubs, loadDeputyRequests]);
  useEffect(() => (someoneOut && isBandGig ? startSafetyNetPoll(loadCovers) : undefined), [someoneOut, isBandGig, loadCovers]);
  const activeMembers = resolvedMembers.filter((m) => m.status !== 'declined');

  // Rider & stage (092/093): upcoming and past band gigs, not quotes or rehearsals.
  const hasRiderStage = eventType === 'gig' && !isPersonalGig && !!event.band_id;
  const stageLineup = useMemo(
    // Who is on stage: a booked sub in the place of who can't.
    () => resolvedMembers.flatMap((m) => {
      const sub = coverOf(m);
      return sub ? [{ name: sub.name, instrument: sub.role || m.role }] : m.status !== 'declined' ? [{ id: m.userId || undefined, name: m.name, instrument: m.role }] : [];
    }),
    [resolvedMembers],
  );
  const riderTimes = useMemo(
    () => ({ loadIn: event.loadInTime, soundcheck: event.soundcheckTime, show: event.timeSet === false ? null : event.time, end: event.endTime }),
    [event.loadInTime, event.soundcheckTime, event.timeSet, event.time, event.endTime],
  );
  const riderStage = useEventStage({
    eventId: event.eventId,
    bandId: event.band_id,
    eventTitle: event.title,
    eventDate: event.date,
    venueName: event.venueName || event.location?.split(',')[0]?.trim(),
    lineup: stageLineup,
    eventCreatedAt: event.createdAt,
    isAdmin,
    disabled: !hasRiderStage,
    units: stageUnitsFor(bands?.find((b) => String(b.id) === String(event.band_id)) ?? selectedBand),
    times: riderTimes,
  });
  const showRiderStage = hasRiderStage && riderStage.available;
  // 307: what the admins said this gig goes without. The section folds only while there is
  // nothing of this gig's in it: no rider, and the stage still as it came from the band's. Not known
  // (no signal): it shows. Not known yet: neither shows, so nothing jumps.
  const notNeeded = notNeededOf(event.notNeeded);
  const riderLeftOut = showRiderStage && notNeeded.includes('rider');
  const riderFolded = riderLeftOut && !!riderStage.stageRead && !!riderStage.riderRead && !riderStage.rider && !riderStage.edited;
  const riderPending = riderLeftOut && !riderStage.settled;
  const riderHidden = riderFolded || riderPending;
  // Show readiness: the gig's contract (contracts are admin-only).
  const [contractTurn, setContractTurn] = useState(0);
  const [contractUnread, setContractUnread] = useState(false);
  const [gigContract, setGigContract] = useState<ReadinessInput['contract']>(undefined);
  useEffect(() => {
    if (!isAdmin || !hasRiderStage || !event.eventId) {
      setGigContract(undefined);
      return;
    }
    let cancelled = false;
    // Signed since? A copy can't tell, and "No contract yet" would start a second one: not known, and read again.
    void eventContractState(event.eventId!).then((r) => {
      if (cancelled) return;
      setContractUnread(!!r.error);
      setGigContract(r.error ? undefined : r.data);
    });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, hasRiderStage, event.eventId, contractTurn]);
  useBackOnline(() => setContractTurn((n) => n + 1), contractUnread);
  const lineupFirstNames = useMemo(
    () => [...new Set(activeMembers.map((m) => m.name.split(/\s+/)[0]).filter(Boolean))],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dbMembers],
  );

  const myResolvedFee = useMemo(() => {
    if (memberFee != null) return memberFee;
    if (currentUserId && dbMembers) {
      const me = dbMembers.find((m) => m.userId === currentUserId);
      if (me?.fee != null && !me.feeNotRead) return me.fee;
    }
    return undefined;
  }, [memberFee, currentUserId, dbMembers]);

  // Personal gig: a band gig / rehearsal on the same date.
  const bandConflict = useMemo(
    () => (isPersonalGig && !isPast ? findBandConflict(event, allEvents) : null),
    [isPersonalGig, isPast, event, allEvents],
  );

  // Stage mode is offered for upcoming band gigs and promoted (filled) on gig
  // day. Upcoming band rehearsals open the same live screen as "Live",
  // without the gig's run of show (src/lib/liveMode.ts).
  // A date deleted from its series, opened from the "Rehearsal cancelled"
  // push: shown as cancelled, with no RSVP or calendar (Claude #297 r5 minor 6).
  const cancelledDate = isRehearsal && !!event.is_recurring && isSkippedOccurrence(event, event.date);
  // Over by the clock, but the night may not be: Live stays for who had it, and the header doesn't say past.
  // Money, lists and the steps of after go by isPast as before.
  const late = isPast && runsLate(gigTimes);
  const stageKind = gigCancelled || cancelledDate ? null : liveKind({ eventType, isPast: isPast && !late, isPersonalGig });
  const canStage = stageKind !== null;
  const isRehearsalLive = stageKind === 'rehearsal';
  // The same screen has the name of what the band does there: Live in front of people, Rehearse on its own.
  const stageName = isRehearsalLive ? t('Rehearse') : t('Live');
  const openStageLabel = isRehearsalLive ? t('Rehearse') : t('Open Live');
  // The stage manager of this event (plans L4, 219): the member an admin
  // named leads its Live like an admin (the Regia, the band's screens), here
  // only. Saving to the setlist or the band's settings stays the admins'.
  const stageManagerId = event.stageManagerUserId ?? null;
  const iAmStageManager = !isPersonalGig && isStageManager(currentUserId, stageManagerId);
  const canLead = isAdmin || iAmStageManager;

  // Live Stage mode: the admin's song steps and new order reach every
  // member with Stage mode open (private channel, migration 085).
  // Rehearsal session (plan A1b, 131): Live mode's timer and the saved
  // summary, one per occurrence. Flag `rehearsal_sessions` (flags.ts).
  const sessionsOn = useBandFlag(event.band_id, 'rehearsal_sessions');
  // Live v2 (plan L1…): follow with peek and the new engine, band flag `live_v2` (off by default).
  const liveV2 = useLiveV2(event.band_id);
  const sessionBridge = useRef<StageSessionBridge>({});
  const regiaBridge = useRef<StageRegiaBridge>({});
  // Follow the tempo and the count-in read the checked line timing and the length in seconds.
  // A song's digital score comes with it, with the player's own part (320).
  const scores = useSongScores(event.band_id, useMemo(() => setlistSongs.map((s) => s.songId), [setlistSongs]));
  const scoredSongs = useMemo(() => setlistSongs.map((s) => withScore(s, scores)), [setlistSongs, scores]);
  const stageSongs = useMemo(() => setlistSongs.map((s) => withScore(stageSongOf(s), scores)), [setlistSongs, scores]);
  // Live closed (or the app) and opened again tonight: on the song where it was. By date too: a
  // weekly rehearsal's nights share the event.
  const liveResume = useMemo(
    () => (event.eventId ? { id: `${event.eventId}:${event.date}`, start: startOf(event.date, event.timeSet === false ? undefined : event.time) } : undefined),
    [event.eventId, event.date, event.timeSet, event.time],
  );
  /** The band is on a song removed before this phone opened the gig: read from the repertoire, in the key it had here. */
  const readRemoved = useCallback(
    async (row: { id: string; songId: string; key?: string; setNumber?: number }) => {
      const { data } = await getSong(row.songId);
      if (!data) return null;
      return withScore(stageSongOf(songFromRow({ id: row.id, song_id: row.songId, set_number: row.setNumber, key: row.key, song: data }, t('Unknown Song'))), scores);
    },
    [scores, t],
  );
  const stageLive = useStageLive({
    eventId: isPersonalGig ? undefined : event.eventId,
    setlistId: shownSetlistId,
    songs: stageSongs,
    open: isStageOpen,
    isLeader: canLead,
    canEdit: isAdmin,
    session: sessionBridge,
    regia: regiaBridge,
    v2: liveV2,
    resume: liveResume,
    readRemoved,
    unread: setlistError,
  });
  // Stage manager mode: a device wired to the mixer (an admin's, or the
  // member's named for this event) plays the songs' audio; Play moves the
  // whole band to that song (useStageRegia).
  const regiaName = useMemo(() => {
    const me = currentUserId ? (dbMembers ?? []).find((m) => m.userId === currentUserId) : undefined;
    return me?.name?.trim().split(/\s+/)[0] ?? null;
  }, [currentUserId, dbMembers]);
  // Live v2: the file starts where the shared playhead says (count-in, then bar 1 on the downbeat).
  const regiaCue = useRegiaCue(liveV2, stageLive.playhead, stageLive.songs, stageLive.countIn?.state);
  const stageRegia = useStageRegia({
    cue: regiaCue,
    eventId: isPersonalGig ? undefined : event.eventId,
    bandId: isPersonalGig ? undefined : event.band_id,
    setlistId: shownSetlistId,
    open: isStageOpen,
    isAdmin: canLead,
    myName: regiaName,
    clientId: stageLive.clientId,
    send: stageLive.sendRegia,
    bridge: regiaBridge,
    songs: stageLive.songs,
    savedSongs: stageLive.savedSongs,
    pendingOrder: stageLive.pendingOrder,
    clearPendingOrder: stageLive.dropPendingOrder,
    rebasePendingOrder: stageLive.rebasePendingOrder,
    holdOrderSaves: stageLive.holdOrderSaves,
    currentId: stageLive.currentId,
    skipped: stageLive.skipped,
    select: stageLive.select,
    jumpTo: stageLive.jumpTo,
    // On standby (another admin leads) Play asks for the lead first (Codex audit 12-17, 03 #1).
    leads: stageLive.isLeader,
    putBack: stageLive.putBack,
    rowHere: stageLive.rowHere,
  });
  /** The band's click, count or Play, or the stage manager's audio, run from this device: leaving Live stops them. */
  const liveRuns =
    (stageRegia.on && stageRegia.status === 'playing') ||
    (stageLive.isLeader && ((!!stageLive.click?.mine && !!stageLive.click.state?.on) || (!!stageLive.countIn?.mine && !!stageLive.countIn.state?.on) || (!!stageLive.playhead?.mine && !!stageLive.playhead.state?.on)));
  const liveSong = stageLive.songs[stageLive.index];
  // The floor wedge's Count in (the countdown itself is Stage mode's).
  // Its Count-in options: Stage mode's setlist row, where they are, is under the wedge.
  const [wedgeCountSheet, setWedgeCountSheet] = useState(false);
  const trackPlays = (stageRegia.on && stageRegia.status === 'playing') || !!stageRegia.nowPlaying?.state.playing;
  // What the app does by itself waits while the band plays (askTonight).
  useBandPlays(isStageOpen ? playsUntil({ track: trackPlays, count: stageLive.countIn, playhead: stageLive.playhead, seconds: parseDurationText(stageLive.songs.find((s) => s.id === stageLive.playhead.state?.songId)?.duration ?? '') }) : 0);
  const wedgeCount = useCountInUi({
    countIn: stageLive.countIn,
    click: stageLive.click,
    playhead: stageLive.playhead,
    song: liveSong,
    isLeader: stageLive.isLeader,
    regiaPlaying: trackPlays,
    regiaOn: stageRegia.anywhere,
    v2: liveV2,
  });
  const wedgeCountStop = wedgeCount.counting && wedgeCount.mine;
  // Audio on this device: the setlist's song files ahead of time, for every
  // member (partner, 12-11). For whoever can be the stage manager (the
  // admins, and the member named for this event) Stage mode plays them with no
  // internet, and they come down on their own in the days before a confirmed
  // gig or a rehearsal (the phone app).
  const offlineAudio =
    !isPersonalGig && !isQuote && !isPast && !setlistLoading && setlistSongs.some((s) => !!s.audio) ? (
      <OfflineAudioCard
        songs={setlistSongs}
        bandId={isPersonalGig ? undefined : event.band_id}
        rehearsal={isRehearsal}
        personal={!canLead}
        userId={currentUserId}
        auto={
          canLead &&
          Capacitor.isNativePlatform() &&
          audioAutoFor({ status: event.status, eventType: isRehearsal ? 'rehearsal' : undefined }) &&
          inPrefetchWindow(event.date, localToday())
        }
      />
    ) : null;
  // Names for the tasks' "who does it" (235): the band, then the lineup (subs too).
  const taskPeople = useMemo(() => {
    const roster = (bands ?? []).find((b) => b.id === event.band_id) ?? (selectedBand?.id === event.band_id ? selectedBand : undefined);
    return mergeTaskPeople(
      bandTaskPeople(roster?.members, t('Member')),
      resolvedMembers.filter((m) => m.userId).map((m) => ({ id: m.userId as string, name: m.name })),
    );
  }, [bands, selectedBand, event.band_id, resolvedMembers, t]);
  // Who runs playback: admins name a member (or keep it to themselves); the member named is told.
  const stageChoices = useMemo(() => {
    const roster = (bands ?? []).find((b) => b.id === event.band_id) ?? (selectedBand?.id === event.band_id ? selectedBand : undefined);
    return stageManagerChoices(
      (roster?.members ?? []).map((m) => ({
        userId: m.user_id,
        name: personName(m.profile ?? {}, '') || m.stage_name || t('Member'),
        isAdmin: m.role === 'admin',
        active: m.is_active !== false,
      })),
      stageManagerId,
    );
  }, [bands, selectedBand, event.band_id, stageManagerId, t]);
  const assignStageManager = useCallback(
    async (userId: string | null) => {
      if (!event.eventId) return { error: new Error('no event') };
      const res = await setEventStageManager(event.eventId, userId);
      if (!res.error) {
        setPatched((prev) => ({ ...prev, stageManagerUserId: userId ?? undefined }));
        onEventUpdated?.();
      }
      return res;
    },
    [event.eventId, onEventUpdated],
  );
  // A night of a residency (250): the way to every night, edits and money.
  const residencyRow =
    event.seriesId && onOpenResidency ? (
      <button
        type="button"
        data-testid="event-residency-row"
        onClick={() => onOpenResidency(event.seriesId!)}
        className="w-full min-h-[48px] flex items-center gap-3 rounded-[20px] bg-card text-card-foreground px-4 py-3 text-left active:scale-[0.99] transition-transform"
      >
        <Repeat className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="flex-1 min-w-0 bw-label-md truncate">{t('Part of a residency: see every night')}</span>
        <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
      </button>
    ) : null;
  const stageManagerRow =
    canStage && !isPersonalGig && !isQuote && !isPast && !!event.eventId && !!event.band_id && (isAdmin || iAmStageManager) ? (
      <StageManagerRow canAssign={isAdmin} mine={iAmStageManager} current={stageManagerId} choices={stageChoices} online={online} onAssign={assignStageManager} />
    ) : null;
  // Live-ready songs (§4): how many songs Live can't follow well yet, and which (fixes for admins, D5).
  const liveReadiness =
    liveV2 && !isPersonalGig && !isQuote && !isPast && !setlistLoading && setlistSongs.length > 0 ? <SetlistReadinessRow songs={inPlay(scoredSongs)} isAdmin={isAdmin} onOpen={
          onOpenSong
            ? (s, key) => {
                // Setlist changes not saved: asked first, like Back.
                const { songId } = s;
                if (songId) guardUnsaved(() => onOpenSong({ id: songId, step: LIVE_STEP_OF_CHECK[key] }));
              }
            : undefined
        } /> : null;
  // A series: the night a day belongs to. One that doesn't repeat has only its own.
  const nightFrom = event.is_recurring
    ? (day: string) => nextDayOf({ event_date: occurrenceDate(event.seriesDate || event.date), is_recurring: true, recurrence_rule: event.recurrence_rule }, day)
    : undefined;
  // Live mode with no signal (plan §3.4): this event's pack on the device.
  const packable =
    !isPersonalGig && !isQuote && !isPast && !!event.setlistId && !!event.band_id && !setlistLoading && setlistSongs.length > 0;
  const offlineReady = packable ? (
    <>
      <OfflineReadyRow
        pack={livePack}
        userId={currentUserId}
        event={packRow}
        occurrenceDate={occurrenceDate(event.date) ?? undefined}
        online={online}
        onAsk={() => setPackSheetOpen(true)}
        pending={packPending}
      />
      {isAdmin && !!event.eventId && <OfflineMembersRow eventId={event.eventId} eventDate={occurrenceDate(event.date) /* the night this page is on, as the server's window reads it (#247, 339) */} nightFrom={nightFrom} members={resolvedMembers} online={online} currentUserId={currentUserId} selfReady={isPackReady(livePack)} />}
    </>
  ) : (
    // No pack for this one: its changes waiting or not saved still show here (nothing when there are none).
    <WaitingChangesTag userId={currentUserId} className="self-start" />
  );
  const rehearsalSession = useRehearsalSession({
    enabled: sessionsOn && isRehearsal && !isPersonalGig && !!event.band_id,
    bandId: event.band_id,
    eventId: event.eventId,
    date: occurrenceDate(event.date),
    open: isStageOpen,
    isLeader: isAdmin,
    currentSong: liveSong?.songId ? { id: liveSong.songId, title: liveSong.title } : null,
    total: inSetCount(stageLive.songs),
    connected: stageLive.connected,
    send: stageLive.sendSession,
    bridge: sessionBridge,
  });
  // Rehearsal notes (plan A2, 132): Mark in Live mode, write later; the
  // rehearsal's page lists them. Flag `rehearsal_notes` (flags.ts).
  const notesOn = useBandFlag(event.band_id, 'rehearsal_notes');
  const nightTook = occurrenceDate((everyNight ?? allEvents)?.find((e) => e.eventId === event.eventId)?.movedFrom || event.movedFrom || '');
  const rehearsalNotes = useRehearsalNotes({
    enabled: notesOn && isRehearsal && !isPersonalGig && !!event.band_id,
    bandId: event.band_id ?? undefined,
    eventId: event.eventId,
    date: occurrenceDate(event.date),
    userId: currentUserId,
    isAdmin,
    // A night on its own: all its notes are of this one rehearsal, also those written while it was on
    // another day, and so are the series' notes of the date it took the place of (F8).
    ...(isRehearsal && !event.is_recurring && event.parentEventId
      ? { wholeEvent: true, also: nightTook ? { eventId: event.parentEventId, date: nightTook } : undefined }
      : {}),
  });
  const noteSongs = useMemo(() => setlistSongs.map((s) => ({ songId: s.songId, title: s.title, lyrics: s.lyrics })), [setlistSongs]);
  const noteMembers = useMemo(
    () => resolvedMembers.filter((m) => !!m.userId && m.status !== 'declined').map((m) => ({ userId: m.userId, name: m.name })),
    [resolvedMembers],
  );
  // Live v2 (plan L5): who starts a song, by name or by instrument.
  const stageCrew = useMemo(
    () => resolvedMembers.filter((m) => m.status !== 'declined').map((m) => ({ userId: m.userId || undefined, name: m.name, instrument: m.role })),
    [resolvedMembers],
  );
  const sessionStateRef = useRef(rehearsalSession.state);
  sessionStateRef.current = rehearsalSession.state;
  // A3: notes from earlier rehearsals on this one's songs ("From last time",
  // Live mode badges), read band-wide (useBandNotes, shared with Home).
  const bandNotes = useBandNotes(event.band_id, currentUserId, rehearsalNotes.enabled);
  const lastTime = useMemo(
    () => fromLastTime(bandNotes.notes, setlistSongs.map((s) => s.songId).filter((id): id is string => !!id), occurrenceDate(event.date) ?? ''),
    [bandNotes.notes, setlistSongs, event.date],
  );
  const earlierNotes: EarlierNotes | undefined = rehearsalNotes.enabled
    ? { notes: lastTime.flatMap((g) => g.notes), userId: currentUserId, isAdmin, practised: bandNotes.practised, ok: bandNotes.ok }
    : undefined;
  const liveNotes: LiveNotes | undefined = rehearsalNotes.enabled
    ? {
        controls: rehearsalNotes,
        songs: noteSongs,
        members: noteMembers,
        elapsed: () => (sessionStateRef.current ? elapsedSeconds(sessionStateRef.current, Date.now()) : null),
        earlier: earlierNotes,
      }
    : undefined;
  const pageNoteSheets = useNoteSheets(rehearsalNotes);
  // The Bluetooth key is fetched while online, so Stage mode can sync offline on stage.
  useEffect(() => {
    if (canStage) prefetchStageKey(event.eventId, canLead);
  }, [canStage, event.eventId, canLead]);
  const isGigDay = isLiveDay(gigTimes);
  // The page of who plays it (review of 2.0): somebody who said yes to a gig of their band and doesn't run it.
  const memberGig =
    !isAdmin && eventType === 'gig' && !isPersonalGig && !gigCancelled && !isPast && !!event.eventId && !event.subOf &&
    (residencyAnswer ?? userResponse) === 'accepted' && canRespond !== false;
  // An admin who is in the lineup travels like anybody who plays: the same way there, only their own.
  // Their page stays the one that runs the gig. `canRespond`: they have their own row in the lineup.
  const adminPlays =
    isAdmin && eventType === 'gig' && !isPersonalGig && !gigCancelled && !isPast && !!event.eventId && !event.subOf &&
    (residencyAnswer ?? userResponse) === 'accepted' && canRespond === true;
  const goes = memberGig || adminPlays;
  const gigSteps = useMemo(
    () => daySteps(occurrenceDate(event.date) ?? undefined, { loadIn: event.loadInTime, soundcheck: event.soundcheckTime, show: gigTimes.start, end: gigTimes.end }),
    [event.date, event.loadInTime, event.soundcheckTime, gigTimes],
  );
  const placeAsked = placeToReach({ venue: event.venueName || event.location?.split(',')[0], address: event.venueAddress || event.location?.split(',').slice(1).join(','), city: event.venueCity });
  // To a rehearsal too, for who has said where they start from: nobody is asked it there.
  const rehearsalTrip = isRehearsal && !isPersonalGig && !gigCancelled && !isPast && userResponse !== 'declined' && !nightOut;
  // Another gig of mine earlier that day: this one isn't left for from home.
  const otherFirst = !isRehearsal && playsEarlier(allEvents ?? [], event.eventId, event.date, gigSteps.find((s) => s.key !== 'end')?.at, new Date());
  const trip = useTrip(goes || rehearsalTrip ? placeAsked : '', gigSteps, isRehearsal, otherFirst, goes ? riderStage.stage?.showInfo?.doors : undefined);
  const [tripOpen, setTripOpen] = useState(false);
  // Its day goes by with the page open: what comes next is looked at every half minute.
  const dayNow = gigNow(gigTimes, useNowUntil((at) => new Date(at.getTime() + ((goes || isRehearsal) && isGigDay ? 30_000 : 3_600_000))));
  const hour = (v?: string | null) => (v ? v.slice(0, 5) : '');
  const { changes: gigChanged, gotIt: gigChangesRead } = useGigChanges(
    event.eventId,
    memberGig
      ? {
          date: occurrenceDate(event.date) ?? '',
          loadIn: hour(event.loadInTime),
          soundcheck: hour(event.soundcheckTime),
          show: hour(gigTimes.start),
          end: hour(gigTimes.end),
          place: (event.venueName || event.location?.split(',')[0] || '').trim().replace(/^(tbd|tba)$/i, ''),
          ...forBandSeen(event),
        }
      : null,
  );
  // "Go live" opens the gig (or rehearsal) straight in live mode: on open, and
  // again when it comes for the gig already open in the side pane (iPad, Duo).
  useEffect(() => {
    if (startInStage && canStage) openLive();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startInStage]);
  // "Review payouts" from Home opens the gig on its Fee & payouts sheet.
  useEffect(() => {
    if (startOnFee && eventType === 'gig' && !isPersonalGig) setActiveSheet('fee');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startOnFee]);
  // Back from a song's page: the setlist it was opened from, at that song.
  const [setlistAt, setSetlistAt] = useState<string | null>(null);
  // (After the effect that forgets "read only" with the sheet closed, or it would open to be edited.)
  useEffect(() => {
    if (!startOnSetlist) return;
    setSetlistViewOnly(startOnSetlist.view);
    if (startOnSetlist.on === 'tab') setGigTab('setlist');
    else setActiveSheet('setlist');
    setSetlistAt(startOnSetlist.songId);
    onSetlistShown?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startOnSetlist]);
  useEffect(() => {
    if (!setlistAt || setlistLoading) return;
    const frame = requestAnimationFrame(() => {
      const row = [...document.querySelectorAll<HTMLElement>(`[data-setlist-song="${CSS.escape(setlistAt)}"]`)].pop();
      row?.scrollIntoView?.({ block: 'center' });
      (row?.matches('button') ? row : row?.querySelector('button'))?.focus({ preventScroll: true });
      setSetlistAt(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [setlistAt, setlistLoading]);
  // ─── OPTIONS ("…", U2.2 part 2): everything secondary, for every role ───
  // Moved to another day is not canceled (357): where each such night of the series is now, by the date it left.
  const moved = isRehearsal && !!event.is_recurring ? movedNights(event.eventId, everyNight ?? allEvents) : [];
  const movedAway = Object.fromEntries(moved.map((m) => [m.from, m]));
  const thisMoved = cancelledDate ? movedAway[occurrenceDate(event.date) || ''] : undefined;
  const movedFrom = isRehearsal && !event.is_recurring ? movedFromDay(event) : null;
  // "Add to calendar": a saved event with a date, that the user is part of.
  const calendarDate =
    !cancelledDate && !gigCancelled && !isQuote && !isPast && !!event.eventId && /^[0-9a-f-]{36}$/i.test(event.eventId) && (isPersonalGig || userResponse !== 'declined')
      ? occurrenceDate(event.date)
      : null;
  // Back to a quote: only a gig that came from one (one written from scratch has nothing to go back to).
  const canRevertToQuote = !!onRevertQuote && !isRehearsal && !isPersonalGig && !!linkedQuote;
  // Who runs the event: its admins, or the owner of a personal gig (past: admins).
  const canManage = isPast ? isAdmin : isAdmin || isPersonalGig;
  // Members drop out of what they said yes to (a pending gig invite is
  // answered in the bar at the bottom). canRespond false: their own answer
  // has not loaded yet.
  const canDropOut =
    !isAdmin && !isPersonalGig && !isPast && !gigCancelled && !cancelledDate && !!onDecline && userResponse !== 'declined' && canRespond !== false &&
    (isRehearsal || !(isPending && !!onAccept));
  // One that repeats asks which dates, and that is the question.
  const askDrop = () => (!nightOut && nightAsked(event, event.date, todayLocal()) && isRehearsal ? void handleDecline() : setAsk('drop'));
  const deleteRowLabel = isPast
    ? t('Remove from archive')
    : isPersonalGig || eventType === 'gig'
      ? t('Delete this gig')
      : eventType === 'rehearsal'
        ? t('Delete this rehearsal')
        : eventType === 'quote'
          ? t('Delete this quote')
          : t('Delete this draft');
  // Who hears of a cancel or a delete: the lineup but the admin who does it and who said no to all of it.
  // A no to one night is not one of those: the server tells them of every date, that one too.
  const toldCount = peopleToldCount(allDates, currentUserId, 0);
  const [gigStatusBusy, setGigStatusBusy] = useState(false);
  const runGigStatus = async (run: () => Promise<void> | void) => {
    if (gigStatusBusy) return;
    setGigStatusBusy(true);
    try {
      await run();
    } finally {
      setGigStatusBusy(false);
    }
  };
  const optionActions: SheetAction[] = [];
  // Always here, for everyone: on the page it is only when it is time for it.
  if (canStage) {
    optionActions.push({ key: 'live', label: stageName, icon: <Play />, onSelect: openLive });
  }
  if (canManage && canEditOverview) {
    optionActions.push({ key: 'edit', label: t('Edit title, date & times'), icon: <Pencil />, onSelect: () => openEdit('event') });
  } else if (canManage && onEdit) {
    optionActions.push({ key: 'edit', label: isQuote ? t('Edit quote') : t('Edit'), icon: <Pencil />, onSelect: onEdit });
  }
  if (calendarDate) {
    optionActions.push({ key: 'calendar', label: t('Add to calendar'), icon: <CalendarPlus />, more: true, onSelect: () => setCalendarOpen(true) });
  }
  if (canShare && !gigCancelled) {
    optionActions.push({ key: 'share', label: t('Share this gig'), icon: <Share2 />, more: true, onSelect: () => setShareOpen(true) });
  }
  if (isAdmin && !isPast && !isQuote && canRevertToQuote && !gigCancelled) {
    optionActions.push({ key: 'revert', label: t('Revert to quote'), icon: <RotateCcw />, onSelect: () => setAsk('revert') });
  }
  if (canDropOut) {
    optionActions.push({
      key: 'drop',
      label: isRehearsal ? t('Drop out of this rehearsal') : t('Drop out of this gig'),
      icon: <LogOut />,
      danger: true,
      onSelect: askDrop,
    });
  }
  const insideNow = (): GigInside => ({
    todos: eventTasks.map((task) => task.id),
    ...(todos.loaded || todos.savedAt ? { allTodos: true as const } : {}),
    ...(event.setlistId && !setlistLoading && !setlistError ? { songs: setlistSongs.map(songSeen) } : {}),
  });
  // M3: every "Confirm delete" goes through here, so the subs our email should
  // reach are checked once the gig is gone.
  const deleteGig = (scope?: 'series') => {
    const ctx = deputyCtx && (scope && isRehearsal ? { ...deputyCtx, series: true } : deputyCtx);
    if (event.eventId && ctx) armTellAfterDelete({ eventId: event.eventId, ctx, subs: emailSubs.current });
    // The subs are read again when it is sent, if it waits for the signal.
    onDelete?.(scope, canTellSubs && ctx ? ctx : undefined, insideNow());
  };
  // Third walk Q3: the coming rehearsals tied to this gig stay on when it is canceled or deleted, and are named.
  const nowDay = new Date();
  const fromDay = `${nowDay.getFullYear()}-${String(nowDay.getMonth() + 1).padStart(2, '0')}-${String(nowDay.getDate()).padStart(2, '0')}`;
  const staying = showGigRehearsals ? gigRehearsals.filter((r) => r.date >= fromDay || !isGigOver({ date: r.date, start: r.time, end: r.end, band: event.band_id })).map((r) => formatRehearsalDay(r.date)) : [];
  const stayingLine =
    staying.length === 0 ? '' : staying.length === 1
      ? t('The rehearsal on {day} stays on. Cancel it from its page if you don’t need it.', { day: staying[0] })
      : t('The rehearsals on {days} stay on. Cancel them from their pages if you don’t need them.', { days: staying.join('; ') });
  // Dec 20 feedback #74: what goes with it, and who hears of it. A past gig leaves
  // the archive quietly (290); an upcoming one tells its lineup and its subs (292).
  const goesSentence =
    eventType !== 'gig' || isPersonalGig
      ? undefined
      : isPastForBand || gigCancelled || toldCount + subsTold === 0
        ? t('Lineup, payouts and notes go too. Nobody is told.')
        : t('Lineup, payouts and notes go too. Told: {who}.', { who: toldWho(toldCount, subsTold) });
  const deleteSentence = [goesSentence, goesSentence && stayingLine].filter(Boolean).join(' ') || undefined;
  const toldLine = toldCount + subsTold > 0 ? t('Told: {who}.', { who: toldWho(toldCount, subsTold) }) : t('Nobody is told.');
  const askDelete = async () => {
    emailSubs.current = [];
    setSubsTold(0);
    setDeleteCheck('idle');
    // A repeating rehearsal asks which dates first: the subs are read for the series, and counted for this date.
    setDateSubs('read');
    if (repeatingRehearsal && canTellSubs && event.eventId && event.band_id && online) {
      const seq = ++deleteSeq.current;
      setDateSubs('reading');
      setAsk('delete');
      const reqs = await listDeputyRequests(event.eventId);
      const subs = reqs.error ? null : await subsToTell(event.band_id, reqs.data, 'called_off');
      if (seq !== deleteSeq.current) return;
      if (subs && !subs.error) setSubsTold(subs.linked + (subs.byEmail?.length ?? 0));
      return setDateSubs(subs && !subs.error ? 'read' : 'failed');
    }
    if (!canTellSubs || repeatingRehearsal || !event.eventId || !event.band_id || !online) return setAsk('delete');
    // N4: the sheet opens at once and waits for the read; a failed read is said, never "nobody is booked".
    const seq = ++deleteSeq.current;
    setDeleteCheck('loading');
    setAsk('delete');
    const reqs = await listDeputyRequests(event.eventId);
    const subs = reqs.error ? null : await subsToTell(event.band_id, reqs.data, 'called_off');
    if (seq !== deleteSeq.current) return;
    if (!subs || subs.error) return setDeleteCheck('failed');
    emailSubs.current = subs.byEmail ?? [];
    setSubsTold(subs.linked + emailSubs.current.length);
    setDeleteCheck('idle');
    if (subs.data.length > 0) {
      setAsk(null);
      setTellOff(subs.data);
    }
  };
  // Canceling tells people at once (B2): asked first, for the gig or for one date of a rehearsal, with the
  // same count as a delete (B8). A list of subs that can't be read is said, and never blocks it.
  const askCancel = async (day: string | null) => {
    setCancelDay(day);
    setSubsTold(0);
    setDeleteCheck('idle');
    setAsk('cancel');
    if (!canTellSubs || !event.eventId || !event.band_id || !online) return;
    const seq = ++deleteSeq.current;
    setDeleteCheck('loading');
    const reqs = await listDeputyRequests(event.eventId);
    const subs = reqs.error ? null : await subsToTell(event.band_id, reqs.data, 'called_off');
    if (seq !== deleteSeq.current) return;
    if (!subs || subs.error) return setDeleteCheck('failed');
    setSubsTold(subs.linked + (subs.byEmail?.length ?? 0));
    setDeleteCheck('idle');
  };
  // The whole series of a rehearsal asks once more, with how many dates and who is told (walk B7); its subs as for a gig deleted.
  const askDeleteSeries = async () => {
    emailSubs.current = [];
    setDeleteCheck('idle');
    setAsk('series'); // the row just closed the question
    if (!canTellSubs || !event.eventId || !event.band_id || !online) return;
    const seq = ++deleteSeq.current;
    setDeleteCheck('loading');
    const reqs = await listDeputyRequests(event.eventId);
    const subs = reqs.error ? null : await subsToTell(event.band_id, reqs.data, 'called_off');
    if (seq !== deleteSeq.current) return;
    if (!subs || subs.error) return setDeleteCheck('failed');
    emailSubs.current = subs.byEmail ?? [];
    setSubsTold(subs.linked + emailSubs.current.length);
    setDeleteCheck('idle');
    if (subs.data.length > 0) {
      setAsk(null);
      setSeriesOff(true);
      setTellOff(subs.data);
    }
  };
  // Dec 20 feedback #75: Cancel gig keeps the gig (and can be undone); Delete removes everything.
  if (isAdmin && eventType === 'gig' && !isPersonalGig && !isPast && !gigCancelled && onCancelGig) {
    optionActions.push({
      key: 'cancel',
      label: t('Cancel gig'),
      // How many is said once it is asked, with the subs read: a number here was one short (B8).
      hint: toldCount > 0 ? t('Tells the lineup. Keeps money and notes') : t('Keeps money and notes'),
      icon: <XCircle />,
      onSelect: () => void askCancel(null),
    });
  }
  if (isAdmin && gigCancelled && !isPast && onRestoreGig) {
    optionActions.push({ key: 'restore', label: t('Put the gig back'), icon: <RotateCcw />, onSelect: () => void runGigStatus(() => onRestoreGig(deputyCtx)) });
  }
  if (canManage && onDelete) {
    optionActions.push({
      key: 'delete',
      label: deleteRowLabel,
      hint: eventType === 'gig' && !isPersonalGig && !isPast ? t('Removes everything') : undefined,
      icon: <Trash2 />,
      danger: true,
      onSelect: () => void askDelete(),
    });
  }
  const openOptions = () => {
    haptic.tap();
    setOptionsOpen(true);
    setOptionsSeen(true);
  };
  // iPhone Duo: Options joins the rail's Side Actions like every other
  // header action, instead of sitting by the camera.
  const optionsInRail = useRailAction(optionActions.length > 0 ? openOptions : undefined, {
    label: t('Options'),
    icon: <MoreHorizontal />,
    pane: true,
  });

  // "Restore" in progress on a deleted date (Claude #297 r5 minor 5).
  const [restoringDate, setRestoringDate] = useState<string | null>(null);
  // "Move this date" from Upcoming dates: open that date, then its date & times.
  const [moveDatePending, setMoveDatePending] = useState<string | null>(null);
  useEffect(() => {
    if (moveDatePending && occurrenceDate(event.date) === moveDatePending) {
      setMoveDatePending(null);
      openEdit('event', 'date');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moveDatePending, event.date]);
  // Plan F2: the gig's expenses (admins), "+ Expense" and its delete confirm.
  const gigExpenses = useGigExpenses(event.eventId, isAdmin && eventType === 'gig' && !isPersonalGig && !!event.band_id);
  const [expenseOpen, setExpenseOpen] = useState(false);
  // 185: the expense being corrected (the same sheet, filled in).
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  // Plan F3: how and when of a payout (one musician, everyone owed, a correction), and the statements.
  const [payoutFor, setPayoutFor] = useState<{ kind: 'one' | 'edit'; userId: string } | { kind: 'all' } | null>(null);
  // Someone else paid them meanwhile: the sheet about to pay them closes, never to pay twice.
  const paidMeanwhile = payoutFor?.kind === 'one' && !settingPaid && !!dbMembers?.find((m) => m.userId === payoutFor.userId)?.paidAt;
  useEffect(() => {
    if (paidMeanwhile) setPayoutFor(null);
  }, [paidMeanwhile]);
  // M1 (221): how each musician of this gig wants to be paid. Asked only by
  // an admin, only when they are about to pay; the server gives it to nobody else.
  const [payoutPrefs, setPayoutPrefs] = useState<Record<string, PayoutPref> | null>(null);
  const wantPrefs = isAdmin && !!receiptsSupported && !!event.eventId && !!event.band_id && !!payoutFor;
  useEffect(() => {
    if (!wantPrefs || payoutPrefs) return;
    let cancelled = false;
    void getEventPayoutPrefs(event.eventId!).then((res) => {
      if (!cancelled) setPayoutPrefs(res.data);
    });
    return () => {
      cancelled = true;
    };
  }, [wantPrefs, payoutPrefs, event.eventId]);
  useEffect(() => setPayoutPrefs(null), [event.eventId]);
  // 254: a musician's "I haven't received this": the admin sees it on the row, and no Close while it stands.
  const [payoutFlags, setPayoutFlags] = useState<Record<string, PayoutNote>>({});
  const wantFlags = isAdmin && !!receiptsSupported && !!event.eventId && !!event.band_id && !isPersonalGig;
  const membersKey = (dbMembers ?? []).map((m) => `${m.userId}:${m.paidAt ?? ''}:${m.receivedAt ?? ''}`).join(',');
  useEffect(() => {
    setPayoutFlags({});
    if (!wantFlags) return;
    let cancelled = false;
    void getPayoutNotes([event.eventId!]).then((res) => {
      if (cancelled) return;
      setPayoutFlags(Object.fromEntries(res.data.filter((n) => n.flaggedAt).map((n) => [n.userId, n])));
    });
    return () => {
      cancelled = true;
    };
  }, [wantFlags, event.eventId, membersKey]);
  const [statementsOpen, setStatementsOpen] = useState(false);
  const [confirmNode, confirm] = useConfirm();
  // On two columns this page stays beside a chat opened by a notification: its
  // sheets would cover it (12-21). Typed text was asked about first.
  useCloseOnNavigate(true, () => {
    setOptionsOpen(false);
    setCalendarOpen(false);
    setShareOpen(false);
    setStatementsOpen(false);
    setActiveSheet(null);
    setIsShareQuoteOpen(false);
    setIsBalanceOpen(false);
    setExpenseOpen(false);
    setEditingExpenseId(null);
    setEditCard(null);
    setSwitchTo(null);
  });
  // The app's messages show above the bar at the bottom: the answers, or the main action (115).
  const tabletop = usePosture().posture === 'tabletop';
  const answerBarRef = useToastClear();
  const primaryBarRef = useToastClear();

  // A notification opens the page on one thing (EventSpots): not before what loads above it is there.
  const pageSettled = !setlistLoading && !membersLoading && !riderStage.loading && (isPersonalGig || todos.loaded || todosAsKept);
  const lineupFailed = (!!membersError || !!membersStale) && 'failed';
  const riderSays: SpotLoaded = riderStage.loading
    ? false
    : riderStage.error || (riderStage.stageRead && !riderStage.riderRead)
      ? 'failed'
      : !!riderStage.riderRead;
  const { ready: spotsReady, read: spotsRead, failed: spotsFailed } = useEventSpotsReady(event.eventId, pageSettled, (ask) => {
    switch (ask.kind) {
      case 'todo':
        return reloadTasks();
      case 'sub':
        return loadDeputyRequests();
      case 'lineup':
      case 'payout':
      case 'fee':
        return reloadMembers();
      case 'rider':
        return riderStage.reload();
      case 'answer':
        return Promise.all([onEventUpdated?.(), onReadAnswer?.()]).then((read) => !read.includes(false));
      case 'details':
      case 'notes':
      case 'stage':
        return onEventUpdated?.();
      default:
        return null;
    }
  });

  // Nothing to show to this person: returned after the last hook, below.
  const notForMe = !isAdmin && !isPersonalGig && (eventType === 'quote' || userResponse === 'declined');

  // Display labels for the event kind (eventType stays the logic value).
  const typeLabels: Record<EventCategory, string> = {
    rehearsal: t('REHEARSAL'),
    gig: t('GIG'),
    quote: t('Possible gig'),
    draft: t('DRAFT'),
  };
  const pastTypeLabels: Record<EventCategory, string> = {
    rehearsal: t('PAST REHEARSAL'),
    gig: t('PAST GIG'),
    quote: t('PAST QUOTE'),
    draft: t('PAST DRAFT'),
  };

  const baseTheme = THEME[eventType];
  const theme = isPast
    ? {
        ...baseTheme,
        accentColor: 'var(--accent-past)',
        accentFg: 'var(--accent-past-fg)',
      }
    : isPersonalGig
      ? { ...baseTheme, accentColor: 'var(--accent-personal)', accentFg: 'var(--accent-personal-fg)' }
      : baseTheme;

  const memberCount = resolvedMembers.length;

  const handleConfirmQuote = async () => {
    if (isConfirming || !onConfirmQuote) return;
    haptic.confirm();
    setIsConfirming(true);
    try {
      await onConfirmQuote(event);
    } catch (err) {
      console.error('Error confirming quote:', err);
    } finally {
      setIsConfirming(false);
    }
  };

  // Reverting takes the gig off the lineup's calendars: it asks first.
  const handleRevertQuote = async () => {
    if (isReverting || !onRevertQuote || !canRevertToQuote) return;
    haptic.tap();
    setAsk(null);
    setIsReverting(true);
    try {
      await onRevertQuote(event);
    } catch (err) {
      console.error('Error reverting to quote:', err);
    } finally {
      setIsReverting(false);
    }
  };

  const handleAccept = async () => {
    if (onAccept && !isSubmitting) {
      haptic.confirm();
      setIsSubmitting(true);
      setSaidYesOver(dbMembers);
      try {
        // Case 77: the page stays open on the answer (it closed right after ACCEPT);
        // a refused one goes back to the question, with its error (271).
        await onAccept();
      } catch (err) {
        console.error('Action failed, keeping modal open', err);
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  const handleDecline = async () => {
    if (onDecline && !isSubmitting) {
      haptic.delete();
      setIsSubmitting(true);
      try {
        const closedBefore = closedCount.current;
        // Dec 20 feedback 271: `false` = not saved (refused, still sending):
        // the gig stays open with its error.
        const done = await onDecline();
        if (done !== false && closedCount.current === closedBefore) onCloseProp();
      } catch {
        /* handled */
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  /** Rehearsal RSVP card: I'm in / I can't. Errors are shown on the card. */
  const handleRespond = async (status: RsvpStatus) => {
    if (status === 'declined') haptic.delete();
    else haptic.confirm();
    setSaidYesOver(status === 'confirmed' ? dbMembers : null);
    if (onRespond) {
      await onRespond(status);
      return;
    }
    if (status === 'confirmed' && onAccept) await onAccept();
    else if (status === 'declined' && onDecline) await onDecline();
  };

  const venueName = event.location?.split(',')[0]?.trim() || 'TBD';
  const venueAddress =
    event.venueAddress ||
    (event.location?.includes(',') ? event.location.split(',').slice(1).join(',').trim() : '') ||
    event.venueCity ||
    '';
  const hasValidLocation = venueName !== 'TBD' && venueName !== '';
  const calendarInfo: CalendarEventInfo | null = calendarDate
    ? {
        eventId: event.eventId as string,
        title: event.title,
        bandName: isPersonalGig ? null : event.band_name,
        rehearsal: isRehearsal,
        date: calendarDate,
        loadIn: event.loadInTime,
        soundcheck: event.soundcheckTime,
        start: event.timeSet === false ? null : event.time,
        end: event.endTime,
        venue: hasValidLocation ? venueName : null,
        city: event.venueCity,
        address: venueAddress,
      }
    : null;
  // The city goes last even when a street address is set: the forecast and
  // the maps link need it to find the place.
  const venueCityPart = event.venueCity && !venueAddress.toLowerCase().includes(event.venueCity.toLowerCase()) ? event.venueCity : '';
  const fullLocationQuery = [venueName !== 'TBD' ? venueName : '', venueAddress, venueCityPart].filter(Boolean).join(', ');
  const venueShown = venueName === 'TBD' ? (isPast ? t('No venue') : t('No venue yet')) : venueName;
  // A personal gig never filled a place: no "TBD" line, an "Add a place" button instead (Dec 20 feedback 111).
  const personalNoPlace = isPersonalGig && !hasValidLocation;

  // The series' other deleted dates still to come, for admins to restore (minor 5).
  const todayYmd = (() => {
    const n = new Date();
    return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
  })();
  // Third walk Q1: a date given its own time is on, not among the canceled ones.
  const ownDates = isRehearsal && !!event.is_recurring ? ownNights(event.eventId, event.recurrence_rule, everyNight ?? allEvents) : {};
  const comingOwnDates = Object.fromEntries(Object.entries(ownDates).filter(([d]) => d >= todayYmd));
  const deletedDates =
    isRehearsal && !!event.is_recurring && isAdmin && !!onRestoreDate
      ? Array.from(skippedDates(event.recurrence_rule)).filter((d) => d >= todayYmd && d !== occurrenceDate(event.date) && !ownDates[d]).sort()
      : [];
  // The series' dates from today on, for its "Upcoming dates" (owner request Dec 15).
  const upcomingSeriesDates =
    isRehearsal && !!event.is_recurring && !!onOpenSeriesDate
      ? seriesUpcomingDates({ id: event.id, date: event.seriesDate || event.date, is_recurring: true, recurrence_rule: event.recurrence_rule }, todayYmd)
      : [];
  // A moved date is never restored (that would bring the day back while the night stays on the other
  // one): the leader moves the night back, an ordinary change of its day. Not once the day has passed.
  const mayMoveBack = (day: string) => !!movedAway[day] && isAdmin && day >= todayYmd;
  const moveBack = async (day: string, thenOpen?: boolean) => {
    const night = movedAway[day];
    const row = (everyNight ?? allEvents)?.find((e) => e.eventId === night?.eventId);
    if (!night || !row || restoringDate) return;
    setRestoringDate(day);
    try {
      const patch = { event_date: day };
      const res = await saveEventFields(night.eventId, { updates: patch, opened: openedRow(row) }, row.title);
      if (res.error) {
        onToast?.(userMessage(res.error, t('Could not save the event. Please try again.')), 'error');
        return;
      }
      haptic.confirm();
      if (res.offline) onToast?.(res.online ? t('Saved here · Sent as soon as the server answers') : t('Saved offline · Will sync when connected'), 'info');
      else onToast?.(t('Event updated!'), 'success');
      await onEventUpdated?.();
      if (thenOpen) onOpenEvent?.(night.eventId);
      // As for any new day of a night: the booked subs our email didn't reach are listed.
      if (res.offline || !canTellSubs) return;
      const bandId = event.band_id!;
      const reqs = await listDeputyRequests(night.eventId);
      const subs = reqs.error ? { data: [] as SubToTell[], linked: 0, error: reqs.error } : await subsToTell(bandId, reqs.data);
      if (subs.error) {
        onToast?.(t('Couldn’t check the booked subs: tell them about the change yourself.'), 'error');
        return;
      }
      const byEmail = await changeByEmail(subs.data, patch);
      if (byEmail.tell.length === 0) return;
      const at = parseLocalDate(day);
      setTellSubs({
        ...byEmail,
        ctx: { ...deputyCtx, eventId: night.eventId, eventTitle: row.title, dateLabel: dateName(at, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }), timeLabel: night.time ? formatEventTime(night.time) : t('Time TBD') },
      });
    } finally {
      setRestoringDate(null);
    }
  };
  const restoreDate = async (day: string) => {
    if (!onRestoreDate || restoringDate) return;
    setRestoringDate(day);
    try {
      await onRestoreDate(day);
    } finally {
      setRestoringDate(null);
    }
  };
  const longDate = (day: string) =>
    dateName(parseLocalDate(day), { weekday: 'short', day: 'numeric', month: 'short', ...(showsYear(parseLocalDate(day)) ? { year: 'numeric' } : {}) });

  // What "Delete the whole series" takes away: how many dates, from when to when; with no end, from when on.
  const seriesGone = isRehearsal && !!event.is_recurring && !!event.recurrence_rule
    ? seriesUpcomingDates({ id: event.id, date: event.seriesDate || event.date, is_recurring: true, recurrence_rule: event.recurrence_rule }, todayYmd, MAX_TIMES)
    : [];
  const seriesGoneLine =
    seriesGone.length === 0
      ? null
      : readSeriesEnd(event.recurrence_rule).mode === 'never'
        ? t('Every date from {from} on', { from: longDate(seriesGone[0]) })
        : seriesGone.length === 1
          ? t('1 date, {date}', { date: longDate(seriesGone[0]) })
          : t('{count} dates, {from} to {to}', { count: seriesGone.length, from: longDate(seriesGone[0]), to: longDate(seriesGone[seriesGone.length - 1]) });

  const handleOpenMaps = () => {
    if (!hasValidLocation) return;
    openMaps(fullLocationQuery);
  };

  const handleCopyAddress = async () => {
    if (!fullLocationQuery) return;
    try {
      await navigator.clipboard.writeText(fullLocationQuery);
      setCopiedAddress(true);
      setTimeout(() => setCopiedAddress(false), 2000);
    } catch {
      /* ignore */
    }
  };

  // Schedule & Timeline computations
  const showTime = event.time ? formatEventTime(event.time) : 'TBD';
  const endTimeFormatted = event.endTime ? formatEventTime(event.endTime) : '';
  // Only times someone actually set; no invented schedule.
  // Only the times somebody wrote: a simple night has no load-in to be decided.
  const loadInTime = event.loadInTime ? formatEventTime(event.loadInTime) : '';
  const soundCheckTime = event.soundcheckTime ? formatEventTime(event.soundcheckTime) : '';
  const showInfo = riderStage.stage?.showInfo;
  const venueTimes = eventType === 'gig' && !isPersonalGig ? { doors: showInfo?.doors, curfew: showInfo?.curfew } : {};
  const showTimeShown = showTime === 'TBD' ? t('TBD') : showTime;

  // The Spares aren't in the song count, nor in the total (366).
  const numSongs = inPlay(setlistSongs).length;

  // Sub-type label (e.g., WEDDING, CORPORATE, FESTIVAL) if distinct from generic 'gig'/'other'
  const subTypeEyebrow = (() => {
    const raw = event.eventType?.toUpperCase();
    if (!raw || raw === 'GIG' || raw === 'REHEARSAL' || raw === 'QUOTE' || raw === 'OTHER') return null;
    const shown: Record<string, string> = {
      WEDDING: t('WEDDING'),
      CORPORATE: t('CORPORATE'),
      PRIVATE: t('PRIVATE'),
      FESTIVAL: t('FESTIVAL'),
      CLUB: t('CLUB'),
      PUB: t('PUB'),
    };
    return shown[raw] ?? raw;
  })();

  // ─── Hero chips (Figma: "GIG · CONFIRMED", "PERSONAL · ONLY YOU", "REHEARSAL · EVERY TUESDAY") ───
  const primaryChip = isPersonalGig
    ? t('PERSONAL')
    : isPast && !late
      ? pastTypeLabels[eventType]
      : typeLabels[eventType];
  const statusChips: string[] = [];
  if (isPersonalGig) statusChips.push(t('ONLY YOU'));
  else if (isRehearsal) {
    // A one-time rehearsal needs no cadence chip ("ONCE" read as noise); a repeating one says how often.
    if (cancelledDate) statusChips.push(thisMoved ? t('MOVED TO {date}', { date: longDate(thisMoved.date).toUpperCase() }) : t('CANCELED'));
    else if (event.is_recurring) statusChips.push(rehearsalCadence(event.is_recurring, event.recurrence_rule, event.date));
  }
  else if (isQuote) {
    // Same fallback as the status card below: a quote never shared is a draft.
    const qs = String(linkedQuote?.status || event.quoteStatus || 'draft');
    const stands = quoteStands(qs);
    if (stands) statusChips.push(stands);
    // A quote not shared yet: on the admins' calendar only (unless the
    // lineup was asked for availability, then they see the check).
    if (qs.toLowerCase() === 'draft' && !isPast && memberCount === 0) statusChips.push(t('HIDDEN FROM MEMBERS'));
  }
  else if (gigCancelled) statusChips.push(t('CANCELED'));
  else if (eventType === 'gig' && !isPast) {
    const gigStatus = (event.status || 'CONFIRMED').toUpperCase();
    const gigStatusLabels: Record<string, string> = { CONFIRMED: t('CONFIRMED'), COMPLETED: t('COMPLETED') };
    statusChips.push(gigStatusLabels[gigStatus] ?? gigStatus);
  }
  const showPendingChip = !gigCancelled && !cancelledDate && !isPast && !isPersonalGig && isPending && (eventType === 'gig' || isRehearsal);

  // ─── Quote: where it stands and the way forward (admins) ───
  // Says in words what the status chip means, who has seen it, and which
  // button moves it on, so a draft is never a dead end.
  const quoteGuide = (() => {
    if (!isQuote || !isAdmin || isPast) return null;
    const qs = String(linkedQuote?.status || event.quoteStatus || 'draft').toLowerCase();
    // Members only see a hold card (day, time, place) and answer it: their
    // answers are on the lineup (178).
    const lineup = ` ${t("Members were asked to keep the date free: they see only the day, time and place.")}`;
    if (qs === 'draft')
      return {
        icon: <EyeOff className="w-5 h-5" />,
        title: t('Quote not sent yet'),
        body: `${t("Only admins see the quote.")} ${t("Share quote sends it to the client (it becomes Sent). When they say yes, Confirm gig puts it on everyone's calendar.")}${lineup}`,
      };
    if (qs === 'accepted')
      return {
        icon: <CheckCircle2 className="w-5 h-5" />,
        title: t('The client said yes'),
        body: `${t("Confirm gig to put it on everyone's calendar.")}${lineup}`,
      };
    if (qs === 'declined' || qs === 'rejected' || qs === 'expired')
      return {
        icon: <XCircle className="w-5 h-5" />,
        title: qs === 'expired' ? t('The quote expired') : t('The client said no'),
        // 12-20 #144: an answered quote is not edited (Edit is off): a copy is quoted again.
        body: t('Members were told the date is free again. To quote it again, open the quote and make a copy, or delete it.'),
      };
    return {
      icon: <Send className="w-5 h-5" />,
      title: qs === 'viewed' ? t('The client opened it') : t('Sent · waiting for the client'),
      body: `${t("When the client says yes, Confirm gig puts it on everyone's calendar.")}${lineup}`,
    };
  })();

  // ─── Figma layout helpers (display only) ───
  const heroDate = event.date ? parseLocalDate(event.date) : null;
  const hasHeroDate = !!heroDate && !isNaN(heroDate.getTime());
  const heroDay = hasHeroDate ? String(heroDate!.getDate()).padStart(2, '0') : '--';
  const heroMonth = hasHeroDate
    ? dateName(heroDate!, { month: 'short' }).toUpperCase()
    : t('TBD');
  // Date and time are kept whole: on a narrow phone the chip breaks
  // between them, never inside "11:30 PM".
  const heroDatePart = hasHeroDate ? formatEventDateFull(event.date) : t('DATE TBD');
  // No start time yet: the hero says so (Dec 20 feedback 72), never a made-up hour.
  const heroTimePart = showTime !== 'TBD' ? `${showTime}${endTimeFormatted ? `–${endTimeFormatted}` : ''}` : hasHeroDate ? t('Time TBD') : '';

  // ─── Money ───
  const bandFeeNum = parseAmount(event.price);
  // Audit 12-15 D-15: a booked sub is paid out of the band fee too.
  const subsBooked = canSeeSubs ? bookedSubs(deputyRequests) : [];
  // F2: the gig's amounts are read together, and add up as they read: one with cents, all with cents.
  const centsHere = anyCents([bandFeeNum, ...activeMembers.map((m) => m.fee), ...subsBooked.map((x) => x.fee), ...gigExpenses.expenses.map((e) => e.amount), Number(event.depositAmount) || 0]);
  const feeCardLabel = isAdmin ? t('Band fee') : t('Your fee');
  // "Fee TBD": the date is confirmed, the money is still being agreed.
  const feeTbd = event.paymentStatus === 'tbd';
  // My fee never loaded: neither "$0" nor "to be discussed".
  const myFeeNotRead = !isAdmin && !feeTbd && myResolvedFee == null && !!dbMembers?.find((m) => m.userId === currentUserId)?.feeNotRead;
  // Never typed (0 in the data): said in words, not "$0" beside a loss as big as the payouts (Dec 26).
  const feeSet = feeState(isAdmin ? event.price : myResolvedFee, event.paymentStatus) === 'set';
  const noFeeSet = !feeTbd && !feeSet && (isAdmin || myResolvedFee != null);
  const feeExactValue = feeTbd
    ? 'TBD'
    : noFeeSet
    ? t('No fee set')
    : isAdmin
    ? formatCurrencyExact(event.price)
    : myResolvedFee != null
      ? formatCurrencyExact(myResolvedFee)
      : myFeeNotRead
        ? '-'
        : 'TBD';
  // The dot-matrix figure keeps 'TBD' (its glyphs are A–Z only); text shows the translation.
  const feeShownValue = feeExactValue === 'TBD' ? t('TBD') : feeExactValue;
  // A fee that never loaded: no total is told, and the band fund with it.
  const feesNotRead = activeMembers.some((m) => m.feeNotRead);
  // The expenses neither: the band fund would leave them out ("$1,200" with $400 spent).
  // An older list of expenses may miss one: no band fund is told from it.
  const fundNotRead = feesNotRead || gigExpenses.unread || !!gigExpenses.savedAt;
  const payoutTotal = activeMembers.reduce((sum, m) => sum + (Number(m.fee) || 0), 0);
  // Plan F2: the band fund also pays the gig's expenses (admins only), and
  // can go below zero.
  // A musician's pay typed again as an expense is in the payouts already: left out, as Money flow and Analytics do.
  const countedOnce = onceOnGig(
    { id: event.eventId ?? '', title: event.title || '', date: occurrenceDate(event.date) || '', status: gigCancelled ? 'cancelled' : (event.status || 'confirmed').toLowerCase(), type: 'gig' },
    activeMembers,
    gigExpenses.expenses,
  );
  const spent = gigExpenses.expenses.filter((e) => !countedOnce[e.id]);
  const expenseTotal = spent.reduce((n, e) => n + e.amount, 0);
  /**
   * The fee at the end of a lineup row; a sub's is the one agreed in their request. When others have theirs,
   * a row without one says so: blank, it read as if they play for free. Never claimed of a fee that couldn't be read.
   */
  const feeOfRow = (m: ResolvedMember) => {
    const sub = canSeeSubs && coverOf(m) ? deputyRequests.find((r) => r.status === 'available' && r.replaces_user_id === m.userId) : undefined;
    if (!sub && (m.status === 'declined' || !(isAdmin || m.userId === currentUserId))) return null;
    const fee = Number(sub ? sub.fee_offered : m.fee) || 0;
    if (fee > 0) return <span className="bw-label-md shrink-0">{sub?.currency ? formatMoneyCentsIn(currencySymbol(sub.currency), fee) : formatCurrencyExact(fee)}</span>;
    if (!isAdmin || isQuote || (!sub && m.feeNotRead) || !activeMembers.some((x) => x.fee > 0)) return null;
    return <span className="bw-body-sm text-muted-foreground shrink-0">{t('No fee set')}</span>;
  };
  // Paid over the price and said to be so: the band's, as in Money's profit (moneyOverview).
  const moneyIn = bandFeeNum + keptOverPrice(clientMoney);
  // Everyone who plays for the fee: the band fund is what is left of it.
  const paidOut = payoutTotal + subsBooked.reduce((n, s) => n + s.fee, 0);
  const bandFund = gigBandFund(moneyIn, paidOut, spent);
  const bandFundPct = moneyIn > 0 && bandFund > 0 ? Math.round((bandFund / moneyIn) * 100) : null;
  const canAddExpense = isAdmin && eventType === 'gig' && !isPersonalGig && !!event.band_id && !!event.eventId;
  const deleteExpense = async (id: string) => {
    const e = gigExpenses.expenses.find((x) => x.id === id);
    const ok = await confirm({
      title: t('Delete this expense?'),
      body: e ? `${e.title} · ${formatCurrencyExact(e.amount)}` : undefined,
      confirmLabel: t('Delete'),
      destructive: true,
      // Above the expense sheet (130) it can be asked from (185).
      zIndex: 140,
    });
    if (ok && (await gigExpenses.remove(id))) setEditingExpenseId((open) => (open === id ? null : open));
  };
  const editingExpense = editingExpenseId ? gigExpenses.expenses.find((x) => x.id === editingExpenseId) ?? null : null;
  const expenseProps = canAddExpense
    ? {
        expenses: gigExpenses.expenses,
        expensesUnread: gigExpenses.unread,
        expensesSavedAt: gigExpenses.savedAt,
        countedOnce,
        onAddExpense: () => setExpenseOpen(true),
        onDeleteExpense: deleteExpense,
        onEditExpense: (id: string) => {
          gigExpenses.clearDeleteError();
          setEditingExpenseId(id);
        },
        deletingExpense: gigExpenses.deleting,
        // Review L6: a delete that failed says so where it was asked.
        // (the expense sheet shows its own while it is open over the list).
        // Review 12-21 (4): an id whose row is gone (deleted elsewhere) no longer hides the error.
        expenseError: editingExpense ? null : gigExpenses.deleteError?.message ?? null,
      }
    : {};
  const depositAmount = Number(event.depositAmount) || 0;
  const depositDue = depositAmount > 0 && !event.depositPaid;
  // Less than it came in, as an admin said: that is the figure, and no share of the price.
  const depositIn = event.depositPaid ? Math.min(depositAmount, depositCameIn(clientMoney)) : depositAmount;
  const depositPct = bandFeeNum > 0 && depositAmount > 0 && depositIn === depositAmount ? Math.round((depositAmount / bandFeeNum) * 100) : null;
  // "Mark all as paid" pays who is owed (confirmed, a fee): the button goes once nobody is (05 #9, 186).
  const allPaid = activeMembers.length > 0 && !activeMembers.some((m) => isOwedPayout(m));
  // M1 (221): the shares stay locked until the client has paid the gig in full. Admins only.
  const receiptsOn = !!receiptsSupported;
  const payoutsLocked =
    isAdmin && receiptsOn && sharesLocked({ bandGig: eventType === 'gig' && !isPersonalGig && !!event.band_id, fee: bandFeeNum, paymentStatus: event.paymentStatus });
  // Plan F3: ticking a musician asks how and when (207); a database before it marks at once, as before.
  const owedNow = activeMembers.filter((m) => isOwedPayout(m));
  const payoutMember = payoutFor && payoutFor.kind !== 'all' ? activeMembers.find((m) => m.userId === payoutFor.userId) : undefined;
  // D-7: not paid yet reads COMING UP until the gig has been played (its own evening too), OWED after it.
  const gigAhead = !!event.date && !isPast;
  // D-6: taking a payout back removes the musician's "Received" too, so it is asked first.
  const askUndoPayout = async (userId: string) => {
    const m = activeMembers.find((x) => x.userId === userId);
    if (!m) return false;
    const ok = await confirm({
      title: t('Undo this payout?'),
      body: t('Undo the {amount} payout to {name}? Their “Received” is removed too.', { amount: formatMoneyCents(Number(m.fee) || 0), name: m.name }),
      confirmLabel: t('Undo payout'),
      zIndex: 140,
    });
    if (!ok) return false;
    return !!(await setPaid(userId, false));
  };
  const askPaid = (userId: string, paid: boolean) => {
    if (paid && payoutDetailsSupported) setPayoutFor({ kind: 'one', userId });
    else if (paid) void setPaid(userId, true);
    else void askUndoPayout(userId);
  };
  const askMarkAll = () => {
    haptic.confirm();
    if (payoutDetailsSupported) setPayoutFor({ kind: 'all' });
    else void markAllPaid();
  };
  const confirmPayout = async (details: PayoutDetails) => {
    if (!payoutFor) return;
    const ok = payoutFor.kind === 'all' ? await markAllPaid(details) : await setPaid(payoutFor.userId, true, details);
    if (ok) setPayoutFor(null);
  };
  // Owner, 12-06: 30 days with no "Received", an admin may close the payout. Asked first: it is then on record as closed by an admin.
  const askClosePayout = async (userId: string) => {
    const m = activeMembers.find((x) => x.userId === userId);
    if (!m || !event.eventId) return;
    // The musician may have said "I haven't received this" since the sheet
    // opened: read the flags again, and a flagged payout is never closed
    // (Codex audit 12-17 02 #5; the server check waits for the owner).
    // A read that fails changes nothing: the ask below, as before.
    const fresh = await getPayoutNotes([event.eventId]);
    const flag = fresh.data.find((n) => n.userId === userId && n.flaggedAt);
    if (flag) {
      setPayoutFlags((prev) => ({ ...prev, [userId]: flag }));
      return;
    }
    const ok = await confirm({
      title: t('Close this payout?'),
      body: t('{name} has not tapped “Received” for {amount} in 30 days. It will be closed, on record as closed by an admin, without their “Received”.', {
        name: m.name,
        amount: formatMoneyCents(Number(m.fee) || 0),
      }),
      confirmLabel: t('Close payout'),
      zIndex: 130,
    });
    if (ok) await closeUnconfirmed(userId);
  };
  const statementMusicians = activeMembers.flatMap((m) => (m.userId ? [{ userId: m.userId, name: m.name }] : []));
  const canStatements = isAdmin && payoutDetailsSupported && !isPersonalGig && !!event.band_id && statementMusicians.length > 0;
  const payoutProps = isAdmin
    ? {
        onSetPaid: askPaid,
        onEditPayout: payoutDetailsSupported ? (userId: string) => setPayoutFor({ kind: 'edit', userId }) : undefined,
        onStatements: canStatements ? () => setStatementsOpen(true) : undefined,
        receiptsOn,
        locked: payoutsLocked,
        client:
          // A price cleared after money came in still has its question.
          (!feeSet && !clientGap && !(gigCancelled && clientPaid)) || (!canAskBalance && !canMarkPaid)
            ? null
            : {
                paid: clientPaid,
                ...(canAskBalance
                  ? { onBalance: () => setIsBalanceOpen(true) }
                  : { onMarkPaid: () => void payment.mark(event.eventId!, true), onUndo: () => void payment.mark(event.eventId!, false) }),
                gap: clientGap,
                part: clientPart,
                onRecord: canRecordPart ? () => setRecordOpen(true) : undefined,
                kept: clientPaidOf(clientMoney)?.kept ?? null,
                onRest: () => void payment.rest(event.eventId!),
                onHowMuch: () => setHowMuchOpen(true),
                busy: payment.busy === event.eventId,
                offline: !payment.online,
              },
        viewerId: currentUserId,
        onConfirmReceived: receiptsOn && confirmReceived ? () => void confirmReceived() : undefined,
        confirming: confirmingReceived,
        onCloseUnconfirmed: receiptsOn ? (userId: string) => void askClosePayout(userId) : undefined,
        closing: closingPayout,
        flags: payoutFlags,
      }
    : {
        receiptsOn,
        viewerId: currentUserId,
        onConfirmReceived: receiptsOn && confirmReceived ? () => void confirmReceived() : undefined,
        confirming: confirmingReceived,
      };

  // My payout was sent and waits for my "Received": it is in Fee & payouts, not on the page's fee card.
  const myPayout = currentUserId ? dbMembers?.find((m) => m.userId === currentUserId) : undefined;
  const payoutToConfirm = receiptsOn && !!myPayout && payoutState(myPayout) === 'sent';

  // iPad gig workspace (Figma "iPad · 03"): Overview · Setlist · Rider & stage
  // · Money (admins). Tablets only; phones and the Duo keep one scroll.
  const gigTabs = wide && !rail && hasRiderStage && !isQuote;
  const tab = gigTabs ? ((gigTab === 'money' && !isAdmin) || (gigTab === 'rider' && riderHidden) ? 'overview' : gigTab) : null;
  const inOverview = !tab || tab === 'overview';
  const spanAll = tab === 'overview' ? '[column-span:all]' : '';
  // The rows above the tabs are one full-width block, there from the start: a full-width row that
  // came in later (the answer, once the lineup loads) was drawn under the columns (WebKit).
  const inHead = (rows: React.ReactNode) =>
    tab ? <div className={cn('flex flex-col gap-6 empty:hidden', spanAll)}>{rows}</div> : rows;
  // A full-width row under the two columns (the cards above it carry their own gap: BoardCards).
  const spanUnder = spanAll;

  // Show readiness (upcoming band gigs). Shown once the lineup and setlist
  // are loaded, so it never flashes "no setlist" on the way in.
  const showReadiness = eventType === 'gig' && !gigCancelled && !isPast && !isPersonalGig;
  const readinessLoaded = !setlistLoading && !(membersLoading && !dbMembers) && !membersError && !membersStale && !riderStage.loading;
  // A plain call: this runs after the early return above, where no hook may be.
  const readiness = computeReadiness({
    timeSet: gigTimes.start != null,
    venueSet: venueName !== 'TBD',
    lineup: resolvedMembers,
    setlistSongs: numSongs,
    lyricsCovered: inPlay(scoredSongs).filter(hasSomethingToRead).length,
    // Not read (no signal): the check stays out rather than say "No rider yet".
    rider: showRiderStage && riderStage.riderRead ? riderReadinessInput(riderStage.rider, !!riderStage.changedAfterAgreed) : undefined,
    contract: isAdmin && hasRiderStage ? gigContract : undefined,
    // Not read (no signal): only their own may be here, never "all done".
    tasks: todos.loaded ? eventTasks : [],
    // The deposit is the band's money: admins only.
    deposit: isAdmin ? { amount: depositAmount, paid: !!event.depositPaid } : undefined,
    notNeeded,
  });
  // Readiness rows that open their place (lineup, setlist, rider, contract).
  const readinessOpen: Partial<Record<ReadinessKey, () => void>> = {
    lineup: memberCount > 0 ? () => setActiveSheet('lineup') : undefined,
    setlist: setlistSongs.length > 0 ? () => setActiveSheet('setlist') : undefined,
    lyrics: setlistSongs.length > 0 ? () => setActiveSheet('setlist') : undefined,
    rider: showRiderStage ? () => setRiderOpen(true) : undefined,
    // Admins only (the row is there only for them).
    contract: onOpenContract && isAdmin ? () => guardUnsaved(() => onOpenContract(gigContract === null)) : undefined,
  };


  /** Who can't, with nobody in their place yet. */
  const emptyPlaces = resolvedMembers.filter((m) => m.status === 'declined' && !coverOf(m));
  // The places with somebody in them, a booked sub's yes included.
  const confirmedExact = resolvedMembers.filter(placeTaken).length;
  // Follows the admin's edits while they wait for Save (new songs count 0 until saved).
  const songSeconds = (
    setlistDraft.dirty
      ? setlistDraft.sets.filter((s) => !s.spare).flatMap((s) => s.songs.map((sg) => (sg.source?.duration as string | undefined) ?? sg.picked?.duration))
      : inPlay(setlistSongs).map((s) => s.duration)
  ).map((d) => parseDurationSeconds(d));
  const totalSongSeconds = songSeconds.reduce((a, b) => a + b, 0);
  // The total is only of the lengths that are known, and says how many are not.
  const noLength = totalSongSeconds > 0 ? songSeconds.filter((n) => n === 0).length : 0;
  const noLengthText = noLength === 0 ? '' : noLength === 1 ? t('1 with no length') : t('{count} with no length', { count: noLength });
  // Band admin: reorder, add and remove songs right here (setlists are admin-only, 074).
  /** A rehearsal's songs, by the same name on the page and in the sheet. */
  const songsTitle = rehearsalSongsTitle(isPast ? null : occurrenceDate(event.date) ?? null, event.time, t);
  // Rehearsals (focus songs) and past gigs too, in the setlist sheet.
  const canEditSetlist =
    isAdmin && !isPersonalGig && !isQuote && !!event.band_id && !!event.eventId && !setlistError &&
    // Every row must name its song, or saving would drop it.
    setlistSongs.every((s) => !!s.songId);
  // Song counts in the titles follow the edits while they wait for Save.
  const shownSongs = canEditSetlist ? setlistDraft.sets.reduce((n, s) => n + (s.spare ? 0 : s.songs.length), 0) : numSongs;
  // What the overview and the read-only sheet show: the edits waiting for Save, else the saved setlist.
  // (No hook here: EventDetail returns early above.)
  const songReads = new Map(scoredSongs.map((s) => [
    s.songId,
    s.lyrics?.trim() ? 'lyrics' as const : hasSomethingToRead(s) ? 'chart' as const : undefined,
  ]));
  const previewSongs: PreviewSong[] = (canEditSetlist
    ? setlistDraft.sets
        .filter((set) => set.songs.length > 0)
        .flatMap((set, i) =>
          set.songs.map((sg) => ({ ...((sg.source ?? sg.picked ?? {}) as Partial<PreviewSong>), title: sg.title, artist: sg.artist, songId: sg.songId, setNumber: i + 1, setName: set.name, spare: set.spare })),
        )
    : setlistSongs
  ).map((s: PreviewSong) => ({ ...s, reads: s.songId ? songReads.get(s.songId) : undefined }));
  // The same songs as drawn: their length, as saved.
  const displaySongs = inPlay(previewSongs).map((s) => ({ title: s.title, seconds: parseDurationSeconds(s.duration), setNumber: s.setNumber, setName: s.setName }));
  /** The setlist sheet: the editor ('edit', admins) or the whole list read-only ('view', "+ N more songs"). */
  const openSetlistSheet = (mode: 'edit' | 'view') => {
    setSetlistViewOnly(mode === 'view');
    setActiveSheet('setlist');
  };
  // With no songs there is nothing to read: who may add them does.
  const setlistEditorShown = canEditSetlist && (!setlistViewOnly || setlistDraft.dirty || shownSongs === 0);
  const gigSetlist = setlistView({
    songs: previewSongs,
    setlistId: event.setlistId,
    bandId: event.band_id,
    bandName: bands.find((b) => b.id === event.band_id)?.name || event.band_name,
    userId: currentUserId,
    eventId: event.eventId,
    gig: { title: event.title, date: event.date ? formatEventDateShort(occurrenceDate(event.date) ?? event.date) : undefined },
    isAdmin,
    dirty: setlistDraft.dirty,
    onOpenSong: openSongPage,
    onNewRehearsal: onNewRehearsal && ((...args: Parameters<NonNullable<typeof onNewRehearsal>>) => outOfSheet(() => onNewRehearsal(...args))),
    // Somebody else plays in this band (the word for members on an older app).
    others: (bands.find((b) => b.id === event.band_id)?.members ?? []).filter((m: { is_active?: boolean }) => m.is_active !== false).length > 1,
  });
  /** The buttons of the setlist being read: Play setlist, and Edit for who may. */
  // A list that can't be edited here (a row with no song) is edited on the Edit page, as before.
  const editOnPage = !canEditSetlist && isAdmin && onEdit && !setlistError ? () => outOfSheet(onEdit) : undefined;
  const setlistActions = (head?: boolean) => gigSetlist.actions({
    onEdit: canEditSetlist ? () => setSetlistViewOnly(false) : editOnPage,
    // The Edit page: the name the section's EDIT always had.
    editName: canEditSetlist ? undefined : `${t('EDIT')}: ${t('SETLIST')}`,
    head,
  });
  // Not loaded and no copy on the device (233): the cards on this page say
  // what the sheet says, never "no songs" or a count of 0 (233 review, item 6).
  const setlistUnloaded = setlistError && previewSongs.length === 0 && !setlistLoading;
  // With no signal nothing went wrong: said quietly, and read by itself when it is back.
  const setlistNoSignal = <NoSignal className="py-4">{t('No signal. Open this setlist once with signal and it stays on this device.')}</NoSignal>;
  const setlistLoadErrorCard = !online ? setlistNoSignal : (
    <div className="bg-card rounded-[16px] p-4 flex flex-wrap items-center justify-between gap-3" role="alert">
      <span className="bw-body-md inline-flex items-center gap-2 min-w-0">
        <AlertCircle className="w-4 h-4 text-foreground shrink-0" />
        {t("Couldn't load the setlist")}
      </span>
      <PillButton variant="outline" size="sm" fullWidth={false} icon={<RotateCcw className="w-4 h-4" />} onClick={retrySetlist}>
        {t('Try again')}
      </PillButton>
    </div>
  );
  const chatLabel = isRehearsal ? t('REHEARSAL CHAT') : t('EVENT CHAT');

  // ─── RSVP ───
  // Pending gig invite: accept / decline card (unchanged).
  const showRsvpCard =
    !gigCancelled && !isPast && !isPersonalGig && !isRehearsal && isPending && !!onAccept && !!onDecline;
  // Asked again for a moved gig: what changed is read before the answer, not only after a yes.
  const movedSince = showRsvpCard && !event.seriesId && eventType === 'gig' ? askedAgainChanges(notices, event) : [];
  const movedWords = (side: 'before' | 'now') => movedSince.map((c) => (c.key === 'date' ? dateName(parseLocalDate(c[side]), { weekday: 'short', month: 'short', day: 'numeric' }) : formatEventTime(c[side]))).join(', ');
  // Rehearsal (Figma 22:895): always visible to invited members, current answer selected.
  const showRehearsalRsvp =
    isRehearsal &&
    !cancelledDate &&
    !isPast &&
    !isPersonalGig &&
    (canRespond ?? !isAdmin) &&
    (!!onRespond || (!!onAccept && !!onDecline));
  // Band gig with an older "maybe" (Maybe is no longer offered): ask for I'm in / I can't.
  const showGigMaybeRsvp =
    eventType === 'gig' &&
    !gigCancelled &&
    !isPast &&
    !isPersonalGig &&
    !isAdmin &&
    userResponse === 'maybe' &&
    (!!onRespond || (!!onAccept && !!onDecline));
  // An answer still to give sits in a bar fixed to the bottom of the event
  // (P3, 28 Nov): on a phone the card under the hero needed a scroll.
  const rehearsalPending = showRehearsalRsvp && !nightOut && (userResponse === 'pending' || userResponse === 'maybe');
  // An answer still waiting on this phone is said as sending, never as saved.
  const sendingAnswer = nightOut
    ? !online && waitingNights(currentUserId).some((r) => r.event_id === event.eventId && r.night === nightShown) ? t('{answer} · sends when you’re online', { answer: cantNightText(nightShown!) }) : null
    : rsvpWaiting
    ? t('{answer} · sends when you’re online', { answer: rsvpWaiting === 'confirmed' ? t("I'm in") : t("I can't") })
    : null;
  // Case 77: a band gig I said yes to shows my answer (the page stays open on it), admins who
  // are in the lineup too. One waiting to be sent shows on any page without the rehearsal card.
  const showGigAnswered =
    !isPast &&
    !gigCancelled &&
    !isPersonalGig &&
    (isAdmin ? canRespond === true : canRespond !== false) &&
    (sendingAnswer ? !showRehearsalRsvp : eventType === 'gig' && !isQuote && !event.seriesId && userResponse === 'accepted');
  const showAnswerBar = showRsvpCard || showGigMaybeRsvp || rehearsalPending;
  // Phones: what the event holds is on the first screen, one tap from each part (tablets have it in tabs).
  const detailTiles = !tab && !isPersonalGig && !isQuote && !!event.band_id;
  // U2.2 · The page follows time: one primary at the bottom. Before the gig
  // what is missing, on the day the Stage / live-mode entry (the same
  // gesture, moved from the header icon), after it "Mark as sent".
  const primaryOpen: Partial<Record<ReadinessKey, () => void>> = {
    ...readinessOpen,
    // An admin can start an empty setlist, and set a missing time or venue.
    setlist: canEditSetlist ? () => setActiveSheet('setlist') : readinessOpen.setlist,
    lineup: readinessOpen.lineup ?? (canEditOverview ? () => openEdit('lineup') : undefined),
    time: canEditOverview ? () => openEdit('event') : undefined,
    venue: canEditOverview ? () => openEdit('venue') : undefined,
  };
  const owedMembers = activeMembers.filter((m) => isOwedPayout(m));
  const myTodos = !isAdmin && currentUserId ? shownTasks.filter((x) => !x.is_completed && x.assignee_ids?.includes(currentUserId)) : [];
  // A cancelled gig (#75) has nothing next to do: its card offers Put the gig back.
  const noSongsYet = numSongs === 0 && !setlistLoading && !setlistError;
  // A setlist changed and not saved: its own bar has the page's one thing to do, Save (Live is in the head meanwhile).
  const setlistUnsaved = setlistDraft.dirty && activeSheet !== 'setlist';
  // Who plays it: days before the page is there to be read; on the day the way there, then Live.
  const memberButton = memberGig && isGigDay ? dayButton(gigSteps, dayNow, { directions: hasValidLocation, live: canStage }) : null;
  // Alone before, with its songs; together from half an hour before the rehearsal, or as soon as somebody starts it.
  const sessionOn = rehearsalSession.status === 'live' || rehearsalSession.status === 'paused';
  // Not on a night I can't make: until somebody starts it, its songs are to go over alone.
  const together = isGigDay && (!isRehearsal || sessionOn || (!nightOut && rehearsalSession.status !== 'ended' && rehearsingNow(gigSteps, dayNow)));
  const firstSong = setlistSongs.find((s) => !!s.songId)?.songId;
  const practice = canStage && openSongPage && firstSong ? () => { haptic.tap(); openSongPage(firstSong, true); } : undefined;
  const primary: EventPrimary | null = gigCancelled || cancelledDate || setlistUnsaved ? null : memberGig ? (memberButton ? { kind: memberButton } : null) : eventPrimary({
    past: isPast,
    liveDay: isGigDay,
    canStage,
    apart: isRehearsal && !together,
    practice: isRehearsal && !!practice,
    isAdmin,
    bandGig: eventType === 'gig' && !isPersonalGig && !!event.band_id,
    readiness: showReadiness && readinessLoaded ? readiness : null,
    openable: new Set(
      (Object.keys(primaryOpen) as ReadinessKey[]).filter((k) => !!primaryOpen[k]),
    ),
    // Locked shares (221) are not the next thing to do: the client's balance is.
    owed: isAdmin && paidSupported && !payoutsLocked ? owedMembers : [],
    // Only once the lineup is in: who is still owed comes first.
    clientOwes: feeSet && !clientPaid && (canAskBalance || canMarkPaid) && !membersLoading && !membersError,
    // A member on the gig: their own to-dos, then the songs to go over.
    mine: !isAdmin && showReadiness && userResponse === 'accepted' ? { todos: myTodos.length, songs: onOpenSong ? numSongs : 0 } : undefined,
    answerPending: showAnswerBar,
    pickSongs: noSongsYet && shownSongs === 0 && canEditSetlist && !pollSongsLeft,
  });
  // iPhone Duo: Live joins the rail's Side Actions, unless it is the page's own button at the
  // bottom, as on every other device (2.0: on the day a play sign with no words was all there was).
  // The quiet one at the top: Live all the day of a gig, Rehearse at a rehearsal; before that Practice, with songs to go over.
  // Who plays it has it all the day of a gig too: the leader may have opened it already, and this page does not listen.
  const headDoes = !canStage || notForMe || primary?.kind === 'live' || primary?.kind === 'practice' ? null : together || (late && !nightOut) ? 'live' : practice ? 'practice' : null;
  const headRun = headDoes === 'live'
    ? () => {
        haptic.medium();
        openLive();
      }
    : headDoes === 'practice' ? practice : undefined;
  const headLabel = headDoes === 'practice' ? t('Practice') : openStageLabel;
  const stageInRail = useRailAction(
    headRun,
    {
      label: headLabel,
      icon: <Play />,
      pane: true,
      prominent: isGigDay || late,
    },
  );
  if (notForMe) return null;
  const stillOpen = readiness.items.filter((i) => !i.done);
  const openNames = stillOpen.map((i) => primaryItemName(i.key, t)).join(', ');
  /** Its one or two large words, what they are about (the line above), the whole sentence for a screen reader. */
  const primaryText: { title: string; sub: string; spoken?: string } | null = !primary
    ? null
    : primary.kind === 'directions'
    ? { title: t('Directions'), sub: [venueShown, event.venueCity].filter((x, i, all) => x && all.indexOf(x) === i).join(', '), spoken: t('Directions to {place}', { place: fullLocationQuery }) }
    : primary.kind === 'practice'
    ? { title: t('Practice'), sub: [numSongs === 1 ? t('1 song') : t('{count} songs', { count: numSongs }), totalSongSeconds > 0 ? durationLabel(Math.round(totalSongSeconds / 60), t) : ''].filter(Boolean).join(' · ') }
    : primary.kind === 'live'
      ? {
          title: stageName,
          spoken: openStageLabel,
          // By role (audit 12-15 C-9): a member opening Live opens nothing for the band.
          sub: noSongsYet
            ? t('No songs yet')
            : liveLine({ leads: canLead, online, bluetooth: stageBleReady(event.eventId), rehearsal: isRehearsalLive }),
        }
      : primary.kind === 'pickSongs'
        ? { title: t('Pick songs'), sub: t('No songs yet') }
      : primary.kind === 'pay'
        ? {
            title: t('Mark as sent'),
            sub:
              primary.count === 1
                ? t('{amount} to 1 musician', { amount: formatCurrencyExact(primary.amount) })
                : t('{amount} to {count} musicians', { amount: formatCurrencyExact(primary.amount), count: primary.count }),
          }
        : primary.kind === 'clientPay'
        ? { title: t('Money'), sub: `${t('The client')} · ${clientGap?.unsettled ? t('Not settled') : t('Not paid yet')}` }
        : primary.kind === 'todos'
        ? {
            title: t('See list'),
            sub: `${primary.count === 1 ? t('1 to-do for you') : t('{count} to-dos for you', { count: primary.count })}: ${myTodos.map((x) => x.title).join(', ')}`,
          }
        : primary.kind === 'songs'
        ? {
            title: t('See songs'),
            sub: [numSongs === 1 ? t('1 song') : t('{count} songs', { count: numSongs }), totalSongSeconds > 0 ? durationLabel(Math.round(totalSongSeconds / 60), t) : ''].filter(Boolean).join(' · '),
          }
        : {
            // The list of what is open, each with its way there (or Skip): it opens on a phone, and is on the page
            // on a tablet or a computer. The second line says what is in it.
            title: t('See list'),
            spoken: t('See what’s open'),
            sub: stillOpen.length === 1 ? t('1 to do: {what}', { what: openNames }) : t('{count} to do: {what}', { count: stillOpen.length, what: openNames }),
          };
  const answerByDate = dayBefore(event.date);
  const answerByDays = daysUntil(answerByDate);
  /** One answer for all its dates (one lineup row for the series). */
  const answersSeries = isRehearsal && !isPersonalGig && seriesSeen(event)?.repeats === true;
  const rsvpCaption =
    answerByDate && answerByDays != null && answerByDays >= 0
      ? t('Answer by {date} so the admin can confirm the room.', { date: formatDayShort(answerByDate) })
      : undefined;
  // Members of a rehearsal: one chat button (Drop out is in Options).
  const memberRehearsal = isRehearsal && !isAdmin && !isPersonalGig;
  // Here for a to-do, not in the lineup: the event's chat is for the lineup, its admins and who created it (181, 193).
  const outsideLineup =
    !isAdmin && !isPersonalGig && canRespond === false && event.createdBy !== currentUserId && !!dbMembers && !membersError && !dbMembers.some((m) => m.userId === currentUserId);
  const inChat = isAdmin || (userResponse === 'accepted' && !outsideLineup);

  // ─── Rehearsal studio cost ───
  // "TBD" stands for no place: it is not the room's name.
  const roomLabel = shortPlace(event.venueName || event.location).replace(/^TBD$/i, '');
  const rehearsalLasts = windowMinutes(event.time, event.endTime);
  const goingCount = confirmedExact;
  // Admins see it (and set it) on a free rehearsal too.
  const showStudioCost = isRehearsal && !isPersonalGig && (bandFeeNum > 0 || canEditOverview);

  // The day of the gig (2.0): the page opens on the next step, the address and what to bring.
  const dayView = isGigDay && !isPast && !isRehearsal && !isQuote && !gigCancelled && eventType === 'gig' && userResponse !== 'declined';
  // My yes to a gig is a chip by the title: the room goes to the gig itself (dropping out is in Options).
  const answerInHero = showGigAnswered && !sendingAnswer && !gigCancelled;
  // A rehearsal, and a gig on its day, say who is coming in one line: names only for who is missing.
  const lineupInLine = (isRehearsal || dayView) && !isPersonalGig;

  // The look of 2.0: a band's gig on a phone. The date is the page's one large thing, the times and the setlist share a display.
  // Tablets and computers: the same, with their tabs.
  const strongTabs = !!tab && !isPersonalGig && !isQuote;
  const strongGig = (detailTiles || strongTabs) && eventType === 'gig';
  // On its day the large thing is the time that comes next (GigDayCard), not the date.
  // A rehearsal's page, a gig not confirmed yet and a personal gig start the same way, on the folded Duo too.
  const strongHero = (strongGig || isRehearsal || isQuote || isPersonalGig) && !dayView;
  // My answer to a rehearsal is a fact beside its hours, with Change (as "You're in" is on a gig); still to give, it is the bar.
  const answerBesideHours = strongHero && showRehearsalRsvp && !rehearsalPending && !sendingAnswer;
  const strongTitle = tab ? [40, 34, 28, 24, 21] : [28, 24, 21];
  const heroChipStyle: React.CSSProperties = { backgroundColor: theme.accentFg, color: theme.accentColor };

  // ─── For the band, then Client (a band's gig); Notes (a personal one) ───
  // The client is the managers' business (078): a member never sees it, even
  // when cached data from an earlier admin session still carries it.
  const clientRows = isAdmin && !isPersonalGig
    ? [
        { key: 'name', label: t('Client'), value: event.clientName ?? '' },
        { key: 'phone', label: t('Phone'), value: event.clientPhone ?? '', href: `tel:${(event.clientPhone ?? '').replace(/\s+/g, '')}` },
        { key: 'email', label: t('Email'), value: event.clientEmail ?? '', href: `mailto:${event.clientEmail ?? ''}` },
      ].filter((r) => r.value.trim())
    : [];
  const showNotesSection = !isRehearsal && !isQuote;
  // A personal gig's notes are written on its Edit page.
  const editNotes = isPersonalGig ? onEdit : undefined;

  // The fee's pencil: its card editor (band gigs), else the Edit page.
  const editFee = canEditOverview ? (lineupReady ? () => openEdit('fee') : undefined) : onEdit;

  // Lineup header action: admins edit the lineup, others open the details.
  const lineupAction =
    canEditOverview && lineupReady
      ? { label: t('EDIT'), run: () => openEdit('lineup') }
      : isAdmin && onEdit && !isPast && !canEditOverview
      ? { label: t('EDIT'), run: onEdit }
      : !isRehearsal
        ? { label: t('DETAILS'), run: () => setActiveSheet('lineup') }
        : null;

  // A repeating rehearsal: this date only, or the whole series (audit 05 #4).
  const repeatingRehearsal = isRehearsal && !!event.is_recurring && !!event.recurrence_rule;

  // A fact, not a button: words, no pill (2.0). They take the hero's own text color.
  const chip = (label: React.ReactNode, key?: React.Key, extra?: string) => (
    <span key={key} className={cn('bw-label-sm inline-flex items-center gap-1 whitespace-nowrap [.bw-large-text_&]:whitespace-normal [.bw-large-text_&]:max-w-full', extra)}>
      {label}
    </span>
  );

  const settingLabels: Record<string, string> = { INDOOR: t('INDOOR'), OUTDOOR: t('OUTDOOR'), HYBRID: t('HYBRID') };
  const settingRaw = event.indoorOutdoor?.toUpperCase();
  const settingShown = settingRaw ? settingLabels[settingRaw] ?? settingRaw : undefined;

  // For the band, and whether the night is indoors or out: who plays reads it here.
  const bandRows = [...forBandRows(event, t), ...(settingShown ? [{ key: 'setting', label: t('Setting'), value: settingShown }] : [])];
  const hasBandFacts = bandRows.length > 0 || !!event.notes?.trim();

  const editTimes = canEditOverview ? () => openEdit('event') : undefined;

  // Time tiles (none on quotes): a personal gig in Laptop pose shows them on the Display with
  // the title (index.css: .bw-ed-times-hero), the rest of the time on the sheet.
  // Dec 20 feedback 111: a personal gig has no call-time field: no "CALL TBD"
  // for it, only a call time it really has.
  const personalCall = isPersonalGig && !!event.loadInTime;
  const tileCount = eventType === 'gig' && !isPersonalGig ? 1 + [event.loadInTime, event.soundcheckTime, venueTimes.doors, venueTimes.curfew].filter(Boolean).length : 3;
  const timeCols = tileCount === 1 ? 'grid-cols-1' : tileCount === 2 || tileCount === 4 || (isPersonalGig && !personalCall) ? 'grid-cols-2' : 'grid-cols-3';
  const timeTiles = !isQuote && !isRehearsal ? (
    <div {...spot('details')} data-spot-around className={cn('grid gap-2', timeCols)}>
      {isPersonalGig ? (
        <>
          {personalCall && <TimeTile label={t('CALL')} value={loadInTime} />}
          <TimeTile label={t('START')} value={showTimeShown} />
          <TimeTile label={t('END')} value={endTimeFormatted || t('TBD')} />
        </>
      ) : eventType === 'gig' ? (
        <>
          {event.loadInTime && <TimeTile part="load-in / soundcheck" label={t('LOAD-IN')} value={loadInTime} onEdit={editTimes} editLabel={t('Edit date & times')} />}
          {event.soundcheckTime && <TimeTile part="load-in / soundcheck" label={t('SOUNDCHECK')} value={soundCheckTime} onEdit={editTimes} editLabel={t('Edit date & times')} />}
          {venueTimes.doors && <TimeTile label={t('Doors').toLocaleUpperCase()} value={formatEventTime(venueTimes.doors)} onEdit={editTimes} editLabel={t('Edit date & times')} />}
          <TimeTile part="time" label={t('SHOW')} value={showTimeShown} onEdit={editTimes} editLabel={t('Edit date & times')} />
          {venueTimes.curfew && <TimeTile label={t('Curfew').toLocaleUpperCase()} value={formatEventTime(venueTimes.curfew)} onEdit={editTimes} editLabel={t('Edit date & times')} />}
        </>
      ) : (
        <>
          <TimeTile label={t('SHOW TIME')} value={showTimeShown} />
          <TimeTile label={t('SETTING')} value={settingShown || t('TBD')} text />
          <TimeTile
            label={event.guests ? t('GUESTS') : t('STATUS')}
            value={event.guests ? t('{count} PAX', { count: event.guests }) : typeLabels[eventType]}
            text
          />
        </>
      )}
    </div>
  ) : null;

  // The hero top bar's actions, also on the pinned bar.
  const topBarActions = (pinned: boolean) => (
    <>
      <AcademyHelpButton
        article={isPersonalGig ? 'personal-gigs' : isRehearsal ? 'the-rehearsal-page' : isQuote ? 'quotes-overview' : 'gig-workspace'}
        variant="event"
        // Pinned on a phone the room is the gig's name: the help is at the top of the page.
        className={cn('ml-auto', pinned && 'max-[479px]:hidden')}
      />
      {/* On the day the Stage entry is the bottom primary instead (U2.2). */}
      {headRun && !stageInRail && (
        <button
          type="button"
          onClick={headRun}
          aria-label={headLabel}
          className="h-11 pl-3 pr-4 rounded-full border-[1.5px] border-current flex items-center justify-center gap-1 shrink-0 active:scale-[var(--press-scale)] transition-transform cursor-pointer"
          // Quiet beside Pick songs.
          style={isGigDay && !memberGig && primary?.kind !== 'pickSongs' ? heroChipStyle : undefined}
        >
          {/* A visible word (audit 12-15 C-9): a bare Play triangle read as "play the audio". */}
          <Play className="w-4 h-4" />
          <span aria-hidden className="bw-label-sm">{headDoes === 'practice' ? t('Practice') : stageName}</span>
        </button>
      )}
      {/* Edit, calendar, revert, delete / drop out: one Options sheet (U2.2). */}
      {optionActions.length > 0 && !optionsInRail && <OptionsButton variant="event" onClick={openOptions} />}
    </>
  );
  // Pinned while the page is scrolled; the iPhone Duo has these in its rail.
  const pinnedBar = topBarPinned && !railChrome;
  // A stage nobody saved is only the app's suggestion: not a fact of this gig.
  const riderInputs = riderStage.isSuggestion ? 0 : riderStage.stage?.inputs.length ?? 0;
  const riderPlot = !riderStage.isSuggestion && !!riderStage.stage?.plots.some((p) => p.items.length > 0);
  // Read and empty is "Not set up yet"; not read is not a fact (no signal).
  const riderFact =
    [
      riderStage.rider ? t('Rider v{version}', { context: 'tile', version: riderStage.rider.version }) : null,
      riderInputs ? (riderInputs === 1 ? t('1 input') : t('{count} inputs', { count: riderInputs })) : riderPlot && !riderStage.rider ? t('Stage plot') : null,
      // On a small phone it breaks at the dot, never inside "13 inputs".
    ].filter((x): x is string => !!x).map((x) => x.replace(/ /g, '\u00a0')).join('\u00a0· ') || (riderStage.stageRead && riderStage.riderRead ? t('Not set up yet') : riderStage.settled ? t('Not loaded') : null);
  // Nothing set up, and only an admin can: a member gets no box that leads nowhere.
  const riderShown = showRiderStage && !riderHidden && (isAdmin || !!riderStage.rider || riderInputs > 0 || riderPlot || (riderStage.settled && !(riderStage.stageRead && riderStage.riderRead)));
  // Phones (tablets have these as tabs): jump to a section of a band gig.
  // Same order as the sections down the page (setlist, rider, fee card) and as
  // the tablets' tabs, so each chip goes further down than the one before it
  // (owner 12-12: Setlist jumped to the bottom and Money, the last chip, to the top).
  const jumpTargets: { key: JumpKey; label: string }[] =
    !tab && !isPersonalGig && !isQuote && !isRehearsal && !memberGig
      ? [
          { key: 'overview', label: t('OVERVIEW') },
          { key: 'setlist', label: t('SETLIST') },
          ...(riderShown ? [{ key: 'rider' as const, label: t('RIDER & STAGE') }] : []),
          // The band's money: admins only (members see their own fee at the same place).
          ...(isAdmin ? [{ key: 'money' as const, label: t('MONEY') }] : []),
        ]
      : [];


  const setlistFact =
      setlistUnloaded
        ? t('Not loaded')
        : setlistLoading && previewSongs.length === 0
          ? null
          : previewSongs.length === 0
            ? t('No songs yet')
            : [
                shownSongs === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: shownSongs }),
                totalSongSeconds > 0 ? durationLabel(Math.round(totalSongSeconds / 60), t) : '',
                noLengthText,
              ].filter(Boolean).join(' · ');
  // Black is where music is: with no songs yet, the times and the setlist stay in their tiles.
  const showMusic = strongGig && previewSongs.length > 0 && !setlistUnloaded;
  // The night's times, all with one pencil: only the ones that are set.
  const nightTimes: DisplayTime[] = [
    ...(event.loadInTime ? [{ key: 'loadIn', label: t('LOAD-IN'), value: loadInTime, spot: spot('details', null, 'load-in / soundcheck') }] : []),
    ...(event.soundcheckTime ? [{ key: 'soundcheck', label: t('SOUNDCHECK'), value: soundCheckTime, spot: spot('details', null, 'load-in / soundcheck') }] : []),
    ...(venueTimes.doors ? [{ key: 'doors', label: t('Doors').toLocaleUpperCase(), value: formatEventTime(venueTimes.doors) }] : []),
    { key: 'show', label: t('SHOW'), value: showTimeShown, spot: spot('details', null, 'time') },
    ...(endTimeFormatted ? [{ key: 'end', label: t('END'), value: endTimeFormatted }] : []),
    ...(venueTimes.curfew ? [{ key: 'curfew', label: t('Curfew').toLocaleUpperCase(), value: formatEventTime(venueTimes.curfew) }] : []),
  ];
  const musicDisplay = showMusic ? (
    <div {...(memberGig && !tab ? {} : spot('details'))} data-spot-around className={cn(dayView && !(memberGig && !tab) && '-mt-4')}>
      <MusicDisplay
        fact={setlistFact}
        detail={[totalSongSeconds > 0 ? durationLabel(Math.round(totalSongSeconds / 60), t) : '', noLengthText].filter(Boolean).join(' · ')}
        onOpenSetlist={tab ? (tab === 'setlist' ? undefined : () => setGigTab('setlist')) : () => openSetlistSheet(previewSongs.length > 0 ? 'view' : 'edit')}
        songs={displaySongs}
        onEditTimes={editTimes}
        // The day of the gig has its own card for them, with what comes next.
        times={dayView || (memberGig && !tab) ? [] : nightTimes}
      />
    </div>
  ) : null;
  // ─── The gig for who plays it (review of 2.0, points 1 to 3) ───
  // There, on its day: the night's setlist goes right under the times, the trip is over.
  const there = memberGig && dayView && atTheVenue(gigSteps, dayNow);
  const onTheWay = memberGig && dayView && !there;
  // The admin's way there: on the same days as a member's tile, and gone once at the venue.
  const adminThere = adminPlays && dayView && atTheVenue(gigSteps, dayNow);
  const plays = setsWords(event.setCount, event.performanceMinutes, t).split(' · ');
  const meal = mealWords(event.mealIncluded, event.mealTime, event.mealPlace, t).split(' · ');
  const dress = dressWords(event.dressCode, t);
  const thereWords = onSiteWords(event.onSite, t);
  // Who answers the phone on the day: who the rider names, else an admin with a number. Never myself.
  const myName = resolvedMembers.find((m) => m.userId && m.userId === currentUserId)?.name;
  const adminToCall = (bands.find((b) => b.id === event.band_id)?.members ?? [])
    .filter((m) => m.role === 'admin' && m.is_active !== false && m.user_id !== currentUserId)
    .map((m) => ({ name: m.profile?.full_name ?? '', phone: ((m.profile as { phone?: string | null } | null)?.phone ?? '').trim() }))
    .find((m) => m.phone);
  const dayContact: GigContact | null =
    showInfo?.contactPhone && showInfo.contactName !== myName
      ? { name: showInfo.contactName || showInfo.contactPhone, does: showInfo.contactRole, phone: showInfo.contactPhone }
      : adminToCall
        ? { name: adminToCall.name || adminToCall.phone, phone: adminToCall.phone }
        : null;
  const howIn = event.arrivalNotes?.trim() || '';
  const showsWayIn = memberGig && dayView && stillToGetIn(gigSteps, dayNow) && (!!howIn || !!dayContact);
  // What the tiles above don't say.
  const bandRest = memberGig ? bandRows.filter((r) => r.key === 'guests' || r.key === 'setting' || (r.key === 'arrival' && !showsWayIn)) : [];
  const hasBandCard = bandRest.length > 0 || !!event.notes?.trim();
  // One that repeats: on the next night I can make.
  const myRehearsals = gigRehearsals.flatMap((r) => { const date = myNight(allEvents?.find((e) => e.eventId === r.id), r.date); return date ? [{ ...r, date }] : []; });
  const toRehearse = memberGig ? myRehearsals.filter((r) => (dayView ? r.date === todayYmd : r.date >= todayYmd || !isGigOver({ date: r.date, start: r.time, end: r.end, band: event.band_id }))) : [];
  const evening = (gigSteps.find((s) => s.key === 'show')?.at.getHours() ?? 0) >= 17;
  const feeTile = myFeeNotRead ? t('Not loaded') : feeShownValue;
  const memberTiles = memberGig ? (
    <>
      {plays[0] && <DetailTile testId="tile-play" label={t('On stage')} value={plays[0]} sub={plays[1]} onOpen={previewSongs.length > 0 ? () => (tab ? setGigTab('setlist') : openSetlistSheet('view')) : undefined} />}
      {!dayView && <DetailTile testId="tile-money" label={t('Your fee')} value={feeTile} warn={myFeeNotRead} spot={payoutToConfirm ? undefined : spot('fee')} onOpen={() => setActiveSheet('fee')} />}
      {!dayView && <GettingThereTile trip={trip} onOpen={() => setTripOpen(true)} />}
      {dress && <DetailTile testId="tile-dress" label={t('Dress code')} value={dress} />}
      <GigKitSection tile eventId={event.eventId!} bandId={event.band_id!} canEdit={false} day={dayView} there={thereWords} />
      {meal[0] && <DetailTile testId="tile-meal" label={t('Meal')} value={meal[0]} sub={meal[1]} />}
    </>
  ) : null;
  const memberTop = memberGig ? (
    <section data-testid="gig-for-you" aria-label={t('For you')} className={cn('flex flex-col gap-2', dayView && !tab && '-mt-4', spanAll)}>
      {/* The night's times, by themselves: the setlist comes after what is mine. */}
      {!tab && !dayView && showMusic && (
        <div {...spot('details')} data-spot-around className={cn(DISPLAY, 'rounded-[24px] overflow-hidden')}>
          <TimesRow times={nightTimes} />
        </div>
      )}
      {onTheWay && <GettingThereTile wide={!(trip.otherFirst && trip.start)} trip={trip} onOpen={() => setTripOpen(true)} />}
      {showsWayIn && <GettingInCard how={howIn} contact={dayContact} />}
      {toRehearse.map((r) => <GigRehearsalTile key={r.id} rehearsal={r} today={todayYmd} onOpen={onOpenRehearsal ? () => onOpenRehearsal(r.id, r.date) : undefined} />)}
      {dayView && <HomeLabel className="mt-4 mb-1 [&:has(+nav:empty)]:hidden">{evening ? t('Tonight') : t('Today')}</HomeLabel>}
      {/* A notice about the sets, the dress code or the meal lights the tiles, unless the notes have a card. */}
      <nav aria-label={t('Details')} data-testid="detail-tiles" {...(hasBandCard ? {} : spot('notes'))} data-spot-around className={cn('grid gap-2 grid-cols-2 empty:hidden', tab ? '@min-[700px]:grid-cols-3' : '[&>*:first-child:nth-last-child(odd)]:col-span-2')}>
        {memberTiles}
      </nav>
    </section>
  ) : null;
  const memberRows = memberGig
    ? [
        ...(!showMusic ? [{ key: 'setlist', label: t('Setlist'), value: setlistFact, onOpen: () => (tab ? setGigTab('setlist') : openSetlistSheet('view')), spot: spot('setlist') }] : []),
        {
          key: 'lineup', label: t('Lineup'), onOpen: () => setActiveSheet('lineup'), spot: spot('lineup'),
          value: membersLoading && !dbMembers ? null : membersError && !dbMembers ? t('Not loaded') : memberCount === 0 ? t('Nobody yet') : t('{done} of {total} going', { done: confirmedExact, total: memberCount }),
        },
        ...(riderShown ? [{ key: 'rider', label: t('Rider & stage'), value: riderFact, onOpen: () => (tab ? setGigTab('rider') : setRiderOpen(true)) }] : []),
        ...(inChat ? [{ key: 'chat', label: t('Event chat'), value: '', onOpen: () => void openChat() }] : []),
        ...(dayView ? [{ key: 'fee', label: t('Your fee'), value: feeTile, onOpen: () => setActiveSheet('fee'), spot: payoutToConfirm ? undefined : spot('fee') }] : []),
        ...(canDropOut && !sendingAnswer ? [{ key: 'answer', label: t('Your answer'), value: t("You're in"), onOpen: () => setAsk('drop') }] : []),
      ]
    : [];
  // The page's sections, each written once; sectionOrder says what comes first (2.0).
  const inLine = lineupInLine && resolvedMembers.length > 0 && !(membersLoading && !dbMembers);
  // Everyone is in: the tile says it, and there is no name to show. A sub is one: who plays for whom.
  const allGoing = resolvedMembers.every((m) => m.status === 'confirmed') && !membersStale && !lineupSavedAt && !membersError;
  const showTodos = !isPersonalGig && !!event.eventId && !!event.band_id && (shownTasks.length > 0 || canEditOverview || !!eventTasksError);
  const memberSetlist = memberGig && !tab && showMusic ? <div {...spot('setlist')} data-spot-around className={cn(there && '-mt-4')}>{musicDisplay}</div> : null;
  const sections = {
    // With tabs it sits in their block.
    member: !tab && memberTop,
    memberMusic: (
      <>{!there && memberSetlist}</>
    ),
    band: (
      <>{memberGig && inOverview && <GigBandList rows={memberRows} />}</>
    ),
    personal: (
      <>
        {/* ─── PERSONAL GIG: conflict + privacy ─── */}
        {isPersonalGig && bandConflict && (
          bandConflict.subOf ? (
            // Played as a sub: said to me, with no admin of mine to tell.
            <div className="bg-card rounded-[16px] p-5"><AlsoThatDay what={[bandConflict.title, clockLabel(bandConflict.time)].filter(Boolean).join(' · ')} /></div>
          ) : <ScheduleConflictCard conflict={bandConflict} onNotify={onNotifyConflict} />
        )}
        {isPersonalGig && <PersonalPrivacyCard />}
      </>
    ),
    readiness: (
      <>
        {/* ─── SHOW READINESS (upcoming band gig) ─── */}
        {/* Every open row takes you to its fix, as the bottom button does: "No venue yet"
            and "No start time yet" open their editor, an empty setlist the setlist (owner, Dec 15). */}
        {/* Admins only: a member can't write the rider or the setlist, so nothing of theirs is open here. */}
        {isAdmin && inOverview && showReadiness && readinessLoaded && (
          <ReadinessSection
            readiness={readiness}
            onOpen={primaryOpen}
            onNeeded={canEditOverview ? editApi.saveNeeded : undefined}
            onFindSub={canFindDeputy ? () => (emptyPlaces.length === 1 ? setDeputyFor(emptyPlaces[0]) : setActiveSheet('lineup')) : undefined}
            residencyNight={!!event.seriesId}
            folded={dayView || detailTiles}
            // The button at the bottom says it already: this comes when it is pressed.
            quiet={detailTiles && primary?.kind === 'complete'}
            openAsked={openListAsked}
            onAskedShown={openListShown}
            itemName={(k) => primaryItemName(k, t)}
            startsWithout={knownNotNeeded(event.band_id, event.eventType)}
          />
        )}
        {/* Tablets (gig workspace tabs): offline readiness sits in the overview too. */}
        {tab === 'overview' && offlineReady}
        {/* The stage manager of this gig (L4): on the first tab too, by the way into Live. */}
        {tab === 'overview' && stageManagerRow}
      </>
    ),
    details: (
      <>
        {/* ─── WHAT THE EVENT HOLDS (phones): each part with its fact, one tap opens it ─── */}
        {!tab && musicDisplay}
        {detailTiles && !isRehearsal && (
          <DetailTiles>
            {!showMusic && (
              <DetailTile
                testId="tile-setlist"
                label={t('Setlist')}
                value={setlistFact}
                warn={setlistUnloaded && online}
                onOpen={() => openSetlistSheet(previewSongs.length > 0 ? 'view' : 'edit')}
              />
            )}
            {!!event.eventId && <GigKitSection tile over={isPast || gigCancelled} eventId={event.eventId} bandId={event.band_id!} canEdit={isAdmin && !isPast} day={dayView} />}
            <DetailTile
              testId="tile-lineup"
              label={t('Lineup')}
              value={membersLoading && !dbMembers ? null : membersError && !dbMembers ? t('Not loaded') : memberCount === 0 ? t('Nobody yet') : t(isPast || gigCancelled ? '{done} of {total} confirmed' : '{done} of {total} going', { done: confirmedExact, total: memberCount })}
              warn={!!membersError && !dbMembers}
              onOpen={() => setActiveSheet('lineup')}
            />
            {riderShown && (
              <DetailTile
                testId="tile-rider"
                label={t('Rider & stage')}
                value={riderFact}
                onOpen={() => setRiderOpen(true)}
              />
            )}
            <DetailTile testId="tile-money" label={isAdmin ? t('Money') : t('Your fee')} value={myFeeNotRead ? t('Not loaded') : feeShownValue} warn={myFeeNotRead} onOpen={() => setActiveSheet('fee')} />
          </DetailTiles>
        )}
        {/* Under the tiles that run the gig, which stay as they are (the tabs of a wide screen too). */}
        {adminPlays && !adminThere && inOverview && (
          <div className={cn('grid empty:hidden', detailTiles && '-mt-4')}>
            <GettingThereTile wide={dayView ? !(trip.otherFirst && trip.start) : undefined} trip={trip} onOpen={() => setTripOpen(true)} />
          </div>
        )}
        {detailTiles && isRehearsal && (
          <DetailTiles three>
            <DetailTile
              testId="tile-lineup"
              label={t('Going', { context: 'tile' })}
              value={membersLoading && !dbMembers ? null : membersError && !dbMembers ? t('Not loaded') : memberCount === 0 ? t('Nobody yet') : t('{done} of {total}', { done: confirmedExact, total: memberCount })}
              warn={!!membersError && !dbMembers}
              onOpen={() => setActiveSheet('lineup')}
            />
            {rehearsalNotes.enabled && (
              <DetailTile
                testId="tile-notes"
                label={t('Notes')}
                // None: what it opens on is the way to write one.
                value={rehearsalNotes.notes.length === 0 ? t('New note') : t('{count} open', { count: rehearsalNotes.notes.filter((n) => n.status !== 'ok').length })}
                below
                onOpen={() => goBelow('notes')}
              />
            )}
            {showTodos && (
              <DetailTile
                testId="tile-todos"
                label={t('To-dos', { context: 'tile' })}
                value={
                  eventTasksError && shownTasks.length === 0
                    ? t('Not loaded')
                    : !todosLoaded
                      ? null
                      : shownTasks.length === 0
                        ? t('None yet')
                        : tasksDone === shownTasks.length
                          ? t('All done')
                          : t('{count} open', { count: shownTasks.length - tasksDone })
                }
                below
                onOpen={() => goBelow('todos')}
              />
            )}
          </DetailTiles>
        )}
      </>
    ),
    kit: (
      <>
        {/* ─── GEAR KIT (094; self-contained): a tile above on phones ─── */}
        {!detailTiles && (tab ? tab === (riderHidden || dayView ? 'overview' : 'rider') : true) && !isPersonalGig && !isRehearsal && !isQuote && !!event.band_id && !!event.eventId && (
          <GigKitSection eventId={event.eventId} bandId={event.band_id} canEdit={isAdmin && !isPast} day={dayView} />
        )}
      </>
    ),
    quote: (
      <>
        {/* ─── QUOTE (Figma 23:862) ─── */}
        {isQuote && (
          <>
            {quoteGuide && (
              <section
                aria-label={t('Quote status')}
                className="rounded-[16px] bg-card p-4 flex items-start gap-3"
              >
                <span className="w-9 h-9 rounded-full bg-foreground/[0.08] flex items-center justify-center shrink-0" aria-hidden>
                  {quoteGuide.icon}
                </span>
                <span className="flex flex-col gap-1 min-w-0">
                  <span className="bw-label-md">{quoteGuide.title}</span>
                  <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{quoteGuide.body}</span>
                </span>
              </section>
            )}
            {/* Who can keep the date free (178): admins only. */}
            {/* Only with no lineup beside it: the lineup below says it for each person. */}
            {isAdmin && !isPast && event.eventId && memberCount === 0 && !(membersLoading && !dbMembers) && (
              <DateHoldAnswers eventId={event.eventId} remind={remind} />
            )}
            <QuoteSummaryCard
              quote={linkedQuote}
              loading={quoteLoading}
              error={quoteError}
              fallbackTotal={bandFeeNum}
            />
            <QuoteLineItems quote={linkedQuote} fallbackTotal={bandFeeNum} />
            <QuoteClientSection
              quote={linkedQuote}
              fallback={{ company: event.clientCompany, contact: event.clientName, guests: event.guests }}
              notes={event.notes}
            />
            {/* The planned lineup (admins; members don't see quotes, 178). */}
            {!isPersonalGig && (memberCount > 0 || (membersLoading && !dbMembers)) && (
              <section className="flex flex-col gap-6" aria-label={t('Lineup availability')} {...spot('lineup')} data-spot-around>
                <SectionTitle
                  title={t('LINEUP')}
                  action="open"
                  actionLabel={memberCount > 0 ? t('DETAILS') : undefined}
                  onAction={memberCount > 0 ? () => setActiveSheet('lineup') : undefined}
                />
                <div className="bg-card rounded-[16px] p-4 flex flex-col gap-4">
                  {membersLoading && !dbMembers ? (
                    <span className="bw-label-sm text-muted-foreground">{t('LOADING…')}</span>
                  ) : (
                    <>
                    {dateAnswers.failed ? (
                      <p role="status" className="bw-body-sm text-muted-foreground">{t('Couldn’t load who’s free')}</p>
                    ) : dateSays.length > 0 && (
                      <Facts className="bw-label-sm text-muted-foreground">{dateSays.map((x) => <span key={x}>{x}</span>)}</Facts>
                    )}
                    <button
                      type="button"
                      onClick={() => setActiveSheet('lineup')}
                      {...oneFrame}
                      className="flex flex-col gap-4 text-left cursor-pointer"
                      aria-label={t('Open availability details')}
                    >
                      {dateRows.slice(0, LINEUP_ON_PAGE).map((m, i) => (
                        <span key={m.userId || i} data-testid="date-lineup-row" className="flex w-full min-w-0">
                          <MemberRow member={m} availability spotted noWord={m.unread} detail={rowDetail(m)} />
                        </span>
                      ))}
                      {dateRows.length > LINEUP_ON_PAGE && (
                        <span className="bw-label-xs text-muted-foreground pl-14">
                          {t('+ {count} MORE', { count: dateRows.length - LINEUP_ON_PAGE })}
                        </span>
                      )}
                    </button>
                    </>
                  )}
                  <RemindWaiting remind={remind} />
                  {isAdmin && !isPast && (
                    <span className="bw-body-sm text-muted-foreground">{t('Members see only the day, time and place, and keep the date free until you confirm.')}</span>
                  )}
                  <span className="bw-body-sm text-muted-foreground">
                    {t("Not confirmed yet: everyone's answer is only about the date. They get the gig when you confirm it.")}
                  </span>
                </div>
              </section>
            )}
          </>
        )}
      </>
    ),
    fee: (
      <>
        {/* ─── FEE (band gig / draft) ─── */}
        {inOverview && !isRehearsal && !isPersonalGig && !isQuote && (
          <section
            ref={(el) => {
              jumpRefs.current.money = isAdmin ? el : null;
            }}
            {...(payoutToConfirm ? {} : spot('fee'))}
            className="bg-card rounded-[16px] p-5 flex flex-col gap-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col gap-1 min-w-0">
                <span className="bw-label-sm">{feeCardLabel}</span>
                <span role={myFeeNotRead ? 'img' : undefined} aria-label={myFeeNotRead ? t("Couldn't load this") : undefined} className={cn('tabular-nums', noFeeSet ? 'bw-h3' : 'bw-h1')}>{feeExactValue}</span>
              </div>
              {isAdmin && depositDue && (
                <span className="bw-label-sm inline-flex items-center gap-1.5 pt-0.5">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
                  {t('DEPOSIT DUE')}
                </span>
              )}
              {feeTbd && <span className="bw-label-sm text-muted-foreground pt-0.5">{t('To be discussed')}</span>}
              {canEditOverview && lineupReady && (noFeeSet ? (
                <PillButton variant="outline" size="sm" fullWidth={false} type="button" icon={<Pencil className="w-4 h-4" />} onClick={() => openEdit('fee')}>
                  {t('Set the fee')}
                </PillButton>
              ) : (
                <IconButton label={t('Edit fee')} size="sm" icon={<Pencil />} onClick={() => openEdit('fee')} />
              ))}
            </div>
            {offQuote && agreed && (
              <span className="flex items-start gap-1.5 bw-body-sm text-foreground -mt-2" data-testid="fee-card-off-quote">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                <span className="min-w-0">
                  {t('Not the {total} the client accepted', { total: formatCurrencyExact(agreed.total) })}
                  {feeNote ? ` · ${feeNote}` : ''}
                </span>
              </span>
            )}
            {isAdmin && (activeMembers.length > 0 || depositAmount > 0 || expenseTotal > 0 || (myResolvedFee != null && myResolvedFee > 0)) && (
              <div className="flex flex-col gap-3">
                {activeMembers.length > 0 && !feesNotRead && (
                  <KeyValueRow
                    label={t('Musician payouts ({count})', { count: [...activeMembers, ...subsBooked].filter((m) => Number(m.fee) > 0).length })}
                    value={formatCurrencyExact(paidOut)}
                  />
                )}
                {expenseTotal > 0 && (
                  <KeyValueRow
                    label={t('Expenses ({count})', { count: spent.length })}
                    value={`−${formatMoneyCents(expenseTotal)}`}
                  />
                )}
                {(feeSet || bandFund > 0) && (activeMembers.length > 0 || expenseTotal > 0) && bandFund !== 0 && !fundNotRead && (
                  <KeyValueRow
                    label={bandFund < 0 ? t('Band fund · loss') : t('Band fund')}
                    value={bandFund < 0 ? `−${formatMoneyCents(-bandFund)}` : formatMoneyCents(bandFund)}
                  />
                )}
                {depositAmount > 0 && (
                  <KeyValueRow
                    label={`${t('Deposit')}${depositPct != null ? ` ${depositPct}%` : ''}${event.depositPaid ? ` · ${t('paid')}` : ''}`}
                    value={formatCurrencyExact(depositIn)}
                  />
                )}
              </div>
            )}
            {/* Outlined: the lime one is the page's main action, at the bottom. */}
            <PillButton variant="outline" size="md" type="button" data-testid="open-money" aria-haspopup="dialog" onClick={() => setActiveSheet('fee')}>
              {isAdmin ? t('MONEY') : t('DETAILS')}
              <ArrowUpRight className="w-4 h-4" />
            </PillButton>
            {/* On the card itself: inside Money it was not found, and parking became a to-do (two phones, 12-25). */}
            {canAddExpense && (
              <button type="button" onClick={() => setExpenseOpen(true)} className="self-start flex items-center gap-2 min-h-11 bw-label-sm underline underline-offset-4 cursor-pointer">
                <Plus className="w-4 h-4" aria-hidden />
                {t('Add expense')}
              </button>
            )}
            {canAskBalance && (
              <PillButton variant="outline" size="md" type="button" onClick={() => setIsBalanceOpen(true)}>
                {event.paymentStatus === 'paid' ? t('BALANCE · PAID') : t('FINAL BALANCE')}
                <ArrowUpRight className="w-4 h-4" />
              </PillButton>
            )}
          </section>
        )}
      </>
    ),
    earnings: (
      <>
        {/* ─── EARNINGS (personal gig) ─── */}
        {/* Only once a fee was typed: "My fee $0" is a field nobody filled (111). */}
        {isPersonalGig && !isRehearsal && (Number(event.price) > 0 || event.paymentStatus === 'paid') && (
          <section className="flex flex-col gap-6">
            <SectionTitle title={t('EARNINGS')} />
            <div className="bg-card rounded-[16px] p-4 flex flex-col gap-3">
              <KeyValueRow label={t('My fee')} value={formatCurrencyExact(event.price)} muted />
              <PaidToggleRow
                key={`${event.eventId}:${clientGap?.paid ?? ''}/${clientGap?.price ?? ''}`}
                eventId={event.eventId}
                initial={event.paymentStatus === 'tbd' ? 'pending' : event.paymentStatus}
                gap={clientGap}
                money={formatMoneyCents}
                onHowMuch={() => setHowMuchOpen(true)}
                onSaved={onEventUpdated}
              />
            </div>
          </section>
        )}
      </>
    ),
    lineup: (
      <>
        {/* ─── LINEUP / ATTENDANCE ─── */}
        {inOverview && !isPersonalGig && !isQuote && !(inLine && detailTiles && allGoing) && (
          <section className={cn('flex flex-col', inLine ? 'gap-2' : 'gap-6')} aria-label={isRehearsal ? t('Attendance') : t('Lineup')} {...spot('lineup')} data-spot-around>
            {!inLine && (
              <SectionTitle
                title={isRehearsal ? t('ATTENDANCE') : t('LINEUP')}
                meta={memberCount > 0 ? `${confirmedExact}/${memberCount}` : undefined}
                action={lineupAction?.label === t('EDIT') ? 'edit' : 'open'}
                actionLabel={lineupAction?.label}
                onAction={lineupAction?.run}
              />
            )}
            {inLine && lineupSavedAt && dbMembers && <SavedCopyLine savedAt={lineupSavedAt} />}
            {inLine && (membersError || membersStale) && !lineupSavedAt && dbMembers && (
              <span role="status" className="bw-body-sm text-destructive">
                {membersError || t("Couldn't load the lineup. Trying again in a moment.")}
              </span>
            )}
            {inLine ? (
              <AttendanceLine
                members={resolvedMembers}
                going={confirmedExact}
                total={memberCount}
                onOpen={() => setActiveSheet('lineup')}
                onEdit={lineupAction?.label === t('EDIT') ? lineupAction.run : undefined}
                editLabel={`${t('EDIT')}: ${isRehearsal ? t('ATTENDANCE') : t('LINEUP')}`}
                max={LINEUP_ON_PAGE}
                declinedInSheet={canFindDeputy}
                detailOf={rowDetail}
              >
                <RemindWaiting remind={remind} className="mx-4 border-t border-border py-4" />
              </AttendanceLine>
            ) : (
            <div className="bg-card rounded-[16px] p-4 flex flex-col gap-4">
              {/* Reading it again failed: the lineup stays, and says it is not the latest. */}
              {lineupSavedAt && dbMembers && <SavedCopyLine savedAt={lineupSavedAt} />}
              {(membersError || membersStale) && !lineupSavedAt && dbMembers && (
                <span role="status" className="bw-body-sm text-destructive">
                  {membersError || t("Couldn't load the lineup. Trying again in a moment.")}
                </span>
              )}
              {membersLoading && !dbMembers ? (
                <span className="bw-label-sm text-muted-foreground">{t('LOADING LINEUP…')}</span>
              ) : membersError && !dbMembers ? (
                <span role="alert" className="bw-body-sm text-destructive">
                  {/* Already plain words (never the raw error); it loads again by itself. */}
                  {membersError}
                </span>
              ) : resolvedMembers.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setActiveSheet('lineup')}
                  {...oneFrame}
                  className="flex flex-col gap-4 text-left cursor-pointer"
                >
                  {/* Named by what it does and by the names it shows (voice control). */}
                  <span className="sr-only">{t('Open lineup details')}</span>
                  {resolvedMembers.slice(0, LINEUP_ON_PAGE).map((m, i) => (
                    // Who said no is shown in the sheet, next to Find a sub.
                    <MemberRow key={m.userId || i} member={m} spotted={!(canFindDeputy && m.status === 'declined')} detail={rowDetail(m)} />
                  ))}
                  {resolvedMembers.length > 6 && (
                    <span className="bw-label-xs text-muted-foreground pl-14">
                      {t('+ {count} MORE', { count: resolvedMembers.length - 6 })}
                    </span>
                  )}
                </button>
              ) : (
                <span className="flex items-center justify-between gap-3">
                  <span className="bw-body-sm text-muted-foreground">
                    {isRehearsal ? t('No one invited yet') : t('No musicians added yet')}
                  </span>
                  <span className="bw-label-xs inline-flex items-center gap-1.5 text-foreground">
                    <StatusDot tone="wait" />
                    {t('UNASSIGNED')}
                  </span>
                </span>
              )}
              <RemindWaiting remind={remind} />
              {isAdmin && !isPast && !isRehearsal && (canEditOverview ? lineupReady : !!onEdit) && (
                <PillButton variant="outline" size="md" type="button" onClick={canEditOverview ? () => openEdit('lineup') : onEdit}>
                  <Plus className="w-4 h-4" />
                  {t('ADD MUSICIAN')}
                </PillButton>
              )}
            </div>
            )}
          </section>
        )}
      </>
    ),
    rider: (
      <>
        {/* ─── RIDER & STAGE (band gig; its own tab on tablets) ─── */}
        {riderFolded && isAdmin && inOverview && (
          <div className="bg-card rounded-[16px] px-4 min-h-14 flex items-center gap-3" data-testid="rider-folded">
            <span className="flex-1 min-w-0 bw-body-md text-muted-foreground [overflow-wrap:anywhere]">{t('Rider & stage · not needed')}</span>
            <button
              type="button"
              className={READINESS_ROW_ACTION}
              aria-label={`${t('Add')}: ${t('Rider & stage')}`}
              onClick={() => {
                void editApi.saveNeeded('rider', true);
                setRiderOpen(true);
              }}
            >
              {t('Add')}
            </button>
          </div>
        )}
        {!tab && riderShown && (
          <section
            ref={(el) => {
              jumpRefs.current.rider = el;
            }}
            className="flex flex-col gap-6"
          >
            <SectionTitle title={t('RIDER & STAGE')} action="open" actionLabel={t('OPEN')} onAction={() => setRiderOpen(true)} />
            <SavedCopyLine savedAt={riderStage.savedAt} />
            <RiderStageCard
              rider={riderStage.rider}
              changed={!!riderStage.changedAfterAgreed}
              unread={!!riderStage.settled && !riderStage.riderRead}
              stage={riderStage.stage}
              suggested={riderStage.isSuggestion && isAdmin}
              thumb={rail}
              onOpen={() => {
                haptic.tap();
                setRiderOpen(true);
              }}
            />
          </section>
        )}
      </>
    ),
    studioCost: (
      <>
        {/* ─── STUDIO COST (rehearsal) ─── */}
        {showStudioCost && (
          <section className="flex flex-col gap-6">
            <SectionTitle
              title={t('STUDIO COST')}
              action="edit"
              actionLabel={canEditOverview ? t('EDIT') : undefined}
              onAction={canEditOverview ? () => openEdit('cost') : undefined}
            />
            <div className="bg-card rounded-[16px] p-4 flex flex-col gap-3">
              <KeyValueRow
                label={[roomLabel || t('Room'), rehearsalLasts != null ? durationLabel(rehearsalLasts, t) : '']
                  .filter(Boolean)
                  .join(' · ')}
                value={bandFeeNum > 0 ? formatCurrencyExact(bandFeeNum) : t('Free')}
                muted
              />
              {goingCount > 0 && bandFeeNum > 0 && (
                <KeyValueRow
                  label={goingCount === 1 ? t('Split between 1 person going') : t('Split between {count} going', { count: goingCount })}
                  value={t('{amount} EACH', { amount: formatMoneyCents(bandFeeNum / goingCount) })}
                  muted
                />
              )}
            </div>
          </section>
        )}
      </>
    ),
    setlist: (
      <>
        {/* ─── SETLIST (gig / draft; its own tab on tablets) ─── */}
        {!tab && !isPersonalGig && !isQuote && !isRehearsal && (
          <section
            ref={(el) => {
              jumpRefs.current.setlist = el;
            }}
            {...spot('setlist')}
            data-spot-around
            className="flex flex-col gap-6"
          >
            {/* Owner + partner 12-11: a read-only preview. The count by the
                title, EDIT like the other sections; "+ N more songs" opens
                the whole setlist. Editing is in the setlist sheet. */}
            <SectionTitle
              title={t('SETLIST')}
              meta={setlistLoading || setlistUnloaded ? undefined : shownSongs === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: shownSongs })}
              action="edit"
              actionLabel={canEditSetlist || (isAdmin && onEdit && !setlistUnloaded) ? t('EDIT') : undefined}
              onAction={canEditSetlist ? () => openSetlistSheet('edit') : isAdmin && onEdit && !setlistUnloaded ? onEdit : undefined}
            />
            {setlistUnloaded ? (
              setlistLoadErrorCard
            ) : setlistLoading || previewSongs.length === 0 ? (
              <button
                type="button"
                onClick={() => openSetlistSheet('edit')}
                className="bg-card rounded-[16px] p-4 flex flex-col gap-3 text-left cursor-pointer active:scale-[0.99] transition-transform"
              >
                {setlistLoading ? (
                  <span className="bw-label-sm text-muted-foreground">{t('LOADING SETLIST…')}</span>
                ) : (
                  <span className="flex items-center justify-between gap-3 w-full">
                    <span className="bw-label-sm text-foreground inline-flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5" />
                      {t('NO SETLIST ASSIGNED')}
                    </span>
                    <ArrowUpRight className="w-4 h-4 text-muted-foreground" />
                  </span>
                )}
              </button>
            ) : (
              <SetlistPreviewCard
                songs={previewSongs}
                onMore={() => openSetlistSheet('view')}
                totalLabel={totalSongSeconds > 0 ? [t('{duration} TOTAL', { duration: durationLabel(Math.round(totalSongSeconds / 60), t) }), noLengthText].filter(Boolean).join(' · ') : undefined}
              />
            )}
          </section>
        )}
      </>
    ),
    songs: (
      <>
        {/* ─── FOCUS SONGS (rehearsal) ─── */}
        {isRehearsal && !isPersonalGig && (
          <section className="flex flex-col gap-6" {...spot('setlist')} data-spot-around>
            <SectionTitle
              title={songsTitle}
              action={!setlistLoading && canEditSetlist ? 'edit' : 'open'}
              actionLabel={!setlistLoading && canEditSetlist ? t('EDIT') : t('SETLIST')}
              onAction={() => openSetlistSheet(!setlistLoading && canEditSetlist ? 'edit' : 'view')}
            />
            {setlistLoading ? (
              <span className="bw-label-sm text-muted-foreground">{t('LOADING…')}</span>
            ) : previewSongs.length > 0 ? (
              <RehearsalSongs
                // The draft, as the gig's page: a song removed in the sheet is gone here too, before Save (walk A2).
                songs={previewSongs as typeof setlistSongs}
                earlier={earlierNotes}
                notes={rehearsalNotes.enabled ? rehearsalNotes.notes : undefined}
                userId={currentUserId}
                // The song itself, to go over it; the way back is this page.
                onOpenSong={(song) => (openSongPage && song.songId ? openSongPage(song.songId) : setActiveSheet('setlist'))}
                onMore={() => setActiveSheet('setlist')}
              />
            ) : setlistUnloaded ? (
              setlistLoadErrorCard
            ) : pollSongsLeft ? (
              // 119: the poll's songs the lock-in could not save, with Try again.
              <PollSongsNotSaved eventId={event.eventId} onSaved={() => onEventUpdated?.()} />
            ) : (
              <button
                type="button"
                onClick={() => setActiveSheet('setlist')}
                className="bg-card rounded-[16px] p-4 text-left bw-body-sm text-muted-foreground cursor-pointer"
              >
                {t('No songs picked for this rehearsal yet.')}
              </button>
            )}
          </section>
        )}
      </>
    ),
    ready: (
      <>
        {/* ─── READY FOR LIVE: songs to fix, no signal, the stage manager (their own tab on tablets) ─── */}
        {!tab && !isQuote && (
          <div className="flex flex-col gap-6 empty:hidden">
            {liveReadiness}
            <RsvpWaitingLine status={rsvpWaiting} />
            {offlineReady}
            {residencyRow}{stageManagerRow}
            {offlineAudio}
          </div>
        )}
      </>
    ),
    session: (
      <>
        {/* ─── REHEARSAL SESSION (A1b): the saved timer and songs played ─── */}
        {isRehearsal && !isPersonalGig && rehearsalSession.state && (
          <section className="flex flex-col gap-6">
            <SectionTitle title={t('REHEARSAL SESSION')} />
            <RehearsalSessionCard state={rehearsalSession.state} status={rehearsalSession.status} total={numSongs} />
          </section>
        )}
      </>
    ),
    sessionNotes: (
      <>
        {/* ─── REHEARSAL NOTES (A2): what to work on, by song ─── */}
        {rehearsalNotes.enabled && (
          <section ref={(el) => { belowRefs.current.notes = el; }} className="flex flex-col gap-6" {...spot('sessionNotes')} data-spot-around>
            <SectionTitle title={t('REHEARSAL NOTES')} />
            <RehearsalNotesSection controls={rehearsalNotes} songs={noteSongs} members={noteMembers} sheets={pageNoteSheets} />
            {!isStageOpen && (
              <NoteSheetsHost sheets={pageNoteSheets} controls={rehearsalNotes} songs={noteSongs} members={noteMembers} />
            )}
          </section>
        )}
      </>
    ),
    bandNote: (
      <>
        {/* ─── NOTE (rehearsal): set in the iPad composer, Figma "Focus & note" ─── */}
        {isRehearsal && !isPersonalGig && (!!event.notes?.trim() || canEditOverview) && (
          <section className="flex flex-col gap-6" aria-label={t('Notes for the band')} {...spot('notes')} data-spot-around>
            <SectionTitle
              title={t('NOTES FOR THE BAND')}
              action="edit"
              actionLabel={canEditOverview ? t('EDIT') : undefined}
              onAction={canEditOverview ? () => openEdit('notes') : undefined}
            />
            <p
              {...spot('details', null, 'notes')}
              className={cn(
                'bg-card rounded-[16px] p-4 bw-body-md whitespace-pre-wrap select-text [overflow-wrap:anywhere]',
                !event.notes?.trim() && 'text-muted-foreground',
              )}
            >
              {event.notes?.trim() ? <LinkedText text={event.notes.trim()} /> : t('No notes added yet.')}
            </p>
          </section>
        )}
      </>
    ),
    subs: (
      <>
        {/* ─── THE GIG'S SUBS NOT ASKED YET (291) ─── */}
        {inOverview && isRehearsal && isAdmin && !isPast && !!event.band_id && !!event.eventId && (
          <RehearsalSubsSection eventId={event.eventId} bandId={event.band_id} date={event.date} time={event.time} />
        )}
      </>
    ),
    rehearsals: (
      <>
        {/* ─── REHEARSALS FOR THIS GIG (190) ─── */}
        {/* A member with none reads nothing: only admins can add one. */}
        {inOverview && showGigRehearsals && (isAdmin || gigRehearsals.length > 0 || gigRehearsalsError) && (
          <section className="flex flex-col gap-6" aria-label={t('Rehearsals for this gig')}>
            <SectionTitle title={t('Rehearsals for this gig')} />
            <SavedCopyLine savedAt={gigRehearsalsSavedAt} />
            {gigRehearsalsError ? (
              <div role="alert" className="flex items-center justify-between gap-3">
                <p className="bw-body-sm text-destructive">{t("Couldn't load the rehearsals.")}</p>
                <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => reloadGigRehearsals()}>
                  {t('Try again')}
                </PillButton>
              </div>
            ) : gigRehearsals.length === 0 ? (
              gigRehearsalsLoading ? null : (
                <EmptyState>{t('No rehearsal for this gig yet.')}</EmptyState>
              )
            ) : (
              <ul className="flex flex-col gap-2">
                {gigRehearsals.map((r) => {
                  // A night I'm not on is plain information, as on a series' dates.
                  const opens = !!onOpenEvent && (isAdmin || mayOpen(nightsICanOpen, r.id));
                  return (
                  <li key={r.id}>
                    {/* Third walk Q6: it opens that rehearsal; Back is this gig again. */}
                    <button
                      type="button"
                      disabled={!opens}
                      onClick={() => guardUnsaved(() => onOpenEvent?.(r.id))}
                      className="w-full min-h-11 bg-card rounded-[16px] p-4 flex items-center gap-3 text-left cursor-pointer disabled:cursor-default"
                    >
                      <span className="flex-1 min-w-0 flex flex-col gap-1">
                        <span className="bw-body-md">
                          {[formatRehearsalDay(r.date), r.time ? formatEventTime(r.time) : ''].filter(Boolean).join(' · ')}
                        </span>
                        {r.movedFrom && (
                          <span className="bw-label-sm text-muted-foreground">{t('Moved from {date}', { date: longDate(r.movedFrom) })}</span>
                        )}
                        {isAdmin && r.subs.length > 0 && (
                          <span className="bw-label-sm text-muted-foreground">
                            {t('{names} invited', { names: r.subs.map((n) => n.split(' ')[0]).join(', ') })}
                          </span>
                        )}
                      </span>
                      {opens && <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                    </button>
                  </li>
                  );
                })}
              </ul>
            )}
            {isAdmin && onAddRehearsal && (
              <PillButton variant="outline" size="md" type="button" onClick={onAddRehearsal}>
                {t('Add a rehearsal')}
              </PillButton>
            )}
          </section>
        )}
      </>
    ),
    todos: (
      <>
        {/* ─── TO-DOS (band events): written, given and ticked right here ─── */}
        {inOverview && showTodos && event.eventId && event.band_id && (
          <section ref={(el) => { belowRefs.current.todos = el; }} {...spot('todo')} data-spot-around className="flex flex-col gap-6">
            <div className="flex flex-col gap-1">
              <SectionTitle title={t('TO-DOS')} />
              {shownTasks.length > 0 && todosLoaded && (
                <span className="bw-label-sm text-muted-foreground">
                  {t('{done} of {total} done', { done: tasksDone, total: shownTasks.length })}
                </span>
              )}
            </div>
            <SavedCopyLine savedAt={todos.savedAt} />
            {eventTasksError && !online && (
              <NoSignal>{eventTasks.length > 0 ? t('No signal. The other to-dos load by themselves when it’s back.') : t('No signal. This page loads by itself when it’s back.')}</NoSignal>
            )}
            {eventTasksError && online && (
              <div role="alert" className="flex items-center justify-between gap-3">
                <p className="bw-body-sm text-destructive">{eventTasksError}</p>
                <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => void reloadTasks()}>
                  {t('Try again')}
                </PillButton>
              </div>
            )}
            {seriesOfNight?.eventId && shared.tasks.length > 0 && (
              <div className="flex flex-col gap-3">
                <p className="bw-label-sm text-muted-foreground">{t('Shared by every date of this rehearsal')}</p>
                <GigTodos
                  key={seriesOfNight.eventId}
                  todos={shared}
                  people={taskPeople}
                  event={{ eventId: seriesOfNight.eventId, bandId: event.band_id, date: event.date, title: event.title }}
                  meId={currentUserId}
                  canEdit={false}
                  repeats
                  activeColor={isRehearsal ? 'var(--accent-rehearsal)' : 'var(--fg)'}
                />
              </div>
            )}
            <GigTodos
              key={event.eventId}
              todos={todos}
              people={taskPeople}
              event={{ eventId: event.eventId, bandId: event.band_id, date: event.date, title: event.title }}
              meId={currentUserId}
              canEdit={canEditOverview}
              askAdd={askTodo}
              repeats={isRehearsal && !!event.is_recurring}
              activeColor={isRehearsal ? 'var(--accent-rehearsal)' : 'var(--fg)'}
            />
          </section>
        )}
      </>
    ),
    notes: (
      <>
        {/* ─── FOR THE BAND: everyone in the lineup reads it. With nothing in it, a member sees no part at all, ─── */}
        {/* ─── and who can fill it in sees only the way to. Who plays the gig reads here what the tiles don't say. ─── */}
        {inOverview && showNotesSection && !isPersonalGig && (memberGig ? hasBandCard : hasBandFacts || canEditOverview) && (
          <section className="flex flex-col gap-4" aria-label={t('For the band')} data-testid="gig-for-band" {...spot('notes')} data-spot-around>
            {memberGig ? <HomeLabel>{t('Notes')}</HomeLabel> : <SectionTitle
              title={t('For the band')}
              action="edit"
              actionLabel={canEditOverview && hasBandFacts ? t('EDIT') : undefined}
              onAction={canEditOverview && hasBandFacts ? () => openEdit('band') : undefined}
            />}
            {memberGig || hasBandFacts ? (
              <FactsCard {...spot('details', null, 'notes')} rows={memberGig ? bandRest : bandRows} text={event.notes?.trim() ? <LinkedText text={event.notes.trim()} /> : undefined} />
            ) : (
              // A notice about notes just taken out lands here.
              <div {...spot('details', null, 'notes')} className="grid">
                <PillButton variant="outline" size="lg" type="button" icon={<Plus className="w-4 h-4" />} onClick={() => openEdit('band')}>
                  {t('Add sets, dress code, meal')}
                </PillButton>
              </div>
            )}
            {isAdmin && <p className="bw-body-sm text-muted-foreground">{t('Everyone in the lineup sees this.')}</p>}
          </section>
        )}
        {/* ─── CLIENT: the admins only ─── */}
        {inOverview && showNotesSection && !isPersonalGig && isAdmin && (
          <section className="flex flex-col gap-4" aria-label={t('Client')} data-testid="gig-client-card">
            <SectionTitle
              title={t('Client')}
              action="edit"
              actionLabel={canEditOverview ? t('EDIT') : undefined}
              onAction={canEditOverview ? () => openEdit('notes') : undefined}
            />
            <FactsCard rows={clientRows} none={t('No client added yet.')} />
            <p className="bw-body-sm text-muted-foreground">{t('Only admins see this.')}</p>
          </section>
        )}
        {/* ─── NOTES (a personal gig) ─── */}
        {inOverview && showNotesSection && isPersonalGig && (
          <section className="flex flex-col gap-6" {...spot('notes')} data-spot-around>
            <SectionTitle
              title={t('NOTES')}
              action={editNotes ? 'edit' : 'open'}
              actionLabel={editNotes ? t('EDIT') : t('DETAILS')}
              onAction={editNotes ?? (() => setActiveSheet('notes'))}
            />
            <NotesCard
              {...spot('details', null, 'notes')}
              links={linkParts(event.notes ?? '').some((p) => p.href)}
              onClick={() => setActiveSheet('notes')}
              className="bg-card rounded-[16px] p-4 flex flex-col gap-3 text-left cursor-pointer active:scale-[0.99] transition-transform"
            >
              <span
                className={cn(
                  'block bw-body-md whitespace-pre-wrap w-full [overflow-wrap:anywhere]',
                  // Every link in reach.
                  !linkParts(event.notes ?? '').some((p) => p.href) && 'line-clamp-4',
                  !event.notes && 'text-muted-foreground'
                )}
              >
                {(event.notes && <LinkedText text={event.notes} />) || t('No personal notes added for this gig.')}
              </span>
            </NotesCard>
          </section>
        )}
      </>
    ),
    upcoming: (
      <>
        {/* ─── UPCOMING DATES (repeating rehearsal, owner request Dec 15) ─── */}
        {upcomingSeriesDates.length > 0 && onOpenSeriesDate && (
          <SeriesUpcomingDates
            className={spanUnder}
            dates={upcomingSeriesDates}
            own={comingOwnDates}
            moved={moved.filter((m) => m.date >= todayYmd)}
            onOpenOwn={onOpenEvent}
            mayOpenOwn={(id) => mayOpen(nightsICanOpen, id)}
            cant={lineupNights?.find((m) => m.userId === currentUserId)?.cantNights}
            currentDate={occurrenceDate(event.date) ?? undefined}
            timeLabel={clockRange(event.time, event.endTime)}
            canManage={canEditOverview}
            onOpenDate={onOpenSeriesDate}
            onMoveDate={(day) => {
              if (day === occurrenceDate(event.date)) return void openEdit('event', 'date');
              setMoveDatePending(day);
              onOpenSeriesDate(day);
            }}
            onCancelDate={onCancelSeriesDate ? (day) => void askCancel(day) : undefined}
            onEditSeries={() => openEdit('event', 'series')}
            onMoveNight={onOpenEvent ? (id) => { requestEventEdit(id, 'event'); onOpenEvent(id); } : undefined}
            onCancelNight={onOpenEvent ? (id) => { requestEventEdit(id, 'delete'); onOpenEvent(id); } : undefined}
          />
        )}
      </>
    ),
    deleted: (
      <>
        {/* ─── DELETED DATES (admins, repeating rehearsal): Restore (r5 minor 5) ─── */}
        {deletedDates.length > 0 && (
          <section data-testid="ed-deleted-dates" className={cn('flex flex-col gap-3', spanUnder)} aria-labelledby="ed-deleted-dates-title">
            <h2 id="ed-deleted-dates-title" className="bw-label-sm">{!deletedDates.some((d) => movedAway[d]) ? t('Canceled dates') : deletedDates.every((d) => movedAway[d]) ? t('Moved dates') : t('Canceled and moved dates')}</h2>
            <ul className="flex flex-col divide-y divide-border rounded-[16px] border border-border">
              {deletedDates.map((day) => (
                <li key={day} className="flex items-center justify-between gap-3 px-4 py-3 min-h-12">
                  <span className="flex-1 min-w-0 flex flex-wrap items-center gap-x-3">
                    <span className="bw-body-sm">{longDate(day)}</span>
                    {movedAway[day] && (
                      <button type="button" className={cn(LINK_CLASS, 'normal-case')} onClick={() => onOpenEvent?.(movedAway[day].eventId)}>
                        {t('Moved to {date}', { date: longDate(movedAway[day].date) })}
                      </button>
                    )}
                  </span>
                  {!movedAway[day] ? (
                    <button
                      type="button"
                      className={LINK_CLASS}
                      disabled={!!restoringDate}
                      aria-label={t('Restore {date}', { date: longDate(day) })}
                      onClick={() => restoreDate(day)}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {restoringDate === day ? '…' : t('RESTORE')}
                    </button>
                  ) : mayMoveBack(day) ? (
                    <button type="button" className={cn(LINK_CLASS, 'normal-case text-right')} disabled={!!restoringDate} onClick={() => void moveBack(day)}>
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                      {restoringDate === day ? '…' : t('Move it back to {date}', { date: longDate(day) })}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
        )}
      </>
    ),
    actions: (
      <>
        {/* ─── ACTIONS (edit, calendar, revert, delete, drop out: in Options) ─── */}
        {isPast ? (
          <section className={cn('flex flex-col items-center gap-4', spanUnder)}>
            <div
              className={cn(
                'grid gap-3 w-full',
                inChat ? 'grid-cols-2' : 'grid-cols-1'
              )}
            >
              <PillButton variant="outline" size="lg" onClick={() => setActiveSheet('setlist')}>
                <Music className="w-4 h-4" />
                {t('VIEW SETLIST')}
              </PillButton>
              {inChat && (
                <PillButton variant="dark" size="lg" onClick={() => void openChat()}>
                  <MessageSquare className="w-4 h-4" />
                  {chatLabel}
                </PillButton>
              )}
            </div>
          </section>
        ) : isPersonalGig || (showRsvpCard && !(isAdmin && isQuote)) ? null : isAdmin && isQuote ? (
          <section className={cn('grid grid-cols-2 gap-3 w-full', spanUnder)}>
            <PillButton
              variant="outline"
              size="lg"
              onClick={() => {
                if (onShareQuote) onShareQuote(event);
                else setIsShareQuoteOpen(true);
              }}
            >
              <Share2 className="w-4 h-4" />
              {t('SHARE QUOTE')}
            </PillButton>
            {/* One lime at a time: my own answer first, while it is missing. */}
            <PillButton variant={showRsvpCard ? 'outline' : 'primary'} size="lg" icon={<Check className="w-[18px] h-[18px]" />} onClick={handleConfirmQuote} loading={isConfirming} disabled={isConfirming}>
              {t('Confirm gig')}
            </PillButton>
          </section>
        ) : outsideLineup || (memberRehearsal && !(userResponse === 'accepted' || userResponse === 'maybe')) ? null : (
          <section className={cn('flex flex-col items-center', spanUnder)}>
            <PillButton variant="dark" size="lg" onClick={() => void openChat()}>
              <MessageSquare className="w-4 h-4" />
              {chatLabel}
            </PillButton>
          </section>
        )}
      </>
    ),
  };
  // What comes first follows the moment (2.0). A rehearsal: what to go over. A gig on its day: where
  // and when (the card in the head), what I bring, the songs, then what is missing in one row. Any other
  // day of a gig: what is still to do. The jump chips go the same way down: Overview, Setlist, Rider &
  // stage, Money.
  const sectionOrder: (keyof typeof sections)[] = memberGig
    ? ['member', ...(myTodos.length > 0 ? (['todos'] as const) : []), 'memberMusic', 'notes', 'band', ...(gigRehearsalsError ? (['rehearsals'] as const) : []), ...(myTodos.length > 0 ? [] : (['todos'] as const)), 'readiness', 'ready', ...(tab === 'rider' ? (['kit'] as const) : [])]
    : isRehearsal
    ? [
        'details', 'songs',
        ...(event.notes?.trim() ? (['bandNote'] as const) : []),
        'lineup', 'session', 'sessionNotes', 'todos', 'subs', 'ready', 'studioCost',
        ...(event.notes?.trim() ? [] : (['bandNote'] as const)),
        'upcoming', 'deleted', 'actions',
      ]
    : dayView
      ? ['personal', 'details', 'kit', 'readiness', 'setlist', 'lineup', 'notes', 'todos', 'ready', 'rehearsals', 'rider', 'fee', 'earnings', 'actions']
      : ['personal', 'readiness', 'details', 'quote', 'todos', 'lineup', 'notes', 'kit', 'rehearsals', 'setlist', 'ready', 'rider', 'fee', 'earnings', 'actions'];

  // "Find a sub" and the booked subs' message (case 194): the gig as a sub reads it.
  const deputyCtx: DeputyRequestContext = {
    rehearsal: isRehearsal,
    bandId: event.band_id!,
    bandName: bands.find((b) => b.id === event.band_id)?.name || event.band_name || selectedBand?.name || 'the band',
    eventId: event.eventId!,
    eventTitle: event.title,
    dateLabel: heroDate
      ? dateName(heroDate, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
      : t('date to be confirmed'),
    // No start time yet: the request says "Time TBD" (72).
    timeLabel: event.time ? formatEventTime(event.time) : t('Time TBD'),
    loadInLabel: event.loadInTime ? formatEventTime(event.loadInTime) : null,
    venue: venueName !== 'TBD' ? [venueName, event.venueCity].filter(Boolean).join(', ') : null,
    venueFull: fullLocationQuery || null,
  };
  // ─── The hero's pieces, each written once (the stronger look places them its own way) ───
  // The date (unless it is the large thing already) and the hours, in words.
  // A date that left (moved or canceled) has no hours, place or weather of its own: the day, and where it went.
  const heroWhen = cancelledDate ? null : (
    // A rehearsal has no time tiles: its hours are changed here.
    <HeroWhen {...(strongHero ? {} : spot('details', null, 'date'))} onEdit={isRehearsal ? editTimes : undefined}>
      <Facts>
        {!strongHero && <span className="whitespace-nowrap">{heroDatePart}</span>}
        {/* On the day the card right under it has the times. */}
        {heroTimePart && !dayView && <span {...(isRehearsal ? spot('details', null, 'time') : {})} className="whitespace-nowrap">{heroTimePart}</span>}
        {isRehearsal && rehearsalLasts != null && <span className="whitespace-nowrap">{durationLabel(rehearsalLasts, t)}</span>}
        {movedFrom && <span data-testid="ed-moved-from" className="whitespace-nowrap">{t('Moved from {date}', { date: longDate(movedFrom) })}</span>}
      </Facts>
    </HeroWhen>
  );
  const heroAnswer = answerBesideHours && (
    <span {...spot('answer')} className="inline-flex flex-wrap items-center gap-x-3 gap-y-2">
      <span id={`ed-answer-${event.id}`} data-testid="rsvp-answer" className="bw-label-sm inline-flex items-center gap-1">
        {!nightOut && userResponse === 'accepted' && <Check className="w-3 h-3 shrink-0" aria-hidden />}
        {nightOut ? t("You can't make {date}", { date: shortNight(event.date) }) : userResponse === 'accepted' ? t("You're in") : t("You can't make it")}
      </span>
      <button
        type="button"
        ref={changeAnswerRef}
        aria-expanded={nightOut ? undefined : changingAnswer}
        aria-describedby={`ed-answer-${event.id}`}
        onClick={() => (nightOut ? onNightIn?.() : setChangingAnswer((v) => !v))}
        className="relative shrink-0 h-7 px-2.5 rounded-full border border-current inline-flex items-center bw-label-xs cursor-pointer active:opacity-70 after:absolute after:-inset-2 after:content-['']"
      >
        {nightOut ? t('I can make it') : t('Change')}
      </button>
    </span>
  );
  const heroChips = (
    <>
      {!isPersonalGig && event.band_name && chip(<span className="line-clamp-2">{event.band_name}</span>, 'band', 'min-w-0 max-w-full whitespace-normal')}
      {chip(primaryChip)}
      {/* On the day "You're in" says it: a gig still open to be called off has its own chip. */}
      {statusChips.filter((tag) => !(dayView && answerInHero && tag === t('CONFIRMED'))).map((tag, i) => chip(tag, `s-${i}`))}
      {/* Only what was on: not one called off, a possible gig or a draft. */}
      {isPast && !late && !gigCancelled && !cancelledDate && (isRehearsal || eventType === 'gig') && !event.subOf?.asked
        ? chip(
            <>
              <Check className="w-3 h-3" />
              {t('COMPLETED')}
            </>,
          )
        : showPendingChip
          ? chip(t('INVITE PENDING'))
          : null}
      {answerInHero && (
        <span data-testid="ed-gig-answered" {...spot('answer')} className="bw-label-sm inline-flex items-center gap-1 whitespace-nowrap">
          <Check className="w-3 h-3" aria-hidden />
          {t("You're in")}
        </span>
      )}
      {!isPersonalGig && subTypeEyebrow && chip(subTypeEyebrow)}
    </>
  );
  // Indoor or outdoor not chosen: asked, never assumed (Dec 20 feedback 92).
  const heroSettingAsk = eventType === 'gig' && !isPersonalGig && !isPast && !dayView && !gigCancelled && !event.indoorOutdoor && canEditOverview && (
    <button
      type="button"
      onClick={() => openEdit('venue')}
      data-testid="ed-setting-ask"
      // Touched on 44 px from its own edge down: over it is the map's.
      className="relative h-7 px-2.5 rounded-full border border-current inline-flex items-center gap-1 whitespace-nowrap bw-label-sm cursor-pointer after:absolute after:-inset-x-2 after:top-0 after:-bottom-4 after:content-['']"
    >
      <Plus className="w-2.5 h-2.5" aria-hidden />
      {t('Indoor or outdoor?')}
    </button>
  );
  // The place's name whole, on two lines if it needs them; what to do with it on the line of its address.
  const editPlace = canEditOverview ? () => openEdit('venue') : hasValidLocation ? undefined : onEdit;
  // Nothing written yet: what to do about it is a button with its name, not a pencil alone on its line. A gig already
  // played asks for nothing first: it says so in words, with the pencil for who may write it.
  const askPlace = personalNoPlace ? onEdit : venueName === 'TBD' && !hasValidLocation && !isPast ? editPlace : undefined;
  const heroPlace = dayView || cancelledDate ? null : personalNoPlace || askPlace ? (
    askPlace && (
      <button type="button" onClick={askPlace} className="relative self-start h-7 px-2.5 rounded-full border border-current inline-flex items-center gap-1 bw-label-sm cursor-pointer active:opacity-70 after:absolute after:-inset-2 after:content-['']">
        <Plus className="w-2.5 h-2.5" aria-hidden />
        {personalNoPlace ? t('Add a place') : t('Add a venue')}
      </button>
    )
  ) : (
    <span {...spot('details', null, 'venue')} data-spot-around className="flex items-start gap-1.5 bw-label-md">
      {hasValidLocation && <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden />}
      <span className="min-w-0 [overflow-wrap:anywhere]">{venueShown}</span>
    </span>
  );
  // A long way is part of the question too: with the place, never over the two answers, which it pushed down.
  const howFar = showRsvpCard && !isRehearsal;
  const heroPlaceDo = dayView || personalNoPlace || cancelledDate ? null : (
    <div className="flex flex-col items-start gap-3 empty:hidden">
      <span className="max-w-full flex flex-wrap items-center gap-x-2 gap-y-1 empty:hidden">
        {venueAddress && <span {...spot('details', null, 'address')} data-spot-around className="min-w-0 max-w-full bw-label-xs [overflow-wrap:anywhere]">{venueAddress}</span>}
        {/* The way there and the pencil stay together: under a long address, not beside it in pieces. */}
        <span className="shrink-0 inline-flex items-center gap-2 empty:hidden">
        {hasValidLocation && (
          <button
            type="button"
            onClick={handleOpenMaps}
            // The word on it first: who speaks to the phone says what they read.
            aria-label={t('Directions to {place}', { place: fullLocationQuery })}
            title={t('Directions to {place}', { place: fullLocationQuery })}
            // 44 px to touch, more under it than over it: the place's name is right above, the pencil right beside.
            className="relative shrink-0 h-7 px-2.5 rounded-full border border-current inline-flex items-center gap-1 bw-label-xs cursor-pointer active:opacity-70 after:absolute after:-left-2 after:right-0 after:-top-1 after:-bottom-3 after:content-['']"
          >
            {t('Directions')}
            <ArrowUpRight className="w-2.5 h-2.5" aria-hidden />
          </button>
        )}
        {editPlace && !askPlace && (
          <button
            type="button"
            onClick={editPlace}
            aria-label={t('Edit venue')}
            title={t('Edit venue')}
            className="relative shrink-0 w-7 h-7 inline-flex items-center justify-center cursor-pointer active:opacity-70 after:absolute after:-inset-x-2 after:-top-1 after:-bottom-3 after:content-['']"
          >
            <Pencil className="w-4 h-4" aria-hidden />
          </button>
        )}
        </span>
      </span>
      {howFar && <TravelLine to={placeAsked} className="-mb-3" />}
      {rehearsalTrip && stillToArrive(gigSteps, dayNow) && <LeaveLine trip={trip} onOpen={() => setTripOpen(true)} />}
      {heroSettingAsk}
    </div>
  );
  const heroAside = (
    <>
      {isPast && !late ? (
        <div className="flex flex-col items-end gap-1">
          <span className="bw-label-xs opacity-85">
            {eventType === 'gig' && !isPersonalGig ? t('ATTENDANCE') : t('STATUS')}
          </span>
          <span className="bw-label-md">
            {activeMembers.length > 0 && !isPersonalGig ? (activeMembers.length === 1 ? t('1 MEMBER') : t('{count} MEMBERS', { count: activeMembers.length })) : t('ARCHIVED')}
          </span>
        </div>
      ) : personalNoPlace || cancelledDate || isGigOver({ date: event.date, start: null, end: null, band: event.band_id }) ? null : (
        // Not on a day gone by: after midnight it would call a show still on "Past event".
        <WeatherWidget
          eventDate={event.date}
          location={fullLocationQuery || event.location}
          textColor={theme.accentFg}
          className="bg-transparent border-0 rounded-none p-0 min-w-0 max-w-[150px] justify-end"
        />
      )}
    </>
  );
  /**
   * The answer still to give, the next step: on the bottom edge. After the sheet, not in it: on a
   * phone on its side the sheet begins too low, and a bar held in it was cut by the screen.
   * On the Deck of the Duo the sheet is what scrolls: there they are in it.
   */
  const bottomBars = (
    <>
      {/* ─── ANSWER BAR (an answer still to give: fixed at the bottom) ─── */}
      {showAnswerBar && (
        <section
          ref={answerBarRef}
          data-testid="ed-answer-bar"
          aria-label={t('Your RSVP')}
          className={cn('@container', !tabletop && '-mt-6', 'bw-ed-answer-bar sticky bottom-0 z-10 dark bg-sheet text-sheet-foreground rounded-t-[24px] shadow-[0_-8px_24px_rgba(0,0,0,0.18)]')}
          style={{ paddingBottom: 'var(--safe-bottom)' }}
        >
          {/* Above the home indicator: what a notification lights. */}
          <div role="group" aria-label={isQuote ? t('Are you free?') : isRehearsal ? t('Are you coming?') : t('Are you in?')} {...spot('answer')} data-spot-inset className="rounded-[24px] p-4">
          <div className={cn('mx-auto w-full', tab ? 'max-w-[1120px] @min-[700px]:px-4' : 'max-w-[640px]')}>
            {/* A residency checks each of its nights itself. */}
            {/* Read before saying yes: beside the answers at every text size. */}
            <AlsoThatDay what={event.seriesId ? undefined : alsoOn(allEvents, { eventId: event.eventId, date: event.date, bandId: event.band_id }, t('Event'))} date={event.date} className="pb-2.5" />
            {showRsvpCard && event.seriesId ? (
              <ResidencyAnswerBar
                seriesId={event.seriesId}
                currentUserId={currentUserId}
                // Case 103: the night on this page goes with the answer (moved since: asked again).
                shownNight={event.eventId && event.date ? { id: event.eventId, date: String(event.date).slice(0, 10) } : null}
                onMoved={() => onEventUpdated?.()}
                onAnswered={({ cant }) => {
                  setResidencyAnswer(event.eventId && cant.includes(event.eventId) ? 'declined' : 'accepted');
                  onEventUpdated?.();
                }}
              />
            ) : showRsvpCard ? (
              <div className="flex flex-col gap-2.5">
                <div className="flex flex-col gap-1 empty:hidden">
                  <AboveButton><h2 className="bw-label-md">{isQuote ? t('Are you free?') : t('Are you in?')}</h2></AboveButton>
                  {movedSince.length > 0 && <span className="bw-label-md" data-testid="answer-was">{movedWords('now')} · {movedSince.some((c) => c.key === 'date') ? t('Was {date}', { date: movedWords('before') }) : t('Was {time}', { time: movedWords('before') })}</span>}
                  {/* With no tile above to say it, the fee was far down the page: it is part of the question, read before saying yes. */}
                  {!detailTiles && !isAdmin && !isQuote && !feeTbd && (myResolvedFee ?? 0) > 0 && (
                    <span className="bw-label-sm" data-testid="answer-fee">
                      {t('Your fee')} <span className="bw-label-md tabular-nums">{feeShownValue}</span>
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {/* The same two answers as on Home and in the inbox (2.0). No check: that says an answer is given. */}
                  <PillButton variant="primary" size="md" onClick={handleAccept} disabled={isSubmitting}>
                    {isSubmitting ? '...' : isQuote ? t("I'm free") : t("I'm in")}
                  </PillButton>
                  <PillButton variant="white" size="md" onClick={handleDecline} disabled={isSubmitting}>
                    {t("I can't")}
                  </PillButton>
                </div>
              </div>
            ) : (
              <RsvpChoiceCard
                variant="bar"
                title={isRehearsal ? t('Are you coming?') : t('Are you in?')}
                current={residencyAnswer ?? userResponse}
                onChoose={handleRespond}
                caption={isRehearsal ? rsvpCaption : undefined}
                repeats={answersSeries}
              />
            )}
            {/* On the day the page's top has no place to ask it by. */}
            {howFar && dayView && <TravelLine to={placeAsked} className="mt-1 -mb-2" />}
          </div>
          </div>
        </section>
      )}
      {/* ─── PRIMARY (U2.2): follows the date, fixed at the bottom ─── */}
      {primary && primaryText && (
        <section
          ref={primaryBarRef}
          data-testid="ed-primary-bar"
          data-primary={primary.kind}
          aria-label={t('Next step')}
          className={cn('@container', !tabletop && '-mt-6', 'bw-ed-primary-bar sticky bottom-0 z-10 dark bg-sheet text-sheet-foreground rounded-t-[24px] px-4 pt-3')}
          style={{ paddingBottom: 'calc(var(--safe-bottom) + 12px)' }}
        >
          <div className={cn('mx-auto w-full', tab ? 'max-w-[1120px] @min-[700px]:px-4' : 'max-w-[640px]')}>
            <BottomAction
              words={primaryText.title}
              about={primaryText.sub}
              spoken={primaryText.spoken}
              icon={primary.kind === 'live' || primary.kind === 'practice' ? <Play /> : primary.kind === 'directions' ? <ArrowUpRight /> : primary.kind === 'pay' || primary.kind === 'clientPay' ? <Wallet /> : primary.kind === 'songs' || primary.kind === 'pickSongs' ? <Music /> : <ListChecks />}
              onClick={() => {
                if (primary.kind === 'live') {
                  haptic.medium();
                  openLive();
                  return;
                }
                if (primary.kind === 'practice') return practice?.();
                haptic.tap();
                if (primary.kind === 'directions') handleOpenMaps();
                else if (primary.kind === 'pay' || primary.kind === 'clientPay') setActiveSheet('fee');
                else if (primary.kind === 'songs') {
                  if (tab) setGigTab('setlist');
                  else openSetlistSheet('view');
                } else if (primary.kind === 'pickSongs') openSetlistSheet('edit');
                else if (primary.kind === 'todos') {
                  if (inOverview) goBelow('todos');
                  else {
                    setGigTab('overview');
                    requestAnimationFrame(() => goBelow('todos'));
                  }
                } else {
                  // The list is in the overview.
                  if (!inOverview) setGigTab('overview');
                  setOpenListAsked((n) => n + 1);
                }
              }}
            />
          </div>
        </section>
      )}
    </>
  );
  return (
    <AtRehearsal.Provider value={isRehearsalLive}>
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="bw-pane-backdrop fixed inset-0 z-[85] bg-black/40 backdrop-blur-sm"
        onClick={onClose}
      />
      {grownFrom && <CardGrow from={grownFrom} color={theme.accentColor} head={heroRef} />}

      <motion.div
        initial={{ opacity: 0, y: grownFrom ? 0 : 32 }}
        animate={{ opacity: 1, y: 0, ...(grownFrom ? { transition: { duration: 0.16, delay: 0.14 } } : {}) }}
        exit={{ opacity: 0, y: 32 }}
        transition={springs.smooth}
        onAnimationComplete={measureToastClear}
        // Until it is ready its spots answer nobody, not another page's ask either.
        {...spotScope(spotsReady ? event.eventId : 'loading')}
        data-strong={strongGig || undefined}
        className="bw-pane-detail bw-event-detail fixed inset-0 z-[90] flex flex-col overflow-hidden bg-background text-foreground select-none"
        // On its way out it answers no key, and the page that comes in (its chat, under it for half a second) has the focus at once.
        {...(isPresent ? {} : ({ inert: '' } as Record<string, unknown>))}
        // iPhone Duo: the event colour runs under the rail (Figma "Event detail").
        style={railChrome ? { backgroundColor: theme.accentColor } : undefined}
      >
        {/* Status-bar scrim: keeps scrolled content off the clock once the hero is gone */}
        <div
          ref={scrimRef}
          aria-hidden
          className={cn(
            'bw-ed-scrim pointer-events-none absolute inset-x-0 top-0 z-10 bg-background/85 backdrop-blur-md transition-opacity duration-200',
            heroUnderBar ? 'opacity-0' : 'opacity-100',
          )}
          style={{ height: 'var(--safe-top)' }}
        />
        {pinnedBar && (
          <div
            ref={pinnedRef}
            className={cn(
              'bw-ed-pinned @container absolute inset-x-0 top-0 z-20',
              !heroUnderBar && 'bg-background text-foreground',
            )}
            style={heroUnderBar ? { backgroundColor: theme.accentColor, color: theme.accentFg } : undefined}
          >
            <div
              className={cn('mx-auto w-full px-4 pb-2', tab ? 'max-w-[1120px] @min-[700px]:px-8' : 'max-w-[640px]')}
              style={{ paddingTop: 'calc(var(--wizard-header-pt, max(var(--safe-top), 44px)) + 4px)' }}
            >
              <div data-ed-bar className="flex items-center justify-between gap-3 h-11 -mt-1">
                <IconButton label={t('Back')} icon={<ArrowLeft />} variant="event" onClick={onClose} offlineMark />
                {(!heroUnderBar || nameUnderBar) && <FitText as="span" aria-hidden data-testid="ed-pinned-name" text={event.title} sizes={barSizes} thenLines={[{ size: barLast, lines: 3 }]} wholeWords className="flex-1 bw-h3" />}
                {topBarActions(true)}
              </div>
              {jumpTargets.length > 0 && (
                <nav aria-label={t('Gig workspace')} className="flex items-center gap-0.5 -mx-1 overflow-x-auto [scrollbar-width:none]">
                  {jumpTargets.map(({ key, label }) => (
                    <button
                      key={key}
                      type="button"
                      aria-current={jumpAt === key ? 'location' : undefined}
                      onClick={() => jumpTo(key)}
                      className="h-11 px-0.5 shrink-0 flex items-center cursor-pointer group"
                    >
                      <span
                        className={cn(
                          'h-8 px-3 rounded-full bw-label-xs flex items-center transition-colors whitespace-nowrap',
                          jumpAt === key ? 'opacity-100' : 'opacity-70 group-active:opacity-100',
                        )}
                        style={jumpAt === key ? { background: 'color-mix(in srgb, currentColor 14%, transparent)' } : undefined}
                      >
                        {label}
                      </span>
                    </button>
                  ))}
                </nav>
              )}
            </div>
            {heroUnderBar && heroFade > 0 && (
              <div
                aria-hidden
                data-testid="ed-hero-fade"
                className="pointer-events-none absolute inset-x-0 top-full"
                style={{ height: heroFade, backgroundImage: `linear-gradient(to bottom, ${theme.accentColor}, transparent)` }}
              />
            )}
          </div>
        )}
        <div
          {...leftScroll('event', `gig ${gigTab}`)}
          className="bw-ed-scroll flex-1 min-h-0 flex flex-col overflow-y-auto overscroll-contain"
          onScroll={handleScroll}
          // A scroll by hand (finger, wheel, keys) hands the row back to what is on screen.
        >
          {/* ═══ HERO (event colour, full-bleed) ═══ */}
          <header
            ref={heroRef}
            // Half folded, the page doesn't scroll as one: each half does, and keeps its own place.
            {...(tabletop ? leftScroll('event', `gig top ${gigTab}`) : undefined)}
            className="bw-ed-hero @container w-full shrink-0"
            style={{ backgroundColor: theme.accentColor, color: theme.accentFg }}
          >
            <div
              className={cn('mx-auto w-full px-4 flex flex-col gap-3', strongHero ? 'pb-12' : strongGig ? 'pb-11' : 'pb-14', tab ? 'max-w-[1120px] @min-[700px]:px-8' : 'max-w-[640px]')}
              style={{ paddingTop: 'calc(var(--wizard-header-pt, max(var(--safe-top), 44px)) + 4px)' }}
            >
              {/* Top bar: back + stage mode / options (pinned below once scrolled) */}
              <div className={cn('bw-ed-topbar flex items-center justify-between gap-3 h-11 -mt-1 empty:hidden', pinnedBar && 'invisible')}>
                <NavBackButton pane variant="event" onClick={onClose} />
                {topBarActions(false)}
              </div>

              {strongHero ? (
                // Wide enough, the day stands beside the name and the place.
                <div className="flex flex-col gap-3 @min-[720px]:flex-row @min-[720px]:gap-8">
                  <div {...spot('details', null, 'date')} data-spot-around className="@min-[720px]:w-[270px] @min-[720px]:shrink-0">
                    <BigDate date={hasHeroDate ? event.date : null} label={hasHeroDate ? formatEventDateFull(event.date) : t('Date TBD')} size={100} of={gigTimes} />
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col gap-3">
                    <FitText {...spot('details', null, 'title')} data-spot-around as="h1" text={event.title} sizes={strongTitle} maxLines={2} wholeWords expandable className="bw-display" />
                    <div className="-mt-1 flex flex-col items-start gap-1.5">
                      <Facts>{heroChips}</Facts>
                      {(isRehearsal || isQuote || isPersonalGig) && (
                        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 self-stretch @min-[720px]:justify-start">
                          {heroWhen}
                          {heroAnswer}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-col gap-1.5">
                      {heroPlace}
                      <div data-place-row className="flex flex-wrap items-end justify-between gap-x-1.5 gap-y-3">
                        {/* No narrower than its pill: the weather goes under it, never over it. */}
                        <div className="flex-1 min-w-min">{heroPlaceDo}</div>
                        <div className="shrink-0">{heroAside}</div>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <>
              {/* Chips + title | dot-matrix date */}
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0 flex flex-col gap-2">
                  <Facts>{heroChips}</Facts>

                  <FitText {...spot('details', null, 'title')} data-spot-around as="h1" text={event.title} sizes={strongGig && !laptopPose ? strongTitle : FIT.stage} maxLines={3} wholeWords expandable className={strongGig ? 'bw-display' : 'bw-display-lg'} />
                </div>

                {/* On the day the large thing is the time that comes next: the date is words, under the title. */}
                {!dayView && (
                <div
                  className="shrink-0 flex flex-col items-end gap-2"
                  style={
                    {
                      '--dot-off': 'color-mix(in srgb, currentColor 18%, transparent)',
                    } as React.CSSProperties
                  }
                >
                  <DotText
                    text={heroDay}
                    size={40}
                    showGrid
                    label={hasHeroDate ? formatEventDateFull(event.date) : t('Date TBD')}
                  />
                  <span className="bw-label-sm opacity-85">{heroMonth}</span>
                </div>
                )}
              </div>

              {/* Venue + date·time | weather */}
              <div data-place-row className="flex flex-wrap items-end justify-between gap-x-1.5 gap-y-3">
                <div className="flex-1 min-w-min flex flex-col items-start gap-1.5">
                  {heroPlace}
                  {heroPlaceDo}
                  <span className="mt-1.5">{heroWhen}</span>
                </div>

                <div className="shrink-0">
                  {heroAside}
                </div>
              </div>
                </>
              )}
              {/* A band's gig and a rehearsal say them elsewhere: the day's card, the setlist's display, beside the answer. */}
              {timeTiles && !strongGig && !isRehearsal && !dayView && <div className="bw-ed-times-hero">{timeTiles}</div>}
            </div>
          </header>

          <EventSpots
            eventId={event.eventId}
            state={{ me: currentUserId, isAdmin, tabs: !!tab, members: dbMembers, canFindSub: canFindDeputy && !isQuote, subsListed: canFindDeputy, confirmPayout: payoutToConfirm, lineupInLine, lineupInRow: memberGig }}
            ready={spotsReady}
            read={spotsRead}
            failed={spotsFailed}
            shown={{ tab, sheet: activeSheet, rider: riderOpen }}
            loaded={{ answer: canRespond !== false, lineup: lineupReady && !membersLoading ? true : lineupFailed, subs: subsRead, todos: todosAsKept ? 'failed' : todos.loaded, rider: riderSays, readiness: readinessLoaded || lineupFailed }}
            onGo={(place) => {
              if (place.tab) setGigTab(place.tab);
              setActiveSheet(place.sheet ?? null);
              setRiderOpen(!!place.rider);
              if (place.findSub) setDeputyFor(resolvedMembers.find((m) => m.userId === place.findSub) ?? null);
            }}
          />

          <AboveButtonHome>
          {/* ═══ CONTENT SHEET ═══ */}
          {/* A short page (a personal gig, 111) still reaches the bottom of the screen. */}
          <div {...(tabletop ? leftScroll('event', `gig deck ${gigTab}`) : undefined)} className={cn('bw-ed-sheet @container relative -mt-8 grow shrink-0 flex flex-col rounded-t-[32px] bg-background', !tabletop && (showAnswerBar || (primary && primaryText)) && 'pb-6')}>
            {/* With large text the question (or what the next step is about) is the first thing under the date, its buttons alone at the bottom. */}
            {(showAnswerBar || (primary && primaryText)) && <AboveButtonSlot className={cn('mx-auto w-full px-4 pt-5', tab ? 'max-w-[1120px]' : 'max-w-[640px]')} />}
            <div
              className={cn(
                // Grows on a short page: the bar under it is at the bottom of the window, not in the middle.
                'mx-auto w-full grow shrink-0 px-4 flex flex-col gap-6',
                strongGig ? 'pt-4' : 'pt-6',
                tab ? 'max-w-[1120px] @min-[700px]:px-8' : 'max-w-[640px]',
                // Overview on a wide window: two columns, like the design's board.
                tab === 'overview' && '@min-[880px]:block @min-[880px]:columns-2 @min-[880px]:gap-6 @min-[880px]:[&>*:not([data-board-card])]:mb-6',
              )}
              style={{ paddingBottom: showAnswerBar ? '24px' : 'calc(var(--safe-bottom) + 48px)' }}
            >
              {inHead(<>
              {memberGig && dayView && gigChanged.length > 0 && <div className="-mb-4"><GigChangedCard changes={gigChanged} onGotIt={gigChangesRead} /></div>}
              {dayView && movedSince.length > 0 && <div className="-mb-4"><GigChangedCard changes={movedSince} /></div>}
              {dayView && (
                <GigDayCard
                  date={event.date}
                  times={{ loadIn: event.loadInTime, soundcheck: isPersonalGig ? undefined : event.soundcheckTime, show: event.time, end: event.endTime }}
                  venueTimes={venueTimes}
                  formatTime={formatEventTime}
                  personal={isPersonalGig}
                  venue={hasValidLocation ? { name: venueShown, address: [venueAddress, venueCityPart].filter(Boolean).join(', ') || undefined } : null}
                  onDirections={handleOpenMaps}
                  onEditTimes={editTimes ?? (isPersonalGig ? onEdit : undefined)}
                  onEditVenue={canEditOverview ? () => openEdit('venue') : isPersonalGig ? onEdit : undefined}
                  leave={goes && !there && !adminThere && trip.leave ? { at: trip.leave.at, step: trip.leave.step, how: tripHow(trip, t), onOpen: () => setTripOpen(true) } : null}
                  noDirections={primary?.kind === 'directions'}
                  clock={(at) => gigNow(gigTimes, at)}
                />
              )}
              {there && memberSetlist}
              {/* ─── THE NOTICE THAT OPENED IT (2.0) ─── */}
              <WhyYouAreHere eventId={event.eventId} />
              {/* ─── PARTS OF A NEW OR EDITED EVENT NOT SAVED (Dec 20 feedback 78, 79) ─── */}
              <UnsavedPartsCard
                eventId={event.eventId}
                onEditLineup={canEditOverview ? () => openEdit('lineup') : onEdit}
                onRetried={() => {
                  void reloadMembers();
                  void reloadTasks();
                  riderStage.reload();
                  setSetlistReloadKey((k) => k + 1);
                  // A setlist linked by the retry is the event's own field.
                  onEventUpdated?.();
                }}
              />

              {/* ─── A GIG CANCELLED WITH "CANCEL GIG" (Dec 20 feedback #75) ─── */}
              {gigCancelled && (
                <section
                  role="status"
                  data-testid="ed-gig-cancelled"
                  className="rounded-[16px] bg-card p-5 flex flex-col gap-3"
                >
                  <h2 className="bw-h3">{t('This gig was canceled')}</h2>
                  <p className="bw-body-sm text-muted-foreground">{t('Its lineup, money and notes are kept.')}</p>
                  {askKept && (
                    <KeptMoney
                      eventId={event.eventId!}
                      client={clientMoney}
                      quoteId={event.quoteId}
                      money={formatMoneyCents}
                      onChanged={onEventUpdated}
                    />
                  )}
                  {isAdmin && !isPast && onRestoreGig && (
                    <PillButton size="sm" fullWidth={false} variant="outline" disabled={gigStatusBusy} onClick={() => void runGigStatus(() => onRestoreGig(deputyCtx))}>
                      <RotateCcw className="w-3.5 h-3.5" />
                      {t('Put the gig back')}
                    </PillButton>
                  )}
                </section>
              )}
              {/* ─── THE CLIENT ACCEPTED A VERSION BEHIND THE QUOTE (2.0) ─── */}
              {canAskBalance && linkedQuote && (
                <AcceptedEarlierCard quote={linkedQuote} onOpenQuote={onOpenQuote ? () => onOpenQuote(String(linkedQuote.id)) : undefined} />
              )}
              {/* ─── A DATE DELETED FROM THE SERIES (Claude #297 r5 minors 5, 6) ─── */}
              {cancelledDate && (
                <section
                  role="status"
                  data-testid="ed-date-cancelled"
                  className="rounded-[16px] bg-card p-5 flex flex-col gap-3"
                >
                  <h2 className="bw-h3">{thisMoved ? t('Moved to {date}', { date: longDate(thisMoved.date) }) : t('This date was canceled')}</h2>
                  <p className="bw-body-sm text-muted-foreground">
                    {thisMoved ? t('The other dates stay as they are.') : t('The rehearsal on {date} is off. The other dates of the series stay as they are.', { date: longDate(occurrenceDate(event.date) || '') })}
                  </p>
                  {thisMoved && onOpenEvent && mayOpen(nightsICanOpen, thisMoved.eventId) && (
                    <PillButton size="sm" fullWidth={false} onClick={() => onOpenEvent(thisMoved.eventId)}>
                      {t('Open {date}', { date: longDate(thisMoved.date) })}
                    </PillButton>
                  )}
                  {thisMoved && mayMoveBack(thisMoved.from) && (
                    <PillButton
                      size="sm"
                      fullWidth={false}
                      variant="outline"
                      disabled={!!restoringDate}
                      onClick={() => void moveBack(thisMoved.from, true)}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {t('Move it back to {date}', { date: longDate(thisMoved.from) })}
                    </PillButton>
                  )}
                  {!thisMoved && isAdmin && onRestoreDate && (
                    <PillButton
                      size="sm"
                      fullWidth={false}
                      variant="outline"
                      disabled={!!restoringDate}
                      onClick={() => restoreDate(occurrenceDate(event.date) || '')}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      {t('Restore this date')}
                    </PillButton>
                  )}
                </section>
              )}

              {/* ─── RSVP (gig, once said yes: one line with Change; case 77) ─── */}
              {showGigAnswered && !answerInHero && (
                // Dropping out stays in the options (it asks first): this line only says the answer.
                <section
                  data-testid="ed-gig-answered"
                  {...spot('answer')}
                  aria-label={t('Your RSVP')}
                  className={cn('bg-card rounded-[16px] pl-5 py-3 flex items-center gap-3', canDropOut ? 'pr-3' : 'pr-5')}
                >
                  <span className="bw-label-sm min-w-0">{t('Your answer')}</span>
                  <span className="flex-1" />
                  {sendingAnswer ? (
                    <span className="bw-body-sm text-right min-w-0">{sendingAnswer}</span>
                  ) : (
                    <span data-testid="rsvp-answer" className="inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap bw-body-md font-semibold">
                      <Check className="w-4 h-4" aria-hidden />
                      {t("I'm in")}
                    </span>
                  )}
                  {/* As on a rehearsal: changing it is here too; a gig asks first (its admins are told). */}
                  {canDropOut && (
                    <PillButton variant="outline" size="sm" fullWidth={false} onClick={() => setAsk('drop')}>
                      {t('Change')}
                    </PillButton>
                  )}
                </section>
              )}
              {/* ─── RSVP (rehearsal, once answered: one line with Change) ─── */}
              {showRehearsalRsvp && !rehearsalPending && (!answerBesideHours || (changingAnswer && !nightOut)) && (
                <div role="group" aria-label={t('Are you coming?')} {...(answerBesideHours ? {} : spot('answer'))}>
                  <RsvpChoiceCard
                    key={String(answerBesideHours)}
                    onDone={answerBesideHours ? answerChanged : undefined}
                    title={t('Are you coming?')}
                    current={userResponse}
                    sending={sendingAnswer}
                    onChoose={handleRespond}
                    caption={rsvpCaption}
                    repeats={answersSeries}
                    nightOut={nightOut ? { text: cantNightText(event.date), onIn: onNightIn } : undefined}
                  />
                </div>
              )}

              {memberGig && !dayView && gigChanged.length > 0 && <div className="-mb-4"><GigChangedCard changes={gigChanged} onGotIt={gigChangesRead} /></div>}
              {!dayView && movedSince.length > 0 && <div className="-mb-4"><GigChangedCard changes={movedSince} /></div>}
              {tab && musicDisplay}
              {/* ─── TIME TILES (a rehearsal's are the hero's one line, the day of a gig its card) ─── */}
              {timeTiles && !dayView && !showMusic && (strongGig ? (
                <div {...spot('details')} data-spot-around>
                  <TimesRow times={nightTimes} onEdit={editTimes} className="rounded-[16px] bg-card text-card-foreground" />
                </div>
              ) : <div className="bw-ed-times-sheet">{timeTiles}</div>)}
              {/* No start time yet: one tap to the time (Dec 20 feedback 72). */}
              {!isQuote && !isPast && !event.time && editTimes && !dayView && (
                <PillButton
                  size="sm"
                  fullWidth={false}
                  variant="outline"
                  className="self-start"
                  icon={<Clock className="w-3.5 h-3.5" />}
                  onClick={editTimes}
                  data-testid="ed-set-time"
                >
                  {t('Set the time')}
                </PillButton>
              )}
              {/* ─── iPad: gig workspace tabs ─── */}
              {tab && (
                <div>
                  <SegmentedTabs
                    variant="fit"
                    label={t('Gig workspace')}
                    value={tab}
                    onChange={setGigTab}
                    tabs={[
                      { value: 'overview' as typeof gigTab, label: t('OVERVIEW') },
                      { value: 'setlist' as typeof gigTab, label: t('SETLIST') },
                      ...(riderHidden ? [] : [{ value: 'rider' as typeof gigTab, label: t('RIDER & STAGE') }]),
                      ...(isAdmin ? [{ value: 'money' as typeof gigTab, label: t('MONEY') }] : []),
                    ]}
                  />
                </div>
              )}
              {/* In this same full-width block: what comes in later, in one of its own, was drawn under the columns (WebKit). */}
              {tab === 'overview' && memberTop}
              </>)}


              {tab === 'setlist' && (
                <section className="flex flex-col gap-6" aria-label={t('Setlist')} {...spot('setlist')} data-spot-around>
                  {!setlistUnloaded && !setlistLoading && previewSongs.length > 0 ? (
                  // The head of an open list (ASPETTO §11): its name, its buttons at the end of the line;
                  // with no room there, a row of their own under it, filled.
                  <div data-gig-setlist-head className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <h2 className="bw-h1 grow-[999] min-w-0">{t('SETLIST · {count}', { count: shownSongs })}</h2>
                    <div className="grow flex flex-wrap items-center gap-2">
                      {setlistEditorShown
                        ? !setlistDraft.dirty && gigSetlist.actions({ onDone: () => setSetlistViewOnly(true), head: true })
                        : setlistActions(true)}
                      {gigSetlist.options}
                    </div>
                  </div>
                  ) : (
                  <SectionTitle
                    title={setlistUnloaded ? t('SETLIST') : t('SETLIST · {count}', { count: shownSongs })}
                    // The list below is the editor; the Edit page only when it can't be
                    // (never while the setlist failed to load: 233, its save would replace it).
                    action="edit"
                    actionLabel={isAdmin && onEdit && !canEditSetlist && !setlistError ? t('EDIT') : undefined}
                    onAction={isAdmin && onEdit && !canEditSetlist && !setlistError ? onEdit : undefined}
                  />
                  )}
                  {setlistLoading ? (
                    <p className="bw-body-sm text-muted-foreground">{t('Loading…')}</p>
                  ) : setlistUnloaded ? (
                    setlistLoadErrorCard
                  ) : setlistEditorShown ? (
                    <div className="bg-card rounded-[16px] p-4">
                      <GigSetlistEditor draft={setlistDraft} templatesBandId={event.band_id} ownSetlistId={event.setlistId} onOpenSong={openSongPage} onTakeOff={takeOffSetlist} />
                    </div>
                  ) : previewSongs.length > 0 ? (
                    gigSetlist.body
                  ) : (
                    <EmptyState bare>{t('No setlist yet')}</EmptyState>
                  )}
                  {liveReadiness}
                  <RsvpWaitingLine status={rsvpWaiting} />
                  {offlineReady}
                  {residencyRow}{stageManagerRow}
                  {offlineAudio}
                </section>
              )}

              {tab === 'rider' && (
                <RiderStageContent
                  state={riderStage}
                  isAdmin={isAdmin}
                  eventTitle={event.title}
                  venueName={hasValidLocation ? venueName : null}
                  dateLabel={hasHeroDate ? formatEventDateShort(event.date) : undefined}
                  people={lineupFirstNames}
                  canEditPlot={!isPast}
                  layout="board"
                />
              )}

              {tab === 'money' && (
                <section className="bg-card rounded-[24px] p-6 flex flex-col gap-3 w-full" aria-label={t('Money')}>
                  <span className="bw-label-xs text-muted-foreground">{t('Admin only')}</span>
                  <FeePayoutsContent
                    isAdmin
                    feeLabel={t('Band fee')}
                    feeValue={feeShownValue}
                    feeState={feeSet ? 'set' : feeTbd ? 'tbd' : noFeeSet ? 'none' : 'set'}
                    members={activeMembers}
                    gigAhead={gigAhead}
                    bandFund={bandFund}
                    bandFundPct={bandFundPct}
                    subs={subsBooked}
                    paidSupported={paidSupported}
                    formatMoney={formatMoneyCents}
                    onEditFee={editFee}
                    agreed={agreed}
                    feeAmount={feeAmount}
                    feeNote={feeNote}
                    {...expenseProps}
                    {...payoutProps}
                    settingPaid={settingPaid}
                    old={payoutsOld}
                    savedAt={lineupSavedAt}
                    error={markError || (lineupSavedAt ? null : membersError)}
                  />
                  {paidSupported && activeMembers.length > 0 && !allPaid && !payoutsLocked && (
                    <PillButton
                      variant={gigAhead ? 'outline' : 'primary'}
                      onClick={askMarkAll}
                      disabled={payoutsOld}
                      loading={markingPaid}
                      icon={<Check className="w-[18px] h-[18px]" />}
                    >
                      {t('Mark all as sent')}
                    </PillButton>
                  )}
                </section>
              )}

              {/* A date that left (moved or canceled) has nothing to answer or bring: only the series' own dates. */}
              {(cancelledDate ? (['upcoming', 'deleted', 'actions'] as const) : sectionOrder).map((key) => (
                <BoardCards key={key} board={tab === 'overview'}>{sections[key]}</BoardCards>
              ))}
            </div>
            {/* The page's end clears the mini player; the bars stay under it (gate 3, N4). */}
            {tabletop && bottomBars}
          </div>
          {!tabletop && bottomBars}
          </AboveButtonHome>
        </div>

        <UnsavedChangesSheet
          open={!!leaveAction}
          title={t('Save the setlist changes?')}
          saving={setlistDraft.saving}
          error={setlistDraft.error}
          onKeepEditing={() => {
            setLeaveAction(null);
            navCancel.current?.();
            navCancel.current = null;
          }}
          onDiscard={() => {
            navCancel.current = null;
            const go = leaveAction;
            setLeaveAction(null);
            setlistDraft.discard();
            go?.();
          }}
          onSave={async () => {
            const go = leaveAction;
            if (await setlistDraft.save()) {
              navCancel.current = null;
              setLeaveAction(null);
              go?.();
            }
          }}
        />

        <UnsavedChangesSheet
          open={liveAsks}
          title={t('Save the setlist changes?')}
          body={(isRehearsalLive ? t('The rehearsal plays the setlist as it is saved. Without them, your changes stay here.') : t('Live plays the setlist as it is saved. Without them, your changes stay here.'))}
          saveLabel={t('Save and open')}
          goOnLabel={t('Open without them')}
          saving={setlistDraft.saving || liveAfterSave}
          error={setlistDraft.error}
          onKeepEditing={() => setLiveAsks(false)}
          onDiscard={() => {
            setLiveAsks(false);
            setIsStageOpen(true);
          }}
          onSave={async () => {
            if (await setlistDraft.save()) setLiveAfterSave(true);
          }}
        />

        {/* Setlist changes waiting for Save (the setlist sheet shows its own). */}
        {setlistUnsaved && (
          <UnsavedChangesBar
            onCancel={setlistDraft.discard}
            onSave={() => void setlistDraft.save()}
            saving={setlistDraft.saving}
            error={setlistDraft.error}
          />
        )}

        {gigSetlist.overlays}

        {/* ═══ DRILL-DOWN BOTTOM SHEET (Setlist / Lineup / Fee / Notes) ═══ */}
        {/* iPhone Duo open: the event moves to the leading page while the sheet
            is on the trailing page (Figma "Open · Event detail / Gig | Event /
            Fee & payouts sheet"). */}
        <BwSheet
          picker
          open={!!activeSheet}
          onClose={() => setActiveSheet(null)}
          closeLabel={t('Close sheet')}
          zIndex={110}
          overline={
            activeSheet === 'fee' && isAdmin
              ? t('Admin only')
              : activeSheet === 'setlist' && isRehearsal && shownSongs > 0
                ? `${event.title} · ${shownSongs === 1 ? t('1 song') : t('{count} songs', { count: shownSongs })}`
                : event.title
          }
          title={
            <>
              {/* The names of what opens them: the page's tab or tile, and the title over the rehearsal's songs. */}
              {activeSheet === 'fee' && (isAdmin ? t('Money') : t('Your fee'))}
              {activeSheet === 'setlist' &&
                (isRehearsal
                  ? songsTitle
                  : // Not loaded (233): no count, "0" would say it is empty.
                    (setlistError || setlistLoading) && previewSongs.length === 0 ? t('Setlist') : t('Setlist · {count}', { count: shownSongs }))}
              {activeSheet === 'lineup' &&
                (isQuote ? t('Availability · {count}', { count: dateRows.length }) : t('Lineup · {count}', { count: memberCount }))}
              {activeSheet === 'notes' && t('Notes')}
            </>
          }
          headerAction={activeSheet === 'setlist' && !setlistLoading ? gigSetlist.options : undefined}
          footer={
            activeSheet === 'setlist' && !setlistEditorShown && previewSongs.length > 0 ? (
              setlistActions()
            ) : activeSheet === 'setlist' && setlistDraft.dirty ? (
              <UnsavedChangesBar
                inSheet
                onCancel={setlistDraft.discard}
                onSave={() => void setlistDraft.save()}
                saving={setlistDraft.saving}
                // Not linked yet (250): said once, by the list, with Try again.
                error={setlistDraft.linkPending ? null : setlistDraft.error}
              />
            ) : activeSheet === 'setlist' && setlistEditorShown && previewSongs.length > 0 ? (
              // Back to reading, with nothing changed.
              gigSetlist.actions({ onDone: () => setSetlistViewOnly(true) })
            ) : activeSheet === 'fee' && isAdmin && paidSupported && activeMembers.length > 0 && !allPaid && !payoutsLocked ? (
              <PillButton
                // Before the gig nobody is owed: paying ahead stays possible, it is not what to do.
                variant={gigAhead ? 'outline' : 'primary'}
                onClick={askMarkAll}
                disabled={payoutsOld}
                loading={markingPaid}
                icon={<Check className="w-[18px] h-[18px]" />}
              >
                {t('Mark all as sent')}
              </PillButton>
            ) : activeSheet === 'lineup' && lineupAction?.label === t('EDIT') ? (
              // Behind a tile alone (a gig today with everyone going): the lineup is edited from here.
              <PillButton variant="primary" icon={<Pencil className="w-[18px] h-[18px]" />} onClick={() => { setActiveSheet(null); lineupAction.run(); }}>
                {t('Edit lineup')}
              </PillButton>
            ) : undefined
          }
        >
          <div className="flex flex-col gap-3" {...spotScope(event.eventId)}>
            {activeSheet === 'fee' && (
              <FeePayoutsContent
                isAdmin={isAdmin}
                // A member's sheet is their fee: its title says it.
                feeLabel={isAdmin ? t('Band fee') : undefined}
                feeValue={feeShownValue}
                    feeState={feeSet ? 'set' : feeTbd ? 'tbd' : noFeeSet ? 'none' : 'set'}
                members={activeMembers}
                gigAhead={gigAhead}
                bandFund={bandFund}
                bandFundPct={bandFundPct}
                subs={isAdmin ? subsBooked : []}
                paidSupported={paidSupported}
                formatMoney={formatMoneyCents}
                onEditFee={
                  canEditOverview
                    ? editFee
                    : isAdmin && onEdit
                    ? () => {
                        setActiveSheet(null);
                        onEdit();
                      }
                    : undefined
                }
                agreed={agreed}
                feeAmount={feeAmount}
                feeNote={feeNote}
                {...expenseProps}
                {...payoutProps}
                settingPaid={settingPaid}
                old={payoutsOld}
                ownPaidAt={!isAdmin && currentUserId ? dbMembers?.find((m) => m.userId === currentUserId)?.paidAt : undefined}
                ownPayout={!isAdmin && currentUserId ? dbMembers?.find((m) => m.userId === currentUserId) : undefined}
                savedAt={lineupSavedAt}
                    error={markError || (lineupSavedAt ? null : membersError)}
              />
            )}

            {/* The title names one day, the songs are the whole series' (B1): said where they are changed. */}
            {activeSheet === 'setlist' && setlistEditorShown && repeatingRehearsal && <p role="note" className="bw-body-sm text-muted-foreground">{t('For all dates of this rehearsal.')}</p>}
            {activeSheet === 'setlist' && setlistEditorShown && <GigSetlistEditor draft={setlistDraft} layerZ={120} templatesBandId={event.band_id} ownSetlistId={event.setlistId} onOpenSong={openSongPage} onTakeOff={takeOffSetlist} />}
            {activeSheet === 'setlist' && !setlistEditorShown && (
              <>
                {previewSongs.length > 0 ? (
                  gigSetlist.body
                ) : setlistLoading ? (
                  <p className="py-8 text-center bw-body-sm text-muted-foreground">{t('Loading…')}</p>
                ) : setlistError && !online ? (
                  setlistNoSignal
                ) : setlistError ? (
                  // Not loaded and no copy on the device (233, L-A4): the setlist
                  // may well exist, so never "No setlist assigned", and no way to
                  // the Edit page, whose save would replace it with what it holds.
                  <div className="py-8 flex flex-col items-center justify-center text-center gap-3" role="alert">
                    <AlertCircle className="w-8 h-8 text-foreground" />
                    <p className="bw-h3">{t("Couldn't load the setlist")}</p>
                    <PillButton
                      variant="outline"
                      size="md"
                      fullWidth={false}
                      className="mt-1"
                      icon={<RotateCcw className="w-[18px] h-[18px]" />}
                      onClick={retrySetlist}
                    >
                      {t('Try again')}
                    </PillButton>
                  </div>
                ) : (
                  <EmptyState
                    title={t('No setlist assigned')}
                    actions={isAdmin && onEdit ? [{ label: t('Assign setlist'), onClick: () => { setActiveSheet(null); onEdit(); } }] : undefined}
                  >
                    {isAdmin ? t('Tap Edit to assign songs or a setlist to this event.') : t('The band admin has not attached a setlist yet.')}
                  </EmptyState>
                )}
              </>
            )}

            {activeSheet === 'lineup' && (
              <>
                {resolvedMembers.length > 0 ? (
                  <div className="flex flex-col gap-2">
                    {isQuote && dateAnswers.failed && <p role="status" className="bw-body-sm text-muted-foreground">{t('Couldn’t load who’s free')}</p>}
                    <RemindWaiting remind={remind} className="pb-2" />
                    {dateRows.map((m, i) => (
                      <div
                        data-testid={isQuote ? 'date-lineup-row' : undefined}
                        key={m.userId || i}
                        {...(m.userId ? { ...spot('lineup', m.userId), role: 'group', 'aria-label': m.name } : {})}
                        className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2 rounded-[16px] bg-card px-3 py-3"
                      >
                        <MemberRow className="w-auto flex-[1_1_calc(8.5rem*var(--bw-text-scale,1))]" member={m} availability={isQuote} noWord={m.unread} detail={rowDetail(m)} />
                        {feeOfRow(m)}
                        {/* Subs are asked once the gig is confirmed: the server refuses before (178). */}
                        {canFindDeputy && !isQuote && m.status === 'declined' && !coverOf(m) && (
                          <PillButton size="sm" variant="dark" fullWidth={false} className="shrink-0" onClick={() => setDeputyFor(m)}>
                            {t('Find a sub', { context: 'button' })}
                          </PillButton>
                        )}
                      </div>
                    ))}
                    {canFindDeputy && deputyRequests.some((r) => r.status !== 'cancelled') && (
                      <div className="flex flex-col gap-2 pt-2">
                        <span className="bw-label-xs text-muted-foreground uppercase">{t('Subs asked')}</span>
                        {deputyRequests
                          .filter((r) => r.status !== 'cancelled')
                          .map((r) => {
                            const replaced = resolvedMembers.find((m) => m.userId && m.userId === r.replaces_user_id);
                            return (
                              <button
                                key={r.id}
                                type="button"
                                {...spot('sub', r.id)}
                                className="text-left flex items-center justify-between gap-3 rounded-[16px] bg-card px-3 py-3"
                                onClick={() => setDeputyFor(replaced || resolvedMembers.find((m) => m.status === 'declined') || null)}
                              >
                                <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                                  <span className={PERSON_NAME}>{r.deputy_name}</span>
                                  <span className="bw-body-sm text-muted-foreground truncate">
                                    {[
                                      replaced ? t('for {name}', { name: replaced.name }) : instrumentText(r.role),
                                      deputyMessageMode(r) === 'update'
                                        ? t('Changed after their answer · send the update')
                                        : r.reply_note
                                          ? `“${r.reply_note}”`
                                          : null,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ') || t('Sub')}
                                  </span>
                                </span>
                                <span className="flex items-center gap-1.5 bw-label-sm shrink-0">
                                  <StatusDot tone={r.status === 'available' ? 'yes' : r.status === 'unavailable' ? 'no' : 'wait'} />
                                  {t(deputyStatusLabel(r), { context: 'member' })}
                                </span>
                              </button>
                            );
                          })}
                      </div>
                    )}
                  </div>
                ) : (
                  <EmptyState>{membersError ? membersError : t('No members assigned to this event yet.')}</EmptyState>
                )}
              </>
            )}

            {activeSheet === 'notes' && (
              <div className="flex flex-col gap-3">
                {/* Venue & address */}
                <div className="rounded-[16px] bg-card p-4 flex flex-col gap-3">
                  <div className="min-w-0 flex flex-col gap-1">
                    <span className="bw-label-sm text-muted-foreground">{t('Venue & location')}</span>
                    {personalNoPlace ? (
                      // Dec 20 feedback 111: no "TBD" for a personal gig; the way to add one.
                      onEdit ? (
                        <button type="button" onClick={onEdit} className="self-start bw-label-md underline decoration-dotted decoration-1 underline-offset-[3px] cursor-pointer active:opacity-70">
                          {t('Add a place')}
                        </button>
                      ) : null
                    ) : (
                      <span className="bw-label-md truncate">{venueShown}</span>
                    )}
                    {venueAddress && (
                      <span className="bw-body-sm text-muted-foreground truncate">{venueAddress}</span>
                    )}
                  </div>
                  {hasValidLocation && (
                    <div className="grid grid-cols-2 gap-2">
                      <PillButton variant="outline" size="sm" onClick={handleCopyAddress} title={t('Copy address')}>
                        <Copy className="w-3.5 h-3.5" />
                        {copiedAddress ? t('Copied') : t('Copy')}
                      </PillButton>
                      <PillButton variant="primary" size="sm" onClick={handleOpenMaps}>
                        {t('Directions')}
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </PillButton>
                    </div>
                  )}
                </div>

                {/* Notes */}
                <div className="rounded-[16px] bg-card p-4 flex flex-col gap-2">
                  <span className="bw-label-sm text-muted-foreground">{t('Notes')}</span>
                  <p className="bw-body-md whitespace-pre-wrap select-text">
                    {event.notes ? <LinkedText text={event.notes} /> : t('No additional notes recorded for this event.')}
                  </p>
                </div>
              </div>
            )}
          </div>
        </BwSheet>

        {/* ═══ OPTIONS ("…"): every role's secondary actions (U2.2 part 2) ═══ */}
        {/* The calendar's two choices are rows of it: with one, it is there from its first opening. */}
        {!calendarInfo ? (
          <OptionsSheet open={optionsOpen} onClose={() => setOptionsOpen(false)} overline={event.title} zIndex={110} actions={optionActions} />
        ) : (
          optionsSeen && <OptionsWithCalendar event={calendarInfo} open={optionsOpen} onClose={() => setOptionsOpen(false)} overline={event.title} zIndex={110} actions={optionActions} />
        )}

        {/* Share this gig: the card for Instagram, Facebook and the rest, and its public page (226). */}
        {canShare && event.eventId && (
          <ShareGigSheet
            open={shareOpen}
            onClose={() => setShareOpen(false)}
            eventId={event.eventId}
            eventType={event.eventType}
            source={shareSource}
            isAdmin={isAdmin}
            read={publicGig.read}
            onLinkChange={publicGig.setLink}
          />
        )}

        {/* Add to calendar, while an old link is still to check (OptionsWithCalendar has the two choices otherwise). */}
        <BwSheet
          open={calendarOpen && !!calendarInfo}
          onClose={() => setCalendarOpen(false)}
          closeLabel={t('Close')}
          tone="light"
          zIndex={110}
          overline={event.title}
          title={t('Add to calendar')}
        >
          {calendarInfo && <AddToCalendar named event={calendarInfo} />}
        </BwSheet>

        {/* Back to a quote: the gig leaves the lineup's calendars, so it asks. */}
        <ConfirmSheet
          open={ask === 'revert'}
          title={t('Revert to quote?')}
          body={
            memberCount > 0
              ? t(
                  "Back to a quote: the gig leaves the musicians' calendars ({count} in the lineup) until you confirm it again. Their answers are kept.",
                  { count: memberCount },
                )
              : t("Back to a quote: the gig leaves the musicians' calendars until you confirm it again. Their answers are kept.")
          }
          confirmLabel={t('Revert to quote')}
          cancelLabel={t('Keep the gig')}
          busy={isReverting}
          onConfirm={() => void handleRevertQuote()}
          onCancel={() => setAsk(null)}
          zIndex={120}
        />

        {/* Drop out: the admin is told. */}
        <ConfirmSheet
          open={ask === 'drop'}
          title={t('Drop out?')}
          body={answersSeries ? `${t('It repeats: dropping out is for all its dates.')} ${t('The admin will be notified.')}` : t('The admin will be notified.')}
          confirmLabel={t('Confirm drop')}
          destructive
          busy={isSubmitting}
          onConfirm={async () => {
            await handleDecline();
            setAsk(null);
          }}
          onCancel={() => setAsk(null)}
          zIndex={120}
        />

        {/* Cancel the gig, or one date of a rehearsal: which, when, and who is told at once (B2). */}
        <ConfirmSheet
          open={ask === 'cancel'}
          title={t('Cancel {name}?', { name: event.title })}
          body={
            <div className="flex flex-col gap-2">
              <p className="text-foreground">{longDate(cancelDay ?? (occurrenceDate(event.date) || ''))}</p>
              <p>
                {[
                  toldLine,
                  cancelDay ? t('The other dates stay as they are.') : t('Money and notes stay.'),
                ].join(' ')}
              </p>
              {!cancelDay && stayingLine && <p>{stayingLine}</p>}
              {!online && !cancelDay && <p>{t('You’re offline: the lineup is told when you’re back online.')}</p>}
              {deleteCheck === 'failed' && (
                <p>
                  {isRehearsal
                    ? t('Couldn’t read the subs on this rehearsal: tell them yourself.')
                    : t('Couldn’t read the subs on this gig: tell them yourself.')}
                </p>
              )}
            </div>
          }
          confirmLabel={cancelDay ? t('Cancel date') : t('Cancel gig')}
          cancelLabel={cancelDay ? t('Keep this date') : t('Keep the gig')}
          destructive
          busy={deleteCheck === 'loading' || gigStatusBusy}
          onConfirm={() => {
            setDeleteCheck('idle');
            setAsk(null);
            if (cancelDay) void onCancelSeriesDate?.(cancelDay);
            else if (onCancelGig) void runGigStatus(() => onCancelGig(deputyCtx));
          }}
          onCancel={() => {
            deleteSeq.current += 1;
            setDeleteCheck('idle');
            setAsk(null);
          }}
          zIndex={120}
        />

        {/* The whole series: how many dates, and who is told (walk B7). */}
        <ConfirmSheet
          open={ask === 'series'}
          title={t('Delete the whole series?')}
          body={
            <div className="flex flex-col gap-2">
              {seriesGoneLine && <p className="text-foreground">{seriesGoneLine}</p>}
              <p>{[t('Its notes go too.'), deleteCheck !== 'failed' && toldLine].filter(Boolean).join(' ')}</p>
              {!online && <p>{t('You’re offline: it’s deleted when you’re back online.')}</p>}
              {deleteCheck === 'failed' && <p>{t('Couldn’t read the subs on this rehearsal: tell them yourself.')}</p>}
            </div>
          }
          confirmLabel={deleteCheck === 'failed' ? t('Delete anyway') : t('Confirm delete')}
          cancelLabel={t('Keep the series')}
          destructive
          busy={deleteCheck === 'loading'}
          onConfirm={() => {
            setDeleteCheck('idle');
            setAsk(null);
            deleteGig('series');
          }}
          onCancel={() => {
            deleteSeq.current += 1;
            setDeleteCheck('idle');
            setAsk(null);
          }}
          zIndex={120}
        />

        {goes && <GettingThereSheet trip={trip} today={dayView} open={tripOpen} onClose={() => setTripOpen(false)} />}

        {/* Delete: a repeating rehearsal asks which dates (audit 05 #4). */}
        {repeatingRehearsal && deleteCheck === 'idle' ? (
          <ActionSheet
            open={ask === 'delete'}
            onClose={() => setAsk(null)}
            overline={event.title}
            title={t('This date or all of them?')}
            zIndex={120}
            actions={[
              ...(cancelledDate
                ? []
                : [{
                    key: 'date',
                    label: t('Cancel this date'),
                    // The question names the date and who is told, so it is asked once (B2).
                    hint: [
                      longDate(occurrenceDate(event.date) || ''),
                      dateSubs === 'read' && toldLine,
                      dateSubs === 'failed' && t('Couldn’t read the subs on this rehearsal: tell them yourself.'),
                    ].filter(Boolean).join(' · '),
                    icon: <XCircle />,
                    danger: true,
                    onSelect: () => onDelete?.('date'),
                  }]),
              { key: 'series', label: t('Delete the whole series'), icon: <Trash2 />, danger: true, onSelect: () => void askDeleteSeries() },
            ]}
          >
            <p className="bw-body-md text-sheet-foreground/80 mb-4">
              {t('This rehearsal repeats. Cancel only this date, or delete every date with its notes?')}
            </p>
          </ActionSheet>
        ) : (
          <ConfirmSheet
            open={ask === 'delete'}
            title={
              // A night of a series with a day of its own: the question says which day is called off (F10).
              isRehearsal && event.parentEventId && occurrenceDate(event.date)
                ? t('Delete the rehearsal on {date}?', { date: longDate(occurrenceDate(event.date)!) })
                : t('Delete {name}?', { name: event.title })
            }
            body={
              // R2-1: a list that can't be read is said, and never blocks the delete.
              deleteCheck === 'failed' ? (
                <div className="flex flex-col items-start gap-2">
                  <p>
                    {isRehearsal
                      ? t('Couldn’t read the subs on this rehearsal: tell them yourself.')
                      : t('Couldn’t read the subs on this gig: tell them yourself.')}
                  </p>
                  <PillButton variant="outline" size="sm" fullWidth={false} onClick={() => void askDelete()}>
                    {t('Try again')}
                  </PillButton>
                </div>
              ) : !online && !isQuote ? (
                [deleteSentence, t('You’re offline: it’s deleted when you’re back online.')].filter(Boolean).join(' ')
              ) : (
                deleteSentence
              )
            }
            confirmLabel={deleteCheck === 'failed' ? t('Delete anyway') : isPast ? t('Delete') : t('Confirm delete')}
            cancelLabel={isPast ? t('Keep it') : undefined}
            destructive
            busy={deleteCheck === 'loading'}
            onConfirm={() => {
              setDeleteCheck('idle');
              setAsk(null);
              deleteGig();
            }}
            onCancel={() => {
              deleteSeq.current += 1;
              setDeleteCheck('idle');
              setAsk(null);
            }}
            zIndex={120}
          />
        )}
      </motion.div>

      {canFindDeputy && (
        <AskDeputySheet
          open={!!deputyFor || addingSub}
          onClose={() => { setDeputyFor(null); setAddingSub(false); }}
          onRequestsChange={() => void loadDeputyRequests()}
          member={
            deputyFor && {
              userId: deputyFor.userId ?? null,
              name: deputyFor.name,
              role: deputyFor.role,
              fee: deputyFor.fee,
            }
          }
          ctx={deputyCtx}
        />
      )}
      {canTellSubs && (
        <TellSubsSheet
          open={!!tellSubs}
          onClose={() => setTellSubs(null)}
          ctx={tellSubs?.ctx ?? deputyCtx}
          subs={tellSubs?.tell ?? []}
          emailed={tellSubs?.emailed}
        />
      )}
      {canTellSubs && (
        <TellSubsSheet
          open={!!tellOff && tellOff.length > 0}
          onClose={() => {
            setTellOff(null);
            setSeriesOff(false);
          }}
          ctx={seriesOff && isRehearsal && deputyCtx ? { ...deputyCtx, series: true } : deputyCtx}
          subs={tellOff ?? []}
          reason="called_off"
          note={seriesOff ? [seriesGoneLine && `${seriesGoneLine}.`, t('Its notes go too.')].filter(Boolean).join(' ') : deleteSentence}
          action={{
            label: t('Confirm delete'),
            danger: true,
            onClick: () => {
              setTellOff(null);
              deleteGig(seriesOff ? 'series' : undefined);
              setSeriesOff(false);
            },
          }}
        />
      )}

      <QuoteShareModal
        members={selectedBand?.members}
        isOpen={isShareQuoteOpen}
        quote={linkedQuote || {
          quoteNumber: `EVT-${String(event.id).slice(0, 6).toUpperCase()}`,
          eventName: event.title,
          eventTitle: event.title,
          // No name: the message greets the client with "Hi there".
          clientName: event.clientName || '',
          eventType: (event.eventType as any) || 'wedding',
          eventDate: event.date,
          eventTimeStart: event.time,
          venueName: event.location,
          venueAddress: event.venueAddress,
          indoorOutdoor: event.indoorOutdoor || 'indoor',
          musicianCount: activeMembers.length || undefined,
          musicians: activeMembers.map((m, idx) => ({
            id: m.userId || `m-${idx}`,
            name: m.name,
            instrument: m.role,
            fee: m.fee,
            isExternal: false,
            isAvailable: true,
          })),
          currency: eventCurrency,
          baseFee: bandFeeNum,
          subtotal: bandFeeNum,
          netAmount: bandFeeNum,
          total: bandFeeNum,
          clientNotes: event.notes,
        }}
        bandId={event.band_id || selectedBand?.id}
        bandName={event.band_name || selectedBand?.name}
        onClose={() => setIsShareQuoteOpen(false)}
        // Sent (or answered already): this page and its sheet read the quote again, the calendar too.
        onSent={() => {
          reloadLinkedQuote();
          onEventUpdated?.();
        }}
        onAskClient={onOpenQuote ? (id) => {
          askWhenOpen(id);
          onOpenQuote(id);
        } : undefined}
        onOpenBandSettings={onOpenBandSettings ? () => onOpenBandSettings() : undefined}
      />

      {!!clientGap && !!event.eventId && (
        <PaidPriceSheet
          key={`${clientGap.paid}/${clientGap.price}`}
          eventId={event.eventId}
          gap={clientGap}
          title={event.title}
          open={howMuchOpen}
          onClose={() => setHowMuchOpen(false)}
          money={formatMoneyCents}
          onChanged={onEventUpdated}
        />
      )}

      {canRecordPart && !!event.eventId && (
        <RecordPaymentSheet
          eventId={event.eventId}
          title={event.title}
          open={recordOpen}
          onClose={() => setRecordOpen(false)}
          price={feeAmount}
          came={clientCame}
          markedPaid={clientPaid}
          currency={event.currency}
          money={formatMoneyCents}
          onChanged={onEventUpdated}
        />
      )}

      {canAskBalance && linkedQuote && (
        <BalanceRequestSheet
          open={isBalanceOpen}
          onClose={() => setIsBalanceOpen(false)}
          quote={linkedQuote}
          bandId={event.band_id as string}
          bandName={bands.find((b) => b.id === event.band_id)?.name || event.band_name || selectedBand?.name || ''}
          eventId={event.eventId}
          onChanged={onEventUpdated}
          onOpenGig={(id) => {
            // This page is the quote's gig: closing the sheet shows it. Another id opens that gig:
            // the sheet stays until the unsaved-changes question lets the jump happen.
            if (!id || id === event.eventId || !onOpenEvent) {
              setIsBalanceOpen(false);
              return;
            }
            guardUnsaved(() => {
              setIsBalanceOpen(false);
              onOpenEvent(id);
            });
          }}
          resume={balanceResume}
          onOpenPricing={
            onOpenBandSettings
              ? () => {
                  setIsBalanceOpen(false);
                  // 183: back from Pricing (saved or not) the balance sheet opens again and reads the new details.
                  onOpenBandSettings(reopenBalance);
                }
              : undefined
          }
        />
      )}

      <AnimatePresence>
        {riderOpen && showRiderStage && (
          <RiderStageScreen
            state={riderStage}
            isAdmin={isAdmin}
            eventTitle={event.title}
            venueName={hasValidLocation ? venueName : null}
            dateLabel={hasHeroDate ? formatEventDateShort(event.date) : undefined}
            people={lineupFirstNames}
            canEditPlot={!isPast}
            onClose={() => setRiderOpen(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isStageOpen && (
          <LiveBoundary key="live" runs={liveRuns} onLeave={closeLive}>
          <StageMode
            kind={stageKind ?? 'gig'}
            title={event.title}
            venue={venueName !== 'TBD' ? venueName : undefined}
            city={event.venueCity}
            dateLabel={hasHeroDate ? formatEventDateShort(event.date) : t('TBD')}
            date={event.date}
            accentColor="var(--accent-gig)"
            steps={
              // A rehearsal has no evening phases or times in live mode.
              isRehearsalLive
                ? []
                : [
                    { kind: 'loadIn' as const, label: t('Load-in'), time: event.loadInTime, display: '' },
                    { kind: 'soundcheck' as const, label: t('Soundcheck'), time: event.soundcheckTime, display: '' },
                    { kind: 'show' as const, label: t('Show'), time: gigTimes.start, display: t('TBD') },
                    { kind: 'end' as const, label: t('End'), time: event.endTime, display: t('TBD') },
                  ].filter((s) => s.time || s.display)
            }
            songs={stageLive.songs}
            bandId={event.band_id ?? undefined}
            songsLoading={setlistLoading}
            songsError={setlistError}
            offlineFrom={songsFromPack ?? (!online && livePack ? livePack.savedAt : undefined)}
            currentUserId={currentUserId}
            crew={stageCrew}
            onRetrySongs={retrySetlist}
            live={stageLive}
            session={isRehearsalLive ? rehearsalSession : undefined}
            notes={isRehearsalLive ? liveNotes : undefined}
            regia={stageRegia}
            songOpen={stageSongOpen}
            onSongOpenChange={setStageSongOpen}
            onSummaryOpenChange={setStageSummaryUp}
            summaryRequest={stageSummaryAsk}
            exitRef={stageExitRef}
            onClose={closeLive}
          />
          </LiveBoundary>
        )}
      </AnimatePresence>

      {/* Laptop pose (Figma "Duo · 11"): Stage mode as a floor wedge. Mounted
          only with Stage mode and only in the pose, since it keeps the screen
          awake and takes the arrow / page-turner keys while mounted. */}
      {/* The wedge and its sheet are Live: usable while BandWith is locked. */}
      <LiveLayerContext.Provider value={true}>
      {isStageOpen && laptopPose && !stageLive.v2 && !stageSummaryUp && (
        <LiveBoundary runs={liveRuns} onLeave={closeLive}>
        <FloorWedgeMode
          songs={stageLive.songs}
          rehearsal={isRehearsalLive}
          songsLoading={setlistLoading}
          title={event.title}
          bandId={event.band_id ?? undefined}
          userId={currentUserId}
          lyricsOn={stageSongOpen}
          onLyricsOnChange={setStageSongOpen}
          index={stageLive.index}
          onIndexChange={stageLive.select}
          skipped={stageLive.skipped}
          click={stageLive.click}
          playhead={stageLive.playhead}
          countIn={wedgeCount.available || wedgeCountStop ? { counting: wedgeCountStop, onPress: wedgeCountStop ? wedgeCount.stop : wedgeCount.start } : null}
          countInOptions={stageLive.countIn && stageLive.songs.length > 0 ? () => setWedgeCountSheet(true) : undefined}
          follow={{
            isLeader: stageLive.isLeader,
            following: stageLive.following,
            leaderSeen: stageLive.leaderSeen,
            leaderHere: stageLive.leaderHere,
            leaderName: stageLive.leaderName,
            connected: stageLive.connected,
            bluetooth: stageLive.bluetooth,
            bluetoothFollowers: stageLive.bluetoothFollowers,
            bluetoothUnsigned: stageLive.bluetoothUnsigned,
            fixBluetooth: stageLive.fixBluetooth,
            onToggle: stageLive.setFollowing,
            canTakeLead: stageLive.canTakeLead,
            takeLead: stageLive.takeLead,
            startOver: stageLive.resumed ? stageLive.startOver : undefined,
            leaderElsewhere: stageLive.leaderElsewhere,
            removed: stageLive.removed,
          }}
          // Stage mode's Exit: it asks first while the band's audio, beat light or Play run (case 241).
          onClose={() => (stageExitRef.current ? stageExitRef.current() : closeLive())}
          exitLabel={isRehearsalLive ? t('Exit rehearsal') : undefined}
          session={isRehearsalLive ? rehearsalSession : undefined}
          onShowSummary={() => setStageSummaryAsk((n) => n + 1)}
          notes={isRehearsalLive ? liveNotes : undefined}
        />
        </LiveBoundary>
      )}
      {isStageOpen && laptopPose && !stageLive.v2 && (
        <CountInSheet
          open={wedgeCountSheet}
          onClose={() => setWedgeCountSheet(false)}
          force={
            wedgeCount.forceable && !wedgeCount.available
              ? {
                  reason: liveSong?.backingTrack ? t('This song is played with a backing track: the track starts the band.') : t('Playback is running this song.'),
                  start: wedgeCount.start,
                }
              : null
          }
        />
      )}
      </LiveLayerContext.Provider>

      {canAddExpense && (
        <GigExpenseSheet
          open={expenseOpen || !!editingExpense}
          onClose={() => {
            setExpenseOpen(false);
            setEditingExpenseId(null);
          }}
          onSaved={gigExpenses.reload}
          expense={editingExpense}
          onDelete={deleteExpense}
          deleting={!!editingExpense && gigExpenses.deleting === editingExpense.id}
          deleteError={editingExpense && gigExpenses.deleteError?.id === editingExpense.id ? gigExpenses.deleteError.message : null}
          bandId={event.band_id as string}
          eventId={event.eventId as string}
          date={event.date}
          fee={bandFeeNum}
          unit={distanceUnitFor(bands?.find((b) => String(b.id) === String(event.band_id)) ?? selectedBand)}
          us={isUsBand(bands?.find((b) => String(b.id) === String(event.band_id)) ?? selectedBand)}
          formatMoney={formatMoneyCents}
        />
      )}
      {/* Plan F3: how and when of a payout, and the musicians' statements (sheets on <body>). */}
      {isAdmin && (
        <PayoutSheet
          open={!!payoutFor && (payoutFor.kind === 'all' ? owedNow.length > 0 : !!payoutMember)}
          onClose={() => setPayoutFor(null)}
          who={
            payoutFor?.kind === 'all'
              ? owedNow.length === 1
                ? owedNow[0].name
                : t('{count} musicians', { count: owedNow.length })
              : payoutMember?.name ?? ''
          }
          amount={formatMoneyCents(payoutFor?.kind === 'all' ? owedNow.reduce((sum, m) => sum + (Number(m.fee) || 0), 0) : Number(payoutMember?.fee) || 0)}
          today={todayLocal()}
          editing={payoutFor?.kind === 'edit'}
          initial={
            payoutFor?.kind === 'edit' && payoutMember
              ? { method: payoutMember.paidMethod ?? null, paidOn: payoutMember.paidOn ?? null, note: payoutMember.paidNote ?? null }
              : null
          }
          onConfirm={(details) => void confirmPayout(details)}
          bulk={payoutFor?.kind === 'all'}
          onUndo={
            payoutFor?.kind === 'edit'
              ? () => {
                  const userId = payoutFor.userId;
                  void askUndoPayout(userId).then((done) => {
                    if (done) setPayoutFor(null);
                  });
                }
              : undefined
          }
          old={payoutsOld}
          saving={markingPaid || !!settingPaid}
          error={markError}
          awaitsReceipt={receiptsOn && !(payoutFor?.kind === 'one' && payoutFor.userId === currentUserId)}
          pay={
            receiptsOn && payoutFor?.kind === 'one' && payoutMember?.userId && payoutMember.userId !== currentUserId && payoutPrefs
              ? {
                  name: payoutMember.name,
                  pref: payoutPrefs[payoutMember.userId] ?? null,
                  amount: Number(payoutMember.fee) || 0,
                  currency: eventCurrency,
                  // "Hudson Valley Wedding · Dec 6": what the musician reads in their payment app.
                  note: payNote(event.title, hasHeroDate ? shortDay(String(event.date).slice(0, 10), intlLocale()) : null),
                }
              : null
          }
        />
      )}
      {canStatements && (
        <StatementSheet
          open={statementsOpen}
          onClose={() => setStatementsOpen(false)}
          adminOnly
          bandId={event.band_id as string}
          bandName={bands?.find((b) => String(b.id) === String(event.band_id))?.name || event.band_name || selectedBand?.name}
          musicians={statementMusicians}
          today={todayLocal()}
          formatMoney={formatMoneyCents}
        />
      )}
      {confirmNode}

      {/* Card editors (admins, band gigs and rehearsals): sheets on <body>. */}
      {isAdmin && !!event.eventId && !!event.band_id && sheetKind && (
        <OverviewEditSheets
          card={editCard}
          onClose={() => {
            setEditCard(null);
            setSwitchTo(null);
          }}
          switchTo={switchTo}
          scope={editScope}
          onSwitch={onEditSwitch}
          event={sheetEvent}
          kind={sheetKind}
          api={editApi}
          lineup={sheetLineup}
          allEvents={allEvents}
          currentUserId={currentUserId}
          agreed={agreed}
          venueTimes={hasRiderStage && riderStage.available && riderStage.stageRead && riderStage.saveVenueTimes ? { ...venueTimes, save: riderStage.saveVenueTimes } : undefined}
          // Case 80: opened over the lineup sheet, which stays beneath (b2-nav: never close the page beneath).
          onFindSub={canFindDeputy ? setDeputyFor : undefined}
          onInvite={onInviteMember && (() => { backFromMembers.current = true; setEditCard(null); onInviteMember(); })}
          onAddSub={canFindDeputy ? () => setAddingSub(true) : undefined}
        />
      )}
      {!isPersonalGig && !isQuote && !!event.band_id && (
        <LivePackConsentSheet
          open={packSheetOpen}
          onClose={() => setPackSheetOpen(false)}
          userId={currentUserId}
          event={packRow}
          occurrenceDate={occurrenceDate(event.date) ?? undefined}
          songs={setlistSongs}
          rehearsal={isRehearsal}
          onAnswered={(_a, download) => setPackPending(download ?? null)}
        />
      )}
    </>
    </AtRehearsal.Provider>
  );
};

/** The missing readiness item, as the bottom primary names it ("setlist, rider"). */
function primaryItemName(key: ReadinessKey, t: ReturnType<typeof useT>): string {
  switch (key) {
    case 'setlist':
      return t('setlist');
    case 'lyrics':
      return t('lyrics & charts');
    case 'rider':
      return t('rider');
    case 'contract':
      return t('contract');
    case 'lineup':
      return t('lineup');
    case 'tasks':
      return t('to-dos');
    case 'deposit':
      return t('deposit');
    case 'time':
      return t('start time');
    case 'venue':
      return t('venue');
  }
}
