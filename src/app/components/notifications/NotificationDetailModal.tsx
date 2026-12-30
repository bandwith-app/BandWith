import { goneNotice } from '@/lib/leftBandNotice';
import { reaskWas } from '@/lib/askedAgain';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { SaidBeside } from '@/app/components/bw/saidBeside';
import { LoadFailed, SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { EmptyState, SkeletonRows } from '@/app/components/ui/EmptyState';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { StartPage, useSideBySide } from '@/app/components/bw/StartPage';
import { askSpot, spot, spotScope } from '@/lib/spotlight';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  X,
  Check,
  CheckCheck,
  Calendar,
  CurrencyIcon,
  Bell,
  Music,
  Mic2,
  MessageCircle,
  UserPlus,
  Users,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Poll,
  FileText,
} from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { durations, easings } from '@/styles/motion';
import { parseLocalDate } from '@/lib/dates';
import { HeaderAction, IconButton, NavBackButton, Card, Tag } from '@/app/components/bw/Screen';
import { RailCover } from '@/lib/railActions';
import { useRailLayout } from '@/lib/deviceRegions';
import { useFocusTrap } from '@/lib/focusTrap';
import { PillButton, Selector } from '@/app/components/bw/Form';
import { currencySymbol, useCurrency } from '@/lib/currency';
import { useOptionalBand } from '@/lib/BandContext';
import { AlsoThatDay, alsoOn, otherBandOf } from '@/app/components/event/AlsoThatDay';
import { findCalendarEvent, findEventConflicts, type CalendarEventLike } from '@/lib/eventConflicts';
import { answerNote, isLineupPaymentNotice, notificationBandId, notificationTarget, notificationTargetLabel, withDeclineNote } from '@/lib/notificationRouting';
import { InviteNoticeActions, inviteNoticeKind } from './InviteNoticeActions';
import { SubNotEmailedActions, isSubNotEmailed } from './SubNotEmailedActions';
import { InboxRow } from './InboxRow';
import { useAcceptedEarlier } from '@/app/components/quotes/AcceptedEarlier';
import { useInboxPolls } from '@/app/hooks/useInboxPolls';
import { asks, eventIdOf, foldQuestions, isDateReask, isHoldNotice, pollIdOf, rowState, type RowState } from '@/lib/inboxAsk';
import type { AnswerSeen } from '@/lib/inboxAnswerSeen';
import { undoAnswer, useGivenAnswers, type RowAnswer } from '@/lib/rowAnswer';
import { setOpenedNotice } from '@/lib/openedNotice';
import { holdDay, holdPlace, holdTime, type DateHold } from '@/lib/dateHolds';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';
import { SwipeRow } from '@/app/components/bw/SwipeRow';
import { haptic } from '@/lib/haptics';
import { inviteWhen, isResidencyInvite, movedSinceNotice, type InviteWhen } from '@/lib/inviteWhen';
import { asksAnswer, isNew } from '@/lib/inboxClear';
import { isPlugNotice, plugWords } from '@/lib/plugNotice';
import { usePlugByHand } from '@/app/hooks/usePlugByHand';
import { useSeenRows } from '@/app/hooks/useSeenRows';
import { useSystemBack } from '@/lib/backStack';
import { dateName, t, useT, intlLocale, getLocale } from '@/lib/i18n';
import { localizePushLabel, pushLanguage } from '@/lib/pushLabels';

/** The row's subtitle ("Gig Alert · Summer Fest") with its label in the app language. */
const subtitleOf = (data?: Record<string, unknown> | null): string | null =>
  data?.subtitle ? localizePushLabel(String(data.subtitle), pushLanguage(getLocale())) ?? null : null;
import { inviteFeeCurrency, inviteFeeToShow } from '@/lib/inviteFee';
import { residencyInviteAnswer } from '@/lib/residency';
import { invitePay, nightTimesDiffer, readInviteNights, type InviteNight } from '@/lib/residencyInviteNights';
import { notificationTypeLine } from '@/lib/notificationTypeLine';
import { useUntoldAnswers } from '@/app/hooks/useUntoldAnswers';
import { bodyAfterName, noticeName } from '@/lib/noticeName';
import { oneDateLine } from '@/lib/everyDate';
import { givenFor } from '@/lib/oneNight';
import { useAuth } from '@/lib/AuthContext';
import { useLineupSoFar } from '@/app/hooks/useLineupSoFar';
import { useGigCurrency } from '@/app/hooks/useGigCurrency';
import { LineupSoFar } from '@/app/components/event/LineupSoFar';
import { clockLabel, clockRange } from '@/lib/clock';
import { useToastClear } from '@/app/hooks/useToastClear';
import { englishClockInText } from '@/lib/noticeText';
import { AddToCalendar } from '@/app/components/calendar/AddToCalendar';
import { NoteText } from '@/app/components/ui/Accidentals';

/** Calendar item fields the gig-invitation page reads (subset of EventItem). */
export interface NotificationCalendarEvent extends CalendarEventLike {
  loadInTime?: string;
  soundcheckTime?: string;
  venueName?: string;
  venueAddress?: string;
  distance?: string;
  venueCoordinates?: { lat: number; lng: number };
  venueCity?: string;
  endTime?: string;
  timeSet?: boolean;
  cancelled?: boolean;
  is_recurring?: boolean;
}

export interface NotificationData {
  id: string;
  type: string;
  title: string;
  body?: string;
  data?: Record<string, unknown>;
  band_id?: string;
  created_at: string;
  read: boolean;
  read_at?: string | null;
}

interface NotificationDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  notification: NotificationData | null;
  notifications?: NotificationData[];
  /** Opened; `answered`: its question needs nothing more. */
  onMarkAsRead?: (id?: string, answered?: boolean) => void;
  /** Rows that were on screen, told once one leaves the list. */
  onSeen?: (ids: string[]) => void;
  /** The ids the inbox shows that can be read without an answer. */
  onMarkAllAsRead?: (ids: string[]) => void;
  onDelete?: (id?: string) => void;
  /** Lines that were only to be read, seen: deleted with no word about it. */
  onSeenGone?: (ids: string[]) => void;
  onAction?: (action: string, notificationId?: string) => void;
  /** preset: the answer already chosen in the sheet ("Can't make it" here). */
  /** The answer to open the sheet with: the one tapped, or the current one (sim gate 12-18 #4). */
  onOpenRSVP?: (notification: NotificationData, preset?: 'confirmed' | 'declined') => void;
  /**
   * Case 115 (Dec 20 feedback): Going answers in one tap, here (the inbox stays on the invite).
   * Case 76: "I can play" on a new-date notice after a no. Resolves false when the answer needs
   * the sheet (a residency, a day not read from the event): the sheet opens instead. 'unsent':
   * dealt with, but not sent (kept on this phone, or a newer answer stands). Rejects when nothing
   * was saved (the app says why).
   */
  onQuickAnswer?: (notification: NotificationData, status: 'confirmed') => Promise<boolean | 'unsent'>;
  /** Case 298: answers kept on this phone, by event id: shown as sending, not as still to answer. */
  waitingAnswers?: Record<string, 'confirmed' | 'declined'>;
  onOpenPoll?: (notification: NotificationData) => void;
  /**
   * Opens the screen the notification is about (event, chat, quotes…). When
   * set, tapping such a notification in the list goes straight there.
   */
  onNavigate?: (notification: NotificationData) => void;
  /**
   * The user's calendar (same list EventRSVPSheet gets). Enables timings and the
   * schedule-conflict card on gig invitations; when absent the card is hidden.
   */
  calendarEvents?: NotificationCalendarEvent[];
  /**
   * Every event on this phone, a declined one or one a no given offline hid too (Codex rev3 of
   * #703 #11): for the invite's own event (title, timings, venue). Never for conflicts, which are
   * the user's calendar only (rev4 #8). Absent: calendarEvents.
   */
  inviteEvents?: NotificationCalendarEvent[];
  /**
   * Names of the user's bands by id. Pass it when the user is in more than one
   * band: each notification then says which band it comes from.
   */
  bandNames?: Record<string, string>;
  /**
   * "Clear all": deletes these rows (12-20 #229: everything except what still
   * needs my answer, which stays in the list).
   */
  onClearAll?: (ids: string[]) => void;
  /**
   * A page opened from the Inbox is in front (a gig, a chat: 12-20 case 18).
   * Two panes: the list stays beside it, with no detail page of its own and
   * no focus trap. One pane: the Inbox waits behind it, not shown.
   */
  behind?: boolean;
  /** The list could not be read and none was before: not "No notifications yet". */
  loadFailed?: boolean;
  onRetry?: () => void;
  retrying?: boolean;
  /** The list is the copy kept on this device, from then (no signal). */
  savedAt?: number | null;
  /** 2.0: an answer given on the row, sent once its Undo is over (lib/rowAnswer). */
  onAnswerRow?: (ask: { eventId: string; via: 'invite' | 'hold'; date?: string }, answer: RowAnswer) => void;
  /** The answer sheet, with a note to write. */
  onAnswerNote?: (eventId: string, answer: RowAnswer, via: 'invite' | 'hold') => void;
  /** The admins weren't told of a saved answer: sends the notice again. */
  onTellAdmins?: () => void;
  /** The dates this person is asked to keep free; null: not read yet. */
  holds?: readonly DateHold[] | null;
  /** The person's own answers, by event id. */
  myAnswers?: Record<string, AnswerSeen>;
  /** A poll voted on its row, read again. */
  onPollRead?: (pollId: string, poll: RehearsalPoll | null) => void;
  onPollUpdated?: () => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

