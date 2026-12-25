import React, { useState, useEffect, useMemo, useRef } from 'react';
import { LoadFailed, SavedCopyLine } from '@/app/components/bw/LoadFailed';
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
  BellOff,
  Music,
  Mic2,
  MessageCircle,
  UserPlus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Poll,
  FileText,
  Loader2,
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
import { findCalendarEvent, findEventConflicts, type CalendarEventLike } from '@/lib/eventConflicts';
import { answerNote, isLineupPaymentNotice, notificationBandId, notificationTarget, notificationTargetLabel, withDeclineNote } from '@/lib/notificationRouting';
import { InviteNoticeActions, inviteNoticeKind } from './InviteNoticeActions';
import { SubNotEmailedActions, isSubNotEmailed } from './SubNotEmailedActions';
import { SwipeRow } from '@/app/components/bw/SwipeRow';
import { DeleteChatSheet } from '@/app/components/chat/DeleteChatSheet';
import { haptic } from '@/lib/haptics';
import { inviteWhen, isResidencyInvite, movedSinceNotice, type InviteWhen } from '@/lib/inviteWhen';
import { clearAllSplit, isNew, needsYourAnswer } from '@/lib/inboxClear';
import { useSystemBack } from '@/lib/backStack';
import { t, useT, intlLocale, getLocale } from '@/lib/i18n';
import { localizePushLabel, pushLanguage } from '@/lib/pushLabels';

/** The row's subtitle ("Gig Alert · Summer Fest") with its label in the app language. */
const subtitleOf = (data?: Record<string, unknown> | null): string | null =>
  data?.subtitle ? localizePushLabel(String(data.subtitle), pushLanguage(getLocale())) ?? null : null;
import { inviteFeeCurrency, inviteFeeToShow } from '@/lib/inviteFee';
import { residencyInviteAnswer } from '@/lib/residency';
import { invitePay, nightTimesDiffer, readInviteNights, type InviteNight } from '@/lib/residencyInviteNights';
import { notificationTypeLine } from '@/lib/notificationTypeLine';
import { useAuth } from '@/lib/AuthContext';
import { useLineupSoFar } from '@/app/hooks/useLineupSoFar';
import { useGigCurrency } from '@/app/hooks/useGigCurrency';
import { LineupSoFar } from '@/app/components/event/LineupSoFar';
import { clockLabel } from '@/lib/clock';
import { useToastClear } from '@/app/hooks/useToastClear';
import { englishClockInText } from '@/lib/noticeText';
import { AddToCalendar } from '@/app/components/calendar/AddToCalendar';

/** Calendar item fields the gig-invitation page reads (subset of EventItem). */
export interface NotificationCalendarEvent extends CalendarEventLike {
  loadInTime?: string;
  soundcheckTime?: string;
  venueName?: string;
  venueAddress?: string;
  distance?: string;
  venueCoordinates?: { lat: number; lng: number };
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
  onMarkAllAsRead?: () => void;
  onDelete?: (id?: string) => void;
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
  return date.toLocaleDateString(intlLocale(), { month: 'short', day: 'numeric' });
};

