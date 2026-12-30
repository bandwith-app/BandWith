import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { StartColumn, useSideBySide } from '@/app/components/bw/StartPage';
import { SaidBeside } from '@/app/components/bw/saidBeside';
import { quoteStands } from '@/lib/possibleGig';
import { paidInFull, type PaidGig } from '@/lib/paidAmount';
import { motion, AnimatePresence } from 'motion/react';
import { useCloseOnNavigate } from '@/app/nav/useNav';
import { MonthCarousel, type MonthCarouselHandle } from '@/app/components/ui/MonthCarousel';
import { useRevealOnOpen } from '@/app/hooks/useRevealOnOpen';
import { 
  ArrowUpRight,
  ArrowLeft,
  ArrowRight,
  AlertCircle,
  Plus,
  Search,
  X,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  History,
  Users,
  RefreshCw,
  Repeat,
} from '@/app/components/icons';
import { createPortal } from 'react-dom';
import { IconButton, NavBackButton, SearchField, Card } from '@/app/components/bw/Screen';
import { useRailOwnsChrome, useRailSearch } from '@/lib/railActions';
import { FilterRow } from '@/app/components/bw/FilterRow';
import { PillButton, Selector } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { declinedRowsOf } from '@/lib/declinedDates';
import { useGivenAnswers } from '@/lib/rowAnswer';
import { normalizeDateStr, pastPage } from '@/lib/pastSeries';
import { itemOnNight } from '@/lib/oneNight';
import { collapseSeries, mayOpen, collapseSeriesRows, isSeries, seriesUpcomingDates, type SeriesEntry } from '@/lib/series';
import { endsAfterMidnightNow, isOver, isToday as isTodays } from '@/lib/upcomingList';
import { lastNights } from '@/lib/nextNight';
import { clockRange } from '@/lib/clock';
import { rehearsalCadence } from '@/app/components/event/format';
import { SeriesExceptionCard, seriesDayLabel } from '@/app/components/series/SeriesCard';
import { EventData } from '@/app/components/dashboard/EventCard';
import { t, useT, dateName, intlLocale, localDecimal, weekdayInitials, getLocale } from '@/lib/i18n';
import type { RehearsalPoll } from '@/lib/services/rehearsalPolls';
import { EventsSkeleton } from '@/app/components/ui/EventsSkeleton';
import { parseLocalDate, showsYear, toLocalDateString } from '@/lib/dates';
import { BandDot, EventMark, type EventKind } from '@/app/components/bw';
import type { BandColor } from '@/lib/bandColor';
import { ROW_TITLE } from '@/app/components/home/HomeLabel';
import { MetaLine } from '@/app/components/ui/MetaLine';
import { BarTitle } from '@/app/components/bw/BarTitle';
import { WordsBeside } from '@/app/components/bw/WordsBeside';
import { BandFact, DateRow, Fact } from '@/app/components/calendar/DateRow';
import { FilterMenu } from '@/app/components/calendar/FilterMenu';
import { DateHoldCard } from '@/app/components/dashboard/DateHoldCard';
import { PollRow } from '@/app/components/calendar/PollRow';
import { askSpot } from '@/lib/spotlight';
import { useMediaQuery } from '@/app/hooks/useMediaQuery';
import { useWidth } from '@/app/hooks/useWidth';
import { LoadFailed, StaleCopyNote } from '@/app/components/bw/LoadFailed';
import { currencySymbol, getActiveSymbol as sym, useCurrency } from '@/lib/currency';
import { moneyWithCents } from '@/lib/gigExpenses';
import { PlannerMode, useLaptopPose, type PlannerEvent } from '@/app/components/duo';
import { keyboardSafeTap } from '@/lib/keyboardSafeTap';
import { isSkippedOccurrence, occurrenceOn } from '@/lib/recurrenceSkips';
import { useSystemBack } from '@/lib/backStack';
import { eventWarningKeys, isQuoteEvent } from '@/lib/eventVisibility';
import { requestEventEdit } from '@/lib/pendingEventEdit';
import type { EditCard } from '@/lib/eventOverviewEdit';
import { ALL_BANDS, PERSONAL, bandFilterCanCreate, bandFilterShowsFees, feeForViewer, matchesBandFilter, type BandFilterOption } from '@/lib/bandFilter';
import { repeatDates } from '@/lib/recurrence';
import { residencyDaysText } from '@/lib/residency';
import { useResidencyProblems } from '@/app/components/residency/useResidencyProblems';
import { onBusyDaysChanged, useMyBusyDays } from '@/lib/services/busyDays';
import { markedText } from '@/lib/dropOut';
import { useOptionalBand } from '@/lib/BandContext';
import { WhoIsFreeSheet } from '@/app/components/calendar/WhoIsFreeSheet';
import type { GridEvent } from '@/lib/whoIsFree';
import { fetchBandFreeSlots, type FreeCount } from '@/lib/bandAvailability';
import { isCancelledGig } from '@/lib/eventStatus';
import { placesIn } from '@/lib/readiness';
import { useLargeText, useTextScale } from '@/lib/textScale';
import { EmptyState, NoMatch } from '@/app/components/ui/EmptyState';

interface EventsViewProps {
  loading?: boolean;
  /** The last read failed (Dec 20 feedback 87): say so, never "Nothing scheduled". */
  loadFailed?: boolean;
  /** When the copy shown after a failed read was saved (303). */
  staleSince?: number | null;
  onRetryLoad?: () => void;
  eventFilter: string;
  setEventFilter: (filter: string) => void;
  eventSearch: string;
  setEventSearch: (search: string) => void;
  eventView: 'list' | 'calendar';
  groupedEvents: [string, EventData[]][];
  allEvents: EventData[];
  rawEvents?: EventData[];
  /** Dates I said no to (lib/declinedDates): shown quiet, never counted or colored. */
  declinedEvents?: EventData[];
  /** The same in every band and of every type: what the search looks in, as `rawEvents` is. */
  saidNoTo?: EventData[];
  /** Every event on this phone, listed or not: a series' night moved there is moved, whoever reads it. */
  everyNight?: EventData[];
  /** The nights with something of mine to open (lib/series.mayOpen). */
  nightsICanOpen?: ReadonlySet<string>;
  /** Change my mind about one of them (the caller asks first whether my place is taken). */
  onChangeMind?: (event: EventData) => void;
  /** The one being asked about. */
  changingMind?: string | null;
  /** Takes back an answer just given. */
  onUndoAnswer?: (eventId: string) => void;
  onEventClick: (event: EventData) => void;
  /** `bandId`: create in that band (made active), whatever the filter shows (Who's free, 110). */
  onCreateEvent?: (type: 'gig' | 'rehearsal' | 'quote', date?: string, bandId?: string) => void;
  onOpenPastEvents?: () => void;
  /** What that page is given (its own filters, not the Calendar's): "N past events" counts it. */
  pastEvents?: EventData[];
  /** Members: open the "Propose rehearsal" flow (empty-schedule hero; a day of the calendar: that day). */
  onProposeRehearsal?: (date?: string) => void;
  /** Who can't create band events: a personal gig on a day of the calendar (Dec 20 feedback 83). */
  onAddPersonalGig?: (date: string) => void;
  isAdmin?: boolean;
  onDayPickerOpen?: (open: boolean) => void;
  userFeeMap?: Record<string, number>;
  /** The viewer's bands; `color` (lib/bandColor) for people in 2+ bands marks each band's events. */
  bands?: Array<{ id: string; name: string; color?: BandColor }>;
  /** Band filter pills (people in 2+ bands; see lib/bandFilter). None: no filter row. */
  bandFilterOptions?: BandFilterOption[];
  selectedBandPill?: string;
  /** Role in an item's band (events come from every band). Default: `isAdmin`. */
  isAdminOfBand?: (bandId: string) => boolean;
  onBandPillClick?: (bandId: string) => void;
  rehearsalPolls?: RehearsalPoll[];
  onConvertProposal?: (poll: RehearsalPoll) => void;
  /** A poll's row and its button open the poll's sheet (case 84). */
  onOpenPoll?: (poll: RehearsalPoll) => void;
  onPollUpdated?: () => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
  currentUserId?: string;
  /** A day was marked busy: the app asks about the dates on it I had said yes to, and says who hears what (walk C2). */
  onMarkedBusy?: (days: string[]) => void;
  /** "Away for longer": from this day to another (walk C7). */
  onAway?: (from: string) => void;
  /**
   * "YYYY-MM": show this month (month grid and Laptop pose planner), e.g. from
   * Analytics' month bars on the iPhone Duo book layout. Applied when it changes.
   */
  focusMonth?: string | null;
  /** Two panes: where the whole month is drawn, beside the dates. */
  monthPane?: { host: HTMLElement | null };
  /** Tablet, two panes: the event open beside the calendar (outlined). */
  selectedEventId?: string | null;
  /** An event detail is open (any layout): Back closes it before the search under it. */
  eventOpen?: boolean;
  /** Open a residency's page (250): its nights, edits, money. */
  onOpenResidency?: (seriesId: string) => void;
}

/** The Calendar's month on a screen too short for it (a phone on its side): open, or closed into its week (the way it was left on this device). */
const MONTH_OPEN_KEY = 'bw-calendar-month-open';
const readMonthOpen = (): boolean => {
  try {
    return localStorage.getItem(MONTH_OPEN_KEY) === '1';
  } catch {
    return false;
  }
};

/** From this width of its own, the Calendar puts the month beside the dates. */
const COLUMNS_FROM = 600;
/** From this width of its pane, the month names what is on each day. */
const NAMES_FROM = 560;

const FILTERS = ['ALL', 'GIGS', 'REHEARSALS', 'QUOTES', 'DRAFTS'] as const;



/** A repeating rehearsal's cadence tag; none for a one-time one ("ONCE" read as noise). */
const getRehearsalCadence = (event: EventData): string => {
  if (!event.is_recurring) return '';
  const rule = event.recurrence_rule;
  const freq = (rule?.freq || rule?.frequency || '').toLowerCase();
  const interval = rule?.interval || 1;
  if (freq === 'weekly' && interval === 1) return 'WEEKLY';
  if (freq === 'weekly' && interval === 2) return 'BI-WEEKLY';
  if (freq === 'monthly' && interval === 1) return 'MONTHLY';
  if (freq === 'monthly' && interval === 2) return 'BI-MONTHLY';
  if (freq) return freq.toUpperCase();
  return '';
};

const getEventTags = (event: EventData): string[] => {
  const tags: string[] = [];
  const status = event.status?.toUpperCase();
  if (isCancelledGig(event)) {
    tags.push('CANCELLED');
  } else if (status === 'CONFIRMED' || status === 'COMPLETED') {
    tags.push('GIG');
    // Only a setting someone chose (Dec 20 feedback 92); personal gigs have none.
    if (event.band_id && event.indoorOutdoor) tags.push(event.indoorOutdoor.toUpperCase());
  } else if (status === 'REHEARSAL') {
    tags.push('REHEARSAL');
    const cadence = getRehearsalCadence(event);
    if (cadence) tags.push(cadence);
  } else if (status === 'QUOTED' || status === 'QUOTE') {
    tags.push('QUOTE');
    tags.push((event.quoteStatus || 'draft').toUpperCase());
  } else if (status === 'DRAFT' || status === 'PENDING') {
    tags.push('DRAFT');
  }
  return tags;
};

/** Shown text for a tag from getEventTags (the tags themselves stay as ids). */
const tagLabel = (tag: string): string => {
  switch (tag) {
    case 'INDOOR': return t('INDOOR');
    case 'OUTDOOR': return t('OUTDOOR');
    case 'HYBRID': return t('HYBRID');
    case 'WEEKLY': return t('WEEKLY');
    case 'BI-WEEKLY': return t('BI-WEEKLY');
    case 'MONTHLY': return t('MONTHLY');
    case 'BI-MONTHLY': return t('BI-MONTHLY');
    case 'DRAFT': return t('DRAFT');
    case 'CANCELLED': return t('CANCELED');
    case 'SENT': return t('SENT');
    case 'VIEWED': return t('VIEWED');
    case 'NEGOTIATING': return t('DISCUSSING');
    case 'ARCHIVED': return t('ARCHIVED');
    case 'ACCEPTED': return t('ACCEPTED');
    case 'DECLINED': return t('DECLINED');
    case 'EXPIRED': return t('EXPIRED');
    default: return tag;
  }
};



/** A date on hold in the month grid: neutral, like an empty day but marked. */
const HOLD_CELL_BG = 'color-mix(in srgb, var(--fg) 16%, transparent)';

/** A date I haven't given a yes to: a possible gig (178), or another band asking me as a sub. */
const isAsked = (e: EventData): boolean => !!e.holdOf || !!e.subOf?.asked;
/** One date of a repeating rehearsal I can't make (355): gray, as in the list, never a color of mine. */
const isOut = (e: EventData): boolean => e.myAnswer === 'out';
const OUT_RING = 'inset 0 0 0 2px color-mix(in srgb, var(--fg) 25%, transparent)';

/** `dayGone`: its day is before today; still on, it keeps its color. */
const calendarKind = (event: EventData, dayGone = false): EventKind => {
  if ((dayGone && isOver(event)) || isCancelledGig(event)) return 'past';
  const status = event.status?.toUpperCase();
  if (status === 'REHEARSAL' || event.eventType === 'rehearsal') return 'rehearsal';
  if (status === 'QUOTED' || status === 'QUOTE' || status === 'DRAFT' || status === 'PENDING') return 'quote';
  if (!event.band_id) return 'personal';
  return 'gig';
};

/** A row of the coming dates; `declined`: I said no to it. */
type ListedDate = SeriesEntry<EventData> & { declined?: boolean };
const NO_EVENTS: EventData[] = [];

const formatEventDate = (dateStr: string): string => {
  if (!dateStr) return t('TBD');
  const d = parseLocalDate(dateStr);
  // Other languages put the day first ("20 MAR"); English stays "MAR 20".
  if (getLocale() !== 'en') return dateName(d, { day: 'numeric', month: 'short' }).toUpperCase();
  const month = dateName(d, { month: 'short' }).toUpperCase();
  const day = d.getDate();
  return `${month} ${day}`;
};

const getPrimaryBadge = (event: EventData): string => {
  if (isCancelledGig(event)) return 'CANCELLED';
  const s = event.status?.toUpperCase();
  if (s === 'REHEARSAL' || event.eventType === 'rehearsal') return 'REHEARSAL';
  if (s === 'QUOTED' || s === 'QUOTE' || event.eventType === 'quote') return 'QUOTE';
  if (s === 'DRAFT' || s === 'PENDING') return 'DRAFT';
  return 'GIG';
};

const formatEventTime = (timeStr: string): string => {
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
    return m > 0 ? `${h}:${match[2]} ${ampm}` : `${h}${ampm}`;
  }
  return timeStr;
};