const formatTime = (dateStr: string): string => {
  const date = parseLocalDate(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return t('now');
  if (diffMins < 60) return t('{count}m ago', { count: diffMins });
  if (diffHours < 24) return t('{count}h ago', { count: diffHours });
  if (diffDays < 7) return t('{count}d ago', { count: diffDays });
  return dateName(date, { month: 'short', day: 'numeric' });
};

const formatEventDate = (dateStr: string): string => {
  const date = parseLocalDate(dateStr);
  return dateName(date, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

/** The notice's new day and time, and the day it was ("Sat, Jan 23 · 9 PM", "Fri, Jan 22"). */
const reaskDates = (n: NotificationData, moved?: InviteWhen): { now: string; was: string | null; timeOnly: boolean } => {
  const day = (d: unknown) =>
    typeof d === 'string' && d ? dateName(parseLocalDate(d.slice(0, 10)), { weekday: 'short', month: 'short', day: 'numeric' }) : '';
  // Moved again since the notice (review of #734, H1): the event's day and time, "Was" the notice's.
  const date = moved ? moved.date : n.data?.event_date;
  const at = moved ? moved.time : n.data?.event_time;
  const time = typeof at === 'string' && at ? clockLabel(at) : '';
  const now = [day(date) || t('Date TBD'), time].filter(Boolean).join(' · ');
  // What it was: the day where it changed, the time where that did (only the time moved: the time alone).
  const before = !moved ? reaskWas(n.data) : { day: String(n.data?.event_date ?? '').slice(0, 10), time: String(n.data?.event_time ?? '').slice(0, 5) };
  const newDay = typeof date === 'string' ? date.slice(0, 10) : '';
  const newTime = typeof at === 'string' ? at.slice(0, 5) : '';
  const dayWas = before.day && before.day !== newDay ? day(before.day) : '';
  const was = [dayWas, before.time && newTime && before.time !== newTime ? clockLabel(before.time) : ''].filter(Boolean).join(' · ');
  return { now, was: was || null, timeOnly: !dayWas };
};

const cleanNotificationTitle = (title?: string): string => {
  if (!title) return t('NOTIFICATION');
  return title
    .replace(/^[\p{Extended_Pictographic}\uFE0F\u200D✓✗?]+\s*/gu, '')
    .trim();
};


/**
 * Per-type label + colour (Figma: Notifications / Activity — 44pt icon tile in
 * the event colour; the detail hero card uses the same fill).
 * `onDark` = the fill is dark, so the hero badge flips to white.
 */
interface NotificationMeta {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  fill: string;
  onDark: boolean;
}

function getNotificationMeta(type: string, data?: Record<string, unknown>): NotificationMeta {
  const kind = (type || '').toLowerCase();
  const evType = String(data?.event_type || '').toLowerCase();
  // data.tag is an English label ("Gig Alert"): the label comes from the type, translated.

  // UX audit B-17: a fee change is about money, said as "Your fee".
  if (kind === 'fee_changed') {
    return { label: t('Your fee'), icon: CurrencyIcon, fill: 'bg-accent-quote text-accent-quote-foreground', onDark: false };
  }
  // UX audit B-12: the lineup's copy of a payment is about the gig, not their pay.
  if (isLineupPaymentNotice(kind, data)) {
    return { label: t('Gig'), icon: CurrencyIcon, fill: 'bg-accent-gig text-accent-gig-foreground', onDark: false };
  }
  // UX audit B-13: "can't make it" to an invite never accepted is calm;
  // "Dropout alert" stays for someone who had said Going.
  if (data?.response === 'declined' || kind === 'event_declined') {
    return { label: t('Declined'), icon: X, fill: 'bg-surface-inverse text-surface-inverse-foreground', onDark: true };
  }
  if (kind === 'member_dropped_out') {
    return { label: t('Dropout alert'), icon: AlertTriangle, fill: 'bg-destructive-solid text-white', onDark: true };
  }
  // 349: an admin asks how they plug in.
  if (data?.kind === 'plug_in') {
    return { label: t('Input list'), icon: Mic2, fill: 'bg-surface-inverse text-surface-inverse-foreground', onDark: true };
  }
  // b8 12-20 #292: new band files, one line for the band.
  if (kind === 'band_files_added') {
    return { label: t('Band files'), icon: FileText, fill: 'bg-surface-inverse text-surface-inverse-foreground', onDark: true };
  }
  // b8 12-20 #287: a poll gone while it was open.
  if (kind === 'rehearsal_poll' || kind === 'rehearsal_poll_cancelled') {
    return { label: t('Poll'), icon: Poll, fill: 'bg-accent-rehearsal text-accent-rehearsal-foreground', onDark: true };
  }
  if (kind === 'rehearsal_proposal') {
    return { label: t('Proposal'), icon: Mic2, fill: 'bg-accent-rehearsal text-accent-rehearsal-foreground', onDark: true };
  }
  if (kind.includes('rehearsal') || evType === 'rehearsal') {
    return { label: t('Rehearsal'), icon: Music, fill: 'bg-accent-rehearsal text-accent-rehearsal-foreground', onDark: true };
  }
  if (kind.includes('chat')) {
    const isDirect = data?.chatType === 'direct' || data?.tag === 'Direct Message' || !data?.band_id;
    return {
      label: isDirect ? t('Private message') : t('Band message'),
      icon: MessageCircle,
      fill: 'bg-surface-inverse text-surface-inverse-foreground',
      onDark: true,
    };
  }
  // A possible gig to keep free (178): no title, client or fee in it.
  if (kind.startsWith('date_hold')) {
    return { label: t('Possible gig'), icon: Calendar, fill: 'bg-accent-gig text-accent-gig-foreground', onDark: false };
  }
  if (kind === 'event_invite') {
    return { label: t('Gig invitation'), icon: Music, fill: 'bg-accent-gig text-accent-gig-foreground', onDark: false };
  }
  if (kind === 'event_confirmed') {
    return { label: t('Gig confirmed'), icon: CheckCheck, fill: 'bg-accent-gig text-accent-gig-foreground', onDark: false };
  }
  if (kind.includes('gig') || kind.includes('event')) {
    return { label: t('Gig'), icon: Music, fill: 'bg-accent-gig text-accent-gig-foreground', onDark: false };
  }
  if (kind.includes('quote') || kind.includes('payment') || kind.includes('finance')) {
    return { label: t('Finance'), icon: CurrencyIcon, fill: 'bg-accent-quote text-accent-quote-foreground', onDark: false };
  }
  // Walk I4: who joined, left, was removed or asks to join is about the band's people, not an invite.
  if (kind === 'member_joined' || kind === 'member_left' || data?.kind === 'join_request' || data?.kind === 'join_requests_many') {
    return { label: t('Members'), icon: Users, fill: 'bg-surface-inverse text-surface-inverse-foreground', onDark: true };
  }
  if (kind.includes('invite') || kind.includes('member')) {
    return { label: t('Invite'), icon: UserPlus, fill: 'bg-accent-personal text-accent-personal-foreground', onDark: false };
  }
  return { label: t('Alert'), icon: Bell, fill: 'bg-surface-inverse text-surface-inverse-foreground', onDark: true };
}

/** The kind's color as Home says it: a small dot before its word. */
const dotOf = (fill: string) => (fill.startsWith('bg-surface-inverse') ? 'bg-muted-foreground/60' : fill.split(' ')[0]);

/** Key/value line of the Figma "Event specifications" card. */
const KV: React.FC<{ k: string; v: React.ReactNode }> = ({ k, v }) => (
  <div className="flex items-baseline gap-3">
    <span className="bw-body-md text-muted-foreground shrink-0">{k}</span>
    <span className="flex-1 min-w-0 text-right bw-label-md text-foreground [overflow-wrap:anywhere]">{v}</span>
  </div>
);

export const NotificationDetailModal: React.FC<NotificationDetailModalProps> = ({
  isOpen,
  onClose,
  notification,
  notifications = [],
  onMarkAsRead,
  onSeen,
  onMarkAllAsRead,
  onDelete,
  onSeenGone,
  onAction,
  onOpenRSVP,
  onQuickAnswer,
  waitingAnswers,
  onOpenPoll,
  onNavigate,
  calendarEvents,
  inviteEvents,
  bandNames,
  onClearAll,
  behind = false,
  loadFailed,
  onRetry,
  retrying,
  savedAt,
  onAnswerRow,
  onAnswerNote,
  onTellAdmins,
  holds,
  myAnswers,
  onPollRead,
  onPollUpdated,
  onShowToast,
}) => {
  // The invite's own event: from every event on this phone; conflicts: the calendar only (rev4 #8).
  const ownEvents = inviteEvents ?? calendarEvents;
  // Swipe left on a row reveals Delete; one row open at a time.
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  const t = useT();
  const { code: activeCurrency } = useCurrency(); // re-render money labels when the band currency changes
  const bandsForCurrency = useOptionalBand()?.bands;
  /** Band a notification comes from, when the user is in several. */
  const bandOf = (n: NotificationData): string | null => {
    const id = bandNames ? notificationBandId(n) : undefined;
    return (id && bandNames?.[id]) || null;
  };
  // The item open in detail, by id: the list can change under it (a refetch, a switched-off
  // feature's items hidden), and an index would then point at another item or at nothing.
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  // Polls whose dates are being tapped on their row: they stay until Done.
  const [voting, setVoting] = useState<ReadonlySet<string>>(() => new Set());

  // When modal closes or when hub is opened (notification is null), always reset the open item and filter
  useEffect(() => {
    if (!isOpen || !notification) {
      setViewingId(null);
    }
    if (!isOpen) {
      setFilter('all');
      // A row left swiped open closes with the inbox.
      setOpenRowId(null);
      setVoting(new Set());
    }
  }, [isOpen, notification]);

  const allNotifications =
    notifications.length > 0 ? notifications : notification ? [notification] : [];
  /**
   * UX audit B-12: the lineup's "Payment received" read as "you got paid".
   * Said as what happened, with the gig's name from the calendar.
   */
  const shownTitle = (n: NotificationData) => {
    if (isLineupPaymentNotice(n.type, n.data)) {
      const gig = findCalendarEvent(ownEvents, String(n.data?.event_id ?? ''))?.title;
      return gig ? t('The client paid for {gig}', { gig }) : t('The client paid for a gig');
    }
    return cleanNotificationTitle(n.title);
  };
  /** Second walk H3: a band I'm no longer in asks nothing and opens nothing; my own leaving or removal is still read. */
  const gone = (n: NotificationData) => goneNotice(n, bandsForCurrency);
  /** Walk 3-T T2: that line goes once it was seen: listed while the inbox was open, then the inbox closed. */
  const seenOwn = useRef(new Set<string>());
  useEffect(() => {
    if (isOpen) {
      for (const n of allNotifications) if (gone(n)?.own) seenOwn.current.add(n.id);
    } else if (seenOwn.current.size) {
      onSeenGone?.([...seenOwn.current]);
      seenOwn.current.clear();
    }
  });
  const shownBody = (n: NotificationData) => {
    const left = gone(n);
    if (left && !left.own) return t("You're no longer in {band}.", { band: left.band });
    // 361: the stored words send to "the updated app", and this is it.
    if (isPlugNotice(n)) return plugWords(n.data, plugByHand[String(n.data?.band_id ?? '')] ?? null, t, n.body ?? '');
    if (isLineupPaymentNotice(n.type, n.data)) return t('Your payout is still settled by the band admin.');
    // A residency invite's text keeps the fee it was sent with; the pay as it is now is shown from
    // the nights instead (Codex 12-18 F3: "€300 a night" above a fee lowered to €150).
    if (n.type === 'event_invite' && Number(n.data?.member_fee) > 0 && residencyInviteAnswer(n.data, 'confirmed')) return '';
    const shown = withDeclineNote(n.body, n.data);
    // 309: a notice written with "at 20:00" reads in the app's clock in English ("at 8 PM"); the musician's note is left as written.
    return getLocale() === 'en' && n.body ? shown.replace(n.body, englishClockInText(n.body)) : shown;
  };
  // 2.0: they accepted a version behind the quote: which lines, right on the notice.
  const earlier = useAcceptedEarlier(isOpen ? allNotifications.filter((n) => n.type === 'quote_accepted' && n.data?.quote_id).map((n) => String(n.data!.quote_id)) : []);
  const viewed = viewingId ? allNotifications.find((n) => n.id === viewingId) ?? null : null;
  // The open item left the list: back to the list (never a blank detail).
  useEffect(() => {
    if (viewingId && !viewed) setViewingId(null);
  }, [viewingId, viewed]);
  const viewingIndex = viewed ? allNotifications.indexOf(viewed) : null;
  const isListView = viewingIndex === null && !notification;

  // iPhone Duo open (Figma "Open · Notifications / Activity | Notifications /
  // Gig invitation"): the activity list on the leading page and the selected
  // item, answered, on the trailing page. The first item that has a detail
  // page is shown until you pick another.
  const { twoPane, wide } = useRailLayout();
  const laptop = useLaptopPose();
  const split = twoPane && !notification;
  const side = useSideBySide() && !notification;
  // Behind a page opened from it: one pane shows that page only (18).
  const shown = isOpen && !(behind && !split);
  // The list has no menu and no bar under it: a message ("4 cleared. Undo") sits at its foot.
  const listAlone = shown && !split && isListView;
  useEffect(() => {
    if (!listAlone) return;
    const root = document.documentElement;
    root.setAttribute('data-bw-inbox-list', '');
    return () => root.removeAttribute('data-bw-inbox-list');
  }, [listAlone]);
  // Two pages: the list and the detail are one modal dialog with one focus
  // trap, so the keyboard moves between them. Beside a page opened from it,
  // the list is only a list: that page has the keyboard.
  // The app's messages show above the answers, on the phone's page and on the split's (115, 298).
  const barRef = useToastClear();
  const paneBarRef = useToastClear();
  const splitRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(splitRef, isOpen && split && !behind);
  // One page: the inbox is a modal dialog with its own trap. Folding the Duo
  // swaps one trap for the other in one go: focus moves into the new frame.
  const pageRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(pageRef, shown && !split);

  const { user: authUser } = useAuth();
  const isPollNotif = (n: NotificationData) => n.type === 'rehearsal_poll' || n.type === 'rehearsal_proposal';
  const given = useGivenAnswers();
  const plugByHand = usePlugByHand(isOpen ? allNotifications.filter(isPlugNotice).map((n) => String(n.data?.band_id ?? '')).filter(Boolean) : []);
  const untold = useUntoldAnswers(authUser?.id);
  const { polls, reading: readingPoll, reload: reloadPoll } = useInboxPolls(allNotifications.filter((n) => isOpen || !n.read).map(pollIdOf).filter((id): id is string => !!id), authUser?.id, isOpen);
  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  // Case 298: an invite whose answer waits on this phone is sending, not still to answer.
  // A new-date notice too (case 76: "I can play" with no signal is not yet a Going).
  const waitingOf = (n: NotificationData): 'confirmed' | 'declined' | undefined =>
    (n.type === 'event_invite' || isDateReask(n)) && n.data?.event_id ? waitingAnswers?.[String(n.data.event_id)] : undefined;
  /** What a row is now: read from the event, the possible date or the poll, never from the notice's copy. */
  const stateOf = (n: NotificationData): RowState => {
    const eventId = eventIdOf(n);
    const pollId = pollIdOf(n);
    const state = rowState(n, {
      userId: authUser?.id,
      event: findCalendarEvent(ownEvents, eventId),
      mine: eventId ? myAnswers?.[eventId] : undefined,
      hold: isHoldNotice(n) && holds ? holds.find((h) => h.eventId === eventId) ?? null : undefined,
      poll: pollId ? polls[pollId] : undefined,
      voting: !!pollId && voting.has(pollId),
      today: todayIso,
      now,
    });
    // Sent, the calendar not read again yet: it never asks again for a moment.
    const mine = state.kind === 'ask' ? givenFor(given, state.eventId) : undefined;
    const sent = mine?.state === 'sent' ? mine : null;
    return sent && state.kind === 'ask' ? { kind: 'answered', answer: sent.night ? 'yes' : sent.answer, possible: state.ask === 'possible', eventId: state.eventId } : state;
  };
  // One question, one row. UX audit B-16: what still asks is on top, whatever its age, opened or not;
  // "Mark all read" and "Clear" (#229) leave it.
  const rows = foldQuestions(allNotifications, stateOf);
  const needsAnswer = (n: NotificationData) => asks(stateOf(n)) && !waitingOf(n);
  const rowIsNew = (r: (typeof rows)[number]) => isNew(r.row) && (r.state.kind !== 'over');
  const displayedRows = filter === 'unread' ? rows.filter(rowIsNew) : rows;
  const unreadCount = rows.filter(rowIsNew).length;
  const pinned = displayedRows.filter((r) => needsAnswer(r.row));
  const sending = displayedRows.filter((r) => !needsAnswer(r.row) && !!waitingOf(r.row));
  const others = displayedRows.filter((r) => !needsAnswer(r.row) && !waitingOf(r.row));
  const clearable = rows.filter((r) => !needsAnswer(r.row) && !waitingOf(r.row)).flatMap((r) => r.ids);
  const markable = rows.filter((r) => rowIsNew(r) && !needsAnswer(r.row)).flatMap((r) => r.ids);

  // Any copy still new: the bell counts it, also under a row with no mark of its own.
  const newIds = new Set(allNotifications.filter(isNew).map((n) => n.id));
  useSeenRows(
    isOpen && (split || (isListView && !behind)),
    displayedRows.filter((r) => r.ids.some((id) => newIds.has(id))).map((r) => ({ id: r.row.id, ids: r.ids })),
    onSeen,
  );

  // Determine which notification to show in detail view
  const detailNotif = viewed
    ? viewed
    : notification;

  // A notification opens at its top: the scroll left by the list (or the last card) never cuts the card's head off (Laptop pose, case 309).
  const detailId = detailNotif?.id;
  useEffect(() => {
    if (!detailId) return;
    document.querySelectorAll<HTMLElement>('[data-bw-notif-scroll]').forEach((el) => {
      el.scrollTop = 0;
    });
  }, [detailId]);

  // Gig invitation: who else is on it so far (names, parts, answers; no fees).
  const inviteEventId =
    detailNotif?.type === 'event_invite' && detailNotif.data?.event_id ? String(detailNotif.data.event_id) : null;
  // My answer is read for a new-date notice too (case 76: it must not ask again once answered).
  const answerEventId = inviteEventId ?? (detailNotif && isDateReask(detailNotif) ? String(detailNotif.data?.event_id) : null);
  // Read again after an answer, and each time the inbox opens (review of #734, H2).
  const [lineupRead, setLineupRead] = useState(0);
  const answerLineup = useLineupSoFar(isOpen ? answerEventId : null, detailNotif ? notificationBandId(detailNotif) : null, authUser?.id, lineupRead);
  const inviteLineup = inviteEventId ? answerLineup : null;
  // The event's day and time as this phone has them now, and whether the notice still says them
  // (review of #734, H1). A residency's nights are read on their own.
  const askedWhen =
    detailNotif && answerEventId && !isResidencyInvite(detailNotif.data)
      ? inviteWhen(detailNotif.data, findCalendarEvent(ownEvents, answerEventId))
      : null;
  const movedWhen = askedWhen && movedSinceNotice(detailNotif?.data, askedWhen) ? askedWhen : null;
  // A residency invite (final total audit 12-18 #7): the pay as it is now, in the nights' own
  // currency (the invite keeps the fee it was sent with and carries no currency). Until it is
  // read, no amount: never the band's currency guessed.
  const residencyNightIds = detailNotif?.type === 'event_invite' ? residencyInviteAnswer(detailNotif.data, 'confirmed')?.eventIds ?? [] : [];
  const residencyKey = residencyNightIds.join(',');
  const [residencyRead, setResidencyRead] = useState<{ key: string; nights: InviteNight[] } | null>(null);
  useEffect(() => {
    if (!residencyKey || !authUser?.id) return;
    let alive = true;
    void readInviteNights(residencyKey.split(','), authUser.id).then((nights) => {
      if (alive && nights) setResidencyRead({ key: residencyKey, nights });
    });
    return () => {
      alive = false;
    };
  }, [residencyKey, authUser?.id]);
  // Its nights as they are now, by day (#6): each at its own time when the times differ, never
  // the one start the invite was sent with.
  const residencyNights = useMemo(
    () =>
      residencyKey && residencyRead?.key === residencyKey
        ? [...residencyRead.nights].sort((a, b) => `${a.date ?? ''} ${a.time ?? ''}`.localeCompare(`${b.date ?? ''} ${b.time ?? ''}`))
        : null,
    [residencyKey, residencyRead],
  );
  const nightsPay = residencyNights ? invitePay(residencyNights) : null;
  // Case 181: a gig invite with no currency of its own reads the gig's saved one, as the answer
  // sheet does (a EUR gig of a USD band is "€200", never "$200"); none saved: the band's. Until
  // it is read, no amount.
  const inviteOwnCurrency = /^[A-Za-z]{3}$/.test(String(detailNotif?.data?.currency ?? '').trim());
  // Review L6: an invite with no fee to show has no amount to put a currency on: nothing is read.
  const inviteHasFee = inviteFeeToShow(detailNotif?.data as Record<string, unknown> | undefined) != null;
  const inviteGigCurrency = useGigCurrency(residencyKey ? null : inviteEventId, inviteOwnCurrency || !inviteHasFee);
  const inviteCurrencyKnown = inviteOwnCurrency || !inviteEventId || !!residencyKey || typeof inviteGigCurrency === 'object';
  const inviteFeeCode = (d: Record<string, unknown>) => {
    const gig = typeof inviteGigCurrency === 'object' ? inviteGigCurrency.code : null;
    return inviteFeeCurrency(gig ? { ...d, currency: gig } : d, detailNotif ? notificationBandId(detailNotif) : null, bandsForCurrency as { id?: string; pricing_currency?: string }[] | undefined, activeCurrency);
  };
  const nightTimesVary = !!residencyNights && nightTimesDiffer(residencyNights);

  // Auto-mark notification as read when viewed in detail (not the one the
  // open display shows by itself next to the list). Once per notification
  // while the inbox is open: the item on screen is a snapshot that stays
  // "unread", and the parent passes a new callback on every render, so this
  // used to write and refetch in a loop (audit 07 #9).
  const markedReadRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!isOpen) markedReadRef.current.clear();
  }, [isOpen]);
  useEffect(() => {
    // Looked at in the list is not opened yet. An invite too: out of the number, still under "Needs your answer" (the app tells opened from answered).
    if (isOpen && detailNotif && (isNew(detailNotif) || (!detailNotif.read && !asksAnswer(detailNotif))) && onMarkAsRead && !markedReadRef.current.has(detailNotif.id)) {
      markedReadRef.current.add(detailNotif.id);
      onMarkAsRead(detailNotif.id);
    }
  }, [isOpen, detailNotif?.id, detailNotif?.read, detailNotif?.read_at, onMarkAsRead]);

  const handleClose = () => {
    setViewingId(null);
    setFilter('all');
    onClose();
  };

  const backToList = () => setViewingId(null);
  /** Back to the list when it is beside or under the detail, else the inbox closes. */
  const backToListOrClose = () => {
    if (viewingIndex !== null) backToList();
    else if (!split) handleClose();
  };
  // Android Back and Escape from an opened item return to the list, like its
  // Back button (two pages show both, so there it closes the inbox).
  useSystemBack(isOpen && !behind && viewingIndex !== null && !split, backToList);

  const handleAction = (action: string, notificationId?: string) => {
    setViewingId(null);
    onAction?.(action, notificationId || detailNotif?.id);
  };

  const handleDelete = (id?: string) => {
    const target = id || detailNotif?.id;
    setViewingId(null);
    // Never "delete without an id": that must not mean all of them.
    if (target) onDelete?.(target);
  };



  const isPollType = detailNotif?.type === 'rehearsal_poll' || detailNotif?.type === 'rehearsal_proposal';
  const detailTarget = detailNotif ? notificationTarget(detailNotif.type, detailNotif.data) : null;

  const renderListHeader = () => (
            <header className={cn('shrink-0 px-4 pb-3 bg-background', laptop && 'flex flex-col')} style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
              <div className="max-w-xl mx-auto w-full flex items-end gap-3">
                <div className="flex-1 min-w-0 flex flex-col gap-1">
                  <p className="bw-label-sm text-muted-foreground">{t('Activity & updates')}</p>
                  <h1 className="bw-display-lg text-foreground [overflow-wrap:anywhere]">{t('Inbox')}</h1>
                </div>
                {split ? (
                  // One way out, not two with the same name: the rail's Back on
                  // the Duo book, a close button here on a tablet.
                  <NavBackButton label={t('Close notifications')} icon={<X />} onClick={handleClose} />
                ) : (
                  <>
                    <RailCover pane />
                    <HeaderAction pane label={t('Close notifications')} icon={<X />} onClick={handleClose} />
                  </>
                )}
              </div>
              {laptop && renderFirst()}
            </header>
  );
  const renderDetailHeader = () => (
            <header className="shrink-0 px-4 pb-3 bg-background" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
              <div className="max-w-xl mx-auto w-full h-11 flex items-center gap-3">
                {split ? null : viewingIndex !== null ? (
                  <NavBackButton pane label={t('Back to notification list')} onClick={backToList} />
                ) : (
                  <>
                    <RailCover pane />
                    <HeaderAction pane label={t('Close notifications')} icon={<X />} onClick={handleClose} />
                  </>
                )}
                <p data-notice-head="" className={cn('flex-1 min-w-0 bw-label-sm text-muted-foreground truncate', split ? 'text-left' : 'text-center')}>{t('Notification detail')}</p>
                <HeaderAction pane label={t('Delete notification')} variant="ghost" icon={<Trash2 />} onClick={() => handleDelete(detailNotif?.id)} />
              </div>
            </header>
  );
  /** Opens the real thing; its own page here only when there is nothing else to open. */
  const openRow = (notif: NotificationData, state: RowState) => {
    const left = gone(notif);
    if (left) {
      // Walk 3-T T2: my own leaving or removal is a line to read, nothing more.
      if (left.own) return;
      return onShowToast?.(t("You're no longer in {band}.", { band: left.band }), 'info');
    }
    if (isPollNotif(notif) && onOpenPoll && !(state.kind === 'over' && state.why === 'gone')) return onOpenPoll(notif);
    // A gig I said no to is off my calendar, and one answered with no signal may be too: its page
    // would say "not on this device". The answer sheet has its day and place, and the answer to change.
    const saidNo = state.kind === 'answered' && state.answer === 'no' && !state.possible;
    if (onOpenRSVP && (waitingOf(notif) || saidNo) && (notif.type === 'event_invite' || isDateReask(notif)) && !isResidencyInvite(notif.data)) {
      return onOpenRSVP(notif, waitingOf(notif) ?? 'declined');
    }
    const target = notificationTarget(notif.type, notif.data);
    // A residency is answered for its nights, and an event not on this phone has no page to open: both here.
    const here =
      (state.kind === 'open' && !isPollNotif(notif) && notif.data?.kind !== 'plug_in') ||
      (state.kind === 'over' && (state.why === 'free' || state.why === 'gone')) ||
      (isResidencyInvite(notif.data) && notif.type === 'event_invite');
    if (!here && target && onNavigate) {
      // The page it opens says why: these words, a musician's note in full.
      if (target.screen === 'event' && target.eventId) setOpenedNotice({ eventId: target.eventId, title: shownTitle(notif), body: shownBody(notif) || undefined });
      return onNavigate(notif);
    }
    setViewingId(notif.id);
  };
  const holdOf = (n: NotificationData): DateHold | undefined => (isHoldNotice(n) ? holds?.find((h) => h.eventId === eventIdOf(n)) : undefined);
  /** Day, time and place of a question, as they are now, and the day it was. */
  const factsOf = (n: NotificationData, state: RowState): { facts?: string; was?: string; also?: string; askDate?: string; repeats?: boolean } => {
    const eventId = eventIdOf(n);
    const hold = holdOf(n);
    if (hold) {
      const also = state.kind === 'ask' ? alsoOn(calendarEvents, { eventId, date: hold.date, bandId: hold.bandId }, t('Event')) : undefined;
      // The day is its title: a possible date has no name to tell.
      return { facts: [holdTime(hold), holdPlace(hold)].filter(Boolean).join(' · '), also, askDate: state.kind === 'ask' ? hold.date : undefined };
    }
    if (n.type !== 'event_invite' && !isDateReask(n)) return {};
    if (isResidencyInvite(n.data)) return {};
    const ev = findCalendarEvent(ownEvents, eventId);
    const at = inviteWhen(n.data, ev);
    if (!at.date) return {};
    const place = ev?.venueName || ev?.venueCity || (n.data?.venue as string | undefined);
    const moved = movedSinceNotice(n.data, at) && n.data?.event_date;
    // Asked again after a yes comes as an invitation: it says the day it was too.
    const again = isDateReask(n) || String(n.data?.reask) === 'true';
    const old = again && !moved ? reaskWas(n.data).day : moved ? n.data?.event_date : null;
    const was = typeof old === 'string' && old && old.slice(0, 10) !== at.date.slice(0, 10) ? t('Was {date}', { date: holdDay(old.slice(0, 10)) }) : undefined;
    const also = state.kind === 'ask' ? alsoOn(calendarEvents, { eventId, date: at.date, bandId: n.band_id }, t('Event')) : undefined;
    return { facts: [holdDay(at.date), clockRange(at.time, ev?.endTime), place].filter(Boolean).join(' · '), was, also, askDate: state.kind === 'ask' ? at.date : undefined, repeats: at.series?.repeats };
  };

  /** How a notice is called in the list: its small line, its title, when and where, its own words. */
  const wordsOf = (notif: NotificationData, state: RowState) => {
    const meta = getNotificationMeta(notif.type, notif.data);
    const { facts, was, also, askDate, repeats } = factsOf(notif, state);
    const pollId = pollIdOf(notif);
    const eventName = findCalendarEvent(ownEvents, eventIdOf(notif))?.title;
    const nameNow = notif.type === 'event_invite' ? eventName : undefined;
    // What happened, small; what it is about, big (lib/noticeName). A possible date has no name: its day.
    const holdDate = isHoldNotice(notif) && !holdOf(notif) && notif.data?.event_date ? holdDay(String(notif.data.event_date).slice(0, 10)) : '';
    const named = notif.type === 'event_invite' || (isHoldNotice(notif) && !holdDate) || isLineupPaymentNotice(notif.type, notif.data)
      ? null
      : holdDate
        ? { kind: notif.type === 'date_hold' || state.kind === 'over' ? t('Possible gig') : shownTitle(notif), name: holdDate }
        : noticeName({ ...notif, title: shownTitle(notif) }, { event: eventName, poll: pollId ? polls[pollId]?.title : null });
    const title =
      // The gig's name as it is now; the notice's own copy when the gig isn't on this phone.
      notif.type === 'event_invite' && (nameNow || notif.data?.event_title)
        ? nameNow || String(notif.data!.event_title)
        : isHoldNotice(notif) && holdOf(notif) ? holdDay(holdOf(notif)!.date)
          : (state.kind === 'poll' || state.kind === 'voted') && pollId && polls[pollId]?.title ? polls[pollId]!.title!
            : named?.name ?? shownTitle(notif);
    // The same small words as Home's Your turn.
    const label = state.kind === 'ask' && state.ask === 'possible' ? t('Possible gig') : state.kind === 'poll' || state.kind === 'voted' ? t('Rehearsal poll') : named?.kind || meta.label;
    // A push subtitle names the gig ("Gig · Rooftop Session"): not again above its name.
    const typeLine = notificationTypeLine(label, bandOf(notif), named ? null : subtitleOf(notif.data));
    const text = facts ? '' : shownBody(notif);
    // The day, the time and the place say it for a question; the notice's own words for the rest.
    return { meta, pollId, title, typeLine, facts, was, also, askDate, repeats, body: (named ? bodyAfterName(text, named.name) : text) || undefined };
  };

  const renderRow = ({ row: notif, state, ids }: (typeof rows)[number]) => {
    const { meta, pollId, title, typeLine, facts, was, also, askDate, body, repeats } = wordsOf(notif, state);
    const IconComponent = meta.icon;
    const waiting = waitingOf(notif);
    const row = (
      <InboxRow
        state={state}
        icon={<IconComponent />}
        dot={dotOf(meta.fill)}
        typeLine={typeLine}
        time={formatTime(notif.created_at)}
        title={title}
        facts={facts}
        was={was ?? (notif.type === 'quote_accepted' ? earlier[String(notif.data?.quote_id ?? '')] : undefined)}
        body={body}
        note={answerNote(notif.data)}
        alsoThatDay={also}
        askDate={askDate}
        repeats={state.kind === 'ask' && repeats}
        unread={isNew(notif) && state.kind !== 'over'}
        waiting={waiting}
        given={state.kind === 'ask' ? givenFor(given, state.eventId) : undefined}
        onOpen={gone(notif)?.own ? undefined : () => openRow(notif, state)}
        onAnswer={(answer) => {
          if (state.kind !== 'ask') return;
          const date = inviteWhen(notif.data, findCalendarEvent(ownEvents, state.eventId)).date;
          onAnswerRow?.({ eventId: state.eventId, via: state.via, date }, answer);
        }}
        onUndo={() => state.kind === 'ask' && undoAnswer(state.eventId)}
        onNote={onAnswerNote && state.kind === 'ask' ? (answer) => onAnswerNote(state.eventId, answer, state.via) : undefined}
        onTellAdmins={state.kind === 'answered' && onTellAdmins && untold.some((u) => u.eventId === state.eventId) ? onTellAdmins : undefined}
        openLabel={state.kind === 'open' ? (notif.type === 'rehearsal_proposal' ? t('View proposal') : t('Answer')) : state.kind === 'poll' && !state.poll ? t('Vote on dates') : undefined}
        reading={!!pollId && !!authUser?.id && readingPoll(pollId)}
        poll={
          pollId && authUser?.id
            ? {
                userId: authUser.id,
                touched: voting.has(pollId),
                onTouched: () => setVoting((v) => (v.has(pollId) ? v : new Set(v).add(pollId))),
                onDone: () => {
                  setVoting((v) => new Set([...v].filter((id) => id !== pollId)));
                  onPollRead?.(pollId, polls[pollId] ?? null);
                },
                onOpen: () => openRow(notif, state),
                onUpdated: () => {
                  void reloadPoll(pollId);
                  onPollUpdated?.();
                },
                onShowToast,
              }
            : undefined
        }
      />
    );
    // What still asks is answered, not thrown away.
    const removable = onDelete && !(asks(state) && !waiting);
    return (
      <li key={notif.id} data-notice={notif.id}>
        {removable ? (
          <SwipeRow
            deleteLabel={t('Delete notification: {title}', { title })}
            open={openRowId === notif.id}
            onOpenChange={(o) => setOpenRowId(o ? notif.id : null)}
            onDelete={() => {
              haptic.delete();
              setOpenRowId(null);
              if (ids.length > 1 && onClearAll) onClearAll(ids);
              else onDelete(notif.id);
            }}
          >
            {row}
          </SwipeRow>
        ) : (
          row
        )}
      </li>
    );
  };
  /** iPhone Duo as a laptop: the first one large on the Display, as To-dos does; its row, to answer, is on the Deck. */
  function renderFirst() {
    const turn = pinned[0];
    const first = turn ?? displayedRows[0];
    if (!first) return null;
    const { title, typeLine, facts, body } = wordsOf(first.row, first.state);
    return (
      <div aria-hidden data-testid="first-notice" className="max-w-xl mx-auto w-full mt-auto flex flex-col gap-2" style={{ paddingBottom: 'calc(var(--bw-deck-top) - var(--bw-display-h) + 12px)' }}>
        <span className="bw-label-sm text-muted-foreground">{turn ? t('Your turn') : typeLine}</span>
        <span className="bw-display-lg line-clamp-3 [overflow-wrap:anywhere]">{title}</span>
        {(facts || body) && <span className="bw-body-md text-muted-foreground line-clamp-2">{facts || body}</span>}
      </div>
    );
  }
  /** What the right column says of an empty or unread inbox, so the list doesn't (saidBeside.ts): nothing once a notice or its page stands there. */
  function saidOnRight(): string[] {
    if (!side || detailNotif || behind) return [];
    if (loadFailed && allNotifications.length === 0) return [t('Couldn’t load your notifications')];
    return displayedRows.length ? [] : [t('All caught up'), t('No notifications yet')];
  }

  /**
   * The right half while nothing is picked: the first one that waits for me, else the newest, with what it says and the
   * one button that opens it. Only shown: nothing is read or answered, and it is no step of Back.
   */
  function renderStart() {
    if (loadFailed && allNotifications.length === 0) return <StartPage column title={t('Your inbox')}><LoadFailed message={t('Couldn’t load your notifications')} onRetry={onRetry} retrying={retrying} /></StartPage>;
    // The list's own rows: on "Unread" with all read there is none.
    const waits = displayedRows.find((r) => needsAnswer(r.row));
    const first = waits ?? displayedRows[0];
    if (!first && rows.length > 0) {
      return <StartPage column title={t('All caught up')} line={t("No unread notifications. We'll ping you for invites, polls and payments.")} />;
    }
    if (!first) {
      return retrying
        ? <StartPage column title={t('Your inbox')} />
        : <StartPage column title={t('No notifications yet')} line={t("We'll ping you for invites, polls and payments.")} />;
    }
    const { meta, title, typeLine, facts, was, also, body } = wordsOf(first.row, first.state);
    const Icon = meta.icon;
    const facts2 = [facts, was, also].filter((x): x is string => !!x);
    return (
      <StartPage
        column
        head={<span className="bw-label-sm text-muted-foreground">{waits ? t('Your turn') : typeLine}</span>}
        title={title}
        line={body}
        rows={facts2.map((x) => ({ icon: <Icon />, title: x }))}
        action={gone(first.row)?.own ? undefined : (
          // A row that waits has the lime answer in the list: one lime at a time.
          <PillButton size="main" variant={waits ? 'outline' : 'primary'} onClick={() => openRow(first.row, first.state)}>
            {t('Open', { context: 'action' })}
          </PillButton>
        )}
      />
    );
  }
  const section = (title: string, list: typeof rows, action?: React.ReactNode) =>
    list.length > 0 && (
      <div role="group" className="flex flex-col gap-2" aria-label={title}>
        <div className="flex items-center gap-3 min-h-11">
          <h2 className="flex-1 min-w-0 flex items-center gap-2 bw-label-md text-foreground">{title}</h2>
          {action}
        </div>
        <ul className="flex flex-col gap-3">{list.map(renderRow)}</ul>
      </div>
    );

  const renderList = () => (
    <>
      {allNotifications.length > 0 && (
        // One line; where it doesn't fit (a tablet's list pane) "Mark all read" goes under.
        <div data-bw-inbox-filters className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2">
            <Selector size="md" selected={filter === 'all'} onClick={() => setFilter('all')} count={rows.length}>
              {t('All')}
            </Selector>
            <Selector size="md" selected={filter === 'unread'} onClick={() => setFilter('unread')} count={unreadCount}>
              {t('Unread')}
            </Selector>
          </div>
          {markable.length > 0 && onMarkAllAsRead && (
            <PillButton variant="outline" size="sm" fullWidth={false} onClick={() => onMarkAllAsRead(markable)} className="ml-auto min-h-11">
              {/* Its words are its name (WCAG 2.5.3): no shorter label on the face. */}
              {t('Mark all read')}
            </PillButton>
          )}
        </div>
      )}
      <SavedCopyLine savedAt={savedAt} />
      {loadFailed && allNotifications.length === 0 ? (
        <LoadFailed message={t('Couldn’t load your notifications')} onRetry={onRetry} retrying={retrying} />
      ) : retrying && allNotifications.length === 0 ? (
        // Still being read: not "No notifications yet" (a Wi-Fi that hangs).
        <SkeletonRows lead="circle" count={5} />
      ) : displayedRows.length === 0 ? (
        side && allNotifications.length === 0 ? null : <EmptyState title={allNotifications.length > 0 ? t('All caught up') : t('No notifications yet')}>
          {filter === 'unread' ? t("No unread notifications. We'll ping you for invites, polls and payments.") : t("We'll ping you for invites, polls and payments.")}
        </EmptyState>
      ) : (
        <>
          {/* Named as on Home. */}
          {section(t('Your turn'), pinned)}
          {section(t('Sending'), sending)}
          {section(
            pinned.length + sending.length > 0 ? t('Other notifications') : t('Notifications'),
            others,
            // Beside what it clears; Undo is in its message, so nothing to confirm.
            onClearAll && filter === 'all' && clearable.length > 0 && (
              <PillButton
                variant="outline"
                size="sm"
                fullWidth={false}
                icon={<Trash2 className="w-4 h-4" />}
                onClick={() => {
                  haptic.delete();
                  onClearAll(clearable);
                }}
                aria-label={`${t('Clear', { context: 'notifications' })}: ${pinned.length + sending.length > 0 ? t('Other notifications') : t('Notifications')}`}
                className="min-h-11"
              >
                {t('Clear', { context: 'notifications' })}
              </PillButton>
            ),
          )}
        </>
      )}
    </>
  );
  const renderDetail = () =>
    detailNotif ? (
                <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-right-4 duration-200">
                  {(() => {
                    const meta = getNotificationMeta(detailNotif.type, detailNotif.data);
                    return (
                      <div
                        className={cn('p-5 rounded-[24px] flex flex-col gap-3', meta.fill, detailTarget && onNavigate && detailNotif.type !== 'event_invite' && !isDateReask(detailNotif) && 'cursor-pointer active:scale-[0.99] transition-transform')}
                        {...(detailTarget && onNavigate && detailNotif.type !== 'event_invite' && !isDateReask(detailNotif)
                          ? {
                              role: 'button',
                              tabIndex: 0,
                              onClick: () => onNavigate(detailNotif),
                              onKeyDown: (e: React.KeyboardEvent) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  onNavigate(detailNotif);
                                }
                              },
                            }
                          : {})}
                      >
                        <div className="flex items-center gap-2 flex-wrap">
                          <Tag variant="solid" className={meta.onDark ? 'bg-white text-black' : undefined}>
                            {meta.label}
                          </Tag>
                          {(() => {
                            const fromBand = bandOf(detailNotif);
                            return fromBand && fromBand !== String(detailNotif.data?.subtitle ?? '') && fromBand !== subtitleOf(detailNotif.data) ? (
                              <Tag variant="outline" className="border-current text-current">
                                {fromBand}
                              </Tag>
                            ) : null;
                          })()}
                          {Boolean(detailNotif.data?.subtitle) && (
                            <Tag variant="outline" className="border-current text-current">
                              {subtitleOf(detailNotif.data)}
                            </Tag>
                          )}
                          <span className="flex-1" />
                          <span className="bw-label-xs opacity-85">{formatTime(detailNotif.created_at)}</span>
                        </div>
                        <h2 className="bw-display-lg [overflow-wrap:anywhere]"><NoteText text={shownTitle(detailNotif)} /></h2>
                        {shownBody(detailNotif) && <p className="bw-body-md">{shownBody(detailNotif)}</p>}
                      </div>
                    );
                  })()}

                  {detailNotif.data && (() => {
                    const d = detailNotif.data as Record<string, any>;
                    // A residency invite sent from "Edit all upcoming nights" has no event_date: its
                    // nights, as read, are its dates (Codex 12-18 F3).
                    // Moved since the notice: the page shows the event's day and time now (H1).
                    const noticeDate = movedWhen?.date ?? (d.event_date ? String(d.event_date) : '');
                    const noticeTime = movedWhen ? movedWhen.time : d.event_time ? String(d.event_time) : null;
                    const hasEventData = !!noticeDate || !!residencyKey;
                    const firstDate = noticeDate || residencyNights?.[0]?.date;
                    const hasGenericFields = !!(d.invitee_email || d.inviter_name || d.member_name);

                    if (!hasEventData && !hasGenericFields) return inviteLineup ? <LineupSoFar lineup={inviteLineup} /> : null;

                    const isInvite = detailNotif.type === 'event_invite';
                    const eventId = d.event_id ? String(d.event_id) : null;
                    const calEvent = hasEventData ? findCalendarEvent(ownEvents, eventId) : null;

                    // Figma "Timings": load-in · soundcheck · start, only the ones we have.
                    const loadIn = (d.load_in_time as string | undefined) || calEvent?.loadInTime;
                    const soundcheck = (d.soundcheck_time as string | undefined) || calEvent?.soundcheckTime;
                    const start = noticeTime || undefined;
                    const timings = [
                      loadIn && t('Load-in {time}', { time: clockLabel(loadIn) || loadIn }),
                      soundcheck && t('Soundcheck {time}', { time: clockLabel(soundcheck) || soundcheck }),
                      start && t('Start {time}', { time: clockLabel(start) || start }),
                    ]
                      .filter(Boolean)
                      .join(' · ');

                    const venue = (d.venue as string | undefined) || calEvent?.venueName;
                    const venueAddress = (d.venue_address as string | undefined) || calEvent?.venueAddress;
                    // Distance only when the event has real coordinates and a computed distance.
                    const distance = calEvent?.venueCoordinates && calEvent?.distance ? String(calEvent.distance) : null;

                    // "Event" KV only when it adds something beyond the hero title.
                    const eventTitle = d.event_title ? String(d.event_title) : '';
                    const showEventKV =
                      !!eventTitle &&
                      eventTitle.trim().toLowerCase() !== cleanNotificationTitle(detailNotif.title).trim().toLowerCase();

                    // Conflicts: only when we actually have the user's calendar.
                    const canCheckConflicts = isInvite && !!noticeDate && Array.isArray(calendarEvents);
                    const conflicts = canCheckConflicts
                      ? findEventConflicts(calendarEvents, { eventId, date: noticeDate })
                      : [];

                    return (
                      <>
                        <h3 className="bw-label-sm text-muted-foreground">
                          {hasEventData ? t('Event specifications') : t('Invitation details')}
                        </h3>
                        <Card className="gap-4">
                          {hasEventData && (
                            <>
                              {showEventKV && <KV k={t('Event')} v={eventTitle} />}
                              {residencyNights && residencyNights.length > 1 ? (
                                <KV
                                  k={t('Dates')}
                                  v={
                                    <span className="flex flex-col items-end gap-0.5" data-testid="invite-nights">
                                      {residencyNights.map((n) => (
                                        <span key={n.id}>
                                          {`${n.date ? formatEventDate(n.date) : t('Date TBD')}${nightTimesVary && n.time ? ` · ${clockLabel(n.time) || n.time}` : ''}`}
                                        </span>
                                      ))}
                                    </span>
                                  }
                                />
                              ) : firstDate ? (
                                <KV k={t('Date')} v={formatEventDate(firstDate)} />
                              ) : null}
                              {timings && !nightTimesVary && <KV k={t('Timings')} v={timings} />}
                              {venue && (
                                <KV
                                  k={t('Venue')}
                                  v={
                                    <span className="flex flex-col items-end gap-0.5">
                                      <span>{[venue, distance ? (distance.startsWith('~') ? distance : `~${distance}`) : null].filter(Boolean).join(' · ')}</span>
                                      {venueAddress && venueAddress !== venue && (
                                        <span className="bw-body-sm text-muted-foreground">{venueAddress}</span>
                                      )}
                                    </span>
                                  }
                                />
                              )}
                              {residencyKey ? (
                                nightsPay?.kind === 'each' ? (
                                  <KV
                                    k={t('Your fee')}
                                    v={
                                      <span className="flex flex-col items-end gap-0.5" data-testid="invite-night-fees">
                                        {nightsPay.nights.map((n) => (
                                          <span key={n.id}>
                                            {`${n.date ? formatEventDate(n.date) : t('Date TBD')} · ${n.fee != null && n.fee > 0 ? `${currencySymbol(n.currency || activeCurrency)}${n.fee.toLocaleString(intlLocale())}` : '—'}`}
                                          </span>
                                        ))}
                                      </span>
                                    }
                                  />
                                ) : nightsPay?.kind === 'one' && nightsPay.fee != null && nightsPay.fee > 0 ? (
                                  <KV k={t('Your fee')} v={<span data-testid="invite-fee">{`${currencySymbol(nightsPay.currency || inviteFeeCurrency(d, detailNotif ? notificationBandId(detailNotif) : null, bandsForCurrency as { id?: string; pricing_currency?: string }[] | undefined, activeCurrency))}${nightsPay.fee.toLocaleString(intlLocale())}`}</span>} />
                                ) : null
                              ) : inviteFeeToShow(d) != null && (
                                <KV
                                  k={t('Your fee')}
                                  v={inviteCurrencyKnown ? `${currencySymbol(inviteFeeCode(d))}${inviteFeeToShow(d)!.toLocaleString(intlLocale())}` : '…'}
                                />
                              )}
                            </>
                          )}
                          {d.invitee_email && <KV k={t('Email')} v={String(d.invitee_email)} />}
                          {d.inviter_name && <KV k={t('Invited by')} v={String(d.inviter_name)} />}
                          {d.member_name && <KV k={t('Member')} v={String(d.member_name)} />}
                        </Card>

                        {isInvite && inviteLineup && <LineupSoFar lineup={inviteLineup} />}

                        {isInvite && <AlsoThatDay date={noticeDate} />}
                        {canCheckConflicts &&
                          (conflicts.length > 0 ? (
                            <div role="status" className="flex items-start gap-3 p-4 rounded-[24px] border-[1.5px] border-foreground">
                              <AlertTriangle className="w-5 h-5 shrink-0" />
                              <div className="flex flex-col gap-1 min-w-0">
                                <span className="bw-label-md text-foreground">
                                  {conflicts.length === 1 ? t('Schedule conflict') : t('{count} schedule conflicts', { count: conflicts.length })}
                                </span>
                                {conflicts.map((c, idx) => (
                                  <span key={String(c.eventId ?? c.id ?? idx)} className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
                                    {c.title || t('Event')}
                                    {otherBandOf(c, { bandId: detailNotif.band_id }) && ` · ${otherBandOf(c, { bandId: detailNotif.band_id })}`}
                                    {c.time ? ` · ${clockLabel(c.time) || c.time}` : ` · ${t('same day')}`}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <Card className="flex-row items-center gap-3">
                              <CheckCircle2 className="w-5 h-5 shrink-0 text-success" />
                              <span className="bw-body-sm text-foreground">{t('No schedule conflicts in your calendar')}</span>
                            </Card>
                          ))}

                        {/* UX audit B-18: the gig page's "Add to calendar" (.ics or Google),
                            all-day when there is no time, never a made-up 8 PM. */}
                        {hasEventData && eventId && (
                          <AddToCalendar
                            event={{
                              eventId,
                              title: eventTitle || cleanNotificationTitle(detailNotif.title),
                              bandName: bandOf(detailNotif) || null,
                              date: noticeDate.slice(0, 10),
                              loadIn: loadIn || null,
                              soundcheck: soundcheck || null,
                              start: start || null,
                              venue: venue || null,
                              address: venueAddress || null,
                            }}
                          />
                        )}
                      </>
                    );
                  })()}
                </div>
    ) : null;
  // Already answered (here, in the RSVP sheet or on the gig): say what, and
  // offer to change it instead of asking again.
  // Case 115: a one-tap Going shows at once, until the lineup is read again behind it. Only an
  // answer really sent, and never over a later one (review of #734, H2): `seen` is the lineup on
  // screen when it was sent, so the next one read wins.
  const [quick, setQuick] = useState<{ id: string; seen: unknown } | null>(null);
  const [quickBusy, setQuickBusy] = useState(false);
  const lineupRef = useRef(answerLineup);
  lineupRef.current = answerLineup;
  useEffect(() => {
    if (!isOpen) setQuick(null);
  }, [isOpen]);
  const detailWaiting = detailNotif ? waitingOf(detailNotif) : undefined;
  // An answer that was waiting is gone (sent, or refused): read what the server has.
  const wasWaiting = useRef(detailWaiting);
  useEffect(() => {
    if (wasWaiting.current && !detailWaiting) setLineupRead((v) => v + 1);
    wasWaiting.current = detailWaiting;
  }, [detailWaiting]);
  const quickShown = !!quick && quick.id === detailNotif?.id && quick.seen === answerLineup;
  const myInviteAnswer = quickShown ? 'in' : answerLineup?.people.find((p) => p.isViewer)?.status;
  const reaskWhen = detailNotif && isDateReask(detailNotif) ? reaskDates(detailNotif, movedWhen ?? undefined) : null;
  // A new-date notice's question stays while I am still out; an invite shows any answer given.
  const answered = myInviteAnswer === 'in' || myInviteAnswer === 'maybe' || (!reaskWhen && myInviteAnswer === 'out');
  // The sheet only when it has something to add (115 D): another date on the same day.
  const conflictDate = movedWhen?.date ?? (detailNotif?.data?.event_date ? String(detailNotif.data.event_date) : '');
  const detailConflicts =
    detailNotif && answerEventId && conflictDate && Array.isArray(calendarEvents)
      ? findEventConflicts(calendarEvents, { eventId: answerEventId, date: conflictDate })
      : [];
  const openSheet = (n: NotificationData, preset?: 'confirmed' | 'declined') => {
    setQuick(null);
    onOpenRSVP?.(n, preset);
  };
  /**
   * One tap: answered here when it can be, else the sheet with the answer picked. Moved since the
   * notice: the sheet, which shows the day and time it would answer for (H1).
   */
  const answerNow = async (n: NotificationData) => {
    if (quickBusy) return;
    if (!onQuickAnswer || movedWhen || detailConflicts.length > 0) {
      openSheet(n, 'confirmed');
      return;
    }
    setQuickBusy(true);
    try {
      const done = await onQuickAnswer(n, 'confirmed');
      if (done === false) openSheet(n, 'confirmed');
      else {
        if (done === true) setQuick({ id: n.id, seen: lineupRef.current });
        setLineupRead((v) => v + 1);
      }
    } catch {
      // Not saved: the app said why; the buttons stay.
    } finally {
      setQuickBusy(false);
    }
  };
  // Opened by a tap (not shown by itself beside the list): the answer to give is lit.
  const answerScope = detailNotif && needsAnswer(detailNotif) ? `notice-${detailNotif.id}` : null;
  // Once for each tap: not again when a page opened over it is closed.
  const answerLit = useRef<string | null>(null);
  useEffect(() => {
    if (!answerScope) answerLit.current = null;
    else if (shown && answerLit.current !== answerScope) {
      answerLit.current = answerScope;
      askSpot({ kind: 'answer' }, { scope: answerScope });
    }
  }, [shown, answerScope]);
  const answerSpot = answerScope ? { ...spotScope(answerScope), ...spot('answer'), 'data-spot-around': '' } : {};
  // The words of Home, the rows and the date's own page: a possible gig is "free", never "in".
  const detailState = detailNotif ? stateOf(detailNotif) : null;
  const possibleGig = !!detailState && ((detailState.kind === 'ask' && detailState.ask === 'possible') || (detailState.kind === 'answered' && detailState.possible));
  const answerWord = (a: 'confirmed' | 'declined') => (a === 'declined' ? t("I can't") : possibleGig ? t("I'm free") : t("I'm in"));
  const detailRepeats = !!detailNotif && (detailState?.kind === 'ask' || detailState?.kind === 'answered') && factsOf(detailNotif, detailState).repeats;
  const renderDetailCta = () => (detailRepeats ? (
    <div className="flex flex-col gap-3">
      <p className="bw-body-sm">{oneDateLine()}</p>
      {detailCta()}
    </div>
  ) : detailCta());
  const detailCta = () =>
    detailNotif && detailWaiting ? (
                // Case 298 (and 76): kept on this phone, sent when the signal is back.
                <div className="flex flex-col gap-3" data-testid={reaskWhen ? 'reask-answer' : 'inbox-answer-waiting'}>
                  {/* The answer to the tap just made here: it stays in its place. */}
                  <div className="flex items-baseline justify-between gap-3 min-w-0">
                    <span className="bw-label-sm text-muted-foreground shrink-0">{t('Your answer')}</span>
                    <span className="bw-body-sm text-foreground text-right min-w-0">
                      {t('{answer} · sends when you’re online', { answer: answerWord(detailWaiting) })}
                    </span>
                  </div>
                  {onOpenRSVP && (
                    <PillButton variant="outline" onClick={() => openSheet(detailNotif, detailWaiting)}>
                      {t('Change')}
                    </PillButton>
                  )}
                </div>
    ) : reaskWhen && detailNotif && !(answered && onOpenRSVP) ? (
                // Case 76: the new date of a gig I said no to, answered from the notice.
                <div className="flex flex-col gap-3" data-testid="reask-answer">
                  {/* What is asked: beside its two answers at every text size. */}
                  <div className="flex items-baseline justify-between gap-3 min-w-0">
                    <span className="bw-label-md text-foreground min-w-0">{reaskWhen.now}</span>
                    {reaskWhen.was && <span className="bw-body-sm text-muted-foreground shrink-0">{reaskWhen.timeOnly ? t('Was {time}', { time: reaskWhen.was }) : t('Was {date}', { date: reaskWhen.was })}</span>}
                  </div>
                  <div className="flex items-center gap-3">
                    <PillButton
                      variant="outline"
                      className="flex-[0_0_40%]"
                      onClick={() => {
                        // Only an answer already "no" is just read: unknown or pending again, it is given.
                        if (onOpenRSVP && myInviteAnswer !== 'out') return openSheet(detailNotif, 'declined');
                        onMarkAsRead?.(detailNotif.id, true);
                        backToListOrClose();
                      }}
                    >
                      {t('Still can’t')}
                    </PillButton>
                    <PillButton className="flex-1" icon={<Check className="w-[18px] h-[18px]" />} loading={quickBusy} onClick={() => void answerNow(detailNotif)}>
                      {t('I can play')}
                    </PillButton>
                  </div>
                </div>
    ) : detailNotif && answerEventId && answered && onOpenRSVP ? (
                // Side by side when they fit, stacked when they don't: "Change your answer" never
                // runs past the edge (final total audit 12-18 proof round, phone portrait).
                <div className="flex flex-wrap items-center gap-3" data-testid={reaskWhen ? 'reask-answer' : undefined}>
                  {/* Said, not a pill: only what follows is a button. */}
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 flex-[1_1_auto]">
                    <span className="bw-label-sm text-muted-foreground">{t('Your answer')}</span>
                    <span aria-label={t('Your RSVP')} data-testid="rsvp-answer" className="inline-flex items-center gap-1.5 whitespace-nowrap bw-body-md font-semibold text-foreground">
                      {myInviteAnswer === 'in' && <Check className="w-4 h-4 shrink-0" aria-hidden />}
                      {myInviteAnswer === 'maybe' ? t('Maybe') : answerWord(myInviteAnswer === 'in' ? 'confirmed' : 'declined')}
                    </span>
                  </span>
                  {/* Case 115: answered in one tap, a note is one more (the sheet, with the answer kept). */}
                  {myInviteAnswer !== 'maybe' && (
                    <PillButton variant="outline" size="md" fullWidth={false} className="shrink-0" onClick={() => detailNotif && openSheet(detailNotif, myInviteAnswer === 'in' ? 'confirmed' : 'declined')}>
                      {t('Add a note')}
                    </PillButton>
                  )}
                  <PillButton variant="outline" size="md" fullWidth={false} className="shrink-0" onClick={() => detailNotif && openSheet(detailNotif, myInviteAnswer === 'in' ? 'confirmed' : myInviteAnswer === 'out' ? 'declined' : undefined)}>
                    {t('Change')}
                  </PillButton>
                </div>
              ) : detailNotif?.type === 'event_invite' ? (
                <div className="flex items-center gap-3">
                  {/* UX audit B-13: never one tap. The sheet opens with "Can't make it" chosen: a note, then Send. */}
                  <PillButton
                    variant="outline"
                    className="flex-[0_0_40%]"
                    onClick={() => (onOpenRSVP && detailNotif ? openSheet(detailNotif, 'declined') : handleAction('decline_event'))}
                  >
                    {answerWord('declined')}
                  </PillButton>
                  <PillButton
                    className="flex-1"
                    icon={<Check className="w-[18px] h-[18px]" />}
                    loading={quickBusy}
                    onClick={() => {
                      // Case 115: one tap answers here; the sheet only for a same-day conflict (or
                      // when the answer needs it). No sheet wired: the direct action.
                      if (onOpenRSVP && detailNotif) void answerNow(detailNotif);
                      else handleAction('accept_event');
                    }}
                  >
                    {answerWord('confirmed')}
                  </PillButton>
                </div>
              ) : isPollType ? (
                <div className="flex items-center gap-3">
                  <PillButton
                    variant="outline"
                    className="flex-[0_0_36%]"
                    onClick={viewingIndex !== null && !split ? backToList : handleClose}
                  >
                    {viewingIndex !== null && !split ? t('Back') : t('Close')}
                  </PillButton>
                  <PillButton spoken={detailNotif?.type === 'rehearsal_poll' ? t('Vote on dates') : undefined} className="flex-1" icon={<Calendar className="w-[18px] h-[18px]" />} onClick={() => detailNotif && onOpenPoll?.(detailNotif)}>
                    {detailNotif?.type === 'rehearsal_poll' ? t('Vote') : t('View proposal')}
                  </PillButton>
                </div>
              ) : detailNotif && isSubNotEmailed(detailNotif) ? (
                <SubNotEmailedActions
                  notification={detailNotif}
                  laterLabel={viewingIndex !== null && !split ? t('Back to list') : t('Close')}
                  onLater={viewingIndex !== null && !split ? backToList : handleClose}
                />
              ) : detailNotif && inviteNoticeKind(detailNotif) ? (
                // Dec 20 feedback 206 / 202 / 291: a request to join is answered here, and
                // a declined invite offers the next step.
                <InviteNoticeActions
                  notification={detailNotif}
                  laterLabel={viewingIndex !== null && !split ? t('Back to list') : t('Close')}
                  onLater={viewingIndex !== null && !split ? backToList : handleClose}
                  // Band members of that band (the switch asked as for any band screen).
                  onOpenMembers={onNavigate ? () => onNavigate({ ...detailNotif, type: 'member_joined' }) : undefined}
                />
              ) : detailTarget && onNavigate ? (
                <div className="flex items-center gap-3">
                  <PillButton
                    variant="outline"
                    className="flex-[0_0_36%]"
                    onClick={viewingIndex !== null && !split ? backToList : handleClose}
                  >
                    {viewingIndex !== null && !split ? t('Back') : t('Close')}
                  </PillButton>
                  <PillButton className="flex-1" onClick={() => detailNotif && onNavigate(detailNotif)}>
                    {notificationTargetLabel(detailTarget)}
                  </PillButton>
                </div>
              ) : (
                <PillButton variant="dark" onClick={viewingIndex !== null && !split ? backToList : handleClose}>
                  {viewingIndex !== null && !split ? t('Back to list') : t('Close')}
                </PillButton>
              );

  return (
    <AnimatePresence>
      {shown && !split && (
        <motion.div
          key={"notifications"}
          ref={pageRef}
          tabIndex={-1}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: durations.normal, ease: easings.smooth }}
          // Laptop pose: like the full-screen forms (`.bw-fold-form`), the
          // header holds the Display and the rows scroll on the Deck, so no
          // row lies across the fold.
          // A modal dialog: the bell (the Duo rail, the iPad sidebar) can open
          // it over a sheet, whose focus trap then hands over to it.
          role="dialog"
          aria-modal="true"
          aria-label={isListView || !detailNotif ? t('Notifications') : cleanNotificationTitle(detailNotif.title)}
          className="bw-pane-detail bw-fold-form fixed inset-0 z-[101] flex flex-col bg-background text-foreground overflow-x-hidden outline-none"
          style={{ overscrollBehaviorX: 'none' }}
        >
          {/* ═══ HEADER ═══ */}
          {isListView ? renderListHeader() : renderDetailHeader()}
          {/* ═══ SCROLLABLE BODY ═══ */}
          {/* A tab stop: a detail with no buttons still scrolls by keyboard. */}
          <div data-bw-notif-scroll className="flex-1 overflow-y-auto px-4 pt-1 pb-6" style={isListView ? { paddingBottom: 'calc(var(--safe-bottom) + 96px)' } : undefined} tabIndex={0}>
            <div className="max-w-xl mx-auto w-full flex flex-col gap-4">
              {isListView ? renderList() : renderDetail()}
            </div>
          </div>

          {/* ═══ CTA BAR ═══ A notice's own page only: the list closes with its X and Back. */}
          {!isListView && (
            <div ref={barRef} className="shrink-0 bg-background px-4 pt-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
              <div className="max-w-xl mx-auto w-full">
                <div {...answerSpot}>{renderDetailCta()}</div>
              </div>
            </div>
          )}
        </motion.div>
      )}
      {isOpen && split && (
        <div
          key={"notifications-split"}
          ref={splitRef}
          role={behind ? 'region' : 'dialog'}
          aria-modal={behind ? undefined : 'true'}
          aria-label={t('Notifications')}
          tabIndex={-1}
          // Holds both pages (each placed by its own pane class); touches go
          // to them, not to this frame.
          className="outline-none"
          style={{ position: 'fixed', inset: 0, zIndex: 101, pointerEvents: 'none' }}
        >
        <motion.div
          key={"notifications-list"}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: durations.normal, ease: easings.smooth }}
          className="bw-pane-hub pointer-events-auto fixed inset-0 z-[101] flex flex-col bg-background text-foreground overflow-x-hidden"
          style={{ overscrollBehaviorX: 'none' }}
        >
          {/* ═══ HEADER ═══ */}
          {renderListHeader()}
          {/* ═══ SCROLLABLE BODY ═══ */}
          {/* A tab stop: a detail with no buttons still scrolls by keyboard. */}
          <div data-bw-notif-scroll className="flex-1 overflow-y-auto px-4 pt-1 pb-6" tabIndex={0}>
            <div className="max-w-xl mx-auto w-full flex flex-col gap-4">
              <SaidBeside.Provider value={saidOnRight()}>{renderList()}</SaidBeside.Provider>
            </div>
          </div>
        </motion.div>
        <AnimatePresence>
      {!detailNotif && !behind && (!wide || side) && (
        <div key="notifications-none" role="region" aria-label={t('Your inbox')} data-bw-pane-empty="" data-testid="inbox-start" className="bw-pane-detail pointer-events-auto fixed inset-0 z-[101] flex flex-col bg-background text-foreground overflow-y-auto">
          {renderStart()}
        </div>
      )}
      {detailNotif && !behind && (
        <motion.div
          key={"notifications-detail"}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: durations.normal, ease: easings.smooth }}
          role="region"
          aria-label={cleanNotificationTitle(detailNotif.title)}
          className="bw-pane-detail pointer-events-auto fixed inset-0 z-[101] flex flex-col bg-background text-foreground overflow-x-hidden"
          style={{ overscrollBehaviorX: 'none' }}
        >
          {/* ═══ HEADER ═══ */}
          {renderDetailHeader()}
          {/* ═══ SCROLLABLE BODY ═══ */}
          {/* A tab stop: a detail with no buttons still scrolls by keyboard. */}
          <div data-bw-notif-scroll className="flex-1 overflow-y-auto px-4 pt-4 pb-6" tabIndex={0}>
            <div className="max-w-xl mx-auto w-full flex flex-col gap-4">
              {renderDetail()}
            </div>
          </div>

          {/* ═══ CTA BAR ═══ */}
          <div ref={paneBarRef} className="shrink-0 bg-background px-4 pt-3" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
            <div className="max-w-xl mx-auto w-full">
              <div {...answerSpot}>{renderDetailCta()}</div>
            </div>
          </div>
        </motion.div>
      )}
        </AnimatePresence>
        </div>
      )}
    </AnimatePresence>
  );
};

export default NotificationDetailModal;