const formatEventDate = (dateStr: string): string => {
  const date = parseLocalDate(dateStr);
  return date.toLocaleDateString(intlLocale(), {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
};

/** Case 76 (Dec 20 feedback): a gig I said no to moved (258): its notice is answered here. */
const isDateReask = (n: NotificationData): boolean =>
  n.type === 'event_update' && n.data?.kind === 'date_changed_declined' && !!n.data?.event_id;

/** The notice's new day and time, and the day it was ("Sat, Jan 23 · 9 PM", "Fri, Jan 22"). */
const reaskDates = (n: NotificationData, moved?: InviteWhen): { now: string; was: string | null } => {
  const day = (d: unknown) =>
    typeof d === 'string' && d ? parseLocalDate(d.slice(0, 10)).toLocaleDateString(intlLocale(), { weekday: 'short', month: 'short', day: 'numeric' }) : '';
  // Moved again since the notice (review of #734, H1): the event's day and time, "Was" the notice's.
  const date = moved ? moved.date : n.data?.event_date;
  const at = moved ? moved.time : n.data?.event_time;
  const time = typeof at === 'string' && at ? clockLabel(at) : '';
  const now = [day(date) || t('Date TBD'), time].filter(Boolean).join(' · ');
  const was = !moved ? day(n.data?.old_date) : day(n.data?.event_date) !== day(date) ? day(n.data?.event_date) : '';
  return { now, was: was || null };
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
  if (kind.includes('invite') || kind.includes('member')) {
    return { label: t('Invite'), icon: UserPlus, fill: 'bg-accent-personal text-accent-personal-foreground', onDark: false };
  }
  return { label: t('Alert'), icon: Bell, fill: 'bg-surface-inverse text-surface-inverse-foreground', onDark: true };
}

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
  onMarkAllAsRead,
  onDelete,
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
}) => {
  // The invite's own event: from every event on this phone; conflicts: the calendar only (rev4 #8).
  const ownEvents = inviteEvents ?? calendarEvents;
  // Swipe left on a row reveals Delete; one row open at a time.
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  // After "Clear all": how many went and how many still wait for an answer (#229).
  const [clearedNote, setClearedNote] = useState<{ cleared: number; kept: number } | null>(null);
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

  // When modal closes or when hub is opened (notification is null), always reset the open item and filter
  useEffect(() => {
    if (!isOpen || !notification) {
      setViewingId(null);
    }
    if (!isOpen) {
      setFilter('all');
      // A row left swiped open closes with the inbox.
      setOpenRowId(null);
      setConfirmClear(false);
      setClearedNote(null);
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
  const shownBody = (n: NotificationData) => {
    if (isLineupPaymentNotice(n.type, n.data)) return t('Your payout is still settled by the band admin.');
    // A residency invite's text keeps the fee it was sent with; the pay as it is now is shown from
    // the nights instead (Codex 12-18 F3: "€300 a night" above a fee lowered to €150).
    if (n.type === 'event_invite' && Number(n.data?.member_fee) > 0 && residencyInviteAnswer(n.data, 'confirmed')) return '';
    const shown = withDeclineNote(n.body, n.data);
    // 309: a notice written with "at 20:00" reads in the app's clock in English ("at 8 PM"); the musician's note is left as written.
    return getLocale() === 'en' && n.body ? shown.replace(n.body, englishClockInText(n.body)) : shown;
  };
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
  const { twoPane } = useRailLayout();
  const split = twoPane && !notification;
  // Behind a page opened from it: one pane shows that page only (18).
  const shown = isOpen && !(behind && !split);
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

  // Filtered notifications
  const displayedNotifications = filter === 'unread'
    ? allNotifications.filter(isNew)
    : allNotifications;

  const unreadCount = allNotifications.filter(isNew).length;

  const isPollNotif = (n: NotificationData) => n.type === 'rehearsal_poll' || n.type === 'rehearsal_proposal';
  // UX audit B-16: unanswered invites and polls stay, opened or not (opening takes them off the number),
  // pinned on top under "Needs your answer". "Mark all read" and "Clear all" (#229) leave them.
  // Case 298: an invite whose answer waits on this phone is sending, not still to answer:
  // "Clear all" leaves it too, and doesn't count it as one to answer.
  // A new-date notice too (case 76: "I can play" with no signal is not yet a Going).
  const waitingOf = (n: NotificationData): 'confirmed' | 'declined' | undefined =>
    (n.type === 'event_invite' || isDateReask(n)) && n.data?.event_id ? waitingAnswers?.[String(n.data.event_id)] : undefined;
  const needsAnswer = (n: NotificationData) => needsYourAnswer(n) && !waitingOf(n);
  const clearSplit = clearAllSplit(allNotifications.filter((n) => !waitingOf(n)));
  const pinned = displayedNotifications.filter(needsAnswer);
  const sending = displayedNotifications.filter((n) => !needsAnswer(n) && !!waitingOf(n));
  const others = displayedNotifications.filter((n) => !needsAnswer(n) && !waitingOf(n));
  const markableCount = allNotifications.filter((n) => isNew(n) && !needsAnswer(n)).length;
  const firstDetail = displayedNotifications.find((n) => !(isPollNotif(n) && onOpenPoll));
  const autoIndex = split && !behind && viewingIndex === null && firstDetail ? allNotifications.indexOf(firstDetail) : null;

  // Determine which notification to show in detail view
  const detailNotif = viewed
    ? viewed
    : autoIndex !== null
      ? allNotifications[autoIndex]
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
  const { user: authUser } = useAuth();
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
    // An invite too: out of the number, still under "Needs your answer" (the app tells opened from answered).
    if (isOpen && autoIndex === null && detailNotif && isNew(detailNotif) && onMarkAsRead && !markedReadRef.current.has(detailNotif.id)) {
      markedReadRef.current.add(detailNotif.id);
      onMarkAsRead(detailNotif.id);
    }
  }, [isOpen, autoIndex, detailNotif?.id, detailNotif?.read, detailNotif?.read_at, onMarkAsRead]);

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
            <header className="shrink-0 px-4 bg-background" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
              <div className="max-w-xl mx-auto w-full flex items-end gap-3">
                <div className="flex-1 min-w-0 flex flex-col gap-1">
                  <p className="bw-label-sm text-muted-foreground">{t('Activity & updates')}</p>
                  <h1 className="bw-display-lg text-foreground truncate">{t('Inbox')}</h1>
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
            </header>
  );
  const renderDetailHeader = () => (
            <header className="shrink-0 px-4 bg-background" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
              <div className="max-w-xl mx-auto w-full h-11 flex items-center gap-3">
                {split ? null : viewingIndex !== null ? (
                  <NavBackButton pane label={t('Back to notification list')} onClick={backToList} />
                ) : (
                  <>
                    <RailCover pane />
                    <HeaderAction pane label={t('Close notifications')} icon={<X />} onClick={handleClose} />
                  </>
                )}
                <p className={cn('flex-1 min-w-0 bw-label-sm text-muted-foreground truncate', split ? 'text-left' : 'text-center')}>{t('Notification detail')}</p>
                <HeaderAction pane label={t('Delete notification')} variant="ghost" icon={<Trash2 />} onClick={() => handleDelete(detailNotif?.id)} />
              </div>
            </header>
  );
  const renderList = () => (
    <>
                <>
                  {allNotifications.length > 0 && (
                    // The row wraps: where filters and actions don't fit side by side
                    // (phone, closed Duo, a tablet's list pane), the actions go to a
                    // second line. Before, the filters ran out of a shrinking half and
                    // "Mark all read" was drawn on top of the Unread count (owner, Duo, 11-30).
                    <div data-bw-inbox-filters className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <div className="flex items-center gap-2">
                        <Selector size="md" selected={filter === 'all'} onClick={() => setFilter('all')} count={allNotifications.length}>
                          {t('All')}
                        </Selector>
                        <Selector size="md" selected={filter === 'unread'} onClick={() => setFilter('unread')} count={unreadCount}>
                          {t('Unread')}
                        </Selector>
                      </div>
                      {((markableCount > 0 && onMarkAllAsRead) || (onClearAll && clearSplit.clear.length > 0)) && (
                        // Always at the trailing edge, on the filters' line or below it.
                        <div className="flex flex-wrap items-center justify-end gap-x-4 ml-auto">
                          {markableCount > 0 && onMarkAllAsRead && (
                            <PillButton
                              variant="ghost"
                              size="sm"
                              fullWidth={false}
                              icon={<Check className="w-4 h-4" />}
                              onClick={onMarkAllAsRead}
                              className="px-0"
                            >
                              {/* Its words are its name (WCAG 2.5.3): no shorter label on the face. */}
                              {t('Mark all read')}
                            </PillButton>
                          )}
                          {/* Only what still needs an answer: Clear would remove nothing (#229). */}
                          {onClearAll && clearSplit.clear.length > 0 && (
                            <PillButton
                              variant="ghost"
                              size="sm"
                              fullWidth={false}
                              icon={<Trash2 className="w-4 h-4" />}
                              onClick={() => setConfirmClear(true)}
                              aria-label={t('Clear all notifications')}
                              className="px-0"
                            >
                              {t('Clear')}
                            </PillButton>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  <DeleteChatSheet
                    open={confirmClear}
                    title={t('Clear all notifications?')}
                    body={
                      // #229: invitations and polls waiting for an answer stay, and the question says so.
                      clearSplit.keep.length > 0
                        ? clearSplit.clear.length === 1
                          ? t("This removes 1 notification from your list. Gig invitations and polls that still need your answer stay. You can't undo this.")
                          : t("This removes {count} notifications from your list. Gig invitations and polls that still need your answer stay. You can't undo this.", { count: clearSplit.clear.length })
                        : allNotifications.length === 1
                          ? t("This removes the notification from your list. You can't undo this.")
                          : t("This removes all {count} notifications from your list. You can't undo this.", { count: allNotifications.length })
                    }
                    confirmLabel={t('Clear all')}
                    onCancel={() => setConfirmClear(false)}
                    onConfirm={() => {
                      setConfirmClear(false);
                      haptic.delete();
                      const { clear, keep } = clearSplit;
                      if (clear.length === 0) return;
                      onClearAll?.(clear);
                      setClearedNote(keep.length > 0 ? { cleared: clear.length, kept: keep.length } : null);
                      // The list shows what stayed, whatever the filter was.
                      setFilter('all');
                    }}
                  />
                  {/* Always there, so screen readers hear the line when it fills; it goes once
                      the rows it counts change (one answered, a new one in). */}
                  <p role="status" className={cn('bw-body-sm text-muted-foreground', !(clearedNote && clearedNote.kept === clearSplit.keep.length && clearSplit.clear.length === 0) && 'sr-only')}>
                    {clearedNote && clearedNote.kept === clearSplit.keep.length && clearSplit.clear.length === 0 && (
                      <>
                        {t('{count} cleared.', { count: clearedNote.cleared })}{' '}
                        {clearedNote.kept === 1 ? t('1 still needs your answer.') : t('{count} still need your answer.', { count: clearedNote.kept })}
                      </>
                    )}
                  </p>

                  <SavedCopyLine savedAt={savedAt} />
                  {loadFailed && allNotifications.length === 0 ? (
                    <LoadFailed message={t('Couldn’t load your notifications')} onRetry={onRetry} retrying={retrying} />
                  ) : retrying && allNotifications.length === 0 ? (
                    // Still being read: not "No notifications yet" (a Wi-Fi that hangs).
                    <div role="status" aria-label={t('Loading…')} className="flex justify-center py-16">
                      <Loader2 className="w-6 h-6 animate-spin motion-reduce:animate-none text-muted-foreground" aria-hidden />
                    </div>
                  ) : displayedNotifications.length === 0 ? (
                    /* Figma: Inbox empty — centred icon tile, no card */
                    <div className="flex flex-col items-center text-center gap-4 py-16">
                      <span className="w-14 h-14 rounded-[16px] bg-card text-foreground flex items-center justify-center">
                        {filter === 'unread' || allNotifications.length > 0 ? (
                          <Check className="w-6 h-6" />
                        ) : (
                          <BellOff className="w-6 h-6" />
                        )}
                      </span>
                      <div className="flex flex-col gap-1 items-center">
                        <h3 className="bw-h3">
                          {filter === 'unread' || allNotifications.length > 0 ? t('All caught up') : t('No notifications yet')}
                        </h3>
                        <p className="bw-body-sm text-muted-foreground max-w-xs">
                          {filter === 'unread'
                            ? t("No unread notifications. We'll ping you for invites, polls and payments.")
                            : t("We'll ping you for invites, polls and payments.")}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <ul className="flex flex-col gap-3">
                      {[...pinned, ...sending, ...others].map((notif, i) => {
                        // Section titles: only when something needs an answer or is sending.
                        const section =
                          pinned.length === 0 && sending.length === 0 ? null
                            : i === 0 && pinned.length > 0 ? t('Needs your answer')
                              : i === pinned.length && sending.length > 0 ? t('Sending')
                                : i === pinned.length + sending.length && others.length > 0 ? t('Other notifications')
                                  : null;
                        const waiting = waitingOf(notif);
                        const memberNote = answerNote(notif.data);
                        const isRead = !isNew(notif);
                        const meta = getNotificationMeta(notif.type, notif.data);
                        const IconComponent = meta.icon;
                        const subtitle = subtitleOf(notif.data);
                        const fromBand = bandOf(notif);
                        const typeLine = notificationTypeLine(meta.label, fromBand, subtitle);

                        const row = (
                            <button
                              type="button"
                              onClick={() => {
                                // Gig invitations open their detail page first; its
                                // primary CTA hands off to the RSVP sheet.
                                if ((notif.type === 'rehearsal_poll' || notif.type === 'rehearsal_proposal') && onOpenPoll) {
                                  onOpenPoll(notif);
                                  return;
                                }
                                // Everything else that belongs to a screen opens it
                                // directly; the rest shows its detail page.
                                // Case 76: a new date after a no is answered here ("I can play").
                                // A note with an answer is read in full on its page, which leads to the gig (case 116).
                                if (notif.type !== 'event_invite' && !isDateReask(notif) && !memberNote && onNavigate && notificationTarget(notif.type, notif.data)) {
                                  onNavigate(notif);
                                  return;
                                }
                                setViewingId(notif.id);
                              }}
                              className={cn(
                                'w-full text-left p-4 rounded-[24px] flex items-start gap-3 active:scale-[0.99] transition-transform',
                                isRead ? 'border border-border' : 'bg-card',
                              )}
                            >
                              <span className={cn('w-11 h-11 rounded-full flex items-center justify-center shrink-0', meta.fill)}>
                                <IconComponent className="w-5 h-5" />
                              </span>
                              <span className="flex-1 min-w-0 flex flex-col gap-1">
                                <span className="flex items-center gap-2">
                                  <span className="flex-1 min-w-0 bw-label-xs text-muted-foreground truncate">{typeLine}</span>
                                  <span className="bw-label-xs text-muted-foreground shrink-0">{formatTime(notif.created_at)}</span>
                                </span>
                                <span className="bw-label-md text-foreground truncate">{shownTitle(notif)}</span>
                                {waiting ? (
                                  <span className="bw-body-sm text-foreground" data-testid="inbox-answer-sending">
                                    {t('Your answer: {answer}', { answer: waiting === 'confirmed' ? t('Going') : t("Can't make it") })}
                                  </span>
                                ) : (
                                  memberNote
                                    // The note first: under the two lines of "… dropped out of …" it was cut (case 116).
                                    ? <span className="bw-body-sm text-foreground line-clamp-2" data-testid="inbox-note">{`“${memberNote}”`}</span>
                                    : shownBody(notif) && <span className="bw-body-sm text-muted-foreground line-clamp-2">{shownBody(notif)}</span>
                                )}
                              </span>
                              {!isRead && (
                                <span className="w-2 h-2 mt-1 rounded-full bg-destructive shrink-0" aria-label={t('Unread')} />
                              )}
                            </button>
                        );
                        return (
                          <li key={notif.id} className="flex flex-col gap-2">
                            {section && <h3 className={cn('bw-label-sm text-muted-foreground', i > 0 && 'pt-3')}>{section}</h3>}
                            {onDelete ? (
                              <SwipeRow
                                deleteLabel={t('Delete notification: {title}', { title: cleanNotificationTitle(notif.title) })}
                                open={openRowId === notif.id}
                                onOpenChange={(o) => setOpenRowId(o ? notif.id : null)}
                                onDelete={() => {
                                  haptic.delete();
                                  setOpenRowId(null);
                                  onDelete(notif.id);
                                }}
                              >
                                {row}
                              </SwipeRow>
                            ) : (
                              row
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </>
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
                        <h2 className="bw-display-lg [overflow-wrap:anywhere]">{shownTitle(detailNotif)}</h2>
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

                        {canCheckConflicts &&
                          (conflicts.length > 0 ? (
                            <div role="status" className="flex items-start gap-3 p-4 rounded-[24px] border border-warning">
                              <AlertTriangle className="w-5 h-5 shrink-0 text-warning" />
                              <div className="flex flex-col gap-1 min-w-0">
                                <span className="bw-label-md text-foreground">
                                  {conflicts.length === 1 ? t('Schedule conflict') : t('{count} schedule conflicts', { count: conflicts.length })}
                                </span>
                                {conflicts.map((c, idx) => (
                                  <span key={String(c.eventId ?? c.id ?? idx)} className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">
                                    {c.title || t('Event')}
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
  const answerScope = detailNotif && detailNotif !== allNotifications[autoIndex ?? -1] && needsAnswer(detailNotif) ? `notice-${detailNotif.id}` : null;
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
  const answerWord = (a: 'confirmed' | 'declined') => (a === 'confirmed' ? t('Going') : t("Can't make it"));
  const renderDetailCta = () =>
    detailNotif && detailWaiting ? (
                // Case 298 (and 76): kept on this phone, sent when the signal is back.
                <div className="flex flex-col gap-3" data-testid={reaskWhen ? 'reask-answer' : 'inbox-answer-waiting'}>
                  <div className="flex items-baseline justify-between gap-3 min-w-0">
                    <span className="bw-label-sm text-muted-foreground shrink-0">{t('Your answer')}</span>
                    <span className="bw-body-sm text-foreground text-right min-w-0">
                      {t('{answer} · sends when you’re online', { answer: answerWord(detailWaiting) })}
                    </span>
                  </div>
                  {onOpenRSVP && (
                    <PillButton variant="outline" onClick={() => openSheet(detailNotif, detailWaiting)}>
                      {t('Change your answer')}
                    </PillButton>
                  )}
                </div>
    ) : reaskWhen && detailNotif && !(answered && onOpenRSVP) ? (
                // Case 76: the new date of a gig I said no to, answered from the notice.
                <div className="flex flex-col gap-3" data-testid="reask-answer">
                  <div className="flex items-baseline justify-between gap-3 min-w-0">
                    <span className="bw-label-md text-foreground min-w-0">{reaskWhen.now}</span>
                    {reaskWhen.was && <span className="bw-body-sm text-muted-foreground shrink-0">{t('Was {date}', { date: reaskWhen.was })}</span>}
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
                  <span
                    className={cn(
                      'inline-flex items-center justify-center gap-1.5 h-12 px-4 rounded-full bw-button-sm flex-[1_0_auto] min-w-0',
                      myInviteAnswer === 'in' ? 'bg-success text-success-foreground'
                        : myInviteAnswer === 'out' ? 'bg-destructive-solid text-white'
                          : 'bg-foreground/10 text-foreground',
                    )}
                    aria-label={t('Your RSVP')}
                  >
                    {myInviteAnswer === 'in' && <Check className="w-4 h-4 shrink-0" aria-hidden />}
                    <span className="truncate">{myInviteAnswer === 'in' ? t('Going') : myInviteAnswer === 'maybe' ? t('Maybe') : t("Can't make it")}</span>
                  </span>
                  {/* Case 115: answered in one tap, a note is one more (the sheet, with the answer kept). */}
                  {myInviteAnswer !== 'maybe' && (
                    <PillButton variant="outline" fullWidth={false} className="flex-[1_0_auto]" onClick={() => detailNotif && openSheet(detailNotif, myInviteAnswer === 'in' ? 'confirmed' : 'declined')}>
                      {t('Add a note')}
                    </PillButton>
                  )}
                  <PillButton variant="outline" fullWidth={false} className="flex-[1_0_auto]" onClick={() => detailNotif && openSheet(detailNotif, myInviteAnswer === 'in' ? 'confirmed' : myInviteAnswer === 'out' ? 'declined' : undefined)}>
                    {t('Change your answer')}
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
                    {t("Can't make it")}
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
                    {t('Going')}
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
                  <PillButton className="flex-1" icon={<Calendar className="w-[18px] h-[18px]" />} onClick={() => detailNotif && onOpenPoll?.(detailNotif)}>
                    {detailNotif?.type === 'rehearsal_poll' ? t('Vote on dates') : t('View proposal')}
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
          <div data-bw-notif-scroll className="flex-1 overflow-y-auto px-4 pt-4 pb-6" tabIndex={0}>
            <div className="max-w-xl mx-auto w-full flex flex-col gap-4">
              {isListView ? renderList() : renderDetail()}
            </div>
          </div>

          {/* ═══ CTA BAR ═══ (Laptop pose: Close is already in the Deck bar) */}
          <div
            ref={barRef}
            className={cn('shrink-0 bg-background px-4 pt-3', isListView && 'bw-tabletop-hidden')}
            style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
          >
            <div className="max-w-xl mx-auto w-full">
              {isListView ? (
                <PillButton variant="dark" onClick={handleClose}>
                  {t('Close notifications')}
                </PillButton>
              ) : (
                <div {...answerSpot}>{renderDetailCta()}</div>
              )}
            </div>
          </div>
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
          <div data-bw-notif-scroll className="flex-1 overflow-y-auto px-4 pt-4 pb-6" tabIndex={0}>
            <div className="max-w-xl mx-auto w-full flex flex-col gap-4">
              {renderList()}
            </div>
          </div>
        </motion.div>
        <AnimatePresence>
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