const formatBandTotal = (price: string): string => {
  if (!price) return `${sym()}0`;
  const num = parseFloat(price.replace(/[^0-9.]/g, ''));
  if (isNaN(num)) return price;
  if (num >= 1000) return `${sym()}${localDecimal((num / 1000).toFixed(num % 1000 === 0 ? 0 : 1))}K`;
  return `${sym()}${num}`;
};

/** What is missing on a card, and the event's editor that fills it in (Dec 20 feedback 91). */
type EventIssue = { label: string; card: EditCard };
const WARNING_CARD: Record<string, EditCard> = { 'Missing venue': 'venue', 'Missing date': 'event', 'No fee set': 'fee' };

/** Card warnings; "No fee set" only for who manages the event (the fee is admin-only). */
const getEventWarnings = (event: EventData, managesFee: boolean): EventIssue[] =>
  // t('Missing venue') t('Missing date') t('No fee set')
  eventWarningKeys(event, managesFee).map((k) => ({ label: t(k), card: WARNING_CARD[k] ?? 'event' }));

const getEventSuggestions = (event: EventData): EventIssue[] => {
  const suggestions: EventIssue[] = [];
  const type = event.eventType?.toLowerCase() || event.status?.toLowerCase();
  const status = event.status?.toUpperCase();
  if (status === 'DRAFT' || status === 'PENDING') return suggestions;

  const isGig = status === 'CONFIRMED' || status === 'COMPLETED';
  const isRehearsal = type === 'rehearsal' || status === 'REHEARSAL';
  const isQuote = status === 'QUOTED' || status === 'QUOTE';

  const hasMembers = event.members && event.members.length > 0;
  const hasAddress = !!event.venueAddress;
  const hasLocation = event.location && event.location !== 'TBD';

  if (isGig) {
    if (!hasAddress && !hasLocation) suggestions.push({ label: t('No venue address'), card: 'venue' });
    if (!hasMembers) suggestions.push({ label: t('No team assigned'), card: 'lineup' });
    if (!event.time) suggestions.push({ label: t('No start time yet'), card: 'event' });
    if (!event.endTime) suggestions.push({ label: t('No end time'), card: 'event' });
    if (!event.clientName) suggestions.push({ label: t('No client info'), card: 'notes' });
  }

  if (isRehearsal) {
    if (!hasAddress && !hasLocation) suggestions.push({ label: t('No venue address'), card: 'venue' });
    if (!hasMembers) suggestions.push({ label: t('No team assigned'), card: 'lineup' });
  }

  if (isQuote) {
    if (!event.clientName) suggestions.push({ label: t('No client info'), card: 'notes' });
    if (!hasMembers) suggestions.push({ label: t('No team assigned'), card: 'lineup' });
  }

  return suggestions;
};

/**
 * A popover that opens under a card the page scrolled to the edge: brought in
 * view, clear of the sticky header and the tab bar (its scroll margins), so
 * what is in it can be tapped (Dec 20 feedback 91).
 */
// Its own scroll must not close it (the page closes popovers when the user scrolls).
let popoverOwnScrollUntil = 0;
const keepPopoverInView = (el: HTMLElement | null) => {
  if (!el) return;
  popoverOwnScrollUntil = Date.now() + 700;
  el.scrollIntoView({ block: 'nearest' });
};

/** The day opened under the month: its name, one fact about it, and the way out. */
const DayHead: React.FC<{ day: Date; close: string; onClose: () => void; children: React.ReactNode }> = ({ day, close, onClose, children }) => (
  <div className="flex items-start justify-between gap-3">
    <div className="min-w-0 flex flex-col gap-1">
      <span className="bw-label-sm">{day.toLocaleDateString(intlLocale(), { weekday: 'long' })}</span>
      <h3 className="bw-h1">{day.toLocaleDateString(intlLocale(), { month: 'long', day: 'numeric' })}</h3>
      <span data-testid="day-fact" className="bw-label-sm text-muted-foreground">{children}</span>
    </div>
    <IconButton label={close} size="sm" icon={<X />} onClick={onClose} />
  </div>
);

