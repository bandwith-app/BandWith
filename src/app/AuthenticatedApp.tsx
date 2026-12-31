import { invitePossible } from '@/lib/inboxAsk';
import { inviteRehearsalSubs, loadRehearsalGigSeed, type InvitedSub, type RehearsalGigSeed } from '@/lib/services/rehearsalSubs';
import { hasMarks, marksFields } from '@/lib/setMarks';
import { rehearsalRows } from '@/lib/rehearsalLibrary';
import { ModerationHost } from '@/app/components/moderation/ModerationHost';
import { RepertoirePlaces } from '@/app/components/mysongs/RepertoirePlaces';
import { UnsentTextSheet } from '@/app/components/chat/UnsentTextSheet';
import { closeRehearsalTell, openRehearsalTell, rehearsalWhen, restoreAndTell, tellSubsNotEmailed, useNoNoticeOverTell, useRehearsalTell, useRehearsalTellCount } from '@/lib/rehearsalTell';
import { RehearsalSubsToTellSheet } from '@/app/components/rehearsal/RehearsalSubsToTellSheet';
import { settleProductUpdatesDefault } from '@/lib/services/notificationPrefs';
import { handleBackFromStack, setAppBack, type BackMode } from '@/lib/backStack';
import type { DeputyRequestContext } from '@/app/components/band/AskDeputySheet';
import { TellAfterDeleteHost, disarmTellAfterDelete, fireTellAfterDelete, readSubsBeforeBackOn, readSubsBeforeBackOnById, readSubsBeforeCancel } from '@/app/components/band/TellAfterDelete';
import { UndoDeleteToast } from '@/app/components/ui/UndoDeleteToast';
import { allowAndroidInstalls, androidInstallMessage, openAndroidUpdate, useAndroidInstallState, useAndroidUpdate } from '@/lib/androidUpdate';
import { closePageOnTop } from '@/app/nav/closePageOnTop';
import { askAgainIfTyped, runGuarded, type Guard } from '@/lib/unsavedGuard';
import { askToLeaveLive } from '@/lib/liveAsk';
import { lockGate } from '@/lib/liveLock';
import { occurrenceDate } from '@/lib/rehearsalSession';
import { backFromLive, type OpenGig } from '@/lib/liveReturn';
import { REOPEN_GONE_EVENT, REOPEN_LIVE_EVENT, REOPEN_OFF_EVENT } from '@/app/components/livelock/LiveLockLayer';
import { homeQuotes } from '@/lib/homeQuotes';
import { isMemberDate } from '@/lib/memberDates';
import { useFocusReturn } from '@/app/hooks/useFocusReturn';
import { useOutsideNames, useRereadOn } from '@/app/hooks/useDayLineups';
import { useHandOver } from '@/app/hooks/useHandOver';
import { savedOverList } from '@/lib/savedOverList';
import { TakenDatesProvider } from '@/app/components/event/takenDates';
import { NavProvider, closeEveryCopy, emitNavigate, useCloseOnNavigate, useLayerFlag, useLayerValue, useNavStore, useWaitsBehind } from '@/app/nav/useNav';
import { layerIn, openedSince, placeKey, topOf, type NavState } from '@/app/nav/navModel';
import { MEMBERS_LIST, forgetLeft, hasLeftOpen, useLeftScroll } from '@/app/nav/leftOpen';
import { useNoticeInFront } from '@/app/nav/useNoticeInFront';
import { useProfileBeside } from '@/app/nav/useProfileBeside';
import { useBandDetailsPage } from '@/app/nav/useBandDetailsPage';
import { useLeavesWithList, leaveForNotice } from '@/app/nav/useLeavesWithList';
import { ReadAgain } from '@/app/components/academy/ReadAgain';
import { APP_TOAST_EVENT, APP_TOAST_DISMISS_EVENT, type AppToast } from '@/lib/appToast';
import { useSignOutFailedNotice } from '@/app/hooks/useSignOutFailedNotice';
import React, { useLayoutEffect, useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useHubShell } from '@/app/components/bw/HubLayout';
import type { MoneyPart } from '@/app/views/AnalyticsView';
import { flushSync } from "react-dom";
import { useAfterClose } from '@/app/hooks/useAfterClose';
import { uuidToNumericId } from '@/lib/numericId';
import { useCurrentKey } from '@/lib/useCurrentKey';
import { AnimatePresence, motion } from "motion/react";
import { Loader2, MessageSquare, CheckCircle2, AlertCircle, Info, X, XCircle, EyeOff } from '@/app/components/icons';
import { cn } from "@/app/components/ui/utils";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";

import { useAuth } from "@/lib/AuthContext";
import { useBand } from "@/lib/BandContext";
import { useScrollDirection } from "@/app/hooks/useScrollDirection";
import { syncSystemBarsAppearance } from "@/lib/systemBars";
import { haptic } from "@/lib/haptics";
import { isPlugNotice } from "@/lib/plugNotice";
import { asksAnswer, heldAt, isNew, lookedAs, needsYourAnswer, seenAs, type Seen } from "@/lib/inboxClear";
import { adminNamesToTell, answerDoneToast, answerNoticeInput, forgetUntoldFor, resendUntold, sendAnswerNotice, untoldAnswers, type AnswerNoticeOutcome } from "@/lib/answerNotice";
import { useSaveToast, type SaveToast } from "@/app/hooks/useSaveToast";
import { deleteEventDraft, useEventDrafts, type EventDraft } from "@/lib/wizardDrafts";
import { carryDraft } from "@/lib/rehearsalCarry";
import type { RehearsalCarry } from "@/app/components/rehearsal/types";
import { DraftPreviewSheet } from "@/app/components/drafts/DraftPreviewSheet";
import { DateHoldSheet } from "@/app/components/dashboard/DateHoldCard";
import { useMyDateHolds } from "@/app/hooks/useDateHolds";
import { isDemoMode, supabase } from "@/lib/supabase";
import { accountEpoch, isDeviceAccount } from '@/lib/deviceAccount';
import { getPermissions, type UserRole } from "@/lib/permissions";
import {
  useEvents,
  useUpcomingEvents,
  useNotifications,
  useSwitchedOffHidden,
  useQuotes,
  useDashboardData,
  useExpandedFinanceData,
  useExpandedQuotesData,
  useChats,
} from "@/app/hooks/useData";
import {
  markAsRead as markNotificationAsRead,
  markSeen,
  notifyEventMembersCreated,
  notifyEventMembersRemoved,
  notifyEventPendingConfirmations,
  declineNotice,
} from "@/lib/services/notifications";
import {
  getUserEventMembership,
  inviteToEvent,
  createEvent,
  deletePersonalGig,
  getLineupRows,
} from "@/lib/services/events";
import type { EventMember, Event } from "@/lib/services/events";
import { pollPrompt, settledPollNoticeIds } from "@/lib/pollAsks";
import { noteSeen } from "@/lib/inboxSeen";
import { respondToOwnInvite, respondToOwnResidencyInvite, InviteResponseError, invitePrompt } from "@/lib/services/inviteResponse";
import { residencyInviteAnswer, residencyOfflineRefusal } from "@/lib/residency";
import { bookedUserIds, goingCount } from "@/lib/whoIsFree";
import { datesWithANo, withCovers, type CoveredBy } from "@/lib/covers";
import { myAnswerOf } from "@/app/components/calendar/DateRow";
import { DeclinedDateSheet, type DeclinedDate } from "@/app/components/calendar/DeclinedDateSheet";
import { keptSongCounts } from "@/lib/offline/repertoire";
import { useOnline } from "@/lib/offline/useOnline";
import { readSongCount, createSetlist, deleteSetlist } from "@/lib/services/songs";
import { loadedAfterMove, saveExistingGigSetlist, SetlistConflictError } from "@/lib/services/gigSetlistSave";
import { contactOfQuote } from "@/lib/quoteContacts";
import { updateLinkedQuoteEvent, linkedQuoteSaveToast } from "@/lib/services/linkedQuoteEvent";
import { readRefusedLiveOps, LIVE_REFUSED_EVENT, keepRefused } from "@/lib/liveOutbox";
import { keyWhy } from "@/app/components/settings/RefusedLiveChanges";
import { changedMeanwhile, eventChangeText, notSavedOnGig, refusedEventChange, setEventTitles, setlistNotSavedOnGig } from "@/lib/offline/droppedEventChange";
import { diffSetlist, entriesFromRows, hasSetlistChange, type SetlistChange } from "@/lib/setlistChanges";
import { notifySetlistSaved } from "@/lib/services/setlistNotify";
import { newsBefore } from "@/lib/tellBand";
import type { Held } from "@/lib/heldWrites";
import { bandChatRows } from "@/lib/chatBandRows";
import { eventChatInList } from "@/lib/chatEventOpen";
import { receiptFor, removeChatFromList, createChat as createChatService, chatErrorMessage } from "@/lib/services/chats";
import { createdToast } from "@/lib/createdToast";
import { UserError, userMessage } from "@/lib/userError";
import { ToastActions, ToastText } from "@/app/components/bw/ToastText";
import { deleteNotification as deleteNotificationService, createNotification, notifyMemberNote } from "@/lib/services/notifications";
import { collapseInbox, rowIds, withoutRows, type InboxRow } from "@/lib/inboxDuplicates";
import { useAppIconNumber } from "@/app/hooks/useAppIconNumber";
import { useLeaveNotices } from "@/lib/leaveNotice";
import { ErrorState } from "@/app/components/ui/ErrorState";
import { LeadingCompanionSlot } from "@/app/components/duo";
import { usePosture } from "@/lib/posture";
import { MiniPlayer } from "@/app/components/ui/MiniPlayer";
import { LyricsViewer } from "@/app/components/ui/LyricsViewer";
import { SongSuggestionsView } from "@/app/components/songs/SongSuggestionsView";
import { ToPractisePage } from "@/app/components/dashboard/ToPractisePage";
import { BandFilesPage } from "@/app/components/band/BandFilesPage";
import { closeBandFiles, openBandFiles, useBandFilesPage } from "@/lib/bandFilesPage";
import { closeToPractise, openToPractise, useToPractisePage } from "@/lib/toPractisePage";
import { SuggestSongChangeSheet } from "@/app/components/songs/SuggestSongChangeSheet";
import { ChordEditor, closeChordEditor } from "@/app/components/songs/ChordEditor";
import { PersonalLayerSheets } from "@/app/components/songs/PersonalLayer";
import { openSongSuggestions, closeSongSuggestions, closeSuggestChange, songSuggestionsOpen, type SuggestionsScreen } from "@/lib/services/songSuggestions";
import type { PageInFrontRef } from "@/app/nav/useBeneath";
import { REPERTOIRE_LIST, openSongAt, type SetlistPlace, type SongTarget } from "@/lib/songEdit";
import { setSongPageOpener } from "@/lib/practiceOpen";
import { closeLyrics } from "@/lib/lyrics";
import { ReceivedChartSheet } from "@/app/components/rehearsal/ReceivedChartSheet";

import { USER } from "@/app/data/user";
import { EventItem, EventStatus } from "@/app/data/events";
import { ChatType, ChatFilterType, ChatItem } from "@/app/data/chats";
import { NotificationItem } from "@/app/data/notifications";
import { toUiBand, type Band } from "@/app/data/bands";
import { bandMarks } from "@/lib/bandColor";
import type { BandWithMembers } from "@/lib/services/bands";
import { useOnlinePresence, refreshPresenceBands } from "@/lib/services/presence";

import { TabName, ExpandedCardType, CreateEventType } from "@/app/types";

import { Header } from "@/app/components/layout/Header";
import BottomNavigation from "@/app/components/layout/BottomNavigation";
import { useRailLayout } from "@/lib/deviceRegions";
import { syncOpenEvent } from '@/lib/openEventSync';
import { tabOwnsSecondPage } from '@/lib/secondPage';
import { whatChanged, type ChangesAbove, type Present } from "@/lib/whatChanged";
import { SMALL_TOAST } from "@/app/components/bw/smallToast";
import { useSayOverPage } from "@/app/hooks/useSayOverPage";
import { UnsavedChangesSheet } from "@/app/components/bw/UnsavedChanges";
import { IdentityHub, type BandHalf } from "@/app/components/layout/IdentityHub";
import { PendingInvitesPrompt, openInviteNotice } from "@/app/components/notifications/PendingInvitesPrompt";
import { JoinRequestsPrompt } from "@/app/components/notifications/JoinRequestsPrompt";
import { SwitchBandPopup } from "@/app/components/layout/SwitchBandPopup";

import { HomeView as HomePage } from "@/app/views/HomeView";
import { ChatView as ChatsPage } from "@/app/views/ChatView";
import { FirstChat } from "@/app/components/chat/FirstChat";
import { EventsView as EventsPage } from "@/app/views/EventsView";
import { EmptyPane } from "@/app/components/bw/EmptyPane";
import { useSideBySide } from "@/app/components/bw/StartPage";
import type { NewChatTab } from "@/app/components/chat/ChatStart";
import { PastEventsView as PastEventsPage } from "@/app/views/PastEventsView";
import { ResidencyScreen as ResidencyPage } from "@/app/components/residency/ResidencyScreen";
import { showAppToast } from "@/lib/appToast";
import { requestDeleteBandSheet, useSheetRequestsEnd, requestInviteSheet } from "@/app/components/notifications/InviteNoticeActions";
import { goneNotice, leftBandOf } from "@/lib/leftBandNotice";
import { withLeftMembers } from "@/lib/lineupLeft";
import { onChatsGone, isGone } from "@/lib/chatsGone";
import { useLoad } from "@/lib/loadState";
import { getFormerBandMoney, type FormerBand } from "@/lib/services/formerMoney";
import { CREATE_BAND_EVENT } from "@/lib/createBandAsk";
import { closeLyricsToLeave, formTakesAll, useMusicCovered, useMusicHost } from "@/lib/musicPlace";
import { useBackWiring } from "@/lib/useBackWiring";
import { deleteBandEvent, deleteLinkedQuotes } from "@/lib/services/eventDelete";
import { QuoteLeftSheet } from "@/app/components/event/QuoteLeftSheet";
import { DeputyGigsScreen, useMyDeputyGigs } from "@/app/components/deputy/DeputyGigsScreen";
import { focusFirstRequest } from "@/app/components/deputy/focusFirstRequest";
import { useDeputyClaim } from "@/lib/deputyClaim";
import { emailActionScreen, takePendingEmailAction } from "@/lib/emailAction";
import { listDeputyRequests } from "@/lib/services/deputies";
import { AppOfflineBanner } from "@/app/components/ui/OfflineBanner";
import { useNetworkStatus, isOfflineError, reportNetworkStatus } from "@/lib/offline/useNetworkStatus";
import { errorFrom, isNoAnswer } from "@/lib/offline/networkErrors";
import { subscribeNetworkStatus } from "@/lib/offline/networkState";
import { isAnswerSending, enqueueMutation, eventChangeWaiting, OFFLINE_SAVE_FAILED, rereadSyncQueue, waitingFees, waitingGigs, type QueuedRsvp } from "@/lib/offline/syncQueue";
import { requestSync } from "@/lib/offline/syncNow";
import type { GigInside } from "@/lib/offline/gigInside";
import { insideForOff, lineupForOff, openedForOff, putBackByHand, sendOrKeep, undoGigOff, undoSettled, waitingAction, type Undone } from "@/lib/offline/keptActions";
import { setGigOffTeller } from "@/lib/offline/keptActionReplay";
import { madeOnWaiting } from "@/lib/services/eventFees";
import { editedAs, isCancelledNow } from "@/lib/services/cancelledMeanwhile";
import { addedAgain, lineupMovedHere, moneySavedHere, pageLineupSave, pageMoneyChange, queuedPageLineup, type PageMoneyChange, type PageMoneySaved } from "@/lib/services/editPageSave";
import { usePageAnswers, type PageAnswer } from '@/lib/usePageAnswers';
import { lineupAnswerChanged, openedMembership, pageAnswerAfterDropped, pageAnswerFromServer, pendingRsvps, answerOp, queueOwnInviteAnswer, newAnswerRequestId, rollBackUnsentAnswers, sendOrQueueRsvp, unhideServerAnswered, unhideUnsentDeclines, waitingSince, withServerAnswers, withWaitingAnswers } from "@/lib/offline/rsvpQueue";
import { answersLeftCount, realEventId, subscribeToSyncQueue } from "@/lib/offline/syncQueue";
import { answerGivenText } from "@/lib/everyDate";
import { answeredDate, eventStartTime, inviteWhen, isResidencyInvite, movedSinceNotice, seriesSeen, type InviteWhen } from "@/lib/inviteWhen";
import { deleteRehearsalDate, moveRehearsalDateOnly, restoreRehearsalDate } from "@/lib/services/rehearsalSkip";
import { withSkippedDate } from "@/lib/recurrenceSkips";
import { changedInForm, editToQueue, openedRow, type EventRow, type RowEdit } from "@/lib/eventRowChange";
import { saveRowAsking, settleFirst } from "@/lib/changedMeanwhile";
import { editPageRow } from "@/lib/editPageRow";
import { ChangedMeanwhileSheet } from "@/app/components/event/edit/ChangedMeanwhileSheet";
import { extendedSeriesEnd, withSeriesEnd } from "@/lib/seriesEnds";
import { isNightAsked, isSkippedOccurrence, occurrenceOn, openDateFor } from "@/lib/recurrenceSkips";
import type { EditableEvent } from "@/lib/eventOverviewEdit";
import { newOfflineId, newUuid } from "@/lib/uuid";
import { sendPageMoney, type QueuedEventExtras } from "@/lib/offline/eventExtras";
import { newQueuedRemoval } from "@/lib/offline/queuedRemoval";
import { getOfflineItem, setOfflineItem, getCacheKey } from "@/lib/offline/storage";
import { todayLocal } from '../lib/dates';
import { quoteSavedNotice } from '../lib/quoteSavedNotice';
import { quoteAfterLineupNotSaved } from '../lib/quoteLineupNotSaved';
import { newQuoteEditorProps } from './components/quotes/newQuoteHost';
import { onAppResume } from '@/lib/appResume';
import type { QuoteTurn } from '@/lib/quoteTurn';
import { bandMoneyStats, dashboardRevenueFallback, feeCurrency, memberPayStats } from '@/lib/homeMoney';
import { MyMoneySheet } from '@/app/components/money/MyMoneySheet';
import { getActiveSymbol, useCurrency } from '@/lib/currency';
import { moneyWithCents } from '@/lib/gigExpenses';
import { effectiveStatus, waitsForSignature, type Contract } from '@/lib/services/contracts';
import { keepCopy, readCopy } from '@/lib/offline/keptCopy';
import { addDaysLocal, countDueTasks, EMPTY_ASSET_STATUS, mergeAssetCounts, type AssetCounts } from '@/lib/assetStatus';

import { lazyLayer } from '@/app/components/ui/lazyLayer';
import { guardLayer } from '@/app/components/ui/LayerBoundary';
const BandMembersView = lazyLayer(() => import("@/app/views/BandMembersView").then(m => ({ default: m.BandMembersView })), 'hub');
const NewSong = lazyLayer(() => import("@/app/components/songs/NewSong").then(m => ({ default: m.NewSong })), 'hub');
const SetlistManagerView = lazyLayer(() => import("@/app/views/SetlistManagerView").then(m => ({ default: m.SetlistManagerView })), 'hub');
const SettingsView = lazyLayer(() => import("@/app/views/SettingsView").then(m => ({ default: m.SettingsView })), 'hub');
const AnalyticsView = lazyLayer(() => import("@/app/views/AnalyticsView").then(m => ({ default: m.AnalyticsView })), 'hub');
const InventoryView = lazyLayer(() => import("@/app/views/InventoryView").then(m => ({ default: m.InventoryView })), 'hub');
// Each large page in its own boundary: one that breaks leaves the others and the tab bar (N2).
const EventDetail = guardLayer(EventPage);
const ChatDetailModal = guardLayer(ChatPage, 'detail', (p) => p.chat.id);
const ResidencyScreen = guardLayer(ResidencyPage, 'hub');
const PastEventsView = guardLayer(PastEventsPage, 'hub');
const FinanceExpanded = guardLayer(FinancePage, 'hub');
const QuotesExpanded = guardLayer(QuotesPage, 'hub');
const HomeView = guardLayer(HomePage, null);
const ChatView = guardLayer(ChatsPage, null);
const EventsView = guardLayer(EventsPage, null);
/** One empty list for the inbox filter (same array every render). */
const NO_NOTIFICATIONS: never[] = [];
const NO_TARGETS: never[] = [];
const NO_FORMER_BANDS: FormerBand[] = [];
const ContractsView = lazyLayer(() => import("@/app/views/ContractsView").then(m => ({ default: m.ContractsView })), 'hub');
import type { ContractPrefill } from "@/app/views/ContractsView";
const BandTodosView = lazyLayer(() => import("@/app/views/BandTodosView").then(m => ({ default: m.BandTodosView })), 'hub');
const RidersView = lazyLayer(() => import("@/app/views/RidersView").then(m => ({ default: m.RidersView })), 'hub');
const TaskTemplatesView = lazyLayer(() => import("@/app/views/TaskTemplatesView").then(m => ({ default: m.TaskTemplatesView })), 'hub');
const CreateEventModal = lazyLayer(() => import("@/app/components/dashboard/CreateEventModal").then(m => ({ default: m.CreateEventModal })));
const QuoteCreationWizard = lazyLayer(() => import("@/app/components/quotes/QuoteCreationWizard").then(m => ({ default: m.QuoteCreationWizard })));
type NewQuoteCreate = import("@/app/components/quotes/QuoteCreationWizard").QuoteCreationWizardProps['onCreate'];
type NewQuoteInput = Parameters<NewQuoteCreate>[0];
type NewQuoteOptions = Parameters<NewQuoteCreate>[1];
const BandPricingModal = lazyLayer(() => import("@/app/components/quotes/BandPricingModal").then(m => ({ default: m.BandPricingModal })));
const QuoteShareModal = lazyLayer(() => import("@/app/components/quotes/QuoteShareModal").then(m => ({ default: m.QuoteShareModal })));
/** A quote save that found no connection (nothing saved, nothing queued). */
const QUOTE_NEEDS_CONNECTION = "quote:needs-connection";
import type { PricingModalTabType } from "@/app/components/quotes/BandPricingModal";

import { EventData } from "@/app/components/dashboard/EventCard";
import { EventDetail as EventPage } from "@/app/components/dashboard/EventDetail";

import {
  FinanceExpanded as FinancePage,
  QuotesExpanded as QuotesPage,
} from "@/app/components/dashboard/expanded";

import { GuidedTour } from "@/app/components/onboarding/GuidedTour";
import { resumeTour, tourAutoStart, tourRoleFor, type TourActionKind, type TourRole } from "@/lib/guidedTour";
import { START_TOUR_EVENT, type StartTourDetail } from "@/lib/tourRole";
import { useBandFlag } from "@/lib/flags";
import { CURRENT as WHATS_NEW, itemsFor as whatsNewItems, markCardsSeen, shouldShowCards, demoPreview as demoWhatsNew } from "@/lib/whatsNew";
import { WhatsNewCards } from "@/app/components/onboarding/WhatsNewCards";
import { useLiveV2 } from "@/lib/liveV2";
import { Quote } from "@/app/data/quotes";
import { clearLineupOwed, markHoldIfEventMissing, markLineupOwed, setQuoteHoldOwner } from "@/lib/quoteHoldFailed";
import { createQuote as createQuoteDB, updateQuote as updateQuoteDB, getQuote as getQuoteDB, appQuoteToDbRecord, quoteUpdateRecord, appMusiciansToDb, dbQuoteToAppQuote, saveQuoteWithLineup, nameOldCustomLines, isLineupChangedError, isQuoteMovedError, changedQuoteLineup, confirmQuoteEventAsGig, isOpenOfferError, unconfirmQuoteEvent, revertEventToQuote, type GigConfirmUndo } from "@/lib/services/quotes";
import { revertRefusalText, revertDoneText } from '@/lib/quoteAnswer';
import {
  holdNewQuoteDate,
  retryQuoteHold,
  savedQuoteMessage,
  sweepHolds,
  type QuoteHoldMiss,
} from '@/lib/quoteSaveSteps';
import { finishEarlierQuoteSave, QuoteChangedSince, isSavedAlready, type SavedBefore } from '@/lib/quoteSaveAgain';
import { isGigMismatchError, republishClientQuote, type QuoteMessageKind } from "@/lib/services/quoteLinks";
import { rememberSend, setUnfinishedSendsOwner } from "@/lib/unfinishedSends";
import { useQuoteNews } from "@/app/hooks/useQuoteNews";
import { useFinishSends } from "@/app/hooks/useFinishSends";
import { shareStepAfterEdit } from "@/lib/quoteUpdateStep";
import type { Quote as AppQuote } from "@/app/data/quotes";
import { quoteMusicianFee } from "@/lib/services/quoteMath";
import { declinedEventsOf, passesTypeFilter } from "@/lib/declinedDates";
import { answerDeputyGig, listCoversOf, whoPlaysForMe } from "@/lib/services/deputies";
import { missingEventWords, missingWhy } from "@/lib/missingEvent";
import { DATE_HOLDS_CHANGED, fetchMyDateHolds, holdPlace, isDateHoldType, isQuoteStageEvent, dateAnswerOp, type DateHold } from "@/lib/dateHolds";
import { possibleGigs } from "@/lib/yourTurn";
import { useQuotesOf } from "@/app/hooks/useQuotesOf";

import { ChatDetailModal as ChatPage, NewChatModal } from "@/app/components/chat";
import { EditProfileModal, CreateBandModal } from "@/app/components/profile";
import { freeBandLimitHit } from "@/lib/newBandRoom";
import { showPlanLimit } from "@/lib/planLimit";
import { PersonalGigModal } from "@/app/components/modals/PersonalGigModal";
import { NoBandRehearsalModal } from "@/app/components/modals/NoBandRehearsalModal";
import type { BandRequiredReason } from "@/app/components/band/BandRequired";
import { useBandFeatures } from "@/lib/bandFeatures";
import { ChooseBandProposalModal, type BandOption } from "@/app/components/modals/ChooseBandProposalModal";
import { giveAnswer, givenAnswers as givenNow, givenId, sendAnswerNow, undoAnswer, useGivenAnswers, type RowAnswer } from "@/lib/rowAnswer";
import { isOnHome, useHomeAsks, useLaunchAsk, useOffHome } from "@/lib/homeAsks";
import { subDroppedMessage } from "@/lib/offline/subAnswers";
import { spendAutoTurn, useAutoBlock, useAutoTurn } from "@/lib/autoOpen";
import { useReviewAsk } from "@/app/hooks/useReviewAsk";
import { otherBandEvents, otherBandPolls, otherBandPossible, type OtherBands } from "@/lib/otherBands";
import { useInboxPolls } from "@/app/hooks/useInboxPolls";
import { toLocalDateString } from "@/lib/dates";
import { usePageLayers } from "@/lib/pageLayers";
import { eventTypeOf, rowInviteOf } from "@/lib/rowInvite";
import { HoldNoteSheet } from "@/app/components/answers/HoldNoteSheet";
import { WhichDatesSheet, type AskedDates, type WhichDates } from "@/app/components/answers/WhichDatesSheet";
import { useNights } from "@/app/hooks/useNights";
import { cantOn, nextICan, nightAsked, nightGivenText, nightKey, nightsOf, ofNightKey, withNights } from "@/lib/oneNight";
import { adminsToTell, adminsToldText } from "@/lib/adminsToTell";
import { dropNights, nightAnswer, nightOp, othersOpenText, refusedNightText, sendNight, type NightAnswer } from "@/lib/services/nightAnswers";
import { AwayHost, type AwayAsk } from "@/app/components/calendar/Away";
import { saidYesOn, type SaidYes } from "@/lib/dropOut";
import { sendHoldAnswer } from "@/lib/sendHoldAnswer";
import { withoutGone } from "@/lib/heldDeletes";
import { GIG_PAID_CHANGED } from "@/lib/services/gigPayment";
import { readAmount } from '@/lib/paidAmount';
import { askWhenOpen } from '@/lib/askAboutChange';
import { PaidPriceHost } from '@/app/components/money/PaidPriceSheet';
import { UNDO_MS, scheduleDelete } from "@/lib/deferredDelete";
import { named } from "@/lib/deleteImpact";
import { earliestOn, lastNights, nextNight, NIGHT_COLUMNS, type NightRow } from "@/lib/nextNight";
import { todoTargets } from "@/lib/todoTargets";
import { clockRange } from "@/lib/clock";
import type { AnswerSeen } from "@/lib/inboxAnswerSeen";
import { NotificationDetailModal } from "@/app/components/notifications/NotificationDetailModal";
import { askSpot, clearSpot, onSpotGone } from "@/lib/spotlight";
import { opensInItsBand, navigateToNotificationTarget, notificationBandId, notificationTarget, shownToReader, strictAdminOf } from "@/lib/notificationRouting";
import { BandSwitchPrompt, type BandSwitchChoice, type BandSwitchRequest } from "@/app/components/modals/BandSwitchPrompt";
import { EventRSVPSheet } from "@/app/components/notifications/EventRSVPSheet";
import { ProposeRehearsalModal } from "@/app/components/rehearsal/ProposeRehearsalModal";
import { RehearsalPollModal } from "@/app/components/rehearsal/RehearsalPollModal";
import { RehearsalPollVoteSheet } from "@/app/components/rehearsal/RehearsalPollVoteSheet";
import { composerStageOf, persistComposerStage } from "@/lib/services/composerStage";
import { stageUnitsFor } from "@/lib/stageUnits";
import { UrgentNotificationPopup } from "@/app/components/notifications/UrgentNotificationPopup";
import { FinanceAttentionPopup } from "@/app/components/notifications/FinanceAttentionPopup";
import { markFinanceSeen, pendingFinanceAttention } from "@/lib/financeAttention";
import { useRehearsalPolls } from "@/app/hooks/useData";
import type { RehearsalPoll } from "@/lib/services/rehearsalPolls";

import { useBodyScrollLock } from "@/app/hooks";
import { usePushNotifications } from "@/app/hooks/usePushNotifications";
import { startQuietLive } from "@/lib/quietLive";
import { useTypingFocus } from "@/lib/focusTrap";
import { repeatDates } from '@/lib/recurrence';
import { isOver, onePerEvent, stillOn } from '@/lib/upcomingList';
import { conflictNoticeBody } from '@/lib/noticeText';
import { MapsChooserHost } from '@/app/components/ui/MapsLink';
import { PlanLimitSheet } from '@/app/components/plans/PlanLimitSheet';
import { personName, personFirstName, personInitials } from "@/lib/personName";
import { directChatName } from "@/lib/formerMember";
import { t, useLocale, dateName, intlLocale } from "@/lib/i18n";
import { chatListTime } from "@/lib/chatListTime";
import { syncEventTasks, withTaskClientIds, type EventTaskDraft } from "@/lib/services/eventTasks";
import { findTodoOn, haveTodoOn } from "@/lib/services/myTodos";
import { listTodoDrafts, formTaskDrafts } from '@/lib/todos';
import { bandTaskPeople } from '@/app/components/tasks/people';
import { getEventMemberMoney, moneyLookup, saveEventLineup, type LineupRow } from "@/lib/services/eventMemberMoney";
import { readEditLineup, type LineupChanges } from "@/lib/services/editLineup";
import { changeGigStatus } from "@/lib/services/gigStatus";
import { newEventInvites } from "@/lib/eventLineup";
import { EVENT_MOVED_COLUMNS, EVENT_PUBLIC_COLUMNS, attachEventPrivate, withMovedFrom } from "@/lib/services/eventPrivate";
import { ALL_BANDS, bandFilterOptions, bandToActivateForCreate, filterByBand, matchesBandFilter, normalizeBandFilter } from "@/lib/bandFilter";
import { visibleEventsFor } from "@/lib/eventVisibility";
import { installKeyboardDismissOnTouch } from "@/lib/keyboardDismiss";
import { analyticsAskBlocked, screenNameFor, trackScreen, type ScreenOverlay } from "@/lib/appAnalytics";
import { useAnalyticsAsk, useAnalyticsAskOpen } from "@/app/hooks/useAnalyticsAsk";
import { AnalyticsConsentSheet } from "@/app/components/settings/AnalyticsConsentSheet";
import { AppLockAskSheet } from "@/app/components/settings/AppLockAskSheet";
import { NotifyAsk } from "@/app/components/notifications/NotifyAsk";
import { useAppLockAsk, useAppLockAskOpen } from "@/app/hooks/useAppLockAsk";
import { useAudioPrefetch } from "@/app/hooks/useAudioPrefetch";
import { localToday, prefetchSetlistIds } from "@/lib/audioPrefetch";
import { useRepertoirePrefetch } from '@/app/hooks/useRepertoirePrefetch';
import { useMySongsOn } from '@/lib/mySongs/flag';
import { getMySpace } from '@/lib/services/mySongs';
import { keptMySpace } from '@/lib/mySongs/kept';
import type { NewSongTarget } from '@/app/components/songs/NewSong';
import { useMySpaceId } from '@/lib/mySongs/kept';
import { useSongPageV2 } from '@/lib/songPageV2';
import { startSongPrefs } from '@/lib/songPage/prefs';
import { useLivePackPrefetch } from "@/app/hooks/useLivePackPrefetch";
import { nearbyDates } from "@/lib/offline/nearbyReady";
import { findPack } from "@/lib/livePackStore";
import { isFlagOn, startAppFlags } from "@/lib/appFlags";
import { useLiveOutboxFlush } from "@/app/hooks/useLiveOutbox";
import { useLayerOpen } from "@/app/hooks/useLayerOpen";
import { SoloStart, SoloWays } from "@/app/components/home/SoloStart";
import { LeftBandLine } from "@/app/components/home/LeftBandLine";
import type { LeftBand } from "@/lib/useOwnPlace";
import { subAsks, subCalendar, subClashes, subEvents } from "@/lib/subHome";
import { useSiteSetlistFirst } from "@/app/hooks/useWaitingSiteSetlist";
import { useChatOutboxFlush } from "@/app/hooks/useChatOutbox";
import { chatEventLook } from "@/lib/chatEventLook";
import { parseLocalDate } from "@/lib/dates";
import { throwIfRehearsalOff } from '@/lib/rehearsalRefusal';
import { dropUnsavedPart, putUnsavedPart, type UnsavedPart, tasksPart, tasksSavedByHand } from '@/lib/unsavedEventParts';
import { newLocalId } from '@/lib/sessionUser';
import { inviteFees, sendOrKeepInvites } from '@/lib/eventInvites';
import { lineupNotice } from '@/lib/offline/lineupNotice';
import { linkSetlistIfNone } from '@/lib/services/linkSetlist';
import { lineupRetry, readLineup } from '@/lib/lineupRetry';
import { mapEventStatus, isQuoteRow, isCancelledStatus } from '@/lib/eventStatus';
import { homeQuoteStats } from '@/lib/quotePipeline';
import { placeOf, setTabHasNoBand } from '@/lib/bandTab';

/** How long an open asked for by the lock is waited for before it is asked again. */
const REOPEN_WAIT_MS = 60_000;
/** persistMembers' answer: the lineup was not written (Dec 20 feedback 78). */
const lineupSaveFailed = (result: string): boolean =>
  result.startsWith('insert errors') || result.startsWith('delete failed') || result.startsWith('verify failed');

const eventToEventItem = (event: Event): EventItem => {
  const status = mapEventStatus(event);
  return {
    id: uuidToNumericId(event.id),
    eventId: event.id,
    title: event.title || t("Untitled Event"),
    status,
    // As the server reads it: coalesce(event_date, date).
    date: event.event_date || event.date || new Date().toISOString().split("T")[0],
    // The start time as the server reads it: coalesce(start_time, "time") (older rows have only "time": Codex rev2 of #703 #12).
    // No start time yet: empty, so every screen says "Time TBD" instead of
    // inventing 7 PM (Dec 20 feedback 72).
    time: eventStartTime(event as { start_time?: string | null; time?: string | null }) || "",
    timeSet: !!eventStartTime(event as { start_time?: string | null; time?: string | null }),
    location: event.venue_name || event.venue_city || "TBD",
    price: event.fee?.toString() || "0",
    // Final total audit #1: payouts and pay links use the gig's stored currency.
    currency: event.currency || undefined,
    members: [],
    color:
      (status === "REHEARSAL") ? "bg-accent-rehearsal text-white"
        : (status === "QUOTE") ? "bg-accent-quote text-accent-quote-foreground"
        : (status === "DRAFT") ? "bg-black/20 text-foreground/60"
        : "bg-accent-gig text-accent-gig-foreground",
    notes: event.notes || undefined,
    createdBy: event.created_by || undefined,
    setlistId: event.setlist_id || undefined,
    stageManagerUserId: event.stage_manager_user_id || undefined,
    seriesId: event.series_id || undefined,
    clientName: event.client_name || undefined,
    internalNotes: event.internal_notes || undefined,
    venueAddress: event.venue_address || undefined,
    venueCity: event.venue_city || undefined,
    venueName: event.venue_name || undefined,
    distance: (event as any).distance || undefined,
    travelTime: (event as any).travel_time || (event as any).travelTime || undefined,
    eventType: event.event_type || undefined,
    loadInTime: event.load_in_time || undefined,
    soundcheckTime: event.soundcheck_time || undefined,
    endTime: event.end_time || undefined,
    quoteId: (event as any).quote_id || undefined,
    is_recurring: (event as any).is_recurring || false,
    recurrence_rule: (event as any).recurrence_rule || undefined,
    parentEventId: (event as any).parent_event_id || undefined,
    movedFrom: event.moved_from || undefined,
    cancelled: isCancelledStatus(event.status) || undefined,
    paymentStatus: event.payment_status || undefined,
    paidAmount: readAmount(event.paid_amount),
    paidLaterAmount: readAmount(event.paid_later_amount),
    keptAmount: readAmount(event.kept_amount),
    depositAmount: event.deposit_amount ?? undefined,
    depositPaid: event.deposit_paid ?? undefined,
    dressCode: event.dress_code || undefined,
    clientEmail: event.client_email || undefined,
    clientPhone: event.client_phone || undefined,
    clientCompany: event.client_company || undefined,
    venueCoordinates: event.venue_coordinates || undefined,
    indoorOutdoor: event.indoor_outdoor || undefined,
    // 247: the wizard's Estimated guests and Performance duration.
    guests: event.estimated_guests ?? undefined,
    performanceMinutes: event.performance_minutes ?? undefined,
    notNeeded: event.not_needed ?? undefined,
    setCount: event.set_count ?? undefined,
    mealIncluded: event.meal_included ?? undefined,
    mealTime: event.meal_time || undefined,
    mealPlace: event.meal_place || undefined,
    arrivalNotes: event.arrival_notes || undefined,
    onSite: event.on_site ?? undefined,
    createdAt: event.created_at ?? undefined,
    _isPendingSync: event._isPendingSync,
  };
};

/** Hubs whose rows open a page of their own beside the list, which the navigation model does not know. */
const LISTS_WITH_OWN_PAGES: ReadonlySet<string> = new Set(['settings', 'members', 'repertoire', 'gear', 'contracts', 'templates']);

export default function AuthenticatedApp({ left, joined, onJoinedSaid }: { left?: LeftBand | null; joined?: string | null; onJoinedSaid?: () => void }) {
  const { isAuthenticated, user, profile } = useAuth();
  // Chat list labels below are built with t(); rebuild them when the language changes.
  const locale = useLocale();
  const {
    selectedBand: realBand,
    bands: realBands,
    loading: bandsLoading,
    error: bandsError,
    selectBand,
    refreshBands,
    isAdmin,
  } = useBand();

  // Role in the band an item belongs to. Events, quotes and chats come from
  // every band, so the active band's role must not decide what is shown.
  const isAdminOfBand = useCallback((bandId?: string | null): boolean => {
    const band = bandId ? realBands?.find(b => b.id === bandId) : undefined;
    return band ? band.user_role === 'admin' : isAdmin;
  }, [realBands, isAdmin]);
  // Codex r3 #4: admin-only notices (join requests, payouts, quotes) follow
  // the role in their own band only: a band left is not "admin" by the
  // active band's role.
  const isAdminOfNoticeBand = useMemo(() => strictAdminOf(realBands, isAdmin), [realBands, isAdmin]);

  const isNative = Capacitor.isNativePlatform();

  const { initialize: initializePush, isSupported: pushSupported } =
    usePushNotifications();

  // UX audit W-10: product news starts off in Europe (opt-in), once per account.
  // Offline at start-up it tries again when the connection or the app comes
  // back: the server reads a missing choice as yes (Codex audit 12-17 #7).
  useEffect(() => {
    if (!user?.id) return;
    let done = false;
    const settle = () => {
      if (done) return;
      void settleProductUpdatesDefault()
        .then((r) => {
          if (r === 'failed') return;
          done = true;
        })
        .catch(() => {});
    };
    settle();
    window.addEventListener('online', settle);
    const offResume = onAppResume(settle);
    return () => {
      done = true;
      window.removeEventListener('online', settle);
      offResume();
    };
  }, [user?.id]);

  // Native plugin init — runs once when this component mounts (user is authenticated)
  useEffect(() => {
    if (!isNative) return;
    let alive = true;
    const init = async () => {
      try {
        const { Keyboard } = await import("@capacitor/keyboard");
        if (!alive) return;
        // Sync system bars (both top status bar & bottom navigation bar) with the active theme
        const isDark = document.documentElement.classList.contains('dark');
        await syncSystemBarsAppearance(isDark ? 'dark' : 'light');
        // iOS only: Android's plugin answers "not implemented" (a console error per screen).
        if (Capacitor.getPlatform() === 'ios') {
          try { await Keyboard.setAccessoryBarVisible({ isVisible: false }); } catch (_) {}
          try { await Keyboard.setScroll({ isDisabled: false }); } catch (_) {}
        }

        // Added once per app run (AuthenticatedApp can mount again after a sign-out).
        // A touch outside the field closes the keyboard once its tap is over
        // (src/lib/keyboardDismiss.ts), so the tap still reaches its button.
        const w = window as Window & { __bwKeyboardTouch?: boolean };
        if (!w.__bwKeyboardTouch) {
          w.__bwKeyboardTouch = true;
          installKeyboardDismissOnTouch({
            hide: () => { Keyboard.hide().catch(() => {}); },
            platform: Capacitor.getPlatform(),
          });
        }
      } catch (err) {
        console.log("Native plugin init:", err);
      }
    };
    init();
    return () => { alive = false; };
  }, [isNative]);

  // Push notifications
  useEffect(() => {
    if (isAuthenticated && pushSupported) {
      initializePush().catch(console.error);
    }
  }, [isAuthenticated, pushSupported, initializePush]);

  // PLG: Must be declared early for downstream memos.
  // Solo schedule = an account that may not use band features: it is in no
  // real band (src/lib/bandFeatures.ts, the one rule for every band-only gate).
  const isSolo = !useBandFeatures();
  // The texts that say where something is name the menu's last item as it is written now.
  useEffect(() => setTabHasNoBand(isSolo), [isSolo]);

  // Scroll direction for bottom nav label shrink
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isScrollingDown = useScrollDirection(scrollContainerRef);

  // Sticky header collapse state with robust 32px hysteresis deadband (collapses at >48px, expands at <16px)
  // This physically prevents any oscillation or flickering when stopped near the threshold
  const [isHeaderScrolled, setIsHeaderScrolled] = useState(false);
  const isHeaderScrolledRef = useRef(false);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    let rafId: number | null = null;
    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        const top = container.scrollTop;
        if (!isHeaderScrolledRef.current && top > 20) {
          isHeaderScrolledRef.current = true;
          setIsHeaderScrolled(true);
        } else if (isHeaderScrolledRef.current && top < 8) {
          isHeaderScrolledRef.current = false;
          setIsHeaderScrolled(false);
        }
        rafId = null;
      });
    };

    container.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', handleScroll);
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, []);

  // Data hooks
  const { data: dashboardData, loading: dashboardLoading, refetch: refetchDashboard, membersNews } = useDashboardData(realBand?.id || null, !isAdmin ? user?.id : null, isSolo);
  const { data: financeData, loading: financeLoading, error: financeError, savedAt: financeSavedAt, refetch: refetchFinance } = useExpandedFinanceData((isAdmin && realBand?.id) || null);
  const { quotes: realQuotes, stats: quotesStats, loading: quotesLoading, error: quotesError, refetch: refetchExpandedQuotes } = useExpandedQuotesData(realBand?.id || null);

  // Navigation: one model for the menu, the two columns and Back
  // (src/app/nav/navModel.ts). The tab, the hubs and the details below are
  // views of it, so they can never disagree.
  const nav = useNavStore("Home");
  useSheetRequestsEnd(nav.top);
  const navGo = nav.go;
  const activeTab = nav.top.tab;
  /** A tab: a fresh section (callers ask about unsaved edits themselves). */
  const setActiveTab = useCallback((tab: TabName) => navGo(tab, { force: true }), [navGo]);
  const activeTabRef = useRef<TabName>("Home");
  activeTabRef.current = activeTab;
  /** Bumped by every gig opening: a slower earlier one then stays closed (25). */
  const eventOpenSeqRef = useRef(0);
  /** A gig asked for by id is still loading (a push, a link), until then (review 2 M3). */
  const eventPendingUntilRef = useRef(0);
  // iPhone Duo rail (Figma "Duo"): the switch-band sheet keeps the tabs, the inbox hides them.
  const { twoPane, rail: railLayout, wide: wideLayout } = useRailLayout();
  const sideBySide = useSideBySide();
  nav.twoPane.current = twoPane;
  // Back finds every list and page where it was scrolled to; what was open in it, each page opens again (leftOpen.ts).
  const hubShell = useHubShell();
  useLeftScroll(nav, hubShell);
  // The gig or chat the user opened, for a hub's own page beside it (useBeneath): never Home's next gig, which the app shows by itself.
  const frontKey = nav.top.detail?.own ? null : nav.top.detail?.key;
  // One pane: a page opened from a hub (a gig from a Home card, Gear, a
  // residency) is in front of it; the hub stays mounted, not drawn (case 10).
  const detailFront = !twoPane && !!nav.top.detail && !!nav.top.hub && !nav.top.over;
  useEffect(() => {
    document.documentElement.toggleAttribute('data-bw-detail-front', detailFront);
    return () => document.documentElement.removeAttribute('data-bw-detail-front');
  }, [detailFront]);
  useEffect(() => {
    isHeaderScrolledRef.current = false;
    setIsHeaderScrolled(false);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  }, [activeTab]);
  const [isBandSwitcherOpen, setIsBandSwitcherOpen] = useState(false);
  /** Opened by "Join a band": the code is asked for at once. */
  const [joinAsked, setJoinAsked] = useState(false);
  const [isDayPickerOpen, setIsDayPickerOpen] = useState(false);
  const [expandedCard, setExpandedCard] = useLayerValue<NonNullable<ExpandedCardType>>(nav, 'card');
  // Money flow opens on numbers read now: a gig paid or a deposit recorded since the app started is in them.
  // On two columns Money flow is the page beside Money's list, wherever it is asked from: never a block alone in the
  // middle. One and the same page on every shape: what is typed in it stays when the tablet is turned.
  const moneyBeside = hubShell === 'rail' || hubShell === 'book';
  const [moneyAsk, setMoneyAsk] = useState<{ part: MoneyPart } | null>(null);
  /** Money flow is what stands beside Money's list. */
  const [flowBeside, setFlowBeside] = useState(false);
  const [showAnalytics, setShowAnalytics] = useLayerFlag(nav, 'analytics');
  const flowCard = expandedCard === 'finance';
  // In the place it has, with what is open on it and its way back (a notification opened it in front of a gig).
  const { swapHub } = nav;
  useLayoutEffect(() => {
    if (moneyBeside && flowCard) {
      setFlowBeside(true);
      setMoneyAsk({ part: 'flow' });
      swapHub('card', { id: 'analytics' });
    } else if (flowBeside && !isAdmin) {
      // Another band, where the person is a member: Money flow isn't theirs.
      setFlowBeside(false);
    } else if (!moneyBeside && flowBeside && showAnalytics) {
      setFlowBeside(false);
      swapHub('analytics', { id: 'card', arg: 'finance' }, { over: true });
    }
  }, [moneyBeside, flowCard, flowBeside, showAnalytics, swapHub, isAdmin]);
  // Money closed, whichever way: the next time it opens as it was left, not on what was asked for once.
  useEffect(() => {
    if (showAnalytics || flowCard) return;
    setFlowBeside(false);
    setMoneyAsk(null);
  }, [showAnalytics, flowCard]);
  const moneyFlowOpen = flowCard || (showAnalytics && flowBeside);
  useEffect(() => {
    if (moneyFlowOpen) void refetchFinance();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when it opens
  }, [moneyFlowOpen]);
  const [isPlusMenuOpen, setIsPlusMenuOpen] = useState(false);

  const [isIdentityOpen, setIsIdentityOpen] = useLayerFlag(nav, 'identity');
  /** The Band page's tab: Band in the menu opens the band's, the person's face their own. */
  const [bandHalf, setBandHalf] = useState<BandHalf>('band');
  const [bandDetailsOpen, setBandDetailsOpen, bandDetailsKept] = useBandDetailsPage(nav);
  const [isControlDeckOpen, setIsControlDeckOpen] = useState(false);

  const [eventView, setEventView] = useState<"list" | "calendar">("list");
  const [eventSearch, setEventSearch] = useState("");
  const [eventFilter, setEventFilter] = useState("All");
  // 86: the Calendar opens complete (All). Only a Home count (Confirmed gigs,
  // Upcoming rehearsals), a notification or the tour opens it filtered, for that visit.
  const keepCalendarFilterRef = useRef(false);
  const openCalendarFiltered = useCallback((filter: string) => {
    keepCalendarFilterRef.current = true;
    setEventFilter(filter);
    setActiveTab("Events");
  }, []);
  useEffect(() => {
    if (activeTab !== "Events") {
      keepCalendarFilterRef.current = false;
      return;
    }
    if (keepCalendarFilterRef.current) {
      keepCalendarFilterRef.current = false;
      return;
    }
    setEventFilter("ALL");
  }, [activeTab]);
  const [localEvents, setLocalEvents] = useState<EventItem[]>([]);
  // A gig is a detail; opened from another detail (a chat, a notification)
  // it is in front of it, and closing it returns there.
  const [openEventLayer, setSelectedEvent] = useLayerValue<EventData>(nav, 'event', {
    same: (a, b) => (a.eventId || String(a.id)) === (b.eventId || String(b.id)) && a.date === b.date,
    from: (top) => (top.detail && top.detail.id !== 'event' ? 'detail' : 'list'),
  });
  // Shown when it is the detail, or beside its chat on two panes.
  const selectedEvent =
    nav.top.detail?.id === 'event' || (twoPane && nav.top.detail?.id === "chat") ? openEventLayer : null;
  // Made with no signal and sent meanwhile: the page reads under the gig's real id (walk 4-W W1). Its
  // key stays, so an open sheet or what is being typed stays too.
  const sentId = selectedEvent?.eventId ? realEventId(selectedEvent.eventId) : undefined;
  const pageEvent = useMemo(
    () => (selectedEvent && sentId !== selectedEvent.eventId ? { ...selectedEvent, eventId: sentId } : selectedEvent),
    [selectedEvent, sentId],
  );
  // The user's answer to it, and to the gigs waiting beneath it: Back finds it there.
  const pageAnswers = usePageAnswers({
    openId: openEventLayer?.eventId ?? null,
    userId: user?.id ?? null,
    isOpen: (id) => nav.now().stack.some((p) => (layerIn(p, 'event')?.arg as EventData | undefined)?.eventId === id),
    read: (eventId, me, known) => readPageAnswer(eventId, me, known),
  });
  /** The gigs whose answer could not be read the last time: their page shows what was known. */
  const answerUnreadRef = useRef(new Set<string>());
  const selectedEventMembership = pageAnswers.answer?.membership ?? null;
  /** The open event's answer given with no signal, still waiting on this phone (C-14). */
  const rsvpWaiting = pageAnswers.answer?.waiting ?? null;
  // A quote from the wizard is being saved (no second save meanwhile).
  const quoteSaveRunningRef = useRef(false);
  /** EDIT QUOTE on a quote event: the quote itself, in the quote wizard. */
  const [editingLinkedQuote, setEditingLinkedQuote] = useState<{ quote: AppQuote; eventId: string; bandId: string } | null>(null);
  // Round 6: bumped to open the wizard again on a quote reloaded after a refused save.
  const [linkedQuoteWizardKey, setLinkedQuoteWizardKey] = useState(0);
  // Review 12-20 #2: another quote asked to open while one is in the calendar's editor.
  const [linkedQuoteAsk, setLinkedQuoteAsk] = useState<{ quote: AppQuote; eventId: string; bandId: string } | null>(null);
  /** Forgets the copy the open quote editor keeps on this device (its changes were discarded from here). */
  const linkedQuoteDiscardRef = useRef<(() => void) | null>(null);
  // RSVP answers arrive late: they only apply if their event is still open.
  const eventKeyOf = (e: EventData) => e.eventId || e.id?.toString() || null;
  // The gig under its chat is still the open one: Back shows it, with the answer as it is by then
  // (re-review of #734, M1).
  const { isCurrent: isOpenEvent, markCurrent: markOpenEvent } = useCurrentKey(
    openEventLayer ? eventKeyOf(openEventLayer) : null,
  );
  const [isCreateEventOpen, setIsCreateEventOpen] = useState(false);
  const [createEventType, setCreateEventType] = useState<CreateEventType>(null);
  const [createEventInitialDate, setCreateEventInitialDate] = useState<string | null>(null);
  /** A new gig that is only a possible date yet: what was typed goes on as a quote. */
  const [quoteFromGig, setQuoteFromGig] = useState<Partial<Quote> | null>(null);
  const putGigBackRef = React.useRef<(eventId: string) => Promise<void>>(async () => {});
  const [editingEventData, setEditingEventData] = useState<EventData | null>(null);
  /** The fees the open Edit page (`of`) has saved so far: a later step failed, and its next save starts from them. */
  const pageMoneyRef = React.useRef<{ of: EventData | null; saved: PageMoneySaved | null; off: string[]; leaving?: string[]; noticeId?: string; again?: () => Promise<void> } | null>(null);
  const [showPersonalGigModal, setShowPersonalGigModal] = useState(false);
  const [editingPersonalGig, setEditingPersonalGig] = useState<{
    id: string;
    title: string;
    eventDate: string;
    startTime?: string;
    endTime?: string;
    venueName?: string;
    fee?: number;
    notes?: string;
    /** The gig's fields as it was opened: only what changed over them is saved. */
    opened?: EventRow;
  } | null>(null);

  // Rehearsal Polls & Proposals
  const { polls: rehearsalPolls, waiting: pollsWaiting, error: pollsError, refetch: refetchRehearsalPolls } = useRehearsalPolls(realBand?.id || null, user?.id || null, isAdminOfBand(realBand?.id));
  const [showProposeRehearsalModal, setShowProposeRehearsalModal] = useState(false);
  const [showNoBandRehearsalModal, setShowNoBandRehearsalModal] = useState(false);
  // What the account with no band asked for (the dialog's sentence).
  const [noBandReason, setNoBandReason] = useState<BandRequiredReason>('rehearsal');
  const askForBand = (reason: BandRequiredReason) => {
    setNoBandReason(reason);
    setShowNoBandRehearsalModal(true);
  };
  /**
   * Opens a band screen (members, repertoire, gear, to-do lists, contracts,
   * pricing). With no band it answers "Band required" instead: those screens
   * load a band's data, and a flag set for a screen that cannot render used
   * to leave a loader spinning forever (Band members, Repertoire) or the tab
   * bar hidden behind nothing (Gear, To-do lists).
   */
  const withBand = (open: () => void) => {
    if (isSolo) {
      askForBand('other');
      return;
    }
    open();
  };
  const [showChooseBandProposalModal, setShowChooseBandProposalModal] = useState(false);
  const [proposalTargetBand, setProposalTargetBand] = useState<BandOption | null>(null);
  const [showRehearsalPollModal, setShowRehearsalPollModal] = useState(false);
  const [pollModalInitialProposal, setPollModalInitialProposal] = useState<RehearsalPoll | null>(null);
  // Laptop pose: toasts rest on the Display just above the fold (index.css),
  // so they fade in place instead of sliding up from below, across the fold.
  const toastRise = usePosture().posture === 'tabletop' ? 0 : 1;
  // Quiet Live: what arrived meanwhile, opened from the line shown after it.
  const [saveToast, setSaveToast] = useSaveToast((chats) => (chats ? setActiveTab("Chat") : openInboxRef.current()));
  useEffect(() => startQuietLive(), []);
  // The answer-notice toasts (#288): a resend that told everyone may replace them.
  const [answerToasts] = useState(() => new WeakSet<object>());
  // openSettings is made further down.
  const openSettingsRef = useRef<(section: string) => void>(() => {});
  // A gig setlist edited offline met someone else's newer one when sent: not
  // written over it, kept in Settings › Offline & live, and said here.
  useEffect(() => {
    const onRefused = (e: globalThis.Event) => {
      const d = (e as CustomEvent<{ userId?: string; kind?: string; full?: boolean }>).detail;
      if (d?.userId !== user?.id) return;
      const place = placeOf('offline', t);
      // A full list is cleared there: one tap away.
      const review = { label: t('Review'), onClick: () => openSettingsRef.current('offline') };
      // Fees or a lineup the server refused, with no room to keep them there: they wait on this device.
      if (d?.kind === 'eventChange' && d.full) {
        setSaveToast({ message: t('Too many unsaved changes: review them in {place}. Your gig change waits on this device until there’s room.', { place }), type: 'error', action: review });
        return;
      }
      // A setlist's key (330) the server didn't take: the setlist shows the one it has.
      if (d?.kind === 'setKey') {
        const key = readRefusedLiveOps(user?.id).filter((o) => o.kind === 'setKey').pop();
        const why = key && keyWhy(key, t);
        if (why) setSaveToast({ message: why, type: 'error' });
        return;
      }
      // Deleted here, sent later: somebody else changed it meanwhile, so it is still there.
      if (d?.kind === 'delete') {
        const kept = readRefusedLiveOps(user?.id).filter((o) => o.kind === 'delete').pop();
        if (kept?.kind !== 'delete') return;
        setSaveToast({
          message: kept.since?.by
            ? t('{title} is now used in {list}, so it wasn’t deleted. Decide in {place}.', { title: kept.title, list: named(kept.since.by), place })
            : kept.reason === 'changed'
            ? t('{title} was changed by someone else meanwhile, so it wasn’t deleted. Decide in {place}.', { title: kept.title, place })
            : t('Couldn’t delete “{name}”. It’s back.', { name: kept.title }),
          type: 'error',
          action: review,
        });
        return;
      }
      if (d?.kind !== 'gigSetlist') return;
      // No room in the refused list: the setlist waits on this device (still queued).
      setSaveToast({
        message: d.full
          ? t('Too many unsaved changes: review them in {place}. Your gig setlist waits on this device until there’s room.', { place })
          : t('Someone else changed a gig setlist meanwhile, so your offline changes were not saved. They’re kept in {place}.', { place: setlistNotSavedOnGig(readRefusedLiveOps(user?.id), t, (id) => eventTitleRef.current(id)) ?? place }),
        type: 'error',
        ...(d.full ? { action: review } : {}),
      });
    };
    window.addEventListener(LIVE_REFUSED_EVENT, onRefused);
    return () => window.removeEventListener(LIVE_REFUSED_EVENT, onRefused);
  }, [user?.id, t]);
  // Admins' notices of an answer that didn't go (#288, src/lib/answerNotice.ts): sent again
  // at launch, on reconnect and when the app comes back in front, so a missed Try again never leaves the admins untold.
  useEffect(() => {
    const me = user?.id;
    if (!me) return;
    const resend = () => {
      if (untoldAnswers(me).length === 0) return;
      // One at a time (resendUntold). Once nothing is left untold, a "wasn't told yet" on screen
      // is out of date: it gives way; another toast's action (an undo) never does.
      void resendUntold(me).then(({ told, failed }) => {
        if (told === 0 || failed > 0 || untoldAnswers(me).length > 0) return;
        const message = adminsToldText(t, adminsToTell(realBands, realBand?.id, me), t('Saved'));
        setSaveToast((cur) => (cur?.action && !answerToasts.has(cur) ? cur : { message, type: 'success' }));
      });
    };
    resend();
    const onFront = () => {
      if (document.visibilityState === 'visible') resend();
    };
    window.addEventListener('online', resend);
    document.addEventListener('visibilitychange', onFront);
    return () => {
      window.removeEventListener('online', resend);
      document.removeEventListener('visibilitychange', onFront);
    };
  }, [user?.id, t]);
  // Toasts raised outside this screen (src/lib/appToast.ts), e.g. a chat
  // message that could not be kept on this phone (#291 round 8).
  useEffect(() => {
    // (`Event` here is the app's calendar type: the DOM one comes via EventListener.)
    const onToast: EventListener = (e) => {
      const d = (e as CustomEvent<AppToast>).detail;
      if (d?.message) setSaveToast({ ...(d.id ? { id: d.id } : {}), message: d.message, type: d.type, duration: d.type === 'error' ? 8000 : undefined, ...(d.action ? { action: d.action } : {}), ...(d.inLive ? { inLive: true } : {}) });
    };
    const onDismiss: EventListener = (e) => {
      const id = (e as CustomEvent<{ id?: string }>).detail?.id;
      setSaveToast((cur) => (cur && id && cur.id === id ? null : cur));
    };
    window.addEventListener(APP_TOAST_EVENT, onToast);
    window.addEventListener(APP_TOAST_DISMISS_EVENT, onDismiss);
    return () => {
      window.removeEventListener(APP_TOAST_EVENT, onToast);
      window.removeEventListener(APP_TOAST_DISMISS_EVENT, onDismiss);
    };
  }, []);
  // An invite accepted before signing in: its band is open (2-A1).
  useEffect(() => {
    if (!joined) return;
    setSaveToast({ message: t('You joined {band}', { band: joined }), type: 'success' });
    onJoinedSaid?.();
  }, [joined]);
  useSignOutFailedNotice(); // after the listener above: a sign-out whose wipe threw left this account signed in

  // Android test builds come from GitHub releases: offer a newer one
  // (src/lib/androidUpdate.ts), at most once a day per version.
  const androidUpdate = useAndroidUpdate();
  // Said once, then its turn is over.
  const [updateSaid, setUpdateSaid] = useState<string | null>(null);
  const updateTurn = useAutoTurn('update', 'notice', !!androidUpdate && updateSaid !== androidUpdate.version);
  useEffect(() => {
    if (!androidUpdate || !updateTurn) return;
    const key = 'bw.androidUpdate.notified';
    try {
      const last = JSON.parse(localStorage.getItem(key) || 'null');
      if (last?.version === androidUpdate.version && Date.now() - Number(last.at) < 24 * 60 * 60 * 1000) {
        setUpdateSaid(androidUpdate.version);
        return;
      }
      localStorage.setItem(key, JSON.stringify({ version: androidUpdate.version, at: Date.now() }));
    } catch {
      /* storage unavailable: show it this time */
    }
    // Not over the first screen's own messages.
    const timer = setTimeout(() => {
      setSaveToast({
        message: t('BandWith {version} is available', { version: androidUpdate.version }),
        type: 'info',
        action: { label: t('Update'), onClick: () => openAndroidUpdate(androidUpdate, 'toast') },
        duration: 12000,
      });
      setUpdateSaid(androidUpdate.version);
    }, 3000);
    return () => clearTimeout(timer);
  }, [androidUpdate, updateTurn]);
  // An update started from that toast reports its progress in the toast
  // (Settings › About shows its own).
  const { state: androidInstall, source: androidInstallSource } = useAndroidInstallState();
  useEffect(() => {
    if (androidInstallSource !== 'toast' || androidInstall.phase === 'idle') return;
    const message = androidInstallMessage(androidInstall, t);
    if (!message) return;
    if (androidInstall.phase === 'permission') {
      setSaveToast({ message, type: 'info', action: { label: t('Allow'), onClick: () => allowAndroidInstalls() }, duration: 30000 });
    } else if (androidInstall.phase === 'error') {
      setSaveToast({ message, type: 'error', duration: 10000 });
    } else {
      setSaveToast({ message, type: 'info', minimal: true, duration: androidInstall.phase === 'downloading' ? 60000 : 6000 });
    }
  }, [androidInstall, androidInstallSource]);

  // A gig's title by id, for an offline change the server refused (set once the events are loaded, below).
  const eventTitleRef = useRef<(id: string) => string | undefined>(() => undefined);
  const eventDayRef = useRef<(id: string) => string | undefined>(() => undefined);
  useEffect(() => setEventTitles((id) => eventTitleRef.current(id), (id) => eventDayRef.current(id)), []);
  // A gig cancelled or deleted with no signal, now sent: the booked subs our email doesn't reach are asked for, as at once.
  useEffect(() => {
    setGigOffTeller(async (ctx: DeputyRequestContext) => {
      const tell = await readSubsBeforeCancel(ctx);
      return async () => {
        disarmTellAfterDelete(ctx.eventId);
        if ((await tell()) === 'unread') setSaveToast({ message: t('Couldn’t check the booked subs: tell them about the change yourself.'), type: 'info', duration: 8000 });
      };
    }, (ctx: DeputyRequestContext, deleted: boolean) => {
      const ask = () => setSaveToast({ message: t('Couldn’t check the booked subs: tell them about the change yourself.'), type: 'info', duration: 8000 });
      // A deleted gig came with its subs only when it had some; a cancelled one still has their requests.
      if (deleted) void fireTellAfterDelete(ctx.eventId).then((armed) => { if (!armed) ask(); });
      else void listDeputyRequests(ctx.eventId).then((r) => { if (r.error || r.data.length > 0) ask(); });
    });
    return () => setGigOffTeller(null);
  }, []);
  // Said by the signal's own bar (or over the page where it isn't drawn), never by both.
  const [queueSent, setQueueSent] = useState<{ words: string; at: number } | null>(null);
  const { isOnline, wasOffline, pendingSyncCount, retryLaterCount, triggerSync } = useNetworkStatus((msg) => {
    setQueueSent({ words: msg, at: Date.now() });
    // Sent: "Saved offline · will sync" still up would say the opposite.
    setSaveToast((now) => (now?.message === t('Saved offline · Will sync when connected') ? null : now));
    refetchEvents();
    if (refetchDashboard) refetchDashboard();
  }, (dropped) => {
    // Declines given offline that were never sent: their events show again (M6), the whole batch.
    setOptimisticallyHiddenEventIds((prev) => unhideUnsentDeclines(prev, dropped));
    // …and the answer before each one dropped shows again, even if the lineup can't be read now (rev3 #7).
    setEventMembersMap((prev) => rollBackUnsentAnswers(prev, dropped, user?.id));
    // The gig pages open too (one may wait beneath another), however many were dropped: no "Going" nobody received.
    for (const id of Object.keys(pageAnswers.known.current)) {
      const pageBack = pageAnswerAfterDropped(dropped, id);
      if (pageBack) pageAnswers.change(id, (a) => ({ membership: a.membership && { ...a.membership, status: pageBack }, waiting: null }));
    }
    // An invite answer the server would not take (removed from the event,
    // event deleted): name the event, the old answer shows again (C-14).
    const refusedRsvp = dropped.find((d) => d.reason === 'refused' && d.mutation.type === 'rsvp');
    if (refusedRsvp && dropped.length === 1) {
      const p = refusedRsvp.mutation.payload as QueuedRsvp;
      setSaveToast({
        // The admin moved the date while this answer waited (Codex audit 12-17): it was for the old one.
        message: refusedRsvp.error === 'BW_RSVP_DATE_MOVED'
          ? t('{title} moved to a new date, so your answer wasn’t sent. Answer again for the new date.', { title: p.title || t('This event') })
          // Answered since elsewhere, or invited again (265, Codex rev2 of #703 #5 #7): this one wasn't sent.
          : refusedRsvp.error === 'BW_RSVP_SUPERSEDED'
          ? t('Your answer to {title} wasn’t sent: the invitation changed since. Open it to answer again.', { title: p.title || t('this event') })
          : p.status === 'confirmed'
          ? t("Your yes to {title} couldn't be sent: you may no longer be on it.", { title: p.title || t('this event') })
          : t("Your answer to {title} couldn't be sent: you may no longer be on it.", { title: p.title || t('this event') }),
        type: 'error',
        duration: 10000,
      });
      setMembersRefreshKey((k) => k + 1);
      refetchEvents();
      return;
    }
    // A sub's own answer: the spot went, the date moved or the request closed (walk 2-L1).
    const subSaid = subDroppedMessage(dropped);
    if (subSaid) {
      setSaveToast({ message: subSaid, type: 'error', duration: 10000 });
      window.dispatchEvent(new Event('bw:refresh-deputy-gigs'));
      return;
    }
    // Votes on rehearsal dates: the admin closed the vote, or deleted it, before they could be sent.
    if (dropped.every((d) => d.mutation.type === 'poll_vote')) {
      setSaveToast({ message: t('Your votes weren’t sent: the vote on those rehearsal dates is closed.'), type: 'error', duration: 8000 });
      return;
    }
    // The notice of a rehearsal locked in (the app closed before it left): the server would not take it.
    if (dropped.every((d) => d.mutation.type === 'tell_locked_in')) {
      setSaveToast({ message: t('Rehearsal scheduled. The band wasn’t told.'), type: 'error', duration: 8000 });
      return;
    }
    // The same for a poll published (pollNotice.ts).
    if (dropped.every((d) => d.mutation.type === 'tell_poll')) {
      setSaveToast({ message: t('The band wasn’t asked about the rehearsal dates. Write to them.'), type: 'error', duration: 10000 });
      return;
    }
    // The same for who a lineup saved added or took off (lineupNotice.ts).
    if (dropped.every((d) => d.mutation.type === 'tell_lineup')) {
      const title = dropped[0].mutation.payload?.title;
      setSaveToast({ message: title ? t('The lineup of {title} wasn’t told. Write to them.', { title }) : t('The lineup wasn’t told. Write to them.'), type: 'error', duration: 10000 });
      return;
    }
    // Gear ticked with no signal (310): off the lineup since, or the gig or the item is gone.
    if (dropped.every((d) => d.mutation.type === 'pack_gear')) {
      setSaveToast({ message: t('Your gear ticks weren’t saved: the gig or its gear changed meanwhile.'), type: 'error', duration: 8000 });
      return;
    }
    // The server kept rejecting these offline changes: they're kept in the "Not saved" list (Settings ›
    // Offline & live, and the gig's tag), named by gig and fields, not thrown away (audit 12-15 C-17).
    // Only gig and rehearsal changes go there (other queued kinds, like an invite answer, say their own words).
    // The queue files them itself, whoever sends it (final audit M1).
    const kept = dropped.filter((d) => d.kept).length;
    // One gig's changes: its own page has the button. Else the list in Settings.
    const place = notSavedOnGig(dropped, readRefusedLiveOps(user?.id).length, t, (id) => eventTitleRef.current(id))
      ?? placeOf('offline', t);
    // The fees someone else changed meanwhile (282): why, and for which gig.
    const feesOf = kept === dropped.length ? changedMeanwhile('fee', dropped, t, (id) => eventTitleRef.current(id)) : null;
    // Cancelled by another admin while it was being edited: said, and it stays cancelled.
    const cancelledOf = kept === dropped.length ? changedMeanwhile('cancelled', dropped, t, (id) => eventTitleRef.current(id)) : null;
    // A field someone else changed too (second audit E1): the rest is saved, that one is to pick.
    const clashOf = kept === dropped.length ? changedMeanwhile('row', dropped, t, (id) => eventTitleRef.current(id)) : null;
    // Cancelled, deleted or drawn here while someone else changed the same gig: asked again, never done over it.
    const asked = kept === 1 && dropped.length === 1 && dropped[0].changed === 'since' ? dropped[0].mutation : null;
    const askedTitle = asked ? asked.payload?.title || eventTitleRef.current(asked.payload?.eventId) || t('A gig or rehearsal') : '';
    const putBackId = cancelledOf && dropped.some((d) => d.mutation.payload?.editedAs === 'gig') ? String(dropped[0].mutation.payload?.eventId) : null;
    setSaveToast({
      message: asked
        ? asked.type === 'delete_event'
          ? t('{title} was changed by someone else meanwhile, so it wasn’t deleted. Decide in {place}.', { title: askedTitle, place })
          : asked.type === 'cancel_gig'
          ? t('{title} was changed by someone else meanwhile, so it wasn’t canceled. Decide in {place}.', { title: askedTitle, place })
          : asked.type === 'add_expense'
          ? t('{title} was corrected by someone else too, so yours wasn’t saved. Pick the one to keep in {place}.', { title: asked.payload?.words || askedTitle, place })
          : asked.type === 'share_version'
          ? t('{title} was changed meanwhile, so {band} doesn’t have your version. Open yours to check it again.', { title: asked.payload.title, band: asked.payload.band })
          : t('Someone else changed the stage of {title} meanwhile. Open it to pick what to keep.', { title: askedTitle })
        : cancelledOf
        ? t('{title} was canceled meanwhile, so your changes weren’t saved. They’re kept in {place}.', { title: cancelledOf, place })
        : clashOf
        ? t('{title} was changed elsewhere too, so part of your changes wasn’t saved. Pick the one to keep in {place}.', { title: clashOf, place })
        : feesOf
        ? t('Someone else changed the fees of {title} meanwhile, so yours weren’t saved. They’re kept in {place}.', { title: feesOf, place })
        : kept > 0 && kept === dropped.length
        ? dropped.length > 1
          ? t("Couldn't save {count} offline changes. They're kept in {place}.", { count: dropped.length, place })
          : t("Couldn't save {count} offline change. It's kept in {place}.", { count: dropped.length, place })
        : dropped.length > 1
          ? t("Couldn't save {count} offline changes", { count: dropped.length })
          : t("Couldn't save {count} offline change", { count: dropped.length }),
      type: 'error',
      duration: 8000,
      ...(putBackId ? { action: { label: t('Put the gig back'), onClick: () => void putGigBackRef.current(putBackId) } } : {}),
    });
    refetchEvents();
    if (refetchDashboard) refetchDashboard();
  }, (sent) => {
    // Answers given with no signal reached the server: the admins hear now (if not, the member does: #288).
    void Promise.all(sent.map((r) => tellAdminsOfAnswer(r))).then((outcomes) => {
      // One message for every answer whose notice didn't go; Try again sends them all (told once each).
      const failed = sent.filter((_, i) => outcomes[i].kind === 'failed');
      if (failed.length === 0) return;
      const resend = () => Promise.all(failed.map((r) => tellAdminsOfAnswer(r)));
      sayAnswerDone(failed.map(() => ({ kind: 'failed' as const })), failed.length === 1 ? answerDoneText(failed[0].status, failed[0].previousStatus, failed[0].bandId, failed[0].eventType === 'quote') : adminsToldText(t, adminsToTell(realBands, failed[0].bandId, user?.id), t('Saved')), failed[0].bandId, resend);
    });
    // Only its own answer: another gig's may have gone while this one still waits.
    for (const r of sent) pageAnswers.change(r.eventId, (a) => (a.waiting ? { ...a, waiting: null } : a));
    setMembersRefreshKey((k) => k + 1);
  }, (rows) => {
    // The user's own answers as the server has them after the replay (Codex rev4 of #703 #4 #5):
    // shown, and an event hidden on a decline that was never written shows again, unless another
    // answer of theirs still waits for it (that one shows until it is sent).
    const me = user?.id;
    void pendingRsvps().catch(() => [] as QueuedRsvp[]).then((waiting) => {
      const busy = waiting.map((w) => w.eventId);
      setEventMembersMap((prev) => withServerAnswers(prev, rows, me, busy));
      for (const id of Object.keys(pageAnswers.known.current)) {
        const onPage = pageAnswerFromServer(rows, id, busy);
        if (onPage) pageAnswers.change(id, (a) => (a.membership && a.membership.status !== onPage ? { ...a, membership: { ...a.membership, status: onPage } } : a));
      }
      setOptimisticallyHiddenEventIds((prev) => unhideServerAnswered(prev, rows, busy));
    });
  });

  const [chatFilter, setChatFilter] = useState<ChatFilterType>("all");
  const [chatSearch, setChatSearch] = useState("");
  const [selectedChat, setSelectedChat] = useLayerValue<ChatItem>(nav, 'chat', {
    same: (a, b) => !!a.uuid && a.uuid === b.uuid,
    from: (top) => (top.detail && top.detail.id !== 'chat' ? 'detail' : 'list'),
  });
  const [showNewChat, setShowNewChat] = useState(false);
  const [newChatTab, setNewChatTab] = useState<NewChatTab>('band');

  const [localNotifications, setLocalNotifications] = useState<NotificationItem[]>([]);

  // ═══ OPTIMISTIC UI: Track event IDs to hide instantly before DB refetch ═══
  const [optimisticallyHiddenEventIds, setOptimisticallyHiddenEventIds] = useState<string[]>([]);

  // ═══ OPTIMIZED: Single stable event subscription for all bands ═══
  // Always pass ALL band IDs to maintain one websocket + one global cache
  const allMyBandIds = React.useMemo(() => {
    return (realBands || []).map(b => b.id).filter(Boolean) as string[];
  }, [realBands]);
  
  const { events: masterEventsList, loading: eventsLoading, error: eventsError, staleSince: eventsStaleSince, known: eventsKnown, refetch: refetchEvents } = useEvents(allMyBandIds, undefined, !bandsLoading && !bandsError && allMyBandIds.length === 0);
  // Dec 20 feedback 87/303: a failed read says so (Calendar, Home), never "Nothing scheduled".
  // No band and no dates yet: Home starts with "Start here", and asks for the first date only there.
  // Another band asks them as a sub, or a gig as a sub is ahead: Home says that first, whatever else it has.
  const subs = useMyDeputyGigs(!!user?.id, true);
  const subsKnown = !!subs.data || subs.error;
  const startHere = isSolo && !eventsLoading && !eventsError && !masterEventsList?.length && subsKnown && !subAsks(subs.data?.gigs).length && !subEvents(subs.data?.gigs).length;
  // A gig marked paid (or not) from Money, its own page or the balance: its page says so too.
  useEffect(() => {
    const again = () => void refetchEvents();
    window.addEventListener(GIG_PAID_CHANGED, again);
    return () => window.removeEventListener(GIG_PAID_CHANGED, again);
  }, [refetchEvents]);
  const eventsLoadProps = { loadFailed: !!eventsError, staleSince: eventsStaleSince, onRetryLoad: () => void refetchEvents() };
  // Back online: the dashboard reads the server again instead of the copy
  // saved on this phone (its own catch-up can run before the state flips).
  const wasOnlineRef = useRef(isOnline);
  useEffect(() => {
    const was = wasOnlineRef.current;
    wasOnlineRef.current = isOnline;
    if (was || !isOnline) return;
    if (refetchDashboard) refetchDashboard().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline]);
  // The server answering again after a hung request (Codex review 12-13
  // A4): no `online` event comes, so the events list (which refetches on
  // that event itself) is asked here.
  const refetchEventsRef = useRef(refetchEvents);
  refetchEventsRef.current = refetchEvents;
  useEffect(
    () =>
      subscribeNetworkStatus((online) => {
        if (online) refetchEventsRef.current().catch(() => {});
      }),
    [],
  );
  
  // (A client-side "dedupe" that silently deleted events sharing title, date
  // and time was removed: it deleted real rows for everyone. Creates are now
  // idempotent through a client-generated id, see handleEventCreate.)
  
  // ═══ LOCAL CLIENT-SIDE BAND PILL FILTER (instant, <1ms) ═══
  const [selectedBandPill, setSelectedBandPill] = useState<string>('all');
  // An invitation or a poll that just arrived, until Home's row or the pop-up has it.
  const [liveAsk, setLiveAsk] = useState<import('@/lib/services/notifications').Notification | null>(null);
  const [urgentNotification, setUrgentNotification] = useState<import('@/lib/services/notifications').Notification | null>(null);
  // The urgent pop-up never draws over an open sheet, modal or Stage mode:
  // it waits for it to close (watched only while one is waiting).
  // The usage-statistics question waits for the same layers (watched only
  // while it is still due: not once answered, or closed for this run).
  const analyticsAsk = useAnalyticsAsk();
  const [rsvpNotification, setRsvpNotification] = useState<import('@/lib/services/notifications').Notification | null>(null);
  // UX audit B-13: "Can't make it" in the inbox opens the sheet with it chosen (a note, then Send).
  // Sim gate 12-18 #4: Going too, and "Change your answer" opens on the current answer.
  const [rsvpPreset, setRsvpPreset] = useState<'confirmed' | 'declined' | undefined>(undefined);
  // Codex audit 12-17 #12: the inbox's "Can't make it" choice is for that one invite.
  useEffect(() => {
    if (!rsvpNotification) setRsvpPreset(undefined);
  }, [rsvpNotification]);
  const [pollNotification, setPollNotification] = useState<import('@/lib/services/notifications').Notification | null>(null);
  // Typing in a field, or choosing in an open picker: the urgent pop-up waits
  // (never takes the focus mid-word), and Back meanwhile leaves it alone.
  const typing = useTypingFocus();
  // Set below, once markRows exists. Opened: out of every number, a question
  // still "Needs your answer". Read: answered, or nothing left to do.
  const markRowsReadRef = useRef<(ids: string[]) => void>(() => {});
  const markRowsOpenedRef = useRef<(ids: string[]) => void>(() => {});
  // Opened since the app started: the pop-up at the start doesn't ask about them again before the next one.
  const openedThisVisit = useRef(new Set<string>());
  const { notifications: realNotifications, loading: notificationsLoading, error: notificationsError, savedAt: notificationsSavedAt, refetch: refetchNotifications, setNotifications: setRealNotifications, readAt: notificationsReadAt } = useNotifications({
    // The inbox: chat messages are not in it (the Chat tab has them), so 20
    // means 20 inbox items however busy the band chat is.
    limit: 20,
    excludeChat: true,
    // Unread items older than those 20 come too: the bell shows and counts them.
    withOlderUnread: 100,
    onNewEventInvite: (notif) => {
      if (notif.data?.creator_id === user?.id) return;
      // A re-sent invite for a gig already answered needs no pop-up.
      const eventId = notif.data?.event_id as string | undefined;
      if (!eventId || !user?.id) {
        setLiveAsk(notif);
        return;
      }
      // Case 298: answered on this phone and waiting to be sent: not asked again.
      void invitePrompt(eventId, user.id, notif).then((prompt) => {
        if (prompt === 'settled') markRowsReadRef.current([notif.id]);
        else if (prompt === 'ask') setLiveAsk(notif);
      });
    },
    onNewRehearsalPoll: (notif) => {
      // Nothing left to vote (every date passed, voted, locked in): read, no pop-up.
      const pollId = notif.data?.poll_id as string | undefined;
      if (!pollId || !user?.id) {
        setLiveAsk(notif);
        return;
      }
      void pollPrompt(notif.type, pollId, user.id).then((prompt) => {
        if (prompt === 'settled') markRowsReadRef.current([notif.id]);
        else if (prompt === 'ask') setLiveAsk(notif);
      });
    },
  });

  // UX audit W-11: money news for a band's admins leaves the inbox of someone
  // no longer admin there (the rows stay on the server). Codex r3 #4: a notice whose band is not known yet (bands loading) or no longer the user's stays hidden.
  // 2.0: cleared or swiped away, its Undo still offered: off the list and every number.
  const [clearedNoticeIds, setClearedNoticeIds] = useState<ReadonlySet<string>>(() => new Set());
  const inboxNotifications = useMemo(
    () => (!realNotifications ? realNotifications : withoutGone('notices', realNotifications).filter((n) => !clearedNoticeIds.has(n.id) && shownToReader(n as Parameters<typeof shownToReader>[0], isAdminOfNoticeBand))),
    [realNotifications, isAdminOfNoticeBand, clearedNoticeIds],
  );

  // Money news for admins (partner feedback 12-02, #1): a client accepted a
  // quote. Shown once on its own card (a payment recorded is in the inbox only, 2.0)
  // (FinanceAttentionPopup), after the pop-ups that need an answer.
  const [financeSeenTick, setFinanceSeenTick] = useState(0);
  const financeNews = useMemo(
    () => pendingFinanceAttention(realNotifications, { userId: user?.id, isAdminOfBand: isAdminOfNoticeBand }),
    // financeSeenTick: read the seen list again once the card is closed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [realNotifications, user?.id, isAdminOfNoticeBand, financeSeenTick],
  );
  const settleFinanceAttention = useCallback((ids: string[]) => {
    if (user?.id) markFinanceSeen(user.id, ids);
    setFinanceSeenTick((n) => n + 1);
  }, [user?.id]);
  // 2.0: an accepted quote Home already asks to turn into a gig needs no card.
  const financePending = useOffHome(financeNews, settleFinanceAttention);
  // A setlist brought from the website opens its own sheet (App.tsx): What's new comes after it.
  const siteSetlistFirst = useSiteSetlistFirst(user?.id);
  const anyLayer = useLayerOpen(!!urgentNotification || financePending.length > 0 || analyticsAsk.due || siteSetlistFirst.seen);
  // Every full page over another: announced, what is behind out of reach, the focus back on closing.
  usePageLayers();
  // A page just opened from a notification counts as one: nothing comes up by itself over what was tapped.
  const { inFront: noticeInFront, mark: markNoticeInFront, clear: clearNoticeInFront } = useNoticeInFront(nav);
  const layerOpen = anyLayer || noticeInFront;
  useAutoBlock('notice-in-front', noticeInFront);

  // Check for initial unread event invite or rehearsal poll on mount (small non-intrusive pop up, prompt once per session)
  const hasPromptedInitialNotifs = useRef(false);
  // Invites whose answer waits on this phone (case 298): looked past, not asked again.
  const answerWaitingInvites = useRef(new Set<string>());
  // 2.0: the question found at the start. Already on a row of Home, its answers in sight: no pop-up over it.
  const [launchAsk, setLaunchAsk] = useState<import('@/lib/services/notifications').Notification | null>(null);
  const askedOnHome = useRef(new Set<string>());
  useEffect(() => {
    if (!realNotifications?.length || hasPromptedInitialNotifs.current || rsvpNotification || pollNotification || urgentNotification || launchAsk) return;

    // Look for unread event invite (where user is not the creator)
    const unreadInvite = realNotifications.find(
      (n) => !n.read && n.type === 'event_invite' && n.data?.creator_id !== user?.id && !answerWaitingInvites.current.has(n.id) && !askedOnHome.current.has(n.id) && !openedThisVisit.current.has(n.id)
    );
    if (unreadInvite) {
      hasPromptedInitialNotifs.current = true;
      const eventId = unreadInvite.data?.event_id as string | undefined;
      if (!eventId || !user?.id) {
        setLaunchAsk(unreadInvite);
        return;
      }
      // Answered meanwhile (from the gig, a push, another device): mark it read
      // and look again, instead of asking to CONFIRM an answer already given.
      void invitePrompt(eventId, user.id, unreadInvite).then((prompt) => {
        if (prompt === 'waiting') {
          // Not read yet (not sent yet, or its day passed and no signal to check): look for the next one.
          answerWaitingInvites.current.add(unreadInvite.id);
          hasPromptedInitialNotifs.current = false;
          setRealNotifications((prev) => [...prev]);
          return;
        }
        if (prompt === 'ask') {
          if (!openedThisVisit.current.has(unreadInvite.id)) {
            setLaunchAsk(unreadInvite);
            return;
          }
          // Opened while this was checked: look for the next one.
          hasPromptedInitialNotifs.current = false;
          setRealNotifications((prev) => [...prev]);
          return;
        }
        hasPromptedInitialNotifs.current = false;
        markRowsReadRef.current([unreadInvite.id]);
      });
      return;
    }

    // Look for unread rehearsal poll
    const unreadPoll = realNotifications.find(
      (n) => !n.read && (n.type === 'rehearsal_poll' || n.type === 'rehearsal_proposal') && !answerWaitingInvites.current.has(n.id) && !askedOnHome.current.has(n.id) && !openedThisVisit.current.has(n.id)
    );
    if (unreadPoll) {
      hasPromptedInitialNotifs.current = true;
      const pollId = unreadPoll.data?.poll_id as string | undefined;
      if (!pollId || !user?.id) {
        setLaunchAsk(unreadPoll);
        return;
      }
      // Voted meanwhile, locked in, declined or expired: read, and the next one is looked for, as with invites.
      void pollPrompt(unreadPoll.type, pollId, user.id).then((prompt) => {
        if (prompt === 'waiting') {
          answerWaitingInvites.current.add(unreadPoll.id);
          hasPromptedInitialNotifs.current = false;
          setRealNotifications((prev) => [...prev]);
          return;
        }
        if (prompt === 'ask') {
          if (!openedThisVisit.current.has(unreadPoll.id)) {
            setLaunchAsk(unreadPoll);
            return;
          }
          hasPromptedInitialNotifs.current = false;
          setRealNotifications((prev) => [...prev]);
          return;
        }
        hasPromptedInitialNotifs.current = false;
        markRowsReadRef.current([unreadPoll.id]);
      });
    }
  }, [realNotifications, user?.id, rsvpNotification, pollNotification, urgentNotification, launchAsk]);
  // Home itself in front (walk 2-L3): what opens by itself for it never lands on the page somebody went to.
  const onHomeNow = (activeTab === 'Home' || activeTab === 'More') && !nav.top.hub && (!nav.top.detail || (twoPane && nav.top.detail.id !== 'chat')) && !isCreateEventOpen;
  const popUpsForHome = useRef(new Set<string>());
  useLaunchAsk(
    launchAsk,
    (n) => {
      // On Home: the next one is looked for (another band's has no row there).
      askedOnHome.current.add(n.id);
      hasPromptedInitialNotifs.current = false;
      setLaunchAsk(null);
    },
    (n) => {
      setLaunchAsk(null);
      if (openedThisVisit.current.has(n.id)) hasPromptedInitialNotifs.current = false;
      else {
        popUpsForHome.current.add(n.id);
        setUrgentNotification(n);
      }
    },
    { onScreen: onHomeNow, homeOnly: true },
  );


  // The question's pop-up waits its turn with everything else that opens by itself.
  const urgentTurn = useAutoTurn(
    'urgent',
    'question',
    urgentNotification && !rsvpNotification && !pollNotification ? true : launchAsk ? 'reading' : false,
    { gate: onHomeNow || (!!urgentNotification && !popUpsForHome.current.has(urgentNotification.id)) },
  );
  const urgentUp = urgentTurn && !!urgentNotification;

  // One that arrives while the app is open: on Home its row comes with the fresh dates, elsewhere the pop-up says it.
  useEffect(() => {
    if (!liveAsk) return;
    void refetchEvents();
    void refetchRehearsalPolls();
    setMembersRefreshKey((k) => k + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveAsk]);
  useLaunchAsk(
    liveAsk,
    (n) => {
      askedOnHome.current.add(n.id);
      setLiveAsk(null);
    },
    (n) => {
      setLiveAsk(null);
      if (openedThisVisit.current.has(n.id)) return;
      if (onHomeNow) popUpsForHome.current.add(n.id);
      setUrgentNotification(n);
    },
    { onScreen: onHomeNow },
  );
  // Waiting for Home, and Home turns out to list it after all: its row asks.
  const rowsOnHome = useHomeAsks();
  useEffect(() => {
    if (urgentNotification && !urgentUp && popUpsForHome.current.has(urgentNotification.id) && isOnHome(urgentNotification, rowsOnHome)) setUrgentNotification(null);
  }, [urgentNotification, urgentUp, rowsOnHome]);

  const handleOpenUrgentNotification = useCallback(async (notif: import('@/lib/services/notifications').Notification) => {
    // Answered now: the spot another notification asked for must not light behind the sheet.
    clearSpot();
    // UX audit B-16: opening the sheet is not an answer. The invite leaves
    // the bell's number, and keeps "Needs your answer" (and its pop-up on the
    // next launch) until it is answered; the sheet marks it read then.
    if (notif.type === 'event_invite' || notif.type === 'rehearsal_poll' || notif.type === 'rehearsal_proposal') {
      setUrgentNotification(null);
      markRowsOpenedRef.current([notif.id]);
      if (notif.type === 'event_invite') setRsvpNotification(notif);
      else setPollNotification(notif);
      return;
    }
    // 1. Immediately remove notification badge optimistically (zero delay)
    const targetEventId = notif.data?.event_id;
    const targetPollId = notif.data?.poll_id;
    
    setRealNotifications(prev => prev.map(n => {
      const match = n.id === notif.id || 
        (targetEventId && n.data?.event_id === targetEventId) || 
        (targetPollId && n.data?.poll_id === targetPollId);
      return match ? { ...n, read: true } : n;
    }));

    // 2. Mark as read on the backend for this notification and any related duplicates
    try {
      await markNotificationAsRead(notif.id);
      const related = realNotifications.filter(n => 
        n.id !== notif.id && !n.read && (
          (targetEventId && n.data?.event_id === targetEventId) || 
          (targetPollId && n.data?.poll_id === targetPollId)
        )
      );
      if (related.length > 0) {
        await Promise.all(related.map(r => markNotificationAsRead(r.id)));
      }
      refetchNotifications?.();
    } catch (e) {
      console.error('Failed to mark urgent notification read:', e);
    }

    // 3. Dismiss the small pop up (invites and polls opened their sheet above).
    setUrgentNotification(null);
  }, [realNotifications, refetchNotifications, setRealNotifications]);
  const { chats: realChats, loading: chatsLoading, error: chatsError, refetch: refetchChats, readAt: chatsReadAt, removedBands } = useChats();
  // Back from the background: realtime missed while suspended is not replayed,
  // so the chat list, previews, tab badge and inbox are fetched again.
  useEffect(() => {
    if (!isNative) return;
    const sub = App.addListener("resume", () => {
      refetchChats?.();
      refetchNotifications?.(true);
    });
    return () => { void sub.then((h) => h.remove()); };
  }, [isNative, refetchChats, refetchNotifications]);
  // A chat open on a band that went (left on another device, removed): it closes (second walk H2).
  const realChatsRef = useRef(realChats);
  realChatsRef.current = realChats;
  const closeGoneChatRef = useRef<(chatIds: string[]) => void>(() => {});
  useEffect(() => onChatsGone((g) => {
    if (g.bandIds?.length) closeGoneChatRef.current(realChatsRef.current.filter((c) => isGone(c, g)).map((c) => c.id));
  }), []);
  const onlineUserIds = useOnlinePresence(user?.id);
  // A band joined mid-session gets its presence channel now.
  const presenceBandsKey = [...allMyBandIds].sort().join(',');
  useEffect(() => { refreshPresenceBands(); }, [presenceBandsKey]);

  // paidAt: the payout stamp when known (null = not paid yet; undefined = unknown).
  const [lineupRows, setEventMembersMap] = useState<Record<string, { name: string; userId: string; fee?: number; status?: string; paidAt?: string | null; memberId?: string; respondedAt?: string | null; coveredBy?: CoveredBy | null; cantNights?: readonly string[] }[]>>({});
  const [membersRefreshKey, setMembersRefreshKey] = useState(0);
  // Beside their answer for all of it, the nights of a repeating rehearsal somebody can't make (355).
  const nightRows = useNights(user?.id, masterEventsList, membersRefreshKey);
  const eventMembersMap = useMemo(() => {
    const starts = new Map((masterEventsList ?? []).filter((e) => e.is_recurring).map((e) => [String(e.id), eventStartTime(e)]));
    return withNights(lineupRows, nightRows, (id) => starts.get(id));
  }, [lineupRows, nightRows, masterEventsList]);
  /** The events whose lineup was read, and whether the last read failed (Home's right side: an event not in it is not "nobody"). */
  const [lineupsRead, setLineupsRead] = useState<{ ids: ReadonlySet<string>; failed: boolean }>({ ids: new Set(), failed: false });
  const eventMembersMapRef = useRef(eventMembersMap);
  eventMembersMapRef.current = eventMembersMap;
  // The gig pages open whose answer changed in the lineup since it was read for them (asked again, taken off).
  const lineupNewsRef = useRef<Set<string>>(new Set());
  const lineupBeforeRef = useRef(eventMembersMap);
  useEffect(() => {
    const before = lineupBeforeRef.current;
    lineupBeforeRef.current = eventMembersMap;
    if (!user?.id) return;
    for (const id of Object.keys(pageAnswers.known.current)) {
      if (lineupAnswerChanged(before[id], eventMembersMap[id], user.id)) lineupNewsRef.current.add(id);
    }
  }, [eventMembersMap, user?.id, pageAnswers.known]);
  const membersMapCacheKey = getCacheKey(user?.id, 'global', 'event_members_map');

  // Seed eventMembersMap from offline cache on mount
  useEffect(() => {
    if (!user?.id) return;
    let isMounted = true;
    getOfflineItem<Record<string, { name: string; userId: string; fee?: number; status?: string }[]>>(membersMapCacheKey)
      .then((cached) => {
        if (isMounted && cached && Object.keys(cached).length > 0) {
          setEventMembersMap(prev => ({ ...cached, ...prev }));
        }
      })
      .catch(() => {});
    return () => { isMounted = false; };
  }, [user?.id, membersMapCacheKey]);

  useEffect(() => {
    if (!masterEventsList?.length) return;
    // A newer read has begun: this one's answer would put the lineups back.
    let superseded = false;
    const fetchAllMembers = async () => {
      // An answer that leaves the queue while this is read (sent, refused): read again, not shown
      // with the answers that waited when it began (Codex rev5 of #703 #6).
      const since = answersLeftCount();
      // Resolve names from band members already in memory
      const bandNameMap: Record<string, string> = {};
      realBand?.members?.forEach((m: any) => {
        if (m.user_id) bandNameMap[m.user_id] = personName(m.profile);
      });

      // Include pending offline event members from syncQueue
      const pendingMap: Record<string, { name: string; userId: string; fee?: number; status?: string }[]> = {};
      try {
        // With the edits made since (final audit review: Edit opened on the first lineup and saved it back).
        (await waitingGigs()).forEach(m => {
          if (m.payload?.eventData?.id) {
            const evId = m.payload.eventData.id;
            const rawMembers = m.payload.memberIds || [];
            if (Array.isArray(rawMembers) && rawMembers.length > 0) {
              pendingMap[evId] = rawMembers.map((rm: any) => {
                const uid = rm.user_id || rm.id;
                return {
                  name: rm.name || bandNameMap[uid] || 'Member',
                  userId: uid,
                  fee: parseFloat(rm.fee) || 0,
                  status: rm.status || (uid === user?.id ? 'confirmed' : 'pending'),
                };
              });
            } else if (user?.id) {
              pendingMap[evId] = [{
                name: bandNameMap[user.id] || 'Me',
                userId: user.id,
                fee: Number(m.payload.eventData.fee) || 0,
                status: 'confirmed',
              }];
            }
          }
        });
      } catch {
        // Ignore queue read error
      }

      const dbEventIds = masterEventsList
        .map(e => e.id)
        .filter(id => id && !String(id).startsWith('offline_'));

      if (dbEventIds.length === 0) {
        if (Object.keys(pendingMap).length > 0) {
          setEventMembersMap(prev => ({ ...prev, ...pendingMap }));
        }
        setLineupsRead({ ids: new Set(masterEventsList.map((e) => String(e.id))), failed: false });
        return;
      }

      // Simple query WITHOUT profile join to avoid FK/schema issues. Every page
      // of it (88: past 1,000 rows a member's later gigs were missing).
      // id and responded_at: the row an answer kept offline is for, as read (265, rev2 #4 #7).
      const { data, error } = await getLineupRows(dbEventIds, 'event_id, user_id, status, id, responded_at');

      // Answers given with no signal show as given until they are sent (C-14): as they wait now.
      const waitingNow = async () => {
        const waiting = await waitingSince(since);
        if (!waiting) setMembersRefreshKey((k) => k + 1);
        return waiting;
      };
      if (error) {
        console.error('event_members query failed:', error.message);
        const cached = await getOfflineItem<Record<string, { name: string; userId: string; fee?: number; status?: string }[]>>(membersMapCacheKey);
        const waiting = await waitingNow();
        if (!waiting || superseded) return;
        setEventMembersMap(prev => withWaitingAnswers({ ...(cached || {}), ...prev, ...pendingMap }, waiting, user?.id));
        setLineupsRead((r) => ({ ids: r.ids, failed: true }));
        return; // Keep previous/cached map rather than overwriting with empty
      }

      // Fees: all rows for events this user manages, only their own otherwise (071).
      const { data: money } = await getEventMemberMoney(dbEventIds);
      const feeOf = moneyLookup(money);
      const map: Record<string, { name: string; userId: string; fee?: number; status?: string; paidAt?: string | null; memberId?: string; respondedAt?: string | null; coveredBy?: CoveredBy | null }[]> = { ...pendingMap };
      const before = eventMembersMapRef.current;
      data?.forEach((em: any) => {
        if (!map[em.event_id]) map[em.event_id] = [];
        const row = feeOf(em.event_id, em.user_id);
        map[em.event_id].push({ name: bandNameMap[em.user_id] || 'Member', userId: em.user_id, fee: row?.fee ?? undefined, status: em.status, paidAt: row ? row.paid_at : undefined, memberId: em.id, respondedAt: em.responded_at ?? null, coveredBy: before[em.event_id]?.find((m) => m.userId === em.user_id)?.coveredBy });
      });
      const waiting = await waitingNow();
      if (!waiting || superseded) return;
      setEventMembersMap(withWaitingAnswers(map, waiting, user?.id));
      setLineupsRead({ ids: new Set(masterEventsList.map((e) => String(e.id))), failed: false });
      setOfflineItem(membersMapCacheKey, map).catch(() => {});
      // Someone can't: a sub may play for them, and then the place is not empty (dates to come).
      const withANo = datesWithANo(masterEventsList, map, new Date());
      if (withANo.length === 0) return;
      const covers = await listCoversOf(withANo);
      if (superseded || covers.size === 0) return;
      const covered = (of: typeof map) => {
        const next = { ...of };
        covers.forEach((list, id) => { if (next[id]) next[id] = withCovers(next[id], list); });
        return next;
      };
      setEventMembersMap(covered);
      setOfflineItem(membersMapCacheKey, covered(map)).catch(() => {});
    };
    fetchAllMembers();
    return () => { superseded = true; };
  }, [masterEventsList, membersRefreshKey, realBand?.members, user?.id, membersMapCacheKey]);

  // Build band lookup for event mapping
  const bandLookup = useMemo(() => {
    const map: Record<string, string> = {};
    realBands?.forEach(b => { if (b.id) map[b.id] = b.name; });
    if (realBand?.id && realBand?.name) map[realBand.id] = realBand.name;
    return map;
  }, [realBands, realBand]);

  // With their dots for people in several bands (lib/bandColor): none with one band.
  const formattedBands = useMemo(() => {
    const marks = bandMarks(realBands);
    // currency: the band's, for its gigs with none saved (Past events' totals, 186).
    return realBands?.map(b => ({ id: b.id, name: b.name, color: marks[b.id]?.color, currency: (b as { pricing_currency?: string | null }).pricing_currency ?? null })) || [];
  }, [realBands]);

  const events = useMemo(() => {
    if (masterEventsList && masterEventsList.length > 0) {
      let list = masterEventsList;
      // Regular members must not have access to quotes until converted to gigs
      // AND members only see gigs or rehearsals where they've been added by an admin
      {
        list = list.filter(e => {
          if (isAdminOfBand(e.band_id)) return true;
          if (!e.band_id && e.created_by === user?.id) return true;
          // A cancelled gig made from a quote is the gig: its lineup keeps seeing it (#75).
          if (isQuoteRow(e)) return false;
          if (user?.id) {
            const members = eventMembersMap[e.id] || [];
            const myMembership = members.find(m => m.userId === user.id);
            if (!myMembership || myMembership.status === 'declined') return false;
          }
          return true;
        });
      }
      return list.map(e => {
        const item = eventToEventItem(e);
        const members = eventMembersMap[e.id] || [];
        if (members.length > 0) {
          item.members = members.map(m => {
            const parts = m.name.split(' ');
            return parts.map(p => p[0]).join('').toUpperCase().slice(0, 2);
          });
          item.memberUserIds = members.map(m => m.userId);
          item.bookedUserIds = bookedUserIds(members);
          item.goingCount = goingCount(members);
          item.myAnswer = myAnswerOf(members, user?.id);
          item.onNight = nightsOf(members, user?.id, myAnswerOf);
        }
        item.band_id = e.band_id || undefined;
        item.band_name = e.band_id && bandLookup[e.band_id] ? bandLookup[e.band_id] : (!e.band_id ? 'Personal' : realBand?.name || undefined);
        return item;
      });
    }
    return [];
  }, [masterEventsList, eventMembersMap, isAdminOfBand, user?.id, bandLookup, realBand?.name]);
  const eventHere = (id: string) => events.find((x) => String(x.id) === id || String((x as { eventId?: unknown }).eventId) === id);
  eventTitleRef.current = (id: string) => {
    const title = eventHere(id)?.title;
    return typeof title === 'string' ? title : undefined;
  };
  eventDayRef.current = (id: string) => {
    const date = eventHere(id)?.date;
    return typeof date === 'string' ? date : undefined;
  };

  // The days before a confirmed gig or a rehearsal, with internet: the phone of whoever can be
  // its stage manager (an admin, or the member named on it, 219) fetches the setlist's song
  // files (no signal at the venue).
  useAudioPrefetch(events, isAdminOfBand, user?.id);
  // Live packs (plan §3.2): tidied on open/resume, downloaded ahead once agreed.
  const myBandIds = useMemo(() => (bandsLoading ? null : (realBands ?? []).map((b) => b.id)), [bandsLoading, realBands]);
  useLivePackPrefetch(events, user?.id, myBandIds);
  // The repertoire's lyrics and setlists, the band in use first, and My songs with them.
  const mySongs = useMySongsOn();
  const mySpaceId = useMySpaceId(user?.id, mySongs);
  const keptPlaces = useMemo(() => myBandIds && (mySpaceId ? [...myBandIds, mySpaceId] : myBandIds), [myBandIds, mySpaceId]);
  useRepertoirePrefetch(user?.id, keptPlaces, realBand?.id);
  // How they read their songs, the same on every device of theirs (331).
  const songPagesOn = useSongPageV2();
  useEffect(() => (songPagesOn && user?.id ? startSongPrefs(user.id) : undefined), [songPagesOn, user?.id]);
  // The band's four styles as the new pages draw them (band-styles.css).
  useEffect(() => {
    document.documentElement.toggleAttribute('data-bw-song-v2', songPagesOn);
  }, [songPagesOn]);
  // Remote kill switches (app_flags, docs/flags.md): read at start, on resume and back online.
  useEffect(() => startAppFlags(), []);

  // Calendar band filter: offered from two bands on (plus Personal when there
  // are personal gigs). A choice that is no longer offered goes back to All,
  // so a hidden filter never hides events.
  const hasPersonalEvents = useMemo(() => events.some((e) => !e.band_id), [events]);
  const bandPillOptions = useMemo(() => bandFilterOptions(formattedBands, hasPersonalEvents), [formattedBands, hasPersonalEvents]);
  useEffect(() => {
    if (bandsLoading || eventsLoading) return;
    const next = normalizeBandFilter(selectedBandPill, bandPillOptions);
    if (next !== selectedBandPill) setSelectedBandPill(next);
  }, [bandsLoading, eventsLoading, selectedBandPill, bandPillOptions]);

  // The open detail follows the list: a newer version of its event (saved
  // here or by someone else, delivered by realtime) replaces the snapshot.
  // What each open one has seen, by its layer: one waiting beneath another page takes what changed
  // meanwhile when Back shows it (its Edit starts from there).
  const openEventSeenRef = useRef<Map<number, string | null>>(new Map());
  const openEventKey = selectedEvent ? eventKeyOf(selectedEvent) : null;
  const openEventLayerKey = selectedEvent ? layerIn(nav.top, 'event')?.key ?? null : null;
  useEffect(() => {
    const track = openEventSeenRef.current;
    for (const k of track.keys()) if (!nav.now().stack.some((p) => layerIn(p, 'event')?.key === k)) track.delete(k);
    if (openEventLayerKey === null) return;
    if (!openEventKey) return;
    const fresh = events.find(e => (e.eventId || e.id?.toString()) === openEventKey);
    if (!fresh) return;
    const { next, seen } = syncOpenEvent<EventData>(selectedEvent, fresh as Partial<EventData>, track.get(openEventLayerKey) ?? null);
    track.set(openEventLayerKey, seen);
    if (next === selectedEvent) return;
    // `next.date` / `next.seriesDate`: one date of a repeating rehearsal stays
    // on that date, and follows the series when it moves.
    setSelectedEvent(prev =>
      prev && eventKeyOf(prev) === openEventKey ? { ...prev, fromPack: undefined, ...(fresh as Partial<EventData>), date: next?.date ?? prev.date, seriesDate: next?.seriesDate ?? prev.seriesDate } : prev,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, openEventKey, openEventLayerKey]);

  // ═══ INSTANT CLIENT-SIDE FILTERING (band pill + status + search + optimistic) ═══
  // To-do lists → "Add to an existing one": the band's upcoming gigs,
  // rehearsals and quotes (saved online, so they have tasks).
  const templateTargetEvents = useMemo(() => todoTargets(events || [], realBand?.id), [events, realBand?.id]);

  /** "Ask Leo M.": who can do what a member can't. */
  const askBandAdmin = useMemo(() => {
    const names = (realBand?.members ?? []).filter((m) => m.role === 'admin' && m.is_active !== false).map((m) => m.stage_name || personName(m.profile, '')).filter(Boolean);
    return names.length > 0 ? t('Ask {name}', { name: names.slice(0, 2).join(` ${t('or')} `) }) : t('Ask a band admin');
  }, [realBand?.members]);

  const eventVisibility = useMemo(() => ({
    userId: user?.id,
    membersOf: (eventId: string) => eventMembersMap[eventId] || [],
    isAdminOfBand,
  }), [user?.id, eventMembersMap, isAdminOfBand]);

  /** Answers given with their Undo still open (lib/rowAnswer). */
  const givenAnswers = useGivenAnswers();
  // What this user may see (band pill, membership, no quotes for members),
  // before the calendar's own status filter and search.
  const visibleEvents = useMemo(() => {
    // Band filter (people in 2+ bands): narrows, combines with the rest.
    let result = filterByBand(events, selectedBandPill);
    // Optimistic UI: instantly strip events that should be visually hidden
    if (optimisticallyHiddenEventIds.length > 0) {
      result = result.filter(e => !optimisticallyHiddenEventIds.includes(e.eventId || ''));
    }
    // Members: only events they are on and haven't declined; never quotes
    // (role in each event's band; see lib/eventVisibility).
    // A no just given is a date I can't make already (declinedEvents), its Undo still open too.
    return visibleEventsFor(result, eventVisibility).filter((e) => givenAnswers[e.eventId || '']?.answer !== 'no');
  }, [events, selectedBandPill, optimisticallyHiddenEventIds, eventVisibility, givenAnswers]);

  // Calendar search: every band (no band pill), same visibility rule as the
  // calendar, so a member never finds a gig they aren't on.
  const searchableEvents = useMemo(() => {
    let result = events;
    if (optimisticallyHiddenEventIds.length > 0) {
      result = result.filter(e => !optimisticallyHiddenEventIds.includes(e.eventId || ''));
    }
    return visibleEventsFor(result, eventVisibility);
  }, [events, optimisticallyHiddenEventIds, eventVisibility]);

  const visuallyFilteredEvents = useMemo(() => {
    // Status filter
    let result = visibleEvents.filter((e) => passesTypeFilter(e, eventFilter));
    // Search filter
    if (eventSearch) {
      const q = eventSearch.toLowerCase();
      result = result.filter(e => 
        e.title.toLowerCase().includes(q) ||
        (e.location || '').toLowerCase().includes(q) ||
        (e.clientName || '').toLowerCase().includes(q) ||
        (e.notes || '').toLowerCase().includes(q)
      );
    }
    return result;
  }, [visibleEvents, eventFilter, eventSearch]);

  // ── Dates I said no to (App 2.0): the Calendar only, quiet, with a way to change my mind ──
  const saidNoDates = useMemo(() => {
    const all = (masterEventsList || []).map((e): EventData => {
      const item = eventToEventItem(e) as EventData;
      return { ...item, band_id: e.band_id || undefined, band_name: (e.band_id && bandLookup[e.band_id]) || undefined };
    });
    return declinedEventsOf(all, { ...eventVisibility, band: ALL_BANDS, filter: 'ALL', given: givenAnswers });
  }, [masterEventsList, bandLookup, eventVisibility, givenAnswers]);
  const declinedEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    return saidNoDates
      .filter((e) => matchesBandFilter(e.band_id, selectedBandPill) && passesTypeFilter(e, eventFilter))
      .filter((e) => !q || e.title.toLowerCase().includes(q) || (e.location || '').toLowerCase().includes(q));
  }, [saidNoDates, selectedBandPill, eventFilter, eventSearch]);
  /** The one opened: its sheet says what it is, and changes the answer. */
  const [declinedSheet, setDeclinedSheet] = useState<{ date: DeclinedDate; bandId?: string | null; taken?: string | null } | null>(null);
  const openDeclined = useCallback((e: Pick<EventData, 'eventId' | 'title' | 'date' | 'time' | 'endTime' | 'timeSet' | 'venueName' | 'location' | 'band_id' | 'band_name' | 'seriesDate' | 'is_recurring' | 'recurrence_rule'>, taken?: string | null) => {
    if (!e.eventId) return;
    setDeclinedSheet({
      date: {
        eventId: e.eventId, title: e.title, date: e.date,
        time: e.time && e.timeSet !== false ? clockRange(e.time, e.endTime || '') : null,
        place: e.venueName || (e.location && e.location !== 'TBD' ? e.location : null),
        bandName: e.band_name && e.band_name !== 'Personal' ? e.band_name : undefined,
        repeats: seriesSeen(e)?.repeats,
      },
      bandId: e.band_id,
      taken,
    });
  }, []);

  // ── Dates on hold (178) ─────────────────────────────────────
  // A member's possible gigs: in the calendar (day, time, place only), and a
  // hold notice or a tap on one opens its sheet with the answers.
  const [myDateHolds] = useMyDateHolds(!isSolo);
  const [holdSheetEventId, setHoldSheetEventId] = useState<string | null>(null);
  const holdInSheet = holdSheetEventId ? myDateHolds?.find((h) => h.eventId === holdSheetEventId) ?? null : null;

  // ── Drafts in the calendar ──────────────────────────────────
  // The admin's saved gig / rehearsal drafts and quotes not shared yet show
  // on their day (desaturated, "only you"); undated ones under Drafts.
  const myEventDrafts = useEventDrafts(isAdmin && realBand?.id ? user?.id : null, realBand?.id ?? null);
  // Quotes not shared yet, by quote id and by the tentative event they hold.
  const draftQuoteIds = useMemo(() => {
    const ids = new Set<string>();
    (realQuotes || [])
      .filter((q) => String(q.status).toLowerCase() === 'draft')
      .forEach((q) => {
        ids.add(q.id);
        if (q.converted_to_event_id) ids.add(q.converted_to_event_id);
      });
    return ids;
  }, [realQuotes]);
  const calendarEventsBase = useMemo(() => {
    if (!isAdmin || selectedBandPill === 'personal') return visuallyFilteredEvents;
    const f = String(eventFilter).toUpperCase();
    const wantDrafts = f === 'DRAFTS' || f === 'DRAFT';
    const q = eventSearch.trim().toLowerCase();
    const matches = (e: EventData) => !q || e.title.toLowerCase().includes(q) || (e.location || '').toLowerCase().includes(q);
    const isQuoteDraft = (e: EventData) =>
      (!!e.quoteId && draftQuoteIds.has(e.quoteId)) || (!!e.eventId && draftQuoteIds.has(e.eventId));
    // The quote's own status on its card (SENT, VIEWED…), same as its detail.
    const quoteStatusOf = (e: EventData) => {
      const q = (realQuotes || []).find(
        (x) => (e.quoteId && x.id === e.quoteId) || (e.eventId && x.converted_to_event_id === e.eventId),
      );
      return q?.status ? String(q.status).toLowerCase() : undefined;
    };
    const base: EventData[] = visuallyFilteredEvents.map((e) => {
      const qs = e.status === 'QUOTE' ? quoteStatusOf(e) : undefined;
      const withStatus = qs ? { ...e, quoteStatus: qs } : e;
      return isQuoteDraft(e) ? { ...withStatus, draftOf: 'quote' as const } : withStatus;
    });
    if (wantDrafts) {
      const have = new Set(base.map((e) => e.eventId));
      events
        .filter((e) => isQuoteDraft(e) && !have.has(e.eventId) && matches(e) && matchesBandFilter(e.band_id, selectedBandPill))
        .forEach((e) => base.push({ ...e, draftOf: 'quote' as const }));
    }
    const local = myEventDrafts
      .map((d): EventData => {
        const st = (d.state || {}) as Record<string, any>;
        const isReh = d.eventType === 'rehearsal';
        const time = isReh ? st.data?.time : st.details?.startTime;
        const endTime = isReh ? st.endTime : st.details?.endTime;
        let h = 7;
        for (let i = 0; i < d.id.length; i++) h = (h * 31 + d.id.charCodeAt(i)) | 0;
        return {
          id: -Math.abs(h || 1),
          eventId: `draft:${d.id}`,
          band_id: d.bandId || undefined,
          title: d.title || (isReh ? t('Untitled rehearsal') : t('Untitled gig')),
          status: isReh ? 'REHEARSAL' : 'CONFIRMED',
          date: d.date || '',
          // An undated draft's time is only the wizard's default.
          time: d.date && typeof time === 'string' ? time : '',
          endTime: d.date && typeof endTime === 'string' && endTime ? endTime : undefined,
          location: d.venue || '',
          price: '',
          members: [],
          color: '',
          eventType: isReh ? 'rehearsal' : d.eventType || undefined,
          draftOf: isReh ? 'rehearsal' : 'gig',
          draftId: d.id,
        };
      })
      .filter((e) => {
        if (!e.date && !wantDrafts) return false; // undated drafts live under Drafts
        if (f === 'ALL' || wantDrafts) return true;
        if (f === 'GIGS' || f === 'CONFIRMED') return e.draftOf === 'gig';
        if (f.startsWith('REHEARSAL')) return e.draftOf === 'rehearsal';
        return false;
      })
      .filter((e) => matches(e) && matchesBandFilter(e.band_id, selectedBandPill));
    return local.length ? [...base, ...local] : base;
  }, [isAdmin, selectedBandPill, eventFilter, eventSearch, visuallyFilteredEvents, events, draftQuoteIds, myEventDrafts, realQuotes]);
  // Holds on their day, under All and Gigs: never the quote itself (an admin
  // of that band already has it).
  const calendarEvents = useMemo(() => {
    if (!myDateHolds?.length || selectedBandPill === 'personal') return calendarEventsBase;
    const f = String(eventFilter).toUpperCase();
    if (f !== 'ALL' && f !== 'GIGS' && f !== 'CONFIRMED') return calendarEventsBase;
    const q = eventSearch.trim().toLowerCase();
    const have = new Set(calendarEventsBase.map((e) => e.eventId).filter(Boolean));
    const holds = myDateHolds
      .filter((h) => !have.has(h.eventId) && matchesBandFilter(h.bandId, selectedBandPill))
      .map((h): EventData => {
        let n = 11;
        for (let i = 0; i < h.eventId.length; i++) n = (n * 31 + h.eventId.charCodeAt(i)) | 0;
        return {
          id: -Math.abs(n || 1),
          eventId: `hold:${h.eventId}`,
          band_id: h.bandId || undefined,
          band_name: h.bandName || undefined,
          title: t('Possible gig – keep the date free'),
          status: 'TENTATIVE',
          date: h.date,
          time: h.startTime ? h.startTime.slice(0, 5) : '',
          endTime: h.endTime ? h.endTime.slice(0, 5) : undefined,
          location: holdPlace(h) || '',
          price: '',
          members: [],
          color: '',
          holdOf: h,
        };
      })
      .filter((e) => !q || e.title.toLowerCase().includes(q) || e.location.toLowerCase().includes(q));
    return holds.length ? [...calendarEventsBase, ...holds] : calendarEventsBase;
  }, [calendarEventsBase, myDateHolds, selectedBandPill, eventFilter, eventSearch]);
  // Another band's dates with me as a sub: with the same filters, and in the search. They open in Sub gigs.
  const subDates = useMemo(() => subCalendar(subs.data?.gigs), [subs.data]);
  const withSubDates = useCallback((list: EventData[]): EventData[] => {
    const q = eventSearch.trim().toLowerCase();
    const shown = subDates.filter((e) =>
      matchesBandFilter(e.band_id, selectedBandPill)
      // One not answered yet is listed under what it is for.
      && passesTypeFilter({ status: e.eventType === 'rehearsal' ? 'REHEARSAL' : 'CONFIRMED' }, eventFilter)
      && (!q || [e.title, e.location, e.band_name].some((v) => (v || '').toLowerCase().includes(q))));
    return shown.length ? [...list, ...shown] : list;
  }, [subDates, selectedBandPill, eventFilter, eventSearch]);
  const calendarDates = useMemo(() => withSubDates(isSolo ? visuallyFilteredEvents : calendarEvents), [withSubDates, isSolo, visuallyFilteredEvents, calendarEvents]);
  const searchableDates = useMemo(() => (subDates.length ? [...searchableEvents, ...subDates] : searchableEvents), [searchableEvents, subDates]);
  // What I'm told of a day already taken: my own calendar and the gigs I said yes to as a sub.
  // For my eyes only: no lineup, no "who's free" and nothing written reads it.
  const myTakenDates = useMemo(() => {
    const yes = subClashes(subs.data?.gigs);
    return yes.length ? [...events, ...yes] : events;
  }, [events, subs.data]);
  const [previewDraftId, setPreviewDraftId] = useState<string | null>(null);
  const previewDraft = previewDraftId ? myEventDrafts.find((d) => d.id === previewDraftId) || null : null;

  // The viewer's own fee on gigs of bands they don't manage (per event's
  // band: someone can be admin of one band and a member of another).
  const userFeeMap = useMemo(() => {
    if (!user?.id) return {};
    const map: Record<string, number> = {};
    for (const e of events) {
      if (!e.eventId || !e.band_id || isAdminOfBand(e.band_id)) continue;
      const me = (eventMembersMap[e.eventId] || []).find(m => m.userId === user.id);
      if (me?.fee) map[e.eventId] = me.fee;
    }
    return map;
  }, [events, eventMembersMap, user?.id, isAdminOfBand]);

  // Whether the viewer's own payout is in, on gigs of bands they don't manage
  // (only where their payout row is known: bw_event_member_money, own row).
  const userPaidMap = useMemo(() => {
    if (!user?.id) return {};
    const map: Record<string, boolean> = {};
    for (const e of events) {
      if (!e.eventId || !e.band_id || isAdminOfBand(e.band_id)) continue;
      const me = (eventMembersMap[e.eventId] || []).find(m => m.userId === user.id);
      if (me && me.paidAt !== undefined) map[e.eventId] = !!me.paidAt;
    }
    return map;
  }, [events, eventMembersMap, user?.id, isAdminOfBand]);

  const eventsRef = useRef(events);
  eventsRef.current = events;
  // Every event on this phone, those hidden from the calendar too (a decline given offline): an
  // invitation is answered again for the event as read, not for its copy (Codex rev3 of #703 #11).
  // Each with its band: an answer is told to that band's admins.
  const inviteEvents = useMemo(() => (masterEventsList || []).map((e): EventItem => ({ ...eventToEventItem(e), band_id: e.band_id || undefined })), [masterEventsList]);
  // A night of a series opens where something of mine is on it: listed, or one I said no to.
  const nightsICanOpen = useMemo(() => new Set([...events, ...saidNoDates].flatMap((e) => (e.eventId ? [e.eventId] : []))), [events, saidNoDates]);
  const inviteEventsRef = useRef(inviteEvents);
  inviteEventsRef.current = inviteEvents;
  const handleEventCardClickRef = useRef<(event: EventData) => void>(() => {});
  // "Go live" with no signal opens the event from its live pack (navigateToEvent).
  const userIdRef = useRef(user?.id);
  userIdRef.current = user?.id;
  const bandsByIdRef = useRef(bandLookup);
  bandsByIdRef.current = bandLookup;

  /**
   * An event a notification points at that isn't on the user's calendar:
   * 'gone' (deleted / cancelled), 'hidden' (back to a quote, or declined),
   * or 'error' (couldn't check: offline). Only 'error' offers Try again.
   */
  const [eventLoadError, setEventLoadError] = useState<
    {
      id: string;
      kind: 'gone' | 'hidden' | 'error';
      title?: string;
      message?: string;
      /** Taken off its lineup (case 31): an admin to write to, and its notices to remove. */
      removed?: { adminId: string | null };
    } | null
  >(null);
  const missingCtxRef = useRef({ userId: user?.id, isAdminOfBand, eventMembersMap, bandLookup });
  missingCtxRef.current = { userId: user?.id, isAdminOfBand, eventMembersMap, bandLookup };
  /** Works out why an event isn't in the list, or opens it when it can. */
  const explainMissingEvent = useCallback(async (eventDbId: string, openAt?: (item: EventData) => void, isCurrent?: () => boolean, say?: (words: string) => void) => {
    // A gig picked since: this one's message never covers it (25).
    const report = (e: NonNullable<typeof eventLoadError>) => {
      if (isCurrent && !isCurrent()) return;
      // Answered: Home no longer waits for it once the message is closed.
      eventPendingUntilRef.current = 0;
      if (say) say(e.message ?? e.title ?? '');
      else setEventLoadError(e);
    };
    const { userId, isAdminOfBand: adminOf, eventMembersMap: membersMap, bandLookup: bands } = missingCtxRef.current;
    const { data: publicRow, error } = await withMovedFrom((moved) => supabase.from('events').select(moved ? EVENT_MOVED_COLUMNS : EVENT_PUBLIC_COLUMNS).eq('id', eventDbId).maybeSingle());
    if (error) {
      report({ id: eventDbId, kind: 'error', message: userMessage(error, t("Couldn’t open this event")) });
      return;
    }
    // Price and client only for whoever manages it (078).
    let row = publicRow as Record<string, any> | null;
    if (row) {
      try {
        [row] = await attachEventPrivate([row as { id: string }]);
      } catch (err) {
        report({ id: eventDbId, kind: 'error', message: userMessage(err, t("Couldn’t open this event")) });
        return;
      }
    }
    const dayOf = (d?: string | null) => {
      const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || '');
      return m
        ? dateName(new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])), { weekday: 'short', day: 'numeric', month: 'short' })
        : null;
    };
    if (!row) {
      // Deleted: name it from the notifications the user got about it.
      let info: Record<string, any> = {};
      let cancelled = false;
      let deleted = false;
      if (userId) {
        const { data: notes } = await supabase
          .from('notifications')
          .select('type, data')
          .eq('user_id', userId)
          .filter('data->>event_id', 'eq', eventDbId)
          .order('created_at', { ascending: false })
          .limit(10);
        for (const n of notes || []) {
          const d = (n.data || {}) as Record<string, any>;
          if (n.type === 'event_cancelled') cancelled = true;
          if (d.deleted) deleted = true;
          info = { ...d, ...info, event_title: info.event_title || d.event_title, event_date: info.event_date || d.event_date };
        }
      }
      // A possible date of mine (178): no row to read, but its card asks if I'm free.
      let hidden: boolean | null = null;
      if (!cancelled && !deleted) {
        const { data: holds } = await fetchMyDateHolds();
        if (holds.some((h) => h.eventId === eventDbId)) {
          if (isCurrent && !isCurrent()) return;
          eventPendingUntilRef.current = 0;
          setHoldSheetEventId(eventDbId);
          window.dispatchEvent(new CustomEvent(DATE_HOLDS_CHANGED));
          return;
        }
        // Not confirmed, or gone? Only that (178), nothing of the quote.
        const { data: asked, error: askedErr } = await supabase.rpc('bw_event_quote_hidden', { p_event_id: eventDbId });
        if (!askedErr && typeof asked === 'boolean') hidden = asked;
      }
      const why = missingWhy({ cancelled, deleted, hidden });
      const isRehearsal = info.event_type === 'rehearsal';
      const name = info.event_title ? `“${info.event_title}”` : isRehearsal ? t('This rehearsal') : t('This gig');
      const day = dayOf(info.event_date);
      report({
        id: eventDbId,
        kind: 'gone',
        ...missingEventWords({ why, rehearsal: isRehearsal, name, day }, t),
      });
      return;
    }
    // A cancelled gig with quote_id is the gig, not a quote (review B1).
    const asQuote = isQuoteRow(row);
    const admin = adminOf(row.band_id);
    const mine = userId ? (membersMap[row.id] || []).find((m) => m.userId === userId) : undefined;
    if (!admin && row.band_id && asQuote) {
      report({
        id: eventDbId,
        kind: 'hidden',
        title: t('Not confirmed yet'),
        message: dayOf(row.event_date)
          ? t("“{title}” on {day} is a quote for now: the client hasn't confirmed it. It shows in your calendar as soon as an admin confirms it as a gig.", { title: row.title || t('This gig'), day: dayOf(row.event_date) ?? '' })
          : t("“{title}” is a quote for now: the client hasn't confirmed it. It shows in your calendar as soon as an admin confirms it as a gig.", { title: row.title || t('This gig') }),
      });
      return;
    }
    if (!admin && mine?.status === 'declined') {
      // I said no to it: what it is, and the way to change my mind.
      if (isCurrent && !isCurrent()) return;
      eventPendingUntilRef.current = 0;
      openDeclined({ ...eventToEventItem(row as Event), band_id: row.band_id, band_name: row.band_id ? bands[row.band_id] : undefined });
      return;
    }
    // Taken off its lineup (12-20 case 31): the notice about it says so
    // instead of opening nothing. With a to-do of theirs still open on it, it opens.
    if (!admin && row.band_id && userId && !mine && !(await findTodoOn(userId, String(row.id)))) {
      const { data: me, error: meErr } = await supabase
        .from('event_members')
        .select('status')
        .eq('event_id', row.id)
        .eq('user_id', userId)
        .maybeSingle();
      if (!meErr && !me) {
        const rehearsal = row.event_type === 'rehearsal' || String(row.status || '').toLowerCase() === 'rehearsal';
        const { data: admins } = await supabase
          .from('band_members')
          .select('user_id')
          .eq('band_id', row.band_id)
          .eq('role', 'admin')
          .neq('user_id', userId)
          .limit(1);
        report({
          id: eventDbId,
          kind: 'hidden',
          removed: { adminId: (admins?.[0] as { user_id?: string } | undefined)?.user_id ?? null },
          title: rehearsal ? t("You're not on this rehearsal any more") : t("You're not on this gig any more"),
          message: t("An admin took you off “{title}”, so it's not on your calendar. Ask an admin if you think that's a mistake.", { title: row.title || t('this event') }),
        });
        return;
      }
    }
    // On the server but not in the list yet (another band, still loading): open it.
    const item = eventToEventItem(row as Event);
    item.band_id = row.band_id || undefined;
    item.band_name = row.band_id ? bands[row.band_id] : t('Personal');
    (openAt ?? handleEventCardClickRef.current)(item);
  }, []);
  // The date being edited in the wizard. The form's close handlers reopen
  // the event by id only: they run before this clears, so cancelling an
  // edit of one date of a series reopens that date (Codex #297 round 3).
  const editReturnRef = useRef<{ eventId: string; date: string } | null>(null);
  useEffect(() => {
    if (editingEventData?.eventId && editingEventData.date) {
      editReturnRef.current = { eventId: editingEventData.eventId, date: editingEventData.date };
    } else if (!isCreateEventOpen) editReturnRef.current = null;
  }, [editingEventData, isCreateEventOpen]);
  /**
   * Opens an event by id. `date`: the date of a repeating rehearsal the user
   * picked (Home's list, a session summary). With none, a series opens on its
   * next date still on, never on a deleted or long-past first date, so
   * "Delete this date" deletes the date on screen (Codex #297 B1).
   * `notOpened`: the user opened something else while it loaded, so its page
   * does not come and what it had to say is said another way (#742 T2).
   * `inFront`: from a notification: in front of the page on screen, once `ask` lets it.
   * `saved`: the row a form just saved, shown over what the list still has (111).
   */
  const navigateToEvent = useCallback(async (eventDbId: string, asked?: string | null, notOpened?: () => void, inFront?: { again: boolean; ask: (go: () => boolean) => void }, saved?: Event | null) => {
    const date = openDateFor(eventDbId, asked, editReturnRef.current);
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    // The last tap wins (25): a gig that loads late never replaces one
    // picked after it, nor opens over a page opened since.
    const token = ++eventOpenSeqRef.current;
    // A page opened since (a seq handed out) is not covered by this gig.
    const seqAtTap = nav.now().seq;
    const isCurrent = () => token === eventOpenSeqRef.current && nav.now().seq === seqAtTap;
    eventPendingUntilRef.current = Date.now() + 8000;
    let settled = false;
    const passedOver = () => {
      if (!settled) notOpened?.();
      settled = true;
    };
    const fail = (message?: string) => {
      if (token === eventOpenSeqRef.current) eventPendingUntilRef.current = 0;
      if (isCurrent()) setEventLoadError({ id: eventDbId, kind: 'error', message });
      else passedOver();
    };
    const openAt = (item: EventData) => {
      if (token === eventOpenSeqRef.current) eventPendingUntilRef.current = 0;
      if (!isCurrent()) { passedOver(); return; }
      const open = () => handleEventCardClickRef.current((date ? occurrenceOn(item, date) : occurrenceOn(item, null, today)) ?? item);
      const show = () => {
        // Asked first (text typed meanwhile): something else may be open by the answer.
        if (!isCurrent()) { passedOver(); return false; }
        settled = true;
        if (inFront) nav.inFront(open, { again: inFront.again });
        else open();
        unreadGigRef.current = null;
        return true;
      };
      if (inFront) inFront.ask(show);
      else show();
    };
    // The gig opens in front of the page on screen, which stays beneath it
    // (Home stays Home, 4): closing it returns there (src/app/nav).
    setEventLoadError(null);
    setTimeout(async () => {
      // Outside its lineup, a to-do of theirs is what opens it (openEventCard): known before it does.
      // An admin's opens either way: nothing to wait for.
      const lineup = eventMembersMapRef.current[eventDbId];
      const outside = !!lineup?.length && !lineup.some((m) => m.userId === userIdRef.current);
      const theirs = eventsRef.current.find((e) => e.eventId === eventDbId);
      if (userIdRef.current && outside && !(theirs && missingCtxRef.current.isAdminOfBand(theirs.band_id))) await findTodoOn(userIdRef.current, eventDbId);
      const ev = eventsRef.current.find(e => e.eventId === eventDbId);
      const saidNoTo = (lineup?.some((m) => m.userId === userIdRef.current && m.status === 'declined') ? inviteEventsRef.current.find((e) => e.eventId === eventDbId) as EventData | undefined : undefined);
      if (ev) {
        // Just saved: shown as saved, not as the list still has it (111).
        if (saved) openAt(savedOverList<EventData>(ev, eventToEventItem(saved) as Partial<EventData>));
        else openAt(ev);
      } else if (saidNoTo) {
        // I said no to it: its sheet, with no need of a signal to open.
        openAt({ ...saidNoTo, band_name: bandsByIdRef.current[saidNoTo.band_id || ''] });
      } else {
        // No signal ("Go live" at a venue): open the event from its live
        // pack instead of fetching the list (plan §3.4).
        const fromPack = async () => {
          const pack = await findPack(userIdRef.current, eventDbId);
          if (!pack) return false;
          const item = eventToEventItem(pack.event as unknown as Event);
          item.band_id = pack.bandId;
          item.fromPack = true;
          item.band_name = bandsByIdRef.current[pack.bandId];
          openAt(item);
          return true;
        };
        if (typeof navigator !== 'undefined' && navigator.onLine === false && (await fromPack())) return;
        try {
          await refetchEvents();
        } catch (err: any) {
          if (await fromPack()) return;
          fail(userMessage(err, t("Couldn’t open this event")));
          return;
        }
        setTimeout(() => {
          const evRetry = eventsRef.current.find(e => e.eventId === eventDbId);
          if (evRetry) openAt(evRetry);
          else
            void explainMissingEvent(eventDbId, openAt, isCurrent)
              .then(() => { if (!isCurrent()) passedOver(); })
              .catch((err: any) => fail(userMessage(err, t("Couldn’t open this event"))));
        }, 500);
      }
    }, 200);
  }, [refetchEvents, explainMissingEvent]);
  // What the personal gig's form just saved: its page shows that at once.
  const savedPersonalGigRef = useRef<Event | null>(null);
  // Saved after its form was left for something else: never handed to the next one.
  useEffect(() => {
    if (showPersonalGigModal) savedPersonalGigRef.current = null;
  }, [showPersonalGigModal]);
  // A form opened from a gig goes back to it once the form is off the screen (111).
  const handOver = useHandOver<{ id: string; date: string | null; saved?: Event | null; token: number }>(
    ({ id, date, saved }) => void navigateToEvent(id, date, undefined, undefined, saved),
    () => `${eventOpenSeqRef.current} ${nav.now().seq} ${topOf(nav.now()).tab}`,
    // The user went elsewhere: this gig is not on its way any more (another one has its own wait).
    ({ token }) => { if (token === eventOpenSeqRef.current) eventPendingUntilRef.current = 0; },
  );
  const returnToEvent = (id: string, saved?: Event | null) => {
    // Its gig is on the way already: nothing else opens in its place meanwhile.
    eventPendingUntilRef.current = Date.now() + 8000;
    handOver({ id, date: openDateFor(id, null, editReturnRef.current), saved, token: eventOpenSeqRef.current });
  };

  // Closing a gig returns where it was opened from: the stack does that
  // (a tab, a chat, a residency, a notification).
  const closeSelectedEventRef = useRef(() => {});
  closeSelectedEventRef.current = () => setSelectedEvent(null);

  // "Go live" (Home's next gig): open the gig straight in Stage mode.
  const [stageOnOpen, setStageOnOpen] = useState<string | null>(null);
  /** The date of a repeating event asked for: the page of another date, already open, is not it. */
  const [stageDate, setStageDate] = useState<string | null>(null);
  const stageIsFor = (e: { eventId?: string; date?: string } | null) =>
    !!stageOnOpen && e?.eventId === stageOnOpen && (!stageDate || occurrenceDate(e.date) === stageDate);
  // Live opened from there, not from the gig's page: leaving Live goes back to what was open (Home, or another gig).
  const liveFrom = useRef<{ eventId: string; was: OpenGig | null; there: boolean } | null>(null);
  const openNowRef = useRef<OpenGig | null>(null);
  openNowRef.current = selectedEvent?.eventId ? { eventId: selectedEvent.eventId, date: occurrenceDate(selectedEvent.date) } : null;
  // The gig's page came and was left some other way: nothing to go back for.
  useEffect(() => {
    const from = liveFrom.current;
    if (!from) return;
    if (selectedEvent?.eventId === from.eventId) from.there = true;
    else if (from.there) liveFrom.current = null;
  }, [selectedEvent?.eventId]);
  const leftLive = (eventId?: string, date?: string) => {
    const from = liveFrom.current;
    liveFrom.current = null;
    if (!from || from.eventId !== eventId) return;
    const back = backFromLive(from.was, { eventId, date: occurrenceDate(date) });
    if (back === 'close') closeSelectedEventRef.current();
    else if (back !== 'stay') void navigateToEvent(back.eventId, back.date);
  };
  const handleGoLive = useCallback((eventDbId: string, date?: string) => {
    const was = openNowRef.current;
    setStageDate(date ?? null);
    setStageOnOpen(eventDbId);
    void navigateToEvent(eventDbId, date);
    liveFrom.current = { eventId: eventDbId, was, there: was?.eventId === eventDbId };
    // Not opened after all (deleted, hidden): don't start the next visit in Stage mode.
    window.setTimeout(() => setStageOnOpen((cur) => (cur === eventDbId ? null : cur)), 5000);
  }, [navigateToEvent]);

  // Locked in Live, the app closed or reloaded: the lock asks for that Live again.
  const reopening = useRef<{ eventId: string; token: number; at: number } | null>(null);
  useEffect(() => {
    let forget = 0;
    const again = (e: globalThis.Event) => {
      const { detail } = e as CustomEvent<{ eventId: string; date?: string; waiting: boolean }>;
      const { eventId, date } = detail;
      // Still on its way (a slow network, a gig not in the kept list): asking again would cancel it.
      const way = reopening.current;
      if (way && way.eventId === eventId && way.token === eventOpenSeqRef.current && eventPendingUntilRef.current && Date.now() - way.at < REOPEN_WAIT_MS) {
        detail.waiting = true;
        return;
      }
      setStageDate(date ?? null);
      setStageOnOpen(eventId);
      void navigateToEvent(eventId, date);
      reopening.current = { eventId, token: eventOpenSeqRef.current, at: Date.now() };
      window.clearTimeout(forget);
      forget = window.setTimeout(() => setStageOnOpen((cur) => (cur === eventId ? null : cur)), REOPEN_WAIT_MS);
    };
    // The lock gave up: a gig that still opens, late, opens as its page, not as Live.
    const off = () => {
      window.clearTimeout(forget);
      reopening.current = null;
      setStageOnOpen(null);
    };
    // Not mine any more: nothing on its way arrives, and a page of it that came from a kept list closes.
    const notMine = (e: globalThis.Event) => {
      const { eventId } = (e as CustomEvent<{ eventId: string }>).detail;
      off();
      eventOpenSeqRef.current += 1;
      eventPendingUntilRef.current = 0;
      closeEveryCopy(nav, 'event', (x) => (x as EventData).eventId === eventId);
    };
    window.addEventListener(REOPEN_GONE_EVENT, notMine);
    window.addEventListener(REOPEN_LIVE_EVENT, again);
    window.addEventListener(REOPEN_OFF_EVENT, off);
    return () => {
      window.removeEventListener(REOPEN_LIVE_EVENT, again);
      window.removeEventListener(REOPEN_OFF_EVENT, off);
      window.removeEventListener(REOPEN_GONE_EVENT, notMine);
    };
  }, [navigateToEvent]);

  // Changes made with no signal (notes, suggestions, the leader's order): sent when back online.
  useLiveOutboxFlush(user?.id);
  // Chat messages written offline (chatOutbox): sent with the chat closed too.
  useChatOutboxFlush(user?.id);

  // The live_pack_ready push: open the event with the offline consent sheet.
  const [livePackOnOpen, setLivePackOnOpen] = useState<string | null>(null);
  const [livePackDate, setLivePackDate] = useState<string | null>(null);
  const livePackIsFor = (e: { eventId?: string; date?: string } | null) =>
    !!livePackOnOpen && e?.eventId === livePackOnOpen && isNightAsked(e, livePackDate, todayLocal());

  // "Review payouts" (Home's payouts due): open the gig on its Fee & payouts sheet.
  const [feeOnOpen, setFeeOnOpen] = useState<string | null>(null);
  /** Back from a song opened from a gig's setlist: that setlist again. */
  const [setlistOnOpen, setSetlistOnOpen] = useState<(SetlistPlace & { eventId: string }) | null>(null);
  const handleReviewPayouts = useCallback((eventDbId: string, date?: string) => {
    setFeeOnOpen(eventDbId);
    void navigateToEvent(eventDbId, date);
    window.setTimeout(() => setFeeOnOpen((cur) => (cur === eventDbId ? null : cur)), 5000);
  }, [navigateToEvent]);
  // "My money": the signed-in member's own pay in this band; a gig to show first.
  const [myMoney, setMyMoney] = useState<{ eventId?: string; date?: string } | null>(null);
  const openMyMoney = useCallback((eventId?: string, date?: string) => setMyMoney({ eventId, date }), []);
  // 353: the bands left, where their own pay stays readable.
  const bandIdsKey = (realBands ?? []).map((b) => b.id).join();
  const formerLoad = useLoad(async () => (await getFormerBandMoney()).bands, [user?.id, bandIdsKey], { enabled: !!user?.id });
  const formerBands = formerLoad.status === 'ready' ? formerLoad.data : NO_FORMER_BANDS;
  // C6: a band gone (left, removed): the notices are read again, without the ones it closed (353).
  const seenBandIds = useRef(bandIdsKey);
  useEffect(() => {
    const before = seenBandIds.current.split(',').filter(Boolean);
    seenBandIds.current = bandIdsKey;
    if (before.some((id) => !bandIdsKey.includes(id))) refetchNotifications?.(true);
  }, [bandIdsKey, refetchNotifications]);

  // ═══ Several bands: act in the band an item belongs to ═══
  // Viewing works from any band; changing something of another band asks to
  // switch to it first, so an edit never lands in the wrong band.
  // Q7: a notice about a quote (accepted, a question…): the quotes, Home and the Calendar are read
  // again, whether the page is open, or opens from the notice, the card or a push.
  const readQuotesAgain = () => {
    refetchExpandedQuotes();
    refetchDashboard?.();
    refetchEvents().catch(() => {});
  };
  const quoteNews = useQuoteNews(realNotifications, readQuotesAgain);
  // 2.0: a quote whose Send was cut short by the app closing goes out now, and one line says so.
  const adminBandNames = useMemo(
    () => (bandsLoading || !realBands ? null : Object.fromEntries(realBands.filter((b) => isAdminOfNoticeBand(b.id)).map((b) => [b.id, b.name]))),
    [bandsLoading, realBands, isAdminOfNoticeBand],
  );
  useFinishSends(user?.id, adminBandNames, (r) => {
    if (r.result === 'sent') setSaveToast({ message: t('Sent to {name} now: the app was closed before it finished.', { name: r.name }), type: 'success' });
    else if (r.result === 'failed') setSaveToast({ message: t('The quote for {name} did not go out. Open it to send it again.', { name: r.name }), type: 'error' });
    else return;
    refetchExpandedQuotes();
    refetchDashboard?.();
  });
  // The gigs on hold that no quote came for (a reply was lost, the app was closed): taken off the
  // calendar at launch, on reconnect and back in the app (a phone keeps it open for days).
  useEffect(() => {
    if (!user?.id) return;
    setQuoteHoldOwner(user.id);
    setUnfinishedSendsOwner(user.id);
    const takeBack = () => {
      void sweepHolds().then((gone) => { if (gone) refetchEvents().catch(() => {}); });
    };
    takeBack();
    const back = () => { if (document.visibilityState === 'visible') takeBack(); };
    window.addEventListener('online', takeBack);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.removeEventListener('online', takeBack);
      document.removeEventListener('visibilitychange', back);
    };
  }, [user?.id, refetchEvents]);
  const realBandRef = useRef(realBand);
  realBandRef.current = realBand;
  const realBandsRef = useRef(realBands);
  realBandsRef.current = realBands;
  const openGigBandRef = useRef<string | null>(null);
  openGigBandRef.current = openEventLayer?.band_id ?? null;
  /**
   * To another band: asks first only when it closes the gig beside Home (see `prevShownBandRef`).
   * That band's own gig stays open, and so does a personal gig being typed: nothing to ask.
   */
  const toBand = useCallback((bandId: string, go: () => void, stay?: () => void) => {
    if (openGigBandRef.current && openGigBandRef.current !== bandId) runGuarded(go, stay);
    else go();
  }, []);
  const [bandSwitchRequest, setBandSwitchRequest] = useState<BandSwitchRequest | null>(null);
  const bandSwitchResolveRef = useRef<((choice: BandSwitchChoice) => void) | null>(null);
  const chooseBandSwitch = useCallback((choice: BandSwitchChoice) => {
    const resolve = bandSwitchResolveRef.current;
    bandSwitchResolveRef.current = null;
    setBandSwitchRequest(null);
    resolve?.(choice);
  }, []);
  /**
   * 'active' when the item's band is already the active one (or it has none /
   * isn't one of the user's bands), otherwise the user's choice. 'switch' has
   * already switched the band.
   */
  const askBandFor = useCallback(
    (bandId: string | null | undefined, action: string, allowStay = false): Promise<BandSwitchChoice | 'active'> => {
      const band = bandId ? realBandsRef.current.find((b) => b.id === bandId) : undefined;
      if (!band || band.id === realBandRef.current?.id) return Promise.resolve('active');
      bandSwitchResolveRef.current?.('cancel');
      return new Promise((resolve) => {
        bandSwitchResolveRef.current = (choice) => {
          if (choice !== 'switch') return resolve(choice);
          toBand(band.id, () => { selectBand(band.id); resolve(choice); }, () => resolve('cancel'));
        };
        setBandSwitchRequest({ bandName: band.name, activeBandName: realBandRef.current?.name, action, allowStay });
      });
    },
    [selectBand, toBand],
  );
  /** Runs `run` in the item's band, switching first if the user agrees. */
  const inItemBand = useCallback(
    async (bandId: string | null | undefined, action: string, run: () => unknown) => {
      const choice = await askBandFor(bandId, action);
      if (choice === 'active' || choice === 'switch') await run();
    },
    [askBandFor],
  );
  /** A song on its own page (Repertoire 2.0) from a gig, Home or To practice: the Repertoire comes in front with it, and its Back is where it was opened from. */
  const openSongPageFrom = (bandId: string | null | undefined, target: SongTarget, onBack?: () => void) =>
    inItemBand(bandId, 'open it', async () => {
      // A band just switched to: let it render first, as a notification does.
      if (bandId && bandId !== realBand?.id) await new Promise((r) => setTimeout(r, 150));
      // To practice is drawn over the app: closed, and there again on the way back.
      const reopen = pageInFrontRef.current;
      const from = nav.now();
      const goes = nav.goes.current;
      closeLayersFor('view');
      nav.openHub('repertoire', undefined, { again: true });
      const inFront = nav.now().stack.length > from.stack.length;
      if (inFront && reopen) reopensRef.current.push({ depth: from.stack.length, place: placeKey(topOf(from)), goes, left: true, open: reopen });
      openSongAt({ ...target, page: true, back: inFront ? () => { onBack?.(); nav.close('repertoire'); } : (reopen ?? undefined) });
    });
  const openSongPageFromRef = useRef(openSongPageFrom);
  openSongPageFromRef.current = openSongPageFrom;
  useEffect(() => {
    setSongPageOpener((s) => void openSongPageFromRef.current(s.bandId, { id: s.id, title: s.title, practise: true }));
    return () => setSongPageOpener(null);
  }, []);
  const askBandForRef = useRef(askBandFor);
  askBandForRef.current = askBandFor;
  const bandsReadRef = useRef({ again: refreshBands, error: bandsError });
  bandsReadRef.current = { again: refreshBands, error: bandsError };

  // Push navigation - deep link to the relevant screen
  const isAdminRef = useRef(isAdmin);
  isAdminRef.current = isAdmin;
  const twoPaneRef = useRef(twoPane);
  twoPaneRef.current = twoPane;
  // A push or inbox target opens in front of what is on screen and closing
  // it returns there (the stack, src/app/nav): nothing beneath needs closing,
  // only the sheets and forms in front that would cover it (15, 16, 315).
  // Unsaved edits were asked about first (runGuarded). Set below, once
  // every sheet's state exists.
  const closeFrontsRef = useRef<(sheet?: boolean) => void>(() => {});
  /** A notification asked for since: a slower earlier one (another band, a notice being read) opens nothing. */
  const notificationTapRef = useRef(0);
  // Any later move (a menu item, a notification) cancels a gig still loading, its error too.
  useCloseOnNavigate(true, () => {
    eventOpenSeqRef.current += 1;
    eventPendingUntilRef.current = 0;
  });
  // To practice and Band files are outside the model (src/app/nav): closed for a
  // notification's page, Back from it opens them again. Set below, with their state.
  const pageInFrontRef = useRef<(() => void) | null>(null);
  /** A quote (its id) or a new quote's editor is on screen, over the gig beside Quotes: set by QuotesExpanded. */
  const quotePageInFrontRef: PageInFrontRef<boolean | string> = useRef<boolean | string>(false);
  /** The song suggestions are on screen, over the song or gig beside the Repertoire. */
  const suggestionsInFrontRef = useRef<false | SuggestionsScreen>(false);
  const reopensRef = useRef<Array<{ depth: number; place: string; goes: number; left: boolean; open: () => void }>>([]);
  /** Marks the notification of a gig still loading as read, for when it can't open. */
  const unreadGigRef = useRef<(() => void) | null>(null);
  /** Stops watching for text typed while the last gig asked for loads. */
  const stopAskingRef = useRef<() => void>(() => {});
  const closeLayersFor = useCallback((target?: "chat" | "card" | "view" | "sheet") => closeFrontsRef.current(target === "sheet"), []);
  // Set below, with the Inbox: opens it with its list, as the bell does.
  const openInboxRef = useRef<() => void>(() => {});
  useEffect(() => {
    const handler = async (ev: globalThis.Event) => {
      const d = (ev as CustomEvent).detail;
      // Locked in Live: the notice waits behind "BandWith is locked" and opens after the unlock.
      if (lockGate(() => window.dispatchEvent(new CustomEvent("push-navigate", { detail: d })))) return;
      const tap = ++notificationTapRef.current;
      unreadGigRef.current = null;
      // The last notification tapped wins: what an earlier one was looking for isn't lit any more.
      clearSpot();
      // UX audit B-16: an inbox row counts as opened once its screen is open
      // (never deleted: Clear and swipe do that); unread when the user cancels.
      const done = () => { if (d.notificationId) markRowsOpenedRef.current([d.notificationId]); };
      /** To practice, Band files, a quote or the song suggestions, in front at the tap: Back opens it again. */
      let reopen: (() => void) | null = null;
      let waiting: (typeof reopensRef.current)[number] | null = null;
      /** Home in front of the page on screen; Back returns to that page. */
      const openHome = () => { closeLayersFor("view"); nav.openTab("Home", { again: !!reopen }); };
      // To-dos given on several gigs (308) are on their own band's Home.
      const todosBand = d.screen === "home" && d.todos && d.bandId ? String(d.bandId) : null;
      /** A screen of one band (quotes, members, those to-dos): that band has to be one of mine. */
      const itsBand = d.bandId && opensInItsBand(d) ? String(d.bandId) : null;
      const itsBandKnown = () => !itsBand || !!realBandsRef.current?.some((b) => b.id === itsBand);
      /** Its bands could not be read: that band's to-dos can't be on this Home. */
      let todosUnread = false;
      if (!itsBandKnown()) {
        // A push can start the app before its bands are read, or with a copy older than this one.
        const goes = nav.goes.current;
        const at = nav.now();
        const began = Date.now();
        let readAt = 0;
        void bandsReadRef.current.again().catch(() => {}).finally(() => { readAt = Date.now(); });
        // A read that failed is tried again on its own, for a moment after it came back.
        while (!itsBandKnown() && Date.now() - began < 8000 && !(readAt && Date.now() - readAt > 2500)) await new Promise((r) => setTimeout(r, 100));
        // Tapped or opened something else meanwhile: that stays in front.
        if (tap !== notificationTapRef.current || goes !== nav.goes.current || nav.now().stack.length !== at.stack.length || placeKey(topOf(nav.now())) !== placeKey(topOf(at))) return;
        const unread = !readAt || !!bandsReadRef.current.error || navigator.onLine === false;
        // Read, and not one of theirs any more: said, and nothing opens (another band's screen would, walk I5).
        if (!itsBandKnown() && !unread) {
          showAppToast(t('You’re no longer in that band.'));
          done();
          return;
        }
        todosUnread = !!todosBand && !itsBandKnown() && unread;
      }
      // A gig that is gone is said over the page on screen: no form is asked about or closed for nothing.
      if (d.screen === "event" && d.eventId && navigator.onLine !== false && !inviteEventsRef.current.some((e) => e.eventId === String(d.eventId))) {
        const id = String(d.eventId);
        const goes = nav.goes.current;
        const gone = await Promise.race([
          (async () => {
            const { data, error } = await supabase.from('events').select('id').eq('id', id).maybeSingle();
            // A possible date of mine has no row to read, and a card of its own (178).
            return !data && !error && !(await fetchMyDateHolds()).data.some((h) => h.eventId === id);
          })().catch(() => false),
          new Promise<boolean>((r) => window.setTimeout(() => r(false), 4000)),
        ]);
        if (tap !== notificationTapRef.current || goes !== nav.goes.current) return;
        if (gone) {
          await explainMissingEvent(id, undefined, () => tap === notificationTapRef.current, (words) => showAppToast(words));
          done();
          return;
        }
      }
      // A form or a setlist with changes asks first (Keep editing: nothing
      // opens, and the band stays the one of that form: review M3).
      const answered = new Set<Guard>();
      await new Promise<void>((resolve) => runGuarded(resolve, undefined, answered));
      // Live is never closed or covered without asking, also with nothing running (Stay: it stays unread).
      await new Promise<void>((resolve) => askToLeaveLive(resolve));
      // Another band's notification: band screens (quotes, finance, members)
      // show the active band, so they need the switch; events and chats can
      // also just be viewed from here. Home answers a date hold of any band (178), but lists only its own band's to-dos.
      if (d.bandId && d.screen !== "invites" && (d.screen !== "home" || todosBand) && d.screen !== "bandFiles" && d.screen !== "notice") {
        const viewable = d.screen === "event" || d.screen === "chat" || d.screen === "poll";
        const choice = await askBandForRef.current(
          d.bandId,
          viewable ? "act on it" : "open it",
          viewable,
        );
        if (choice === "cancel" || tap !== notificationTapRef.current) return;
        // Let the switched band render before opening a band screen.
        if (choice === "switch") await new Promise((r) => setTimeout(r, 150));
      }
      // A form or sheet still drawn over the app would cover what opens (a poll is a sheet of its own, on top).
      const read = d.screen !== "poll" ? leaveForNotice() : null;
      reopen = pageInFrontRef.current;
      // Another page takes Quotes or the Repertoire off screen: Back opens the quote, or the suggestions, again.
      // One that only waited beneath is there as it was left.
      const quotesLeft = quotePageInFrontRef.left;
      const quote = quotePageInFrontRef.current;
      const suggestions = suggestionsInFrontRef.current;
      if (!reopen && typeof quote === "string") reopen = () => { if (quotePageInFrontRef.left !== quotesLeft) setQuoteFocus(quote); };
      if (!reopen && suggestions) reopen = () => { if (!songSuggestionsOpen()) openSongSuggestions(suggestions); };
      // What was only read over all this (the guide, the Terms, My money, a song's words) comes back on top.
      if (read) {
        const page = reopen;
        reopen = () => { page?.(); read(); };
      }
      /** A page drawn over the gig or chat beneath: the same one asked for comes in front of it as a step of its own. */
      const again = !!reopen || !!quote || !!suggestions;
      const from = nav.now();
      const goes = nav.goes.current;
      eventOpenSeqRef.current += 1;
      if (d.screen === "chat" && d.chatId) {
        closeLayersFor("chat");
        // A chat already in the inbox opens with its real type and name; otherwise the chat screen looks it up.
        const known = convertedChatsRef.current.find((c) => c.uuid === String(d.chatId));
        nav.inFront(() => setSelectedChat(known ? { ...known, unread: 0 } : { id: Date.now(), uuid: d.chatId, type: "direct", name: t("Chat"), initials: "CH", lastMessage: "", time: "now", unread: 0, status: "received" }), { again });
      } else if (d.screen === "event" && d.eventId) {
        if (d.livePack && isFlagOn("live_pack")) {
          const id = String(d.eventId);
          setLivePackOnOpen(id);
          setLivePackDate(typeof d.date === 'string' ? d.date : null);
          window.setTimeout(() => setLivePackOnOpen((cur) => (cur === id ? null : cur)), 5000);
        }
        closeLayersFor("view");
        // Text typed while it loads asks before the gig comes over it (not the form just answered), and so does Live.
        stopAskingRef.current();
        const stopAsking = askAgainIfTyped(answered);
        stopAskingRef.current = stopAsking;
        const ask = (go: () => boolean) => {
          stopAsking();
          // Keep editing, or Stay: the gig stays closed, its notification unread, and nothing waits for a Back.
          const stay = () => {
            if (tap === notificationTapRef.current) {
              unreadGigRef.current = null;
              clearNoticeInFront();
            }
            reopensRef.current = reopensRef.current.filter((r) => r !== waiting);
          };
          runGuarded(() => askToLeaveLive(() => { if (go()) { done(); markNoticeInFront(); if (d.focus) askSpot(d.focus, { scope: String(d.eventId) }); } }, stay), stay, answered);
        };
        markNoticeInFront(true);
        // After it: a deleted event is named from this notification.
        const passedOver = () => { if (tap === notificationTapRef.current) clearNoticeInFront(); };
        await navigateToEvent(d.eventId, typeof d.date === 'string' ? d.date : null, passedOver, { again, ask });
      } else if (d.screen === "poll" && d.pollId) {
        // A sheet: the page on screen stays beneath it. A gig that was on its way doesn't come any more.
        closeLayersFor("sheet");
        clearNoticeInFront();
        setVotePollId(String(d.pollId));
      } else if (d.screen === "event") {
        closeLayersFor("view");
        nav.openTab("Events", { again: !!reopen });
      } else if (d.screen === "quotes") {
        if (isAdminRef.current) {
          // Already in Quotes: closing the quote stays on the list.
          const back = !!d.back && layerIn(topOf(nav.now()), "card")?.arg !== "quotes";
          closeLayersFor("card");
          setQuoteFocus(d.quoteId ?? null, undefined, back);
          // A push opens it before its notice is in the list here.
          refetchExpandedQuotes();
          // One pane: the list asked for over an open quote is a step of its own (it would stay behind it); beside it on two.
          if (!d.quoteId && quote && !nav.twoPane.current) nav.openHub("card", "quotes", { step: true });
          else setExpandedCard("quotes");
        }
        else openHome();
      } else if (d.screen === "finance") {
        if (isAdminRef.current) {
          closeLayersFor("card");
          // From a quote: Quotes and Money flow are pages of the same hub, and Back returns to that quote.
          nav.inFront(() => setExpandedCard("finance"), { again: !!reopen });
        } else openHome();
      } else if (d.screen === "notice" && d.noticeId) {
        // "We couldn't email Sam" (292): the notice holds the message ready to send.
        const stopListening = askAgainIfTyped(answered);
        const { data: row, error } = await supabase.from("notifications").select("*").eq("id", String(d.noticeId)).maybeSingle();
        stopListening();
        // Tapped or opened something else meanwhile: that stays in front.
        if (tap !== notificationTapRef.current || goes !== nav.goes.current || nav.now().stack.length !== from.stack.length || placeKey(topOf(nav.now())) !== placeKey(topOf(from))) return;
        if (row || error) {
          // Again after the read: a form may have been started meanwhile (not the one just answered, still fading out, unless it is typed in again), or Live.
          await new Promise<void>((resolve) => runGuarded(resolve, undefined, answered));
          await new Promise<void>((resolve) => askToLeaveLive(resolve));
        }
        if (row) {
          // On the Inbox, as a page of its own: a sheet closes and a page drawn over the app
          // (a lyrics correction) leaves with its section, so nothing covers the notice.
          closeLayersFor("view");
          openInboxRef.current();
          setSelectedNotification(row);
        } else if (error) {
          // Not read (no signal): the Inbox, as from the bell, where the notice waits unread.
          closeLayersFor("view");
          openInboxRef.current();
          return;
        } else openHome();
      } else if (d.screen === "invites") {
        // Home in front, everything else closed: the invite is on top of it (16, 297).
        openHome();
        openInviteNotice(d.bandId);
      } else if (d.screen === "bandMembers") {
        // One column: the list asked for over somebody's page is a step of its own (the page would cover it).
        const person = !nav.twoPane.current && hasLeftOpen(nav, "members", ["person"]);
        closeLayersFor("view");
        if (person) {
          nav.openHub("members", undefined, { step: true });
          window.dispatchEvent(new Event(MEMBERS_LIST));
        } else setShowBandMembers(true);
      } else if (d.screen === "repertoire") {
        // With a song or a setlist open there: a step of its own, and Back returns to it.
        const page = hasLeftOpen(nav, "repertoire", ["page", "set"]);
        closeLayersFor("view");
        if (page) nav.openHub("repertoire", undefined, { step: true });
        else setShowSetlistManager(true);
        // Its list, not the song or setlist left open there. One asked for: the Repertoire opens it (useSpotAsk),
        // or has it already (openSongAt): already loaded, it takes the song before this line runs.
        if (!d.focus && !d.song) window.dispatchEvent(new Event(REPERTOIRE_LIST));
      } else if (d.screen === "newGig") {
        // "Add a gig" in the quiet band reminder email (230): the new gig form.
        if (isAdminRef.current) {
          closeLayersFor("view");
          // The form opens over a tab: a page or a gig (the Inbox, Options) would cover it.
          nav.openTab(topOf(nav.now()).tab, { again: !!reopen, carries: 'newGig' });
          setEditingEventData(null);
          setCreateEventInitialDate(null);
          setCreateEventType("gig");
          setIsCreateEventOpen(true);
        } else openHome();
      } else if (d.screen === "songSuggestions") {
        // The repertoire beneath (the leading page on the open Duo / iPad),
        // the suggestion on top.
        closeLayersFor("view");
        // Not there already: it leaves with the suggestion, so one Back is enough (12-25).
        const at = nav.now();
        setShowSetlistManager(true);
        const withIt = nav.now().stack.length !== at.stack.length || placeKey(topOf(nav.now())) !== placeKey(topOf(at));
        openSongSuggestions(d.suggestionId ? { suggestionId: String(d.suggestionId), ...(withIt ? { leave: () => setShowSetlistManager(false) } : {}) } : {});
      } else if (d.screen === "deputyGigs") {
        closeLayersFor("view");
        setShowDeputyGigs(true);
        window.dispatchEvent(new CustomEvent("bw:refresh-deputy-gigs"));
      } else if (d.screen === "bandFiles") {
        // New band files (b8 12-20 #292): that band's files, no band switch.
        closeLayersFor("view");
        // The page is drawn over a tab: a gig, a chat or a hub on screen would cover it.
        nav.openTab(topOf(nav.now()).tab, { again: !!reopen, carries: 'bandFiles' });
        openBandFiles(d.bandId ? String(d.bandId) : null);
      } else if (d.screen === "plan") {
        // The plan's page of that band, or of the one on screen for whoever left it: what they pay is listed there.
        closeLayersFor("view");
        // A page or chat opened over that plan page stays beneath: Back returns to it (openSettings would replace it).
        setSettingsFront(null);
        setSettingsAsk((n) => n + 1);
        nav.openHub("settings", "plan", { again: true });
      } else if (d.screen === "plugIn") {
        // How they plug in (349): the band's input list over Riders & stage, their rows open.
        closeLayersFor("view");
        setShowRiders(true);
        setPlugInAsked(Date.now());
      } else if (d.screen === "home") {
        openHome();
        // A date on hold (178): that hold's sheet, over Home (on the Duo
        // Laptop pose Home sits under the desk). A hold that just arrived
        // shows once the list reloads.
        if (d.holdEventId) {
          setHoldSheetEventId(String(d.holdEventId));
          window.dispatchEvent(new CustomEvent(DATE_HOLDS_CHANGED));
        }
      }
      const left = nav.now().stack.length > from.stack.length;
      // A gig still loads: the page comes back also when it can't open. Nothing opened over that place: nothing to come back from.
      if (reopen && d.screen !== "poll" && (left || (d.screen === "event" && d.eventId)))
        reopensRef.current.push((waiting = { depth: from.stack.length, place: placeKey(topOf(from)), goes, left, open: reopen }));
      // A gig is read once it opens (ask, above), or its message says why it can't.
      if (d.screen === "event" && d.eventId) unreadGigRef.current = done;
      else {
        if (!todosUnread) done();
        // A poll is a sheet over the page the person was on.
        if (d.screen !== "poll") markNoticeInFront();
        // Another quote may still be on screen while this one loads; a gig beside the Repertoire has a setlist of its own.
        const scope = d.focus?.kind === "quote" && d.quoteId ? String(d.quoteId) : d.screen === "repertoire" ? "repertoire" : undefined;
        // A notice from before, with no ids: the to-dos on Home, whichever they are.
        const focus = d.focus ?? (d.screen === "home" && d.todos ? { kind: "todo" as const } : undefined);
        if (focus) askSpot(focus, scope ? { scope } : {});
      }
    };
    window.addEventListener("push-navigate", handler);
    return () => window.removeEventListener("push-navigate", handler);
  }, [navigateToEvent, closeLayersFor, markNoticeInFront, clearNoticeInFront]);
  // Its gig could not open: nothing to hold back for.
  useEffect(() => { if (eventLoadError) clearNoticeInFront(); }, [eventLoadError, clearNoticeInFront]);
  // The item of a notification is gone: one line says so, on the nearest place.
  useEffect(() => onSpotGone((line) => setSaveToast({ message: line, type: 'info' })), []);

  // A button in the quiet band reminder email (230, src/lib/emailAction.ts):
  // once the bands are known, open its step in its band, once.
  useEffect(() => {
    if (bandsLoading || !realBands?.length) return;
    const action = takePendingEmailAction();
    if (!action) return;
    // Not cancelled when the bands refresh meanwhile: the step is already taken.
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent("push-navigate", {
        detail: { screen: emailActionScreen(action.step), bandId: action.bandId ?? undefined },
      }));
    }, 300);
  }, [bandsLoading, realBands]);

  const setEvents = (updater: typeof localEvents | ((prev: typeof localEvents) => typeof localEvents)) => {
    setLocalEvents(typeof updater === "function" ? updater : () => updater);
  };

  const notificationIdMap = useMemo(() => {
    const map = new Map<number, string>();
    realNotifications?.forEach((n) => {
      const numId = uuidToNumericId(n.id);
      map.set(numId, n.id);
    });
    return map;
  }, [realNotifications]);

  const notifications = useMemo(() => {
    if (!inboxNotifications?.length) return [];
    // Identical rows show once; the one shown carries its copies (inboxDuplicates).
    return collapseInbox(inboxNotifications)
      .map((n) => {
        let uiType: "chat" | "event" | "finance" = "event";
        if (n.type.includes("quote") || n.type.includes("payment")) uiType = "finance";

        let actionType: "NAV_CHAT" | "NAV_EVENTS" | "NAV_EVENTS_CONFIRMED" | "NAV_FINANCE" = "NAV_EVENTS";
        if (uiType === "finance") actionType = "NAV_FINANCE";
        if (n.type === "event_confirmed") actionType = "NAV_EVENTS_CONFIRMED";

      const created = new Date(n.created_at);
      const diffMs = Date.now() - created.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      const diffHours = Math.floor(diffMs / 3600000);
      const diffDays = Math.floor(diffMs / 86400000);
      let timeStr = t("now");
      if (diffDays > 0) timeStr = t("{count}d ago", { count: diffDays });
      else if (diffHours > 0) timeStr = t("{count}h ago", { count: diffHours });
      else if (diffMins > 0) timeStr = t("{count}m ago", { count: diffMins });

      const chatId = (n.data as any)?.chat_id || (n.data as any)?.chatId;

      return {
        id: uuidToNumericId(n.id),
        type: uiType,
        title: n.title,
        message: n.body || "",
        time: timeStr,
        // Opened: out of the bell's number, answered or not.
        read: !isNew(n),
        actionType,
        chatId,
      };
    }) as NotificationItem[];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `locale` re-labels the relative times
  }, [inboxNotifications, locale]);

  const setNotifications = setLocalNotifications;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const selectedBand: Band = useMemo(() => {
    // PLG: Solo mode — show a personal calendar placeholder
    if (isSolo) {
      return {
        id: 0,
        name: t('My calendar'),
        role: 'MEMBER',
        initials: 'P', // "Personal"
        members: 1,
        genre: 'Solo',
        plan: 'Free',
      } as Band;
    }
    if (realBand) return toUiBand(realBand);
    // Fallback: when no real band exists yet, create a placeholder from onboarding data
    return {
      id: 0,
      name: t('My band'),
      role: 'ADMIN',
      initials: 'MB',
      members: 1,
      genre: '',
      plan: 'Free',
    } as Band;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `locale` re-labels the placeholders
  }, [realBand, isSolo, user, locale]);

  // The bands as the header, the identity hub and the switcher list them.
  const uiBands = useMemo(() => (realBands ?? []).map(toUiBand), [realBands]);

  // By id: two bands can share a name.
  const setSelectedBand = (band: Band) => {
    const match = realBands.find((rb) => uuidToNumericId(rb.id) === band.id);
    if (match) selectBand(match.id);
  };

  // Rehearsal state

  const [showBandMembers, setShowBandMembers] = useLayerFlag(nav, 'members');
  const [showSetlistManager, setShowSetlistManager] = useLayerFlag(nav, 'repertoire');
  // My songs asked for by name: the Repertoire opens on them, and on the band's again the next time.
  const [askedMine, setAskedMine] = useState(0);
  useEffect(() => {
    if (!showSetlistManager) setAskedMine(0);
  }, [showSetlistManager]);
  const openMySongs = () => runGuarded(() => {
    closeLyrics();
    closeChordEditor();
    setAskedMine((n) => n + 1);
    setShowSetlistManager(true);
  });
  // Leaving the repertoire takes its suggestions screen with it: on the iPad
  // and the open Duo it would otherwise stay in the trailing pane, over the
  // next screen.
  const wasSetlistManager = useRef(false);
  useEffect(() => {
    if (wasSetlistManager.current && !showSetlistManager) closeSongSuggestions();
    wasSetlistManager.current = showSetlistManager;
  }, [showSetlistManager]);
  // App settings: a hub whose arg is the section it opens on ("main" = its list).
  const settingsLayer = layerIn(nav.top, 'settings');
  const showSettings = !!settingsLayer;
  // Settings › Offline & live: which of the next dates are ready with no signal.
  const nearby = useMemo(() => (showSettings && user?.id ? nearbyDates(events, user.id, isAdminOfBand) : []), [showSettings, events, user?.id, isAdminOfBand]);
  const settingsInitialSection = (settingsLayer?.arg as string | undefined) ?? "main";
  // `front`: opened over a sheet or page in front (the plan from a limit
  // message, 12-20 case 17): Settings comes in front of it and its Back
  // names where it returns. `settingsAsk`: a section asked for while open (28).
  const [settingsFront, setSettingsFront] = useState<{ back: string | null } | null>(null);
  const [settingsAsk, setSettingsAsk] = useState(0);
  const openSettings = (section: string = "main", front: { back: string | null } | null = null) => {
    setSettingsFront(front);
    setSettingsAsk((n) => n + 1);
    // In front of a page (a quote's share sheet): that page stays as it was beneath (17).
    nav.openHub('settings', section, front ? { over: true } : undefined);
  };
  const closeSettings = () => nav.close('settings');
  openSettingsRef.current = openSettings;
  // In front of a page (opened over it, 17): from the model, so a page opened
  // from it and closed again leaves it in front (review L1).
  const settingsOver = nav.top.over?.id === 'settings';
  // iPhone Duo open: a month bar tapped in Analytics (leading page) shows that
  // month in the calendar on the trailing page ("YYYY-MM").
  const [calendarFocusMonth, setCalendarFocusMonth] = useState<string | null>(null);
  const [showInventory, setShowInventory] = useLayerFlag(nav, 'gear');
  const [showContracts, setShowContracts] = useLayerFlag(nav, 'contracts');
  // "Prepare contract" on an accepted quote opens Contracts with this filled in.
  const [contractPrefill, setContractPrefill] = useState<ContractPrefill | null>(null);
  // 12-20 #169: opened from a gig that has its contract: that one opens. Left any way (Back, the
  // menu), the next time starts from the list.
  const [contractForEvent, setContractForEvent] = useState<string | null>(null);
  useEffect(() => {
    if (showContracts) return;
    setContractForEvent(null);
    // A quote's client never waits for the next opening, maybe in another band.
    setContractPrefill(null);
  }, [showContracts]);
  // The calendar's search stays under a gig opened from it, and under
  // Contracts & docs opened from that gig: Back closes those first.
  const calendarCovered = !!selectedEvent || showContracts;
  // Contracts & docs opened from a gig (show readiness "No contract yet")
  // closes back to that gig (the stack), with the list's fresh copy of it:
  // its contract may exist now.
  const closeContracts = () => {
    setShowContracts(false);
    setContractPrefill(null);
    const back = layerIn(topOf(nav.now()), 'event')?.arg as EventData | undefined;
    const fresh = back?.eventId ? eventsRef.current.find((e) => e.eventId === back.eventId) : undefined;
    if (back && fresh) nav.update('event', { ...back, ...fresh, date: back.date });
  };
  // A quote notification opens that quote in Quotes, beneath a gig opened since (`at`: the last page key when asked).
  // `turn`: from a row of Home, whose button does what the same one does in Quotes.
  const [quoteFocus, setQuoteAsk] = useState<{ id: string; at: number; turn?: QuoteTurn; home?: boolean } | null>(null);
  const navNow = nav.now;
  // `home`: asked from a row of Home: closing it goes back to Home, not to the list (walk L4).
  const setQuoteFocus = useCallback((id: string | null, turn?: QuoteTurn, home?: boolean) => setQuoteAsk(id ? { id, at: navNow().seq, turn, home } : null), [navNow]);
  // Dec 20 feedback #114: the quote left in Quotes after its date was deleted.
  const [quoteLeft, setQuoteLeft] = useState<string | null>(null);
  const [showTaskTemplates, setShowTaskTemplates] = useLayerFlag(nav, 'templates');
  // 2.0: every to-do of the coming gigs, and every rider, each on its own page of the Band section.
  const [showTodos, setShowTodos] = useLayerFlag(nav, 'todos');
  const [showRiders, setShowRiders] = useLayerFlag(nav, 'riders');
  /** When a notice asked how they plug in: Riders & stage opens on it. */
  const [plugInAsked, setPlugInAsked] = useState(0);
  const [showPastEvents, setShowPastEvents] = useLayerFlag(nav, 'past');
  /** A residency's page (250), by series id. */
  const [openResidency, setOpenResidency] = useLayerValue<{ seriesId: string; bandId?: string }>(nav, 'residency', {
    same: (a, b) => a.seriesId === b.seriesId,
  });
  // Requests from other bands to this account as a deputy (086).
  const [showDeputyGigs, setShowDeputyGigs] = useLayerFlag(nav, 'deputy');
  const deputyBandCount = subs.data?.bands.length ?? 0;
  const deputyClaim = useDeputyClaim();
  const { reload: reloadSubs } = subs;
  useEffect(() => {
    if (deputyClaim.result) void reloadSubs();
  }, [deputyClaim.result, reloadSubs]);
  /** From Home: Sub gigs, on that request. */
  const openSub = (requestId: string) => runGuarded(() => {
    askSpot({ kind: 'request', id: requestId });
    setShowDeputyGigs(true);
  });
  // Just opened the app from a deputy link: show what happened.
  useEffect(() => {
    if (deputyClaim.result) {
      setShowDeputyGigs(true);
    }
  }, [deputyClaim.result]);

  const [showEditProfile, setShowEditProfile] = useLayerFlag(nav, 'profile');
  const [votePollId, setVotePollId] = useState<string | null>(null);
  // 284: the rehearsal's subs who could not be emailed: the message is ready.
  const rehearsalTellNext = useRehearsalTell();
  // Forms, sheets and pages outside the navigation that a notification opens in front of a "Tell …" sheet.
  const bandFiles = useBandFilesPage();
  const bandFilesOpen = !!bandFiles;
  const frontOfTell = isCreateEventOpen || !!votePollId || !!rsvpNotification || !!pollNotification || !!eventLoadError || !!holdInSheet || !!declinedSheet || bandFilesOpen;
  const tellAside = useWaitsBehind(nav, useRehearsalTellCount(), frontOfTell);
  const rehearsalTell = tellAside.waits ? null : rehearsalTellNext;
  // Come back after a notification: the notice on screen is about something else.
  const noNotice = useNoNoticeOverTell(tellAside.back ? null : rehearsalTell, saveToast, setSaveToast);
  const [showCreateBand, setShowCreateBand] = useState(false);
  // Closing it returns where it was opened from (the stack), Settings or a gig.
  const [showPricingModal, setShowPricingModal] = useLayerFlag(nav, 'pricing');
  const [pricingModalInitialTab, setPricingModalInitialTab] = useState<PricingModalTabType>('rates');
  // 183: what opened Pricing comes back when it closes (the balance sheet's "Set up
  // payments"): once it has left the stack, not while a gig or notice covers it.
  const pricingInStack = nav.state.stack.some((p) => [p.hub, p.over, p.under].some((l) => l?.id === 'pricing'));
  const pricingAfterClose = useAfterClose(pricingInStack);
  // From inside a page (a gig, a quote, its share sheet, Analytics): pricing in front,
  // that page as it was beneath, sheets and edits kept (review H2).
  const openPricingOver = (tab: PricingModalTabType, afterClose?: () => void) => {
    // Only back on the page that asked: a menu item leaves it too, and nothing opens over what comes next.
    const from = topOf(nav.now());
    const asker = (from.detail ?? from.hub)?.key;
    pricingAfterClose.later(afterClose && (() => {
      const top = topOf(nav.now());
      if (asker === undefined || top.detail?.key === asker || top.hub?.key === asker) afterClose();
    }));
    setPricingModalInitialTab(tab);
    nav.openHub('pricing', undefined, { over: true });
  };
  // The last band is gone (left, removed): the band screens that only render
  // with a band close, so their flags don't keep the tab bar hidden over nothing.
  useEffect(() => {
    if (!isSolo) return;
    setShowInventory(false);
    setShowContracts(false);
    setShowTaskTemplates(false);
    setShowTodos(false);
    setShowRiders(false);
    setShowPricingModal(false);
  }, [isSolo]);
  // With no band, Chat is a tab only while the account has a chat to read
  // (owner, 11-29; plan live-v2 A5). Otherwise it is never the tab in view
  // (an old chat notification could still ask for it): the calendar is.
  const chatTabShown = !isSolo || (realChats?.length ?? 0) > 0;
  useEffect(() => {
    if (!chatTabShown && !chatsLoading && activeTab === 'Chat') setActiveTab('Events');
  }, [chatTabShown, chatsLoading, activeTab]);
  const [sharingQuote, setSharingQuote] = useState<Partial<Quote> | null>(null);
  /** The new quote's "saved · Open", shown once its sending screen closes. */
  const toastAfterShareRef = useRef<ReturnType<typeof createdToast> | null>(null);
  // "Send quote" in the iPad composer: the share sheet emails the client's link by itself.
  const [sharingAutoSend, setSharingAutoSend] = useState(false);
  // Point 10: "Send the update" after an edit of a quote the client already has.
  const [sharingKind, setSharingKind] = useState<QuoteMessageKind>('sent');
  // First-run guided tour (GuidedTour), one per role: admins and members once
  // their band has loaded, so the role is known; an account with no band
  // (solo) at once. Deputies get theirs on DeputyHome. Resumed if left halfway.
  const [showAdminTour, setShowAdminTour] = useState(false);
  const tourRole = tourRoleFor({ hasBand: !!realBand?.id, isAdmin });
  // The tour on screen: the account's own, or the one Settings asked for (a
  // deputy with no band gets the deputy tour, over Deputy gigs).
  const [tourShown, setTourShown] = useState<TourRole | null>(null);
  const tourReady = !!realBand?.id || isSolo;
  // Asked for in Settings: opened by the person. By itself it waits its turn (lib/autoOpen).
  const [tourAsked, setTourAsked] = useState(false);
  const tourTurn = useAutoTurn('tour', 'tour', showAdminTour && !tourAsked, { gate: activeTab === 'Home' && onHomeNow });
  const tourUp = showAdminTour && (tourAsked || tourTurn);
  // From Home only: not over the place somebody went to first, or a notification opened.
  const tourFromHome = tourReady && activeTab === 'Home';
  const justLeft = !!left;
  useEffect(() => {
    if (tourFromHome && tourAutoStart(tourRole, { left: justLeft, createdAt: user?.created_at })) {
      setTourShown(tourRole);
      setShowAdminTour(true);
    }
  }, [tourFromHome, tourRole, justLeft, user?.created_at]);
  // Settings › Show the tour again: Settings closes and the tour resumes (or,
  // seen to the end, starts over) on the main screen, where its controls are.
  useEffect(() => {
    const onStart = (e: globalThis.Event) => {
      const role = (e as CustomEvent<StartTourDetail>).detail?.role ?? tourRole;
      resumeTour(role);
      setTourShown(role);
      setTourAsked(true);
      spendAutoTurn();
      // The tab beneath, with Settings and everything else closed.
      setActiveTab(activeTabRef.current);
      // The deputy tour points at Deputy gigs: open it under the tour.
      if (role === 'deputy') setShowDeputyGigs(true);
      setIsControlDeckOpen(false);
      setIsPlusMenuOpen(false);
      // After Settings has slid away, so the first step finds its control.
      timer = window.setTimeout(() => setShowAdminTour(true), 400);
    };
    let timer = 0;
    window.addEventListener(START_TOUR_EVENT, onStart);
    return () => {
      window.removeEventListener(START_TOUR_EVENT, onStart);
      window.clearTimeout(timer);
    };
  }, [tourRole]);
  // What's new (Part N, src/lib/whatsNew.ts): an account from before this
  // release gets a few cards once, after the band has loaded and with no
  // other layer or the tour on screen. A new account gets the tour instead.
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  // Never in the session that showed the tour, or put it off (L2): one thing that isn't a question.
  const whatsNewTurn = useAutoTurn('whatsnew', 'whatsnew', whatsNewOpen && !showAdminTour, { gate: onHomeNow });
  const whatsNewUp = whatsNewOpen && !showAdminTour && whatsNewTurn;
  // The money card waits for the urgent pop-up, the RSVP and poll sheets, the
  // tour, What's new, any other layer and typing: one layer at a time.
  const moneyTurn = useAutoTurn('money', 'question', financePending.length > 0, { gate: onHomeNow });
  const showFinanceAttention =
    moneyTurn && financePending.length > 0 && !urgentUp && !rsvpNotification && !pollNotification && !tourUp && !whatsNewUp && !layerOpen && !typing;
  // Cards of flagged features (the new Live) only where the band has the flag.
  const whatsNewLiveV2 = useLiveV2(realBand?.id);
  const whatsNewScores = useBandFlag(realBand?.id, 'digital_scores');
  const whatsNewCtx = useMemo(
    () => ({ hasBand: !!realBand?.id, flags: { live_v2: whatsNewLiveV2, digital_scores: whatsNewScores, my_songs: mySongs }, ...demoWhatsNew(isDemoMode) }),
    [realBand?.id, whatsNewLiveV2, whatsNewScores, mySongs],
  );
  useEffect(() => {
    if (whatsNewOpen || showAdminTour || layerOpen || siteSetlistFirst.waits || showFinanceAttention || !tourReady) return;
    if (shouldShowCards({ userId: user?.id, createdAt: user?.created_at, ...whatsNewCtx, tourRunning: showAdminTour, demo: isDemoMode })) {
      setWhatsNewOpen(true);
    }
  }, [whatsNewOpen, showAdminTour, layerOpen, siteSetlistFirst.waits, showFinanceAttention, tourReady, user?.id, user?.created_at, whatsNewCtx]);
  const closeWhatsNew = useCallback(() => {
    if (user?.id) markCardsSeen(user.id);
    setWhatsNewOpen(false);
  }, [user?.id]);
  const runTourAction = (kind: TourActionKind) => {
    if (kind === 'create-gig') handleCreateEvent('gig');
    else if (kind === 'personal-gig') handleCreateEvent('personal');
    else if (kind === 'answer-request') focusFirstRequest();
    else if (kind === 'my-gigs') openCalendarFiltered('GIGS');
  };

  // Usage analytics (src/lib/appAnalytics.ts), Android and iOS only: asked
  // once, after the first-run tour and the popups that need an answer, never
  // over them, nor over an open sheet, modal or Stage mode (one layer at a time).
  // Closed without an answer, it is not asked again in this run (useAnalyticsAsk).
  const askBlocked = analyticsAskBlocked({ tour: tourUp, urgent: urgentUp || showFinanceAttention, rsvp: !!rsvpNotification, poll: !!pollNotification, layer: layerOpen });
  const analyticsTurn = useAutoTurn('analytics', 'permission', analyticsAsk.due, { gate: onHomeNow });
  const askAnalyticsOpen = useAnalyticsAskOpen(analyticsAsk, askBlocked || !analyticsTurn);
  // E-12: the app lock question comes after the analytics one, never with it.
  const appLockAsk = useAppLockAsk();
  const appLockTurn = useAutoTurn('app-lock', 'permission', appLockAsk.due, { gate: onHomeNow });
  const askAppLockOpen = useAppLockAskOpen(appLockAsk, askBlocked || !appLockTurn);
  // The store's review card, the day after a gig or a rehearsal: the last in line (lib/reviewAsk).
  useReviewAsk({
    userId: user?.id,
    accountCreatedAt: user?.created_at,
    events,
    ready: tourReady && !bandsLoading && lineupsRead.ids.size > 0 && !lineupsRead.failed,
    onHome: activeTab === 'Home' && onHomeNow,
    blocked: askBlocked || !!urgentNotification || !!launchAsk || showAdminTour || whatsNewOpen || financePending.length > 0 || analyticsAsk.due || appLockAsk.due || siteSetlistFirst.waits,
  });

  // The invite and join cards: not over a page. Beside Home's next gig they still show (297), never beside a chat.
  const cardsHidden = !!nav.top.hub || (!!nav.top.detail && (!twoPane || nav.top.detail.id === 'chat')) || isCreateEventOpen;

  // The screen in view, by name only (no ids or names), for usage analytics.
  const analyticsOverlay: ScreenOverlay | null = showSettings ? 'settings'
    : showPricingModal ? 'pricing'
    : showEditProfile ? 'profile'
    : showCreateBand ? 'createBand'
    : showAnalytics ? 'analytics'
    : showInventory ? 'inventory'
    : showContracts ? 'contracts'
    : showSetlistManager ? 'setlists'
    : showBandMembers ? 'members'
    : showTaskTemplates ? 'taskTemplates'
    : showTodos ? 'todos'
    : showRiders ? 'riders'
    : showPastEvents ? 'pastGigs'
    : showDeputyGigs ? 'deputyGigs'
    : null;
  const analyticsScreen = screenNameFor({
    tab: activeTab,
    overlay: analyticsOverlay,
    gigOpen: !!selectedEvent,
    chatOpen: !!selectedChat,
  });
  useEffect(() => {
    trackScreen(analyticsScreen);
  }, [analyticsScreen]);

  // Creating a band: the server decides whether the account may run another
  // Free band (paid plans 161, bands_as_admin). When the plans the app knows
  // already say no, the prompt comes first, not after the whole form (E-9).
  const handleRequestCreateBand = useCallback(() => {
    void freeBandLimitHit(realBands ?? []).then((hit) => {
      if (hit) showPlanLimit(hit);
      else setShowCreateBand(true);
    });
  }, [realBands]);
  useEffect(() => {
    window.addEventListener(CREATE_BAND_EVENT, handleRequestCreateBand);
    return () => window.removeEventListener(CREATE_BAND_EVENT, handleRequestCreateBand);
  }, [handleRequestCreateBand]);

  const [entityCounts, setEntityCounts] = useState<AssetCounts>({ templates: 0, documents: 0, inventory: 0, repertoire: 0, status: EMPTY_ASSET_STATUS });

  const [selectedNotification, setSelectedNotification] = useLayerValue<{
    id: string; type: string; title: string; body?: string;
    data?: Record<string, unknown>; band_id?: string; created_at: string; read: boolean; read_at?: string | null;
  }>(nav, 'notification', { same: (a, b) => a.id === b.id });

  const [selectedNotifications, setSelectedNotifications] = useState<Array<{
    id: string; type: string; title: string; body?: string;
    data?: Record<string, unknown>; band_id?: string; created_at: string; read: boolean; read_at?: string | null;
  }>>([]);

  // The inbox stays open while empty (after Clear or the last swipe), so it
  // can show "No notifications yet" instead of not opening at all.
  const [inboxOpen, setInboxOpen] = useLayerFlag(nav, 'inbox');
  // A page opened from it (Repertoire for a lyrics correction) is a place of its
  // own in front: the Inbox waits beneath with its list kept (18), so it is not
  // on screen, and the Duo's menu and the bell's count show as on any page.
  const inboxInStack = nav.state.stack.some((p) => p.hub?.id === 'inbox');
  // One notice opened by its push (292) shows wherever it was tapped, over a page opened from the Inbox too.
  const isNotificationsOpen = inboxOpen || nav.top.detail?.id === 'notification'
    || (!inboxInStack && (!!selectedNotification || selectedNotifications.length > 0));
  // A gig or chat opened from the Inbox: the page in front, the Inbox behind it.
  const inboxPageInFront = inboxOpen && !!nav.top.detail && nav.top.detail.id !== 'notification';
  // Case 298 (Dec 20 feedback): answers kept on this phone, by event: the inbox shows them as
  // sending, not as still to answer (read again whenever the queue changes).
  const [waitingInviteAnswers, setWaitingInviteAnswers] = useState<Record<string, 'confirmed' | 'declined'>>({});
  useEffect(() => {
    if (!isNotificationsOpen) return;
    let alive = true;
    const off = subscribeToSyncQueue(() => {
      void pendingRsvps().catch(() => [] as QueuedRsvp[]).then((waiting) => {
        if (!alive) return;
        const next: Record<string, 'confirmed' | 'declined'> = {};
        // One being sent now is kept until its reply: it is not waiting for signal.
        for (const r of waiting) if (!isAnswerSending(r.requestId) && (r.status === 'confirmed' || r.status === 'declined')) next[r.eventId] = r.status;
        setWaitingInviteAnswers(next);
      });
    });
    return () => {
      alive = false;
      off();
    };
  }, [isNotificationsOpen]);
  // The open inbox shows a snapshot: what the admin rule hides (an admin role
  // handed over while it is open, Codex rev 2 #5) and, kill switch live_pack
  // off, its prompts leave it too. The same strict role (r3 #4).
  const readerSelectedNotifications = useMemo(
    () => selectedNotifications.filter((n) => shownToReader(n, isAdminOfNoticeBand)),
    [selectedNotifications, isAdminOfNoticeBand],
  );
  const readerSelectedNotification = useMemo(
    () => (selectedNotification && shownToReader(selectedNotification, isAdminOfNoticeBand) ? [selectedNotification] : NO_NOTIFICATIONS),
    [selectedNotification, isAdminOfNoticeBand],
  );
  const shownSelectedNotifications = useSwitchedOffHidden(readerSelectedNotifications).filter((n) => !clearedNoticeIds.has(n.id));
  const shownSelectedNotification = useSwitchedOffHidden(readerSelectedNotification)[0] ?? null;

  // What the inbox shows now (the open snapshot too): each item with its hidden copies.
  const inboxShownRef = useRef<InboxRow[]>([]);
  inboxShownRef.current = [...collapseInbox(inboxNotifications || []), ...selectedNotifications];
  /** Walk 3-T T2: "You left" and "Removed from" were only to be read: once seen they go, with no Undo to offer. */
  const dropSeenNotices = useCallback((ids: string[]) => {
    const unique = rowIds(inboxShownRef.current, ids);
    setClearedNoticeIds((gone) => new Set([...gone, ...unique]));
    // Not deleted (no signal): it is here again the next time.
    void Promise.all(unique.map((nid) => deleteNotificationService(nid)));
  }, []);
  /**
   * Takes notifications off the list, with the copies each one hides. 2.0: deleted for good (this
   * list, the badge, other devices) once the 10 s of Undo are over (lib/deferredDelete); not
   * deleted, they come back and the message says so.
   */
  const removeNotifications = useCallback((ids: string[]) => {
    const unique = rowIds(inboxShownRef.current, ids);
    if (unique.length === 0) return;
    const restore = () => setClearedNoticeIds((gone) => new Set([...gone].filter((id) => !unique.includes(id))));
    setClearedNoticeIds((gone) => new Set([...gone, ...unique]));
    const message = ids.length > 1 ? t('{count} cleared.', { count: ids.length }) : t('Notification deleted');
    const label = ids.length > 1 ? t('Notifications') : inboxShownRef.current.find((n) => n.id === ids[0])?.title || t('Notifications');
    scheduleDelete({
      key: `notices:${unique.join(',')}`,
      label,
      message,
      run: async () => {
        const results = await Promise.all(unique.map((nid) => deleteNotificationService(nid)));
        const failed = results.find((r) => r.error);
        if (!failed) {
          setRealNotifications((list) => withoutRows(list, unique));
          setSelectedNotifications((list) => list.filter((n) => !unique.includes(n.id)));
        }
        refetchNotifications?.();
        return { error: failed?.error ? errorFrom(failed.error) : null };
      },
      keep: { kind: 'delete', key: `notices:${unique[0]}`, what: 'notices', ids: unique, title: label },
      restore,
    });
  }, [refetchNotifications, setRealNotifications]);
  /**
   * Rows opened or done with (list, open inbox, bell, app icon), with the copies each one hides, at
   * once. Nothing is deleted. Saved after it, and again later if that fails (src/lib/inboxSeen.ts).
   */
  const markRows = useCallback((ids: string[], how: Seen) => {
    const unique = rowIds(inboxShownRef.current, ids);
    if (unique.length === 0) return;
    const set = new Set(unique);
    // A hidden copy goes by its own row where the list has it (it may be opened already).
    const known = new Map([
      ...inboxShownRef.current.flatMap((n) => [n.id, ...(n.duplicate_ids ?? [])].map((id) => [id, n] as const)),
      ...(inboxNotificationsRef.current ?? []).map((n) => [n.id, n as InboxRow] as const),
    ]);
    const at = new Date().toISOString();
    const howOf = (n: InboxRow): Seen => (how === 'looked' ? lookedAs(n) : how);
    const seen = <T extends InboxRow>(n: T): T => (set.has(n.id) ? seenAs(n, howOf(n), at) : n);
    // Seen in the list only: what the app asks by itself on opening still asks.
    if (how !== 'looked') {
      for (const id of unique) openedThisVisit.current.add(id);
      setUrgentNotification((n) => (n && set.has(n.id) ? null : n));
    }
    setRealNotifications((list) => (list || []).map(seen));
    setSelectedNotifications((list) => (list.some((n) => seen(n) !== n) ? list.map(seen) : list));
    setSelectedNotification((n) => (n ? seen(n) : n));
    const rows = unique.map((id) => { const n = known.get(id); return n ? { id, asks: asksAnswer(n), how: howOf(n), held: heldAt(n) } : { id }; });
    // Noted before anything is waited for: a list on its way, or the app closed now, loses nothing.
    if (user?.id && isDeviceAccount(user.id)) noteSeen(user.id, rows, how, at);
    markSeen(rows, how).then(() => refetchNotifications?.());
  }, [isNative, user?.id, refetchNotifications, setRealNotifications, setSelectedNotification]);
  const markRowsRead = useCallback((ids: string[]) => markRows(ids, 'done'), [markRows]);
  const markRowsOpened = useCallback((ids: string[]) => markRows(ids, 'opened'), [markRows]);
  const markRowsLooked = useCallback((ids: string[]) => markRows(ids, 'looked'), [markRows]);
  markRowsReadRef.current = markRowsRead;
  markRowsOpenedRef.current = markRowsOpened;
  /**
   * A poll was read: its notifications with nothing left to answer (voted, locked in, gone) are done
   * with, those of a poll voted on from Home too (Codex audit 12-17 #9).
   */
  const settlePollNotices = (pollId: string, poll: RehearsalPoll | null) =>
    markRowsRead(settledPollNoticeIds([...(realNotifications ?? []), ...(pollNotification ? [pollNotification] : [])], pollId, poll, user?.id));

  const inboxNotificationsRef = useRef(inboxNotifications);
  inboxNotificationsRef.current = inboxNotifications;
  // Set below, once the Inbox's list helpers exist (closeFrontsRef runs it).
  const keepInboxListRef = useRef<() => void>(() => {});
  const openInbox = useCallback((again: boolean) => {
    // Identical rows show once, carrying the copies Delete and Clear all remove with them.
    const nonChatNotifs = collapseInbox(inboxNotifications || []);
    setSelectedNotifications(nonChatNotifs);
    // In front, also when it already waits beneath a page opened from it (Back returns to that page).
    nav.openHub('inbox', undefined, { again });
    // After it: a notice kept beside the gig on screen would close with that gig.
    setSelectedNotification(null);
    // Opening the bell writes nothing. What was on screen is no longer new once one leaves the
    // list (Dec 27, useSeenRows; UX audit B-16 left it new); an item is read once opened or acted
    // on; unanswered invites and polls leave the number and stay under "Needs your answer".
  }, [inboxNotifications]);
  const handleOpenNotifications = useCallback(() => openInbox(!nav.twoPane.current), [openInbox]);
  // A notice's push: always a step of its own, also on two columns (the gig opened over an earlier notice stays beneath).
  openInboxRef.current = () => openInbox(true);

  // Computed values
  const notificationGroups = useMemo(() => {
    const unread = notifications.filter((n) => !n.read);
    const groups: { [key: string]: typeof unread } = {};
    unread.forEach((n) => { if (!groups[n.type]) groups[n.type] = []; groups[n.type].push(n); });
    return Object.entries(groups).map(([type, items]) => ({ type, items }));
  }, [notifications]);

  const convertedChats = useMemo(() => {
    if (!realChats?.length) return [];
    return realChats.map((chat) => {
      let type: "direct" | "band" | "event" = "direct";
      if (chat.type === "band") type = "band";
      if (chat.type === "event") type = "event";
      if (chat.type === "group") type = "band";

      // The chat's own band; never label a chat with the active band.
      const chatBand = chat.band_id ? realBands.find((b) => b.id === chat.band_id) : undefined;
      const currentBandName = chatBand?.name;
      const currentBandLogo = chatBand?.logo_url;

      const others = chat.participants.filter((p) => p.user_id !== user?.id);
      let displayName = "";
      let avatarUrl: string | undefined = undefined;
      if (type === "direct") {
        // Always the other person's name, never a generic "Direct Chat"; a
        // former member when they deleted their account (#282).
        displayName = directChatName({
          others: others as { profile?: any }[], storedName: chat.name, fallback: t("Member"), former: t("Former member"),
          me: user?.id, otherIds: [(chat as any).created_by, chat.last_message?.sender_id],
        });
        const otherWithAvatar = others.find((p) => (p as any).profile?.avatar_url);
        avatarUrl = (otherWithAvatar as any)?.profile?.avatar_url || undefined;
      } else if (type === "band") {
        displayName = currentBandName || (chat.name && chat.name !== "New Chat" ? chat.name : t("Band Chat"));
        avatarUrl = currentBandLogo || (chat as any).logo_url || (chat as any).avatar_url || undefined;
      } else if (type === "event") {
        displayName = (chat.name && chat.name !== "New Chat") ? chat.name : t("Event Chat");
      }
      if (!displayName || displayName === "New Chat") {
        displayName = t("Chat");
      }
      const initials = displayName
        .split(" ")
        .filter(Boolean)
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase() || "C";

      const lastTime = chat.last_message?.created_at ? new Date(chat.last_message.created_at) : new Date(chat.created_at);
      const timeStr = chatListTime(lastTime);

      const bandName = currentBandName || "";
      let subtitle = "";
      if (type === "direct") subtitle = bandName;
      else if (type === "event") {
        const ed = chat.event_id ? "Event" : "";
        subtitle = bandName ? `${bandName}${ed ? " · " + ed : ""}` : ed;
      }

      let senderName = "";
      if ((type === "band" || type === "event") && chat.last_message?.sender) {
        senderName = chat.last_message.sender.id !== user?.id ? personFirstName(chat.last_message.sender, t("Someone")) : t("You");
      }

      // A message deleted for everyone reads "Message deleted" (B-2), never its old text.
      const lastText = chat.last_message?.deleted ? t("Message deleted") : chat.last_message?.content;
      let lastMessageDisplay = lastText || t("No messages yet");
      if (senderName && lastText) lastMessageDisplay = `${senderName}: ${lastText}`;

      // Event chats: the event's kind and day colour the tile (a rehearsal
      // showed as a gig; past events are desaturated, P6).
      const look = type === "event" ? chatEventLook(chat.event) : null;
      let eventDateStr = "";
      let eventMonthStr = "";
      const shownDay = look?.date ? parseLocalDate(look.date) : type === "event" && chat.created_at ? new Date(chat.created_at) : null;
      if (shownDay && !Number.isNaN(shownDay.getTime())) {
        eventDateStr = shownDay.getDate().toString();
        eventMonthStr = dateName(shownDay, { month: 'short' }).toUpperCase();
      }

      // Presence is the source of truth once it has synced (our own id is in
      // the set); until then, someone who read a chat in the last minute counts.
      const presenceReady = !!user?.id && onlineUserIds.has(user.id);
      const isOnline = others.some((p) => {
        if (onlineUserIds.has(p.user_id)) return true;
        if (!presenceReady && p.last_read_at) {
          const diff = Date.now() - new Date(p.last_read_at).getTime();
          return diff < 60 * 1000;
        }
        return false;
      });

      const isLastMessageMine = chat.last_message ? chat.last_message.sender_id === user?.id : false;
      const lastMessageStatus = isLastMessageMine && chat.last_message?.created_at
        ? receiptFor(chat.last_message.created_at, others)
        : undefined;
      const isLastMessageRead = lastMessageStatus === "read";

      return {
        id: uuidToNumericId(chat.id),
        uuid: chat.id,
        type,
        name: displayName,
        initials,
        avatarUrl,
        lastMessage: lastMessageDisplay,
        time: timeStr,
        unread: chat.unread_count,
        status: chat.unread_count > 0 ? "received" : "read",
        members: chat.participants.length,
        subtitle,
        senderName,
        bandName,
        bandLabel: realBands.length > 1 && type !== "band" && bandName ? bandName : undefined,
        date: eventDateStr,
        month: eventMonthStr,
        eventType: look?.kind,
        eventId: chat.event_id ?? undefined,
        eventDate: look?.date,
        eventPast: look?.past,
        lastMessageAt: lastTime,
        isOnline,
        isLastMessageMine,
        isLastMessageRead,
        lastMessageStatus,
      };
    }) as ChatItem[];
  }, [realChats, realBand?.name, realBand?.logo_url, realBands, user?.id, onlineUserIds, locale]);
  const convertedChatsRef = useRef(convertedChats);
  convertedChatsRef.current = convertedChats;

  // B-1: every band's chat is in the list, even before anyone opened it.
  // Only once the server has said which I took off my list (none offline); it stays while the list is read again.
  const bandRows = useMemo(
    () => (!removedBands || chatsError || isSolo ? [] : bandChatRows(realBands || [], realChats || [], t, removedBands)),
    [removedBands, chatsError, isSolo, realBands, realChats, locale],
  );

  const filteredChats = useMemo(() => {
    return [...convertedChats, ...bandRows]
      .filter((c) => {
        const mt = chatFilter === "all" || c.type === chatFilter;
        const q = chatSearch.trim().toLowerCase();
        const ms = !q || c.name.toLowerCase().includes(q) || c.lastMessage.toLowerCase().includes(q) || (c.subtitle?.toLowerCase().includes(q) ?? false);
        return mt && ms;
      })
      .sort((a, b) => {
        if (a.unread > 0 && b.unread === 0) return -1;
        if (a.unread === 0 && b.unread > 0) return 1;
        return (b.lastMessageAt?.getTime() || 0) - (a.lastMessageAt?.getTime() || 0);
      });
  }, [convertedChats, bandRows, chatFilter, chatSearch]);

  // "Start a conversation" (ChatStart): which ways have somebody, and whether there is any chat at all.
  const noChats = !chatsLoading && !chatsError && !!removedBands && convertedChats.length + bandRows.length === 0;
  const chatResting = !nav.top.hub && !nav.top.detail && !nav.top.over;
  const chatWays = useMemo(() => {
    const today = todayLocal();
    return {
      direct: !!realBands?.some((b) => b.members?.some((m) => m.user_id !== user?.id && (isAdminOfNoticeBand(b.id) || m.role === 'admin'))),
      band: realBands?.length ? (realBands.length === 1 || !realBand?.name ? realBands[0].name : realBand.name) : null,
      event: searchableEvents.some((e) => !!e.band_id && !e.cancelled && String(e.date ?? '').slice(0, 10) >= today),
    };
  }, [realBands, realBand?.name, user?.id, isAdminOfNoticeBand, searchableEvents]);

  /** A band chat row with no chat yet (B-1): open the band's chat, made on the way. */
  const openBandChat = useCallback(async (c: ChatItem) => {
    if (!c.openBandId) return;
    const { data: chat, error } = await createChatService({ type: 'band', name: c.name, band_id: c.openBandId, participant_ids: [] });
    if (error || !chat) {
      setSaveToast({ message: chatErrorMessage(error, t('Could not open the band chat.')), type: 'error' });
      return;
    }
    refetchChats?.();
    setSelectedChat({ ...c, id: uuidToNumericId(chat.id), uuid: chat.id, openBandId: undefined, unread: 0 });
  }, [refetchChats, t]);

  const chatUnreadCounts = useMemo(() => {
    const counts = { all: 0, direct: 0, band: 0, event: 0 };
    convertedChats.forEach((c) => {
      if (c.unread > 0) {
        counts.all += c.unread;
        if (c.type === "direct" || c.type === "band" || c.type === "event") {
          counts[c.type] += c.unread;
        }
      }
    });
    return counts;
  }, [convertedChats]);
  // Whose admin I am decides which notices show: not before the bands are here.
  const bandsHere = !bandsLoading && !(bandsError && !realBands?.length);
  useLeaveNotices(events, user?.id, !eventsLoading && !eventsError && !lineupsRead.failed && (lineupsRead.ids.size > 0 || !masterEventsList?.length));
  useAppIconNumber({
    userId: user?.id,
    bell: notifications,
    unreadMessages: chatUnreadCounts.all,
    shown: {
      bell: inboxNotifications ?? [],
      bellAt: bandsHere ? notificationsReadAt() : 0,
      chats: convertedChats.map((c) => ({ id: c.uuid ?? '', unread: c.unread })),
      chatsAt: chatsReadAt(),
    },
    known: bandsHere && (notificationsReadAt() > 0 || notificationsSavedAt !== null) && (chatsReadAt() > 0 || !!realChats?.length),
    lists: [realNotifications, realChats, realBands, bandsLoading],
    askAgain: () => { void refetchNotifications?.(true); void refetchChats?.(); },
  });

  // ═══ GROUPED EVENTS (client-side, derived from visuallyFilteredEvents) ═══
  const groupedEvents = useMemo(() => {
    const groups: { [key: string]: EventItem[] } = {};
    visuallyFilteredEvents.forEach((e) => { const d = e.date || ''; if (!groups[d]) groups[d] = []; groups[d].push(e); });
    return Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0]));
  }, [visuallyFilteredEvents]);

  const upcomingRehearsals = useMemo(() => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const rehearsals: EventItem[] = [];

    events.forEach((e) => {
      if (e.status !== "REHEARSAL") return;
      if (realBand?.id && e.band_id && e.band_id !== realBand.id) return;
      const normDate = (e.date || '').includes('T') ? e.date.split('T')[0] : (e.date || '');

      // Until it ends (85): one that runs past midnight stays.
      if ((!normDate || normDate >= todayStr || stillOn(e, now)) && !isSkippedOccurrence(e, normDate)) {
        rehearsals.push(e);
      }

      if (e.is_recurring && e.recurrence_rule && normDate) {
        const rule = e.recurrence_rule;
        const freq = (rule.freq || rule.frequency || '').toLowerCase();
        if (freq) {
          const until = rule.until ? new Date(rule.until) : new Date(now.getFullYear(), now.getMonth() + 4, 0);
          const maxCount = rule.count || 24;
          repeatDates(normDate, rule, until, maxCount, earliestOn(now)).forEach((cursor) => {
            const occDate = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
            if ((occDate >= todayStr || stillOn({ ...e, event_date: occDate, date: occDate }, now)) && occDate !== normDate && !isSkippedOccurrence(e, occDate)) {
              rehearsals.push({
                ...e,
                // Keyed by the date, not its place in the list: deleting one
                // date leaves the ids of the later ones as they were (Claude
                // review #285 r8).
                id: uuidToNumericId(`${e.eventId ?? e.id}-occ-${occDate}`),
                eventId: e.eventId,
                occurrence_of: e.eventId ?? e.id,
                date: occDate,
              });
            }
          });
        }
      }
    });

    // For members: only include rehearsals where current user is added by admin and hasn't declined
    let result = rehearsals;
    if (user?.id) {
      result = result.filter(e => {
        if (!e.eventId) return true;
        const members = eventMembersMap[e.eventId] || [];
        const myMembership = members.find(m => m.userId === user.id);
        if (!isAdminOfBand(e.band_id)) {
          return !!myMembership && myMembership.status !== 'declined';
        }
        return !myMembership || myMembership.status !== 'declined';
      });
    }

    // The same rehearsal date once; two rehearsals alike in title, day and time are two (89).
    const uniqueRehearsals: EventItem[] = onePerEvent(result);

    return uniqueRehearsals.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  }, [events, eventMembersMap, user?.id, realBand?.id, isAdminOfBand]);

  // UX audit 12-15 E-4: a member who hits a plan limit is told who the admin is and can message them.
  const planLimitAdmin = useMemo(() => {
    const a = (realBand?.members || []).find((m: any) => m.role === 'admin' && m.user_id && m.user_id !== user?.id && m.is_active !== false);
    return a ? { userId: String(a.user_id), name: personName(a.profile) } : null;
  }, [realBand?.members, user?.id]);
  // The notices about a gig I was taken off go, all of them (12-20 case 31).
  const [removingNotice, setRemovingNotice] = useState(false);
  const removeEventNotices = async (eventDbId: string) => {
    if (!user?.id || removingNotice) return;
    setRemovingNotice(true);
    try {
      const { data: notes, error } = await supabase
        .from('notifications')
        .select('id')
        .eq('user_id', user.id)
        .filter('data->>event_id', 'eq', eventDbId);
      const results = error ? [] : await Promise.all((notes || []).map((n: { id: string }) => deleteNotificationService(n.id)));
      if (error || results.some((r) => r.error)) {
        setSaveToast({ message: t('Could not remove the notice. Try again.'), type: 'error' });
        return;
      }
      setEventLoadError(null);
      setSaveToast({ message: t('Notice removed'), type: 'success' });
      refetchNotifications?.();
    } finally {
      setRemovingNotice(false);
    }
  };
  const messageBandAdmin = async (userId: string) => {
    const { data, error } = await createChatService({ type: 'direct', participant_ids: [userId] });
    if (error || !data) {
      setSaveToast({ message: chatErrorMessage(error, t('Could not open the chat. Try again.')), type: 'error' });
      return;
    }
    window.dispatchEvent(new CustomEvent('push-navigate', { detail: { screen: 'chat', chatId: data.id } }));
  };
  const memoizedBandMembers = useMemo(() => {
    if (!realBand?.members) return [];
    return realBand.members.map((m) => ({
      id: m.id,
      user_id: m.user_id,
      name: personName(m.profile),
      role: m.role || m.instrument || "Member",
      fee: String(m.default_fee || 0),
      initials: personInitials(m.profile, "M"),
      instrument: m.instrument || null,
    }));
  }, [realBand?.members]);

  // Effects
  useBodyScrollLock([!!expandedCard, isIdentityOpen, isControlDeckOpen]);

  // Back online: what was read without signal is counted again, wherever the person is. Not as it goes:
  // what was known stays said as it was.
  const countsOnline = useOnline();
  const [cameBack, setCameBack] = useState(0);
  useEffect(() => (countsOnline ? undefined : () => setCameBack((n) => n + 1)), [countsOnline]);
  // The last true numbers, for the menu with no signal ("0 songs" there was never counted).
  useEffect(() => {
    if (entityCounts.bandId && !entityCounts.unread?.length && !entityCounts.stale?.length) void keepCopy('menu-counts', entityCounts.bandId, entityCounts);
  }, [entityCounts]);
  useEffect(() => {
    if (!realBand?.id) return;
    const bandId = realBand.id;
    const isBandAdmin = isAdminOfBand(bandId);
    const today = todayLocal();
    let alive = true;
    const fetchCounts = async () => {
      // null: the read failed.
      const count = (q: PromiseLike<{ count: number | null }>) => Promise.resolve(q).then((r) => r.count ?? null, () => null);
      const [inventory, documents, templates, repertoire, songsReady, songsLearning, gear, contractRows, taskRows] = await Promise.all([
        count(supabase.from('inventory').select('id', { count: 'exact', head: true }).eq('band_id', bandId)),
        count(supabase.from('contracts').select('id', { count: 'exact', head: true }).eq('band_id', bandId)),
        count(supabase.from('task_templates').select('id', { count: 'exact', head: true }).eq('band_id', bandId)),
        // Archived songs (catalogue clean-up) are not part of the repertoire.
        readSongCount(bandId),
        readSongCount(bandId, 'ready'),
        readSongCount(bandId, 'learning'),
        supabase.from('inventory').select('status').eq('band_id', bandId).in('status', ['maintenance', 'lost']),
        // Contracts are admin-only (migration 075): members don't ask.
        isBandAdmin
          ? supabase.from('contracts').select('type, status, expires_at, event_date, band_id').eq('band_id', bandId).in('status', ['draft', 'sent', 'viewed'])
          : Promise.resolve({ data: [] as { type?: string | null; status: string; expires_at: string | null; event_date: string | null }[] }),
        // Open tasks due by next week, with their event to keep this band's upcoming gigs only.
        supabase
          .from('rehearsal_tasks')
          .select(`due_date, events!inner(${NIGHT_COLUMNS})`)
          .eq('is_completed', false)
          .not('due_date', 'is', null)
          .lte('due_date', addDaysLocal(today, 7)),
      ]);
      const failed = (r: unknown) => !!(r as { error?: unknown }).error;
      const gearRows = (gear.data || []) as { status: string }[];
      const contracts = ((contractRows as { data?: unknown }).data || []) as Pick<Contract, 'type' | 'status' | 'expires_at' | 'event_date' | 'band_id'>[];
      const tasks = ((taskRows.data || []) as unknown as { due_date: string | null; events: (NightRow & { band_id: string }) | (NightRow & { band_id: string })[] | null }[])
        .map((r) => ({ due_date: r.due_date, ev: Array.isArray(r.events) ? r.events[0] : r.events }))
        .filter((r) => r.ev?.band_id === bandId)
        .map((r) => ({ ...(r.ev as NightRow), due_date: r.due_date }));
      const { due, overdue } = countDueTasks(tasks, today);
      const songsRead = repertoire === null || songsReady === null || songsLearning === null ? null : { all: repertoire, ready: songsReady, learning: songsLearning };
      // No signal: the songs kept on this phone, the ones Repertoire opens with.
      const songs = songsRead ?? (await keptSongCounts(user?.id, bandId));
      const notRead = songs === null || [inventory, documents, templates].includes(null) || [gear, contractRows, taskRows].some(failed);
      const kept = notRead ? await readCopy<AssetCounts>('menu-counts', bandId) : null;
      if (!alive) return; // another band is open by now
      setEntityCounts((prev) => mergeAssetCounts(kept && (prev.bandId !== bandId || prev.unread?.length) ? kept.value : prev, bandId, {
        REPERTOIRE: songs && { total: songs.all, status: { songsReady: songs.ready, songsLearning: songs.learning }, kept: songsRead === null },
        INVENTORY: inventory === null || failed(gear) ? null : {
          total: inventory,
          status: {
            gearRepair: gearRows.filter((g) => g.status === 'maintenance').length,
            gearMissing: gearRows.filter((g) => g.status === 'lost').length,
          },
        },
        DOCUMENTS: documents === null || failed(contractRows) ? null : {
          total: documents,
          status: {
            contractsToSign: contracts.filter((c) => waitsForSignature(c)).length,
            contractsDraft: contracts.filter((c) => effectiveStatus(c) === 'draft').length,
          },
        },
        TEMPLATES: templates === null || failed(taskRows) ? null : { total: templates, status: { tasksDue: due, tasksOverdue: overdue } },
      }));
    };
    fetchCounts();
    return () => { alive = false; };
    // Recount when a library screen closes or the hub opens, so the numbers
    // follow what was just added or removed.
  }, [realBand?.id, user?.id, isAdminOfBand, isIdentityOpen, isControlDeckOpen, showInventory, showContracts, showTaskTemplates, showTodos, showSetlistManager, cameBack]);

  // Handlers
  const openIdentity = (half: BandHalf) => { setBandHalf(half); setIsIdentityOpen(true); setIsControlDeckOpen(false); setIsBandSwitcherOpen(false); };
  // Its profile editor (two panes) and the pages opened from it go with it (the stack).
  const closeIdentity = () => { setIsIdentityOpen(false); if (activeTabRef.current === "More") setActiveTab("Home"); };
  // Duo open: the event thread opened from a gig keeps the gig on the left.
  // A gig opened from a chat (its strip) is the page in front instead: it
  // takes the chat's column and Back returns to the chat (6).
  const chatInFront = nav.top.detail?.id === 'chat';
  useEffect(() => {
    const on = twoPane && !!selectedChat && !!selectedEvent && chatInFront;
    document.documentElement.toggleAttribute('data-bw-chat-over-event', on);
  }, [twoPane, selectedChat, selectedEvent, chatInFront]);

  // A hub (members, library, gear, documents, templates, analytics,
  // settings, archive) takes the list column: the navigation model opens it
  // with no detail, and closing it brings back what was there (src/app/nav).
  const hubOpen = showBandMembers || showSetlistManager || showInventory || showContracts || showTaskTemplates || showTodos || showRiders || showAnalytics || showSettings || showPastEvents || showDeputyGigs;
  // Switching band closes a gig of the band left behind: on the Duo and the
  // iPad it would otherwise stay in the trailing pane beside the new band's
  // home. Personal gigs (no band) stay open.
  const shownBandId = realBand?.id ?? null;
  const prevShownBandRef = useRef(shownBandId);
  useEffect(() => {
    const prev = prevShownBandRef.current;
    prevShownBandRef.current = shownBandId;
    // From no band too: a gig opened while the bands were loading.
    if (!shownBandId || prev === shownBandId) return;
    if (bandFiles?.bandId && bandFiles.bandId !== shownBandId) closeBandFiles();
    const openBand = selectedEvent?.band_id;
    if (openBand && openBand !== shownBandId) {
      closeEveryCopy(nav, 'event', (e) => (e as EventData).band_id === openBand);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only on a band switch
  }, [shownBandId]);
  /** The one page beside the Band list, whose row is lit: the one in front. */
  const besideBand = showCreateBand ? 'newBand' : myMoney ? 'money' : bandFilesOpen ? 'files' : showPricingModal ? 'pricing' : bandDetailsOpen ? 'band' : showEditProfile ? 'profile' : null;
  /** What stands beside the Band list leaves (the caller asked about what was typed in it). */
  const closeBesideBand = () => {
    setShowCreateBand(false);
    setMyMoney(null);
    closeBandFiles();
    if (topOf(nav.now()).over?.id === 'pricing') nav.close('pricing');
    setBandDetailsOpen(false);
    closeLyrics();
    closeChordEditor();
  };
  /**
   * Every row of the Band list goes through here. Beside the list stands ONE page: what was there asks about what
   * was typed in it, leaves, and only then the next one opens, in the same column (owner, Dec 29). Its own row
   * tapped again leaves it as it is. `page`: null for a page that takes the list's place. `half`: the tab its row
   * is on (the search finds the rows of both), where Back returns.
   */
  const fromBand = (page: typeof besideBand, half: BandHalf | null, open: () => void) => {
    if (page && page === besideBand) return;
    runGuarded(() => {
      // Drawn before the page opens: what is written down as the tab to come back to (useLeftOpen) is this one.
      if (half) flushSync(() => setBandHalf(half));
      closeBesideBand();
      open();
    });
  };
  /** A tab picked: what stood beside the other one leaves, after asking about what was typed there. */
  const pickBandHalf = (half: BandHalf) => runGuarded(() => {
    closeBesideBand();
    setShowEditProfile(false);
    setBandHalf(half);
  });
  // Whatever opened the page beside the list (a notification, a link), its row is on screen and lit.
  useEffect(() => {
    if (besideBand === 'money' || besideBand === 'profile') setBandHalf('you');
    else if (besideBand && besideBand !== 'newBand') setBandHalf('band');
  }, [besideBand]);
  // A chat or a date opened from the page beside one of these lists (a musician's Message) stands over that page:
  // the next row tapped opens the list's own page, which came up behind it.
  const overOwnPage = nav.top.hub && !nav.top.over && LISTS_WITH_OWN_PAGES.has(nav.top.hub.id) ? nav.top.detail : null;
  useLeavesWithList(twoPane && !!overOwnPage, () => {
    if (overOwnPage) nav.close(overOwnPage.id);
  }, { ofTheModel: true });
  // The profile stands beside "You & settings" (with no band, the only tab) while nothing else is beside it.
  const onProfileDirtyChange = useProfileBeside({ twoPane, identityOpen: isIdentityOpen && (isSolo || bandHalf === 'you') && (!besideBand || besideBand === 'profile'), shown: showEditProfile, covered: !!nav.top.over, setShown: setShowEditProfile });

  closeGoneChatRef.current = (chatIds) => {
    if (!selectedChat?.uuid || !chatIds.includes(selectedChat.uuid)) return;
    closeEveryCopy(nav, 'chat', (c) => (c as ChatItem).uuid === selectedChat.uuid);
  };

  // The Inbox list and the notification it opened (NotificationDetailModal's close).
  const closeInbox = () => {
    setSelectedNotifications([]);
    nav.close('notification');
    nav.close('inbox');
  };
  keepInboxListRef.current = () => keepInboxList();
  /** The person's own answer on each event, for the inbox's rows. */
  const myEventAnswers = useMemo(() => {
    const map: Record<string, AnswerSeen> = {};
    for (const [id, people] of Object.entries(eventMembersMap)) {
      const me = people.find((m) => m.userId === user?.id);
      if (me) map[id] = { status: me.status, respondedAt: me.respondedAt };
    }
    return map;
  }, [eventMembersMap, user?.id]);
  /** What an invite answer says once sent; the page on screen stays (5, 18, 32). */
  const answerSentMessage = (going: boolean, title?: string, possible = false) =>
    going
      ? possible ? t("You said you're free") : title ? t("You're going to {title}", { title }) : t("Answer sent: you're going")
      : t("Answer sent: can't make it");
  /** A notification answered: back to where it was opened from (the Inbox, 18). */
  const closeNotification = () => {
    keepInboxList();
    nav.close('notification');
  };
  /**
   * The Inbox stays open under what it opens (18): its list is kept, fresh,
   * so closing that page shows the items still to handle (review 2 H1).
   * With no Inbox open the snapshot goes.
   */
  // The Inbox left the model (a menu item, Back, Settings): its list goes too,
  // so it never stays on screen without its layer (review 2 H1 follow-up).
  const inboxWasInStack = useRef(inboxInStack);
  useEffect(() => {
    if (inboxWasInStack.current && !inboxInStack) {
      setSelectedNotifications([]);
      nav.close('notification');
    }
    inboxWasInStack.current = inboxInStack;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nav's functions are stable
  }, [inboxInStack]);
  const keepInboxList = () => {
    const inboxOn = topOf(nav.now()).hub?.id === 'inbox' || nav.now().stack.some((p) => p.hub?.id === 'inbox');
    setSelectedNotifications(inboxOn ? collapseInbox(inboxNotificationsRef.current || []) : []);
  };

  // Its list comes to the front with nothing on it (a notice opened by its push stood on a
  // second Inbox, or the app had just started): the items there are, never a false "none" (#736 review).
  const inboxListInFront = nav.top.hub?.id === 'inbox' && !nav.top.detail && !nav.top.over;
  const refillInboxList = useRef(keepInboxList);
  refillInboxList.current = keepInboxList;
  useEffect(() => {
    if (inboxListInFront) refillInboxList.current();
  }, [inboxListInFront]);
  // Opened while the list couldn't be read ("Couldn't load your notifications"): filled once it is, never "none".
  const inboxUnread = useRef(false);
  useEffect(() => {
    if (notificationsError && !notificationsReadAt()) inboxUnread.current = true;
    else if (inboxUnread.current && !notificationsError && notificationsReadAt()) {
      inboxUnread.current = false;
      if (inboxListInFront) refillInboxList.current();
    }
  }, [notificationsError, notificationsReadAt, inboxNotifications, inboxListInFront]);

  const toggleIdentity = () => {
    // The Settings item: a fresh Settings hub over the tab, with everything
    // else closed (the Inbox, a page opened from Settings, Calendar's
    // search), so one tap is always enough (3). Lit only once the unsaved
    // edits question is answered (20). Tapped on the hub itself: it closes.
    if (isIdentityOpen) {
      closeIdentity();
    } else {
      setBandHalf('band');
      navGo('Settings');
    }
    setIsControlDeckOpen(false);
    setIsBandSwitcherOpen(false);
  };

  const toggleControlDeck = toggleIdentity;

  // iPhone Duo rail profile: it is reachable from every screen, so opening it
  // first closes the browsing layers that would otherwise sit on top of it.
  // Create/edit flows keep it disabled so nothing typed is lost.
  const railProfileLocked =
    !isIdentityOpen && (isCreateEventOpen || showPersonalGigModal || showEditProfile || showPricingModal || !!rsvpNotification || !!pollNotification || !!votePollId);
  // Every page in the list column, back to the tab beneath.
  const closeHubPages = () => {
    setContractPrefill(null);
    setActiveTab(activeTabRef.current);
  };
  // Unsaved edits (a gig's setlist, a setlist, chords) are asked about first,
  // like every other way out of the screen.
  const openRailProfile = () => runGuarded(() => {
    closeLyrics();
    closeChordEditor();
    // "Close profile" leaves the hub page opened from it as well, back to the tab.
    if (isIdentityOpen || showEditProfile) { closeHubPages(); return; }
    if (railProfileLocked) return;
    setShowNewChat(false);
    setIsBandSwitcherOpen(false);
    setIsDayPickerOpen(false);
    setSelectedNotifications([]);
    setIsPlusMenuOpen(false);
    // Fresh: the Inbox, details and pages opened before all close. The rail's face is the Duo's Band item.
    setBandHalf('band');
    navGo('Settings', { force: true });
  });

  const closeMenus = () => {
    setIsControlDeckOpen(false);
    // The profile editor opened beside "Who you are" leaves with it (the stack).
    setIsIdentityOpen(false);
    if (activeTab === "More") setActiveTab("Home");
  };

  // A user's move: a form with changes not saved asks first.
  const handleGridNav = (item: string) => runGuarded(() => handleGridNavNow(item));
  const handleGridNavNow = (item: string) => {
    setIsControlDeckOpen(false);
    if (activeTab === "More") setActiveTab("Home");
    if (item === "Home") setActiveTab("Home");
    if (item === "Messages") setActiveTab("Chat");
    if (item === "Finance") setExpandedCard("finance");
    if (item === "Events") setActiveTab("Events");
    // A page of Settings opens in front of what is on screen (the plan from
    // a share sheet, 17; from Settings already open, 28); closing returns there.
    if (item === "Settings") openSettings("main");
    if (item.startsWith("Settings:")) openSettings(item.split(":")[1]);
    if (item === "Analytics") setShowAnalytics(true);
    if (item === "PricingSettings") withBand(() => {
      setPricingModalInitialTab('rates');
      setShowPricingModal(true);
    });
    if (item === "AdminTour") { resumeTour(tourRole); setTourShown(tourRole); setTourAsked(true); spendAutoTurn(); setShowAdminTour(true); }
    if (item === "Quote" && isAdmin) { setEditingEventData(null); setCreateEventType("quote"); setIsCreateEventOpen(true); }
    if (item === "InviteMember") withBand(() => setShowBandMembers(true));
  };

  // A notification tapped (the header's list): a form with unsaved changes asks
  // first, before anything closes or opens (b2-forms review, 12-21).
  const handleNotificationClick = (ids: number[], actionType: string) =>
    runGuarded(() => askToLeaveLive(() => { void handleNotificationClickNow(ids, actionType); }));
  const handleNotificationClickNow = async (ids: number[], actionType: string) => {
    const clicked = notifications.filter((n) => ids.includes(n.id));
    const first = clicked[0];

    const own = realNotifications?.find((rn) => rn.id === notificationIdMap.get(first?.id ?? -1));
    if (goneNotice(own, realBands)?.own) return dropSeenNotices([own!.id]);

    // H10: a notice of a band they are no longer in (353 marks them) only says so.
    const gone = leftBandOf(realNotifications?.find((rn) => rn.id === notificationIdMap.get(first?.id ?? -1)), realBands);
    if (gone) {
      ids.forEach((nid) => { const rid = notificationIdMap.get(nid); if (rid) markNotificationAsRead(rid); });
      showAppToast(t("You're no longer in {band}.", { band: gone }), 'info');
      return;
    }

    if (first && (first.type === "chat" || actionType === "NAV_CHAT")) {
      const realId = notificationIdMap.get(first.id);
      const realNotif = realNotifications?.find((rn) => rn.id === realId);
      const chatId = first.chatId || (realNotif?.data as any)?.chat_id || (realNotif?.data as any)?.chatId;

      if (chatId) {
        ids.forEach((nid) => { const rid = notificationIdMap.get(nid); if (rid) markNotificationAsRead(rid); });
        setTimeout(() => refetchNotifications?.(), 500);
        // In front of the Inbox: closing the chat returns to it (18).
        closeLayersFor("chat");
        const sn = (realNotif?.data as any)?.senderName || realNotif?.title?.replace("💬 ", "") || t("Chat");
        const known = convertedChatsRef.current.find((c) => c.uuid === String(chatId));
        setSelectedChat(known ? { ...known, unread: 0 } : { id: Date.now(), uuid: String(chatId), type: "direct", name: sn, initials: sn.split(" ").map((w: string) => w[0]).join("").slice(0, 2).toUpperCase(), lastMessage: "", time: "now", unread: 0, status: "received" });
        return;
      }
    }

    const realNotifForType = first ? realNotifications?.find((rn) => { const nid = uuidToNumericId(rn.id); return nid === first.id; }) : null;
    const realType = realNotifForType?.type || first?.type;

    // 1. Direct Pop-up for Gig Invitation RSVP
    if (first && realType === 'event_invite') {
      const realId = notificationIdMap.get(first.id);
      const realNotif = (realId ? realNotifications?.find((rn) => rn.id === realId) : null) || realNotifForType;
      if (realNotif) {
        // The answer sheet opens over the Inbox, which stays (18).
        markNotificationAsRead(realNotif.id).then(() => refetchNotifications?.());
        setRsvpNotification(realNotif);
        return;
      }
    }

    // 2. Direct Pop-up for Rehearsal Availability Poll / Proposal
    if (first && (realType === 'rehearsal_poll' || realType === 'rehearsal_proposal')) {
      const realId = notificationIdMap.get(first.id);
      const realNotif = (realId ? realNotifications?.find((rn) => rn.id === realId) : null) || realNotifForType;
      if (realNotif) {
        markNotificationAsRead(realNotif.id).then(() => refetchNotifications?.());
        setPollNotification(realNotif);
        return;
      }
    }

    const detailTypes = ["invite_sent", "invite_received", "invite_accepted", "invite_declined", "member_joined", "member_left", "quote_received", "task_assigned", "payment_received", "payment_due"];

    if (first && realType && detailTypes.includes(realType)) {
      const realData = clicked.map((n) => { const rid = notificationIdMap.get(n.id); return realNotifications?.find((rn) => rn.id === rid); }).filter(Boolean).map((n) => ({ id: n!.id, type: n!.type, title: n!.title, body: n!.body, data: n!.data as Record<string, unknown>, band_id: n!.band_id, created_at: n!.created_at, read: n!.read }));
      if (realData.length > 0) {
        // In front of the Inbox (it stays beneath, 18).
        if (realData.length === 1) { setSelectedNotifications([]); setSelectedNotification(realData[0]); }
        else { setSelectedNotifications(realData); nav.close('notification'); }
        return;
      }
    }

    // Don't auto-mark-as-read anymore — let the modal handle it explicitly

    const realId = first ? notificationIdMap.get(first.id) : undefined;
    const realNotifNav = realId ? realNotifications?.find((rn) => rn.id === realId) : null;
    const navEventId = (realNotifNav?.data as any)?.event_id;
    if (navEventId && (actionType === "NAV_EVENTS" || actionType === "NAV_EVENTS_CONFIRMED")) {
      const navDate = (realNotifNav?.data as any)?.occurrence_date;
      void navigateToEvent(navEventId, typeof navDate === 'string' ? navDate : null);
      return;
    }

    setTimeout(() => {
      if (actionType === "NAV_CHAT") setActiveTab("Chat");
      else if (actionType === "NAV_EVENTS") { setActiveTab("Events"); setEventFilter("All"); }
      else if (actionType === "NAV_EVENTS_CONFIRMED") openCalendarFiltered("Confirmed");
      else if (actionType === "NAV_FINANCE") { closeLayersFor("card"); setExpandedCard("finance"); }
    }, 300);
  };

  const handleMarkSingleAsRead = async (numericId: number) => {
    const rid = notificationIdMap.get(numericId);
    if (rid) { await markNotificationAsRead(rid); refetchNotifications?.(); }
  };

  const handleMarkGroupAsRead = async (numericIds: number[]) => {
    await Promise.all(numericIds.map((nid) => { const rid = notificationIdMap.get(nid); return rid ? markNotificationAsRead(rid) : Promise.resolve({ error: null }); }));
    refetchNotifications?.();
  };

  const [createEventInitialTasks, setCreateEventInitialTasks] = useState<{ title: string; templateId?: string; dueOffset?: number; required?: boolean; who?: string[] }[] | undefined>(undefined);
  // "New gig" reopened from Drafts on the home screen (lib/wizardDrafts).
  const [activeEventDraft, setActiveEventDraft] = useState<EventDraft | null>(null);
  const openEventDraft = (d: EventDraft) => {
    setPreviewDraftId(null);
    setCreateEventInitialDate(null);
    setEditingEventData(null);
    setCreateEventInitialTasks(undefined);
    setActiveEventDraft(d);
    setCreateEventType(d.eventType === 'rehearsal' ? 'rehearsal' : null);
    setIsCreateEventOpen(true);
  };
  useEffect(() => {
    if (isCreateEventOpen) return;
    setActiveEventDraft(null);
    // Closed by any path (Android Back included): the next "New gig" must
    // never inherit this edit's event and update it (audit 10 #1).
    setEditingEventData(null);
  }, [isCreateEventOpen]);
  // The event form's own close (X, Cancel, Android Back): an edit returns to its event.
  const closeCreateEventRef = useRef<() => void>(() => {});
  closeCreateEventRef.current = () => {
    // Cancelling an edit returns to the event it was opened from (saving has its own path).
    const back = editingEventData?.eventId;
    setIsCreateEventOpen(false); setEditingEventData(null); setCreateEventInitialDate(null); setCreateEventInitialTasks(undefined); setActiveEventDraft(null);
    if (back) returnToEvent(back);
  };
  // 190: "Add a rehearsal" on a gig's page: the wizard opens filled in from that gig.
  const [createRehearsalForGig, setCreateRehearsalForGig] = useState<RehearsalGigSeed | null>(null);
  // "New rehearsal" in a setlist's options: the same page, with that setlist's songs in it.
  const [createRehearsalSongs, setCreateRehearsalSongs] = useState<{ ids: string[]; keys?: Record<string, string> } | null>(null);
  const handleNewRehearsalWith = (bandId: string, ids: string[], keys?: Record<string, string>) =>
    void inItemBand(bandId, 'add a rehearsal', () => {
      setCreateRehearsalSongs({ ids, keys });
      setEditingEventData(null);
      setCreateEventType('rehearsal');
      setIsCreateEventOpen(true);
    });
  // Closed any way (saved, a notification, a tab): the next New rehearsal starts empty.
  useEffect(() => {
    if (isCreateEventOpen) return;
    setCreateRehearsalForGig(null);
    setCreateRehearsalSongs(null);
  }, [isCreateEventOpen]);
  const handleAddRehearsalForGig = async (gigEventId: string) => {
    const gig = calendarEvents.find((e: any) => e.eventId === gigEventId);
    const place = () => `${eventOpenSeqRef.current} ${nav.now().seq} ${placeKey(topOf(nav.now()))}`;
    const asked = place();
    const seed = await loadRehearsalGigSeed(gigEventId, gig?.title || '', gig?.date || '');
    // Somewhere else by then (a notification tapped on a slow connection): the form does not come over it.
    if (place() !== asked) return;
    setCreateRehearsalForGig(seed);
    setEditingEventData(null);
    setCreateEventType('rehearsal');
    setIsCreateEventOpen(true);
  };

  /** Days I can't make: a time away to pick, or days just marked (walk C2, C7). */
  const [awayAsk, setAwayAsk] = useState<AwayAsk | null>(null);
  /** "New song" from the + menu or Home, over the page the person is on (`was`: the last one, while it closes). */
  const newSongWas = useRef<NewSongTarget | null>(null);
  const [newSong, setNewSong] = useState<(NewSongTarget & { at: string }) | null>(null);
  const openNewSong = async () => {
    // With no band it is a song of my own: its place is made with the first one.
    const mine = isSolo || !realBand?.id;
    let bandId = realBand?.id;
    if (mine) {
      const { data, error } = await getMySpace(true);
      bandId = data?.id ?? (error && user?.id ? (await keptMySpace(user.id)) ?? undefined : undefined);
      if (!bandId) {
        showAppToast(t('My songs didn’t open. Try again when the connection is back.'), 'error');
        return;
      }
    }
    // A form open beside (the Duo's book, two columns) asks about its changes and closes, as for every other "+".
    runGuarded(() => {
      setIsCreateEventOpen(false);
      setActiveEventDraft(null);
      const target = { bandId: bandId!, mine, isAdmin: isAdmin || mine, at: placeKey(topOf(nav.now())) };
      newSongWas.current = target;
      setNewSong(target);
    });
  };
  // Somewhere else (a tab, a row beside it, a notification), or another band: it goes with its page.
  const newSongPlace = newSong ? placeKey(topOf(nav.now())) : '';
  useEffect(() => {
    if (newSong && (newSongPlace !== newSong.at || (!newSong.mine && newSong.bandId !== realBand?.id))) setNewSong(null);
  }, [newSong, newSongPlace, realBand?.id]);
  const handleCreateEvent = (type: CreateEventType) => {
    if (type === 'song') {
      void openNewSong();
      return;
    }
    if (type === 'away') {
      setAwayAsk({ away: null });
      return;
    }
    if (type === 'personal') {
      setEditingPersonalGig(null);
      setShowPersonalGigModal(true);
      return;
    }
    if (type === 'rehearsal' && !isAdmin) {
      if (isSolo || !realBands || realBands.length === 0) {
        askForBand('rehearsal');
        return;
      }
      if (realBands.length > 1) {
        setShowChooseBandProposalModal(true);
        return;
      }
      // User is in a single band
      setProposalTargetBand(realBands[0]);
      setShowProposeRehearsalModal(true);
      return;
    }
    // Another kind while one form is open (iPhone Duo book: "New rehearsal"
    // on the right, + › New gig): the open one asks about its changes, then
    // closes, and the new one opens (12-20 case 302).
    // (No kind is the gig form: Calendar's "+" then + › New gig is the same form, review L2.)
    const formKind = (k: CreateEventType | null | undefined) => (k === 'rehearsal' || k === 'quote' ? k : 'gig');
    if (isCreateEventOpen && (formKind(createEventType) !== formKind(type) || !!editingEventData)) {
      runGuarded(() => {
        setIsCreateEventOpen(false);
        setActiveEventDraft(null);
        window.setTimeout(() => {
          setEditingEventData(null);
          setCreateEventType(type);
          setIsCreateEventOpen(true);
        }, 0);
      });
      return;
    }
    setEditingEventData(null);
    setCreateEventType(type);
    setIsCreateEventOpen(true);
  };

  // A day of the calendar a rehearsal is proposed from (Dec 20 feedback 83): its weekday is picked.
  const [proposalDay, setProposalDay] = useState<string | null>(null);

  const handleConvertProposal = (proposal: RehearsalPoll) => {
    setPollModalInitialProposal(proposal);
    setShowRehearsalPollModal(true);
  };

  // Owner L1 (Dec 15): "Schedule directly" ↔ "Poll availability" is one
  // flow; what was typed in one starts the other.
  const [pollCarry, setPollCarry] = useState<RehearsalCarry | null>(null);
  // The wizard calls this through CreateEventModal (same function), with what was typed.
  const handleOpenPollBuilder = (carry?: RehearsalCarry) => {
    setIsCreateEventOpen(false);
    setPollModalInitialProposal(null);
    setPollCarry(carry ?? null);
    setShowRehearsalPollModal(true);
  };
  // Back to "New rehearsal" from the poll: the wizard opens on what the poll
  // had, as an unsaved draft it already knows how to restore.
  const scheduleDirectlyFromPoll = (carry: RehearsalCarry) => {
    setShowRehearsalPollModal(false);
    setPollModalInitialProposal(null);
    setPollCarry(null);
    handleCreateEvent('rehearsal');
    const draft = carryDraft(carry, { userId: user?.id, bandId: realBand?.id });
    if (draft) setActiveEventDraft(draft);
  };

  // Android hardware / gesture back button — hierarchical navigation
  const lastBackPressRef = useRef<number>(0);
  const backNavStateRef = useRef({
    urgentNotification,
    urgentUp,
    layerOpen,
    rsvpNotification,
    pollNotification,
    votePollId,
    typing,
    eventLoadError,
    selectedNotifications,
    selectedNotification,
    inboxOpen,
    showPersonalGigModal,
    showNoBandRehearsalModal,
    showChooseBandProposalModal,
    showProposeRehearsalModal,
    showRehearsalPollModal,
    isCreateEventOpen,
    showNewChat,
    showEditProfile,
    showCreateBand,
    showPricingModal,
    tourUp,
    isPlusMenuOpen,
    isDayPickerOpen,
    isBandSwitcherOpen,
    selectedChat,
    selectedEvent,
    expandedCard,
    showSettings,
    showBandMembers,
    showSetlistManager,
    showAnalytics,
    showInventory,
    showContracts,
    showTaskTemplates,
    showTodos,
    showRiders,
    showPastEvents,
    showDeputyGigs,
    isControlDeckOpen,
    isIdentityOpen,
    activeTab,
  });

  // What a push, a notification or a menu item closes before opening its page
  // (closeLayersFor): the sheets and forms in front, which are not pages of the
  // navigation model. Their unsaved changes were asked about first
  // (runGuarded); the gig and rehearsal forms keep a draft (wizardDrafts).
  closeFrontsRef.current = (sheet) => {
    setRsvpNotification(null);
    setPollNotification(null);
    setVotePollId(null);
    setEventLoadError(null);
    setHoldSheetEventId(null);
    setPreviewDraftId(null);
    setMyMoney(null);
    setIsBandSwitcherOpen(false);
    setIsDayPickerOpen(false);
    setIsPlusMenuOpen(false);
    setIsControlDeckOpen(false);
    keepInboxListRef.current();
    setShowNewChat(false);
    setShowCreateBand(false);
    setShowPersonalGigModal(false);
    setShowNoBandRehearsalModal(false);
    setShowChooseBandProposalModal(false);
    setShowProposeRehearsalModal(false);
    setShowRehearsalPollModal(false);
    if (isCreateEventOpen) {
      setIsCreateEventOpen(false); setEditingEventData(null); setCreateEventInitialDate(null); setCreateEventInitialTasks(undefined); setActiveEventDraft(null);
    }
    setEditingLinkedQuote(null);
    setSharingQuote(null);
    // Pages mounted once over the whole app, outside the navigation model (#736 review):
    // left open they would cover what opens now (a sheet opens over them).
    if (!sheet) {
      closeToPractise();
      closeBandFiles();
      closeLyricsToLeave();
      closeChordEditor();
      closeSuggestChange();
    }
    window.dispatchEvent(new Event('bw:close-event-search'));
    // Local layers of screens (a help sheet, the song viewer…): useCloseOnNavigate.
    emitNavigate(nav.lit);
  };

  // Keep ref synchronized with latest state on every render
  backNavStateRef.current = {
    urgentNotification,
    urgentUp,
    layerOpen,
    rsvpNotification,
    pollNotification,
    votePollId,
    typing,
    eventLoadError,
    selectedNotifications,
    selectedNotification,
    inboxOpen,
    showPersonalGigModal,
    showNoBandRehearsalModal,
    showChooseBandProposalModal,
    showProposeRehearsalModal,
    showRehearsalPollModal,
    isCreateEventOpen,
    showNewChat,
    showEditProfile,
    showCreateBand,
    showPricingModal,
    tourUp,
    isPlusMenuOpen,
    isDayPickerOpen,
    isBandSwitcherOpen,
    selectedChat,
    selectedEvent,
    expandedCard,
    showSettings,
    showBandMembers,
    showSetlistManager,
    showAnalytics,
    showInventory,
    showContracts,
    showTaskTemplates,
    showTodos,
    showRiders,
    showPastEvents,
    showDeputyGigs,
    isControlDeckOpen,
    isIdentityOpen,
    activeTab,
  };

  // One back chain for Android Back, the Escape key (lib/backStack) and the
  // web build's browser Back. Rebuilt every render so it sees the latest
  // handlers, but the native listener is registered once: re-adding it on
  // each render left moments with two listeners (double back) or none (exit).
  const backChainRef = useRef<(mode: BackMode, asked?: boolean) => boolean>(() => false);
  useEffect(() => {
    backChainRef.current = (mode, asked = false) => {
      const s = backNavStateRef.current;

      // 0. Screens that go back one level themselves (Settings sub-sections,
      //    the quote PDF sheet, pricing tabs…) get the press first: those of
      //    the page in front only, never of a page hidden beneath it (29).
      if (handleBackFromStack(nav.backFloor())) return true;

      // A page over another (the plan over Track, the gig wizard or a quote):
      // it is in front, so Back closes it before any sheet or form hidden
      // beneath it (29, review 2 M1; walk 9 E1). Its own sheets answered step 0.
      // Except a form or message opened on top of that page (the menu's "+").
      const onTop = s.eventLoadError || s.showPersonalGigModal || s.showNewChat || s.showProposeRehearsalModal;
      if (!onTop && closePageOnTop(nav)) return true;

      // A form with changes not saved asks before Back closes it (block 2,
      // leave-form cases): the steps below run once the person chose to
      // leave. Moves that bring a page in front are guarded too, so a form
      // with changes is the page in front here.
      if (!asked) {
        let handled = true;
        let now = true;
        runGuarded(() => {
          const done = backChainRef.current(mode, true);
          if (now) handled = done;
        });
        now = false;
        return handled;
      }

      // 1. Transient Notifications & Popups
      // The urgent popup only shows when no RSVP or poll sheet covers it, and
      // waits while another sheet or Stage is open (#271) or the person is
      // typing (#298): Back then closes that layer (further down), and the
      // waiting pop-up comes back after.
      if (s.urgentNotification && s.urgentUp && !s.tourUp && !s.layerOpen && !s.typing) {
        setUrgentNotification(null);
        return true;
      }
      if (s.rsvpNotification) {
        setRsvpNotification(null);
        return true;
      }
      if (s.pollNotification) {
        setPollNotification(null);
        return true;
      }
      if (s.votePollId) {
        setVotePollId(null);
        return true;
      }
      if (s.eventLoadError) {
        setEventLoadError(null);
        return true;
      }
      // The Inbox on screen (nothing opened from it in front): Back closes it
      // in one press, list and layer (review 2 H1).
      {
        const top = topOf(nav.now());
        if (top.hub?.id === 'inbox' && !top.detail && !top.over) {
          closeInbox();
          return true;
        }
        if (s.selectedNotifications.length > 0 && !nav.now().stack.some((p) => p.hub?.id === 'inbox')) {
          setSelectedNotifications([]);
          return true;
        }
      }

      // 2. Modals, Sheets & Creation Flows
      if (s.showPersonalGigModal) {
        setShowPersonalGigModal(false);
        return true;
      }
      if (s.showNoBandRehearsalModal) {
        setShowNoBandRehearsalModal(false);
        return true;
      }
      if (s.showChooseBandProposalModal) {
        setShowChooseBandProposalModal(false);
        return true;
      }
      if (s.showProposeRehearsalModal) {
        setShowProposeRehearsalModal(false);
        return true;
      }
      if (s.showRehearsalPollModal) {
        setShowRehearsalPollModal(false);
        return true;
      }
      if (s.isCreateEventOpen) {
        closeCreateEventRef.current();
        return true;
      }
      if (s.showNewChat) {
        setShowNewChat(false);
        return true;
      }
      // Beneath a gig or a chat opened from it, it stays: that one closes, below.
      if (s.showEditProfile && topOf(nav.now()).detail?.id === 'profile') {
        setShowEditProfile(false);
        return true;
      }
      if (s.showCreateBand) {
        setShowCreateBand(false);
        return true;
      }
      if (s.showPricingModal) {
        setShowPricingModal(false);
        return true;
      }
      if (s.isPlusMenuOpen) {
        setIsPlusMenuOpen(false);
        return true;
      }
      if (s.isDayPickerOpen) {
        setIsDayPickerOpen(false);
        return true;
      }
      if (s.isBandSwitcherOpen) {
        setIsBandSwitcherOpen(false);
        return true;
      }

      // 3. The pages of the navigation model (src/app/nav), newest first:
      //    a detail returns to where it was opened from, a hub to the page
      //    beneath (a gig, a chat, Settings, the Inbox), the last one to the tab.
      if (s.isControlDeckOpen) {
        setIsControlDeckOpen(false);
        return true;
      }
      const top = topOf(nav.now());
      if (nav.now().stack.length > 1 || top.hub || top.detail || top.over) {
        // A page over another (the plan over a quote): back to that one, as it was.
        if (top.over) nav.close(top.over.id);
        else if (top.detail?.id === 'event' && !top.aside) closeSelectedEventRef.current();
        else if (top.hub?.id === 'contracts' && !top.detail) closeContracts();
        else if (top.hub?.id === 'identity' && !top.detail) closeIdentity();
        else nav.back();
        if (top.detail?.id === 'chat') refetchChats?.();
        return true;
      }

      // Escape only closes layers.
      if (mode === "key") return false;

      // 5. Secondary Tabs -> Return to Home
      if (s.activeTab !== "Home") {
        setActiveTab("Home");
        return true;
      }

      // The browser's Back leaves the site from here.
      if (mode === "web") return false;

      // 6. First Level (Home tab with no overlays) -> Double tap to exit
      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        App.exitApp();
      } else {
        lastBackPressRef.current = now;
        setSaveToast({
          message: t("Tap again to exit"),
          type: "info",
          duration: 2000,
          minimal: true,
        });
      }
      return true;
    };
  });
  useEffect(() => setAppBack((mode) => backChainRef.current(mode)), []);

  // Android Back and the browser's Back close the top layer, like Escape.
  useBackWiring(isNative, (mode) => backChainRef.current(mode));

  const handleEventEdit = async () => {
    if (!selectedEvent) return;
    if (!selectedEvent.band_id) {
      setEditingPersonalGig({
        id: selectedEvent.eventId || String(selectedEvent.id),
        title: selectedEvent.title,
        eventDate: selectedEvent.date,
        startTime: selectedEvent.time,
        endTime: selectedEvent.endTime,
        venueName: (selectedEvent as any).venueName || selectedEvent.location,
        fee: selectedEvent.price ? parseFloat(selectedEvent.price.replace(/[^0-9.]/g, '')) : undefined,
        notes: selectedEvent.notes,
        opened: openedRow(selectedEvent as EditableEvent),
      });
      setSelectedEvent(null);
      setShowPersonalGigModal(true);
      return;
    }

    const s = selectedEvent.status?.toUpperCase();
    let evType: CreateEventType;
    if (s === 'REHEARSAL') evType = 'rehearsal';
    else if (s === 'QUOTED' || s === 'QUOTE') evType = 'quote';
    else evType = 'gig';

    // A quote event: edit the quote itself (fee, items, client), as the
    // Quotes screen does, so the detail, the PDF and SHARE QUOTE show the
    // new version. Without a linked quote, the event is edited as before.
    if (evType === 'quote' && selectedEvent.eventId) {
      const base = supabase.from('quotes').select('*, musicians:quote_musicians(*)');
      const { data: rows, error: quoteErr } = await (selectedEvent.quoteId
        ? base.eq('id', selectedEvent.quoteId).limit(1)
        : base.eq('converted_to_event_id', selectedEvent.eventId).order('created_at', { ascending: false }).limit(1));
      if (quoteErr) {
        setSaveToast({ message: isOfflineError(quoteErr) ? t('No connection. Try again when you are online.') : userMessage(quoteErr, t('Couldn’t load the quote')), type: 'error' });
        return;
      }
      if (rows?.[0]) {
        // Review 12-20 (2) M1: old lines are named here, so the editor saves the service's name.
        const [named] = await nameOldCustomLines([rows[0] as any]);
        const next = {
          quote: dbQuoteToAppQuote(named as any) as unknown as AppQuote,
          eventId: selectedEvent.eventId,
          bandId: String(selectedEvent.band_id),
        };
        // Review 12-20 #2: another quote while one is in the editor (the calendar stays
        // beside it on iPad and Duo) asks first; the same quote leaves the editor as it is.
        if (!editingLinkedQuote) setEditingLinkedQuote(next);
        else if (editingLinkedQuote.quote.id !== next.quote.id) setLinkedQuoteAsk(next);
        setSelectedEvent(null);
        return;
      }
    }

    const lineup = selectedEvent.eventId
      ? await readEditLineup(selectedEvent.eventId, eventMembersMap[selectedEvent.eventId])
      : { memberUserIds: [], memberFeeMap: {}, lineupKnown: true };

    // Their own fees still waiting in the queue: the form starts from them, as the sheets do (282;
    // the musicians' ones are in `lineup` already).
    const feesWaiting = selectedEvent.eventId ? await waitingFees(selectedEvent.eventId).catch(() => null) : null;
    setEditingEventData({
      ...selectedEvent,
      ...(feesWaiting?.gig !== undefined ? { price: String(feesWaiting.gig ?? 0) } : {}),
      ...(feesWaiting?.paymentStatus ? { paymentStatus: feesWaiting.paymentStatus as EventData['paymentStatus'] } : {}),
      ...lineup,
    } as typeof selectedEvent);
    setSelectedEvent(null);
    setCreateEventType(evType);
    setIsCreateEventOpen(true);
  };

  /**
   * A new quote, from the calendar or from Quotes (08 #10: both take this
   * path): the tentative event that holds the date, the lineup, the quote,
   * the to-do list and, when asked, the lineup's availability request. The
   * wizard stays open until the quote is saved: on an error the user keeps
   * everything typed and can try again.
   */
  const saveNewQuote = async (
    q: NewQuoteInput,
    opts: NewQuoteOptions,
    ctx: { close: () => void; templateTasks?: { title: string; templateId?: string; dueOffset?: number; required?: boolean; who?: string[] }[]; openShare?: (quote: NewQuoteInput, autoSend: boolean) => void },
  ): Promise<boolean> => {
    // False: nothing was saved (the wizard stays open with the quote as typed).
    if (quoteSaveRunningRef.current) return false;
    let saved = false;
    /** It was there from an earlier save, with its own gig: one made in this save goes. */
    let savedBefore = false;
    /** The gig made for it is settled once the quote's own save is over (quoteSaveSteps). */
    let settleHold: ((saved: boolean) => Promise<void>) | null = null;
    const templateTasks = ctx.templateTasks;
    const quoteTodos = () => listTodoDrafts(templateTasks);
    // The share sheet / PDF opens only after the quote is saved, so it
    // carries the number assigned by the database.
    const wantsShare = !!opts?.share;
    if (!realBand?.id) {
      setSaveToast({ message: t('Select a band before creating a quote.'), type: 'error' });
      return false;
    }
    quoteSaveRunningRef.current = true;
    try {
    if (realBand?.id) {
      // 12-20 #160: the date on hold and its lineup are steps of their own; what did not go through is said.
      // (An object: TypeScript keeps a `let` set in the closure below narrowed to null.)
      const hold: { miss: QuoteHoldMiss; retry: { event: Record<string, unknown>; lineup: LineupRow[] } | null } = { miss: null, retry: null };
      // 121: a quote with no day picked holds no date (no tentative event, no hold card).
      const evD: Record<string, any> = {
        band_id: realBand.id,
        title: q.eventName || q.clientName || t('Quote Event'),
        event_type: q.eventType || 'other',
        status: 'tentative' as const,
        event_date: q.eventDate || todayLocal(),
        start_time: q.eventTimeStart || null,
        end_time: q.eventTimeEnd || null,
        venue_name: q.venueName || null,
        venue: q.venueName || null,
        venue_city: q.venueCity || null,
        venue_address: q.venueAddress || null,
        indoor_outdoor: q.indoorOutdoor || null,
        fee: q.total || 0,
        // The fee is in the quote's currency (the gig defaults to EUR).
        ...(/^[A-Za-z]{3}$/.test(String(q.currency || '')) ? { currency: String(q.currency).toUpperCase() } : {}),
        client_name: q.clientName || null,
        ...contactOfQuote(q),
        ...q.gigForBand,
      };
      const memberRows = Array.isArray(q.musicians)
        ? q.musicians
            .map((m: any) => {
              const bandMember = realBand.members?.find((bm: any) => bm.id === m.id || bm.user_id === m.id);
              const resolvedUserId = bandMember?.user_id || m.user_id || null;
              if (!resolvedUserId) return null;
              return {
                user_id: resolvedUserId,
                status: resolvedUserId === user?.id ? 'confirmed' : 'pending',
                fee: quoteMusicianFee(m),
                role: m.instrument || bandMember?.role || 'Musician',
              };
            })
            .filter(Boolean)
        : [];
      // The gig a Try again would still have to make.
      hold.retry = { event: evD, lineup: memberRows as LineupRow[] };
      // A Save after one that failed: its answer may be all that was lost. Then the quote is there
      // already, with its number and its date: it gets what is typed now, never a second one.
      let before: SavedBefore = q.saveId && q.saveAgain ? await finishEarlierQuoteSave(q.saveId, q, realBand.id) : { quote: null, error: null };
      const createdEventId = before.quote ? before.eventId : before.error ? null : q.eventId || (!q.eventDate ? null : await (async () => {
        // Quotes need a database number, so they can't be queued
        // offline; their tentative event isn't queued either (it would
        // hold the date with no quote behind it).
        const saveQuoteEventOffline = async () => {
          reportNetworkStatus(false);
          return QUOTE_NEEDS_CONNECTION;
        };

        if (!isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
          return await saveQuoteEventOffline();
        }

        const held = await holdNewQuoteDate(evD, memberRows as LineupRow[]);
        if (held.offline) return await saveQuoteEventOffline();
        settleHold = held.settle;
        hold.miss = held.miss;
        return held.eventId;
      })());

      // Found and brought up to date: the server answered, whatever the app thought of the signal.
      const stillOnline = !!before.quote || before.error instanceof QuoteChangedSince || (isOnline && (typeof navigator === 'undefined' || navigator.onLine));
      if (createdEventId === QUOTE_NEEDS_CONNECTION || !stillOnline) {
        // Nothing saved: the wizard stays open with the quote as typed.
        // An event saved just before the connection dropped goes too (below: now, or once it is back).
        setSaveToast(
          q.notKept
            ? { message: t('This device couldn’t keep the draft: it may be out of space. Keep this open, or copy your text.'), type: 'error' }
            : { message: t('You’re offline. This quote stays on this device as a draft: save it when you’re back online to get its number.'), type: 'info' },
        );
      } else {
        const made = before.quote || before.error
          ? { data: before.quote, error: before.error }
          : await createQuoteDB(
              { ...appQuoteToDbRecord(q, realBand.id), ...(q.saveId ? { id: q.saveId } : {}), converted_to_event_id: createdEventId || undefined },
              appMusiciansToDb(q.musicians)
            );
        // The earlier save landed while this one was on its way.
        if (q.saveId && isSavedAlready(made.error)) before = await finishEarlierQuoteSave(q.saveId, q, realBand.id);
        const savedQuote = before.quote ?? made.data;
        const quoteErr = before.quote ? null : before.error ?? made.error;
        if (before.quote) hold.miss = before.miss;
        savedBefore = !!before.quote;
        const gigId = before.quote ? before.eventId : createdEventId;
        if (quoteErr || !savedQuote) {
          // (Its tentative event doesn't stay without it: below.) The wizard stays open with the quote as typed.
          console.warn('[quotes] quote not saved:', quoteErr);
          setSaveToast({
            message: quoteErr instanceof QuoteChangedSince
              ? t('Quote {number} is already saved, and was sent or changed since. Open it from Quotes to change it.', { number: quoteErr.number })
              : [t('Quote not saved. Check your connection and try again.'), ...(q.notKept ? [t('This device couldn’t keep the draft: it may be out of space. Keep this open, or copy your text.')] : [])].join(' '),
            type: 'error',
            ...(q.notKept ? { duration: 10000 } : {}),
          });
        } else {
          // Review (3) M3: a dated quote saved without its gig on hold (the event was not made):
          // its next save holds the date, even after Quotes was closed and opened.
          markHoldIfEventMissing(savedQuote.id, { createdEventId: gigId, quoteEventId: q.eventId, eventDate: q.eventDate });
          if (hold.miss === 'lineup') markLineupOwed(savedQuote.id);
          saved = true;
          ctx.close();
          // 12-20 #160: "saved" names what is still missing, with Try again (that step only).
          const said = savedQuoteMessage(savedQuote.quote_number, hold.miss, t);
          const retry = hold.retry;
          const first = hold.miss;
          if (first && retry) {
            const tryAgain = async (miss: Exclude<QuoteHoldMiss, null>, eventId: string | null) => {
              const r = await retryQuoteHold(savedQuote.id, miss, { ...retry, eventId });
              // The date is held only now: the to-do list it was started from goes on it too.
              if (miss === 'date' && r.eventId && templateTasks?.length) {
                const { error: taskErr } = await syncEventTasks(
                  r.eventId,
                  quoteTodos(),
                  q.eventDate || todayLocal(),
                  [],
                );
                if (taskErr) showAppToast(t('Quote saved, but the to-do list was not added. Add it from the quote’s event.'), 'error');
              }
              if (r.miss) {
                const again = savedQuoteMessage(savedQuote.quote_number, r.miss, t);
                const next = r.miss;
                showAppToast(again.message, 'error', { label: t('Try again'), onClick: () => tryAgain(next, r.eventId) });
              } else showAppToast(t('Date held. Quote {number} is complete.', { number: savedQuote.quote_number }), 'success');
              setMembersRefreshKey(prev => prev + 1);
              refetchEvents().catch(() => {});
              refetchExpandedQuotes();
            };
            showAppToast(said.message, 'error', { label: t('Try again'), onClick: () => tryAgain(first, gigId || null) });
          } else if (!templateTasks?.length || gigId) {
            // Dec 20 feedback 113: the saved quote opens from its toast.
            const savedQuoteId = String(savedQuote.id);
            const savedToast = createdToast(t, 'quote', () => runGuarded(() => { closeLayersFor("card"); setQuoteFocus(savedQuoteId); setExpandedCard("quotes"); }), { number: savedQuote.quote_number });
            // The sending screen opens over it: the toast waits for that to close, so it never covers a way to send.
            if (wantsShare && !ctx.openShare) toastAfterShareRef.current = savedToast;
            else setSaveToast(savedToast);
          } else {
            // Review M3: a to-do list with no date to hold it is said, not dropped in silence.
            setSaveToast(quoteSavedNotice(savedQuote.quote_number, { tasks: templateTasks?.length ?? 0, hasEvent: !!gigId }));
          }
          // Started from a to-do list: the quote's event gets its tasks.
          if (templateTasks?.length && gigId) {
            const { error: taskErr } = await syncEventTasks(
              gigId,
              quoteTodos(),
              q.eventDate || todayLocal(),
              [],
            );
            if (taskErr) setSaveToast({ message: t('Quote saved, but the to-do list was not added. Add it from the quote’s event.'), type: 'error' });
          }
          // Members get the hold card from the server (178): day, time
          // and place only, never the client or the fee.
          if (wantsShare) {
            const toShare = { ...q, id: savedQuote.id, quoteNumber: savedQuote.quote_number, status: 'DRAFT' } as typeof q;
            if (opts?.send) rememberSend(toShare, savedQuote.band_id, 'sent');
            if (ctx.openShare) ctx.openShare(toShare, !!opts?.send);
            else {
              setSharingAutoSend(!!opts?.send);
              setSharingQuote(toShare);
            }
          }
          refetchExpandedQuotes();
        }
      }
      setMembersRefreshKey(prev => prev + 1);
      refetchEvents().catch(() => {});
      if (refetchDashboard) refetchDashboard().catch(() => {});
    }
    } finally {
      quoteSaveRunningRef.current = false;
      // Not saved, or an error on the way: a gig made for the quote doesn't stay without it.
      void (settleHold as ((saved: boolean) => Promise<void>) | null)?.(saved && !savedBefore);
    }
    return saved;
  };

  // The editor that just saved to ask the client: its close leaves the quote on screen, not the gig.
  const linkedQuoteAskedRef = useRef<typeof editingLinkedQuote>(null);
  /** Saves the quote edited from its event, and keeps the event in step. */
  const handleLinkedQuoteSave = async (q: Partial<AppQuote>, opts?: { share?: boolean; send?: boolean; base?: Partial<AppQuote>; ask?: boolean; acceptedOn?: string }) => {
    // `base`: the quote as it is now, with the edit put on top of it (QuoteCreationWizard).
    const editing = editingLinkedQuote && opts?.base ? { ...editingLinkedQuote, quote: opts.base as AppQuote } : editingLinkedQuote;
    // False: nothing was saved (the editor's leave question stays, with Try again).
    if (!editing || quoteSaveRunningRef.current) return false;
    // 12-20 #293: the fields of the quote the editor was opened on, never under another quote's id.
    // Review #7: said, and the editor closes (as when the quote could not be reloaded).
    if (q.id && q.id !== editing.quote.id) {
      setEditingLinkedQuote(null);
      setSaveToast({ message: t('This editor was showing another quote, so nothing was saved. Open the quote and make your change again.'), type: 'error' });
      return false;
    }
    quoteSaveRunningRef.current = true;
    try {
      // Only what changed, never the status the wizard was opened with (183).
      const updates = quoteUpdateRecord(q, editing.bandId, editing.quote);
      // Round 5: only a lineup changed in the wizard, checked against the one it opened with.
      // Round 6: the quote and that lineup in one call (185): neither without the other.
      const lineupEdit = changedQuoteLineup(q.musicians, editing.quote.musicians);
      const { data, lineup, error, lineupError } = lineupEdit
        ? await saveQuoteWithLineup(editing.quote.id, updates, lineupEdit, editing.quote.updatedAt)
        : { ...(await updateQuoteDB(editing.quote.id, updates, editing.quote.updatedAt)), lineup: null, lineupError: null };
      if (error || !data) {
        // Changed by someone else since: the editor compares, and saves again or asks.
        if (isQuoteMovedError(error)) return 'moved' as const;
        if (isLineupChangedError(error)) {
          // Nothing was saved: the wizard opens again on the quote and lineup as stored now.
          const fresh = await getQuoteDB(editing.quote.id);
          if (!fresh.data) {
            // Not reloaded (r9): the wizard would keep the old lineup, so it closes.
            setEditingLinkedQuote(null);
            setSaveToast({ message: t('Someone else changed this quote’s lineup meanwhile, so nothing was saved, and the quote could not be reloaded. Close it and open it again.'), type: 'error' });
            return false;
          }
          setEditingLinkedQuote({ ...editing, quote: dbQuoteToAppQuote(fresh.data as any) });
          setLinkedQuoteWizardKey((k) => k + 1);
          setSaveToast({ message: t('Someone else changed this quote’s lineup meanwhile, so nothing was saved. The quote now shows the lineup as it is: make your change again.'), type: 'error' });
          return false;
        }
        // The wizard stays open with what was typed.
        setSaveToast({ message: userMessage(error, t('Quote not saved')), type: 'error' });
        return false;
      }
      // The lineup is saved with the quote and the gig on hold, in one go (185).
      let roster = editing.quote.musicians;
      let gigConfirmed = false;
      if (lineupEdit) {
        const notSaved = quoteAfterLineupNotSaved<AppQuote>(editing.quote, dbQuoteToAppQuote(data as any) as AppQuote, { lineup, error: lineupError });
        if (notSaved || !lineup) {
          // A database before round 6's 185: the quote was saved alone; saving again saves the lineup.
          setSaveToast({ message: t('Quote saved, but the lineup was not. Open the quote to add it again.'), type: 'error' });
          // Review (2nd) M2: the quote IS saved but the typed lineup is not: false keeps the leave
          // question open ("Not saved"), so the lineup is never lost. The baseline moves to the
          // saved quote first, so the next Save retries only the lineup. The device draft stays.
          if (notSaved) setEditingLinkedQuote({ ...editing, quote: notSaved });
          return false;
        }
        roster = dbQuoteToAppQuote({ ...(data as any), musicians: lineup.musicians }).musicians;
        gigConfirmed = lineup.confirmed;
        if (lineup.synced) clearLineupOwed(editing.quote.id);
      }
      // The event shows the quote's date, time, place, client and fee, as
      // saved (round 6: the row the database returns, with its own totals
      // and another admin's changes; never the wizard's copy).
      const merged = { ...q, ...dbQuoteToAppQuote(data as any) } as AppQuote;
      // The day and times only while the gig is still a hold: one confirmed
      // meanwhile (by anyone, lineup changed or not) keeps them, or 258 would
      // ask everyone again (third and fourth reviews of 5363f52c3/838eae09f).
      // One write either way; the user is told when the gig kept its own.
      const { error: eventErr, heldBack } = await updateLinkedQuoteEvent(editing.eventId, {
        title: merged.eventName || merged.clientName || t('Quote Event'),
        venue_name: merged.venueName || null,
        venue: merged.venueName || null,
        venue_city: merged.venueCity || null,
        venue_address: merged.venueAddress || null,
        indoor_outdoor: merged.indoorOutdoor || null,
        fee: Number((data as any)?.total) || 0,
        client_name: merged.clientName || null,
      }, { event_date: merged.eventDate, start_time: merged.eventTimeStart || null, end_time: merged.eventTimeEnd || null },
      { quoteId: editing.quote.id, now: merged, before: editing.quote });
      const saved = { ...q, ...dbQuoteToAppQuote(data as any), musicians: roster } as AppQuote;
      setEditingLinkedQuote(null);
      // 12-20 case 7: saved, its gig shows again (updated as the list catches up).
      if (opts?.ask) {
        // "Ask the client about the change": the quote, with its question ready.
        linkedQuoteAskedRef.current = editingLinkedQuote;
        closeLayersFor('card');
        setQuoteFocus(editing.quote.id);
        setExpandedCard('quotes');
      } else returnToEvent(editing.eventId);
      setSaveToast(linkedQuoteSaveToast({ eventError: eventErr, lineupKept: gigConfirmed, heldBack, acceptedOn: opts?.acceptedOn }, t));
      // Already sent with the client link: the page shows the new version.
      // Point 10: then the next step, once it does: the update sheet for a
      // quote the client already has (emailing it by itself on Send to client).
      if (opts?.send) rememberSend(saved, editing.bandId, saved.status === 'DRAFT' ? 'sent' : 'updated');
      republishClientQuote(saved as any, editing.bandId, realBand?.name || 'Band', editing.quote.clientName).then((republished) => {
        const { data: version, error: pubError, newRecipient } = republished;
        if (pubError && isGigMismatchError(pubError)) {
          // Re-audit #1, round 3: the gig did not follow the quote: nothing published. A confirmed
          // gig never follows a quote, so saving again would loop: fix it from the gig (fourth review).
          setSaveToast({ message: t('This quote and its gig have different dates or times. Change the date or time from the gig itself, or set the quote to the gig’s, then send it again.'), type: 'error' });
        } else if (pubError) setSaveToast({ message: t('The client page could not be updated. Try again.'), type: 'error' });
        else if (newRecipient) setSaveToast({ message: t('New client, new link: the old one no longer works. Send the quote to the new client.'), type: 'success' });
        else if (version && version > 1) setSaveToast({ message: t('The client’s page now shows version {n}.', { n: version }), type: 'success' });
        const step = shareStepAfterEdit(opts, republished);
        if (!step) return;
        setSharingKind(step.kind);
        setSharingAutoSend(step.autoSend);
        setSharingQuote(saved);
      });
      refetchExpandedQuotes();
      refetchEvents().catch(() => {});
      if (refetchDashboard) refetchDashboard().catch(() => {});
    } finally {
      quoteSaveRunningRef.current = false;
    }
  };

  // A date deleted on its own back in the series (undo toast, the cancelled
  // date's banner, "Deleted dates"; Claude #297 r5 minor 5).
  const handleRestoreDate = async (date: string | null | undefined, eventId?: string | null) => {
    const id = eventId ?? selectedEvent?.eventId;
    const { error, skipDates } = await restoreAndTell({ bandId: selectedEvent?.band_id, eventId: id, date }, () => restoreRehearsalDate(id, date));
    if (error) {
      setSaveToast({ message: userMessage(error, t('The date was not restored')), type: 'error' });
      return;
    }
    // The open detail shows the date as on again at once.
    if (skipDates) {
      setSelectedEvent((prev: any) => prev && prev.eventId === id && prev.recurrence_rule
        ? { ...prev, recurrence_rule: { ...prev.recurrence_rule, skip_dates: skipDates }, skippedOccurrence: undefined }
        : prev);
    }
    setSaveToast({ message: t('Rehearsal date restored'), type: 'success' });
    refetchEvents();
    refetchDashboard?.();
  };

  // A repeating rehearsal's "Upcoming dates" (owner request Dec 15): open
  // another date of the series on the same page.
  const handleOpenSeriesDate = (date: string) => {
    if (!selectedEvent?.eventId) return;
    // One id per date, as the Calendar's and Home's dates (uuidToNumericId).
    // Where the series starts goes along: without it an edit of this date would read as the first one's.
    const start = selectedEvent.seriesDate ?? selectedEvent.date;
    void openEventCard({ ...selectedEvent, id: uuidToNumericId(`${selectedEvent.eventId}-occ-${date}`), date, seriesDate: start === date ? undefined : start });
  };
  // One date changed on its own: the page on it would now say "This date was canceled" (it left the
  // series). It closes, and the new single rehearsal opens in its place.
  const handleDateAlone = (id: string, from: string) => {
    const seriesId = selectedEvent?.eventId;
    closeEveryCopy(nav, 'event', (e) => !!seriesId && (e as EventData).eventId === seriesId && (e as EventData).date === from);
    void navigateToEvent(id);
  };
  // …and cancel one date alone: the page stays on the series, Undo in the toast.
  const handleCancelSeriesDate = async (date: string) => {
    const seriesId = selectedEvent?.eventId;
    if (!seriesId || !selectedEvent) return;
    haptic.delete();
    const { error } = await deleteRehearsalDate({ ...selectedEvent, date });
    if (error) {
      setSaveToast({ message: userMessage(error, t('The date was not canceled')), type: 'error' });
      return;
    }
    setSelectedEvent((prev: any) => prev && prev.eventId === seriesId && prev.recurrence_rule
      ? { ...prev, recurrence_rule: withSkippedDate(prev.recurrence_rule, date) }
      : prev);
    if (selectedEvent.band_id) void tellSubsNotEmailed({ what: 'skipped', bandId: selectedEvent.band_id, eventId: seriesId, date, whenLabel: rehearsalWhen(date) });
    setSaveToast({
      message: t('Rehearsal date canceled'),
      type: 'success',
      action: { label: t('Undo'), onClick: () => handleRestoreDate(date, seriesId) },
    });
    refetchEvents();
    refetchDashboard?.();
  };

  // Home's "This series ends … · Extend" (owner request Dec 15): 3 more
  // months past its last date, the same kind of end.
  const handleExtendSeries = async (eventId: string) => {
    const series = eventsRef.current.find((e) => e.eventId === eventId && e.is_recurring && e.recurrence_rule);
    const start = series?.date;
    if (!series || !start) return;
    const rule = withSeriesEnd(series.recurrence_rule, extendedSeriesEnd(start, series.recurrence_rule), start);
    // Moved, or ended elsewhere, by another admin meanwhile: asked, never written over (second audit E1).
    const out = await saveRowAsking(eventId, series.title || '', { updates: { recurrence_rule: rule }, opened: openedRow(series as EditableEvent) });
    if (out && out.kind !== 'saved') {
      setSaveToast({ message: t('The series could not be extended. Try again.'), type: 'error' });
      return;
    }
    if (!out || !('recurrence_rule' in out.edit.updates)) {
      refetchEvents();
      return;
    }
    haptic.confirm();
    setSaveToast({ message: t('Series extended to {date}', { date: dateName(new Date(`${String(rule.until).slice(0, 10)}T12:00:00`), { month: 'short', day: 'numeric' }) }), type: 'success' });
    refetchEvents();
    refetchDashboard?.();
  };

  const handleEventDelete = async (scope?: 'date' | 'series', subs?: DeputyRequestContext, inside?: GigInside) => {
    if (!selectedEvent?.eventId) return;
    // Another event opened while this one was being deleted stays open.
    const deletedId = selectedEvent.eventId;
    // One date of a repeating rehearsal: its other dates have the same id, and stay.
    const onlyDay = scope === 'date' ? selectedEvent.date : null;
    const closeDeleted = () => {
      if (!isOpenEvent(deletedId)) return;
      closeEveryCopy(nav, 'event', (e) => (e as EventData).eventId === deletedId && (!onlyDay || (e as EventData).date === onlyDay));
    };
    haptic.delete();
    try {
      if (scope === 'date') {
        // One date of a repeating rehearsal: the series and its notes stay (audit 05 #4).
        // No band or no date: refused with a message, never the whole series.
        const { error } = await deleteRehearsalDate(selectedEvent);
        if (error) throw error;
        // Undo right away (Claude #297 r5 minor 5); later, Restore in the
        // series' "Deleted dates".
        const seriesId = selectedEvent.eventId;
        const deletedDay = selectedEvent.date;
        if (selectedEvent.band_id) void tellSubsNotEmailed({ what: 'skipped', bandId: selectedEvent.band_id, eventId: seriesId, date: deletedDay, whenLabel: rehearsalWhen(deletedDay) });
        setSaveToast({
          message: t('Rehearsal date canceled'),
          type: 'success',
          action: { label: t('Undo'), onClick: () => handleRestoreDate(deletedDay, seriesId) },
        });
        refetchEvents();
        refetchDashboard?.();
        closeDeleted();
        return;
      }
      if (String(selectedEvent.status).toUpperCase() !== 'QUOTE') {
        const { band_id: bandId, status, setlistId, title } = selectedEvent;
        const out = await sendOrKeep(
          'delete_event',
          {
            asSeen: true, at: new Date().toISOString(), eventId: deletedId, title, status, setlistId, subs,
            opened: await openedForOff(deletedId, openedRow(selectedEvent as EditableEvent), selectedEvent.fromPack),
            inside: await insideForOff(deletedId, setlistId, inside),
            lineup: await lineupForOff(deletedId, eventMembersMap[deletedId]?.map((m) => m.userId) ?? (lineupsRead.ids.has(deletedId) ? [] : undefined)),
            ...(bandId ? {} : { personalOf: user?.id }),
          },
          async () => {
            if (bandId) return void (await deleteBandEvent({ eventId: deletedId, status, setlistId }));
            const { error } = await deletePersonalGig(deletedId, user?.id);
            if (error) throw error;
          },
          user?.id,
          { late: () => void fireTellAfterDelete(deletedId) },
        );
        if ('kept' in out) {
          setSaveToast({
            message: t('{title} is deleted when you’re back online.', { title }),
            type: 'info',
            duration: 8000,
            action: {
              label: t('Undo'),
              onClick: async () => {
                const undone = await undoGigOff('delete_event', deletedId);
                const say = (now: Undone) => {
                  if (now === 'off') void fireTellAfterDelete(deletedId);
                  if (now === 'back') disarmTellAfterDelete(deletedId);
                  setSaveToast(
                    now === 'back' ? { message: t('Not deleted. It’s back in your calendar.'), type: 'success' }
                    : now === 'off' ? { message: t('Too late: it was already deleted.'), type: 'error' }
                    : { message: t('No answer yet: it may be deleted already. It’s checked again as soon as the server answers.'), type: 'info', duration: 8000 },
                  );
                  refetchEvents();
                };
                say(undone);
                if (!undone) void undoSettled('delete_event', deletedId).then((now) => now && say(now));
              },
            },
          });
          refetchEvents();
          closeDeleted();
          return;
        }
      } else {
        // The quote that holds a quote date goes with it; a gig keeps its quote
        // as a record. Dec 20 feedback #114: a quote that could not go is said.
        const { quoteLeft: left } = await deleteBandEvent({
          eventId: selectedEvent.eventId,
          status: selectedEvent.status,
          quoteId: selectedEvent.quoteId,
          setlistId: selectedEvent.setlistId,
        });
        refetchExpandedQuotes?.();
        if (left) {
          refetchEvents();
          refetchDashboard?.();
          // The sheet opens over the detail, then the detail goes beneath it.
          setQuoteLeft(left);
          closeDeleted();
          return;
        }
      }
      setSaveToast({ message: t('Event deleted'), type: 'success' });
      // Review of #736, M3: the booked subs our email did not reach.
      void fireTellAfterDelete(selectedEvent.eventId);
      refetchEvents();
      refetchDashboard?.();
    } catch (err: any) {
      console.error('Delete error:', err);
      setSaveToast({
        message: isOfflineError(err)
          ? t('No connection. Try again when you are online.')
          : userMessage(err, t('Not deleted')),
        type: 'error',
      });
      return; // keep the detail open
    }
    closeDeleted();
  };

  // Dec 20 feedback #75: "Cancel gig" keeps the gig, its lineup, money and
  // notes; the lineup is told (178/290). Undo, or "Put the gig back", sets it
  // on again and the lineup is told it is back on (290).
  /** The open gig and the lists, cancelled or on again. */
  const showGigAs = (eventId: string, cancelled: boolean) => {
    setSelectedEvent((cur) => (cur?.eventId && realEventId(cur.eventId) === eventId ? { ...cur, cancelled, status: cancelled ? 'DRAFT' : 'CONFIRMED' } : cur));
    refetchEvents();
    refetchDashboard?.();
  };
  const setGigStatus = async (eventId: string, to: 'confirmed' | 'cancelled') => {
    const outcome = await changeGigStatus(eventId, to);
    if (outcome === 'done') return;
    if (outcome === 'changed') {
      // The row is something else now (a quote again): the open page is stale.
      closeEveryCopy(nav, 'event', (e) => (e as EventData).eventId === eventId);
      refetchEvents();
      refetchDashboard?.();
      throw new UserError(t('This gig changed meanwhile. Open it again.'));
    }
    if (outcome === 'already') {
      showGigAs(eventId, to === 'cancelled');
      throw new UserError(to === 'confirmed' ? t('Already back on.') : t('Already canceled.'));
    }
    throw new UserError(t('Only band admins can do this.'));
  };
  const handleGigRestore = async (id: string, about?: DeputyRequestContext) => {
    // Made with no signal and sent since: by its real id.
    const eventId = realEventId(id);
    const ctx = about && { ...about, eventId };
    // Cancelled with no signal and not sent yet: nobody was told, it is simply not cancelled.
    if (await waitingAction('cancel_gig', { eventId })) {
      const undone = await undoGigOff('cancel_gig', eventId);
      const off = (more = '') => ({ message: `${t('This gig was canceled')}${more}`, type: 'info' as const, duration: 12000, action: { label: t('Put the gig back'), onClick: () => handleGigRestore(eventId, ctx) } });
      const say = async (now: Undone) => {
        // Went off with no answer, so nobody was asked about the booked subs.
        const subs = now === 'off' ? await listDeputyRequests(eventId) : null;
        const unasked = subs && (subs.error || subs.data.length > 0);
        if (now === 'back') {
          showGigAs(eventId, false);
          setSaveToast({ message: t('Gig back on. Nobody was told it was off.'), type: 'success' });
          return;
        }
        refetchEvents();
        // Off, found later: maybe another admin's choice, so it is not put back without asking.
        setSaveToast(
          now === 'gone' ? { message: t('This gig was deleted meanwhile.'), type: 'info', duration: 8000 }
          : now === 'off' ? off(unasked ? `. ${t('Couldn’t check the booked subs: tell them about the change yourself.')}` : '')
          : { message: t('No answer yet: the gig may be off already. It’s checked again as soon as the server answers.'), type: 'info', duration: 8000 },
        );
      };
      if (undone !== 'off') {
        void say(undone);
        if (!undone) void undoSettled('cancel_gig', eventId).then((now) => now && say(now));
        return;
      }
      // It had gone off already: put back on as any other, and whoever was told hears it.
    }
    const tellSubs = await (ctx ? readSubsBeforeBackOn(ctx) : readSubsBeforeBackOnById(eventId, (id) => realBands?.find((b) => b.id === id)?.name));
    try {
      await setGigStatus(eventId, 'confirmed');
    } catch (err) {
      setSaveToast({ message: userMessage(err, t('Could not put the gig back.')), type: 'error' });
      return;
    }
    putBackByHand(eventId);
    showGigAs(eventId, false);
    // A booked sub our email doesn't reach would go on believing it is off: as for a cancel.
    const told = await tellSubs();
    if (told === 'asked') return;
    if (told === 'unread') {
      setSaveToast({ message: t('Couldn’t check the booked subs: tell them about the change yourself.'), type: 'info', duration: 8000 });
      return;
    }
    setSaveToast({ message: t('Gig back on. The lineup is told.'), type: 'success' });
  };
  // "Put the gig back" from a message: a gig cancelled while it was being edited.
  putGigBackRef.current = handleGigRestore;
  const handleGigCancel = async (ctx?: DeputyRequestContext) => {
    const ev = selectedEvent;
    if (!ev?.eventId || !ev.band_id) return;
    const eventId = ev.eventId;
    let tellSubs = null as Awaited<ReturnType<typeof readSubsBeforeCancel>> | null;
    try {
      const out = await sendOrKeep(
        'cancel_gig',
        { eventId, title: ev.title, subs: ctx, opened: await openedForOff(eventId, openedRow(ev as EditableEvent), ev.fromPack) },
        async () => {
          tellSubs = ctx ? await readSubsBeforeCancel(ctx) : null;
          await setGigStatus(eventId, 'cancelled');
        },
        user?.id,
        { late: () => void tellSubs?.() },
      );
      if ('kept' in out) {
        haptic.confirm();
        showGigAs(eventId, true);
        setSaveToast({
          message: t('Canceled on this device. The lineup is told when you’re back online.'),
          type: 'info',
          duration: 8000,
          action: { label: t('Undo'), onClick: () => handleGigRestore(eventId, ctx) },
        });
        return;
      }
    } catch (err) {
      setSaveToast({ message: userMessage(err, t('Could not cancel the gig.')), type: 'error' });
      return;
    }
    haptic.confirm();
    showGigAs(eventId, true);
    // The booked subs our email doesn't reach (case 194): their sheet, with no toast over it.
    const told = tellSubs ? await tellSubs() : 'none';
    if (told === 'asked') return;
    if (told === 'unread') {
      setSaveToast({ message: t('Couldn’t check the booked subs: tell them about the change yourself.'), type: 'info', duration: 8000 });
      return;
    }
    setSaveToast({
      message: t('Gig canceled'),
      type: 'success',
      action: { label: t('Undo'), onClick: () => handleGigRestore(eventId, ctx) },
    });
  };

  // Opens (or creates) the event's own chat with its lineup.
  const handleEventChat = async () => {
    if (!selectedEvent) return;
    const ev = selectedEvent;
    if (isSolo || !ev.eventId || !ev.band_id) {
      setSaveToast({ message: t('Event chats are available for band events.'), type: 'info' });
      return;
    }
    // No signal: the chat kept on this device opens, as from the Chat tab (Dec 25). Asking the
    // server for it, as below, only failed.
    const kept = eventChatInList(convertedChatsRef.current, ev.eventId);
    const openKept = (c: ChatItem) => setSelectedChat({ ...c, unread: 0 });
    if (kept && !isOnline) {
      openKept(kept);
      return;
    }
    // Still a quote: the chat stays with the admins (members only get the hold card, 178).
    const lineup = isQuoteStageEvent(ev as any)
      ? []
      : (eventMembersMap[ev.eventId] || [])
          .map((m: any) => m.userId)
          .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0);
    const { data: chat, error } = await createChatService({
      type: 'event',
      name: ev.title,
      band_id: String(ev.band_id),
      event_id: ev.eventId,
      participant_ids: lineup,
    });
    // The signal went while asking.
    if (kept && error && isOfflineError(error)) {
      openKept(kept);
      return;
    }
    if (error || !chat) {
      setSaveToast({ message: chatErrorMessage(error, t('Could not open the event chat.')), type: 'error' });
      return;
    }
    // In front of the gig, which stays (beside it on two panes): Back
    // returns to the gig (6).
    refetchChats?.();
    const name = ev.title || t('Event chat');
    // Waited for: until it is open, the gig's page takes no second press.
    await new Promise((done) => setTimeout(done, 100));
    setSelectedChat({
      id: Date.now(),
      uuid: chat.id,
      type: 'event' as ChatType,
      name,
      initials: name.split(' ').map((w: string) => w[0]).join('').slice(0, 2).toUpperCase(),
      lastMessage: '',
      time: 'now',
      unread: 0,
      status: 'received',
    } as ChatItem);
  };

  const handleConfirmQuote = async (targetEvent?: EventData) => {
    const ev = targetEvent || selectedEvent;
    if (!ev?.eventId) return;

    try {
      // Codex delta 12-17 (H8): an accepted quote confirms at its accepted total and currency.
      const { eventType: nextEventType, changed, undo, lineupError } = await confirmQuoteEventAsGig({ eventId: ev.eventId });

      // Optimistically update the open detail modal so it transforms into a gig
      setSelectedEvent(prev => {
        if (!prev || prev.eventId !== ev.eventId) return prev;
        return {
          ...prev,
          status: 'CONFIRMED',
          eventType: nextEventType,
          color: 'bg-accent-gig text-accent-gig-foreground',
        };
      });

      // Show confirmation toast with instant 1-tap UNDO action. Codex loop r3
      // #6: already a gig (another device confirmed or played it): no Undo,
      // which would turn someone else's gig back into a quote.
      setSaveToast(
        changed
          ? {
              message: lineupError ? t('The gig is confirmed, but its lineup was not added. Add the musicians in the gig.') : t('Quote confirmed as Gig!'),
              type: lineupError ? 'error' : 'success',
              duration: 8000,
              action: {
                label: t('UNDO'),
                onClick: () => handleRevertQuote(ev, undo),
              },
            }
          : { message: t('This date was already confirmed as a gig.'), type: 'info' },
      );

      // On the Quotes filter the new gig would vanish ("QUOTES 0", 86): back to All, where it shows.
      if (['QUOTE', 'QUOTES'].includes(String(eventFilter).toUpperCase())) {
        setEventFilter('ALL');
      }

      // Realign in background
      if (refetchEvents) await refetchEvents();
      setMembersRefreshKey(prev => prev + 1);
      if (refetchDashboard) await refetchDashboard();
      // Home's quote figures read the quotes list (12-20 #155): it follows the new status too.
      refetchExpandedQuotes?.();
    } catch (err: any) {
      console.error('Failed to confirm quote:', err);
      setSaveToast({
        message: isOpenOfferError(err)
          ? t('The client can still choose an option on their page. Wait for their choice, or turn off the quote’s link first.')
          : t('Could not confirm the quote. Check your connection and try again.'),
        type: 'error',
      });
    }
  };

  const handleRevertQuote = async (targetEvent?: EventData, undo?: GigConfirmUndo | null) => {
    const ev = targetEvent || selectedEvent;
    if (!ev?.eventId) return;

    try {
      // Tentative is what makes it a quote again; the type (wedding,
      // corporate…) stays. Run-4 #4: one server step (264), only while it is
      // still the gig this confirm made, and a quote the client accepted on
      // their page keeps its acceptance; one the band marked accepted goes
      // back to Viewed / Sent / Draft.
      // 12-20 #144 #161: Event Detail's "Revert to quote" (no record) goes through 294's step,
      // which brings back a yes the band recorded itself and says why when it can't.
      const reverted = undo ? { undone: await unconfirmQuoteEvent({ eventId: ev.eventId }, undo) } : await revertEventToQuote({ eventId: ev.eventId });
      if (!reverted.undone) {
        // Codex r8 #4: the toast's Undo was refused (the date or its quotes changed since that confirm).
        setSaveToast({
          message: undo
            ? t('This quote changed meanwhile (another client, or another admin). Close this and open the quote again.')
            : revertRefusalText('reason' in reverted ? reverted.reason : undefined, t),
          type: 'error',
        });
        if (refetchEvents) await refetchEvents();
        return;
      }

      // Optimistically update the open detail modal so it transforms back into a quote
      setSelectedEvent(prev => {
        if (!prev || prev.eventId !== ev.eventId) return prev;
        return {
          ...prev,
          status: 'QUOTE',
          color: 'bg-accent-quote text-accent-quote-foreground',
        };
      });

      setSaveToast({ message: revertDoneText('quoteKept' in reverted ? reverted.quoteKept : false, t), type: 'info' });

      // If user was on Gigs filter, switch back to Quotes
      if (eventFilter === 'GIGS') {
        setEventFilter('QUOTE');
      }

      // Realign in background
      if (refetchEvents) await refetchEvents();
      setMembersRefreshKey(prev => prev + 1);
      if (refetchDashboard) await refetchDashboard();
      refetchExpandedQuotes?.();
    } catch (err: any) {
      console.error('Failed to revert quote:', err);
      setSaveToast({ message: t('Could not turn it back into a quote. Check your connection and try again.'), type: 'error' });
    }
  };

  // Another event while the open gig has setlist changes not saved: ask first.
  const handleEventCardClick = (event: EventData) => {
    // A tap on a gig: an earlier one still loading stays closed (25).
    eventOpenSeqRef.current += 1;
    if (selectedEvent && eventKeyOf(selectedEvent) === eventKeyOf(event)) return void openEventCard(event);
    runGuarded(() => void openEventCard(event));
  };
  const openEventCard = (event: EventData) => {
    // A date on hold: its sheet (day, time, place and the answers).
    if (event.holdOf) {
      setHoldSheetEventId(event.holdOf.eventId);
      return;
    }
    // Another band's, with me as a sub: Sub gigs, on it.
    if (event.subOf) return openSub(event.subOf.requestId);
    // A saved draft: its own sheet (only the author has it).
    if (event.draftId) {
      setPreviewDraftId(event.draftId);
      return;
    }
    // If not admin of the event's band, verify user is added to this event before opening
    if (!isAdminOfBand(event.band_id) && user?.id && event.eventId) {
      const cached = eventMembersMap[event.eventId] || [];
      // I said no to it: its sheet, with the way to change my mind.
      if (cached.some((m) => m.userId === user.id && m.status === 'declined')) return openDeclined(event);
      const isMember = cached.some(m => m.userId === user.id && m.status !== 'declined');
      // Not in its lineup, but asked to do something for it: it opens. Someone who said no stays out.
      const asked = !cached.some(m => m.userId === user.id) && haveTodoOn(user.id, event.eventId);
      if (cached.length > 0 && !isMember && !asked) {
        return; // Member is not added to this event
      }
    }
    // A later date of a series (Calendar, Home): remember where the series
    // starts, so editing that date does not move it (Codex #297).
    const series = event.eventId && !event.seriesDate && event.is_recurring
      ? eventsRef.current.find((e) => e.eventId === event.eventId)
      : undefined;
    if (series?.date && series.date !== event.date) event = { ...event, seriesDate: series.date };
    // Asked for again while it is open: its answer is read again (opened or back in front, it is read by itself).
    const open = layerIn(topOf(nav.now()), 'event')?.arg as EventData | undefined;
    setSelectedEvent(event);
    markOpenEvent(eventKeyOf(event));
    if (event.eventId && open?.eventId === event.eventId) void pageAnswers.reload(event.eventId);
  };
  /** The user's answer to a gig, for its page. */
  const readPageAnswer = async (eventId: string, me: string, known: PageAnswer | undefined): Promise<PageAnswer> => {
    // Taken as this read begins: what the lineup says after it is newer than it.
    const lineupNews = lineupNewsRef.current.delete(eventId);
    const fetched = await getUserEventMembership(eventId, me);
    if (fetched.error) answerUnreadRef.current.add(eventId);
    else answerUnreadRef.current.delete(eventId);
    if (fetched.error && lineupNews) lineupNewsRef.current.add(eventId);
    // An answer given with no signal still waiting: it is the answer shown,
    // with a line saying it goes out on reconnect (C-14).
    // (An answer from the inbox has no row id yet: it is the event's.)
    // No signal: the row this page showed or the one this phone has in its lineup, so it can still be answered (final audit #13).
    const pending = fetched.data || fetched.error ? await pendingRsvps().catch(() => [] as QueuedRsvp[]) : [];
    // No membership: null, which hides the answers.
    const { membership, waiting } = openedMembership(eventId, me, fetched, eventMembersMapRef.current[eventId], pending, known?.membership, lineupNewsRef.current.has(eventId));
    return { membership, waiting: waiting ? waiting.status : null };
  };
  handleEventCardClickRef.current = handleEventCardClick;
  // The gig opened in Stage mode: later visits open it normally.
  useEffect(() => {
    if (stageIsFor(selectedEvent)) setStageOnOpen(null);
    if (feeOnOpen && selectedEvent?.eventId === feeOnOpen) setFeeOnOpen(null);
    if (livePackIsFor(selectedEvent)) setLivePackOnOpen(null);
  }, [stageOnOpen, feeOnOpen, livePackOnOpen, selectedEvent]);

  // The offline bar pushes the page down: it comes and goes with the next one. With two pages side by
  // side, the one on the left: a row tapped there opens the other and stays where it is.
  const barPage = placeKey(twoPane ? { ...nav.top, detail: null, aside: null } : nav.top);
  const { say: sayOverPage, quiet: saidQuietly } = useSayOverPage(isOnline, setSaveToast);

  const toPractise = useToPractisePage();
  const toPractiseOpen = !!toPractise;
  // The music stops when the page it plays from is left (musicPlace.ts); Resume goes back there.
  useMusicHost({
    key: placeKey(nav.top),
    keyOf: (saved) => placeKey(topOf(saved as NavState)),
    bandId: realBand?.id ? String(realBand.id) : null,
    onScreen: nav.state,
    restore: (saved, then) =>
      runGuarded(() => {
        closeFrontsRef.current();
        forgetLeft(saved as NavState);
        nav.restore(saved as NavState);
        then();
      }),
  });
  useMusicCovered(
    isCreateEventOpen || !!editingLinkedQuote || showCreateBand || showPersonalGigModal || showProposeRehearsalModal || showRehearsalPollModal || !!bandFiles,
    // The availability poll is on one screen on a tablet, as a new gig is.
    formTakesAll({ open: isCreateEventOpen, editing: !!editingEventData, type: createEventType, wide: wideLayout }) || (showRehearsalPollModal && wideLayout),
  );
  pageInFrontRef.current = bandFiles
    ? () => openBandFiles(bandFiles.bandId)
    : toPractise
      ? () => openToPractise(toPractise.filter, toPractise.bandId)
      : null;
  // The gig of a notification can't open: its message has been seen, so the notification is read.
  useEffect(() => {
    if (!eventLoadError) return;
    unreadGigRef.current?.();
    unreadGigRef.current = null;
  }, [eventLoadError]);
  // Closed (its own ←, a form's Cancel, Back): the tab that only carried it goes too,
  // and the user is where they were. Before the next effect, which may bring it back.
  useEffect(() => {
    const { top } = nav;
    // A page opened since, not drawn yet: this place is no longer the one on screen.
    if (nav.now() !== nav.state) return;
    if (!top.carries || top.hub || top.over || (top.detail && !top.detail.own)) return;
    if (top.carries === 'bandFiles' ? bandFiles : isCreateEventOpen) return;
    const waiting = reopensRef.current[reopensRef.current.length - 1];
    if (waiting?.depth === nav.state.stack.length && waiting.goes === nav.goes.current) return;
    nav.back();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nav's functions are stable
  }, [nav.state, bandFiles, isCreateEventOpen]);
  // Back at the place a notification left: the page it closed is there again.
  useEffect(() => {
    const list = reopensRef.current;
    const { stack } = nav.state;
    for (let r = list[list.length - 1]; r; r = list[list.length - 1]) {
      if (stack.length > r.depth && r.goes === nav.goes.current) {
        r.left = true;
        return;
      }
      const here = stack.length === r.depth && r.goes === nav.goes.current && placeKey(topOf(nav.state)) === r.place;
      // Still loading: or it could not open, and its message is closed.
      if (here && !r.left && (eventLoadError || eventPendingUntilRef.current !== 0)) return;
      list.pop();
      if (here) {
        r.open();
        return;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nav's refs are stable
  }, [nav.state, eventLoadError]);
  /**
   * The member's own lineup row is still loading (weak signal) or could not
   * be read: say so and keep the event open instead of closing as if saved.
   */
  const rsvpNotLoaded = (): never => {
    const message = t('Could not load your answer. Check your connection.');
    setSaveToast({ message, type: 'error' });
    throw new UserError(message);
  };

  /** The gig's unread invites are answered now: read, so no pop-up asks again. */
  const settleInviteNotifications = (eventId: string | undefined) => {
    if (!eventId) return;
    markRowsRead((realNotifications || []).filter((n) => !n.read && n.type === "event_invite" && n.data?.event_id === eventId).map((n) => n.id));
  };


  /**
   * The admins hear the member's answer: right after it is saved, or when
   * an answer given with no signal reaches the server (C-14). Whether they did
   * comes back (12-20 #288, src/lib/answerNotice.ts): the member is told either way.
   */
  const tellAdminsOfAnswer = async (r: QueuedRsvp): Promise<AnswerNoticeOutcome> => {
    settleInviteNotifications(r.eventId);
    if (!r.eventId || !user?.id) return { kind: 'none' };
    const memberName = personName({ full_name: profile?.full_name || user.user_metadata?.full_name, email: user.email }, "Member");
    // The event's own band (the active one may be another band); its admins, not a
    // former admin who created it (Codex audit 12-17). Once per admin for this request (rev4 #7).
    return sendAnswerNotice(answerNoticeInput(r, { name: memberName, userId: user.id, bandId: realBand?.id }));
  };

  /** The green line once the admins were told: "dropped out" only after a Going (B-13). */
  const whoIsTold = (bandId?: string | null) => adminsToTell(realBands, bandId || realBand?.id, user?.id);
  const answerDoneText = (status: 'confirmed' | 'declined', previous?: string | null, bandId?: string | null, possible = false) =>
    // A yes to a date still possible says who is free, not who is in.
    status === 'confirmed' ? (possible ? adminsToldText(t, whoIsTold(bandId), t("You said you're free")) : t("You're confirmed!")) : declineNotice(previous) === 'dropout' ? t('You dropped out of this event.') : adminsToldText(t, whoIsTold(bandId), t("You can't make it"));

  /** An answer from the inbox, told to the admins (#288): null when they were (or nothing to tell), else how to send it again. */
  type NoticeFailed = { outcome: AnswerNoticeOutcome; retry: () => Promise<AnswerNoticeOutcome[]>; bandId: string; previous?: string | null };
  const tellInboxAnswer = async (input: Parameters<typeof sendAnswerNotice>[0]): Promise<NoticeFailed | null> => {
    const outcome = await sendAnswerNotice(input);
    return outcome.kind === 'failed' ? { outcome, retry: async () => [await sendAnswerNotice(input)], bandId: input.bandId, previous: input.previousStatus } : null;
  };

  /**
   * The answer is done (#288): `done` in green once the admins were told; when they weren't,
   * "Your answer is saved. Emma wasn't told yet." with Try again (the same request: told once).
   */
  const sayAnswerDone = (outcomes: AnswerNoticeOutcome[], done: string, bandId: string | undefined, retry: () => Promise<AnswerNoticeOutcome[]>) => {
    // Named only for this band (no band: the event's creator is told, unnamed).
    const names = bandId && bandId === realBand?.id ? adminNamesToTell(realBand?.members, user?.id) : [];
    const toast = answerDoneToast(t, outcomes, done, names);
    const shown = {
      message: toast.message,
      type: toast.type,
      ...(toast.duration ? { duration: toast.duration } : {}),
      ...(toast.retry ? { action: { label: t('Try again'), onClick: async () => sayAnswerDone(await retry(), done, bandId, retry) } } : {}),
    };
    answerToasts.add(shown);
    setSaveToast(shown);
  };

  /**
   * An answer from the inbox's invite sheet with no signal (Codex audit 12-17, 04 #8): kept on
   * this phone by event and sent on reconnect, as the sheet says (its row is found then). False
   * when online: the caller sends it now. Throws (the sheet shows why) when it couldn't be kept.
   */
  /**
   * What an inbox answer keeps for later (Codex audit 12-17, 04 #8, rev4 of #703 #6): the day and
   * time the sheet showed, checked as they are before it is sent (H12); the row as this phone read
   * it and the invitation answered: written over nothing newer, and not on a row made since (rev2 #4
   * #7); what the admins' notice needs.
   */
  const inviteAnswerMeta = (n: { data?: Record<string, unknown> | null; band_id?: string | null; created_at?: string | null }, at: InviteWhen, note?: string) => {
    const eventId = n.data?.event_id as string;
    const ev = inviteEventsRef.current.find((e) => e.eventId === eventId);
    const mine = (eventMembersMap[eventId] || []).find((m) => m.userId === user?.id);
    return {
      mine,
      meta: {
        eventId,
        title: (n.data?.event_title as string) || ev?.title,
        bandId: n.band_id || ev?.band_id || undefined,
        eventType: ev ? eventTypeOf(ev) : ((n.data?.event_type as QueuedRsvp['eventType']) || 'gig'),
        date: at.date,
        startTime: at.time ?? null,
        previousStatus: mine?.status,
        // As this phone has the row; no copy of it: an invitation not answered yet, as the inbox
        // shows it (rev6 #3: a row read later could be another device's newer answer).
        seenAt: mine?.respondedAt ?? null,
        invitedAt: n.created_at || undefined,
        series: at.series,
        // Case 116: the note waits with the answer and goes with it.
        ...(note ? { note } : {}),
      },
    };
  };

  /** An inbox answer kept on this phone (no signal, or no reply): shown now, sent on reconnect. */
  const showInviteAnswerKept = (eventId: string, status: 'confirmed' | 'declined', withNote = false) => {
    forgetUntoldFor(user?.id, eventId); // a newer answer: the older one's untold notice goes (#288)
    showOwnAnswer(eventId, status);
    if (status === 'declined') setOptimisticallyHiddenEventIds((prev) => [...prev, eventId]);
    else setOptimisticallyHiddenEventIds((prev) => prev.filter((id) => id !== eventId));
    setRsvpNotification(null);
    setRsvpPreset(undefined);
    setSaveToast({
      // Case 116: a note written with it waits too, and goes with it.
      message: withNote
        ? t("Saved on this device with your note. Both are sent when you're back online.")
        : status === 'confirmed'
        ? t("Saved on this device. Your yes will be sent when you're back online.")
        : t("Saved on this device. Your answer will be sent when you're back online."),
      type: 'info',
      duration: 6000,
    });
  };

  /**
   * An answer from the inbox's invite sheet with no signal (Codex audit 12-17, 04 #8): kept on
   * this phone by event and sent on reconnect, as the sheet says (its row is found then). False
   * when online: the caller sends it now. Throws (the sheet shows why) when it couldn't be kept.
   */
  const answerInviteOffline = async (n: import('@/lib/services/notifications').Notification, status: 'confirmed' | 'declined', shown?: InviteWhen, note?: string, keep = false): Promise<boolean> => {
    if (!keep && isOnline && (typeof navigator === 'undefined' || navigator.onLine !== false)) return false;
    // A residency is one answer for all its nights: it needs signal (Codex rev3 of #703 #1, delta 12-17 H11).
    const residencyRefusal = residencyOfflineRefusal(n.data);
    if (residencyRefusal) throw new InviteResponseError(residencyRefusal);
    const eventId = n.data?.event_id as string;
    const at = shown ?? inviteWhen(n.data, inviteEventsRef.current.find((e) => e.eventId === eventId));
    // Only for a day and time read from the event (the calendar on this phone), never the
    // notification's copy alone: the server could not check it (Codex rev2 of #703 #1).
    if (at.source !== 'event' || !at.date || !user?.id) throw new InviteResponseError(t('No connection. Try again when you are online.'));
    const { mine, meta } = inviteAnswerMeta(n, at, note);
    // For the account signed in now, kept in its queue only (rev4 #2).
    // Kept, it is checked against the row as this phone has it (none: never answered).
    const outcome = await queueOwnInviteAnswer({ owner: user.id, status, membershipId: mine?.memberId, meta: { ...meta, seenAt: meta.seenAt ?? null } });
    if (outcome.kind !== 'queued') throw new InviteResponseError(t('Could not send your RSVP. Please try again.'));
    showInviteAnswerKept(eventId, status, !!note);
    if (keep) requestSync();
    return true;
  };

  /**
   * Not written, and why (265): the event moved since the member opened it (H12), or the invitation
   * changed (invited again, answered elsewhere: rev2 #5 #7). They answer again.
   */
  const rsvpMovedText = (outcome: { kind: string; error?: unknown }, title?: string): string | undefined => {
    const code = outcome.kind === 'refused' ? (outcome.error as { code?: string } | undefined)?.code : undefined;
    if (code === 'BW_RSVP_DATE_MOVED') return t('{title} moved to a new date, so your answer wasn’t sent. Answer again for the new date.', { title: title || t('This event') });
    if (code === 'BW_RSVP_SUPERSEDED') return t('Your answer to {title} wasn’t sent: the invitation changed since. Open it to answer again.', { title: title || t('this event') });
    // Another account signed in while it was being sent (Codex rev4 of #703 #2): nothing was.
    if (code === 'BW_RSVP_OTHER_ACCOUNT') return t('Could not send your RSVP. Please try again.');
    return undefined;
  };

  /**
   * An inbox answer to an invitation, saved (the RSVP sheet's Send, and one tap on Going: case 115;
   * "I can play" on a new-date notice: case 76). `kept`: no signal, kept on this phone and said so;
   * `overtaken`: a newer answer given on this phone stands. Throws InviteResponseError (translated)
   * when nothing was saved. Closing the sheet and opening the event are the caller's.
   */
  const answerInvite = async (
    n: import('@/lib/services/notifications').Notification,
    status: 'confirmed' | 'declined',
    note: string | undefined,
    shown: InviteWhen | undefined,
    keep = false,
  ): Promise<{ kind: 'sent' | 'kept' | 'overtaken'; noticeFailed: NoticeFailed | null }> => {
    // The admins' notice, when it didn't go (#288): the caller says it, with Try again.
    let noticeFailed: NoticeFailed | null = null;
    const eventId = n.data?.event_id as string;
    if (!eventId || !user?.id) return { kind: 'sent', noticeFailed };
    if (await answerInviteOffline(n, status, shown, note, keep)) return { kind: 'kept', noticeFailed };
    // Saved first: on failure the sheet shows why and stays open,
    // and the admins are not told about an answer that isn't there.
    // A residency is one answer for the invite's nights (263), which tells the admins itself.
    // Only for dates read from the event, as any answer (Codex rev4 of #703 #3).
    const series = residencyInviteAnswer(n.data, status);
    if (series && shown?.source !== 'event') throw new InviteResponseError(t('We couldn’t check the date of this event, so your answer wasn’t sent. Try again.'));
    // Case 103: the night shown is sent with the answer; moved since, nothing is written.
    if (series) await respondToOwnResidencyInvite(series.seriesId, series.eventIds, series.cant, todayLocal(), n.id, shown?.nightsSeen ?? (shown?.date ? { [eventId]: shown.date } : undefined));
    const answer = series
      ? { kind: 'sent' as const, changed: false, previous: null, requestId: undefined }
      : await respondToOwnInvite(eventId, user.id, status, shown, inviteAnswerMeta(n, shown ?? { source: 'none' }, note).meta);
    // No reply: kept on this phone and sent again as itself (rev4 #6), the admins hear then.
    if (answer.kind === 'queued') {
      showInviteAnswerKept(eventId, status, !!note);
      return { kind: 'kept', noticeFailed };
    }
    // A newer answer given since on this phone stands: nothing more here.
    if (answer.kind === 'overtaken') return { kind: 'overtaken', noticeFailed };
    const { changed, previous, requestId } = answer;
    if (status === 'confirmed') {
      // Update eventMembersMap so the event card is immediately confirmed. Not for a
      // residency: its nights declined before stay declined (263), so the members are
      // read again below instead of guessed (final total audit 12-18 #5).
      if (!series) showOwnAnswer(eventId, 'confirmed');
      setOptimisticallyHiddenEventIds(prev => prev.filter(id => id !== eventId));
    } else {
      setOptimisticallyHiddenEventIds(prev => [...prev, ...(series ? series.cant : [eventId])]);
      showOwnAnswer(eventId, 'declined');
    }
    // Only a new answer is told (a second GOING sends nothing), to the band's
    // admins (Codex audit 12-17: was the creator only, a former admin after a handover).
    // A note is told with it, or on its own when the answer was already that one (cases 115, 116);
    // a residency's answer tells the admins itself (263), without the note.
    if (changed || note) {
      const memberName = personName({ full_name: profile?.full_name || user.user_metadata?.full_name, email: user.email }, "Member");
      // The date answered for, as the sheet showed it (rev2 #11), not the invitation's copy.
      // UX audit B-13: a no is a calm "can't make it" unless they had said Going.
      noticeFailed = await tellInboxAnswer({
        bandId: n.band_id || "", eventId, title: (n.data?.event_title as string) || "Event", eventType: (n.data?.event_type as string) || 'gig',
        date: answeredDate(shown, n.data), memberName, memberUserId: user.id, status, note, ...(shown?.series?.repeats ? { allDates: true } : {}),
        requestId: requestId ?? (changed ? undefined : newAnswerRequestId()),
        ...(!changed ? { previousStatus: status } : status === 'declined' ? { previousStatus: previous } : {}),
      });
    }
    if (n.id) markRowsRead([n.id]);
    setMembersRefreshKey(prev => prev + 1);
    refetchNotifications?.();
    refetchEvents();
    return { kind: 'sent', noticeFailed };
  };

  /**
   * Case 115 (Dec 20 feedback): Going in the inbox answers with one tap, the inbox stays on the
   * invitation. Case 76: "I can play" on a new-date notice the same way. False: it needs the sheet
   * (a residency's nights, a day not read from the event yet), and the caller opens it.
   */
  const quickAnswerInvite = async (n: import('@/lib/services/notifications').Notification, status: 'confirmed'): Promise<boolean | 'unsent'> => {
    const eventId = n.data?.event_id as string | undefined;
    if (!eventId || !user?.id || isResidencyInvite(n.data)) return false;
    const shown = inviteWhen(n.data, inviteEventsRef.current.find((e) => e.eventId === eventId));
    // Moved since the notice: never for a day or time it didn't show (review of #734, H1).
    if (shown.source !== 'event' || movedSinceNotice(n.data, shown)) return false;
    try {
      const { kind, noticeFailed } = await answerInvite(n, status, undefined, shown);
      const done = asksPossible(n.data) ? t("You said you're free") : shown.series?.repeats ? t("You're in for all its dates") : t("You're going");
      if (noticeFailed) sayAnswerDone([noticeFailed.outcome], done, noticeFailed.bandId, noticeFailed.retry);
      else if (kind === 'sent') setSaveToast({ message: done, type: 'success' });
      return kind === 'sent' ? true : 'unsent';
    } catch (err) {
      setSaveToast({ message: err instanceof InviteResponseError ? userMessage(err, '') : t('Could not send your RSVP. Please try again.'), type: 'error' });
      throw err;
    }
  };

  /**
   * 2.0: an answer given on a row (Home's Your turn, the inbox), once its Undo is over. The unread
   * invitation of that event is the one answered; without one (an invitation cleared or read
   * before), the event itself says what the answer is for. Rejects, having said why, when nothing
   * was saved: the row is as it was.
   */
  const rowInvite = (eventId: string) => rowInviteOf(eventId, realNotifications, inviteEventsRef.current);
  /** The day and time a row shows for an event, which is what its answer is for. */
  const rowWhen = (eventId: string, date?: string | null): InviteWhen =>
    inviteWhen(date ? { event_date: date } : null, inviteEventsRef.current.find((e) => e.eventId === eventId));
  const possibleDate = (eventId: string) => {
    const ev = inviteEventsRef.current.find((e) => e.eventId === eventId);
    return !!ev && eventTypeOf(ev) === 'quote';
  };
  const asksPossible = (data?: { tentative?: unknown; event_id?: unknown } | null) => {
    const ev = inviteEventsRef.current.find((e) => e.eventId === String(data?.event_id ?? ''));
    return invitePossible(data?.tentative, ev && (eventTypeOf(ev) === 'quote' ? 'QUOTE' : 'BOOKED'));
  };
  const sendRowAnswer = async (eventId: string, answer: RowAnswer, shown: InviteWhen): Promise<void> => {
    try {
      const { kind, noticeFailed } = await answerInvite(rowInvite(eventId), answer === 'yes' ? 'confirmed' : 'declined', undefined, shown);
      if (kind === 'sent') settleInviteNotifications(eventId);
      if (noticeFailed) sayAnswerDone([noticeFailed.outcome], answerDoneText(answer === 'yes' ? 'confirmed' : 'declined', noticeFailed.previous, noticeFailed.bandId, possibleDate(eventId)), noticeFailed.bandId, noticeFailed.retry);
    } catch (err) {
      setSaveToast({ message: err instanceof InviteResponseError ? userMessage(err, '') : t('Could not send your RSVP. Please try again.'), type: 'error' });
      throw err;
    }
  };
  // Sent 10 s after the tap: by the app as it is then, not as it was.
  const sendRowAnswerRef = useRef(sendRowAnswer);
  sendRowAnswerRef.current = sendRowAnswer;
  // ── "I can't" on a rehearsal that repeats: only that date, or all of them (355) ──
  const [askedDates, setAskedDates] = useState<(AskedDates & { pick: (which: WhichDates | null) => void }) | null>(null);
  /** The night a no is asked about; null: it doesn't repeat, or one date is left (one answer says it all). */
  const nightToAsk = (eventId: string, date?: string | null): string | null => {
    const ev = inviteEventsRef.current.find((e) => e.eventId === eventId);
    if (!ev || eventTypeOf(ev) !== 'rehearsal') return null;
    const night = nightAsked(ev, date, todayLocal());
    return night && cantOn((eventMembersMap[eventId] || []).find((m) => m.userId === user?.id), night) ? null : night;
  };
  const askWhichDates = (eventId: string, night: string) => new Promise<WhichDates | null>((resolve) =>
    setAskedDates({ title: inviteEventsRef.current.find((e) => e.eventId === eventId)?.title || t('Rehearsal'), night, pick: (which) => { setAskedDates(null); resolve(which); } }));
  /** One night, with its Undo; `quiet`: its row says it. */
  const answerNight = (eventId: string, night: string, answer: RowAnswer, quiet = false) => {
    const id = nightKey(eventId, night);
    const ev = inviteEventsRef.current.find((e) => e.eventId === eventId);
    if (!ev || !user?.id) return;
    // Its opposite, still to be sent: taken back.
    if (givenNow()[id]?.state === 'waiting' && givenNow()[id].answer !== answer) return void undoGiven(id);
    const owner = user.id;
    const said = nightAnswer({ eventId, night, start: ev.timeSet === false ? null : ev.time || null, answer: answer === 'no' ? 'declined' : 'confirmed', series: seriesSeen(ev) });
    giveAnswer(id, answer, () => sendNightRef.current(said, owner), nightOp(said));
    if (quiet) return;
    const offline = !isOnline || (typeof navigator !== 'undefined' && navigator.onLine === false);
    sayAnswerGiven(id, nightGivenText(answer, night, { offline, told: isTold(ev.band_id) }), answer === 'no' && !offline ? () => noteOnNight(id) : undefined);
  };
  /** Once its Undo is over. Rejects, having said why, when it wasn't saved. */
  const sendNightRef = useRef(async (_said: NightAnswer, _owner: string): Promise<void> => {});
  sendNightRef.current = async (said, owner) => {
    const res = await sendNight(said, owner);
    if (res.unsent) throw Object.assign(new Error('not sent'), { later: true });
    const why = res.error ? t("Couldn't save your answer. Try again.") : refusedNightText(res.result);
    if (why) {
      setSaveToast({ message: why, type: 'error', action: { label: t('Open', { context: 'verb' }), onClick: () => void navigateToEvent(said.eventId, said.night) } });
      refetchEvents();
      throw new Error('not saved');
    }
    // It answered the invitation too: in for the others. Not when the series changed since: those are still asked.
    if (res.othersOpen) {
      const ev = inviteEventsRef.current.find((e) => e.eventId === said.eventId);
      const next = ev && nextICan(ev, { cantNights: [said.night] }, todayLocal());
      setSaveToast({ message: othersOpenText(), type: 'info', action: { label: t('Open', { context: 'verb' }), onClick: () => void navigateToEvent(said.eventId, next) } });
      refetchEvents();
    } else settleInviteNotifications(said.eventId);
    setMembersRefreshKey((k) => k + 1);
  };
  /** Why, to the admins: the answer goes first. */
  const noteOnNight = (id: string) => {
    const at = ofNightKey(id);
    const ev = at && inviteEventsRef.current.find((e) => e.eventId === at.eventId);
    if (!at || !ev) return;
    const ask = () => setHoldNote({ hold: { eventId: at.eventId, bandId: ev.band_id || '', date: at.night } as DateHold, answer: 'no', what: ev.title });
    if (!givenNow()[id]) return ask();
    void sendAnswerNow(id).then(() => givenNow()[id]?.state === 'sent' && ask());
  };
  const answerOnRow = (eventId: string, answer: RowAnswer, date?: string | null) => {
    const night = answer === 'no' ? nightToAsk(eventId, date) : null;
    if (!night) return answerSeries(eventId, answer, date);
    void askWhichDates(eventId, night).then((which) => {
      if (which === 'night') answerNight(eventId, night, 'no', true);
      else if (which === 'all') answerSeries(eventId, 'no', date);
    });
  };
  /** The one answer of an event: for all its dates when it repeats. */
  const answerSeries = (eventId: string, answer: RowAnswer, date?: string | null) => {
    if (user?.id) dropNights(eventId);
    const shown = rowWhen(eventId, date);
    const n = rowInvite(eventId);
    const status = answer === 'yes' ? 'confirmed' : 'declined';
    // Kept from the tap, as an answer with no signal is: only for a day read from the event, never a residency's.
    const { mine, meta } = inviteAnswerMeta(n, shown);
    const keep = shown.source === 'event' && shown.date && !residencyInviteAnswer(n.data, status) ? answerOp(mine?.memberId || '', status, meta) : undefined;
    giveAnswer(eventId, answer, () => sendRowAnswerRef.current(eventId, answer, shown), keep);
  };
  /** A possible date answered on its row (178). With no signal it waits on this device. */
  const answerHoldOnRow = (eventId: string, answer: RowAnswer) => {
    const hold = myDateHolds?.find((h) => h.eventId === eventId);
    if (!hold) return;
    const said = answer === 'yes' ? 'free' : 'busy';
    giveAnswer(eventId, answer, async () => {
      await sendHoldAnswer(hold, said, (message, type) => setSaveToast({ message, type }), true);
      // Its notices ask nothing more.
      markRowsReadRef.current((inboxNotificationsRef.current ?? []).filter((n) => !n.read && isDateHoldType(n.type) && n.data?.event_id === eventId).map((n) => n.id));
    }, dateAnswerOp(hold, said));
  };
  /** "Add a note": the answer is sent first, so a sheet closed with nothing written loses nothing; then the sheet, on that answer. */
  const noteOnRow = (eventId: string, answer: RowAnswer, via: 'invite' | 'hold' = 'invite') => {
    if (ofNightKey(givenId(eventId))) return noteOnNight(givenId(eventId));
    if (via === 'hold') {
      const hold = myDateHolds?.find((h) => h.eventId === eventId);
      if (!hold) return;
      // From its sheet: saved already.
      if (!givenNow()[eventId]) return setHoldNote({ hold, answer });
      // Not saved: the row is back, and has said why.
      void sendAnswerNow(eventId).then(() => givenNow()[eventId]?.state === 'sent' && setHoldNote({ hold, answer }));
      return;
    }
    void sendAnswerNow(eventId).then(() => {
      setRsvpPreset(answer === 'yes' ? 'confirmed' : 'declined');
      setRsvpNotification(rowInviteRef.current(eventId) as any);
    });
  };
  /** "Try again" where a saved answer says the admins weren't told yet (Home, the inbox). */
  const tellAdminsAgain = () => {
    if (!user?.id) return;
    void resendUntold(user.id).then(({ told, failed }) => {
      if (failed > 0) setSaveToast({ message: t("Your answer is saved. The admins weren't told yet."), type: 'error' });
      // Neither: the answer changed since, and that one was told.
      else if (told > 0) setSaveToast({ message: adminsToldText(t, whoIsTold(), t('Saved')), type: 'success' });
    });
  };
  const [holdNote, setHoldNote] = useState<{ hold: DateHold; answer: RowAnswer; what?: string } | null>(null);
  /** A note on a possible date, to the band's admins. The gig has no name for a member: its day. Rejects when it wasn't sent. */
  const sendHoldNote = async (hold: DateHold, answer: RowAnswer, note: string, what?: string) => {
    if (!user?.id) throw new Error('signed out');
    const name = personName({ full_name: profile?.full_name || user.user_metadata?.full_name, email: user.email }, 'Member');
    const { error } = await notifyMemberNote(hold.bandId, hold.eventId, what ?? '', hold.date, name, user.id, what ? 'declined' : answer === 'yes' ? 'free' : 'busy', note, { answerRequest: newAnswerRequestId() });
    if (error) throw error;
    setSaveToast({ message: t('Note sent to the admins'), type: 'success' });
  };
  const rowInviteRef = useRef(rowInvite);
  rowInviteRef.current = rowInvite;
  /** The open page's lineup, with the nights they can't make. */
  const openNights = selectedEvent?.eventId ? eventMembersMap[selectedEvent.eventId] : undefined;
  const myOpenRow = openNights?.find((m) => m.userId === user?.id);
  // ── Changing a no to a yes (App 2.0, Calendar) ──
  /** "…will be told" only when the band has another admin to tell. */
  const isTold = (bandId?: string | null) => whoIsTold(bandId) !== 'nobody';
  const [changingMind, setChangingMind] = useState<string | null>(null);
  /** The toast of an answer with its Undo: gone once it is taken back, from here or from its row. */
  const answerToast = useRef<{ id: string; toast: SaveToast } | null>(null);
  const sayAnswerGiven = (id: string, message: string, note?: () => void) => {
    const toast: SaveToast = { message, type: 'info', duration: UNDO_MS, action: { label: t('Undo'), onClick: () => undoGiven(id) }, ...(note ? { more: { label: t('Add a note'), onClick: note } } : {}) };
    answerToast.current = { id, toast };
    setSaveToast(toast);
  };
  const yesAfterAll = (event: { eventId?: string; band_id?: string | null; date?: string | null }) => {
    const id = event.eventId;
    if (!id) return;
    answerOnRow(id, 'yes', event.date);
    sayAnswerGiven(id, answerGivenText('yes', { told: isTold(event.band_id), repeats: seriesSeen(inviteEventsRef.current.find((e) => e.eventId === id) ?? event)?.repeats }));
  };
  /** Dropped out of on a day I can't make: as an answer on its row, each kind its own way (walk C2). */
  const dropOutOf = (r: SaidYes) => {
    if (r.night) return answerNight(ofNightKey(r.id)!.eventId, r.date, 'no', true);
    if (r.kind === 'event') return answerSeries(r.id, 'no', r.date);
    if (r.kind === 'possible') return answerHoldOnRow(r.id, 'no');
    giveAnswer(r.id, 'no', () => sayNoAsSub(r.id));
  };
  /** A gig as a sub I can't play after all. Rejects, having said why, when it wasn't saved. */
  const sayNoAsSub = async (id: string, note?: string) => {
    const g = subs.data?.gigs.find((x) => `sub-${x.id}` === id);
    const { data, error } = g ? await answerDeputyGig(g.token, 'unavailable', note ?? g.reply_note) : { data: null, error: 'gone' };
    if (!g || error || !data) {
      setSaveToast({ message: t("Couldn't save your answer. Try again."), type: 'error' });
      throw new Error('not saved');
    }
    subs.update({ ...g, ...data, id: g.id, token: g.token, calendar_token: data.calendar_token ?? g.calendar_token, gig_calendar_token: data.gig_calendar_token ?? g.gig_calendar_token });
  };
  const [subNote, setSubNote] = useState<SaidYes | null>(null);
  const noteOnDropOut = (r: SaidYes) => {
    if (r.night) return noteOnNight(r.id);
    if (r.kind !== 'sub') return noteOnRow(r.id, 'no', r.kind === 'possible' ? 'hold' : 'invite');
    // Saved already, or sent now: not saved, it has said why.
    if (!givenNow()[r.id]) return setSubNote(r);
    void sendAnswerNow(r.id).then(() => givenNow()[r.id]?.state === 'sent' && setSubNote(r));
  };
  /** The row's button: first whether someone plays in my place already (the server takes a yes either way). */
  const changeMind = async (event: EventData) => {
    const id = event.eventId;
    if (!id || !user?.id || changingMind) return;
    setChangingMind(id);
    try {
      const sub = await whoPlaysForMe(id, user.id);
      if (sub) openDeclined(event, sub);
      else yesAfterAll(event);
    } catch {
      setSaveToast({ message: t('No connection. Try again when you are online.'), type: 'error' });
    } finally {
      setChangingMind(null);
    }
  };
  /** What an answer given with Undo puts back on screen (a no from the event's page). */
  const beforeAnswer = useRef(new Map<string, () => void>());
  const undoGiven = (asked: string) => {
    const id = givenId(asked);
    const back = beforeAnswer.current.get(id);
    if (undoAnswer(id)) {
      beforeAnswer.current.delete(id);
      back?.();
      const said = answerToast.current;
      if (said?.id === id) setSaveToast((cur) => (cur === said.toast ? null : cur));
      return;
    }
    // Sent already (its page or the inbox opened it meanwhile): the way back is the date's own page or sheet.
    const at = ofNightKey(id);
    void navigateToEvent(at?.eventId ?? id, at?.night);
  };
  /** Taken off a date by a no, I can write to someone who runs the band. */
  const messageAnAdmin = async (bandId?: string | null) => {
    const { data: admins, error } = bandId && user?.id
      ? await supabase.from('band_members').select('user_id').eq('band_id', bandId).eq('role', 'admin').eq('is_active', true).neq('user_id', user.id).limit(1)
      : { data: null, error: null };
    const id = (admins?.[0] as { user_id?: string } | undefined)?.user_id;
    if (error || !id) {
      setSaveToast({ message: t('Could not open the chat. Try again.'), type: 'error' });
      return;
    }
    await messageBandAdmin(id);
  };
  // Its page or its answer sheet opens: an answer still held for its Undo goes first, so both show the same one.
  const answeringId = (rsvpNotification?.data?.event_id as string | undefined) ?? null;
  useEffect(() => { if (answeringId) void sendAnswerNow(answeringId); }, [answeringId]);
  const openedId = selectedEvent?.eventId ?? null;
  useEffect(() => { if (openedId) void sendAnswerNow(openedId); }, [openedId]);

  /** The user's own row in the lineup map shows this answer (or the old one back). */
  const showOwnAnswer = (eventId: string | undefined, status: string | undefined) => {
    if (!eventId || !user?.id || !status) return;
    // Its page too, open beneath the inbox or another gig.
    pageAnswers.change(eventId, (a) => (a.membership && a.membership.status !== status ? { ...a, membership: { ...a.membership, status: status as EventMember['status'] } } : a));
    setEventMembersMap(prev => {
      const list = prev[eventId] || [];
      return { ...prev, [eventId]: list.map(m => m.userId === user.id ? { ...m, status } : m) };
    });
  };

  const handleEventAccept = async (): Promise<boolean> => {
    if (!selectedEvent || !user?.id) return false;
    if (!selectedEventMembership?.id) { rsvpNotLoaded(); return false; }
    // The account that answers, held for the whole answer (Codex rev4 of #703 #2).
    const owner = user.id;

    const ev = selectedEvent;
    const eventId = ev.eventId || ev.id?.toString();
    const previousStatus = selectedEventMembership.status;
    const membershipId = selectedEventMembership.id;
    // Dec 20 feedback 271: one answer at a time. A refused answer leaves the user
    // on the gig, with the error and its Accept / Decline to try again.
    if (pageAnswers.sending.current) return false;
    pageAnswers.sending.current = eventId || membershipId;
    const before = pageAnswers.answer!;

    // Case 77 (Dec 20 feedback): the page stays open on the answer, to read the details. It used
    // to close right after ACCEPT / GOING. The answer shows at once on the page.
    // Optimistically mark membership confirmed (the page, eventMembersMap) so the event stays visible
    showOwnAnswer(eventId, 'confirmed');
    if (eventId) setOptimisticallyHiddenEventIds(prev => prev.filter(id => id !== eventId));

    // With no signal the yes waits on this phone and goes on reconnect (C-14):
    // it never shows as confirmed while nothing was saved.
    const outcome = await sendOrQueueRsvp({
      owner,
      membershipId,
      status: "confirmed",
      online: isOnline && (typeof navigator === 'undefined' || navigator.onLine !== false),
      // The date opened (a repeating rehearsal's, the one answered on) and its time (H12, M4); the row as read (rev2 #4).
      meta: { eventId: ev.eventId || '', title: ev.title, bandId: ev.band_id || realBand?.id, eventType: eventTypeOf(ev), date: ev.date, startTime: ev.timeSet ? ev.time : null, previousStatus, seenAt: selectedEventMembership.responded_at ?? null, series: seriesSeen(ev) },
    }).finally(() => { pageAnswers.sending.current = null; });
    if (outcome.kind === 'queued') {
      forgetUntoldFor(owner, ev.eventId); // a newer answer: the older one's untold notice goes (#288)
      // Case 77: the page stays open, so it says the yes is waiting (not only when reopened).
      pageAnswers.change(eventId, (a) => ({ ...a, waiting: 'confirmed' }));
      setSaveToast({ message: t("Saved on this device. Your yes will be sent when you're back online."), type: 'info', duration: 6000 });
      return true;
    }
    // A newer answer given after it stands (rev3 #4): the lineup is read again, nothing to say.
    if (outcome.kind === 'overtaken') {
      setMembersRefreshKey((k) => k + 1);
      // The page too: it was showing this yes.
      // The newer answer may still wait on this phone: then it is the one shown.
      if (eventId) await pageAnswers.reload(eventId);
      return true;
    }
    if (outcome.kind !== 'sent') {
      console.error('[handleEventAccept] Failed to update membership:', outcome.error);
      // Nothing was saved: the old answer is shown again, on the page too.
      showOwnAnswer(eventId, previousStatus);
      pageAnswers.change(eventId, () => before);
      setSaveToast({
        message: rsvpMovedText(outcome, ev.title) ?? (outcome.kind === 'refused'
          ? t("Your yes wasn't saved: you may no longer be on this event.")
          : t('Failed to accept. Please check your connection and try again.')),
        type: 'error',
      });
      if (rsvpMovedText(outcome, ev.title)) refetchEvents();
      return false;
    }
    const updated = outcome.data;

    // Saved: the admins are told, then the member hears it is done, or that they weren't (#288).
    // The page stays open (case 77).
    // The answer it replaced on the server (rev2 #9), not this screen's.
    const told: QueuedRsvp = { membershipId, status: 'confirmed', eventId: ev.eventId || '', title: ev.title, bandId: ev.band_id || realBand?.id, eventType: eventTypeOf(ev), date: ev.date, previousStatus: outcome.previous !== undefined ? outcome.previous ?? undefined : previousStatus, requestId: outcome.requestId, series: seriesSeen(ev) };
    sayAnswerDone([await tellAdminsOfAnswer(told)], eventTypeOf(ev) === 'rehearsal' ? (seriesSeen(ev)?.repeats ? t("You're in for all its dates") : t("You're going")) : eventTypeOf(ev) === 'quote' ? answerDoneText('confirmed', undefined, told.bandId, true) : t("You're in"), told.bandId, async () => [await tellAdminsOfAnswer(told)]);

    // ═══════════════════════════════════════════════════════════════
    // STEP E — Quiet Background Sync (realign DB cache behind scenes)
    // ═══════════════════════════════════════════════════════════════
    // On its own page only, in front or beneath. Sent: an earlier yes kept for the signal waits no more.
    pageAnswers.change(eventId, () => ({ membership: updated, waiting: null }));
    setMembersRefreshKey(prev => prev + 1);
    if (refetchEvents) await refetchEvents();
    if (refetchNotifications) await refetchNotifications();
    if (refetchDashboard) await refetchDashboard();
    return true;
  };

  /** Personal-gig conflict: tell the band's admins the user is booked that evening. */
  const handleNotifyConflict = async (bandId: string, eventId: string) => {
    const { data: admins, error } = await supabase
      .from('band_members')
      .select('user_id')
      .eq('band_id', bandId)
      .eq('role', 'admin')
      .eq('is_active', true);
    if (error) throw new Error(error.message);
    const ids = (admins || []).map((a: any) => a.user_id).filter((id: string) => id && id !== user?.id);
    if (!ids.length) throw new Error(t('This band has no other admin to notify.'));
    const bandEvent = events.find((e) => e.eventId === eventId);
    const who = personFirstName(profile, 'A member');
    // 309: "Sun, Dec 13 at 9 PM", the app's clock, not "2026-12-13, 21:00".
    const conflictEvent = bandEvent ? { date: bandEvent.date, time: bandEvent.timeSet === false ? null : bandEvent.time, title: bandEvent.title } : null;
    const results = await Promise.all(ids.map((id: string) => createNotification(id, {
      type: 'event_update',
      title: 'Schedule conflict',
      body: conflictNoticeBody(who, conflictEvent),
      band_id: bandId,
      data: { event_id: eventId, conflict_user_id: user?.id, kind: 'schedule_conflict' },
    })));
    const failed = results.find((r) => r.error);
    if (failed?.error) throw new Error(failed.error.message);
  };

  const handleEventDecline = async (): Promise<boolean> => {
    if (!selectedEvent || !user?.id) return false;
    if (!selectedEventMembership?.id) { rsvpNotLoaded(); return false; }
    // One that repeats: only this date (its page stays, still in for the others), or all of them.
    const night = selectedEvent.eventId ? nightToAsk(selectedEvent.eventId, selectedEvent.date) : null;
    if (night) {
      const which = await askWhichDates(selectedEvent.eventId!, night);
      if (which === 'night') { haptic.delete(); answerNight(selectedEvent.eventId!, night, 'no'); }
      if (which !== 'all') return false;
    }
    // The account that answers, held for the whole answer (Codex rev4 of #703 #2).
    const owner = user.id;
    // Dec 20 feedback 271: one answer at a time; the gig closes (and its card
    // hides) only once the answer is saved or kept on this phone. A refused
    // answer leaves the user on the gig with the error.
    if (pageAnswers.sending.current) return false;
    const eventIdToHide = selectedEvent.eventId || selectedEvent.id?.toString();
    pageAnswers.sending.current = eventIdToHide || selectedEventMembership.id;
    haptic.delete();
    // The answer before it is on its way: this one goes after it, never lost.
    for (let i = 0; i < 50 && eventIdToHide && givenNow()[eventIdToHide]?.state === 'sending'; i++) await new Promise((r) => setTimeout(r, 150));

    const closeAnswered = () => {
      if (eventIdToHide) setOptimisticallyHiddenEventIds(prev => [...prev, eventIdToHide]);
      // Not while its chat is in front: closing the gig would take the chat with it.
      // Beneath the gig, a chat with this gig beside it stops the closing: Back to the chat.
      if (isOpenEvent(eventIdToHide ?? null) && topOf(nav.now()).detail?.id === 'event') {
        closeEveryCopy(nav, 'event', (e) => topOf(nav.now()).detail?.id === 'event' && ((e as EventData).eventId || (e as EventData).id?.toString()) === eventIdToHide);
        markOpenEvent(null);
      }
      // Still open beneath its chat or another gig: on the answer given.
      showOwnAnswer(eventIdToHide, 'declined');
    };

    const ev = selectedEvent;
    const membership = selectedEventMembership;
    const id = ev.eventId || eventIdToHide || membership.id;
    // App 2.0: the page closes at once and the answer waits for its Undo (lib/rowAnswer), so a tap
    // by mistake is taken back before anyone hears of it. The gig stays in the Calendar, quiet.
    pageAnswers.sending.current = null;
    const putBack = () => {
      setOptimisticallyHiddenEventIds((prev) => prev.filter((x) => x !== eventIdToHide));
      showOwnAnswer(eventIdToHide, membership.status);
    };
    closeAnswered();
    beforeAnswer.current.set(id, putBack);
    dropNights(id);
    giveAnswer(id, 'no', () => sendDeclineRef.current({ owner, ev, membership, putBack }).finally(() => beforeAnswer.current.delete(id)), ev.eventId ? answerOp(membership.id, 'declined', declineMeta(ev, membership)) : undefined);
    const offline = !isOnline || (typeof navigator !== 'undefined' && navigator.onLine === false);
    sayAnswerGiven(id, answerGivenText('no', { offline, told: isTold(ev.band_id || realBand?.id), repeats: seriesSeen(ev)?.repeats }),
      // Why, or "another time would work": from the event's page as from Home's row (walk C8). It needs the signal.
      offline || !ev.eventId ? undefined : () => noteOnRow(ev.eventId!, 'no'));
    return true;
  };

  /** The date opened (a repeating rehearsal's, the one answered on) and its time (H12, M4); the row as read (rev2 #4). */
  const declineMeta = (ev: EventData, membership: EventMember) => ({
    eventId: ev.eventId || '', title: ev.title, bandId: ev.band_id || realBand?.id, eventType: eventTypeOf(ev), date: ev.date, startTime: ev.timeSet ? ev.time : null,
    previousStatus: membership.status, seenAt: membership.responded_at ?? null, series: seriesSeen(ev),
  });

  /** The no from the event's page, once its Undo is over. Rejects, having said why and put the date back, when nothing was saved. */
  const sendDecline = async ({ owner, ev, membership, putBack }: { owner: string; ev: EventData; membership: EventMember; putBack: () => void }): Promise<void> => {
    const eventIdToHide = ev.eventId || ev.id?.toString();
    const membershipId = membership.id;
    const previousStatus = membership.status;
    const outcome = await sendOrQueueRsvp({
      owner,
      membershipId,
      status: "declined",
      online: isOnline && (typeof navigator === 'undefined' || navigator.onLine !== false),
      meta: declineMeta(ev, membership),
    });
    if (outcome.kind === 'queued') {
      // Kept on this phone, sent on reconnect (C-14); the toast at the tap said so when it had no signal then.
      pageAnswers.change(eventIdToHide, (a) => ({ ...a, waiting: 'declined' })); // still there, under its chat
      forgetUntoldFor(owner, ev.eventId); // a newer answer: the older one's untold notice goes (#288)
      return;
    }
    // A newer answer given after it stands (rev3 #4): that one is shown; the lineup is read again, nothing to say.
    if (outcome.kind === 'overtaken') {
      setOptimisticallyHiddenEventIds((prev) => prev.filter((x) => x !== eventIdToHide));
      setMembersRefreshKey((k) => k + 1);
      if (eventIdToHide) await pageAnswers.reload(eventIdToHide);
      return;
    }
    if (outcome.kind !== 'sent') {
      console.error('[sendDecline] Failed to update membership:', outcome.error);
      putBack();
      // Said ten seconds later, wherever I am by then: it names the date and opens it.
      setSaveToast({
        message: rsvpMovedText(outcome, ev.title) ?? t('Your answer to “{title}” wasn’t saved. Check your connection and try again.', { title: ev.title }),
        type: 'error',
        ...(ev.eventId ? { action: { label: t('Open', { context: 'verb' }), onClick: () => void navigateToEvent(ev.eventId!) } } : {}),
      });
      if (rsvpMovedText(outcome, ev.title)) refetchEvents();
      throw outcome.error instanceof Error ? outcome.error : new Error('Answer not saved');
    }
    const updated = outcome.data;

    // Saved: the admins are told. The member heard it at the tap; again only when they weren't (#288).
    // The answer it replaced on the server (rev2 #9), not this screen's.
    const told: QueuedRsvp = { membershipId, status: 'declined', eventId: ev.eventId || '', title: ev.title, bandId: ev.band_id || realBand?.id, eventType: eventTypeOf(ev), date: ev.date, previousStatus: outcome.previous !== undefined ? outcome.previous ?? undefined : previousStatus, requestId: outcome.requestId, series: seriesSeen(ev) };
    const notice = await tellAdminsOfAnswer(told);
    if (notice.kind === 'failed') sayAnswerDone([notice], answerDoneText('declined', told.previousStatus, told.bandId), told.bandId, async () => [await tellAdminsOfAnswer(told)]);

    // Quiet background sync.
    pageAnswers.change(eventIdToHide, () => ({ membership: updated, waiting: null }));
    setMembersRefreshKey(prev => prev + 1);
    void refetchEvents();
    void refetchNotifications?.();
    void refetchDashboard?.();
  };
  // Sent by the app as it is then, not as it was at the tap.
  const sendDeclineRef = useRef(sendDecline);
  sendDeclineRef.current = sendDecline;

  /**
   * Saves the gig or rehearsal wizard. The wizard closes only once the event
   * is saved (or queued offline): on a failure it stays open with what the
   * user typed, and this resolves false.
   */
  const handleEventCreate = async (data: any): Promise<boolean> => {
    const epoch = accountEpoch();
    const edited = data._editing && data._editingEventId ? editedAs(editingEventData) : null;
    const isRehearsalWizard = !data.details && data.title;
    const title = isRehearsalWizard ? data.title : data.details?.title;
    const date = isRehearsalWizard ? data.date : data.details?.date;
    const time = isRehearsalWizard ? data.time : data.details?.time;
    const endTime = isRehearsalWizard ? data.endTime : data.details?.endTime;
    const location = isRehearsalWizard ? data.location : data.details?.venue;
    const price = isRehearsalWizard ? data.totalCost : data.details?.pay || "0";
    const eventType = isRehearsalWizard ? "rehearsal" : (data._originalEventType || data.eventType || "other");

    if (!realBand?.id) {
      setSaveToast({ message: t('No band selected'), type: 'error' });
      return false;
    }

    // Where the user was as the form closed: a tap that waited for the save opens its page then, before the rest is saved.
    let closedAt = { seq: 0, opens: 0 };
    const closeWizard = () => {
      closedAt = { seq: nav.now().seq, opens: eventOpenSeqRef.current };
      setEditingEventData(null);
      setIsCreateEventOpen(false);
      setCreateEventInitialDate(null);
      setCreateEventInitialTasks(undefined);
      setActiveEventDraft(null);
    };

    // Declared outside `try` so the `catch` below can still queue the event
    // offline (it used to be block-scoped → ReferenceError on timeout and the
    // event was silently lost).
    // Edit: tells who was taken off by a save that then failed.
    let tellTakenOff = async () => {};
    // Who is to be told is kept on the device before the save, in case the app closes in between.
    let notice: ReturnType<typeof lineupNotice> | null = null;
    let saveEventOffline: ((isEdit: boolean, editingId?: string, online?: boolean) => Promise<void>) | null = null;

    try {
      // The wizard's values as the event's fields (editPageRow.ts).
      const timeFinal = time || null;
      const moveOnly = !!(data._editing && data._editingEventId && data._moveScope === 'date');
      const editing = data._editing && data._editingEventId ? editingEventData : null;
      const rowOf = (form: any) => editPageRow(form, { bandId: realBand.id, editing: editing as EditableEvent | null, rehearsal: !!isRehearsalWizard });
      const eventData = rowOf(data);
      // An edit writes only the fields changed on the page, over the ones it opened with (second audit
      // E1): what someone else changed meanwhile stays, and the same field changed twice is asked.
      let row: RowEdit = { updates: {}, opened: {} };
      if (editing) {
        const opened = openedRow(editing as EditableEvent);
        row = { updates: changedInForm(rowOf({ ...data, ...data._openedForm }), eventData, opened), opened };
      }

      /** The lineup this save writes, or why none is written. */
      const lineupToSave = (isEdit?: boolean): { members: any[] } | { skip: string } => {
        // Editing a gig down to nobody (the admin took themselves off too).
        const clearing = !!(isEdit && data._lineupCleared && !data.members?.length);
        if (!data.members?.length && !clearing) return { skip: 'no members in payload' };
        let membersToInvite = data.members || [];
        if (isRehearsalWizard && data.audienceIds?.length > 0) {
          membersToInvite = data.members.filter((m: any) => data.audienceIds.includes(m.id));
        }
        if (!membersToInvite.length && !clearing) return { skip: 'filtered to 0 members' };
        return { members: membersToInvite };
      };

      // An edit writes only the fees changed on the page, and only over the ones it opened with
      // (282): someone else's newer fee stays. An earlier change of this event still in the queue
      // goes first: this one waits behind it.
      let money: PageMoneyChange | null = null;
      let staleMoney: PageMoneyChange | null = null;
      let behind = false;
      let movedMoney: Record<string, unknown> = {};
      // Its earlier save did not know yet who had left the lineup: looked at again first.
      if (pageMoneyRef.current?.of === editingEventData) await pageMoneyRef.current?.again?.();
      const pageBefore = pageMoneyRef.current?.of === editingEventData ? pageMoneyRef.current : null;
      // One id for the notices of this page's saves: told by the page and by the queue, they hear it once.
      const removalNoticeId = pageBefore?.noticeId ?? newLocalId();
      const keepPage = (kept: { saved?: PageMoneySaved; off?: string[]; leaving?: string[]; again?: () => Promise<void> }) => {
        const now = pageMoneyRef.current?.of === editingEventData ? pageMoneyRef.current : { saved: null, off: [] };
        pageMoneyRef.current = { ...now, ...kept, noticeId: removalNoticeId, of: editingEventData };
      };
      // Taken off by an earlier save of this page whose later step failed: chosen again, they are new.
      const loadedMemberIds: string[] = (Array.isArray(data._loadedMemberIds) ? data._loadedMemberIds : []).filter((id: string) => !pageBefore?.off.includes(id));
      // Its lineup step, once it has begun: who it took off is told, also when the rest waits for signal.
      let pageLineup: ReturnType<typeof pageLineupSave> | null = null;
      if (data._editing && data._editingEventId) {
        behind = !moveOnly && (await eventChangeWaiting(data._editingEventId, ['row', 'lineup', 'tasks', 'fees']));
        const feesWaiting = behind ? await waitingFees(data._editingEventId) : null;
        const plan = lineupToSave(true);
        const members = 'skip' in plan ? [] : plan.members;
        const saved = pageBefore?.saved ?? null;
        const memberFees: Record<string, string | number> = { ...(data._loadedMemberFees ?? editingEventData?.memberFeeMap ?? {}), ...saved?.members };
        for (const id of pageBefore?.off ?? []) delete memberFees[id];
        // On this device's copy of the lineup (#118) the total moves by what was changed; "Fee TBD"
        // switched on is 0, not a difference, and switched off again after that was saved the page's own total.
        const copy: LineupChanges | null = !isRehearsalWizard && !data.feeTbd && data._lineupChanges ? data._lineupChanges : null;
        // Still to be agreed, as it opened: the form shows no fees, so none was changed.
        const stillTbd = !isRehearsalWizard && data.feeTbd && data._wasFeeTbd;
        money = stillTbd ? null : pageMoneyChange({
          opened: { fee: saved?.fee ?? editingEventData?.price, feeTbd: saved?.feeTbd ?? editingEventData?.paymentStatus === 'tbd', memberFees },
          fee: parseFloat(price) || 0,
          feeTbd: isRehearsalWizard ? editingEventData?.paymentStatus === 'tbd' : !!data.feeTbd,
          // The rehearsal page has no field for the musicians' fees: who was on it keeps theirs.
          members: isRehearsalWizard ? members.map((m) => (m.id in memberFees ? { ...m, fee: memberFees[m.id] } : m)) : members,
          title: title || '',
          symbol: getActiveSymbol(),
          again: addedAgain(feesWaiting, Array.isArray(data._loadedMemberIds) ? loadedMemberIds : null, members),
          loadedIds: Array.isArray(data._loadedMemberIds) ? loadedMemberIds : null,
          ...(copy ? { copy: { loadedIds: loadedMemberIds, extra: copy.extra, counted: saved?.counted, whole: !!saved?.feeTbd } } : {}),
        });
        if (money && feesWaiting && !madeOnWaiting(money.save, feesWaiting)) {
          // The page had not read the person's own waiting change (another tab made it).
          rereadSyncQueue();
          setSaveToast({ message: t('Changed elsewhere. Reload to see the latest.'), type: 'error' });
          return false;
        }
        // The fees go on their own (money), and the page changes neither the status nor the type: a gig
        // cancelled, or a quote's date confirmed, while it was open stays so.
        for (const k of ['fee', 'payment_status', 'status', 'event_type']) delete row.updates[k];
        // One date moved on its own: a new event, its fee goes with it.
        if (moveOnly) {
          movedMoney = money?.fees ?? {};
          money = null;
        }
      }

      // "Only this date" (Claude #297 round 4): the date leaves the series as
      // a one-off in one transaction (bw_move_rehearsal_date: every column,
      // lineup, rider & stage, its own copy of the setlist), with the edits
      // made here in the same write, so one notice lists what changed and no
      // second update follows (r5 minors 1 and 2). The lineup, to-dos and
      // setlist are then saved on that one-off. Its to-dos are new ones there.
      let movedHere = false;
      let copied: EventRow | null = null;
      if (moveOnly) {
        if (!isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
          setSaveToast({ message: t('Moving one date needs a connection. Try again when you are online.'), type: 'error' });
          return false;
        }
        // The one-off is a copy of the series as it is now, with only what was changed here.
        for (const k of ['event_date', 'is_recurring', 'recurrence_rule']) delete row.updates[k];
        try {
          const settled = await settleFirst(data._editingEventId, title || '', row, { movedTo: date });
          if (!settled) return false;
          row = settled;
        } catch (error) {
          setSaveToast({ message: userMessage(error, t('Not saved')), type: 'error' });
          return false;
        }
        const moved = await moveRehearsalDateOnly(
          { eventId: data._editingEventId, band_id: realBand.id, date: editingEventData?.date ?? null, seriesDate: editingEventData?.seriesDate ?? null },
          { date, clientId: data._moveClientId, fields: { ...row.updates, ...movedMoney } },
        );
        if (moved.error || !moved.eventId) {
          setSaveToast({ message: userMessage(moved.error, t('Not saved')), type: 'error' });
          return false;
        }
        // The one-off has its own copy of the setlist, under a new id: the
        // version the wizard loaded follows it (urgent 233 review, item 4).
        let movedSetlistId = moved.setlistId;
        if (movedSetlistId === undefined) {
          const { data: one } = await supabase.from('events').select('setlist_id').eq('id', moved.eventId).maybeSingle();
          movedSetlistId = (one as { setlist_id?: string | null } | null)?.setlist_id ?? null;
        }
        data = {
          ...data,
          _editingEventId: moved.eventId,
          _originalTaskIds: [],
          _moveScope: undefined,
          _setlistExpected: loadedAfterMove(data._setlistExpected, movedSetlistId),
        };
        movedHere = true;
        // 284: the subs not emailed that the date moved (291).
        const from = editingEventData?.date ?? '';
        void tellSubsNotEmailed({ what: 'skipped', bandId: realBand.id, eventId: editingEventData?.eventId ?? '', date: from, whenLabel: rehearsalWhen(from) });
        // Saved with the copy: nothing of it is left to write.
        copied = { ...row.opened, ...row.updates };
        row = { updates: {}, opened: {} };
      }

      /** The event as saved: what the invites, the notices and the to-dos' days are made from. */
      let told = { title: title || 'Event', date, time: timeFinal as string | null, venue: location };
      // Their time picked for "Only this date": the copy has it, not the one typed.
      if (copied) told = { ...told, time: String(copied.start_time ?? '').slice(0, 5) || null, title: String(copied.title || '') || told.title, venue: String(copied.venue_name ?? '') || location };

      // Event to-dos (create modal, template or rehearsal wizard). Ids count
      // as saved only when the form loaded them from this event.
      const originalTaskIds: string[] = Array.isArray(data._originalTaskIds) ? data._originalTaskIds : [];
      // Their days are the ones the form shows, counted from its own date, whoever moved the event meanwhile.
      // Built once, with the ids of new to-dos: the first try and the
      // offline queue send the same ones (Codex #297 round 3).
      let draftsOnce: EventTaskDraft[] | null = null;
      const taskDrafts = (): EventTaskDraft[] =>
        (draftsOnce ??= withTaskClientIds(formTaskDrafts(data.tasks, (realBand?.members || []).map((m: any) => m.user_id), originalTaskIds, date)));
      // Dec 20 feedback 79: what did not save is named on the event's page. The user
      // opened something else meanwhile: said here, with Open (#742 T2).
      const openUnsaved = (id: string, said: { message: string; type: 'success' | 'error' | 'info' }) => {
        const say = () => setSaveToast({ ...said, action: { label: t('OPEN'), onClick: () => void navigateToEvent(id, date) } });
        if (closedAt.opens !== eventOpenSeqRef.current || openedSince(nav.now(), closedAt.seq)) { say(); return; }
        // The page does not name the fees someone else changed meanwhile: said over it.
        if (staleMoney) setSaveToast(said);
        void navigateToEvent(id, date, say);
      };
      const taskTitles = (): string[] => taskDrafts().map((d) => d.title).filter((title) => title.trim());
      /** `only`: some were saved by hand since; just the new ones left are added. */
      const persistTasks = async (eventId: string, only?: string[]): Promise<boolean> => {
        const some = !!only && only.length < taskTitles().length;
        const drafts = some ? taskDrafts().filter((d) => !d.id && only!.includes(d.title)) : taskDrafts();
        if (drafts.length === 0 && (some || originalTaskIds.length === 0)) return true;
        try {
          const { error } = await syncEventTasks(eventId, drafts, told.date, some ? [] : originalTaskIds);
          if (error) console.error('Task persist error:', error);
          return !error;
        } catch (err) {
          console.error('Task persist error:', err);
          return false;
        }
      };

      /** A new event's lineup (an edit writes only its change: pageLineupSave). */
      const persistMembers = async (eventId: string): Promise<string> => {
        const plan = lineupToSave();
        if ('skip' in plan) return plan.skip;
        const rows = plan.members.map((m: any) => ({
          event_id: eventId,
          user_id: m.id,
          role: m.role || null,
          fee: parseFloat(m.fee) || 0,
          status: m.id === user?.id ? 'confirmed' : 'pending',
        }));
        const { error: upErr } = await saveEventLineup(eventId, rows);
        if (upErr) return `insert errors: ${upErr.message}`;

        // Verify: read back what we just inserted
        const { data: verify, error: verErr } = await supabase
          .from('event_members')
          .select('user_id')
          .eq('event_id', eventId);
        if (verErr) return `verify failed: ${verErr.message}`;
        return `OK: ${verify?.length || 0} members saved`;
      };

      // Persist setlist: one setlist per event. Editing reuses the event's
      // setlist (no orphan copies, one "setlist updated" notification).
      const setlistSongs = (): NonNullable<QueuedEventExtras['setlist']>['songs'] => {
        let songs: NonNullable<QueuedEventExtras['setlist']>['songs'] = [];
        if (isRehearsalWizard) {
          songs = rehearsalRows(data);
        } else if (Array.isArray(data.setlist)) {
          let pos = 0;
          // Names and spares are sent when there is one, or there was (366).
          const marked = hasMarks(data.setlist.filter((set: any) => set?.songs?.length)) || !!data._setlistExpected?.songs?.some((s: any) => s.set_name || s.spare);
          data.setlist.forEach((set: any, setIdx: number) => {
            for (const song of (set?.songs || [])) {
              if (song?.songId) songs.push({ song_id: song.songId, position: pos++, set_number: setIdx + 1, ...(song.uid ? { key: song.key || null } : {}), ...marksFields(set, marked) });
            }
          });
        }
        return songs;
      };
      /** For a form opened on the gig while it waits offline. */
      const songNames = (): NonNullable<QueuedEventExtras['setlist']>['names'] => Object.fromEntries(
        [...(data.setlistSnapshotFinal?.songs || []), ...(Array.isArray(data.setlist) ? data.setlist : []).flatMap((set: any) => set?.songs || [set])]
          .filter((s: any) => (s?.songId || s?.id) && s.title)
          .map((s: any) => [s.songId || s.id, { title: String(s.title), ...(s.artist ? { artist: String(s.artist) } : {}) }]),
      );
      const setlistName = title
        ? t('{title} setlist', { title })
        : isRehearsalWizard ? t('Rehearsal setlist') : t('Event setlist');
      // Set once the setlist is saved online: an offline fallback after that
      // must not queue it again.
      let setlistSaved = false;
      // The setlist changed since the wizard loaded it: not written, not queued either.
      let setlistConflict = false;
      // ...because the setlist has songs (the Edit rehearsal page never showed them).
      let setlistConflictSongs = false;
      // Edit: what the save changed in the setlist, for the lineup's one notification (107).
      const setlistChange: { current: { id: string; change: SetlistChange; held?: Held | null } | null } = { current: null };
      // Told at the end, after the lineup: kept from here, should the app close in between.
      const keepSetlistNews = () => {
        const s = setlistChange.current;
        if (s && hasSetlistChange(s.change)) s.held = newsBefore({ what: 'setlist', setlistId: s.id, eventId: data._editingEventId, change: s.change });
      };
      const persistSetlist = async (): Promise<string | null> => {
        const songs = setlistSongs();
        // No songs: leave the setlist as it is, unless the user removed every
        // song of the gig's saved setlist while editing.
        if (songs.length === 0 && !(data._setlistCleared && data._editing)) return null;

        const name = setlistName;
        if (data._editing && data._editingEventId) {
          const { data: ev } = await supabase
            .from('events')
            .select('setlist_id')
            .eq('id', data._editingEventId)
            .maybeSingle();
          const existingId = (ev as { setlist_id?: string | null } | null)?.setlist_id;
          if (existingId) {
            // Songs and count in one transaction (188). The setlist keeps its
            // own name, and is written only while it is still what the
            // wizard loaded: someone else's newer setlist is never overwritten.
            const previous = await saveExistingGigSetlist(
              existingId,
              songs.map(({ position: _position, ...s }) => s),
              data._setlistExpected
            );
            setlistChange.current = {
              id: existingId,
              change: diffSetlist(
                entriesFromRows(previous ?? []),
                songs.map(({ song_id, set_number }) => ({ songId: song_id, setNumber: set_number }))
              ),
            };
            keepSetlistNews();
            return existingId;
          }
        }
        if (songs.length === 0) return null;
        const { data: sl, error: slErr } = await createSetlist({ band_id: realBand.id, name, song_count: songs.length }, songs);
        if (slErr) throw slErr;
        if (data._editing && sl?.id) setlistChange.current = { id: sl.id, change: { moved: 0, added: songs.length, removed: 0 } };
        keepSetlistNews();
        return sl?.id || null;
      };

      // One id for every attempt: a create that times out on the client but
      // lands on the server is recognised when the offline queue replays it.
      const newEventId: string = newUuid();
      /** Sent already: with no answer it may be on the server, as it is now. */
      let createSent = false;
      const queuedMembers = (data.members || [])
        .filter((m: any) => !(isRehearsalWizard && data.audienceIds?.length > 0) || data.audienceIds.includes(m.id))
        .map((m: any) => ({
          id: m.id,
          role: m.role || null,
          fee: parseFloat(m.fee) || 0,
          status: m.id === user?.id ? 'confirmed' : 'pending',
        }));

      // Optimistically build member map from the form data
      const optimisticMembers = (data.members || []).map((m: any) => ({
        name: m.name || 'Member',
        userId: m.id,
        fee: parseFloat(m.fee) || 0,
        status: m.id === user?.id ? 'confirmed' : 'pending',
      }));

      // What the online save writes after the event row (setlist, to-dos,
      // lineup changes, rider & stage): queued with it, replayed on sync.
      const offlineExtras = (isEdit: boolean): QueuedEventExtras | undefined => {
        const extras: QueuedEventExtras = {};
        if (!setlistSaved && !setlistConflict && !eventData.setlist_id) {
          const songs = setlistSongs();
          const cleared = !!(isEdit && data._setlistCleared);
          if (songs.length > 0 || cleared) extras.setlist = { bandId: realBand.id, name: setlistName, songs, names: songNames(), cleared, loaded: data._setlistExpected ?? null };
        }
        const drafts = taskDrafts();
        if (drafts.length > 0 || originalTaskIds.length > 0) {
          extras.tasks = { drafts, originalIds: originalTaskIds, eventDate: date || null };
        }
        const plan = isEdit ? lineupToSave(true) : null;
        if (plan && 'members' in plan) {
          // Only the change from the lineup the wizard opened with (A3); an emptied one too.
          Object.assign(extras, queuedPageLineup(plan.members, loadedMemberIds, { title: title || '', symbol: getActiveSymbol(), editorId: user?.id }));
        }
        // The invites go with the sync, once the lineup is saved (#742 R4).
        const listed: string[] = queuedMembers.map((m: any) => m.id);
        const loaded: string[] | null = Array.isArray(data._loadedMemberIds) ? loadedMemberIds : null;
        const added = isEdit && loaded ? listed.filter((id) => id !== user?.id && !loaded.includes(id)) : [];
        const invited = isEdit ? added.length > 0 : newEventInvites(!!isRehearsalWizard, listed, user?.id ?? '', realBand.member_count || 1).send;
        if (user?.id && invited) {
          extras.invite = {
            bandId: realBand.id,
            eventType,
            actorId: user.id,
            actorName: personName({ full_name: profile?.full_name || user.user_metadata?.full_name, email: user.email }, "Someone"),
            ...(isEdit ? { ids: added } : { wholeBand: !!isRehearsalWizard && listed.length === 0 }),
            memberFees: Object.fromEntries(queuedMembers.filter((m: any) => m.fee).map((m: any) => [m.id, m.fee])),
            feeTbd: !!data.feeTbd,
          };
        }
        // The gig's subs ticked for this rehearsal: asked once it is on the server.
        if (!isEdit && isRehearsalWizard && data.forEventId && Array.isArray(data.subIds) && data.subIds.length > 0) {
          extras.subs = { bandId: realBand.id, gigId: data.forEventId, ids: data.subIds, date, time };
        }
        // And the notice to whoever it takes off, or an online try had taken off already.
        if (extras.lineup && user?.id && loadedMemberIds.some((id) => id !== user.id && !listed.includes(id))) {
          extras.removal = newQueuedRemoval({
            bandId: realBand.id,
            eventType,
            actorId: user.id,
            actorName: personName({ full_name: profile?.full_name || user.user_metadata?.full_name, email: user.email }, "Someone"),
            ids: [...new Set([...(pageBefore?.leaving ?? []), ...(pageLineup?.leaving() ?? [])])],
            noticeId: removalNoticeId,
          });
        }
        const composerStage = isEdit ? null : composerStageOf(data);
        if (composerStage) {
          extras.stage = { bandId: realBand.id, payload: composerStage, gig: { title: title || 'Gig', date, venue: location, stageUnits: stageUnitsFor(realBand) } };
        }
        return Object.keys(extras).length > 0 ? extras : undefined;
      };

      const feesStaleText = () => isRehearsalWizard
        ? t('Someone else changed the cost of this rehearsal meanwhile, so yours wasn’t saved.')
        : t('Someone else changed the fees of this gig meanwhile, so yours weren’t saved.');
      /** `said`, and the fees someone else changed meanwhile when they were: no other message hides them. */
      const withStale = (said: { message: string; type: 'success' | 'error' | 'info' }, fees: string) =>
        staleMoney ? { message: `${said.message}${/[.!?]$/.test(said.message) ? '' : '.'} ${fees}`, type: 'error' as const, duration: 10000 } : said;
      /** The page closes: the fees typed go to "Not saved", as from the queue. No room there: they are said. */
      const closedToast = (message: string, type: 'success' | 'error' | 'info') => {
        if (!staleMoney) return { message, type };
        const refused = refusedEventChange(
          { mutation: { id: staleMoney.save.requestId, type: 'update_event', timestamp: Date.now(), retryCount: 0, payload: { eventId: data._editingEventId, updates: staleMoney.fees, feeSave: staleMoney.save } }, error: '', reason: 'refused', changed: 'fee' },
          t,
          (id) => eventTitleRef.current(id),
        );
        const kept = !!user?.id && keepRefused(user.id, refused, 'refused', 'changed');
        return withStale({ message, type }, kept
          ? t('Someone else changed the fees of {title} meanwhile, so yours weren’t saved. They’re kept in {place}.', { title: refused.title, place: placeOf('offline', t) })
          : `${feesStaleText()} ${eventChangeText(refused, t)}`);
      };

      // `online`: kept behind an earlier change of the event, with signal: sent right away.
      saveEventOffline = async (isEdit: boolean, editingId?: string, online = false) => {
        if (!online) reportNetworkStatus(false);
        if (isEdit && editingId) {
          // The fees in an entry of their own, first: changed by someone else meanwhile, only they
          // are refused (and kept in "Not saved"), as online.
          const fees = money && {
            type: 'update_event' as const,
            payload: { eventId: editingId, updates: { ...money.fees, _isPendingSync: true }, feeSave: money.save, ...(money.total ? { total: money.total } : {}), ...(money.lineupOnly ? { lineupOnly: money.lineupOnly } : {}), ...(edited ? { editedAs: edited } : {}) },
          };
          await enqueueMutation('update_event', {
            eventId: editingId,
            updates: { ...row.updates, _isPendingSync: true },
            opened: editToQueue(row).opened,
            extras: offlineExtras(true),
            ...(edited ? { editedAs: edited } : {}),
          }, undefined, fees ? { first: fees } : {});
          if (!('skip' in lineupToSave(true))) dropUnsavedPart(editingId, 'lineup');
          if (optimisticMembers.length > 0) {
            setEventMembersMap(prev => {
              const next = { ...prev, [editingId]: optimisticMembers };
              setOfflineItem(membersMapCacheKey, next).catch(() => {});
              return next;
            });
          }
        } else {
          const tempId = newOfflineId('offline_ev_');
          const offlineEv: any = {
            ...eventData,
            id: tempId,
            eventId: tempId,
            created_by: user?.id,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            _isPendingSync: true,
            _tempId: tempId,
          };
          await enqueueMutation('create_event', { eventData: offlineEv, memberIds: queuedMembers, clientId: newEventId, extras: offlineExtras(false), ...(createSent ? { sent: true } : {}) }, tempId);
          if (optimisticMembers.length > 0) {
            setEventMembersMap(prev => {
              const next = { ...prev, [tempId]: optimisticMembers };
              setOfflineItem(membersMapCacheKey, next).catch(() => {});
              return next;
            });
          }
        }
        // It waits with its own notices.
        await notice?.drop();
        setSaveToast(closedToast(online ? t('Saved here · Sent as soon as the server answers') : t('Saved offline · Will sync when connected'), 'info'));
        if (online) requestSync();
        setMembersRefreshKey(k => k + 1);
        refetchEvents().catch(() => {});
        if (refetchDashboard) refetchDashboard().catch(() => {});
      };

      const withFastTimeout = <T,>(promise: Promise<T>, ms = 4000): Promise<T> =>
        Promise.race([
          promise,
          new Promise<T>((_, reject) =>
            setTimeout(() => reject(new Error('offline_timeout')), ms)
          ),
        ]);

      if (!isOnline || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        await saveEventOffline(Boolean(data._editing && data._editingEventId), data._editingEventId);
        closeWizard();
        return true;
      }
      if (behind) {
        await saveEventOffline(true, data._editingEventId, true);
        closeWizard();
        return true;
      }

      // Cancelled by another admin while the page was open: nothing is saved on it (who was added would
      // be invited to a gig that is off). The page stays open with what was typed; putting the gig back
      // on is its own step. No answer: the saves below meet the same and queue.
      if (edited && (await withFastTimeout(isCancelledNow(data._editingEventId), 4500).catch(() => false))) {
        const id: string = data._editingEventId;
        setSaveToast({
          message: t('This event was canceled meanwhile, so your changes weren’t saved. They’re still here.'),
          type: 'error',
          duration: 10000,
          ...(edited === 'gig' ? { action: { label: t('Put the gig back'), onClick: () => void putGigBackRef.current(id) } } : {}),
        });
        refetchEvents().catch(() => {});
        return false;
      }

      // Changed by someone else too while the page was open: which one stays is asked before anything is
      // written. No answer from the server: the saves below meet the same and queue.
      if (editing && !movedHere) {
        const settled = await settleFirst(data._editingEventId, title || '', row, { timed: (step) => withFastTimeout(step, 4500), picked: (next) => { row = next; } }).catch(() => row);
        if (!settled) return false;
        row = settled;
      }

      // The fees first, over the ones the page opened with. Changed by someone else meanwhile: theirs
      // stay, everything else is saved and the message says so (as for the setlist).
      let feesSaved = false;
      if (money) {
        const change = money;
        const out = await withFastTimeout(sendPageMoney(data._editingEventId, change), 4500)
          .catch((error) => ({ kind: 'noAnswer' as const, error }));
        if (out.kind === 'noAnswer') {
          await saveEventOffline(true, data._editingEventId);
          closeWizard();
          return true;
        }
        if (out.kind === 'error') {
          setSaveToast({ message: userMessage(out.error, t('Not saved')), type: 'error' });
          return false;
        }
        if (out.kind === 'saved') {
          feesSaved = true;
          // If a later step fails the page stays open: its next save starts from these fees.
          keepPage({ saved: moneySavedHere(pageBefore?.saved ?? null, money, parseFloat(price) || 0) });
        }
        if (out.kind === 'stale') {
          staleMoney = money;
          if (out.lineupMoved) keepPage({ saved: lineupMovedHere(pageBefore?.saved ?? null, money) });
        }
        money = null;
      }

      let setlistFailed = false;
      const setlistId = await withFastTimeout(persistSetlist(), 6000).catch((err) => {
        console.error('Setlist persist error:', err);
        setlistFailed = true;
        if (err instanceof SetlistConflictError) {
          setlistConflict = true;
          setlistConflictSongs = err.hasSongs;
        }
        return null;
      });
      if (!setlistFailed) setlistSaved = true;
      if (setlistId) {
        eventData.setlist_id = setlistId;
        if (editing) row = { ...row, updates: { ...row.updates, setlist_id: setlistId } };
      }

      if (data._editing && data._editingEventId) {
        // A date just moved on its own has its edits saved: only a setlist
        // made now is linked (no date/time/venue change, so no second notice).
        // Who was taken off leaves before the new date or time is saved (final audit #14: the new
        // date asked them again, 258, then they got the removal notice).
        const lineupPlan = lineupToSave(true);
        const kept = (notice = lineupNotice(data._editingEventId, title));
        const toInvite = offlineExtras(true)?.invite;
        if (toInvite && !('skip' in lineupPlan)) await kept.keep({ invite: toInvite });
        const keepLeaving = async (ids: string[]) => {
          if (!user?.id) return;
          const actorName = personName({ full_name: profile?.full_name || user.user_metadata?.full_name, email: user.email }, "Someone");
          await kept.keep({ removal: newQueuedRemoval({ bandId: realBand.id, eventType, actorId: user.id, actorName, ids, noticeId: removalNoticeId }) });
        };
        const lineup = 'skip' in lineupPlan ? null : pageLineupSave(data._editingEventId, lineupPlan.members, loadedMemberIds, user?.id, keepLeaving);
        pageLineup = lineup;
        if (lineup && !movedHere) {
          await withFastTimeout(lineup.takeOut(), 4500).catch((err) => console.warn('Lineup removal before the update not saved:', err));
        }
        // Taken off before an update that then failed: off they stay, so they hear it now.
        const toldOff = new Set<string>();
        tellTakenOff = async () => {
          if (!lineup) return;
          await withFastTimeout(lineup.settle(), 4500).catch(() => {});
          // Not known yet: the next save of the page looks again.
          keepPage({ off: [...(pageBefore?.off ?? []), ...lineup.takenOff()], leaving: lineup.leaving(), again: lineup.unsettled() ? tellTakenOff : undefined });
          if (!user?.id) return;
          const creatorName = personName({ full_name: profile?.full_name || user.user_metadata?.full_name, email: user.email }, "Someone");
          await lineup.handOver({ bandId: realBand.id, eventType, actorId: user.id, actorName: creatorName, noticeId: removalNoticeId }).catch((err) => console.error("Notify error:", err));
          const takenOff = lineup.toldOff().filter((id) => !toldOff.has(id));
          if (takenOff.length === 0) return;
          takenOff.forEach((id) => toldOff.add(id));
          void kept.tell('removal', () => notifyEventMembersRemoved(realBand.id, data._editingEventId, title || "Event", editingEventData?.date || date, eventType, user.id, creatorName, takenOff, removalNoticeId))
            .catch((err) => console.error("Notify error:", err));
        };
        const out = await saveRowAsking(data._editingEventId, title || '', row, { timed: (step) => withFastTimeout(step, 6000), picked: (next) => { row = next; } });
        if (out) row = out.edit;
        // Went back to the page, or refused: what is saved already is said.
        const notSaved = !feesSaved ? t('Not saved') : isRehearsalWizard ? t('The cost was saved, the other changes weren’t.') : t('The fees were saved, the other changes weren’t.');
        const error = out === null ? new UserError(notSaved) : out.kind === 'error' ? out.error : null;
        if (!error) {
          closeWizard();
          // Told with what the event has now: someone else may have moved it while the page was open.
          if (out?.kind === 'saved' && !movedHere) {
            const now = out.row;
            told = {
              title: String(now.title || '') || 'Event',
              date: now.is_recurring ? date : String(now.event_date ?? date).slice(0, 10),
              time: String(now.start_time ?? '').slice(0, 5) || null,
              venue: String(now.venue_name ?? '') || location,
            };
          }
          const lineupSaved = await lineup?.write();
          // Not saved: who it was to add, told once it is.
          const addedOnEdit = lineupSaved?.added ?? [];
          // Not the editor, not who had declined.
          const removedOnEdit = lineupSaved?.removed ?? [];
          const tasksSaved = await persistTasks(data._editingEventId);
          if (optimisticMembers.length > 0) {
            const gone = lineupSaved?.gone ?? [];
            setEventMembersMap(prev => ({ ...prev, [data._editingEventId]: optimisticMembers.filter((m: any) => !gone.includes(m.userId)) }));
          }
          const editId: string = data._editingEventId;
          // False: refused, and kept on the event's page to send again (never "updated" alone).
          const tellAddedOnEdit = async (added: string[]): Promise<boolean> => {
            if (added.length === 0 || !user?.id) return true;
            const creatorName = personName({ full_name: profile?.full_name || user.user_metadata?.full_name, email: user.email }, "Someone");
            // Each new musician's own fee, as on a new gig.
            const perMemberFees: Record<string, number> = {};
            (data.members || []).forEach((m: any) => { if (m.id && m.fee) perMemberFees[m.id] = parseFloat(m.fee) || 0; });
            return sendOrKeepInvites(editId, added, (ids, now) => kept.tell('invite', () => notifyEventMembersCreated(realBand.id, editId, now?.title ?? told.title, now?.date ?? told.date, now ? now.time : told.time, eventType, user.id, creatorName, ids, { venue: now ? now.venue : told.venue, ...inviteFees(perMemberFees, !!data.feeTbd, now), once: true })), user.id, { epoch });
          };
          const tellRemovedOnEdit = async (removed: string[]): Promise<void> => {
            if (removed.length === 0 || !user?.id) return;
            try {
              const creatorName = personName({ full_name: profile?.full_name || user.user_metadata?.full_name, email: user.email }, "Someone");
              await kept.tell('removal', () => notifyEventMembersRemoved(realBand.id, editId, told.title, told.date, eventType, user.id, creatorName, removed, removalNoticeId));
            } catch (err) { console.error("Notify error:", err); }
          };
          // Dec 20 feedback 78: who was added is invited only once the lineup is saved.
          const invited = lineupSaved?.error ? true : await tellAddedOnEdit(addedOnEdit);
          if (invited && !lineupSaved?.error) await kept.done('invite');
          await tellRemovedOnEdit(removedOnEdit);
          // One push to the lineup with what changed in the setlist (the gig now points at it).
          if (setlistChange.current) void notifySetlistSaved({ setlistId: setlistChange.current.id, eventId: data._editingEventId, change: setlistChange.current.change });
          setlistChange.current?.held?.done();
          // Dec 20 feedback 79: what did not save stays ready on the page, with Try again.
          const unsavedOnEdit: UnsavedPart[] = [];
          if (lineup && lineupSaved?.error) {
            console.error('Member persist issue:', lineupSaved.error);
            unsavedOnEdit.push({
              key: 'lineup',
              count: addedOnEdit.length,
              retry: lineupRetry({
                eventId: editId,
                ours: lineup.wanted.map((r) => ({ user_id: r.user_id, role: r.role ?? null })),
                before: await readLineup(editId),
                loaded: loadedMemberIds,
                removed: lineupSaved.takenOff,
                write: async () => !(await lineup.write()).error,
                after: async () => {
                  await tellAddedOnEdit(addedOnEdit);
                  // Who only left with this try hears it now.
                  await tellRemovedOnEdit(lineup.toldOff().filter((id) => !removedOnEdit.includes(id)));
                  setMembersRefreshKey(k => k + 1);
                },
              }),
            });
          } else if (lineup) {
            // Saved now: what an earlier try kept is not to be written over it.
            dropUnsavedPart(editId, 'lineup');
          }
          if (tasksSaved) tasksSavedByHand(editId, taskTitles());
          else unsavedOnEdit.push(tasksPart(taskTitles(), (only) => persistTasks(editId, only), edited === null));
          unsavedOnEdit.forEach((part) => putUnsavedPart(editId, part, epoch));
          const keptIds = lineupSaved?.kept ?? [];
          const otherFee = (lineupSaved?.otherFee ?? []).map((id) => (data.members || []).find((m: any) => m.id === id)?.name || t('Unknown musician')).join(', ');
          if (unsavedOnEdit.length > 0 || !invited) {
            openUnsaved(editId, closedToast(t('Event updated, but not everything was saved or sent.'), 'error'));
          } else if (setlistConflict && isRehearsalWizard && setlistConflictSongs) {
            // The Edit rehearsal page starts from no songs: the setlist has songs it never showed (233).
            // Any other conflict (another setlist linked meanwhile) says so (233 review, item 5).
            setSaveToast(closedToast(t('Event updated. The setlist already has songs, so your setlist changes were not saved.'), 'error'));
          } else if (setlistConflict) {
            setSaveToast(closedToast(t('Event updated. Someone else changed the setlist meanwhile, so your setlist changes were not saved.'), 'error'));
          } else if (setlistFailed) {
            setSaveToast(closedToast(t('Event updated, but the setlist was not saved.'), 'error'));
          } else if (otherFee) {
            setSaveToast(closedToast(t('Saved. Someone else added {names} meanwhile with another fee: theirs stays.', { names: otherFee }), 'info'));
          } else if (keptIds.length > 0) {
            // #118: someone added by another admin while this form was open stays on.
            // Review L5: names who was added meanwhile (and stays).
            const names = keptIds
              .map((id) => (realBand?.members ?? []).find((m) => m.user_id === id))
              .map((m) => (m ? personName(m.profile) : ''))
              .filter(Boolean);
            setSaveToast(closedToast(
              names.length === 1 && keptIds.length === 1
                ? t('Saved. {name} was added meanwhile and stays on the lineup.', { name: names[0] })
                : names.length > 1 && names.length === keptIds.length
                  ? t('Saved. {names} were added meanwhile and stay on the lineup.', { names: names.join(', ') })
                  : t('Saved, with the changes made meanwhile.'),
              'success',
            ));
          } else {
            setSaveToast(closedToast(t('Event updated!'), 'success'));
          }
        } else if (isOfflineError(error)) {
          // Who was taken off is told by the queue.
          await saveEventOffline(true, data._editingEventId);
          closeWizard();
          return true;
        } else {
          await tellTakenOff();
          // The page stays open, with everything as typed.
          setSaveToast(withStale({ message: userMessage(error, notSaved), type: 'error' }, feesStaleText()));
          return false;
        }
      } else {
        const kept = (notice = lineupNotice(newEventId, title));
        const toInvite = offlineExtras(false)?.invite;
        if (toInvite) await kept.keep({ invite: toInvite, ...(queuedMembers.length > 0 ? { lineup: queuedMembers.map((m: any) => ({ user_id: m.id, role: m.role, fee: m.fee, status: m.status })) } : {}) });
        createSent = true;
        const { data: saved, error } = await withFastTimeout(createEvent({ ...eventData, id: newEventId }), 4500);
        if (!error && saved) {
          closeWizard();
          const memberResult = await persistMembers(saved.id);
          if (!lineupSaveFailed(memberResult)) await kept.done('lineup');
          const tasksSaved = await persistTasks(saved.id);
          // 189: the gig's subs asked to this rehearsal (they hear it, with or without an account).
          // Each is told once, so a try again after a lost answer never asks twice.
          const subIds: string[] = isRehearsalWizard && data.forEventId && Array.isArray(data.subIds) ? data.subIds : [];
          const inviteSubs = async (): Promise<boolean> => {
            if (subIds.length === 0) return true;
            const { data: asked, error: subErr } = await inviteRehearsalSubs(saved.id, subIds);
            if (subErr) { console.error('Invite subs error:', subErr); return throwIfRehearsalOff(subErr); }
            void openRehearsalTell({ what: 'invite', bandId: realBand.id, gigId: data.forEventId, whenLabel: rehearsalWhen(date, time), subs: asked.filter((i) => i.channel === 'link') });
            return true;
          };
          const subsAsked = await inviteSubs().catch(() => false);
          // Rider & stage set in the iPad composer (stage, rider document).
          const composerStage = composerStageOf(data);
          const stageError = composerStage
            ? await persistComposerStage(saved.id, realBand.id, composerStage, { title: title || 'Gig', date, venue: location, stageUnits: stageUnitsFor(realBand) })
            : null;
          if (stageError) console.error('Rider & stage persist error:', stageError);
          // Optimistic update
          if (optimisticMembers.length > 0) {
            setEventMembersMap(prev => ({ ...prev, [saved.id]: optimisticMembers }));
          }
          // Dec 20 feedback 78: the lineup is saved first, then invited; not saved, nobody is invited.
          const memberFailed2 = lineupSaveFailed(memberResult);
          const createdId: string = saved.id;
          // False: refused, and kept on the event's page to send again (never "Gig created" alone).
          const inviteLineup = async (): Promise<boolean> => {
            if (!user?.id) return true;
            try {
              const creatorName = personName({ full_name: profile?.full_name || user.user_metadata?.full_name, email: user.email }, "Someone");
              const invitedIds: string[] = data.audienceIds?.length > 0 ? data.audienceIds : data.members?.map((m: any) => m.id) || [];
              const perMemberFees: Record<string, number> = {};
              (data.members || []).forEach((m: any) => { if (m.id && m.fee) perMemberFees[m.id] = parseFloat(m.fee) || 0; });
              // A gig with nobody on it invites no one (an empty list would mean the whole band).
              const invites = newEventInvites(!!isRehearsalWizard, invitedIds, user.id, realBand.member_count || 1);
              // The whole band is listed here, so who is still to be told can be kept.
              const wholeBand = invitedIds.length === 0;
              const to: string[] = wholeBand ? (realBand.members || []).map((m: any) => m.user_id).filter(Boolean) : invitedIds;
              const told = !invites.send || await sendOrKeepInvites(createdId, to, (ids, now) => kept.tell('invite', () => notifyEventMembersCreated(realBand.id, createdId, now?.title ?? (title || "Event"), now?.date ?? date, now ? now.time : time || null, eventType, user.id, creatorName, ids, { venue: now ? now.venue : location, ...inviteFees(perMemberFees, !!data.feeTbd, now), once: true })), user.id, { wholeBand, epoch });
              if (told) await kept.done('invite');
              const invitedCount = invites.pendingCount;
              if (told && invitedCount > 0) await notifyEventPendingConfirmations(user.id, realBand.id, createdId, title || "Event", eventType, invitedCount);
              return told;
            } catch (err) {
              console.error("Notify error:", err);
              return true;
            }
          };
          const invited = memberFailed2 ? true : await inviteLineup();
          // Dec 20 feedback 79: each part that did not save is named on the new
          // event's page and kept ready, with Try again (no toast that loses it).
          const unsavedOnCreate: UnsavedPart[] = [];
          if (memberFailed2) {
            console.error('Member persist issue:', memberResult);
            const plan = lineupToSave(false);
            unsavedOnCreate.push({
              key: 'lineup',
              count: 'skip' in plan ? 0 : plan.members.filter((m: any) => m.id !== user?.id).length,
              retry: lineupRetry({
                eventId: createdId,
                ours: 'skip' in plan ? [] : plan.members.map((m: any) => ({ user_id: m.id, role: m.role || null })),
                before: [],
                write: async () => {
                  const ok = !lineupSaveFailed(await persistMembers(createdId));
                  if (ok) await kept.done('lineup');
                  return ok;
                },
                after: async () => {
                  await inviteLineup();
                  setMembersRefreshKey(k => k + 1);
                },
              }),
            });
          }
          if (!subsAsked) unsavedOnCreate.push({ key: 'subs', count: subIds.length, retry: inviteSubs });
          if (!tasksSaved) unsavedOnCreate.push(tasksPart(taskTitles(), (only) => persistTasks(createdId, only)));
          if (setlistFailed && !setlistConflict) {
            // Kept between tries: a link that fails does not make a second setlist.
            let made: string | null = null;
            unsavedOnCreate.push({
              key: 'setlist',
              retry: async () => {
                made ??= await persistSetlist().catch(() => null);
                if (!made) return false;
                // Only while the gig has none: one saved by hand since stays (#742 R3).
                const linked = await linkSetlistIfNone(createdId, made);
                if (linked === 'taken') void deleteSetlist(made).catch(() => {});
                return linked !== 'failed';
              },
            });
          }
          if (stageError && composerStage) {
            unsavedOnCreate.push({
              key: 'stage',
              riderToo: composerStage.createRider,
              retry: async () =>
                !(await persistComposerStage(createdId, realBand.id, composerStage, { title: title || 'Gig', date, venue: location, stageUnits: stageUnitsFor(realBand) }, { onlyIfNone: true })),
            });
          }
          unsavedOnCreate.forEach((part) => putUnsavedPart(createdId, part, epoch));
          if (unsavedOnCreate.length > 0 || !invited) {
            openUnsaved(createdId, { message: t('Event created, but not everything was saved or sent.'), type: 'error' });
          } else {
            // A new gig: "Gig created" with Open, so the user sees what they made (owner, Dec 15).
            // Dec 20 feedback 113: rehearsals and dates on hold open too.
            const savedId = saved.id;
            setSaveToast(createdToast(
              t,
              isRehearsalWizard ? 'rehearsal' : data.status !== 'tentative' ? 'gig' : 'other',
              () => void navigateToEvent(savedId, date),
            ));
          }
        } else if (isOfflineError(error) || isNoAnswer(error)) {
          // It may be on the server: kept under the same id, never sent again as another gig.
          await saveEventOffline(false);
          closeWizard();
          return true;
        } else {
          await notice?.drop();
          // The setlist was created for this gig: a retry makes a new one.
          if (setlistId) deleteSetlist(setlistId).catch(() => {});
          setSaveToast({ message: userMessage(error, t('Not created')), type: 'error' });
          return false;
        }
      }
      setMembersRefreshKey(k => k + 1);
      refetchEvents().catch(() => {});
      if (refetchDashboard) refetchDashboard().catch(() => {});
      return true;
    } catch (err: any) {
      // The device would not store it offline (A2): the wizard stays open.
      if (err?.message === OFFLINE_SAVE_FAILED) {
        await tellTakenOff();
        setSaveToast({ message: t('Could not save the event. Please try again.'), type: 'error' });
        return false;
      }
      if (saveEventOffline && (!isOnline || isOfflineError(err))) {
        try {
          await saveEventOffline(Boolean(data._editing && data._editingEventId), data._editingEventId);
          closeWizard();
          return true;
        } catch (offlineErr: any) {
          console.error('Offline save failed:', offlineErr);
          await tellTakenOff();
          setSaveToast({ message: t('Could not save the event. Please try again.'), type: 'error' });
          return false;
        }
      }
      await tellTakenOff();
      setSaveToast({ message: userMessage(err, t('Not saved')), type: 'error' });
      return false;
    }
  };

  // Render
  const isMenuOpen = isIdentityOpen || isControlDeckOpen;
  const isHeaderHidden = !!expandedCard || isMenuOpen;
  const userRole: UserRole = isAdmin ? "admin" : "member";
  const permissions = getPermissions(userRole);
  const soloWays = { onOpenMySongs: mySongs ? openMySongs : undefined, onJoinBand: () => { setJoinAsked(true); setIsBandSwitcherOpen(true); }, onCreateBand: handleRequestCreateBand };
  /** Above Home: the band just left, the first steps with no band. On the Duo's desk too, which covers the page. */
  const aboveHome = ((left && isSolo) || startHere) && (
    <>
      {left && isSolo && <LeftBandLine band={left.band} songs={left.songs && mySongs} />}
      {startHere && (
        <div className="pb-8">
          <SoloStart {...soloWays} onAddDate={() => { setEditingPersonalGig(null); setShowPersonalGigModal(true); }} />
        </div>
      )}
    </>
  );

  // Home's money tiles (lib/homeMoney, UX audit 12-15 A-1 · A-7 · D-2): the
  // member's own pay in this band this year; the band's money without the
  // admin's personal gigs (those get their own line).
  const homeToday = todayLocal();
  // Codex delta 12-17 (M1): a gig in another currency than the band's stays out of the totals.
  const { code: homeCurrency } = useCurrency();
  const computedMemberStats = useMemo(() => {
    if (!user?.id) return null;
    const s = memberPayStats(masterEventsList || [], eventMembersMap, { bandId: isSolo ? null : realBand?.id, userId: user.id, today: homeToday, currency: homeCurrency });
    return {
      totalEarned: s.played,
      confirmedFee: s.comingUp,
      pendingFee: s.pending,
      revenueChange: 0,
      confirmedCount: s.comingUpCount,
      year: s.year,
      otherPay: s.otherPay,
      otherEarned: s.otherPlayed,
    };
  }, [user?.id, masterEventsList, eventMembersMap, realBand?.id, isSolo, homeToday, homeCurrency]);
  const bandMoney = useMemo(
    () => bandMoneyStats((masterEventsList || []).filter((e) => !optimisticallyHiddenEventIds.includes(e.id)), { bandId: realBand?.id, userId: user?.id, today: homeToday, currency: homeCurrency }),
    [masterEventsList, optimisticallyHiddenEventIds, realBand?.id, user?.id, homeToday, homeCurrency],
  );

  // ── Home on two panes: the band's day on the right (HomeDay), where a detail opens over it ──
  const [dayHost, setDayHost] = useState<HTMLElement | null>(null);
  // A hub page (members, settings…) or a list opened over the tab (Quotes, the ledger) fills the list side: its details come from there.
  const ownsSecondPage = tabOwnsSecondPage({ twoPane, hubOpen: hubOpen || isIdentityOpen, card: expandedCard });
  const dayShown = ownsSecondPage && activeTab === 'Home';
  const dayCovered = !!nav.top.detail || !!nav.top.over || !!selectedEvent || !!expandedCard || isNotificationsOpen || toPractiseOpen || !!bandFiles;
  useFocusReturn(dayHost, dayCovered || !dayShown);
  // ── Calendar on two panes: the whole month on the right (EventsView draws it), where a detail opens over it ──
  const [monthHost, setMonthHost] = useState<HTMLElement | null>(null);
  const monthShown = ownsSecondPage && activeTab === 'Events';
  useFocusReturn(monthHost, dayCovered || !monthShown);
  // Someone answers, a fee or a payout changes: useDashboardData hears it live. The lineups
  // follow it here (they are otherwise read when an event changes).
  useRereadOn(membersNews, dayShown, () => setMembersRefreshKey((k) => k + 1));
  // A sub said yes (or no more) on their own page: only the notice says so, and the counts follow it.
  const subNews = useMemo(() => {
    const about = (realNotifications ?? []).filter((n) => String(n.type).startsWith('deputy_') || (n.data as { kind?: string } | null)?.kind === 'sub_booked');
    return about.reduce((last, n) => Math.max(last, Date.parse(n.created_at ?? '') || 0), 0);
  }, [realNotifications]);
  const subNewsSeen = useRef<number | null>(null);
  useEffect(() => {
    if (notificationsLoading) return;
    if (subNewsSeen.current !== null && subNews > subNewsSeen.current) {
      setMembersRefreshKey((k) => k + 1);
      void reloadSubs();
    }
    subNewsSeen.current = subNews;
  }, [subNews, notificationsLoading, reloadSubs]);
  const lineupsOf = useCallback((id?: string): 'read' | 'waiting' | 'failed' => {
    // With no signal the copy is what is known, and the app's own bar says so and from when.
    if (!isOnline && (id ? eventMembersMap[id] : Object.keys(eventMembersMap).length > 0)) return 'read';
    // No dates at all: no lineup to read, and none to try again.
    if (!id && !masterEventsList?.length) return 'read';
    if (lineupsRead.failed) return 'failed';
    return (id ? lineupsRead.ids.has(id) : lineupsRead.ids.size > 0) ? 'read' : 'waiting';
  }, [lineupsRead, eventMembersMap, masterEventsList, isOnline]);
  // No dates is an answer only once they were read, now or in the copy: not while they load, nor with no signal and no copy.
  // A member's are the ones they are on: with the lineups unread neither.
  const datesUnread = ((): 'waiting' | 'failed' | undefined => {
    if (!masterEventsList?.length) return eventsKnown ? undefined : isOnline && !bandsError ? 'waiting' : 'failed';
    const read = isAdmin || isSolo ? 'read' : lineupsOf();
    return read === 'read' ? undefined : read;
  })();
  // A sub on a lineup is not in the band's list, nor is somebody who left: their names, for Home and the day.
  const rosterMembers = useMemo(() => (realBands?.length ? realBands.flatMap((b) => b.members ?? []) : realBand?.members), [realBands, realBand?.members]);
  const outsideNames = useOutsideNames(!isSolo, eventMembersMap, rosterMembers);
  const homeLineups = useMemo(() => withLeftMembers(eventMembersMap, masterEventsList, realBands, outsideNames), [eventMembersMap, masterEventsList, realBands, outsideNames]);
  const dayNameOf = useCallback((m: { userId?: string; name: string }) => (m.userId && outsideNames.get(m.userId)) || (m.name === 'Member' ? t('Member') : m.name), [outsideNames, t]);
  const dayChanges = useMemo(() => {
    const byId = new Map((masterEventsList || []).map((e) => [e.id, e]));
    const present: Present = {
      event: (id) => {
        const e = byId.get(id);
        if (!e || optimisticallyHiddenEventIds.includes(id)) return undefined;
        const mine = (eventMembersMap[id] || []).find((m) => m.userId === user?.id);
        // As Home's own dates: a member's are the ones they are on.
        if (!isAdmin && (!mine || mine.status === 'declined')) return undefined;
        const date = String(e.event_date || '').slice(0, 10);
        return {
          title: e.title || t('Untitled Event'),
          date,
          time: e.start_time,
          status: e.status,
          setlistId: e.setlist_id,
          currency: feeCurrency(e),
          over: nextNight(e) === null,
        };
      },
      // Who answered what is told to the admins (a notice from when someone was one stays in their list).
      answer: (id, who) => {
        const m = isAdmin && lineupsOf(id) === 'read' ? (homeLineups[id] || []).find((x) => x.userId === who) : undefined;
        return m && { name: dayNameOf(m), status: m.status, left: m.left, cantNights: m.cantNights };
      },
      mine: (id) => {
        const m = lineupsOf(id) === 'read' ? (eventMembersMap[id] || []).find((x) => x.userId === user?.id) : undefined;
        return { fee: m?.fee, paid: !!m?.paidAt };
      },
      member: (who) => {
        const m = realBand?.members?.find((x) => x.user_id === who);
        return m ? personName(m.profile) : undefined;
      },
    };
    return {
      list: (above: ChangesAbove | null) => (dayShown ? whatChanged(inboxNotifications || [], { bandId: isSolo ? null : realBand?.id, now: new Date(), present, above }) : []),
      unread: !isSolo && !notificationsLoading && !!notificationsError && !realNotifications?.length,
      onOpen: (c: { row: { id: string } }) => {
        const n = inboxNotifications?.find((x) => x.id === c.row.id);
        if (n) navigateToNotificationTarget(notificationTarget(n.type, n.data), notificationBandId(n), n.id);
      },
      onRetry: () => void refetchNotifications(),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- t and refetch are stable per language
  }, [masterEventsList, optimisticallyHiddenEventIds, eventMembersMap, user?.id, isAdmin, isSolo, realBand, inboxNotifications, realNotifications, notificationsLoading, notificationsError, dayShown, dayNameOf, lineupsOf, homeLineups]);

  // 2.0: what the other bands ask has its row on Home too, under their name.
  const otherPollBands = useMemo(() => otherBandPolls(inboxNotifications, realBand?.id, isAdminOfNoticeBand), [inboxNotifications, realBand?.id, isAdminOfNoticeBand]);
  const { polls: otherPolls, reload: reloadOtherPoll } = useInboxPolls(Object.keys(otherPollBands), user?.id, false);
  // Their gigs not confirmed yet, where I'm an admin: not one whose quote is over, and not before that is known.
  const possibleElsewhere = useMemo(
    () => otherBandPossible((masterEventsList || []).filter((e) => !optimisticallyHiddenEventIds.includes(e.id)), realBand?.id, bandLookup, isAdminOfNoticeBand),
    [masterEventsList, optimisticallyHiddenEventIds, realBand?.id, bandLookup, isAdminOfNoticeBand],
  );
  const quotesElsewhere = useQuotesOf(possibleElsewhere.map((e) => e.quote_id));
  const askedElsewhere = useMemo<OtherBands>(() => ({
    events: otherBandEvents((masterEventsList || []).filter((e) => !optimisticallyHiddenEventIds.includes(e.id)), realBand?.id, bandLookup, new Date()),
    polls: Object.entries(otherPollBands).flatMap(([id, band]) => (otherPolls[id] && bandLookup[band] ? [{ ...otherPolls[id]!, bandName: bandLookup[band], admin: isAdminOfNoticeBand(band) }] : [])),
    possible: quotesElsewhere ? possibleGigs(possibleElsewhere, quotesElsewhere, toLocalDateString(new Date())) : [],
  }), [possibleElsewhere, quotesElsewhere, isAdminOfNoticeBand, masterEventsList, optimisticallyHiddenEventIds, realBand?.id, bandLookup, otherPollBands, otherPolls]);
  const computedDashboardData = useMemo(() => {
    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const bandEvents = (masterEventsList || []).filter(e => {
      if (optimisticallyHiddenEventIds.includes(e.id)) return false;
      if (realBand?.id && e.band_id && e.band_id !== realBand.id) return false;
      if (!isAdmin && user?.id && !isMemberDate(e, eventMembersMap, user.id)) return false;
      return true;
    });

    const getNormDate = (d?: string | null) => (!d ? '' : d.includes('T') ? d.split('T')[0] : d);

    // Confirmed gigs and revenue: bandMoney (lib/homeMoney, no personal gigs).

    // Upcoming quotes (tentative/quoted events with date >= todayStr)
    const upcomingQuoteEvents = bandEvents.filter(e => {
      const s = (e.status || '').toLowerCase();
      const d = getNormDate(e.event_date);
      return (s === 'tentative' || s === 'quoted' || s === 'quote') && (!d || d >= todayStr || !isOver(e as NightRow, now));
    });

    // Upcoming confirmed gigs or rehearsals (strictly excluding quotes/drafts/tentative/cancelled)
    const liveUpcomingEvents: any[] = [];
    bandEvents.forEach(e => {
      const s = (e.status || '').toLowerCase();
      const type = (e.event_type || '').toLowerCase();
      const d = getNormDate(e.event_date);
      if (s === 'cancelled') return;

      const isRehearsal = type === 'rehearsal' || s === 'rehearsal';
      const isConfirmedGig = (s === 'confirmed' || s === 'completed');
      const isQuoteOrDraft = s === 'quoted' || s === 'quote' || s === 'tentative' || s === 'draft' || s === 'pending';

      if (!isRehearsal && (!isConfirmedGig || isQuoteOrDraft)) {
        return;
      }

      // 85: until it ends (a show past midnight stays on Home with Live), not until its day ends.
      if (d && (d >= todayStr || stillOn(e, now)) && !isSkippedOccurrence(e as any, d)) {
        liveUpcomingEvents.push(e);
      }

      // What repeats is on each of its dates
      if ((e as any).is_recurring && (e as any).recurrence_rule && d) {
        const rule = (e as any).recurrence_rule;
        const freq = (rule.freq || rule.frequency || '').toLowerCase();
        if (freq) {
          const until = rule.until ? new Date(rule.until) : new Date(now.getFullYear(), now.getMonth() + 4, 0);
          const maxCount = rule.count || 24;
          for (const cursor of repeatDates(d, rule, until, maxCount, earliestOn(now))) {
            const occDate = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`;
            if ((occDate >= todayStr || stillOn({ ...e, event_date: occDate, date: occDate }, now)) && occDate !== d && !isSkippedOccurrence(e as any, occDate)) {
              liveUpcomingEvents.push({
                ...e,
                id: `${e.id}-occ-${occDate}`,
                eventId: e.id,
                occurrence_of: e.id,
                event_date: occDate,
                date: occDate,
              });
            }
          }
        }
      }
    });

    // The same event (or date of a series) once; two events with the same
    // title, day and time are two (89).
    const uniqueLiveUpcomingEvents: any[] = onePerEvent(liveUpcomingEvents);

    uniqueLiveUpcomingEvents.sort((a, b) => {
      const dateA = getNormDate(a.event_date);
      const dateB = getNormDate(b.event_date);
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      const isGigA = a.event_type !== 'rehearsal';
      const isGigB = b.event_type !== 'rehearsal';
      if (isGigA && !isGigB) return -1;
      if (!isGigA && isGigB) return 1;
      return (a.start_time || '').localeCompare(b.start_time || '');
    });

    const fallbackUpcomingEvents = (dashboardData?.upcomingEvents || []).filter((e: any) => {
      const s = (e.status || '').toLowerCase();
      const type = (e.event_type || '').toLowerCase();
      const d = getNormDate(e.event_date);
      if (d && d < todayStr && !stillOn(e, now)) return false;
      if (s === 'cancelled') return false;

      const isRehearsal = type === 'rehearsal' || s === 'rehearsal';
      if (isRehearsal) return true;

      const isConfirmedGig = (s === 'confirmed' || s === 'completed');
      const isQuoteOrDraft = s === 'quoted' || s === 'quote' || s === 'tentative' || s === 'draft' || s === 'pending';
      if (!isRehearsal && (!isConfirmedGig || isQuoteOrDraft)) return false;

      if (!isAdmin && user?.id && e.id && !isMemberDate(e, eventMembersMap, user.id)) return false;

      return true;
    });

    return {
      ...dashboardData,
      eventStats: {
        totalEvents: bandEvents.length,
        confirmedEvents: bandMoney.confirmedGigs,
        totalRevenue: bandEvents.length > 0 ? bandMoney.revenue : dashboardRevenueFallback(dashboardData?.eventStats, homeCurrency).totalRevenue,
        personalRevenue: bandMoney.personalRevenue,
        // Codex rev 2 #6, r3 #6: the fallback only in the currency it was made in.
        otherRevenue: bandEvents.length > 0 ? bandMoney.otherRevenue : dashboardRevenueFallback(dashboardData?.eventStats, homeCurrency).otherRevenue,
        upcomingEvents: uniqueLiveUpcomingEvents.length,
        revenueChange: dashboardData?.eventStats?.revenueChange || 0,
      },
      // 12-20 #155: the Quotes list's own rule (lib/quotePipeline): the open and accepted
      // quotes' values in the band's currency only (never euros added to dollars), the other
      // currencies listed apart; the server's stats, then the calendar's holds, before they load.
      quoteStats: isAdmin ? homeQuoteStats({
        currency: homeCurrency,
        quotes: realQuotes,
        stats: dashboardData?.quoteStats,
        quoteEvents: upcomingQuoteEvents,
      }) : {
        totalQuotes: 0,
        pendingQuotes: 0,
        acceptedQuotes: 0,
        totalPipeline: 0,
        acceptedRevenue: 0,
      },
      memberStats: computedMemberStats || (dashboardData?.memberStats || null),
      upcomingEvents: (masterEventsList && masterEventsList.length > 0) ? uniqueLiveUpcomingEvents : fallbackUpcomingEvents,
      lastNight: lastNights(bandEvents as NightRow[], now),
      // Until the quotes are read the first time, whether one was declined isn't known.
      possibleEvents: quotesLoading && !realQuotes ? [] : possibleGigs(upcomingQuoteEvents, realQuotes ?? [], todayStr),
      recentQuotes: isAdmin ? homeQuotes(realQuotes, dashboardData?.recentQuotes) : [],
    };
  }, [dashboardData, masterEventsList, optimisticallyHiddenEventIds, realBand?.id, computedMemberStats, bandMoney, homeCurrency, isAdmin, user?.id, eventMembersMap, realQuotes, quotesLoading]);

  // Not read and no kept copy: unknown, never "0" or "nothing" ("—", "Couldn’t load").
  const datesUnknown = !eventsKnown && !masterEventsList?.length;
  const readsFailing = !isOnline || !!eventsError || !!bandsError;
  // (Read, with nobody on any date: known.)
  const lineupsUnknown = !isAdmin && !isSolo && !!masterEventsList?.length && !Object.keys(eventMembersMap).length && !lineupsRead.ids.size;
  const lineupsUnread = lineupsUnknown && (lineupsRead.failed || !isOnline);
  const listUnread = (datesUnknown && readsFailing) || lineupsUnread;
  const homeUnread = {
    dates: datesUnknown,
    revenue: datesUnknown && !dashboardData?.eventStats,
    mine: datesUnknown || lineupsUnknown,
    quotes: !!realBand?.id && !realQuotes && !dashboardData?.quoteStats && !computedDashboardData.quoteStats.totalQuotes,
    turn: listUnread || (!!pollsError && !rehearsalPolls.length) || (isAdmin && !!quotesError && !realQuotes && !dashboardData?.recentQuotes?.length),
    turnWaiting: pollsWaiting || (isAdmin && quotesLoading && !realQuotes && !dashboardData?.recentQuotes?.length),
  };
  const retryUnread = () => {
    void refetchEvents();
    void refetchDashboard?.();
    void refetchRehearsalPolls();
    void refetchExpandedQuotes();
    setMembersRefreshKey((k) => k + 1);
  };

  const scrollerMask =
    isCreateEventOpen || activeTab === 'Chat' || !!selectedChat || !!expandedCard || isIdentityOpen || isBandSwitcherOpen
      ? 'none'
      : 'linear-gradient(to bottom, black 0%, black calc(100% - 60px), transparent 100%)';

  /** Money flow's numbers: its own page on a phone, the page beside Money's list on two columns. */
  const moneyFlowData = {
    bandId: realBand?.id || selectedBand.id.toString(),
    flow: financeData.flow,
    transactions: financeData.recentTransactions,
    loading: financeLoading,
    error: financeError,
    savedAt: financeSavedAt,
    onRefetch: refetchFinance,
    onTransactionAdded: () => { refetchFinance(); refetchDashboard?.(); },
    onOpenGig: (eventId: string) => void navigateToEvent(eventId),
  };

  return (
    <NavProvider value={nav}>
    <TakenDatesProvider value={myTakenDates}>
    <div className="min-h-screen bg-background text-foreground font-sans selection:bg-accent/50">
      <MapsChooserHost />
      <ModerationHost userId={user?.id} />
      <UnsentTextSheet userId={user?.id} />
      {/* A paid gig's price was changed: what the difference is, right after the save. */}
      <PaidPriceHost gigOf={(id) => masterEventsList?.find((e) => e.id === id)} />
      {/* Paid plans P3b: the limit prompt, for every screen. */}
      <PlanLimitSheet
        bandId={realBand?.id ? String(realBand.id) : null}
        // In front of the sheet the message came from (a quote being sent,
        // Analytics): closing the plan returns there (12-20 case 17).
        onOpenPlan={() => {
          setIsControlDeckOpen(false);
          const overQuote = !!document.querySelector('[data-bw-quote-share]');
          const overTrack = !!document.querySelector('[data-track]');
          openSettings('plan', {
            back: overQuote ? t('Back to the quote') : overTrack ? t('Back to {name}', { name: t('Track') }) : showAnalytics ? t('Back to {name}', { name: t('Analytics') }) : null,
          });
        }}
        admin={planLimitAdmin}
        onMessageAdmin={(userId) => void messageBandAdmin(userId)}
      />
      <AppOfflineBanner
        userId={user?.id}
        isOnline={isOnline}
        wasOffline={wasOffline}
        pendingCount={pendingSyncCount}
        retryLaterCount={retryLaterCount}
        onSyncNow={triggerSync}
        page={barPage}
        onSay={sayOverPage}
        sent={queueSent}
      />
      <div className="fixed inset-0 z-0 bg-background" />
      {/* iPhone Duo, open: the trailing pane shows details; this fills it until
          one is open (Home has the band's day there instead). Neutral canvas like the Figma "Open" panes, so the glass
          rail (lime Create, active dots) stays legible over it. */}
      {!dayShown && !monthShown && (
        <div aria-hidden="true" className="bw-pane-placeholder flex-col bg-background text-foreground select-none">
          <EmptyPane>
            {expandedCard === 'quotes' ? t('Tap a quote to open it here.')
              : showPastEvents ? t('Tap a past event to open it here.')
              // A hub page (members, repertoire…) fills the list side: its details come from there.
              // (On a tablet or a computer the chat list is one page until one is opened, tablet.css.)
              : activeTab === 'Chat' && !isIdentityOpen && !hubOpen ? t('Tap a chat to read it here.')
              : t('Details open on this side.')}
          </EmptyPane>
        </div>
      )}
      <div className="fixed inset-0 opacity-[0.03] pointer-events-none mix-blend-multiply z-[1]" style={{ backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noiseFilter'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noiseFilter)'/%3E%3C/svg%3E")` }} />

      <div ref={scrollContainerRef} data-bw-main-tab={activeTab} className="bw-pane-main w-full max-w-[680px] mx-auto relative flex flex-col z-10 overflow-y-auto" style={{
        paddingTop: "0px",
        paddingBottom: "0px",
        paddingLeft: "16px", paddingRight: "16px",
        height: '100vh',
        overflowAnchor: 'none',
        // The fade is for the tab content only; the overlays rendered inside this
        // scroller (identity hub, band switcher, expanded cards) must not fade.
        maskImage: scrollerMask,
        WebkitMaskImage: scrollerMask,
      }}>
        <Header
          activeTab={activeTab} selectedBand={selectedBand}
          bands={uiBands}
          onOpenBandSwitcher={() => { setJoinAsked(false); setIsBandSwitcherOpen(true); }}
          filteredEventsCount={visuallyFilteredEvents.length} totalEventsCount={events.length}
          eventView={eventView} setEventView={setEventView}
          onCreateEvent={() => {
            if (!isAdmin || isSolo) {
              setEditingPersonalGig(null);
              setShowPersonalGigModal(true);
            } else {
              setEditingEventData(null);
              setCreateEventType(null);
              setIsCreateEventOpen(true);
            }
          }}
          onOpenIdentity={() => openIdentity('you')} onOpenNotifications={handleOpenNotifications} unreadCount={isNotificationsOpen ? 0 : unreadCount} isHidden={isHeaderHidden}
          covered={isIdentityOpen}
          isScrolled={isHeaderScrolled}
          isSolo={isSolo}
          pageBeside={(twoPane && !!nav.top.detail && nav.top.detail.id !== 'chat') || sideBySide}
          newChatBelow={activeTab === 'Chat' && chatTabShown && (sideBySide ? chatResting : noChats && !chatSearch.trim())}
          display={activeTab === 'Chat' && chatTabShown ? <FirstChat chats={filteredChats} /> : undefined}
        />

        {/* The home keeps one key across band switches: keyed by band, a switch
            ran the old home's exit while the band context re-rendered it, and
            with slow answers that exit never finished ("wait" then never
            mounted the new band's home: an empty screen). HomeView re-keys its
            own content per band, so the new band still animates in. */}
        {!isMenuOpen && (activeTab === "Home" || activeTab === "More") && aboveHome}
        <AnimatePresence mode="wait">
          {(activeTab === "Home" || activeTab === "More") && (
            <HomeView key={isSolo ? 'dashboard-solo' : 'dashboard'} pollsWaiting={pollsWaiting} plugNotices={(inboxNotifications ?? []).filter((n) => !n.read && isPlugNotice(n))} onPlugIn={(id) => { const n = (inboxNotifications ?? []).find((x) => x.id === id); if (n) navigateToNotificationTarget(notificationTarget(n.type, n.data), notificationBandId(n), n.id); }} askNotices={realNotifications} startHere={startHere} deskLead={aboveHome} subGigs={subs.data?.gigs} onOpenSub={openSub} ways={isSolo && !startHere && !eventsLoading && subsKnown ? <SoloWays {...soloWays} /> : undefined} newsKey={realNotifications?.[0]?.id} unread={homeUnread} onRetryUnread={retryUnread} selectedBand={selectedBand} expandedCard={expandedCard} setExpandedCard={setExpandedCard} upcomingRehearsals={upcomingRehearsals} isHidden={isMenuOpen} pageOpen={hubOpen || isMenuOpen} covered={isIdentityOpen} dashboardData={computedDashboardData} dashboardLoading={dashboardLoading && !masterEventsList?.length} datesWaiting={(datesUnread === 'waiting' && !eventsError) || (isSolo && !subsKnown)} eventsLoadFailed={!!eventsError} eventsStaleSince={eventsStaleSince} onRetryEvents={() => void refetchEvents()} isAdmin={isAdmin} onViewChange={(tab) => runGuarded(() => setActiveTab(tab as TabName))} onSelectEvent={navigateToEvent} openEvent={twoPane ? selectedEvent : null} onOpenMyMoney={isSolo ? undefined : openMyMoney} onOpenResidency={(seriesId: string) => setOpenResidency({ seriesId, bandId: calendarEvents.find((e) => e.seriesId === seriesId)?.band_id })} onGoLive={handleGoLive} onReviewPayouts={handleReviewPayouts} onExtendSeries={(id) => { if (isAdminRef.current) void handleExtendSeries(id); }} onOpenBandSettings={isAdmin ? (afterClose) => openPricingOver('branding', afterClose) : undefined} onOpenQuote={(quoteId, turn) => { if (!isAdminRef.current) return; runGuarded(() => { closeLayersFor("card"); setQuoteFocus(quoteId, turn, true); setExpandedCard("quotes"); }); }} onOpenPlan={() => handleGridNav('Settings:plan')} onFilterEvents={openCalendarFiltered} onQuickAction={(action) => {
              if (action === "View Calendar") {
                setEventFilter("ALL");
                setActiveTab("Events");
                return;
              }
              if (action === "View Analytics") {
                setShowAnalytics(true);
                return;
              }
              if (isSolo) return; // PLG: Solo mode has no band actions
              if (action === "Band Members") setShowBandMembers(true);
              if (action === "Setlist & Repertoire") setShowSetlistManager(true);
              if (action === "Inventory") setShowInventory(true);
              if (action === "Contracts & Riders" && isAdminOfBand(realBand?.id)) setShowContracts(true);
              if (action === "Task Templates") setShowTodos(true);
            }} isSolo={isSolo}
            rehearsalPolls={rehearsalPolls}
            onConvertProposal={handleConvertProposal}
            elsewhere={askedElsewhere}
            onPollUpdated={() => {
              Object.keys(otherPollBands).forEach((id) => void reloadOtherPoll(id));
              refetchRehearsalPolls();
              refetchEvents();
            }}
            onShowToast={(msg, type) => setSaveToast({ message: msg, type })}
            currentUserId={user?.id}
            userFeeMap={userFeeMap}
            onOpenAllAssets={isSolo ? undefined : () => openIdentity('band')}
            assetCounts={isSolo || !realBand?.id || entityCounts.bandId !== realBand.id ? undefined : entityCounts}
            eventMembersMap={homeLineups}
            onAnswerEvent={answerOnRow}
            onAnswerHold={answerHoldOnRow}
            onAnswerNote={noteOnRow}
            onTellAdmins={tellAdminsAgain}
            onPollRead={settlePollNotices}
            onOpenPoll={(poll) => setVotePollId(poll.id)}
            onCreateGig={() => { setCreateEventInitialDate(null); setEditingEventData(null); if (!isAdmin || isSolo) { setEditingPersonalGig(null); setShowPersonalGigModal(true); } else { setCreateEventType(null); setIsCreateEventOpen(true); } }}
            onAddDate={() => setIsPlusMenuOpen(true)}
            onNewSong={isSolo ? undefined : () => handleCreateEvent('song')}
            onCreateRehearsal={isSolo ? undefined : () => { setCreateEventInitialDate(null); setEditingEventData(null); handleCreateEvent('rehearsal'); }}
            onCreateQuote={isAdmin && !isSolo ? () => { setCreateEventInitialDate(null); setEditingEventData(null); setCreateEventType('quote'); setIsCreateEventOpen(true); } : undefined}
            onOpenEventDraft={openEventDraft}
            day={twoPane ? { host: dayHost, changes: dayChanges, lineups: lineupsOf, datesUnread, nameOf: dayNameOf, onRetryLineups: () => { setMembersRefreshKey((k) => k + 1); if (bandsError) void refreshBands(); if (!masterEventsList?.length) void refetchEvents(); }, onPersonalGig: () => handleCreateEvent('personal'), inView: dayShown && !dayCovered } : undefined}
            />
          )}
          {activeTab === "Chat" && chatTabShown && (
            <ChatView key="chat" chatFilter={chatFilter} setChatFilter={setChatFilter} chatSearch={chatSearch} setChatSearch={setChatSearch} filteredChats={filteredChats} unreadCounts={chatUnreadCounts} onChatClick={(c) => { if (c.openBandId) { void openBandChat(c); return; } c.unread = 0; setSelectedChat(c); }} onStartChat={(tab) => { setNewChatTab(tab ?? 'band'); setShowNewChat(true); }} ways={chatWays} noChats={noChats} resting={chatResting} selectedChatUuid={wideLayout && twoPane ? selectedChat?.uuid : null} loading={chatsLoading && !realChats?.length} loadFailed={!!chatsError && !realChats?.length} onRetryLoad={() => refetchChats?.()} onDeleteChat={async (c) => { if (!c.uuid) return; const { error } = await removeChatFromList(c.uuid); if (error) setSaveToast({ message: t('Could not remove the chat. Try again.'), type: 'error' }); else refetchChats?.(); }} />
          )}
          {activeTab === "Events" && (
            <EventsView key="events" monthPane={twoPane ? { host: monthHost } : undefined} loading={eventsLoading} {...eventsLoadProps} eventFilter={eventFilter} setEventFilter={setEventFilter} eventSearch={eventSearch} setEventSearch={setEventSearch} eventView={eventView} groupedEvents={groupedEvents} allEvents={calendarDates} rawEvents={searchableDates} declinedEvents={declinedEvents} saidNoTo={saidNoDates} everyNight={inviteEvents} nightsICanOpen={nightsICanOpen} onChangeMind={(e) => void changeMind(e)} changingMind={changingMind} onUndoAnswer={undoGiven} onEventClick={handleEventCardClick} selectedEventId={wideLayout && twoPane ? selectedEvent?.eventId ?? null : null} eventOpen={calendarCovered} onCreateEvent={(type: 'gig' | 'rehearsal' | 'quote' = 'gig', date?: string, inBand?: string) => {
              // Calendar showing one band: create in that band (make it active),
              // not in the active one. The buttons only show to its admins.
              // Who's free names its band (110).
              const switchTo = inBand ? (inBand !== realBand?.id ? inBand : null) : bandToActivateForCreate(selectedBandPill, realBand?.id);
              const adminHere = switchTo ? isAdminOfBand(switchTo) : isAdmin;
              const create = () => {
                setCreateEventInitialDate(date || null);
                if (!adminHere || isSolo) {
                  setEditingPersonalGig(date ? { id: '', title: '', eventDate: date } : null);
                  setShowPersonalGigModal(true);
                } else {
                  setCreateEventType(type === 'gig' ? null : type);
                  setEditingEventData(null);
                  setIsCreateEventOpen(true);
                }
              };
              // Another band closes the gig that is open: its unsaved changes are asked about first.
              if (switchTo && adminHere && !isSolo) runGuarded(() => { selectBand(switchTo); create(); });
              else create();
            }} onOpenPastEvents={() => setShowPastEvents(true)} pastEvents={visibleEvents} onProposeRehearsal={isSolo ? undefined : (day?: string) => { setProposalDay(day ?? null); handleCreateEvent('rehearsal'); }} onAddPersonalGig={(day: string) => { setEditingPersonalGig({ id: '', title: '', eventDate: day }); setShowPersonalGigModal(true); }} isAdmin={isAdmin} onDayPickerOpen={setIsDayPickerOpen} userFeeMap={userFeeMap} bands={formattedBands} bandFilterOptions={bandPillOptions} selectedBandPill={selectedBandPill} onBandPillClick={setSelectedBandPill} isAdminOfBand={isAdminOfBand} focusMonth={calendarFocusMonth} onOpenResidency={(seriesId: string) => setOpenResidency({ seriesId, bandId: calendarEvents.find((e) => e.seriesId === seriesId)?.band_id })}
              rehearsalPolls={rehearsalPolls}
              onConvertProposal={handleConvertProposal} onOpenPoll={(poll: { id: string }) => setVotePollId(poll.id)}
              onPollUpdated={() => {
                refetchRehearsalPolls();
                refetchEvents();
              }}
              onShowToast={(msg, type) => setSaveToast({ message: msg, type })}
              currentUserId={user?.id}
              onMarkedBusy={(days) => setAwayAsk({ marked: days })}
              onAway={(day) => setAwayAsk({ away: day })}
            />
          )}
          {/* PLG: Solo mode fallback for Chat tab */}
          {activeTab === "Chat" && !chatTabShown && (
            <EventsView key="events-solo" monthPane={twoPane ? { host: monthHost } : undefined} loading={eventsLoading} {...eventsLoadProps} eventFilter={eventFilter} setEventFilter={setEventFilter} eventSearch={eventSearch} setEventSearch={setEventSearch} eventView={eventView} groupedEvents={groupedEvents} allEvents={calendarDates} rawEvents={searchableDates} declinedEvents={declinedEvents} saidNoTo={saidNoDates} everyNight={inviteEvents} nightsICanOpen={nightsICanOpen} onChangeMind={(e) => void changeMind(e)} changingMind={changingMind} onUndoAnswer={undoGiven} onEventClick={handleEventCardClick} selectedEventId={wideLayout && twoPane ? selectedEvent?.eventId ?? null : null} eventOpen={calendarCovered} onCreateEvent={(type?: string, date?: string) => { setEditingPersonalGig(date ? { id: '', title: '', eventDate: date } : null); setShowPersonalGigModal(true); }} onAddPersonalGig={(day: string) => { setEditingPersonalGig({ id: '', title: '', eventDate: day }); setShowPersonalGigModal(true); }} onOpenPastEvents={() => setShowPastEvents(true)} pastEvents={visibleEvents} isAdmin={false} onDayPickerOpen={setIsDayPickerOpen} userFeeMap={userFeeMap} bands={formattedBands} bandFilterOptions={bandPillOptions} selectedBandPill={selectedBandPill} onBandPillClick={setSelectedBandPill} />
          )}
        </AnimatePresence>

        <IdentityHub
          isOpen={isIdentityOpen}
          onClose={() => runGuarded(closeIdentity)}
          editingBand={bandDetailsOpen}
          bandDetailsKept={bandDetailsKept}
          onEditingBand={(on) => (on ? fromBand('band', 'band', () => setBandDetailsOpen(true)) : setBandDetailsOpen(false))}
          onOpenBandFiles={(id) => fromBand('files', 'band', () => openBandFiles(id))}
          onBandUpdated={() => {
            refetchChats?.();
            refetchEvents();
          }}
          bands={uiBands}
          selectedBand={selectedBand}
          setSelectedBand={setSelectedBand}
          notificationGroups={notificationGroups}
          unreadCount={unreadCount}
          onNotificationClick={handleNotificationClick}
          onMarkAsRead={handleMarkSingleAsRead}
          onMarkGroupAsRead={handleMarkGroupAsRead}
          // One page at a time in the list column (src/app/nav): a page opened
          // from the hub replaces it there, after asking about unsaved
          // changes, and closing it returns to the hub (9).
          onEntityDetailClick={(l) => fromBand(null, 'band', () => withBand(() => {
            if (l === "DOCUMENTS" && !(realBand && isAdminOfBand(realBand.id))) return;
            if (l === "INVENTORY") setShowInventory(true);
            if (l === "REPERTOIRE") setShowSetlistManager(true);
            if (l === "TEMPLATES") setShowTaskTemplates(true);
            if (l === "TODOS") setShowTodos(true);
            if (l === "RIDERS") setShowRiders(true);
            if (l === "DOCUMENTS") setShowContracts(true);
          }))}
          entityCounts={entityCounts}
          onEditProfile={() => fromBand('profile', 'you', () => setShowEditProfile(true))}
          onEditBand={() => fromBand(null, 'band', () => withBand(() => setShowBandMembers(true)))}
          // Band details stays as it is underneath: the sheet cancelled, that is where the person is again.
          onDeleteBand={(id) => { requestDeleteBandSheet(id); setShowBandMembers(true); }}
          // In front of the hub, which stays as it was with the profile beside it (21: a typed name).
          onOpenBandSettings={() => fromBand('pricing', 'band', () => withBand(() => openPricingOver('branding')))}
          onAddEntity={() => fromBand('newBand', null, handleRequestCreateBand)}
          // Every band, New band and Join a band, in the sheet Home opens; with no band, the way in with a code.
          onSwitchBand={() => { setJoinAsked(false); setIsBandSwitcherOpen(true); }}
          onOpenPricing={() => fromBand('pricing', 'band', () => withBand(() => openPricingOver('rates')))}
          // Over the hub: closing them returns to it (9).
          onOpenSettings={(section) => fromBand(null, section === 'plan' ? 'band' : 'you', () => handleGridNavNow(section && section !== 'main' ? `Settings:${section}` : 'Settings'))}
          deputyBandCount={deputyBandCount}
          onOpenMyMoney={isSolo && !formerBands.length ? undefined : () => fromBand('money', 'you', () => openMyMoney())}
          half={bandHalf}
          onHalf={pickBandHalf}
          onRestoreHalf={setBandHalf}
          openBeside={besideBand}
          onOpenMySongs={mySongs ? () => fromBand(null, 'you', openMySongs) : undefined}
          // Like every other hub page: opened over the hub, so Back returns to it.
          onOpenDeputyGigs={() => fromBand(null, 'you', () => setShowDeputyGigs(true))}
        />

        <SwitchBandPopup
          isOpen={isBandSwitcherOpen}
          join={joinAsked}
          onClose={() => setIsBandSwitcherOpen(false)}
          bands={uiBands}
          selectedBand={selectedBand}
          // Another band closes the gig that is open: its unsaved changes are asked about first.
          onSelectBand={(band) => runGuarded(() => setSelectedBand(band))}
          onAddNewBand={handleRequestCreateBand}
        />

        <AnimatePresence>
          {moneyFlowOpen && isAdmin && <FinanceExpanded key="finance-expanded" beside={moneyBeside} onClose={() => setExpandedCard(null)} {...moneyFlowData} />}
          {isAdmin && expandedCard === "quotes" && <QuotesExpanded key={`quotes-expanded-${nav.top.hub?.key}`} bandId={realBand?.id || selectedBand.id.toString()} onClose={() => setExpandedCard(null)} onCreateNew={(q, opts, close, openShare, templateTasks) => saveNewQuote(q, opts, { close, openShare, templateTasks })} realQuotes={realQuotes} quoteStats={quotesStats} loading={quotesLoading} loadFailed={!!quotesError} onRetryLoad={() => void refetchExpandedQuotes()} onShowToast={(msg, type) => setSaveToast({ message: msg, type })} newsKey={quoteNews} onQuotesChanged={readQuotesAgain} onOpenBandSettings={(afterClose) => openPricingOver('branding', afterClose)} onOpenEvent={(eventId) => { navigateToEvent(eventId); }} onPrepareContract={(prefill) => { if (!realBand || !isAdminOfBand(realBand.id)) return; setContractPrefill(prefill); setContractForEvent(null); setShowContracts(true); }} onOpenContract={(eventId) => { if (!realBand || !isAdminOfBand(realBand.id)) return; setContractPrefill(null); setContractForEvent(eventId); setShowContracts(true); }} frontKey={frontKey} pageInFrontRef={quotePageInFrontRef} focusQuoteId={quoteFocus?.id ?? null} focusAskedAt={quoteFocus?.at} focusTurn={quoteFocus?.turn} focusFromHome={quoteFocus?.home} onFocusConsumed={() => setQuoteFocus(null)} onGigChanged={() => { void refetchEvents?.(); setMembersRefreshKey(prev => prev + 1); }} />}
        </AnimatePresence>
      </div>
      {/* Home on two panes: HomeView draws the band's day here. */}
      {twoPane && activeTab === 'Home' && (
        <section
          ref={setDayHost}
          tabIndex={-1}
          className="bw-home-day bg-background text-foreground"
          aria-label={isSolo ? t('Your day') : t('The band’s day')}
          hidden={!dayShown}
          {...(dayCovered ? ({ inert: '' } as Record<string, unknown>) : {})}
        />
      )}
      {/* Calendar on two panes: EventsView draws the month here (same box as Home's day). */}
      {twoPane && activeTab === 'Events' && (
        <section
          ref={setMonthHost}
          tabIndex={-1}
          className="bw-home-day bg-background text-foreground"
          aria-label={t('Month')}
          data-testid="calendar-month-pane"
          hidden={!monthShown}
          {...(dayCovered ? ({ inert: '' } as Record<string, unknown>) : {})}
        />
      )}
      {/* "My money" (UX audit 12-15 D-1): the member's own pay, one tap from Home's tiles, Your turn and the menu. */}
      {(realBand?.id || formerBands.length > 0) && user?.id && (
        <MyMoneySheet
          open={!!myMoney}
          onClose={() => setMyMoney(null)}
          onAgain={() => setMyMoney(myMoney)}
          bandId={realBand?.id ?? formerBands[0].id}
          bandName={realBand?.name ?? formerBands[0].name}
          userId={user.id}
          name={personName({ full_name: profile?.full_name || user.user_metadata?.full_name, email: user.email }, "Member")}
          today={todayLocal()}
          formatMoney={(n, cents) => moneyWithCents(n, getActiveSymbol(), intlLocale(), cents)}
          focusEventId={myMoney?.eventId ?? null}
          focusDate={myMoney?.date ?? null}
          // 187: every band of the member, for "All bands" (one: no chooser).
          bands={[...formattedBands, ...formerBands]}
        />
      )}

      <BottomNavigation
        activeTab={activeTab}
        lit={nav.lit}
        // A menu item: that section, fresh (11–14). Everything opened before
        // closes, details, pages and sheets alike (the song viewer and the chord
        // editor too); unsaved changes are asked about first, and until then
        // the item lit stays where it was (20).
        setActiveTab={(tab) => runGuarded(() => {
          closeLayersFor("view");
          closeLyrics();
          closeChordEditor();
          setActiveTab(tab);
        })}
        isPlusMenuOpen={isPlusMenuOpen}
        setIsPlusMenuOpen={setIsPlusMenuOpen}
        isControlDeckOpen={isIdentityOpen}
        isIdentityOpen={isIdentityOpen}
        toggleControlDeck={toggleIdentity}
        toggleIdentity={toggleIdentity}
        // Settings tapped on one of its pages: the Settings hub, fresh (3).
        onSettingsReselect={() => runGuarded(() => {
          closeLyrics();
          closeChordEditor();
          closeLayersFor("view");
          setBandHalf('band');
          navGo('Settings', { force: true });
        })}
        onRailProfile={openRailProfile}
        railProfileLocked={railProfileLocked}
        closeMenus={closeMenus}
        onCreateEvent={handleCreateEvent}
        isScrollingDown={isScrollingDown}
        unreadChatCount={chatUnreadCounts.all}
        isHidden={
          railLayout
            ? // iPhone Duo: layers that hand their Back/close to the rail hide
              // the tabs themselves (only on the pane they cover when open);
              // these few register nothing with it.
              // A page opened from the Inbox has the menu, like anywhere else.
              !!expandedCard || (isNotificationsOpen && !inboxPageInFront) || isDayPickerOpen || (!twoPane && (!!rsvpNotification || !!pollNotification || !!votePollId))
            : wideLayout
              ? // Tablet (docked nav, Part U · U1.5): hubs, details and Settings
                // screens are laid out beside / above the nav and keep it, in
                // portrait too (a/13, a/18, a/21); composers and full-screen
                // layers hide it. The quote editor opened from a gig's options
                // is one: in portrait the tab bar covered its Save (urgent 12-20).
                !!expandedCard || isBandSwitcherOpen || isDayPickerOpen || !!rsvpNotification || !!pollNotification || !!votePollId || isCreateEventOpen || !!editingLinkedQuote || showNewChat || showCreateBand || showPersonalGigModal || showProposeRehearsalModal
              : !!expandedCard || (!twoPane && (!!selectedChat || !!selectedEvent || !!selectedNotification)) || isBandSwitcherOpen || isDayPickerOpen || bandFilesOpen || !!rsvpNotification || !!pollNotification || !!votePollId || showSettings || showBandMembers || showSetlistManager || showAnalytics || showInventory || showContracts || showTaskTemplates || showTodos || showRiders || showPricingModal || showPastEvents || showDeputyGigs || isCreateEventOpen || !!editingLinkedQuote || showEditProfile || showNewChat
        }
        isAdmin={isAdmin}
        isSolo={isSolo}
        hasChats={(realChats?.length ?? 0) > 0}
        onBandRequired={askForBand}
      />

      <React.Suspense fallback={null}>
        <AnimatePresence>
          {showBandMembers && <BandMembersView key="band-members" onClose={() => setShowBandMembers(false)} onCreateBand={handleRequestCreateBand} onOpenEvent={(eventId) => void navigateToEvent(eventId)} covered={!!selectedEvent} />}
          {showSetlistManager && <RepertoirePlaces key="setlist-manager" askedMine={askedMine}><SetlistManagerView onClose={() => setShowSetlistManager(false)} onCreateBand={handleRequestCreateBand} onNewRehearsal={handleNewRehearsalWith} soonSetlists={prefetchSetlistIds(events, () => true, localToday())} /></RepertoirePlaces>}
          {showSettings && (
            <SettingsView
              key="settings"
              onClose={closeSettings}
              initialSection={settingsInitialSection}
              front={settingsOver}
              backLabel={settingsOver ? settingsFront?.back ?? undefined : undefined}
              sectionAsk={settingsAsk}
              nearby={nearby}
              isAdmin={isAdmin}
              isSolo={isSolo}
            />
          )}
          {showAnalytics && (
            <AnalyticsView
              key="analytics"
              onClose={() => { setShowAnalytics(false); setCalendarFocusMonth(null); }}
              dashboardData={computedDashboardData as any}
              dashboardLoad={{ failed: !!eventsError, stale: (masterEventsList?.length ?? 0) > 0, retry: () => void refetchEvents() }}
              isAdmin={isAdmin}
              // Two pages (Duo open): the month opens in the calendar beside it.
              onSelectMonth={twoPane ? (yyyyMm) => runGuarded(() => { setCalendarFocusMonth(yyyyMm); setActiveTab("Events"); }) : undefined}
              // 178: a client who owes (or a profit row) opens its gig, and closing it returns
              // here; "Set up payments" opens Pricing over Analytics, as from the gig, and the
              // balance sheet comes back after (183).
              onOpenEvent={(eventId) => { setCalendarFocusMonth(null); void navigateToEvent(eventId); }}
              onOpenPayouts={(eventId) => { setCalendarFocusMonth(null); handleReviewPayouts(eventId); }}
              onOpenMoneyFlow={isAdmin ? () => setExpandedCard("finance") : undefined}
              onFlow={isAdmin ? setFlowBeside : undefined}
              ask={moneyAsk}
              onAsked={() => setMoneyAsk(null)}
              onOpenBandSettings={isAdmin ? (afterClose) => openPricingOver('branding', afterClose) : undefined}
            />
          )}
          {showInventory && realBand && (
            <InventoryView
              key="inventory"
              onBack={() => setShowInventory(false)}
              bandId={realBand.id}
              bandName={realBand.name}
              canEdit={isAdminOfBand(realBand.id)}
              ownerNames={Object.fromEntries((realBand.members || []).map((m) => [m.user_id, m.stage_name || m.profile?.full_name || '']))}
              // The gig in front of Gear, which closing it shows again, on the same kit (10).
              detailInFront={nav.top.hub?.id === 'gear' && !!nav.top.detail}
              onOpenEvent={(eventId) => {
                const ev = (events || []).find((e: any) => String(e.eventId || e.id) === eventId);
                if (!ev) return;
                handleEventCardClick(ev);
              }}
            />
          )}
          {showContracts && realBand && isAdminOfBand(realBand.id) && <ContractsView key="contracts" onBack={closeContracts} bandId={realBand.id} prefill={contractPrefill} openForEvent={contractForEvent} stageUnits={stageUnitsFor(realBand)} onAskClient={(quoteId) => { askWhenOpen(quoteId); closeContracts(); closeLayersFor("card"); setQuoteFocus(quoteId); setExpandedCard("quotes"); }} />}
          {showTodos && realBand && (
            <BandTodosView
              key="band-todos"
              onBack={() => setShowTodos(false)}
              bandId={realBand.id}
              bandName={realBand.name}
              userId={user?.id}
              canEdit={isAdminOfBand(realBand.id)}
              askWho={askBandAdmin}
              people={bandTaskPeople(realBand.members, t('Member'))}
              targets={isAdminOfBand(realBand.id) ? templateTargetEvents : NO_TARGETS}
              onOpenEvent={(eventId, date, todoId) => {
                void navigateToEvent(eventId, date);
                askSpot({ kind: 'todo', id: todoId }, { scope: eventId });
              }}
              onNewEvent={() => handleCreateEvent('gig')}
              onOpenLists={() => setShowTaskTemplates(true)}
            />
          )}
          {showRiders && realBand && (
            <RidersView
              key="band-riders"
              onBack={() => {
                setShowRiders(false);
                setPlugInAsked(0);
              }}
              plugInAsked={plugInAsked}
              band={realBand}
              isAdmin={isAdminOfBand(realBand.id)}
              userId={user?.id}
              askWho={askBandAdmin}
              onNewGig={() => handleCreateEvent('gig')}
              onOpenGig={(eventId, date) => void navigateToEvent(eventId, date)}
            />
          )}
          {showTaskTemplates && realBand && <TaskTemplatesView key="task-templates" onBack={() => setShowTaskTemplates(false)} bandId={realBand.id} bandName={realBand.name} userId={user?.id} canEdit={isAdminOfBand(realBand.id)} events={isAdminOfBand(realBand.id) ? templateTargetEvents : []} people={bandTaskPeople(realBand.members, t('Member'))} onNotify={(message, undo) => setSaveToast({ message, type: 'success', ...(undo ? { action: { label: t('Undo'), onClick: undo } } : {}) })} onUseTemplate={(template, kind) => {
            setShowTaskTemplates(false);
            setCreateEventInitialTasks((template.tasks || []).map((t) => ({ title: t.title, templateId: template.id, dueOffset: t.dueOffset, required: !!t.required, who: t.who?.filter((id) => (realBand.members || []).some((m: any) => m.user_id === id)) })));
            handleCreateEvent(kind);
          }} />}
          {showDeputyGigs && (
            <DeputyGigsScreen
              key="deputy-gigs"
              onClose={() => {
                setShowDeputyGigs(false);
                deputyClaim.dismiss();
              }}
            />
          )}
          {showPastEvents && (
            <PastEventsView
              key="past-events"
              onClose={() => setShowPastEvents(false)}
              loadFailed={listUnread}
              onRetry={retryUnread}
              // Its own filters: the calendar's (Drafts, a search) would empty it.
              allEvents={visibleEvents}
              onEventClick={handleEventCardClick}
              resting={!nav.top.detail}
              openEvent={twoPane ? selectedEvent : null}
              isAdmin={isAdmin}
              isAdminOfBand={isAdminOfBand}
              bands={formattedBands}
              bandFilter={selectedBandPill}
              userFeeMap={userFeeMap}
              userPaidMap={userPaidMap}
            />
          )}
          {openResidency && (
            <ResidencyScreen
              key={`residency-${openResidency.seriesId}`}
              seriesId={openResidency.seriesId}
              front={nav.top.over?.id === 'residency'}
              resting={!nav.top.detail}
              isAdmin={openResidency.bandId ? isAdminOfBand(openResidency.bandId) : isAdmin}
              bandName={realBands?.find((b) => b.id === openResidency.bandId)?.name ?? realBand?.name}
              currentUserId={user?.id}
              names={Object.fromEntries(memoizedBandMembers.map((m) => [m.user_id, m.name]))}
              onClose={() => setOpenResidency(null)}
              onOpenNight={(eventId) => {
                // By its id, whatever the calendar's filter shows (final total audit 12-18 #12).
                // In front of the residency, which closing the night shows again (10).
                // The night this page was opened from waits beneath it: closing the page shows it.
                if (openEventLayer?.eventId === eventId) { setOpenResidency(null); return; }
                void navigateToEvent(eventId);
              }}
              onNotify={(m, action) => {
                // Dec 20 feedback #99: a night cancelled says so, with Undo.
                if (action) setSaveToast({ message: m, type: 'success', action: { label: action.label, onClick: () => void action.onClick() } });
                else showAppToast(m, 'success');
                refetchEvents();
                if (refetchDashboard) refetchDashboard();
              }}
              onChanged={() => {
                refetchEvents();
                if (refetchDashboard) refetchDashboard();
              }}
            />
          )}

          {showEditProfile && <EditProfileModal key="edit-profile" isOpen={showEditProfile && (!nav.top.detail || nav.top.detail.id === 'profile')} onClose={() => setShowEditProfile(false)} onDirtyChange={onProfileDirtyChange} />}
          {showPricingModal && isAdmin && (
            <BandPricingModal
              key="band-pricing"
              isOpen={showPricingModal}
              initialTab={pricingModalInitialTab}
              // Back to where it was opened from (Settings, a gig, a quote).
              onClose={() => setShowPricingModal(false)}
              bandId={realBand?.id ? String(realBand.id) : (selectedBand?.id ? String(selectedBand.id) : 'default')}
              onEditBandDetails={() => {
                // Band details open instead: nothing comes back over them.
                pricingAfterClose.cancel();
                setShowPricingModal(false);
                openIdentity('band');
                setBandDetailsOpen(true);
              }}
              onSaved={() => {
                refreshBands();
              }}
            />
          )}
          <AnalyticsConsentSheet
            key="analytics-consent"
            open={askAnalyticsOpen}
            onAnswer={analyticsAsk.answer}
            onDismiss={analyticsAsk.dismiss}
          />
          <AppLockAskSheet
            key="app-lock-ask"
            open={askAppLockOpen}
            kind={appLockAsk.kind}
            onAnswer={appLockAsk.answer}
            onDismiss={appLockAsk.dismiss}
          />
          {showCreateBand && <CreateBandModal key="create-band" isOpen={showCreateBand} onClose={() => setShowCreateBand(false)} onBandCreated={(id) => toBand(id, () => { selectBand(id); })} />}
          <PendingInvitesPrompt
            key="pending-invites"
            userId={user?.id}
            // Over the tab's own list: a page in the list column hides it, a
            // detail only where it covers the list (one pane). On wide screens
            // Home's next gig sits beside it, so the invite still shows (297).
            hidden={cardsHidden}
            away={!onHomeNow}
            onToast={(message, type) => setSaveToast({ message, type })}
            onJoined={(bandId) => {
              refreshBands()
                // Joined either way. The new band opens, unless a gig is being changed beside Home: that asks first.
                .then(() => toBand(bandId, () => { void selectBand(bandId); }))
                .catch((e) => console.error('Error refreshing bands after joining:', e));
            }}
          />
          <JoinRequestsPrompt
            key="join-requests"
            userId={user?.id}
            // Over the tab's own list: a page in the list column hides it, a
            // detail only where it covers the list (one pane). On wide screens
            // Home's next gig sits beside it, so the invite still shows (297).
            hidden={cardsHidden}
            away={!onHomeNow}
            onToast={(message, type) => setSaveToast({ message, type })}
            onDecided={(approved) => { if (approved) void refreshBands().catch(() => {}); }}
            isAdminOfBand={isAdminOfNoticeBand}
          />
          <NotifyAsk key="notify-ask" />
          <ChangedMeanwhileSheet key="changed-meanwhile" />
          {showPersonalGigModal && user?.id && (
            <PersonalGigModal key="personal-gig-modal"
              isOpen={showPersonalGigModal}
              onClose={() => {
                // An edit, saved or cancelled, returns to its gig (12-20 case 7).
                const back = editingPersonalGig?.id;
                setShowPersonalGigModal(false);
                setEditingPersonalGig(null);
                if (back) returnToEvent(back, savedPersonalGigRef.current);
                savedPersonalGigRef.current = null;
              }}
              onDismiss={() => {
                setShowPersonalGigModal(false);
                setEditingPersonalGig(null);
                savedPersonalGigRef.current = null;
              }}
              userId={user.id}
              initialData={editingPersonalGig}
              existingEvents={myTakenDates}
              onSaved={(saved) => {
                savedPersonalGigRef.current = saved;
                haptic.confirm();
                refetchEvents();
                refetchDashboard?.();
              }}
              onCreateBand={uiBands.length > 0 ? undefined : handleRequestCreateBand}
            />
          )}

          <AnimatePresence key="nested-presence-1">
            {isCreateEventOpen && (!!editingEventData || createEventType !== "quote") && (
              <CreateEventModal
                // One form per kind: "New gig" picked over "New rehearsal" is a new form (302).
                key={`create-event-${createEventType ?? "any"}-${editingEventData?.eventId ?? "new"}`}
                onResidencyCreated={(c) => {
                  showAppToast(t('{n} nights created. The lineup gets one invite.', { n: c.nights }), 'success');
                  refetchEvents();
                  if (refetchDashboard) refetchDashboard();
                }}
                initialType={createEventType as any}
                initialDate={createEventInitialDate || undefined}
                layoutId={`create-button-${createEventType}`}
                onClose={() => closeCreateEventRef.current()}
                // A move from the tab bar or a notification: close, don't go back to the event.
                onDismiss={() => { setIsCreateEventOpen(false); setEditingEventData(null); setCreateEventInitialDate(null); setCreateEventInitialTasks(undefined); setActiveEventDraft(null); }}
                onCreate={handleEventCreate}
                draft={editingEventData ? null : activeEventDraft}
                existingEvents={myTakenDates}
                initialTasks={createEventInitialTasks}
                forGig={createRehearsalForGig}
                startSongIds={createRehearsalSongs?.ids}
                startSongKeys={createRehearsalSongs?.keys}
                currentUserId={user?.id}
                bandMembers={memoizedBandMembers}
                editingEvent={editingEventData}
                onOpenPollBuilder={handleOpenPollBuilder}
                onPossibleDate={isAdmin && !isSolo ? (start) => { setQuoteFromGig(start); setActiveEventDraft(null); setCreateEventType('quote'); } : undefined}
                onOpenProposeRehearsal={() => {
                  setIsCreateEventOpen(false);
                  if (isSolo || !realBands || realBands.length === 0) {
                    askForBand('rehearsal');
                  } else if (realBands.length > 1) {
                    setShowChooseBandProposalModal(true);
                  } else {
                    setProposalTargetBand(realBands[0]);
                    setShowProposeRehearsalModal(true);
                  }
                }}
              />
            )}
          </AnimatePresence>

          {showNoBandRehearsalModal && (
            <NoBandRehearsalModal key="no-band-rehearsal-modal"
              isOpen={showNoBandRehearsalModal}
              reason={noBandReason}
              onClose={() => setShowNoBandRehearsalModal(false)}
              onOpenUpgrade={() => {
                setShowNoBandRehearsalModal(false);
                handleRequestCreateBand();
              }}
            />
          )}

          {showChooseBandProposalModal && (
            <ChooseBandProposalModal key="choose-band-proposal-modal"
              isOpen={showChooseBandProposalModal}
              onClose={() => setShowChooseBandProposalModal(false)}
              bands={realBands}
              onSelectBand={(band) => {
                setProposalTargetBand(band);
                setShowChooseBandProposalModal(false);
                setShowProposeRehearsalModal(true);
              }}
            />
          )}

          {showProposeRehearsalModal && (proposalTargetBand || realBand) && user && (
            <ProposeRehearsalModal key="propose-rehearsal-modal"
              isOpen={showProposeRehearsalModal}
              onClose={() => {
                setShowProposeRehearsalModal(false);
                setProposalTargetBand(null);
                setProposalDay(null);
              }}
              initialDay={proposalDay}
              bandId={(proposalTargetBand || realBand)!.id}
              bandName={(proposalTargetBand || realBand)!.name}
              userId={user.id}
              onSuccess={refetchRehearsalPolls}
              onShowToast={(msg, type) => setSaveToast({ message: msg, type })}
            />
          )}

          {showRehearsalPollModal && realBand && user && (
            <RehearsalPollModal key="rehearsal-poll-modal"
              isOpen={showRehearsalPollModal}
              onClose={() => {
                setShowRehearsalPollModal(false);
                setPollModalInitialProposal(null);
                setPollCarry(null);
              }}
              // A proposal opened from a notification may be another band's (audit 05 #1).
              bandId={pollModalInitialProposal?.band_id || realBand.id}
              adminId={user.id}
              initialProposal={pollModalInitialProposal}
              onSuccess={() => {
                // Published: the proposal has its answer.
                if (pollModalInitialProposal) settlePollNotices(pollModalInitialProposal.id, { ...pollModalInitialProposal, status: 'polling' });
                refetchRehearsalPolls();
                refetchEvents();
              }}
              carry={pollCarry}
              existingEvents={myTakenDates}
              onScheduleDirectly={scheduleDirectlyFromPoll}
              onShowToast={(msg, type) => setSaveToast({ message: msg, type })}
            />
          )}
          <DeclinedDateSheet key="declined-date-sheet"
            date={declinedSheet?.date ?? null}
            userId={user?.id}
            tells={whoIsTold(declinedSheet?.bandId)}
            today={todayLocal()}
            taken={declinedSheet?.taken}
            given={declinedSheet ? givenAnswers[declinedSheet.date.eventId] : undefined}
            onYes={(id) => yesAfterAll({ eventId: id, band_id: declinedSheet?.bandId, date: declinedSheet?.date.date })}
            onUndo={undoGiven}
            onMessageAdmin={() => void messageAnAdmin(declinedSheet?.bandId)}
            onOpenEvent={declinedSheet && isAdminOfBand(declinedSheet.bandId) ? (id) => void navigateToEvent(id) : undefined}
            onClose={() => setDeclinedSheet(null)}
          />
          <DateHoldSheet key="date-hold-sheet"
            hold={holdInSheet}
            onClose={() => setHoldSheetEventId(null)}
            onShowToast={(message, type) => setSaveToast({ message, type })}
            onNote={(id, answer) => {
              setHoldSheetEventId(null);
              noteOnRow(id, answer, 'hold');
            }}
          />
          <AwayHost key="away-host"
            ask={awayAsk}
            setAsk={setAwayAsk}
            userId={user?.id}
            yesOn={(days) => saidYesOn(days, { events: events.filter((e) => givenAnswers[e.eventId || '']?.answer !== 'no'), holds: myDateHolds ?? [], subs: subs.data?.gigs })}
            onNo={dropOutOf}
            onUndo={undoGiven}
            onNote={noteOnDropOut}
            isTold={(r) => isTold(r.bandId)}
            say={setSaveToast}
          />
          <WhichDatesSheet key="which-dates-sheet" asked={askedDates} onPick={(which) => askedDates?.pick(which)} />
          <HoldNoteSheet key="sub-note-sheet"
            asked={subNote ? { hold: { eventId: subNote.id, date: subNote.date } as DateHold, answer: 'no', what: subNote.title } : null}
            onSend={async (_hold, _answer, note) => {
              await sayNoAsSub(subNote!.id, note);
              setSaveToast({ message: t('Note sent to the admins'), type: 'success' });
            }}
            onClose={() => setSubNote(null)}
          />
          <HoldNoteSheet key="hold-note-sheet" asked={holdNote} onSend={(hold, answer, note) => sendHoldNote(hold, answer, note, holdNote?.what)} onClose={() => setHoldNote(null)} />
          <DraftPreviewSheet key="draft-preview-sheet"
            draft={previewDraft}
            onClose={() => setPreviewDraftId(null)}
            onContinue={openEventDraft}
            onDelete={(d) => {
              deleteEventDraft(d.id);
              setPreviewDraftId(null);
              setSaveToast({ message: t('Draft deleted'), type: 'success' });
            }}
          />
          <AnimatePresence key="nested-presence-2">{isCreateEventOpen && createEventType === "quote" && !editingEventData && <QuoteCreationWizard
            bandMembers={memoizedBandMembers}
            {...newQuoteEditorProps({
              date: createEventInitialDate,
              tasks: createEventInitialTasks,
              start: quoteFromGig,
              setStart: setQuoteFromGig,
              setOpen: setIsCreateEventOpen,
              setDate: setCreateEventInitialDate,
              setTasks: setCreateEventInitialTasks,
              save: saveNewQuote,
            })}
          />}</AnimatePresence>

          <AnimatePresence key="nested-presence-edit-quote">
            {editingLinkedQuote && (
              <QuoteCreationWizard
                // 12-20 #293: one editor per quote: another quote never reuses this one's fields.
                key={`linked-quote-wizard-${editingLinkedQuote.quote.id}-${linkedQuoteWizardKey}`}
                bandMembers={memoizedBandMembers}
                initialData={editingLinkedQuote.quote}
                initialClientName={editingLinkedQuote.quote.clientName}
                // Cancel returns to the gig it was opened from (12-20 case 7).
                onClose={() => {
                  const back = editingLinkedQuote.eventId;
                  setEditingLinkedQuote(null);
                  if (linkedQuoteAskedRef.current !== editingLinkedQuote) returnToEvent(back);
                }}
                onDismiss={() => setEditingLinkedQuote(null)}
                onCreate={handleLinkedQuoteSave}
                discardRef={linkedQuoteDiscardRef}
                // 352: asked about the change: the quote, where the answer shows. Said yes already: the gig, changed.
                onChangeAsked={(id, saved) => {
                  const back = editingLinkedQuote.eventId;
                  linkedQuoteAskedRef.current = editingLinkedQuote;
                  setEditingLinkedQuote(null);
                  refetchEvents().catch(() => {});
                  if (saved) return returnToEvent(back);
                  closeLayersFor('card');
                  setQuoteFocus(id);
                  setExpandedCard('quotes');
                }}
                // Case 145 (review M5): reloaded on the quote as saved now: the baseline moves with it.
                onReloaded={(fresh) => setEditingLinkedQuote((cur) => (cur && cur.quote.id === fresh.id ? { ...cur, quote: fresh as AppQuote } : cur))}
              />
            )}
          </AnimatePresence>
          <UnsavedChangesSheet
            key="linked-quote-ask"
            open={!!linkedQuoteAsk}
            title={t('Open another quote?')}
            body={t('You are editing {current}. Keep editing, or discard your changes and open {next}.', {
              current: String(editingLinkedQuote?.quote.quoteNumber || t('the other quote')),
              next: String(linkedQuoteAsk?.quote.quoteNumber || t('the other quote')),
            })}
            onKeepEditing={() => setLinkedQuoteAsk(null)}
            onDiscard={() => {
              const next = linkedQuoteAsk;
              linkedQuoteDiscardRef.current?.();
              setLinkedQuoteAsk(null);
              setEditingLinkedQuote(next);
            }}
          />

          <AnimatePresence key="nested-presence-3">
            {sharingQuote && (
              <QuoteShareModal
                isOpen={!!sharingQuote}
                onClose={() => {
                  setSharingQuote(null);
                  setSharingAutoSend(false);
                  setSharingKind('sent');
                  const waiting = toastAfterShareRef.current;
                  toastAfterShareRef.current = null;
                  if (waiting) setSaveToast(waiting);
                }}
                quote={sharingQuote}
                kind={sharingKind}
                autoSendEmail={sharingAutoSend}
                // Home's drafts come from the dashboard's own read: left alone, a quote just sent stayed there as a draft.
                onSent={(id, status) => {
                  setSharingQuote((q) => (q && String(q.id) === id ? { ...q, status } : q));
                  refetchExpandedQuotes();
                  refetchDashboard?.();
                  // "Quote saved" after it left would be yesterday's news.
                  if (toastAfterShareRef.current) toastAfterShareRef.current = { ...toastAfterShareRef.current, message: t('Quote sent') };
                }}
                bandId={realBand?.id ? String(realBand.id) : (selectedBand?.id ? String(selectedBand.id) : 'default')}
                bandName={realBand?.name || selectedBand?.name || 'Band'}
                onOpenBandSettings={() => openPricingOver('branding')}
              />
            )}
          </AnimatePresence>

          <NotificationDetailModal key="notification-detail"
            isOpen={isNotificationsOpen}
            // A gig or chat opened from it is in front (12-20 case 18, review B1).
            // The notice itself is not behind anything.
            behind={inboxPageInFront}
            onClose={closeInbox}
            notification={shownSelectedNotification}
            notifications={shownSelectedNotifications}
            loadFailed={!!notificationsError && !notificationsReadAt()}
            retrying={notificationsLoading}
            savedAt={notificationsSavedAt}
            onRetry={() => void refetchNotifications()}
            onSeen={markRowsLooked}
            // Conflicts: the member's calendar (not declined, theirs). The invite's own event, for
            // its day and time: every event this phone has, a declined one too (Codex rev4 of #703 #8).
            calendarEvents={myTakenDates}
            inviteEvents={inviteEvents}
            bandNames={(realBands?.length ?? 0) > 1 ? bandLookup : undefined}
            // UX audit B-16: opening the RSVP or vote sheet keeps the item under
            // "Needs your answer"; opening it takes it off the number.
            // Only Clear and swipe delete.
            // The answer sheets open over the Inbox list, which stays (18).
            onOpenRSVP={(notif, preset) => {
              closeNotification();
              markRowsOpened([notif.id]);
              setRsvpPreset(preset);
              setRsvpNotification(notif as any);
            }}
            // Case 115 / 76: answered in one tap, the inbox stays on it.
            onQuickAnswer={(notif, status) => quickAnswerInvite(notif as any, status)}
            waitingAnswers={waitingInviteAnswers}
            onOpenPoll={(notif) => {
              closeNotification();
              markRowsOpened([notif.id]);
              setPollNotification(notif as any);
            }}
            // Its screen opens in front of the Inbox; closing it returns there (18).
            onNavigate={(notif) => {
              closeNotification();
              // Read once its screen is open (not if the band switch is cancelled).
              navigateToNotificationTarget(notificationTarget(notif.type, notif.data), notificationBandId(notif), notif.id);
            }}
            onClearAll={(ids) => {
              // The rows the inbox names (#229): what still needs an answer stays, and so do
              // items hidden by a kill switch (the inbox never shows them).
              const gone = new Set(ids);
              setSelectedNotification((n) => (n && gone.has(n.id) ? null : n));
              removeNotifications(ids);
            }}
            onMarkAsRead={(id, answered) => {
              const nid = id || selectedNotification?.id;
              if (nid) (answered ? markRowsRead : markRowsOpened)([nid]);
              if (!id) closeInbox();
            }}
            // UX audit B-16: everything shown, except what still needs an answer (the inbox names them).
            onMarkAllAsRead={markRowsRead}
            onAnswerRow={({ eventId, via, date }, answer) => (via === 'hold' ? answerHoldOnRow(eventId, answer) : answerOnRow(eventId, answer, date))}
            onAnswerNote={noteOnRow}
            onTellAdmins={tellAdminsAgain}
            holds={myDateHolds}
            myAnswers={myEventAnswers}
            onPollRead={settlePollNotices}
            onPollUpdated={() => void refetchRehearsalPolls()}
            onShowToast={(message, type) => setSaveToast({ message, type })}
            onSeenGone={dropSeenNotices}
            onDelete={(id) => {
              // One notification, by id. No id: nothing (never "all of them"; Clear all is its own button).
              if (!id) return;
              if (selectedNotification?.id === id) setSelectedNotification(null);
              removeNotifications([id]);
            }}
            onAction={async (action, notificationId) => {
              const notif = selectedNotification || selectedNotifications.find((n) => n.id === notificationId);
              // The admins' notice, when it didn't go (#288): said once the inbox closes.
              let noticeFailed: NoticeFailed | null = null;
              try {
                if (action === "accept_event" || action === "decline_event") {
                  const eventId = notif?.data?.event_id as string;
                  const eventTitle = notif?.data?.event_title as string || "Event";
                  const eventType = notif?.data?.event_type as string || "gig";
                  if (eventId && user?.id) {
                    const night = action === "decline_event" ? nightToAsk(eventId, notif?.data?.event_date as string | undefined) : null;
                    if (night) {
                      const which = await askWhichDates(eventId, night);
                      if (!which) return;
                      if (which === 'night') {
                        answerNight(eventId, night, 'no');
                        closeNotification();
                        return;
                      }
                    }
                    const status = action === "accept_event" ? "confirmed" : "declined";
                    const memberName = personName({ full_name: profile?.full_name || user.user_metadata?.full_name, email: user.email }, "Member");

                    // Nothing saved: say so and stop (no admin notice, inbox stays).
                    // Same answer as before: nothing is sent again.
                    // The day and time as this phone's calendar has them (never the copy alone: H12).
                    const shownHere = inviteWhen(notif?.data, inviteEventsRef.current.find((e) => e.eventId === eventId));
                    const answer = await respondToOwnInvite(eventId, user.id, status, shownHere, notif ? inviteAnswerMeta(notif, shownHere).meta : {});
                    // No reply: kept on this phone and sent again as itself (rev4 #6), the admins hear then.
                    if (answer.kind === 'queued') {
                      showInviteAnswerKept(eventId, status);
                      if (notificationId) markRowsRead([notificationId]);
                      setSelectedNotification(null);
                      return;
                    }
                    // A newer answer given since on this phone stands: nothing more here.
                    if (answer.kind === 'overtaken') {
                      setSelectedNotification(null);
                      return;
                    }
                    const { changed, previous, requestId } = answer;
                    // Once per admin for this request (rev4 #7), to the band's admins, not only the
                    // creator (Codex audit 12-17); "dropped out" only after a Going (B-13).
                    if (changed) {
                      noticeFailed = await tellInboxAnswer({ bandId: notif?.band_id || "", eventId, title: eventTitle, eventType, date: answeredDate(shownHere, notif?.data), memberName, memberUserId: user.id, status, previousStatus: previous, requestId, ...(shownHere.series?.repeats ? { allDates: true } : {}) });
                    }
                    if (notificationId) markRowsRead([notificationId]);
                    refetchEvents();
                  }
                }
              } catch (err) {
                if (err instanceof InviteResponseError) {
                  // Written for people (a UserError): shown as it is.
                  setSaveToast({ message: userMessage(err, t('Could not send your RSVP. Please try again.')), type: 'error' });
                  return;
                }
                console.error("Action error:", err);
              }
              // Answered: back to the Inbox list, with the next one to handle,
              // and a line saying what happened (5, 18, 32), never another page.
              closeNotification();
              // An availability check (still a quote): not on the calendar yet.
              const answered = action === "accept_event" || action === "decline_event";
              const quoteCheck = answered && asksPossible(notif?.data) && !isAdminOfBand(notif?.band_id || undefined);
              const thanks = !quoteCheck ? null : action === "accept_event"
                ? t("Thanks, you're available. It shows in your calendar as soon as it's confirmed as a gig.")
                : t("Thanks, you're not available. The admins can see your answer.");
              // The admins weren't told: say so, with Try again (#288), never the thanks alone.
              const failed = noticeFailed as NoticeFailed | null;
              if (failed) sayAnswerDone([failed.outcome], thanks ?? answerDoneText(action === "accept_event" ? 'confirmed' : 'declined', failed.previous, failed.bandId, asksPossible(notif?.data)), failed.bandId, failed.retry);
              else if (answered) setSaveToast({ message: thanks ?? answerSentMessage(action === "accept_event", notif?.data?.event_title as string | undefined, asksPossible(notif?.data)), type: 'success' });
            }}
          />
        </AnimatePresence>
      </React.Suspense>

      <AnimatePresence>
        {selectedChat && selectedChat.uuid && (
          <ChatDetailModal key="chat-detail" chat={{ id: selectedChat.uuid, type: selectedChat.type, name: selectedChat.name, initials: selectedChat.initials, avatarUrl: selectedChat.avatarUrl, unread: selectedChat.unread, members: selectedChat.members, isOnline: selectedChat.isOnline, bandLabel: selectedChat.bandLabel ?? convertedChats.find((c) => c.uuid === selectedChat.uuid)?.bandLabel, eventType: convertedChats.find((c) => c.uuid === selectedChat.uuid)?.eventType ?? selectedChat.eventType, eventPast: convertedChats.find((c) => c.uuid === selectedChat.uuid)?.eventPast ?? selectedChat.eventPast, eventId: selectedChat.eventId ?? convertedChats.find((c) => c.uuid === selectedChat.uuid)?.eventId }} focusMessage={selectedChat.focusMessage} onClose={() => { setSelectedChat(null); refetchChats?.(); }} onGone={(deleted) => { closeEveryCopy(nav, 'chat', (c) => (c as ChatItem).uuid === selectedChat.uuid); refetchChats?.(); setSaveToast({ message: deleted ? t('This event was deleted, and its chat with it.') : t('This chat is no longer available.'), type: 'info' }); }} onOpenEvent={(eventId) => { refetchChats?.(); void navigateToEvent(eventId); }} />
        )}
        {selectedChat && !selectedChat.uuid && (
          <motion.div key="demo-chat" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[100] bg-black/60 flex items-center justify-center p-6" onClick={() => setSelectedChat(null)}>
            <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }} className="bg-background text-foreground rounded-[24px] p-6 text-center max-w-[342px] w-full" onClick={(e) => e.stopPropagation()}>
              <div className="w-14 h-14 bg-accent text-accent-foreground rounded-full flex items-center justify-center mx-auto mb-4"><MessageSquare className="w-8 h-8" /></div>
              <h3 className="bw-h2 uppercase text-foreground mb-2">{t('Demo Chat')}</h3>
              <p className="bw-body-md text-muted-foreground mb-6">{t('This is sample data. Start a real conversation using the + button!')}</p>
              <button onClick={() => { setSelectedChat(null); setShowNewChat(true); }} className="w-full h-14 px-5 bg-accent text-accent-foreground rounded-full bw-button-md active:scale-[0.97] transition-transform">{t('Start Real Chat')}</button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showNewChat && (
          <NewChatModal
            initialType={newChatTab}
            onClose={() => setShowNewChat(false)}
            onChatCreated={(id, details) => {
              setShowNewChat(false);
              const chatType = details?.type || "direct";
              const chatName = details?.name || "Chat";
              const chatInitials = details?.initials || chatName.slice(0, 2).toUpperCase();
              const chatAvatarUrl = details?.avatarUrl;
              setSelectedChat({
                id: Date.now(),
                uuid: id,
                type: chatType,
                name: chatName,
                initials: chatInitials,
                avatarUrl: chatAvatarUrl,
                lastMessage: t("Start chatting..."),
                time: "now",
                unread: 0,
                status: "read",
              });
              refetchChats?.();
            }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {selectedEvent && (
          <EventDetail
            // One instance per event: switching gigs (Duo two-pane) must not
            // carry over "Confirm delete", sheets or the previous setlist.
            key={`event-detail-${selectedEvent.eventId ?? selectedEvent.id}`}
            notices={realNotifications}
            event={pageEvent!}
            // Over the gig, which stays with its edits beneath (review H2).
            onOpenResidency={(seriesId: string) => nav.openHub('residency', { seriesId, bandId: selectedEvent.band_id }, { over: true })}
            subNews={subNews}
            {...(isAdmin && selectedEvent.band_id === realBand?.id
              ? {
                  onInviteMember: () => { requestInviteSheet(); setShowBandMembers(true); },
                }
              : {})}
            membersOpen={showBandMembers}
            startInStage={stageIsFor(selectedEvent)}
            onLiveClosed={() => leftLive(selectedEvent.eventId, selectedEvent.date)}
            startOnSetlist={setlistOnOpen?.eventId === selectedEvent.eventId ? setlistOnOpen : null}
            onSetlistShown={() => setSetlistOnOpen(null)}
            startOnFee={!!feeOnOpen && feeOnOpen === selectedEvent.eventId}
            startOnLivePack={livePackIsFor(selectedEvent)}
            currentUserId={user?.id}
            // This page only: asked twice (a decline kept with no signal), the one beneath stays.
            onClose={() => { if (layerIn(topOf(nav.now()), 'event')?.key === openEventLayerKey) closeSelectedEventRef.current(); }}
            onOpenBandSettings={isAdmin ? (afterClose) => openPricingOver('branding', afterClose) : undefined}
            // In front of this one: Back from a gig's rehearsal is the gig again (third walk Q6).
            onOpenEvent={(eventId) => { void navigateToEvent(eventId, null, undefined, { again: false, ask: (go) => { go(); } }); }}
            onOpenRehearsal={(eventId, date) => { void navigateToEvent(eventId, date, undefined, { again: false, ask: (go) => { go(); } }); }}
            // The gig stays beneath: Back from the quote is this gig again.
            onOpenQuote={isAdminOfBand(selectedEvent.band_id) ? (quoteId: string) => inItemBand(selectedEvent.band_id, "open it", () => {
              window.dispatchEvent(new Event('bw:close-event-search'));
              setQuoteFocus(quoteId);
              setExpandedCard("quotes");
            }) : undefined}
            // Show readiness "No contract yet": Contracts & docs (the hub's
            // DOCUMENTS), with the new contract filled in for this gig.
            onOpenContract={(newForThisGig) => {
              const ev = selectedEvent;
              inItemBand(ev.band_id, "prepare a contract", () => {
                // Back from Contracts & docs returns to this gig (it stays beneath).
                // A gig opened from Calendar's "Search events" (z-70): close the
                // search, or Contracts & docs (a hub page, z-60) opens under it.
                window.dispatchEvent(new Event('bw:close-event-search'));
                setContractPrefill(newForThisGig ? {
                  eventId: ev.eventId ?? null,
                  eventName: ev.title || '',
                  clientName: ev.clientName || '',
                  clientCompany: ev.clientCompany || '',
                  clientEmail: ev.clientEmail || '',
                  eventDate: ev.date || '',
                } : null);
                setContractForEvent(newForThisGig ? null : ev.eventId ?? null);
                setShowContracts(true);
              });
            }}
            // Case 248: a setlist song at the step that fixes it, in the gig's band. The Repertoire opens
            // in front (sheets over it close); closing it comes back to the gig.
            onOpenSong={
              !selectedEvent.band_id || realBands.some((b) => b.id === selectedEvent.band_id)
                ? (target, from) =>
                    // The song itself, in the gig's setlist (Repertoire 2.0): its Back is this gig.
                    target.page ? openSongPageFrom(selectedEvent.band_id, { setlistId: selectedEvent.setlistId, ...target }, from && selectedEvent.eventId ? () => setSetlistOnOpen({ ...from, eventId: selectedEvent.eventId! }) : undefined) :
                    inItemBand(selectedEvent.band_id, "open it", async () => {
                      // A band just switched to: let it render first, as a notification does.
                      if (selectedEvent.band_id && selectedEvent.band_id !== realBand?.id) await new Promise((r) => setTimeout(r, 150));
                      window.dispatchEvent(new Event('bw:close-event-search'));
                      closeLayersFor("view");
                      // `again`: the gig may itself be over the Repertoire.
                      nav.openHub('repertoire', undefined, { again: true });
                      openSongAt(target);
                    })
                : undefined
            }
            rsvpWaiting={rsvpWaiting}
            lineupNights={openNights}
            nightOut={!!myOpenRow && cantOn(myOpenRow, selectedEvent.date)}
            onNightIn={selectedEvent.eventId && selectedEvent.date ? () => answerNight(selectedEvent.eventId!, selectedEvent.date!.slice(0, 10), 'yes') : undefined}
            userResponse={selectedEventMembership?.status === "confirmed" ? "accepted" : selectedEventMembership?.status === "declined" ? "declined" : selectedEventMembership?.status === "maybe" ? "maybe" : selectedEventMembership?.status === "pending" ? "pending" : "accepted"}
            onAccept={handleEventAccept}
            onDecline={handleEventDecline}
            // GOING / CAN'T: Maybe is no longer offered.
            onRespond={async (status) => {
              if (status === 'confirmed') return handleEventAccept();
              if (status === 'declined') return handleEventDecline();
            }}
            canRespond={!!selectedEventMembership}
            allEvents={myTakenDates}
            // Where a series' nights went: read from every row, those I said no to or am not on too.
            everyNight={inviteEvents}
            nightsICanOpen={nightsICanOpen}
            onNotifyConflict={handleNotifyConflict}
            onEventUpdated={() => Promise.all([refetchEvents(), refetchDashboard?.().catch(() => {})]).then(([read]) => read)}
            onReadAnswer={async () => {
              const id = selectedEvent.eventId;
              if (id) await pageAnswers.reload(id);
              return !id || !answerUnreadRef.current.has(id);
            }}
            onToast={(message, type) => setSaveToast({ message, type })}
            onEdit={() => inItemBand(selectedEvent.band_id, "edit this event", handleEventEdit)}
            onNewRehearsal={handleNewRehearsalWith}
            onAddRehearsal={((gigId?: string) => gigId ? () => inItemBand(selectedEvent.band_id, "add a rehearsal", () => void handleAddRehearsalForGig(gigId)) : undefined)(selectedEvent.eventId)}
            onDelete={(scope, subs, inside) => inItemBand(selectedEvent.band_id, "delete this event", () => handleEventDelete(scope, subs, inside))}
            onCancelGig={(ctx) => inItemBand(selectedEvent.band_id, "cancel this gig", () => handleGigCancel(ctx))}
            onRestoreGig={(ctx) => { const id = selectedEvent.eventId; if (id) inItemBand(selectedEvent.band_id, "put this gig back", () => handleGigRestore(id, ctx)); }}
            onRestoreDate={(day) => inItemBand(selectedEvent.band_id, "restore this date", () => handleRestoreDate(day))}
            onOpenSeriesDate={handleOpenSeriesDate}
            onCancelSeriesDate={(day) => inItemBand(selectedEvent.band_id, "cancel this date", () => handleCancelSeriesDate(day))}
            onDateAlone={handleDateAlone}
            onChat={handleEventChat}
            onConfirmQuote={(ev) => inItemBand(ev.band_id, "confirm this quote", () => handleConfirmQuote(ev))}
            onRevertQuote={(ev) => inItemBand(ev.band_id, "change this quote", () => handleRevertQuote(ev))}
            memberFee={selectedEventMembership?.fee}
            // Admin rights come from the event's own band, not the active one.
            isAdmin={
              selectedEvent.band_id
                ? realBands.find((b) => b.id === selectedEvent.band_id)?.user_role === "admin"
                : isAdmin
            }
          />
        )}
      </AnimatePresence>

      <BandSwitchPrompt request={bandSwitchRequest} onChoose={chooseBandSwitch} />
      {rehearsalTell && <RehearsalSubsToTellSheet {...rehearsalTell} onClose={closeRehearsalTell} />}

      {eventLoadError && (
        // Over a residency in front (z 102, earlier in the page), under the tablet's menu.
        <div className="bw-pane-detail bw-fold-message fixed inset-0 z-[102] bg-background flex items-center justify-center" style={{ paddingTop: 'var(--safe-top)', paddingLeft: 'calc(var(--safe-left) + 24px)', paddingRight: 'calc(var(--safe-right) + 24px)' }}>
          {eventLoadError.kind === 'error' ? (
            <ErrorState
              body={eventLoadError.message || t("Check your connection and try again.")}
              onRetry={() => { const id = eventLoadError.id; setEventLoadError(null); navigateToEvent(id); }}
              onBack={() => setEventLoadError(null)}
              // 12-20 case 30: back to the page it was opened from, by name.
              backLabel={t('Back to {name}', {
                name:
                  nav.top.detail?.id === 'chat' && selectedChat?.name
                    ? selectedChat.name
                    : nav.top.detail?.id === 'event' && selectedEvent?.title
                      ? selectedEvent.title
                      : t(nav.lit === 'Events' ? 'Calendar' : nav.lit),
              })}
            />
          ) : (
            <ErrorState
              title={eventLoadError.title}
              body={eventLoadError.message}
              icon={eventLoadError.kind === 'gone' ? <XCircle className="w-7 h-7" /> : <EyeOff className="w-7 h-7 text-foreground" />}
              onBack={() => setEventLoadError(null)}
              backLabel={t('Close')}
              // Taken off the gig (12-20 case 31): write to an admin, or clear its notices.
              actions={eventLoadError.removed ? [
                ...(eventLoadError.removed.adminId
                  ? [{ label: t('Message the admin'), onClick: () => { const id = eventLoadError.removed!.adminId!; setEventLoadError(null); void messageBandAdmin(id); } }]
                  : []),
                { label: t('Remove notice'), busy: removingNotice, onClick: () => void removeEventNotices(eventLoadError.id) },
              ] : undefined}
            />
          )}
        </div>
      )}

      <AnimatePresence>
        {rsvpNotification && (
          <EventRSVPSheet
            key={rsvpNotification.id}
            notification={rsvpNotification}
            // Conflicts: the member's calendar (not declined, theirs). The invite's own event, for
            // its day and time: every event this phone has, a declined one too (Codex rev4 of #703 #8).
            calendarEvents={myTakenDates}
            inviteEvents={inviteEvents}
            currentUserId={user?.id}
            initialStatus={rsvpPreset}
            onAccept={async (note, shown, keep) => {
              const { kind, noticeFailed } = await answerInvite(rsvpNotification, 'confirmed', note, shown, keep);
              if (kind === 'kept') return;
              if (kind === 'overtaken') return setRsvpNotification(null);
              const navId = rsvpNotification.data?.event_id as string;
              // An availability check (still a quote) isn't on the member's
              // calendar yet: say where it will be instead of opening it.
              const quoteCheck = asksPossible(rsvpNotification.data) && !isAdminOfBand(rsvpNotification.band_id || undefined);
              // A residency's answer covers its nights: its page shows each with its own answer. Its
              // first night may be one declined before (263 keeps a no), which opened as "You can't
              // make it" right after Going (Codex 12-18 F7).
              const openSeries = residencyInviteAnswer(rsvpNotification.data, 'confirmed');
              const seriesBand = rsvpNotification.band_id || undefined;
              setRsvpNotification(null);
              // The page beneath stays (5, 18, 32): a line says what happened.
              const thanks = quoteCheck ? t("Thanks, you're available. It shows in your calendar as soon as it's confirmed as a gig.") : null;
              const failed = noticeFailed as NoticeFailed | null;
              if (failed) sayAnswerDone([failed.outcome], thanks ?? answerDoneText('confirmed', undefined, failed.bandId, asksPossible(rsvpNotification.data)), failed.bandId, failed.retry);
              else if (thanks) setSaveToast({ message: thanks, type: 'success' });
              else if (navId && !openSeries) setSaveToast({ message: answerSentMessage(true, rsvpNotification.data?.event_title as string | undefined, asksPossible(rsvpNotification.data)), type: 'success' });
              if (!quoteCheck && openSeries) setTimeout(() => setOpenResidency({ seriesId: openSeries.seriesId, bandId: seriesBand }), 300);
            }}
            onDecline={async (note, shown, keep) => {
              const asksOf = rsvpNotification.data?.event_id as string | undefined;
              const night = asksOf ? nightToAsk(asksOf, shown?.date) : null;
              const which = night && !keep ? await askWhichDates(asksOf!, night) : 'all';
              if (!which) return;
              if (which === 'night') {
                setRsvpNotification(null);
                setRsvpPreset(undefined);
                answerNight(asksOf!, night!, 'no');
                // Its words go with it, once it is sent.
                const id = nightKey(asksOf!, night!);
                const bandId = rsvpNotification.band_id || '';
                if (note) void (async () => {
                  await sendAnswerNow(id);
                  if (givenNow()[id]?.state !== 'sent') return;
                  await sendHoldNote({ eventId: asksOf!, bandId, date: night! } as DateHold, 'no', note, inviteEventsRef.current.find((e) => e.eventId === asksOf)?.title);
                })().catch(() => setSaveToast({ message: t("Couldn’t save the note. Try again."), type: 'error' }));
                return;
              }
              const { kind, noticeFailed } = await answerInvite(rsvpNotification, 'declined', note, shown, keep);
              if (kind === 'kept') return;
              if (kind === 'overtaken') return setRsvpNotification(null);
              const navId = rsvpNotification.data?.event_id as string;
              // An availability check (still a quote) isn't on the member's
              // calendar yet: say where it will be instead of opening it.
              const quoteCheck = asksPossible(rsvpNotification.data) && !isAdminOfBand(rsvpNotification.band_id || undefined);
              setRsvpNotification(null);
              const thanks = quoteCheck ? t("Thanks, you're not available. The admins can see your answer.") : null;
              const failed = noticeFailed as NoticeFailed | null;
              if (failed) sayAnswerDone([failed.outcome], thanks ?? answerDoneText('declined', failed.previous, failed.bandId), failed.bandId, failed.retry);
              else if (thanks || navId) setSaveToast({ message: thanks ?? answerSentMessage(false), type: 'success' });
            }}
            onClose={() => { setRsvpNotification(null); setRsvpPreset(undefined); }}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {pollNotification && (
          <RehearsalPollVoteSheet
            key={pollNotification.id}
            notification={pollNotification}
            currentUserId={user?.id || ''}
            isAdmin={isAdmin}
            isAdminOfBand={isAdminOfBand}
            onClose={() => setPollNotification(null)}
            onPollRead={settlePollNotices}
            onPollUpdated={() => {
              refetchRehearsalPolls?.();
              refetchEvents();
            }}
            onShowToast={(msg, type, action) => setSaveToast({ message: msg, type, ...(action ? { action } : {}) })}
            onOpenRehearsal={(id) => void navigateToEvent(id)}
            onOpenAdminWizard={(proposal) => {
              setPollNotification(null);
              handleConvertProposal(proposal);
            }}
          />
        )}
        {votePollId && !pollNotification && (
          <RehearsalPollVoteSheet
            key={`poll-${votePollId}`}
            pollId={votePollId}
            currentUserId={user?.id || ''}
            isAdmin={isAdmin}
            isAdminOfBand={isAdminOfBand}
            onClose={() => setVotePollId(null)}
            onPollRead={settlePollNotices}
            onPollUpdated={() => {
              refetchRehearsalPolls?.();
              refetchEvents();
            }}
            onShowToast={(msg, type, action) => setSaveToast({ message: msg, type, ...(action ? { action } : {}) })}
            onOpenRehearsal={(id) => void navigateToEvent(id)}
            onOpenAdminWizard={(proposal) => {
              setVotePollId(null);
              handleConvertProposal(proposal);
            }}
          />
        )}
      </AnimatePresence>

      {/* First-run guided tour: portals to <body>, waits while another layer is open. */}
      {tourUp && <GuidedTour key={`tour-${tourShown ?? tourRole}`} role={tourShown ?? tourRole} onClose={() => { setShowAdminTour(false); setTourAsked(false); }} onAction={runTourAction} away={cardsHidden} />}
      {whatsNewUp && <WhatsNewCards items={whatsNewItems(WHATS_NEW, whatsNewCtx)} onClose={closeWhatsNew} />}

      <AnimatePresence>
        {/* Waits for the welcome tour: one layer at a time on first launch. */}
        {urgentNotification && urgentUp && !tourUp && !layerOpen && !typing && (
          <UrgentNotificationPopup
            key={urgentNotification.id}
            notification={urgentNotification}
            // UX audit B-15: which band asks, for people in more than one.
            bandName={(realBands?.length ?? 0) > 1 ? bandLookup[notificationBandId(urgentNotification) || ''] : undefined}
            onOpen={() => handleOpenUrgentNotification(urgentNotification)}
            onDismiss={() => setUrgentNotification(null)}
          />
        )}
      </AnimatePresence>

      <QuoteLeftSheet
        open={!!quoteLeft}
        onRetry={async () => {
          if (!quoteLeft) return true;
          const left = await deleteLinkedQuotes([quoteLeft]);
          if (left.length) return false;
          setQuoteLeft(null);
          refetchExpandedQuotes?.();
          setSaveToast({ message: t('Quote deleted'), type: 'success' });
          return true;
        }}
        onOpenQuote={() => {
          const id = quoteLeft;
          setQuoteLeft(null);
          closeLayersFor("card");
          setQuoteFocus(id);
          setExpandedCard("quotes");
        }}
        onClose={() => setQuoteLeft(null)}
      />

      <AnimatePresence>
        {showFinanceAttention && (
          <FinanceAttentionPopup
            key="finance-attention"
            items={financePending}
            onOpen={(notif) => {
              settleFinanceAttention(financePending.map((n) => n.id));
              // Read once its screen is open (not if the band switch is cancelled).
              navigateToNotificationTarget(notificationTarget(notif.type, notif.data), notificationBandId(notif), notif.id, true);
            }}
            onLater={() => settleFinanceAttention(financePending.map((n) => n.id))}
          />
        )}
      </AnimatePresence>

      <LeadingCompanionSlot />
      <MiniPlayer bandName={selectedBand?.name} />
      <LyricsViewer />
      <ReadAgain />
      <SongSuggestionsView frontKey={frontKey} pageInFrontRef={suggestionsInFrontRef} />
      <ToPractisePage />
      {/* The band's shared files (audit 12-15 D-20): opened with openBandFiles(). */}
      <BandFilesPage />
      <SuggestSongChangeSheet />
      {(newSong ?? newSongWas.current) && (
        <React.Suspense fallback={null}>
          <NewSong target={(newSong ?? newSongWas.current)!} open={!!newSong} onClose={() => setNewSong(null)} />
        </React.Suspense>
      )}
      <ChordEditor />
      <PersonalLayerSheets />
      {/* A MusicXML chord chart opened with the app: attach it to a song. */}
      <ReceivedChartSheet />
      {/* U2.5: "Deleted “X” · Undo" for songs, setlists and gear. */}
      <UndoDeleteToast />
      <TellAfterDeleteHost front={frontOfTell} />
      {/* The signal's words where the mark on the page already shows it: read aloud, over nothing. */}
      <p role="status" aria-live="polite" className="sr-only" data-testid="said-quietly">{saidQuietly}</p>
      {/* Toasts read aloud (case 311): the toast shows inside a live region
          that is always there, so screen readers announce it as it appears;
          errors at once. Its words are on screen once, not copied. */}
      {(['status', 'alert'] as const).map((region) => (
      <div key={region} role={region} aria-live={region === 'alert' ? 'assertive' : 'polite'} data-bw-toast-live={region}>
      <AnimatePresence>
        {saveToast && !noNotice && (saveToast.type === 'error') === (region === 'alert') && (
          saveToast.minimal ? (
            <motion.div key="layer-1"
              initial={{ opacity: 0, y: 16 * toastRise, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12 * toastRise, scale: 0.95 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className={cn("bw-toast fixed -translate-x-1/2", SMALL_TOAST)}
              style={{ bottom: 'var(--bw-toast-bottom)', left: 'var(--bw-toast-center, calc((100vw - var(--bw-rail-w, 0px)) / 2))' }}
            >
              <ToastText toast={saveToast} />
            </motion.div>
          ) : (
            <motion.div key="layer-2"
              initial={{ opacity: 0, y: 50 * toastRise, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 50 * toastRise, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className={cn(
                "bw-toast bw-pane-float bw-status-clear-inset fixed left-4 right-4 max-w-[500px] mx-auto z-[250] p-4 rounded-2xl bw-label-md shadow-2xl flex items-center justify-between gap-3 border backdrop-blur-md",
                saveToast.type === 'error'
                  ? "bg-destructive-solid text-white border-white/10"
                  : saveToast.type === 'info'
                  ? "bg-zinc-900/95 text-white border-white/20"
                  : "bg-success text-success-foreground border-white/10"
              )}
              data-toast-act={saveToast.action ? '' : undefined}
              style={{ bottom: 'var(--bw-toast-bottom)' }}
              onClick={() => !saveToast.action && setSaveToast(null)}
            >
              {saveToast.type === 'error' ? (
                <AlertCircle className="w-4 h-4 shrink-0 text-white" />
              ) : saveToast.type === 'info' ? (
                <Info className="w-4 h-4 shrink-0 text-white/80" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-white" />
              )}
              <ToastText toast={saveToast} className="flex-1 text-left line-clamp-6 [overflow-wrap:anywhere]" />
              <ToastActions toast={saveToast} close={() => setSaveToast(null)} />
              {/* Error toasts stay until closed (271), so one with an action has its X too. */}
              {(!saveToast.action || saveToast.type === 'error') && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setSaveToast(null);
                  }}
                  aria-label={t("Dismiss notification")}
                  className="relative after:absolute after:-inset-3.5 after:content-[''] text-white/70 hover:text-white shrink-0 ml-2"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </motion.div>
          )
        )}
      </AnimatePresence>
      </div>
      ))}
    </div>
    </TakenDatesProvider>
    </NavProvider>
  );
}