export const EventsView: React.FC<EventsViewProps> = ({
  loading = false,
  loadFailed = false,
  staleSince = null,
  onRetryLoad,
  eventFilter,
  setEventFilter,
  eventSearch,
  setEventSearch,
  selectedBandPill = 'all',
  onBandPillClick = () => {},
  allEvents,
  pastEvents,
  declinedEvents = NO_EVENTS,
  saidNoTo = NO_EVENTS,
  everyNight = NO_EVENTS,
  nightsICanOpen,
  onChangeMind,
  changingMind,
  onUndoAnswer,
  rawEvents = [],
  onEventClick,
  onCreateEvent,
  onOpenPastEvents,
  onProposeRehearsal,
  onAddPersonalGig,
  isAdmin = true,
  userFeeMap = {},
  bands = [],
  bandFilterOptions = [],
  isAdminOfBand,
  rehearsalPolls = [],
  onConvertProposal,
  onOpenPoll,
  onPollUpdated,
  onShowToast,
  currentUserId,
  onMarkedBusy,
  onAway,
  focusMonth,
  monthPane,
  selectedEventId = null,
  eventOpen = false,
  onOpenResidency,
}) => {
  const t = useT();
  const side = useSideBySide();
  const laptopPose = useLaptopPose();
  useCurrency(); // re-render money labels when the band currency changes
  /** The viewer's own fee, on gigs of a band they don't manage (role per event's band). */
  const ownFeeOf = (event: EventData): number | null => {
    if (!event.eventId || userFeeMap[event.eventId] == null) return null;
    const manages = event.band_id ? (isAdminOfBand ? isAdminOfBand(event.band_id) : isAdmin) : true;
    return manages ? null : userFeeMap[event.eventId];
  };
  const getDisplayFee = (event: EventData): string => {
    const own = ownFeeOf(event);
    return own != null ? formatBandTotal(String(own)) : formatBandTotal(event.price);
  };
  const getFeeLabel = (event: EventData): string => (ownFeeOf(event) != null ? 'YOUR FEE' : 'BAND TOTAL');
  /** Fee shown on a card: the member's own fee, else the band fee (0 when private). */
  const feeNumOf = (event: EventData): number =>
    ownFeeOf(event) ?? (parseFloat(String(event.price || '').replace(/[^0-9.]/g, '')) || 0);
  const paidOf = (event: EventData): PaidGig => ({ ...event, fee: feeNumOf(event) });
  /**
   * What a gig says where its fee goes. With none, "Fee TBD" (said on purpose) or "No fee set", never $0, and only
   * to who may read the fee: a member is told nothing, the band's fee is not theirs to see.
   */
  const feeTextOf = (event: EventData): { label?: string; text: string; quiet?: boolean } | undefined => {
    // As a sub: my pay, in its currency, and nothing said when none was offered.
    if (event.subOf) return Number(event.price) > 0 ? { label: t('YOUR FEE'), text: event.currency ? moneyWithCents(Number(event.price), currencySymbol(event.currency), intlLocale()) : getDisplayFee(event) } : undefined;
    const badge = getPrimaryBadge(event);
    if (badge === 'REHEARSAL') return undefined;
    // My own fee stays, also while the band's is still to agree.
    if (feeNumOf(event) > 0 && (ownFeeOf(event) != null || event.paymentStatus !== 'tbd')) return { label: getFeeLabel(event) === 'YOUR FEE' ? t('YOUR FEE') : t('FEE'), text: getDisplayFee(event) };
    if (badge !== 'GIG' || !(event.band_id ? adminOfBand(event.band_id) : true)) return undefined;
    return { text: event.paymentStatus === 'tbd' ? t('Fee TBD') : t('No fee set'), quiet: true };
  };

  const activePolls = useMemo(() => {
    if (!rehearsalPolls) return [];
    return rehearsalPolls.filter((p) => {
      if (!matchesBandFilter(p.band_id, selectedBandPill)) return false;
      if (p.status === 'polling') return true;
      if (p.status === 'proposed') {
        // Case 217: admin of the proposal's band, not of the active one.
        return (p.band_id && isAdminOfBand ? isAdminOfBand(p.band_id) : isAdmin) || p.created_by === currentUserId;
      }
      return false;
    });
  }, [rehearsalPolls, isAdmin, isAdminOfBand, currentUserId, selectedBandPill]);

  const baseDateRef = useRef(new Date());
  const [monthOffset, setMonthOffset] = useState(0);
  const monthOffsetRef = useRef(monthOffset);
  monthOffsetRef.current = monthOffset;
  // The Calendar opens on the whole month. Only on a screen too short for it (a
  // phone on its side) it is a week, and how this person left it is kept on the device.
  const [monthKept, setMonthOpen] = useState(readMonthOpen);
  // With room for both, the month stays beside the dates: on the second
  // pane, or as the first of two columns.
  const [page, setPage] = useState<HTMLDivElement | null>(null);
  const columns = useWidth(page) >= COLUMNS_FROM && !monthPane;
  const beside = columns || !!monthPane;
  // One column (a phone): the month is whole, and the next date must still be in view (12-28).
  // So the open polls come right after it and the colors' key under the list.
  const stacked = !beside;
  // A short screen wide enough for it (the Duo closed, upright): who's free goes on the month's line.
  const snug = useMediaQuery('(max-height: 700px) and (min-width: 440px)') && stacked;
  // A screen with no line to spare under the month: the next date's name keeps to two lines, to one
  // under a month's name (the whole name is on its page). Never at the phone's larger text.
  const largeText = useLargeText();
  const tight = useMediaQuery('(max-height: 750px)') && stacked && !largeText;
  // A folded Duo on its side: the buttons go on the month's line, and the next date is in view.
  const low = useMediaQuery('(orientation: landscape) and (max-height: 520px)');
  const short = low && !beside;
  const monthOpen = !short || monthKept;
  // At the phone's larger text a day has room for a name only when it is as much wider; else the dots, and the names in the list.
  const scale = useTextScale();
  const namesFrom = largeText ? NAMES_FROM * scale : NAMES_FROM;
  const namesInDays = useWidth(monthPane?.host ?? null) >= namesFrom;
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedEmptyDate, setSelectedEmptyDate] = useState<string | null>(null);
  // Owner L2 (12-15): a member marks a day they can't make. Today to a year
  // ahead; the band's count for the picked day follows.
  const busyFrom = useMemo(() => toLocalDateString(new Date()), []);
  const busyTo = useMemo(() => toLocalDateString(new Date(Date.now() + 400 * 86400000)), []);
  const { days: myBusyDays, toggle: toggleMyBusy } = useMyBusyDays(currentUserId, busyFrom, busyTo);
  const [busyRev, setBusyRev] = useState(0);
  useEffect(() => onBusyDaysChanged(() => setBusyRev((n) => n + 1)), []);
  const [dayFree, setDayFree] = useState<FreeCount | null>(null);
  // Figma "Calendar / Search": a full-screen search opened from the header's
  // search button (Header dispatches `bw:open-event-search`).
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTab, setSearchTab] = useState<'ALL' | 'GIGS' | 'REHEARSALS' | 'QUOTES' | 'PAST'>('ALL');

  useEffect(() => {
    const open = () => setSearchOpen(true);
    window.addEventListener('bw:open-event-search', open);
    return () => window.removeEventListener('bw:open-event-search', open);
  }, []);

  // iPhone Duo: the header's search button is the rail's Search; it opens the
  // same "Search events" screen, whose field then opens in the rail.
  const railOwnsChrome = useRailOwnsChrome();
  useRailSearch(searchOpen ? null : {
    label: t('Search events'),
    value: '',
    base: true,
    onChange: () => {},
    onActivate: () => setSearchOpen(true),
  });

  // The field is visible and focused as soon as the screen opens, so it's
  // clear you can type right away (the tap that opened it raised the keyboard).
  const searchInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!searchOpen) return;
    const id = requestAnimationFrame(() => searchInputRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(id);
  }, [searchOpen]);

  const closeSearch = () => {
    (document.activeElement as HTMLElement | null)?.blur();
    setSearchOpen(false);
    setSearchTab('ALL');
    setEventSearch('');
  };

  // The Duo rail's "Open profile" closes the search: the hub opens under it.
  const closeSearchRef = useRef(closeSearch);
  closeSearchRef.current = searchOpen ? closeSearch : () => {};
  // A menu item (Settings over Calendar too): the search closes with the
  // section, or it stays over the new one (rail-profile-on-top).
  useCloseOnNavigate(searchOpen, closeSearch);
  useEffect(() => {
    const close = () => closeSearchRef.current();
    window.addEventListener('bw:close-event-search', close);
    return () => window.removeEventListener('bw:close-event-search', close);
  }, []);

  // Android Back, the browser's Back and Escape close the search, like its own
  // Back. An event picked from it opens on top (or beside it) and closes first.
  const pickedFromSearchRef = useRef(false);
  useEffect(() => {
    if (!eventOpen) pickedFromSearchRef.current = false;
  }, [eventOpen]);
  useSystemBack(searchOpen, () => {
    if (eventOpen && pickedFromSearchRef.current) return false;
    closeSearch();
    return true;
  });

  const [warningPopoverId, setWarningPopoverId] = useState<number | null>(null);

  // Dates on hold and drafts are read apart from the events: with only those,
  // the calendar did not load, and there is no "saved copy" to speak of.
  const nothingRead = ![...allEvents, ...rawEvents].some((e) => !e.holdOf && !e.subOf && !e.draftOf);

  // Close the missing-info popover automatically when scrolling begins
  useEffect(() => {
    if (warningPopoverId === null) return;
    const handleScroll = () => {
      if (Date.now() < popoverOwnScrollUntil) return;
      setWarningPopoverId(null);
    };
    window.addEventListener('scroll', handleScroll, { passive: true, capture: true });
    return () => window.removeEventListener('scroll', handleScroll, { capture: true });
  }, [warningPopoverId]);
  const [dayPickerEvents, setDayPickerEvents] = useState<EventData[] | null>(null);
  // The day's panel opens under the month: it comes into view, clear of the tab bar.
  const dayPanelRef = useRevealOnOpen<HTMLDivElement>(dayPickerEvents?.length ? dayPickerEvents[0].date : null);
  // A free day's panel too: beside the dates it opened half under the screen's edge.
  const freeDayPanelRef = useRevealOnOpen<HTMLDivElement>(selectedEmptyDate);

  const todayStr = useMemo(() => {
    const d = new Date();
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }, []);

  // People in several bands: each band's dot (none with one band, none for personal gigs).
  const bandMarks = useMemo(() => {
    const map: Record<string, { name: string; color: BandColor }> = {};
    if (bands.length > 1) for (const b of bands) if (b.color) map[b.id] = { name: b.name, color: b.color };
    return map;
  }, [bands]);

  // Bands are told apart only where they are mixed: with one of them picked, everything on the page is its own.
  const mixed = bands.length > 1 && (selectedBandPill === ALL_BANDS || selectedBandPill === 'all');
  // A sub's date is of a band that isn't mine: always said.
  const bandMarkOf = (event: Pick<EventData, 'band_id' | 'subOf'>) => event.subOf?.band ?? (mixed && event.band_id ? bandMarks[event.band_id] : undefined);

  // The band whose free count the day panel shows: the one picked, or the only one.
  const countBandId =
    selectedBandPill !== ALL_BANDS && selectedBandPill !== PERSONAL && selectedBandPill !== 'all'
      ? selectedBandPill
      : bands.length === 1
        ? bands[0].id
        : null;
  useEffect(() => {
    setDayFree(null);
    if (!selectedEmptyDate || !countBandId) return;
    let live = true;
    fetchBandFreeSlots({ bandId: countBandId, from: selectedEmptyDate, to: selectedEmptyDate })
      .then((rows) => {
        const r = rows.find((x) => x.day === selectedEmptyDate && x.slotStart == null);
        if (live && r && r.total >= 2) setDayFree({ free: r.free, total: r.total });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [selectedEmptyDate, countBandId, busyRev]);
  const onToggleBusy = async (day: string) => {
    const { busy, error } = await toggleMyBusy(day);
    if (error) {
      onShowToast?.(t("Couldn't save. Try again."), 'error');
      return;
    }
    if (busy && onMarkedBusy) onMarkedBusy([day]);
    else onShowToast?.(busy ? markedText([day], [], new Set()) : t('Marked free again'), 'success');
  };

  // Admin view of the band shown by the band filter (All: the active band;
  // Personal: none). Drives "+ Gig / + Rehearsal / + Quote", the Quotes and
  // Drafts filters and the legend's Quote, so a band where the user is a
  // member looks as it does to a member.
  const adminOfBand = useCallback((id: string) => (isAdminOfBand ? isAdminOfBand(id) : isAdmin), [isAdminOfBand, isAdmin]);
  const adminOfShown = bandFilterCanCreate(selectedBandPill, adminOfBand, isAdmin);
  const canCreate = adminOfShown;
  /** In a band as a member: only the dates they are on are here, so an empty page or day is not the band's (2-A3). */
  const onlyMine = !adminOfShown && !!onProposeRehearsal && selectedBandPill !== PERSONAL;

  const visibleFilters = useMemo(() => {
    return adminOfShown ? FILTERS : FILTERS.filter(f => f !== 'QUOTES' && f !== 'DRAFTS');
  }, [adminOfShown]);

  useEffect(() => {
    if (!adminOfShown && (eventFilter === 'QUOTES' || eventFilter === 'QUOTE' || eventFilter === 'DRAFTS' || eventFilter === 'DRAFT')) {
      setEventFilter('ALL');
    }
  }, [adminOfShown, eventFilter, setEventFilter]);

  const filteredAllEvents = useMemo(() => {
    if (!isAdmin) {
      return allEvents.filter(e => e.status !== 'QUOTE' && e.status !== 'QUOTED' && e.eventType !== 'quote');
    }
    return allEvents;
  }, [allEvents, isAdmin]);
  // Final total audit 12-18 #8: a residency's cancelled night is not upcoming (not its next date,
  // no card) nor drawn in the month; the residency's page keeps it, the past list too.
  const shownEvents = useMemo(() => filteredAllEvents.filter((e) => !(e.seriesId && e.cancelled)), [filteredAllEvents]);

  const autocompleteResults = useMemo(() => {
    const query = eventSearch.trim().toLowerCase();
    if (!query) return { upcomingMatches: [], pastMatches: [], saidNo: new Set<EventData>(), totalCount: 0 };

    // The caller passes the events this user may see (lib/eventVisibility).
    const pool = rawEvents && rawEvents.length > 0 ? rawEvents : filteredAllEvents;

    // Members must never see quotes: role in each event's band.
    const accessiblePool = pool.filter(e => (e.band_id ? adminOfBand(e.band_id) : isAdmin) || !isQuoteEvent(e));

    const seen = new Set<string>();
    const matches: EventData[] = [];

    accessiblePool.forEach(e => {
      const key = String(e.eventId || e.id);
      if (seen.has(key)) return;

      const titleMatch = (e.title || '').toLowerCase().includes(query);
      const locMatch = [e.location, e.venueName, e.venueAddress, e.venueCity]
        .some((v) => (v || '').toLowerCase().includes(query));
      const clientMatch = (e.clientName || '').toLowerCase().includes(query);
      const notesMatch = (e.notes || '').toLowerCase().includes(query);

      if (titleMatch || locMatch || clientMatch || notesMatch) {
        seen.add(key);
        // A repeating rehearsal: its next date still on from today (a
        // started series is not a past result); none left, its last state:
        // the first date, unless that was deleted (Codex / Claude #297).
        const next = (e as any).is_recurring ? (occurrenceOn(e as any, null, todayStr) as EventData | null) : e;
        const live = next ?? (isSkippedOccurrence(e as any, e.date) ? null : e);
        if (live) matches.push(itemOnNight(live));
      }
    });

    // A date to come I said no to is in the list: the search finds it too, and says so.
    const saidNo = new Set<EventData>();
    for (const e of saidNoTo) {
      const key = String(e.eventId || e.id);
      const next = (e as any).is_recurring ? (occurrenceOn(e as any, null, todayStr) as EventData | null) : e;
      const day = next && normalizeDateStr(next.date);
      if (!next || !day || seen.has(key) || (day < todayStr && isOver(next))) continue;
      if (![e.title, e.location, e.venueName, e.venueAddress, e.venueCity].some((v) => (v || '').toLowerCase().includes(query))) continue;
      seen.add(key);
      saidNo.add(next);
      matches.push(next);
    }

    const upcomingMatches: EventData[] = [];
    const pastMatches: EventData[] = [];

    matches.forEach(e => {
      const norm = normalizeDateStr(e.date);
      if (!norm || norm >= todayStr || !isOver(e)) {
        // A residency's cancelled night isn't upcoming here either (Codex 12-18 F8, as shownEvents).
        if (e.seriesId && e.cancelled) return;
        upcomingMatches.push(e);
      } else {
        pastMatches.push(e);
      }
    });

    upcomingMatches.sort((a, b) => (normalizeDateStr(a.date) || '9999').localeCompare(normalizeDateStr(b.date) || '9999'));
    pastMatches.sort((a, b) => (normalizeDateStr(b.date) || '').localeCompare(normalizeDateStr(a.date) || ''));

    return {
      upcomingMatches,
      pastMatches,
      saidNo,
      totalCount: upcomingMatches.length + pastMatches.length,
    };
  }, [eventSearch, rawEvents, filteredAllEvents, isAdmin, adminOfBand, todayStr, saidNoTo]);

  // The archive's count, as its list has them: each series once (U4), from the same events the page is given.
  const { upcomingEvents, pastCount } = useMemo(() => {
    // 85: a show from yesterday that runs past midnight, or runs late, is still upcoming; a repeating one's night too.
    const now = new Date();
    const lastNight = lastNights(shownEvents, now)
      .map((event) => ({ ...event, date: (event as { event_date?: string }).event_date ?? event.date }))
      .filter((event) => endsAfterMidnightNow(event, now));
    const listed = pastPage(pastEvents ?? filteredAllEvents, isAdmin, todayStr, now);
    const pastCount = listed.singles.length + listed.series.length;
    // Upcoming: each repeating rehearsal ONCE, on its next date, and its moved
    // or cancelled dates on their own (owner request Dec 15: a weekly
    // rehearsal with no end made 24 identical cards). lib/series.
    const upcoming: SeriesEntry<EventData>[] = [
      ...lastNight.map((e) => itemOnNight(e)),
      ...collapseSeries(shownEvents, todayStr, undefined, [...rawEvents, ...saidNoTo, ...everyNight]).map((e) => itemOnNight(e)),
    ];

    // Upcoming sorted ascending (soonest first)
    upcoming.sort((a, b) => {
      const dateA = normalizeDateStr(a.date) || '9999-99-99';
      const dateB = normalizeDateStr(b.date) || '9999-99-99';
      return dateA.localeCompare(dateB);
    });

    return { upcomingEvents: upcoming, pastCount };
  }, [filteredAllEvents, pastEvents, isAdmin, shownEvents, todayStr, rawEvents, saidNoTo, everyNight]);

  // Residencies (250): one card per residency (SeriesCard, its next nights),
  // plus any night that needs attention on its own (someone out, no sub yet).
  const residencyProblems = useResidencyProblems(upcomingEvents);
  const { listedUpcoming, residencyWeekdays } = useMemo(() => {
    const days = new Map<string, Set<number>>();
    for (const e of upcomingEvents) {
      const d = normalizeDateStr(e.date);
      if (e.seriesId && d && d >= todayStr) days.set(e.seriesId, (days.get(e.seriesId) ?? new Set()).add(parseLocalDate(d).getDay()));
    }
    const listed: ListedDate[] = collapseSeriesRows(upcomingEvents, todayStr, {
      keyOf: (e) => e.seriesId,
      dateOf: (e) => normalizeDateStr(e.date) || '9999-99-99',
      keep: (e) => !!e.eventId && residencyProblems.has(e.eventId),
    });
    // Dates I said no to take their place among the others, by date.
    for (const e of declinedRowsOf(declinedEvents, todayStr)) {
      const at = listed.findIndex((x) => (normalizeDateStr(x.date) || '9999-99-99') > e.date);
      listed.splice(at < 0 ? listed.length : at, 0, { ...e, declined: true });
    }
    const weekdays = new Map([...days].map(([id, set]) => [id, [...set].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))]));
    return { listedUpcoming: listed, residencyWeekdays: weekdays };
  }, [upcomingEvents, todayStr, residencyProblems, declinedEvents]);

  const eyebrowLabel = useMemo(() => {
    if (eventFilter === 'All' || eventFilter === 'ALL') return 'SCHEDULE';
    if (eventFilter === 'GIGS') return 'GIGS';
    if (eventFilter === 'REHEARSALS' || eventFilter === 'REHEARSAL') return 'REHEARSALS';
    if (eventFilter === 'QUOTES' || eventFilter === 'QUOTE') return 'QUOTES';
    if (eventFilter === 'DRAFTS' || eventFilter === 'DRAFT') return 'DRAFTS';
    return 'SCHEDULE';
  }, [eventFilter]);

  // Shown text for the filter / search tab ids (the ids stay as they are).
  const filterLabel = (f: string): string => {
    switch (f) {
      case 'ALL': return t('ALL');
      case 'GIGS': return t('GIGS');
      case 'REHEARSALS': return t('REHEARSALS');
      case 'QUOTES': return t('Possible gigs');
      case 'DRAFTS': return t('DRAFTS');
      case 'PAST': return t('PAST');
      default: return f;
    }
  };

  // A day with several events opens an inline panel under the grid (like the
  // free-day panel), so the bottom navigation stays put.
  const openDayPicker = (events: EventData[]) => {
    setDayAddOpen(false);
    setDayPickerEvents(events);
  };
  // "Add an event" on a day that has some: the three tiles, once asked for.
  const [dayAddOpen, setDayAddOpen] = useState(false);

  /**
   * Under a day of the calendar (Dec 20 feedback 82, 83): what this person
   * can add on it, then "I can't make this day". Admins: gig, rehearsal or
   * quote (a day that already has events: behind "Add an event"). Everyone
   * else: a personal gig, a rehearsal to propose.
   */
  const dayActions = (dateKey: string, hasEvents: boolean, close: () => void) => {
    const tiles: Array<{ type: 'gig' | 'rehearsal' | 'quote'; label: string }> = [
      { type: 'gig', label: t('Gig') },
      { type: 'rehearsal', label: t('Rehearsal') },
      { type: 'quote', label: t('Quote') },
    ];
    const ahead = dateKey >= todayStr;
    return (
      <>
        {canCreate && onCreateEvent ? (
          hasEvents && !dayAddOpen ? (
            <PillButton variant="primary" size="sm" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => setDayAddOpen(true)}>
              {t('Add an event')}
            </PillButton>
          ) : (
            <>
              {/* Hub review of 87: after a failed read the day is unknown, not empty. */}
              {!hasEvents && loadFailed ? (
                <LoadFailed compact message={t('Couldn’t load your calendar')} onRetry={onRetryLoad} />
              ) : (
                <p className="bw-body-md">{hasEvents || saidNoOn(dateKey).length ? t('Add an event on this day:') : t('Nothing scheduled yet. Add something for the band:')}</p>
              )}
              <div className="grid grid-cols-3 gap-2">
                {tiles.map((tile) => (
                  <button
                    key={tile.type}
                    type="button"
                    onClick={() => { onCreateEvent(tile.type, dateKey); close(); }}
                    className="h-[76px] rounded-[16px] px-3 py-4 flex flex-col justify-between text-left cursor-pointer active:scale-[0.97] transition-transform"
                    style={{ backgroundColor: `var(--accent-${tile.type})`, color: `var(--accent-${tile.type}-fg)` }}
                  >
                    <span className="flex items-center justify-between">
                      <EventMark kind={tile.type} size={20} bare />
                      <Plus className="w-4 h-4" />
                    </span>
                    <span className="bw-button-sm">{tile.label}</span>
                  </button>
                ))}
              </div>
            </>
          )
        ) : (
          <>
            {!hasEvents && (loadFailed ? (
              <LoadFailed compact message={t('Couldn’t load your calendar')} onRetry={onRetryLoad} />
            ) : saidNoOn(dateKey).length ? null : (
              <EmptyState>{onlyMine ? t('No dates with you on this day.') : t('Nothing scheduled on this day.')}</EmptyState>
            ))}
            {ahead && (onAddPersonalGig || onProposeRehearsal) && (
              // Side by side while the words fit, one under the other when they don't.
              <div className="flex flex-wrap gap-2" data-testid="day-member-actions">
                {onAddPersonalGig && (
                  <PillButton variant="primary" size="sm" fullWidth={false} className="flex-1 min-w-max" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => { onAddPersonalGig(dateKey); close(); }}>
                    {t('Personal gig')}
                  </PillButton>
                )}
                {onProposeRehearsal && (
                  <PillButton variant="outline" size="sm" fullWidth={false} className="flex-1 min-w-max" icon={<Plus className="w-3.5 h-3.5" />} onClick={() => { onProposeRehearsal(dateKey); close(); }}>
                    {t('Propose rehearsal')}
                  </PillButton>
                )}
              </div>
            )}
          </>
        )}
        {currentUserId && ahead && (
          <PillButton
            variant="outline"
            size="sm"
            aria-pressed={myBusyDays.has(dateKey)}
            onClick={() => void onToggleBusy(dateKey)}
          >
            {myBusyDays.has(dateKey) ? t("I'm free after all") : t("I can't make this day")}
          </PillButton>
        )}
        {currentUserId && ahead && onAway && (
          <PillButton variant="outline" size="sm" onClick={() => onAway(dateKey)}>
            {t('Away for longer')}
          </PillButton>
        )}
      </>
    );
  };

  const getMonthForOffset = (offset: number) => {
    const base = baseDateRef.current;
    const d = new Date(base.getFullYear(), base.getMonth() + offset, 1);
    const year = d.getFullYear();
    const month = d.getMonth();
    const days = new Date(year, month + 1, 0).getDate();
    const firstDay = (new Date(year, month, 1).getDay() + 6) % 7;
    const name = d.toLocaleDateString(intlLocale(), { month: 'long' }).toUpperCase();
    const totalCells = firstDay + days;
    const numRows = Math.ceil(totalCells / 7);
    return { offset, year, month, daysInMonth: days, firstDayOfWeek: firstDay, monthName: name, numRows };
  };

  const currMonthInfo = useMemo(() => getMonthForOffset(monthOffset), [monthOffset]);
  const prevMonthInfo = useMemo(() => getMonthForOffset(monthOffset - 1), [monthOffset]);
  const nextMonthInfo = useMemo(() => getMonthForOffset(monthOffset + 1), [monthOffset]);

  const calendarYear = currMonthInfo.year;
  const monthName = currMonthInfo.monthName;

  const today = new Date();

  // The month grid's days (repeats expanded) of a list of events.
  const datesMapOf = useCallback((source: EventData[]) => {
    const map: Record<string, EventData[]> = {};
    // A series' dates after its next one are repeats: drawn outlined with the Repeat icon
    // (owner request Dec 15), so the month reads one rehearsal, not a wall.
    const nextOf = new Map<EventData, string | undefined>();

    const addToMap = (ev: EventData, dateObj: Date) => {
      const key = `${dateObj.getFullYear()}-${dateObj.getMonth()}-${dateObj.getDate()}`;
      if (!map[key]) map[key] = [];
      const occDate = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
      if (isSkippedOccurrence(ev as any, occDate)) return;
      const evForDay: EventData = {
        ...itemOnNight(ev, occDate),
        date: occDate,
        id: (ev.date === occDate ? ev.id : `${ev.id}-occ-${occDate}`) as any,
        // One I can't make (355) is drawn like them: it isn't a day of mine.
        seriesRepeat: ev.onNight?.[occDate]?.myAnswer === 'out' || (nextOf.has(ev) && occDate !== normalizeDateStr(ev.date) && occDate !== nextOf.get(ev)),
      };
      if (!map[key].some(e => e.eventId === ev.eventId || e.id === evForDay.id)) {
        map[key].push(evForDay);
      }
    };

    source.forEach(ev => {
      if (!ev.date) return;
      const normD = normalizeDateStr(ev.date);
      if (!normD) return;
      const [y, m, day] = normD.split('-').map(Number);
      if (!y || !m || !day) return;
      const d = new Date(y, m - 1, day, 12, 0, 0);
      if (isSeries(ev)) nextOf.set(ev, seriesUpcomingDates(ev, todayStr, 1)[0]);
      addToMap(ev, d);

      const rec = ev as any;
      if (rec.is_recurring && rec.recurrence_rule && ev.date) {
        const rule = rec.recurrence_rule;
        const freq = (rule.freq || rule.frequency || '').toLowerCase();
        if (!freq) return;
        const until = rule.until ? new Date(rule.until) : new Date(new Date().getFullYear() + 2, 11, 31);
        // Final audit 12-18 #19: the end date above bounds the grid; a cap
        // counted from the first date emptied it after two years.
        const maxCount = rule.count || 5000;
        for (const occ of repeatDates(normD, rule, until, maxCount)) addToMap(ev, occ);
      }
    });
    return map;
  }, [todayStr]);
  const eventDatesMap = useMemo(() => datesMapOf(shownEvents), [datesMapOf, shownEvents]);
  // A day opens whole, whatever the filter: on "Gigs" a day with a rehearsal
  // said "Nothing scheduled on this day".
  const wholeDates = useMemo(
    () => datesMapOf((rawEvents ?? []).filter((e) => !(e.seriesId && e.cancelled) && (!isQuoteEvent(e) || (e.band_id ? adminOfBand(e.band_id) : isAdmin)))),
    [datesMapOf, rawEvents, adminOfBand, isAdmin],
  );
  const declinedByDay = useMemo(() => datesMapOf(declinedEvents), [datesMapOf, declinedEvents]);
  /** Dates I said no to on a day still to come ("2026-11-21"; the map's own keys count months from 0). */
  const saidNoOn = (day: string): EventData[] => {
    if (day < todayStr) return NO_EVENTS;
    const [y, m, d] = day.split('-').map(Number);
    return declinedByDay[`${y}-${m - 1}-${d}`] || NO_EVENTS;
  };
  const given = useGivenAnswers();
  const wholeDay = (dateKey: string): EventData[] => {
    const shown = eventDatesMap[dateKey] || [];
    const more = (wholeDates[dateKey] || []).filter((e) => given[e.eventId || '']?.answer !== 'no' && !shown.some((x) => x.id === e.id || (x.eventId && x.eventId === e.eventId)));
    return [...shown, ...more];
  };
  // The day stays open under the event opened from it: Back lands on it, as it is now.
  const pickedKey = dayPickerEvents?.length ? normalizeDateStr(dayPickerEvents[0].date) : null;
  const [pickedY, pickedM, pickedD] = (pickedKey || '').split('-').map(Number);
  const dayOpen = pickedKey ? wholeDay(`${pickedY}-${pickedM - 1}-${pickedD}`) : [];

  // "Who's free" (L3): the band the free counts are for, with 2+ members.
  const bandCtx = useOptionalBand();
  const [whoOpen, setWhoOpen] = useState(false);
  const [whoStart, setWhoStart] = useState(todayStr);
  const openWho = (day: string) => {
    setWhoStart(day);
    setWhoOpen(true);
  };
  // Dec 20 feedback 110: with "All bands" the sheet is still there, on a band
  // with 2+ members (the one open in the app, else one I run first), and chips switch band inside it.
  const [whoPicked, setWhoPicked] = useState<string | null>(null);
  const activeMembersOf = (b: { members?: Array<{ is_active?: boolean | null; left_at?: string | null }> }) =>
    (b.members || []).filter((m) => m.is_active !== false && !m.left_at).length;
  const whoChoices = useMemo(
    () =>
      (bandCtx?.bands || [])
        .filter((b) => activeMembersOf(b as never) >= 2)
        .sort((a, b) => Number(adminOfBand(b.id)) - Number(adminOfBand(a.id)))
        .map((b) => ({ id: b.id, name: b.name })),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- adminOfBand follows isAdminOfBand/isAdmin
    [bandCtx?.bands, isAdminOfBand, isAdmin],
  );
  const whoBandId = countBandId ?? ([whoPicked, bandCtx?.selectedBand?.id].find((id) => whoChoices.some((b) => b.id === id)) ?? whoChoices[0]?.id ?? null);
  const whoBand = whoBandId ? bandCtx?.bands.find((b) => b.id === whoBandId) : undefined;
  const whoMembers = useMemo(
    () =>
      (whoBand?.members || [])
        .filter((m) => m.is_active !== false && !m.left_at)
        .map((m) => ({ userId: m.user_id, name: m.profile?.full_name ?? m.stage_name ?? null, email: m.profile?.email ?? null })),
    [whoBand],
  );
  // Final total audit 12-18 #11: from every event this user may see, never the calendar's
  // filter or search (the Gigs filter made musicians at a rehearsal look free).
  const whoEvents = useMemo<GridEvent[]>(
    () =>
      Object.values(datesMapOf(rawEvents && rawEvents.length > 0 ? rawEvents : filteredAllEvents))
        .flat()
        .filter((e) => !(e as { draftOf?: unknown }).draftOf && !e.subOf)
        .map((e) => ({ band_id: e.band_id, date: e.date, status: e.status, eventType: e.eventType, memberUserIds: e.bookedUserIds })),
    [datesMapOf, rawEvents, filteredAllEvents],
  );

  // The swipeable 3-month grid (shared with the date pickers).
  const carouselRef = useRef<MonthCarouselHandle>(null);

  // ── iPhone Duo · Laptop pose: Planner (renders nothing in other postures) ──
  // Same events as the month grid (current filter, recurring rehearsals expanded).
  // Band money in the Planner: a band's fees only for its admins, so a band
  // where the user plays as a member shows no Fees (not "€0").
  const plannerShowsFees = bandFilterShowsFees(selectedBandPill, adminOfBand, isAdmin);
  const { plannerEvents, plannerSource } = useMemo(() => {
    const list: PlannerEvent[] = [];
    const source = new Map<string, EventData>();
    Object.values(eventDatesMap).forEach((dayEvents) => {
      dayEvents.forEach((ev) => {
        const date = normalizeDateStr(ev.date);
        if (!date) return;
        const id = String(ev.id);
        if (source.has(id)) return;
        source.set(id, ev);
        const fee = parseFloat(String(ev.price || '').replace(/[^0-9.]/g, ''));
        list.push({
          id,
          title: ev.title || t('Untitled event'),
          date,
          kind: calendarKind(ev),
          time: ev.time || null,
          venue: ev.venueName || (ev.location && ev.location !== 'TBD' ? ev.location : null),
          fee: feeForViewer(ev.band_id, Number.isFinite(fee) && fee > 0 ? fee : null, adminOfBand),
          currency: ev.currency ?? null,
          draft: !!ev.draftOf,
          hold: isAsked(ev),
          cancelled: isCancelledGig(ev),
          out: isOut(ev),
          band: bandMarkOf(ev),
        });
      });
    });
    return { plannerEvents: list, plannerSource: source };
  // eslint-disable-next-line react-hooks/exhaustive-deps -- bandMarkOf reads bandMarks and mixed
  }, [eventDatesMap, t, adminOfBand, bandMarks, mixed]);
  const [plannerDate, setPlannerDate] = useState(todayStr);
  const selectPlannerDate = (date: string) => {
    setPlannerDate(date);
    setSelectedEmptyDate(null);
    // Keep the month grid underneath on the same month.
    const d = parseLocalDate(date);
    if (isNaN(d.getTime())) return;
    const base = baseDateRef.current;
    const offset = (d.getFullYear() - base.getFullYear()) * 12 + (d.getMonth() - base.getMonth());
    if (offset !== monthOffsetRef.current) setMonthOffset(offset);
    setWeekOffset(weekOffsetOf(d));
  };
  const selectPlannerDateRef = useRef(selectPlannerDate);
  selectPlannerDateRef.current = selectPlannerDate;
  useEffect(() => {
    if (!focusMonth || !/^\d{4}-\d{2}$/.test(focusMonth)) return;
    selectPlannerDateRef.current(`${focusMonth}-01`);
    // Asked for a month: it opens whole, this time.
    setMonthOpen(true);
  }, [focusMonth]);


  // ── The week the month closes into ──
  /** The Monday of the week `offset` weeks from this one. */
  const mondayOf = (offset: number) => {
    const b = baseDateRef.current;
    return new Date(b.getFullYear(), b.getMonth(), b.getDate() - ((b.getDay() + 6) % 7) + offset * 7);
  };
  const weekOf = (offset: number) => {
    const m = mondayOf(offset);
    return Array.from({ length: 7 }, (_, i) => new Date(m.getFullYear(), m.getMonth(), m.getDate() + i));
  };
  const weekOffsetOf = (d: Date) => Math.floor(Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - mondayOf(0).getTime()) / 86400000) / 7);
  const monthOffsetOf = (d: Date) => (d.getFullYear() - baseDateRef.current.getFullYear()) * 12 + (d.getMonth() - baseDateRef.current.getMonth());

  const pickedDay = selectedEmptyDate ?? (dayOpen.length ? pickedKey : null);
  const closeDay = () => {
    setSelectedEmptyDate(null);
    setDayPickerEvents(null);
  };
  /** The month closes into the week of the day in view, or opens on the week in view. */
  const carryView = (closing: boolean) => {
    const picked = pickedDay ? parseLocalDate(pickedDay) : null;
    if (closing) {
      const first = new Date(currMonthInfo.year, currMonthInfo.month, 1);
      const on = picked && monthOffsetOf(picked) === monthOffset ? picked : monthOffset === 0 ? baseDateRef.current : first;
      setWeekOffset(weekOffsetOf(on));
    } else {
      const on = picked && weekOffsetOf(picked) === weekOffset ? picked : weekOffset === 0 ? baseDateRef.current : weekOf(weekOffset)[3];
      setMonthOffset(monthOffsetOf(on));
    }
  };
  // The screen grows or shrinks (a fold, a turn): the days in view stay the same.
  const wasShort = useRef(short);
  useEffect(() => {
    if (wasShort.current === short) return;
    wasShort.current = short;
    if (!monthKept) carryView(short);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the layout changes
  }, [short]);
  const toggleMonth = () => {
    carryView(monthOpen);
    setMonthOpen(!monthOpen);
    try {
      localStorage.setItem(MONTH_OPEN_KEY, monthOpen ? '0' : '1');
    } catch {
      /* storage blocked: it opens closed next time */
    }
  };

  const offsetNow = monthOpen ? monthOffset : weekOffset;
  const setOffsetNow = monthOpen ? setMonthOffset : setWeekOffset;
  const turnTo = (offset: number) => {
    if (carouselRef.current?.animateTo(offset)) closeDay();
  };
  const jumpToToday = () => {
    if (offsetNow === 0) return;
    // Next door: slide there; further away: jump.
    if (Math.abs(offsetNow) === 1) return turnTo(0);
    closeDay();
    setOffsetNow(0);
  };
  /** "Nov 23 – Nov 29": the week an arrow goes to, in its name (a poll's own "Next week" can lie over the calendar). */
  const weekDates = (offset: number) => {
    const week = weekOf(offset);
    return [week[0], week[6]].map((d) => dateName(d, { month: 'short', day: 'numeric' })).join(' – ');
  };
  /** "November 2026"; a week across two months names both. */
  const periodName = (() => {
    if (monthOpen) return `${monthName} ${calendarYear}`;
    const week = weekOf(weekOffset);
    const [a, b] = [week[0], week[6]];
    if (a.getMonth() === b.getMonth()) return `${a.toLocaleDateString(intlLocale(), { month: 'long' }).toUpperCase()} ${a.getFullYear()}`;
    const short = (d: Date) => dateName(d, { month: 'short' }).toUpperCase();
    return a.getFullYear() === b.getFullYear() ? `${short(a)} – ${short(b)} ${b.getFullYear()}` : `${short(a)} ${a.getFullYear()} – ${short(b)} ${b.getFullYear()}`;
  })();

  // A series once, on its next date, its moved / cancelled dates on their own,
  // everything else a row of its own (owner request Dec 15).
  const renderUpcoming = (event: ListedDate) => {
    const domId = `bw-ev-card-${event.id}`;
    if (event.declined) return renderDeclined(event, domId);
    if (event.holdOf) {
      return (
        <DateHoldCard
          key={event.id}
          as="row"
          domId={domId}
          hold={event.holdOf}
          showBand={mixed}
          bandColor={bandMarks[event.holdOf.bandId]?.color}
          onOpen={() => onEventClick(event)}
          onShowToast={onShowToast}
        />
      );
    }
    if (event.seriesException) {
      return (
        <SeriesExceptionCard
          key={event.id}
          domId={domId}
          kind={calendarKind(event)}
          exception={event.seriesException.kind}
          title={event.title}
          date={event.seriesException.kind === 'moved' ? event.seriesException.toDate : normalizeDateStr(event.date) || event.date}
          fromDate={event.seriesException.kind === 'moved' ? event.seriesException.fromDate : undefined}
          timeLabel={event.time ? clockRange(event.time, event.endTime || '') : undefined}
          onOpen={
            event.seriesException.kind === 'moved' && !mayOpen(nightsICanOpen, (event.seriesException.to as EventData).eventId)
              ? undefined
              : () => onEventClick(event.seriesException?.kind === 'moved' ? (event.seriesException.to as EventData) : event)
          }
        />
      );
    }
    return renderDateRow(event, domId);
  };

  const placeOf = (event: EventData) => event.venueName || (event.location !== 'TBD' && event.location?.split(',')[0]) || null;

  /** A date I said no to: no color, not counted, one tap to change my mind (or to take the no back at once). */
  const renderDeclined = (event: ListedDate, domId: string) => {
    const id = event.eventId!;
    const mine = given[id];
    const waiting = mine?.state === 'waiting';
    // Several nights of a residency said no to: its page answers for each.
    const nights = event.seriesId && (event.seriesNext?.length ?? 0) > 1 ? event.seriesNext! : null;
    const kind = calendarKind(event);
    const day = normalizeDateStr(event.date);
    const open = () => (nights && onOpenResidency ? onOpenResidency(event.seriesId!) : onEventClick(event));
    return (
      <DateRow
        key={event.id}
        domId={domId}
        kind={kind}
        neutral
        typeLabel={kind === 'rehearsal' ? t('REHEARSAL') : kind === 'quote' ? t('Possible gig') : t('GIG')}
        title={event.title}
        date={day}
        meta={[isTodays(event) ? t('Today') : null, event.timeSet === false ? t('Time TBD') : clockRange(event.time, event.endTime || ''), placeOf(event)]}
        answer={mine?.answer === 'yes' ? 'in' : 'out'}
        action={
          nights
            ? { label: t('Open', { context: 'verb' }), name: `${t('Open', { context: 'verb' })}: ${event.title}`, onClick: open }
            : waiting
              ? { label: t('Undo'), name: `${t('Undo')}: ${event.title}`, onClick: () => onUndoAnswer?.(id) }
              : mine?.answer === 'yes' || mine?.state === 'sending' || !onChangeMind
                ? undefined
                : { label: t('I can make it'), name: `${t('I can make it')}: ${event.title}`, busy: changingMind === id, onClick: () => onChangeMind(event) }
        }
        selected={!!selectedEventId && event.eventId === selectedEventId}
        onOpen={open}
        facts={
          <>
            {nights && <Fact>{t('then {dates}', { dates: nights.slice(1).map((d) => dateName(parseLocalDate(d), { month: 'short', day: 'numeric' })).join(', ') })}</Fact>}
            {mixed && event.band_name && event.band_id && <BandFact name={event.band_name} color={bandMarkOf(event)?.color} />}
          </>
        }
      />
    );
  };

  /** The same, under a day of the month: after what is on, never one of its events. */
  const declinedOn = (dateKey: string) => {
    const list = saidNoOn(dateKey);
    if (!list.length) return null;
    return (
      <div className="flex flex-col gap-2" data-testid="day-declined">
        {list.map((ev) => (
          <button
            key={String(ev.id)}
            type="button"
            onClick={() => onEventClick(ev)}
            className="w-full min-h-14 flex items-center gap-3 rounded-[16px] p-3 text-left cursor-pointer active:scale-[0.99] transition-transform border-[1.5px] border-foreground/25"
          >
            <span className="saturate-0 opacity-70"><EventMark kind={calendarKind(ev)} size={24} /></span>
            <span className="flex-1 min-w-0 flex flex-col gap-0.5">
              <span className={cn(ROW_TITLE, '[overflow-wrap:break-word]')}>{ev.title}</span>
              <span className="bw-body-sm text-muted-foreground">
                {given[ev.eventId!]?.answer === 'yes' ? t("You're in") : t("You can't make it")}{ev.time ? ` · ${clockRange(ev.time)}` : ''}
              </span>
            </span>
            <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
          </button>
        ))}
      </div>
    );
  };

  const renderDateRow = (event: SeriesEntry<EventData>, domId: string) => {
    const badge = getPrimaryBadge(event);
    const kind = calendarKind(event);
    const cancelled = badge === 'CANCELLED';
    // A saved draft (gig / rehearsal) or a quote not shared yet: the type's
    // colour, desaturated and dashed, and "only you".
    const draftOf = event.draftOf;
    const residency = !!event.seriesId && !!event.seriesNext;
    const day = normalizeDateStr(event.date);
    const time = event.timeSet === false ? '' : clockRange(event.time, event.endTime || '');
    const place = event.venueName || (event.location !== 'TBD' && event.location?.split(',')[0]) || event.clientName || null;
    const meta = [isTodays(event) ? t('Today') : null, time || (day ? t('Time TBD') : t('No date yet')), place];

    const typeLabel = draftOf
      ? draftOf === 'quote' ? t('Possible gig') : t('DRAFT · ONLY YOU')
      : event.subOf?.asked && kind === 'gig' ? t('Possible gig')
      : residency ? t('Residency')
      : cancelled ? t('CANCELED')
      : badge === 'REHEARSAL' ? t('REHEARSAL')
      : badge === 'QUOTE' ? t('Possible gig')
      : badge === 'DRAFT' ? t('DRAFT')
      : event.band_id ? t('GIG') : t('PERSONAL');

    const cadence = residency
      ? residencyDaysText(residencyWeekdays.get(event.seriesId!) ?? [])
      : event.seriesNext
        ? rehearsalCadence(true, event.recurrence_rule, event.date)
        : tagLabel(getRehearsalCadence(event));
    // A series says its next dates after this one.
    const later = (event.seriesNext ?? []).slice(1).map((d) => dateName(parseLocalDate(d), { month: 'short', day: 'numeric' }));
    // Own personal gigs: the user's own fee. Band events: role in that band.
    const manages = event.band_id ? adminOfBand(event.band_id) : true;
    const issues = cancelled || residency || draftOf || event.subOf ? [] : [...getEventWarnings(event, manages), ...(manages && event.band_id ? getEventSuggestions(event) : [])];
    const total = event.members?.length || 0;
    const live = !cancelled && !draftOf;

    return (
      <DateRow
        key={event.id}
        domId={domId}
        series={!!event.seriesNext}
        kind={kind}
        // A date I can't make is gray, as one I said no to for good.
        neutral={cancelled || event.myAnswer === 'out' || !!event.subOf?.asked || (badge === 'DRAFT' && !draftOf)}
        draft={!!draftOf}
        typeLabel={typeLabel}
        title={event.title}
        date={day}
        meta={meta}
        answer={live ? event.myAnswer : undefined}
        onAnswer={() => {
          // A residency's night too: its page answers for this night or all of them.
          onEventClick(event);
          if (event.eventId && !event.subOf) askSpot({ kind: 'answer' }, { scope: event.eventId });
        }}
        value={live ? feeTextOf(event) : undefined}
        label={draftOf ? t('{title}, draft, only you can see it', { title: event.title }) : undefined}
        selected={!!selectedEventId && event.eventId === selectedEventId}
        raised={issues.length > 0 && warningPopoverId === event.id}
        todo={issues.length > 0 ? renderIssues(event, issues) : undefined}
        onOpen={() => (residency && onOpenResidency ? onOpenResidency(event.seriesId!) : onEventClick(event))}
        facts={
          <>
            {(draftOf ? draftOf === 'quote' : badge === 'QUOTE' && event.quoteStatus) && quoteStands(event.quoteStatus) && <Fact>{quoteStands(event.quoteStatus)}</Fact>}
            {cadence ? (
              <Fact>
                <Repeat className="w-2.5 h-2.5 shrink-0" aria-hidden />
                <span className="min-w-0">{cadence}</span>
              </Fact>
            ) : event.seriesId ? (
              <Fact data-residency-mark className="pointer-events-auto" title={t('Residency')}>
                <Repeat className="w-2.5 h-2.5 shrink-0" aria-hidden />
                <span className="sr-only">{t('Residency')}</span>
              </Fact>
            ) : null}
            {later.length > 0 && <Fact>{t('then {dates}', { dates: later.join(', ') })}</Fact>}
            {live && event.movedNight && (
              <Fact data-testid="date-moved">{event.movedNight.from ? t('Moved from {date}', { date: seriesDayLabel(event.movedNight.from) }) : t('Moved from another day')}</Fact>
            )}
            {live && total > 0 && (badge === 'REHEARSAL' || badge === 'GIG') && event.band_id && (
              <Fact data-testid="date-going">{placesIn(t, { done: event.goingCount ?? 0, total })}</Fact>
            )}
            {event._isPendingSync && (
              <Fact>
                <RefreshCw className="w-2.5 h-2.5 animate-spin motion-reduce:animate-none" aria-hidden /> {t('Sync')}
              </Fact>
            )}
            {event.subOf?.maybe && <Fact>{t('Not sure yet')}</Fact>}
            {(mixed || event.subOf) && event.band_name && event.band_id && <BandFact name={event.band_name} color={bandMarkOf(event)?.color} />}
          </>
        }
      />
    );
  };

  /** "Missing info · 2" on a date: what it is, each opening the editor that fills it in (Dec 20 feedback 91). */
  const renderIssues = (event: EventData, issues: EventIssue[]) => {
    const badge = getPrimaryBadge(event);
    // Its editors are a band gig's or rehearsal's, for that band's admins.
    const canEdit = !!event.band_id && adminOfBand(event.band_id) && (badge === 'GIG' || badge === 'REHEARSAL');
    const open = warningPopoverId === event.id;
    return (
      // Its list opens under the card, whole on the screen wherever the "!" sits.
      <span className="self-start inline-flex pointer-events-auto">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); setWarningPopoverId(open ? null : event.id); }}
          aria-label={`${t('Missing info')}: ${issues.length === 1 ? t('1 detail missing') : t('{count} details missing', { count: issues.length })}`}
          aria-expanded={open}
          className="relative h-7 px-2.5 rounded-full border border-current inline-flex items-center gap-1.5 bw-label-xs whitespace-nowrap cursor-pointer active:opacity-70 after:absolute after:-inset-2 after:content-['']"
        >
          <AlertCircle className="w-3 h-3 shrink-0" aria-hidden />
          {t('Missing info')}{issues.length > 1 ? ` · ${issues.length}` : ''}
        </button>
        <AnimatePresence>
          {open && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: -4 }}
              className="absolute top-[calc(100%-8px)] right-4 bg-popover text-popover-foreground rounded-[16px] p-3 z-50 w-[230px] shadow-lg cursor-pointer"
              data-testid="missing-info"
              ref={keepPopoverInView}
              style={{ scrollMarginTop: 128, scrollMarginBottom: 128 }}
              onClick={(e) => { e.stopPropagation(); setWarningPopoverId(null); onEventClick(event); }}
            >
              <div className="flex items-center justify-between gap-1.5 mb-2 pb-1.5 border-b border-border">
                <span className="bw-label-xs">{t('Missing info')}</span>
                <span className="bw-label-xs text-muted-foreground flex items-center gap-0.5">{t('Edit')} <ArrowUpRight className="w-3 h-3" /></span>
              </div>
              <div className="flex flex-col gap-0.5">
                {issues.map((w, wi) => (
                  // Dec 20 feedback 91: each one opens the event on the field it needs.
                  <button
                    key={wi}
                    type="button"
                    className="flex items-center gap-2 min-h-11 text-left cursor-pointer active:opacity-70"
                    onClick={(e) => {
                      e.stopPropagation();
                      setWarningPopoverId(null);
                      if (canEdit && event.eventId) requestEventEdit(event.eventId, w.card);
                      onEventClick(event);
                    }}
                  >
                    <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-foreground shrink-0" />
                    <span className="bw-body-sm flex-1">{w.label}</span>
                    {canEdit && <ArrowUpRight className="w-3 h-3 shrink-0 text-muted-foreground" aria-hidden />}
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </span>
    );
  };

  // Figma "Calendar Month": pill cells, 4px row gap; 2px in one column, where the next date needs the room.
  // A day is a full 44 px tap target (it was 40, and a 24 px pill before Part U).
  const CELL_H = 44;
  const ROW_GAP = stacked ? 2 : 4;
  // Room around the days for the ring of today / the picked day and for the
  // "2" of a full day: the track clips what goes past it.
  const GRID_CLASS = 'grid grid-cols-7 gap-x-[5px] w-full px-1 py-1.5';
  const DAY_H = namesInDays ? 76 : CELL_H;
  const gridHeight = (rows: number) => rows * DAY_H + (rows - 1) * ROW_GAP + 12;

  const renderMonthGrid = (
    info: ReturnType<typeof getMonthForOffset>,
    isInteractive: boolean
  ) => {
    const { offset, year, month, daysInMonth, firstDayOfWeek, numRows } = info;
    const prevMonthDays = new Date(year, month, 0).getDate();
    const trailing = numRows * 7 - (firstDayOfWeek + daysInMonth);
    const fadedCell = (label: number, key: string) => (
      <div
        key={key}
        aria-hidden="true"
        className={cn('flex bw-label-md bg-foreground/[0.08] text-muted-foreground', namesInDays ? 'rounded-[16px] px-2.5 py-1.5' : 'rounded-full items-center justify-center')}
      >
        {label}
      </div>
    );
    return (
      <div className={GRID_CLASS} style={{ gridTemplateRows: `repeat(${numRows}, ${DAY_H}px)`, rowGap: ROW_GAP }}>
        {Array.from({ length: firstDayOfWeek }).map((_, i) =>
          fadedCell(prevMonthDays - firstDayOfWeek + 1 + i, `prev-${offset}-${i}`)
        )}
        {Array.from({ length: daysInMonth }).map((_, i) => renderDay(year, month, i + 1, isInteractive))}
        {Array.from({ length: trailing }).map((_, i) => fadedCell(i + 1, `next-${offset}-${i}`))}
      </div>
    );
  };

  const nameInDay = (e: EventData) => (e.holdOf && e.title === t('Possible gig – keep the date free') ? t('Possible gig') : e.title);
  /** A day with room for the names of what is on it (the month on a wide pane). */
  const renderNamedDay = (d: {
    year: number; month: number; day: number; isInteractive: boolean; events: EventData[]; isToday: boolean; isSelected: boolean; iAmBusy: boolean; isPastDay: boolean; label: string; pick: () => void;
  }) => {
    const shown = d.events.slice(0, d.events.length > 2 ? 1 : 2);
    return (
      <button
        key={`${d.year}-${d.month}-${d.day}`}
        type="button"
        data-month-day
        disabled={!d.isInteractive}
        aria-current={d.isToday ? 'date' : undefined}
        onClick={d.pick}
        className={cn(
          'rounded-[16px] px-1 py-1.5 flex flex-col items-stretch gap-1 min-w-0 text-left select-none cursor-pointer bg-foreground/[0.08]',
          (d.isSelected || d.isToday) && 'ring-2 ring-foreground ring-offset-1 ring-offset-background',
        )}
      >
        {/* Its name: the whole date and what is on it, then the titles as they show. */}
        <span className="sr-only">{d.label}</span>
        <span aria-hidden className="bw-label-md px-1.5 flex items-center justify-between">
          <span className={cn(d.iAmBusy && 'line-through text-muted-foreground')}>{d.day}</span>
          {/* Its band beside the number: the name under it needs the whole width. */}
          {d.events.length === 1 && bandMarkOf(d.events[0]) && <BandDot color={bandMarkOf(d.events[0])!.color} size={8} />}
        </span>
        {shown.map((e) => {
          const kind = calendarKind(e, d.isPastDay);
          const plain = isAsked(e) || isCancelledGig(e);
          return (
            <span
              key={String(e.id)}
              className={cn('flex items-center gap-1 min-w-0 bw-label-xs', d.events.length === 1 ? 'min-h-5 px-1 py-1 rounded-[12px]' : 'h-5 px-1.5 rounded-full')}
              style={{
                backgroundColor: isAsked(e) ? HOLD_CELL_BG : e.seriesRepeat ? 'transparent' : `var(--accent-${kind})`,
                color: plain && isAsked(e) ? 'var(--fg)' : e.seriesRepeat ? 'var(--fg)' : `var(--accent-${kind}-fg)`,
                ...(e.seriesRepeat ? { boxShadow: isOut(e) ? OUT_RING : `inset 0 0 0 2px var(--accent-${kind})` } : null),
                ...(isAsked(e) || e.draftOf ? { outline: '1.5px dashed currentColor', outlineOffset: -1.5 } : null),
                ...(e.draftOf ? { filter: 'saturate(0.3)' } : null),
                ...(isCancelledGig(e) ? { textDecoration: 'line-through' } : null),
              }}
            >
              {d.events.length > 1 && bandMarkOf(e) && <BandDot color={bandMarkOf(e)!.color} size={7} />}
              {d.events.length > 1 ? (
                <span className="min-w-0 truncate">{nameInDay(e)}</span>
              ) : (
                // Two lines of whole words; a word wider than the day ends in "…", never on the next line.
                <span className="min-w-0 line-clamp-2">
                  {nameInDay(e).split(/\s+/).map((word, i) => (
                    <React.Fragment key={i}>{i > 0 && ' '}<span className="inline-block max-w-full truncate align-top">{word}</span></React.Fragment>
                  ))}
                </span>
              )}
              {/* Struck through, for who hears it (a day with nothing else says it in its name). */}
              {isCancelledGig(e) && d.events.some((x) => !isCancelledGig(x)) && <span className="sr-only">, {t('CANCELED')}</span>}
              {/* Only a gray ring says it to the eye: the day's panel has the words. */}
              {isOut(e) && !d.events.every(isOut) && <span className="sr-only">, {t("You can't make it")}</span>}
            </span>
          );
        })}
        {d.events.length > shown.length && <span className="bw-label-xs px-1 text-muted-foreground">{t('{count} more', { count: d.events.length - shown.length })}</span>}
      </button>
    );
  };

  /** One week, Monday first: the strip the month closes into on a short screen. */
  const renderWeek = (offset: number, isInteractive: boolean) => (
    <div className={GRID_CLASS} style={{ gridTemplateRows: `${CELL_H}px` }}>
      {weekOf(offset).map((d) => renderDay(d.getFullYear(), d.getMonth(), d.getDate(), isInteractive))}
    </div>
  );

  const renderDay = (year: number, month: number, day: number, isInteractive: boolean) => {
          const dateKey = `${year}-${month}-${day}`;
          const dateKeyStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const eventsOnDay = eventDatesMap[dateKey] || [];
          const hasEvents = eventsOnDay.length > 0;
          const multipleEvents = eventsOnDay.length > 1;
          const isToday = year === today.getFullYear() && month === today.getMonth() && day === today.getDate();
          const isSelected = selectedEmptyDate === dateKeyStr
            || (dayOpen.length > 0 && pickedKey === dateKeyStr);
          const isPastDay = dateKeyStr < todayStr;

          let style: React.CSSProperties = { backgroundColor: 'color-mix(in srgb, var(--fg) 8%, transparent)', color: 'var(--fg)' };
          // Real events lead the day; a day with only drafts is desaturated and dashed.
          // A date on hold (178) is neutral: dashed, no event colour.
          const onlyDrafts = hasEvents && eventsOnDay.every((e) => !!e.draftOf);
          const onlyHolds = hasEvents && eventsOnDay.every(isAsked);
          const onlyRepeats = hasEvents && eventsOnDay.every((e) => !!e.seriesRepeat);
          const onlyOut = hasEvents && eventsOnDay.every(isOut);
          const onlyCancelled = hasEvents && eventsOnDay.every((e) => isCancelledGig(e));
          // Several bands: the bands playing that day, each once, in the order of the day.
          const dayBands = [...new Map(eventsOnDay.map((e) => [e.band_id, bandMarkOf(e)] as const)).values()].filter(
            (m): m is NonNullable<typeof m> => !!m,
          );
          const cellColor = (e: EventData) => (isAsked(e) || isOut(e) ? HOLD_CELL_BG : `var(--accent-${calendarKind(e, isPastDay)})`);
          if (onlyHolds) {
            style = { backgroundColor: HOLD_CELL_BG, color: 'var(--fg)', outline: '1.5px dashed currentColor', outlineOffset: -3 };
          } else if (hasEvents) {
            const primary = eventsOnDay.find((e) => !e.draftOf && !isAsked(e) && !isCancelledGig(e) && !isOut(e)) || eventsOnDay.find((e) => !e.draftOf && !isAsked(e) && !isCancelledGig(e)) || eventsOnDay.find((e) => !e.draftOf && !isAsked(e)) || eventsOnDay.find((e) => !isAsked(e)) || eventsOnDay[0];
            const k = calendarKind(primary, isPastDay);
            style = { backgroundColor: `var(--accent-${k})`, color: `var(--accent-${k}-fg)` };
            if (multipleEvents) {
              const ordered = [primary, ...eventsOnDay.filter((e) => e !== primary)];
              const colors = [...new Set(ordered.map(cellColor))];
              if (colors.length > 1) style = { ...style, background: `linear-gradient(135deg, ${colors[0]} 50%, ${colors[1]} 50%)` };
            }
            if (onlyDrafts) {
              style = { ...style, filter: 'saturate(0.3)', outline: '1.5px dashed currentColor', outlineOffset: -3 };
            }
            if (onlyRepeats) {
              style = { backgroundColor: 'transparent', color: 'var(--fg)', boxShadow: onlyOut ? OUT_RING : `inset 0 0 0 2px var(--accent-${k})` };
            }
            // Nothing left on that day but what was cancelled: struck through.
            if (onlyCancelled) style = { ...style, textDecoration: 'line-through' };
          } else if (isToday) {
            style = { backgroundColor: 'var(--surface-inverse)', color: 'var(--surface-inverse-fg)' };
          }
          // A day you marked busy (L2): crossed out, still tappable to free it.
          // With dates on it, its number is crossed out and they keep their color (walk C7).
          const iAmBusy = myBusyDays.has(dateKeyStr);
          if (iAmBusy && hasEvents) style = { ...style, textDecoration: 'line-through', textDecorationThickness: 2 };
          if (iAmBusy && !hasEvents) {
            style = { ...style, backgroundColor: 'transparent', color: 'var(--muted-fg)', textDecoration: 'line-through' };
            // The outline is a box-shadow, like the selection ring: selected, the ring shows instead.
            if (!isSelected) style.boxShadow = 'inset 0 0 0 1.5px var(--border)';
          }

          const label = `${dateName(new Date(year, month, day), { weekday: 'long', month: 'long', day: 'numeric' })}${hasEvents ? `, ${eventsOnDay.length > 1 ? t('{count} events', { count: eventsOnDay.length }) : t('{count} event', { count: eventsOnDay.length })}` : ''}${onlyDrafts ? `, ${t('draft')}` : ''}${eventsOnDay.some((e) => isAsked(e) && calendarKind(e) === 'gig') ? `, ${t('Possible gig')}` : ''}${onlyRepeats ? `, ${t('repeat')}` : ''}${onlyOut ? `, ${t("You can't make it")}` : ''}${onlyCancelled ? `, ${t('CANCELED')}` : ''}${iAmBusy ? `, ${t("you're busy")}` : ''}${dayBands.length > 0 ? `, ${dayBands.map((b) => b.name).join(', ')}` : ''}${isToday ? `, ${t('today')}` : ''}`;
          const pick = () => {
            if (!isInteractive) return;
            const whole = wholeDay(dateKey);
            if (whole.length > 0) {
              // Dec 20 feedback 82: the day opens, its events on top and
              // what can be added under them (one event too).
              setSelectedEmptyDate(null);
              openDayPicker(whole);
            } else {
              setDayPickerEvents(null);
              setSelectedEmptyDate(isSelected ? null : dateKeyStr);
            }
          };
          if (namesInDays) return renderNamedDay({ year, month, day, isInteractive, events: eventsOnDay, isToday, isSelected, iAmBusy, isPastDay, label, pick });

          return (
            <button
              key={`${year}-${month}-${day}`}
              type="button"
              disabled={!isInteractive}
              aria-label={label}
              aria-current={isToday ? 'date' : undefined}
              onClick={pick}
              className={cn(
                'rounded-full flex items-center justify-center relative select-none cursor-pointer transition-transform bw-label-md',
                isInteractive && 'active:scale-95',
                isSelected && 'ring-2 ring-foreground ring-offset-2 ring-offset-background',
                isToday && hasEvents && 'ring-2 ring-foreground ring-offset-1 ring-offset-background'
              )}
              style={style}
            >
              {day}
              {onlyRepeats && (
                <Repeat data-repeat-mark className="absolute top-[3px] right-[3px] w-2 h-2 pointer-events-none" aria-hidden="true" />
              )}
              {dayBands.length > 0 && (
                <span className="absolute bottom-[3px] inset-x-0 flex justify-center gap-[2px] pointer-events-none">
                  {dayBands.slice(0, 3).map((b) => (
                    <BandDot key={b.color.key + b.name} color={b.color} size={7} />
                  ))}
                </span>
              )}
              {multipleEvents && (
                <span className="absolute -top-1.5 -right-1 min-w-[14px] h-[14px] px-0.5 bg-surface-inverse text-surface-inverse-foreground bw-label-xs leading-none rounded-full flex items-center justify-center">
                  {eventsOnDay.length}
                </span>
              )}
            </button>
          );
  };

  // What the calendar shows: by type and, in 2+ bands, by band. The Laptop
  // pose Planner covers the page, so it shows the same two on its Deck.
  const typeNow = visibleFilters.find((f) => eventFilter === f || `${eventFilter}`.toUpperCase() === f || `${eventFilter}S` === f) ?? 'ALL';
  const typeName = (f: string): string =>
    f === 'ALL' ? t('All types') : f === 'GIGS' ? t('Gigs') : f === 'REHEARSALS' ? t('Rehearsals') : f === 'QUOTES' ? t('Possible gigs') : t('Drafts');
  const filters = (
    <div className="flex flex-wrap items-center gap-2 max-w-full" data-testid="calendar-filters">
      {bandFilterOptions.length > 0 && (
        <FilterMenu
          label={t('Filter by band')}
          value={selectedBandPill}
          active={selectedBandPill !== ALL_BANDS && selectedBandPill !== 'all'}
          choices={bandFilterOptions.map((o) => ({
            id: o.id,
            label: o.id === ALL_BANDS ? t('All bands') : o.id === PERSONAL ? t('Personal') : o.name,
            icon: bandMarks[o.id] ? <BandDot color={bandMarks[o.id].color} /> : undefined,
          }))}
          onPick={onBandPillClick}
        />
      )}
      <FilterMenu
        label={t('Filter by type')}
        value={typeNow}
        active={typeNow !== 'ALL'}
        count={loadFailed && nothingRead ? undefined : allEvents.length}
        choices={visibleFilters.map((f) => ({ id: f, label: typeName(f) }))}
        onPick={setEventFilter}
      />
    </div>
  );

  // Polls and proposals: a row each, with its one next step (its sheet has the rest).
  const [allPolls, setAllPolls] = useState(false);
  const shownPolls = allPolls ? activePolls : activePolls.slice(0, 2);
  const pollRows = activePolls.length > 0 ? (
    <section aria-label={t('Rehearsal scheduling ({count})', { count: activePolls.length })} className="flex flex-col gap-1">
      <ul className="rounded-[24px] bg-card text-card-foreground overflow-hidden divide-y divide-border">
        {shownPolls.map((poll) => (
          <PollRow
            key={poll.id}
            poll={poll}
            currentUserId={currentUserId || ''}
            // Case 217: my role in the poll's band, not the active one's.
            isAdmin={poll.band_id ? adminOfBand(poll.band_id) : !!isAdmin}
            onOpen={(p) => onOpenPoll?.(p)}
            onBuild={onConvertProposal}
          />
        ))}
      </ul>
      {activePolls.length > shownPolls.length && (
        <button type="button" onClick={() => setAllPolls(true)} className="self-start min-h-11 -mb-3 px-1 bw-label-sm text-muted-foreground underline-offset-4 hover:underline cursor-pointer">
          {t('{count} more', { count: activePolls.length - shownPolls.length })}
        </button>
      )}
    </section>
  ) : null;

  const holdInMonth = Array.from({ length: currMonthInfo.daysInMonth }, (_, i) => eventDatesMap[`${currMonthInfo.year}-${currMonthInfo.month}-${i + 1}`]).some(
    (day) => day?.some(isAsked),
  );
  const legend = (
          <div className="flex items-center gap-4 flex-wrap" data-testid="calendar-key">
            {(adminOfShown ? (['gig', 'rehearsal', 'quote', 'personal'] as const) : (['gig', 'rehearsal', 'personal'] as const)).map((k) => (
              <span key={k} className="flex items-center gap-2">
                <EventMark kind={k} size={20} />
                <span className="bw-label-sm text-muted-foreground">{k === 'gig' ? t('gig') : k === 'rehearsal' ? t('rehearsal') : k === 'quote' ? t('quote') : t('personal')}</span>
              </span>
            ))}
            {/* Drafts: their type's colour, desaturated and dashed (admins only). */}
            {adminOfShown && filteredAllEvents.some((e) => !!e.draftOf) && (
              <span className="flex items-center gap-2">
                <span
                  className="w-5 h-5 rounded-[6px] bg-[var(--accent-gig)] [filter:saturate(0.3)] outline-[1.5px] outline-dashed outline-offset-[-3px] outline-[var(--accent-gig-fg)]"
                  aria-hidden="true"
                />
                <span className="bw-label-sm text-muted-foreground">{t('draft · only you')}</span>
              </span>
            )}
            {/* A possible gig: a date on hold, dashed and without a type's colour (178). */}
            {holdInMonth && (
              <span className="flex items-center gap-2" data-testid="legend-hold">
                <span
                  className="w-5 h-5 rounded-full outline-[1.5px] outline-dashed outline-offset-[-3px] outline-foreground"
                  style={{ backgroundColor: HOLD_CELL_BG }}
                  aria-hidden="true"
                />
                <span className="bw-label-sm text-muted-foreground">{t('Possible gig')}</span>
              </span>
            )}
            {/* Repeats of a series: outlined with the Repeat icon (owner request Dec 15). */}
            {filteredAllEvents.some((e) => isSeries(e)) && (
              <span className="flex items-center gap-2" data-testid="legend-repeat">
                <span className="relative w-5 h-5 rounded-full shadow-[inset_0_0_0_2px_var(--accent-rehearsal)] flex items-center justify-center" aria-hidden="true">
                  <Repeat className="w-2.5 h-2.5" />
                </span>
                <span className="bw-label-sm text-muted-foreground">{t('repeat')}</span>
              </span>
            )}
            {/* Days you marked busy (L2). */}
            {myBusyDays.size > 0 && (
              <span className="flex items-center gap-2" data-testid="legend-busy">
                <span
                  className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] text-muted-foreground line-through shadow-[inset_0_0_0_1.5px_var(--border)]"
                  aria-hidden="true"
                >
                  7
                </span>
                <span className="bw-label-sm text-muted-foreground">{t("you're busy")}</span>
              </span>
            )}
          </div>
  );

  // On a short screen the month opens and closes here; who's free is about these days too.
  const dayTools = (
    <div className={cn('flex flex-wrap items-center gap-2', short || snug ? 'justify-end ml-auto' : 'justify-between pt-1')}>
        {short && <PillButton
          variant="outline"
          size="sm"
          fullWidth={false}
          aria-expanded={monthOpen}
          aria-controls="bw-calendar-days"
          data-testid="toggle-month"
          icon={monthOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          onClick={toggleMonth}
        >
          {monthOpen ? t('One week') : t('Full month')}
        </PillButton>}
        {whoBand && whoMembers.length >= 2 && (
          <PillButton variant="outline" size="sm" fullWidth={false} icon={<Users className="w-4 h-4 max-[340px]:hidden" />} onClick={() => openWho(pickedDay && pickedDay >= todayStr ? pickedDay : todayStr)} data-testid="open-who-is-free">
            {t("Who's free")}
          </PillButton>
        )}
    </div>
  );

  /* Which days (a week or the month), the way between the two, who's free, and the picked day. */
  const monthBlock = (
          <div className="flex flex-col gap-2">
            {/* Which week or month, and back to today */}
            <div data-month-row className={cn('flex items-center justify-between gap-3', (short || (snug && offsetNow !== 0)) && 'flex-wrap')}>
              <div className="flex items-center gap-2 min-w-0">
                <IconButton label={monthOpen ? t('Previous month') : `${t('Previous week')}, ${weekDates(offsetNow - 1)}`} size="sm" icon={<ArrowLeft />} onClick={() => turnTo(offsetNow - 1)} />
                <IconButton label={monthOpen ? t('Next month') : `${t('Next week')}, ${weekDates(offsetNow + 1)}`} size="sm" icon={<ArrowRight />} onClick={() => turnTo(offsetNow + 1)} />
                {/* Sharing its line with the button: with no room for both, month and year go one over the other. */}
                <h2 data-month-name className={cn('bw-h3', snug ? '!leading-none' : 'truncate')} aria-live="polite">
                  {periodName}
                </h2>
              </div>
              {offsetNow !== 0 && (
                <Selector size="sm" selected={false} action onClick={jumpToToday}>
                  {t('Today')}
                </Selector>
              )}
              {(short || snug) && dayTools}
            </div>

            {/* Day Labels & Lateral Swipable Grid */}
            <div className="flex flex-col gap-2">
              {/* Day Labels (M T W T F S S) */}
              <div className="rounded-full flex h-5 items-center bg-foreground/[0.08]">
                {weekdayInitials().map((d, i) => (
                  <div key={i} className="flex-1 text-center">
                    <span className="bw-label-xs text-muted-foreground">{d}</span>
                  </div>
                ))}
              </div>

              {/* Continuous Lateral Scrolling 3-Month Carousel (Physical 1:1 Peeking Track) */}
              <div className="-mx-1 -my-1.5" id="bw-calendar-days">
                <MonthCarousel
                  ref={carouselRef}
                  offset={offsetNow}
                  onOffsetChange={setOffsetNow}
                  height={gridHeight(monthOpen ? currMonthInfo.numRows : 1)}
                  renderMonth={(offset, active) =>
                    monthOpen
                      ? renderMonthGrid(offset === monthOffset ? currMonthInfo : offset < monthOffset ? prevMonthInfo : nextMonthInfo, active)
                      : renderWeek(offset, active)
                  }
                />
              </div>

              {!short && !snug && dayTools}

              {/* What the colors of the days mean: with the whole month in view. */}
              {!stacked && monthOpen && legend}

              {/* Day with several events: pick one */}
              <AnimatePresence>
                {pickedKey && dayOpen.length > 0 && (
                  <motion.div
                    key="day-picker"
                    initial={{ opacity: 0, y: -8, height: 0 }}
                    animate={{ opacity: 1, y: 0, height: 'auto' }}
                    exit={{ opacity: 0, y: -8, height: 0 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                    className="overflow-hidden"
                  >
                    {(() => {
                      const key = pickedKey;
                      const [yy, mm, dd] = key.split('-').map(Number);
                      const sel = new Date(yy, (mm || 1) - 1, dd || 1);
                      return (
                        <div ref={dayPanelRef} data-testid="day-picker" className="mt-4 rounded-[24px] bg-card text-card-foreground p-5 flex flex-col gap-4">
                          <DayHead day={sel} close={t('Close day')} onClose={() => setDayPickerEvents(null)}>{dayOpen.length === 1 ? t('{count} event', { count: 1 }) : t('{count} events', { count: dayOpen.length })}{key >= todayStr && myBusyDays.has(key) ? ` · ${t("You're busy")}` : ''}</DayHead>
                          <div className="flex flex-col gap-2">
                            {dayOpen.map((ev) => {
                              const kind = calendarKind(ev, key < todayStr);
                              return (
                                <button
                                  key={String(ev.id)}
                                  type="button"
                                  onClick={() => onEventClick(ev)}
                                  className="w-full flex items-center gap-3 rounded-[16px] bg-foreground/[0.06] p-3 text-left cursor-pointer active:scale-[0.99] transition-transform"
                                >
                                  <span className={isAsked(ev) || isOut(ev) ? 'saturate-0 opacity-70' : undefined}>
                                    <EventMark kind={kind} size={24} />
                                  </span>
                                  <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                                    {bandMarkOf(ev) && (
                                      <span className="flex items-center gap-1.5 bw-label-xs min-w-0">
                                        <BandDot color={bandMarkOf(ev)!.color} />
                                        <span className="min-w-0 [overflow-wrap:break-word]">{bandMarkOf(ev)!.name}</span>
                                      </span>
                                    )}
                                    {/* Whole, on as many lines as it takes (the closed Duo cut "Hudson Valley Weddi…"). */}
                                    <span className={cn(ROW_TITLE, '[overflow-wrap:break-word]')}>{ev.title}</span>
                                    <MetaLine
                                      wholeWords
                                      className="bw-body-sm text-muted-foreground"
                                      text={[isCancelledGig(ev) ? t('CANCELED') : isOut(ev) ? t("You can't make it") : null, ev.time ? clockRange(ev.time, ev.endTime || '') : t('Time TBD'), ev.location && ev.location !== 'TBD' ? ev.location : null].filter(Boolean).join(' · ')}
                                    />
                                  </span>
                                  <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
                                </button>
                              );
                            })}
                          </div>
                          {declinedOn(key)}
                          {dayActions(key, true, () => setDayPickerEvents(null))}
                        </div>
                      );
                    })()}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Floating Context Pill: Two-Tier Layout (Date/Status + 3 Action Chips) */}
              <AnimatePresence>
                {selectedEmptyDate && (
                  <motion.div
                    initial={{ opacity: 0, y: -8, height: 0 }}
                    animate={{ opacity: 1, y: 0, height: 'auto' }}
                    exit={{ opacity: 0, y: -8, height: 0 }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                    className="overflow-hidden"
                  >
                    {(() => {
                      const [yy, mm, dd] = selectedEmptyDate.split('-').map(Number);
                      const sel = new Date(yy, mm - 1, dd);
                      return (
                        <div ref={freeDayPanelRef} className="mt-4 rounded-[24px] bg-card text-card-foreground p-5 flex flex-col gap-4">
                          <DayHead day={sel} close={t('Dismiss date selection')} onClose={() => setSelectedEmptyDate(null)}>
                            {myBusyDays.has(selectedEmptyDate)
                              ? t("You're busy")
                              : dayFree
                                ? t('{free} of {total} free', { free: dayFree.free, total: dayFree.total })
                                : t('Free day')}
                          </DayHead>
                          {declinedOn(selectedEmptyDate)}
                          {dayActions(selectedEmptyDate, false, () => setSelectedEmptyDate(null))}
                        </div>
                      );
                    })()}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
  );

  const polls = !(laptopPose && !searchOpen) && pollRows;
  // With no date coming there is nothing to put first: they stay over "Upcoming".
  // A phone on its side has two columns and no height: the poll would push the next date under the bar.
  const dateFirst = stacked || low;
  const pollsAfterNext = dateFirst && !!polls && listedUpcoming.length > 0 && !(loading && nothingRead);

  return (
    <motion.div
      key="events"
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -15 }}
      transition={{ duration: 0.25, ease: "easeInOut" }}
      ref={setPage}
      className={cn('flex flex-col gap-4 relative z-10 min-h-[50vh]', short && '-mt-3', snug && 'gap-2')}
    >
      {/* Dec 20 feedback 87: nothing read at all, said first, in view (not under the month). */}
      {loadFailed && nothingRead && !loading && (
        <LoadFailed message={t('Couldn’t load your calendar')} onRetry={onRetryLoad} />
      )}

          <div data-calendar-columns={columns || undefined} className={columns ? 'grid grid-cols-2 items-start gap-6' : 'contents'}>
          {/* Beside the dates it stays in view while they scroll, under the page's title. */}
          {monthPane ? monthPane.host && createPortal(monthBlock, monthPane.host) : (
            <div className={columns ? 'bw-calendar-month scrollbar-hide -mx-1 px-1 pb-1' : undefined}>
              {monthBlock}
            </div>
          )}

          <div className="flex flex-col gap-4 min-w-0">
          {/* ═══ OPEN POLLS & PROPOSALS ═══ */}
          {!pollsAfterNext && polls}

          {/* ═══ UPCOMING: every coming date, soonest first ═══ */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <h2 className="bw-h2 max-w-full break-words">{t('Upcoming')}</h2>
            {filters}
          </div>

          <div data-testid="upcoming-list" className={cn('flex flex-col gap-2', snug ? '-mt-3' : '-mt-2')}>
            {/* A failed read with a copy on screen says how old it is (303). */}
            {loadFailed && !nothingRead && <StaleCopyNote savedAt={staleSince} onRetry={onRetryLoad} />}
            {loading && nothingRead ? (
              <EventsSkeleton />
            ) : loadFailed && nothingRead && upcomingEvents.length === 0 ? (
              // Said once, at the top of the page; never "Nothing scheduled" here.
              null
            ) : listedUpcoming.length > 0 ? (
              listedUpcoming.map((event, i) => {
                // A new month (or no date yet) is named once, above its first date.
                const month = (e: EventData) => normalizeDateStr(e.date)?.slice(0, 7) ?? '';
                const key = month(event);
                const named = key !== (i === 0 ? todayStr.slice(0, 7) : month(listedUpcoming[i - 1])) && !(i === 0 && key && key < todayStr.slice(0, 7));
                return (
                  <React.Fragment key={event.id}>
                    {named && (
                      <h3 className={cn('bw-label-md text-muted-foreground', !(dateFirst && i === 0) && 'pt-3 pb-1', snug && i === 0 && '-mb-1')}>
                        {key ? parseLocalDate(`${key}-01`).toLocaleDateString(intlLocale(), showsYear(parseLocalDate(`${key}-01`)) ? { month: 'long', year: 'numeric' } : { month: 'long' }) : t('No date yet')}
                      </h3>
                    )}
                    {tight && i === 0 ? <div className={named ? '[&_h3]:truncate' : '[&_h3]:line-clamp-2'}>{renderUpcoming(event)}</div> : renderUpcoming(event)}
                    {pollsAfterNext && i === 0 && <div className="py-2">{polls}</div>}
                  </React.Fragment>
                );
              })
            ) : (
              // Figma "Calendar / Empty": "Nothing scheduled" hero with quick-create actions.
              <EmptyState
                title={onlyMine && (eventFilter === 'All' || eventFilter === 'ALL') ? t('No dates with you yet') : t('Nothing scheduled')}
                actions={[
                  ...(eventFilter !== 'All' && eventFilter !== 'ALL' ? [{ label: t('Show All Events'), onClick: () => setEventFilter('ALL') }] : []),
                  ...(canCreate && onCreateEvent
                    ? ([['gig', t('Gig')], ['rehearsal', t('Rehearsal')], ['quote', t('Quote')]] as const).map(([kind, label]) => ({ label, icon: <Plus className="w-3.5 h-3.5" />, onClick: () => onCreateEvent(kind) }))
                    : []),
                  ...(!isAdmin && onProposeRehearsal ? [{ label: t('Propose rehearsal'), icon: <Plus className="w-3.5 h-3.5" />, onClick: () => onProposeRehearsal() }] : []),
                ]}
              >
                {eventFilter !== 'All' && eventFilter !== 'ALL'
                  ? eyebrowLabel === 'GIGS' ? t('No upcoming gigs.')
                    : eyebrowLabel === 'REHEARSALS' ? t('No upcoming rehearsals.')
                    : eyebrowLabel === 'QUOTES' ? t('No upcoming quotes.')
                    : eyebrowLabel === 'DRAFTS' ? t('No upcoming drafts.')
                    : t('No upcoming schedule.')
                  : onlyMine
                  ? t('An admin adds you to each lineup. You’ll get a notification when they do.')
                  : isAdmin
                  ? t('Add your next gig or rehearsal.')
                  : t('New gigs and rehearsals will show up here.')}
              </EmptyState>
            )}
          </div>

          {stacked && monthOpen && legend}

          {/* ═══ PAST EVENTS: count + archive link (Figma) ═══ */}
          {pastCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span className="bw-body-md text-muted-foreground">
                {pastCount === 1 ? t('{count} past event', { count: pastCount }) : t('{count} past events', { count: pastCount })}
              </span>
              {onOpenPastEvents && (
                <button
                  type="button"
                  onClick={onOpenPastEvents}
                  className="min-h-11 flex items-center gap-2 bw-button-sm text-foreground cursor-pointer"
                >
                  <History className="w-3.5 h-3.5" />
                  {/* Figma "Calendar": link to the past-events archive. */}
                  {t('Past events archive')}
                </button>
              )}
            </div>
          )}

          </div>
          </div>

      {/* ═══ SEARCH EVENTS (Figma "Calendar / Search") ═══ */}
      {/* No exit animation: closing also empties the query, so the screen's
          content changed while it left, and on a slow device the exit did not
          finish; the search stayed over the Account hub (A7, live-pack-consent
          on Android CI). Closed means gone at once; it still fades in. */}
      {typeof document !== 'undefined' && createPortal(
        <>
          {searchOpen && (() => {
            const q = eventSearch.trim();
            const upcoming = autocompleteResults.upcomingMatches as EventData[];
            const past = autocompleteResults.pastMatches as EventData[];
            const all = [...upcoming, ...past];
            const isPastEv = (e: EventData) => past.includes(e);
            const tabs = (isAdmin || bands.some((b) => adminOfBand(b.id))
              ? (['ALL', 'GIGS', 'REHEARSALS', 'QUOTES', 'PAST'] as const)
              : (['ALL', 'GIGS', 'REHEARSALS', 'PAST'] as const));
            const inTab = (e: EventData, tab: typeof searchTab) => {
              if (tab === 'ALL') return true;
              if (tab === 'PAST') return isPastEv(e);
              if (isPastEv(e)) return false;
              const badge = getPrimaryBadge(e);
              if (tab === 'GIGS') return badge === 'GIG' || badge === 'CANCELLED';
              if (tab === 'REHEARSALS') return badge === 'REHEARSAL';
              return badge === 'QUOTE';
            };
            const results = all.filter((e) => inTab(e, searchTab));
            /** The events themselves aren't here (yet): nothing can be said not to be among them. */
            const unread = nothingRead && (loading || loadFailed);
            return (
              <motion.div
                key="event-search"
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ type: 'tween', duration: 0.22, ease: 'easeOut' }}
                role="dialog"
                aria-modal="true"
                aria-label={t('Search events')}
                // iPhone Duo open: search stays on the leading page, the event
                // you pick opens on the trailing page (Figma "Calendar search").
                // Under the tab bar (z-80, like the other hub screens): you can
                // still switch tab or create from here. Back closes the search.
                className="bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col"
                style={{ paddingTop: 'var(--safe-top)' }}
              >
                {/* Top Bar (on iPhone Duo the Back sits in the rail, tabs stay) */}
                <div className="h-14 shrink-0 px-4 flex items-center gap-3 bw-status-clear">
                  <NavBackButton label={t('Close search')} size="sm" onClick={closeSearch} keepTabs />
                  <BarTitle>{t('Search events')}</BarTitle>
                </div>

                <div
                  // It scrolls: a long list must not squeeze the field and the filters over it.
                  className="flex-1 overflow-y-auto px-4 pt-2 flex flex-col gap-4 *:shrink-0 bw-status-clear"
                  style={{ paddingBottom: railOwnsChrome ? 'calc(var(--safe-bottom) + 48px)' : 'calc(var(--safe-bottom) + 112px)' }}
                >
                  {/* The field stays in the screen on every device: it's the screen's purpose. */}
                  <SearchField
                    inline
                    inputRef={searchInputRef}
                    value={eventSearch}
                    onChange={setEventSearch}
                    label={t('Search events')}
                    placeholder={t('Search title, venue, city, client…')}
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        closeSearch();
                      }
                      if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
                    }}
                  />

                  <FilterRow
                    label={t('Event type')}
                    choices={tabs.map((tab) => ({ key: tab, label: filterLabel(tab), count: searchTab === tab && q && !unread ? all.filter((e) => inTab(e, tab)).length : undefined }))}
                    value={searchTab}
                    onPick={setSearchTab}
                  />

                  {q ? (
                    <>
                      {loadFailed && !nothingRead && <StaleCopyNote savedAt={staleSince} onRetry={onRetryLoad} />}
                      {results.length > 0 && <p className="bw-label-sm text-muted-foreground">
                        {results.length === 1 ? t('{count} result for “{query}”', { count: results.length, query: q }) : t('{count} results for “{query}”', { count: results.length, query: q })}
                      </p>}
                      <ul className="flex flex-col gap-4">
                        {results.map((ev) => {
                          const evPast = isPastEv(ev);
                          const kind = calendarKind(ev, evPast);
                          const saidNo = autocompleteResults.saidNo.has(ev);
                          const norm = normalizeDateStr(ev.date);
                          const d = norm ? parseLocalDate(norm) : null;
                          const valid = d && !isNaN(d.getTime());
                          const badge = getPrimaryBadge(ev);
                          const typeWord = badge === 'GIG' && !ev.band_id ? t('Personal') : badge === 'GIG' ? t('Gig') : badge === 'REHEARSAL' ? t('Rehearsal') : badge === 'QUOTE' ? t('Possible gig') : badge === 'CANCELLED' ? t('CANCELED') : t('Draft');
                          const sub = badge === 'QUOTE' ? ev.quoteStatus && quoteStands(ev.quoteStatus) : evPast && badge === 'GIG' && ev.paymentStatus && ev.paymentStatus !== 'tbd' ? (paidInFull(paidOf(ev)) ? t('Paid') : ev.paymentStatus === 'paid' ? t('Part paid') : ev.depositPaid ? t('Deposit received') : feeNumOf(ev) > 0 ? t('Not paid yet') : undefined) : undefined;
                          const over = [evPast && badge !== 'CANCELLED' ? t('Past') : typeWord, sub ? String(sub) : null, saidNo ? t("You can't make it") : null].filter(Boolean).join(' · ');
                          const meta = [ev.location?.split(',')[0] || ev.clientName, ev.time ? formatEventTime(ev.time) : null].filter(Boolean).join(' · ');
                          const value = feeTextOf(ev);
                          // An amount goes under words with no room; the arrow alone stays beside them.
                          const words = (
                            <>
                            <span className="flex items-center gap-1.5 min-w-0 bw-label-xs">
                              {bandMarkOf(ev) && <BandDot color={bandMarkOf(ev)!.color} />}
                              <MetaLine wholeWords className="text-muted-foreground" text={bandMarkOf(ev) ? `${bandMarkOf(ev)!.name} · ${over}` : over} />
                            </span>
                            <span data-name="" className="bw-h3 [overflow-wrap:break-word]">{ev.title}</span>
                            {meta && <MetaLine wholeWords className="bw-body-sm text-muted-foreground" text={meta} />}
                            </>
                          );
                          return (
                            <li key={String(ev.id || ev.eventId)}>
                              <button
                                type="button"
                                // Opens on the first tap even with the keyboard up.
                                {...keyboardSafeTap(() => {
                                  pickedFromSearchRef.current = true;
                                  onEventClick(ev);
                                })}
                                aria-current={selectedEventId && ev.eventId === selectedEventId ? 'true' : undefined}
                                className={cn(
                                  'w-full flex flex-wrap items-center gap-x-4 gap-y-1 p-3 rounded-[24px] bg-card text-left active:scale-[0.99] transition-transform cursor-pointer',
                                  selectedEventId && ev.eventId === selectedEventId && 'outline outline-2 outline-foreground outline-offset-2',
                                )}
                              >
                                <span
                                  data-date-col
                                  className="w-[52px] h-14 rounded-full flex flex-col items-center justify-center shrink-0"
                                  style={saidNo ? { backgroundColor: 'var(--muted)' } : { backgroundColor: `var(--accent-${kind})`, color: `var(--accent-${kind}-fg)` }}
                                >
                                  <span className="bw-num">{valid ? String(d!.getDate()).padStart(2, '0') : '–'}</span>
                                  <span className="bw-label-xs">{valid ? dateName(d!, { month: 'short' }) : t('TBD')}</span>
                                </span>
                                {value ? <WordsBeside as="span" lead={68} className="flex flex-col gap-1">{words}</WordsBeside> : <span className="flex-1 min-w-0 flex flex-col gap-1">{words}</span>}
                                {value ? (
                                  <span className={value.quiet ? 'bw-label-sm shrink-0 ml-auto text-muted-foreground' : 'bw-label-md shrink-0 ml-auto'}>{value.text}</span>
                                ) : (
                                  <ChevronRight className="w-[18px] h-[18px] text-muted-foreground shrink-0" aria-hidden />
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </>
                  ) : (
                    <p className="bw-body-sm text-muted-foreground">{t('Search by title, venue, city, client or notes.')}</p>
                  )}
                  <StartColumn
                    testId="search-start"
                    title={t('Find an event')}
                    // Not while there is nothing to open: the list says so, or the failed read below.
                    line={(q && results.length === 0) || (unread && loadFailed && !results.length) ? undefined : t('Your result opens here.')}
                    children={unread && loadFailed && !loading && !results.length ? <LoadFailed message={t('Couldn’t load your calendar')} onRetry={onRetryLoad} /> : undefined}
                  />
                  <SaidBeside.Provider value={side && unread && loadFailed && !results.length ? [t('Couldn’t load your calendar')] : []}>
                  <NoMatch
                    read={!unread}
                    when={!!q && results.length === 0}
                    query={q}
                    onClear={() => setEventSearch('')}
                    filter={searchTab === 'ALL' ? null : { name: filterLabel(searchTab), onClear: () => setSearchTab('ALL') }}
                  />
                  {/* Beside what is found among the dates read apart (holds, sub gigs) too. */}
                  {!!q && unread && (loadFailed && !loading ? <LoadFailed message={t('Couldn’t load your calendar')} onRetry={onRetryLoad} /> : <EventsSkeleton />)}
                  </SaidBeside.Provider>
                  {/* Its end scrolls clear of the mini player (gate 3, N4: in a phone held sideways the only result lay under it). */}
                  <div className="bw-end-spacer shrink-0 pointer-events-none" style={{ height: 0 }} aria-hidden="true" />
                </div>
              </motion.div>
            );
          })()}
        </>,
        document.body,
      )}

      {!searchOpen && (
        <PlannerMode
          events={plannerEvents}
          polls={pollRows}
          dayExtra={(date) => declinedOn(date)}
          isAdmin={plannerShowsFees}
          selectedDate={plannerDate}
          onSelectDate={selectPlannerDate}
          onOpenEvent={(id) => {
            const ev = plannerSource.get(id);
            if (ev) onEventClick(ev);
          }}
          onAddGig={canCreate && onCreateEvent ? (date) => onCreateEvent('gig', date) : undefined}
          onAddRehearsal={canCreate && onCreateEvent ? (date) => onCreateEvent('rehearsal', date) : undefined}
          unloaded={loadFailed && nothingRead ? <LoadFailed compact message={t('Couldn’t load your calendar')} onRetry={onRetryLoad} /> : undefined}
          notice={loadFailed && !nothingRead ? <StaleCopyNote savedAt={staleSince} onRetry={onRetryLoad} className="bg-muted" /> : undefined}
          // The day panel's actions, in this pose too (Dec 20 feedback 82, 83, 110).
          onAddPersonalGig={canCreate && onCreateEvent ? undefined : onAddPersonalGig}
          onProposeRehearsal={canCreate && onCreateEvent ? undefined : onProposeRehearsal}
          isBusy={(date) => myBusyDays.has(date)}
          onToggleBusy={currentUserId ? (date) => void onToggleBusy(date) : undefined}
          onAway={currentUserId ? onAway : undefined}
          filters={filters}
          // The page's "Who's free" sits under the Planner in this pose (109).
          onWhoIsFree={whoBand && whoMembers.length >= 2 ? openWho : undefined}
          footer={
            pastCount > 0 && onOpenPastEvents ? (
              // The page's archive link sits under the Planner in this pose.
              <button
                type="button"
                onClick={onOpenPastEvents}
                className="min-h-11 flex flex-wrap items-center justify-between gap-3 bw-body-md text-muted-foreground cursor-pointer"
              >
                <span>{pastCount === 1 ? t('{count} past event', { count: pastCount }) : t('{count} past events', { count: pastCount })}</span>
                <span className="flex items-center gap-2 bw-button-sm text-foreground">
                  <History className="w-3.5 h-3.5" />
                  {t('Past events archive')}
                </span>
              </button>
            ) : undefined
          }
        />
      )}

      {whoBand && whoMembers.length >= 2 && (
        <WhoIsFreeSheet
          open={whoOpen}
          onClose={() => setWhoOpen(false)}
          bandId={whoBand.id}
          bandName={whoBand.name}
          members={whoMembers}
          events={whoEvents}
          startDay={whoStart}
          today={todayStr}
          currentUserId={currentUserId}
          bandChoices={countBandId ? undefined : whoChoices}
          onPickBand={setWhoPicked}
          onCreate={onCreateEvent && adminOfBand(whoBand.id) ? (type, date, bandId) => onCreateEvent(type, date, bandId) : undefined}
        />
      )}

      {/* Bottom clearance spacer ensuring last card cleanly clears floating navbar */}
      <div
        className="bw-end-spacer shrink-0 pointer-events-none"
        style={{ height: 'var(--content-bottom-clearance, 136px)' }}
        aria-hidden="true"
      />
    </motion.div>
  );
};