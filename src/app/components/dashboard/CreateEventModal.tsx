import React, { useState, useMemo, useCallback, useEffect, useRef } from 'react';
import { currencySymbol as symbolFor } from '@/lib/currency';
import { motion, AnimatePresence, useIsPresent } from 'motion/react';
import {
  X,
  Plus,
  Minus,
  ChevronDown,
  ArrowLeft,
  AlertCircle,
  Folder,
  Check,
  Users,
  MapPin,
  Calendar,
  Edit3,
  Layers,
  User,
  ArrowUpRight,
  ListChecks,
  ListMusic,
  ScrollText,
  Truck,
} from '@/app/components/icons';
import { useDraftStage } from '@/app/components/event/rider/useEventStage';
import { gigNextStepText } from '@/lib/gigNextStep';
import { RiderStageContent } from '@/app/components/event/rider/RiderStage';
import { ResidencyEntry } from '@/app/components/residency/ResidencyEntry';
import type { ResidencyFormValue, ResidencyPreview } from '@/app/components/residency/ResidencyForm';
import type { StageData } from '@/lib/stagePlot';
import type { CreatedResidency } from '@/lib/services/residency';
import { HeaderAction, IconButton, NavBackButton, Tag } from '@/app/components/bw/Screen';
import { RailCover, useRailAction } from '@/lib/railActions';
import { PillButton, PillField, Selector } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { DotCheckbox } from '@/app/components/ui/DotCheckbox';
import { SongPicker, type PickedSong } from '@/app/components/ui/SongPicker';
import { getEventAccentColor } from '@/app/components/ui/WizardAccentRail';
import { PeekingScrollContainer } from '@/app/components/ui/PeekingScrollContainer';
import { VenueAutocomplete } from '@/app/components/ui/VenueAutocomplete';
import { venueFields } from '@/lib/services/location';
import { TimePicker } from '@/app/components/ui/TimePicker';
import { DatePicker, toDatePickerEvents } from '@/app/components/ui/DatePicker';
import type { EventData } from '@/app/components/dashboard/EventCard';
import { RehearsalCreationWizard } from '@/app/components/rehearsal/RehearsalCreationWizard';
import { useBand } from '@/lib/BandContext';
import { TaskAssignees, bandTaskPeople } from '@/app/components/tasks/TaskAssignees';
import { stageUnitsFor } from '@/lib/stageUnits';
import { showAppToast } from '@/lib/appToast';
import { FORM_NEEDS, knownNotNeeded, lastNotNeeded, rememberNotNeeded } from '@/lib/gigNeeds';
import { notNeededOf, notNeededWords, readinessName, type ReadinessKey } from '@/lib/readiness';
import { CREATE_WIZARD_LAYOUT, GIG_STEPS, gigStepOfDraft } from '@/lib/createWizardSteps';
import { getSongs, getSetlists, getSetlist, setlistOrder, type Song, type Setlist } from '@/lib/services/songs';
import { removeSongsFromSets, setsFromSetlistSongs, setSongCount } from '@/lib/setlistSets';
import { setStartNumbers, withSetSongs } from '@/lib/setlistOrder';
import { SortableSongList } from '@/app/components/ui/SortableSongList';
import { SetBlocks } from '@/app/components/ui/SetBlocks';
import { SavedSetlistSheet } from '@/app/components/ui/SavedSetlistSheet';
import { addSongsToSet, moveSet, moveSongToSet, removeSet, setNamesBySong } from '@/lib/setBlocks';
import { UnsavedChangesSheet } from '@/app/components/bw/UnsavedChanges';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { supabase } from '@/lib/supabase';
import { listEventTasks } from '@/lib/services/eventTasks';
import { getBandPricing, hasBandRates, ratesNeverSet, unreadPricing, type BandPricingSettings } from '@/lib/services/pricing';
import { todayLocal } from '../../../lib/dates';
import { userMessage } from '@/lib/userError';
import { deleteEventDraft, newDraftId, saveEventDraft, type EventDraft } from '@/lib/wizardDrafts';
import { addressWithoutCity } from '@/lib/eventAddress';
import { useSystemBack } from '@/lib/backStack';
import { useUnsavedGuard } from '@/lib/unsavedGuard';
import { useMoveAfterSave, type WaitingMove } from '@/app/hooks/useMoveAfterSave';
import { haptic } from '@/lib/haptics';
import { LeaveWizardSheet } from '@/app/components/bw/LeaveWizardSheet';
import { useLaptopPose, useLeadingCompanion } from '@/app/components/duo';
import { LiveGigPreview } from '@/app/components/duo/previews/LiveGigPreview';
import { useT, intlLocale, getLocale } from '@/lib/i18n';
import { ComposerCard, ComposerCheck, ComposerPreview, ComposerShell, Segmented, useComposerLayout } from '@/app/components/composer/Composer';
import { InlineMonthCalendar } from '@/app/components/ui/DatePicker';
import { useBandFreeDays } from '@/lib/bandAvailability';
import { heatLevel } from '@/lib/freeSlots';
import { freeTone } from '@/app/components/ui/FreeHeat';
import { BwSheet, DotText } from '@/app/components/bw';
import { builtinText } from '@/lib/i18n/builtins';
import { instrumentText } from '@/lib/instruments';
import { lineupPresetMembers, selectedLineupPreset } from '@/lib/lineupPresets';
import { lineupCleared } from '@/lib/eventLineup';
import { lineupChanges, readEditLineup, type EditLineup } from '@/lib/services/editLineup';
import { LoadFailed, StaleCopyNote } from '@/app/components/bw/LoadFailed';
import { lastSyncedAt } from '@/lib/lastSynced';
import { defaultGigLineup, lastGigLineup, rememberGigLineup } from '@/lib/gigDefaultLineup';
import { clockLabel, clockRange } from '@/lib/clock';
import { toTemperature } from '@/lib/units';
import { durationLabel, longerThanWindow, performanceMinutes, windowMinutes } from '@/lib/gigDuration';
import { getRecentVenues, type RecentVenue } from '@/lib/recentVenues';
import { asksLineupAgain, reaskNote as reaskWords } from '@/lib/dateReask';
import { newRowKey } from '@/lib/uuid';
import { isOfflineEventId, waitingGigExtras } from '@/lib/offline/syncQueue';

export interface BandMember {
  id: string;
  user_id: string;
  name: string;
  role: string;
  fee: string;
  initials: string;
  /** "Guitar / Backing vocals" (band_members.instrument), for the stage plot. */
  instrument?: string | null;
}

interface TaskTemplate {
  id: string;
  name: string;
  category: string;
  tasks: { id: string; title: string; dueOffset: number; required: boolean }[];
}

// 'pub' splits the legacy "Club / pub" chip (Figma). events.event_type is a
// VARCHAR (see supabase/FIX_add_missing_event_columns.sql), so both values
// persist as-is and existing 'club' events keep selecting the "Club" chip.
type EventType = 'gig' | 'wedding' | 'corporate' | 'private' | 'festival' | 'club' | 'pub' | 'other' | 'rehearsal';
type PerformanceType = 'full_band' | 'duo' | 'trio' | 'solo' | 'dj_set' | 'acoustic' | 'karaoke';
type SettingType = 'indoor' | 'outdoor';

const EVENT_TYPE_OPTIONS: { value: EventType; label: string }[] = [
  { value: 'wedding', label: 'Wedding' },
  { value: 'corporate', label: 'Corporate' },
  { value: 'private', label: 'Private party' },
  { value: 'festival', label: 'Festival' },
  { value: 'club', label: 'Club' },
  { value: 'pub', label: 'Pub' },
  { value: 'other', label: 'Other' },
];

// Phone wizard (Dec 20 feedback 96): src/lib/createWizardSteps.ts.
const STEPS = GIG_STEPS;

export const DURATION_15M_OPTIONS = [
  15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 195, 210, 225, 240, 270, 300, 360,
];

export const formatDurationOption = (m: number): string => {
  if (m < 60) return `${m}m`;
  const hrs = Math.floor(m / 60);
  const mins = m % 60;
  return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
};

interface CreateEventModalProps {
  onClose: () => void;
  /** Closes the form without going anywhere (a navigation move goes on after it). */
  onDismiss?: () => void;
  /** 250: a residency was created from the wizard (every night at once). */
  onResidencyCreated?: (created: CreatedResidency) => void;
  /**
   * Saves the gig. Resolves false when nothing was saved (the form stays open
   * with what the user typed); anything else means saved or queued offline.
   */
  onCreate: (eventData: any) => Promise<boolean | void> | boolean | void;
  initialType?: EventType | null;
  initialDate?: string;
  /** A rehearsal started from a gig's page (190). */
  forGig?: { id: string; title: string; date: string; memberIds?: string[]; songIds?: string[] } | null;
  layoutId?: string;
  bandMembers?: BandMember[];
  currentUserId?: string;
  onOpenPollBuilder?: () => void;
  onOpenProposeRehearsal?: () => void;
  /** Band calendar, so the date picker can mark busy days and suggest a free one. */
  existingEvents?: EventData[];
  /** Tasks preloaded from a task template ("Use this template"). */
  initialTasks?: { title: string; templateId?: string; dueOffset?: number; required?: boolean }[];
  editingEvent?: {
    id: number;
    eventId?: string;
    setlistId?: string;
    title: string;
    status: string;
    /** A cancelled gig (its `status` is then DRAFT). */
    cancelled?: boolean;
    date: string;
    time: string;
    /** False for a gig with no start time: `time` is then only the app's placeholder. */
    timeSet?: boolean;
    location: string;
    price: string;
    clientName?: string;
    venueAddress?: string;
    venueCity?: string;
    /** events.indoor_outdoor: also "hybrid" (from quotes). */
    indoorOutdoor?: string;
    guests?: number;
    /** events.performance_minutes (247): set by hand; unset follows the times. */
    performanceMinutes?: number;
    notes?: string;
    endTime?: string;
    loadInTime?: string;
    soundcheckTime?: string;
    eventType?: string;
    paymentStatus?: string;
    members?: string[];
    memberUserIds?: string[];
    /** false: every read of the lineup failed, so it may be missing people (#118). */
    lineupKnown?: boolean;
    lineupFromCopy?: boolean;
    memberFeeMap?: Record<string, string>;
  } | null;
  /** Reopen an unfinished "New gig" saved as a draft (lib/wizardDrafts). */
  draft?: EventDraft | null;
}

// --- Wizard steps (Figma "Wizard steps": 6pt segments + "Step N of 3 · title") ---
const InteractiveStepIndicator: React.FC<{
  current: number;
  total: number;
  steps: { id: string; title: string }[];
  maxAccessibleStep: number;
  onSelectStep: (step: number) => void;
  activeColor?: string;
  inactiveColor?: string;
}> = ({ current, total, steps, maxAccessibleStep, onSelectStep, activeColor, inactiveColor }) => {
  const t = useT();
  return (
  <div className="flex flex-col gap-2 w-full">
    <div className="flex items-center gap-2 w-full">
      {Array.from({ length: total }).map((_, i) => {
        const isCurrent = i === current;
        const isAccessible = i <= maxAccessibleStep;
        const isReached = i <= current;
        return (
          <button
            key={i}
            type="button"
            onClick={() => isAccessible && onSelectStep(i)}
            disabled={!isAccessible}
            aria-label={t('Step {number}: {title}', { number: i + 1, title: steps[i]?.title || '' })}
            aria-current={isCurrent ? 'step' : undefined}
            className={cn('flex-1 py-2 -my-2', isAccessible ? 'cursor-pointer' : 'cursor-not-allowed')}
          >
            <span
              className={cn('block h-1.5 w-full rounded-full transition-colors', isCurrent && 'ring-1 ring-foreground')}
              style={{
                backgroundColor: isReached
                  ? activeColor || 'var(--fg)'
                  : inactiveColor || 'var(--dot-off)',
              }}
            />
          </button>
        );
      })}
    </div>
    <div className="flex items-center justify-between gap-3">
      <span className="bw-label-sm text-muted-foreground shrink-0">
        {t('Step {current} of {total}', { current: current + 1, total })}
      </span>
      <span className="bw-label-sm text-foreground truncate">{steps[current]?.title}</span>
    </div>
  </div>
  );
};

// --- Collapsible card (Figma "Accordion": card r24 p16, Label/MD title + Body/SM summary) ---
const EditAccordionCard: React.FC<{
  isOpen: boolean;
  onToggle: () => void;
  stepNumber?: string;
  title: string;
  summary: string;
  hasWarning?: boolean;
  warningLabel?: string;
  children: React.ReactNode;
}> = ({ isOpen, onToggle, stepNumber, title, summary, hasWarning, warningLabel, children }) => {
  const t = useT();
  return (
    <div
      className={cn(
        'rounded-[24px] bg-card text-card-foreground p-4 flex flex-col',
        hasWarning && 'ring-[1.5px] ring-inset ring-warning'
      )}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="w-full flex items-center gap-3 text-left cursor-pointer"
      >
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <div className="flex items-center gap-2 flex-wrap">
            {stepNumber && <span className="bw-label-sm text-muted-foreground">{stepNumber}</span>}
            <span className="bw-label-md text-foreground">{title}</span>
            {hasWarning && (
              <Tag variant="outline" icon={<AlertCircle />} className="border-warning text-warning">
                {warningLabel ?? t('Needs attention')}
              </Tag>
            )}
          </div>
          <span className="bw-body-sm text-muted-foreground truncate">{summary}</span>
        </div>
        <ChevronDown
          className={cn('w-[18px] h-[18px] shrink-0 text-foreground transition-transform', isOpen && 'rotate-180')}
        />
      </button>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: 'easeInOut' }}
            className="overflow-hidden"
          >
            <div className="pt-4 flex flex-col gap-4">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

/** Label/SM field caption used above every input in the wizard. */
const FieldLabel: React.FC<{ children: React.ReactNode; htmlFor?: string; trailing?: React.ReactNode }> = ({
  children,
  htmlFor,
  trailing,
}) => (
  <div className="flex items-center justify-between gap-2">
    <label htmlFor={htmlFor} className="bw-label-sm text-muted-foreground">
      {children}
    </label>
    {trailing}
  </div>
);

/** 28pt light avatar (Figma "Avatar" Style=Light, Size=S). */
const MemberAvatar: React.FC<{ initials: string; title?: string; className?: string }> = ({ initials, title, className }) => (
  <span
    title={title}
    className={cn(
      'w-7 h-7 rounded-full bg-white text-black border-[1.5px] border-border flex items-center justify-center bw-label-sm shrink-0',
      className
    )}
  >
    {initials}
  </span>
);

/**
 * The start time the wizard opens with: the saved one in HH:MM, none for a
 * gig saved without one (urgent 12-20 #73: the app's 19:00 placeholder was
 * saved, and 258 asked everyone again), 20:00 for a new event.
 */
const editStartTime = (ev?: { time?: string; timeSet?: boolean } | null): string =>
  ev && ev.timeSet === false ? '' : ev?.time?.slice(0, 5) || '20:00';
/**
 * The end time the wizard opens with: the saved one, none for a gig saved
 * without one (third review: 23:30 was saved on a title edit, and a
 * residency night left its series, 263), 23:30 for a new event.
 */
const editEndTime = (ev?: { endTime?: string } | null): string => (ev ? ev.endTime?.slice(0, 5) || '' : '23:30');

/** Pill styling for the date/time/venue pickers so they read as Figma "Input" fields. */
const PICKER_FIELD =
  'h-[52px] px-4 pb-0 gap-3 rounded-full bg-field border border-border text-foreground text-lg font-medium hover:border-foreground focus:border-2 focus:border-foreground';

const capitalize = (s?: string | null) => (s ? s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, ' ') : '');

/* ── Forecast row (step 2) ───────────────────────────────────────────────
 * Same Open-Meteo source and 7-day window as WeatherWidget (whose fetchers
 * are module-private), plus sunset. Returns null outside the window or on
 * any failure, so the row is simply omitted.
 * ─────────────────────────────────────────────────────────────────────── */
const FORECAST_WINDOW_DAYS = 7;
type GigForecast = { temp: number; sky: string; sunset: string | null };
const forecastCache = new Map<string, GigForecast | null>();

const skyFromWmo = (code: number): string => {
  if (code === 0) return 'clear';
  if (code === 1 || code === 2) return 'partly cloudy';
  if (code === 3) return 'overcast';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storms';
  return 'cloudy';
};

function useGigForecast(date?: string, city?: string): GigForecast | null {
  const [forecast, setForecast] = useState<GigForecast | null>(null);
  useEffect(() => {
    setForecast(null);
    const place = (city || '').trim();
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !place) return;
    const target = new Date(date + 'T00:00:00');
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
    if (isNaN(diffDays) || diffDays < 0 || diffDays > FORECAST_WINDOW_DAYS) return;

    const key = `${place.toLowerCase()}_${date}`;
    if (forecastCache.has(key)) {
      setForecast(forecastCache.get(key) ?? null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const geo = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=en&format=json`
        ).then(r => (r.ok ? r.json() : null));
        const hit = geo?.results?.[0];
        if (!hit || typeof hit.latitude !== 'number' || typeof hit.longitude !== 'number') {
          forecastCache.set(key, null);
          return;
        }
        const wx = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&daily=weather_code,temperature_2m_max,sunset&timezone=auto&start_date=${date}&end_date=${date}`
        ).then(r => (r.ok ? r.json() : null));
        const temp = wx?.daily?.temperature_2m_max?.[0];
        const code = wx?.daily?.weather_code?.[0];
        if (typeof temp !== 'number' || typeof code !== 'number') {
          forecastCache.set(key, null);
          return;
        }
        const sunsetRaw: unknown = wx?.daily?.sunset?.[0];
        const sunset = typeof sunsetRaw === 'string' && sunsetRaw.includes('T') ? sunsetRaw.split('T')[1].slice(0, 5) : null;
        const result = { temp: Math.round(temp), sky: skyFromWmo(code), sunset };
        forecastCache.set(key, result);
        if (!cancelled) setForecast(result);
      } catch {
        // Offline or blocked: no forecast row.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [date, city]);
  return forecast;
}

export const CreateEventModal: React.FC<CreateEventModalProps> = ({
  onClose,
  onDismiss,
  onCreate,
  onResidencyCreated,
  initialType,
  initialDate,
  forGig,
  bandMembers = [],
  currentUserId,
  editingEvent,
  onOpenPollBuilder,
  onOpenProposeRehearsal,
  existingEvents,
  initialTasks,
  draft,
}) => {
  const t = useT();
  const isEditing = !!editingEvent;
  // A gig saved with no start time may stay without one (#73).
  const startTimeOptional = !!editingEvent && editingEvent.timeSet === false;
  // Same for the end time.
  const endTimeOptional = !!editingEvent && !editingEvent.endTime;
  // A draft restores the wizard where it was left (creation only).
  const ds = (!editingEvent && draft?.state ? draft.state : null) as Record<string, any> | null;
  const { selectedBand, isAdmin, refreshMembers } = useBand();
  // The roster as it is now: someone who just joined can be put on the lineup.
  useEffect(() => {
    void refreshMembers?.();
  }, []);

  const editingWarnings = useMemo(() => {
    if (!editingEvent) return [];
    const w: string[] = [];
    if (!editingEvent.location || editingEvent.location === 'TBD') w.push('venue');
    if (!editingEvent.date) w.push('date');
    const type = editingEvent.eventType?.toLowerCase();
    if (type !== 'rehearsal' && (!editingEvent.price || editingEvent.price === '0')) w.push('fee');
    const hasMembers =
      (editingEvent.memberUserIds?.length ?? 0) > 0 || (editingEvent.members?.length ?? 0) > 0;
    // A lineup that could not be read is not a missing one (#118).
    if (!hasMembers && editingEvent.lineupKnown !== false) w.push('members');
    return w;
  }, [editingEvent]);

  // Drafts from the three-step wizard (before Dec 15) may say step 2: the last step now.
  // 250: the residency being typed in its form (null when closed), for the live preview.
  const [residencyPreview, setResidencyPreview] = useState<ResidencyPreview | null>(null);
  // Dec 20 feedback 98: what is typed in the residency form (null: nothing),
  // kept across "One night" / Back, asked about on leaving and in the draft.
  const [residencyValue, setResidencyValue] = useState<ResidencyFormValue | null>(() => (ds?.residency as ResidencyFormValue | undefined) ?? null);
  const [step, setStep] = useState<number>(() => gigStepOfDraft(ds));
  const [songPickerOpen, setSongPickerOpen] = useState(false);
  const [songPickerTargetSet, setSongPickerTargetSet] = useState<string | null>(null);
  /** "Start from a saved setlist" (SavedSetlistSheet). */
  const [savedSetlistsOpen, setSavedSetlistsOpen] = useState(false);

  // Review step collapsibles (closed by default)
  const [isReviewSetlistExpanded, setIsReviewSetlistExpanded] = useState(false);
  const [isReviewLogisticsExpanded, setIsReviewLogisticsExpanded] = useState(false);
  const [isReviewTasksExpanded, setIsReviewTasksExpanded] = useState(false);

  // Lineup bar expansion in Step 1 (Figma: open by default)
  // Folded: the lineup starts right (the band's usual one); Customize opens it.
  const [isRosterExpanded, setIsRosterExpanded] = useState(false);
  const [isReviewFeesExpanded, setIsReviewFeesExpanded] = useState(false);

  // Accordion state for Edit mode
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {
      basics: false,
      date_venue: false,
      team_pay: false,
      setlist_tasks: false,
    };
    if (editingEvent?.lineupKnown === false || editingWarnings.some(w => ['fee', 'members'].includes(w))) {
      initial.team_pay = true;
    } else if (editingWarnings.some(w => ['venue', 'date', 'time'].includes(w))) {
      initial.date_venue = true;
    } else {
      initial.date_venue = true;
    }
    return initial;
  });

  const toggleEditSection = (key: string) => {
    setExpandedSections(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const [savedSetlists, setSavedSetlists] = useState<Setlist[]>([]);
  const [taskTemplates, setTaskTemplates] = useState<TaskTemplate[]>([]);
  const [libraryError, setLibraryError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedBand?.id) return;
    let live = true;
    const fetchLibrary = async () => {
      const [setlistsRes, taskTplRes] = await Promise.all([
        getSetlists(selectedBand.id),
        supabase
          .from('task_templates')
          .select('*')
          .eq('band_id', selectedBand.id)
          .order('created_at', { ascending: false }),
      ]);
      if (!live) return;
      if (setlistsRes.data) setSavedSetlists(setlistsRes.data);
      if (taskTplRes.data) setTaskTemplates(taskTplRes.data);
      setLibraryError(
        setlistsRes.error
          ? userMessage(setlistsRes.error, t('Could not load your songs and setlists'))
          : taskTplRes.error
            ? userMessage(taskTplRes.error, t('Could not load templates.'))
            : null,
      );
    };
    fetchLibrary();
    return () => {
      live = false;
    };
  }, [selectedBand?.id]);

  // The band's own recent venues (its gigs and quotes) as one-tap chips under Venue.
  const [recentVenues, setRecentVenues] = useState<RecentVenue[]>([]);
  useEffect(() => {
    let live = true;
    setRecentVenues([]);
    if (!selectedBand?.id) return;
    getRecentVenues(selectedBand.id)
      .then(v => {
        if (live) setRecentVenues(v);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [selectedBand?.id]);

  const MEMBERS = useMemo(() => bandMembers || [], [bandMembers]);
  const currentUserMember = useMemo(
    () => MEMBERS.find(m => m.user_id === currentUserId),
    [MEMBERS, currentUserId]
  );
  const currentUserMemberId = currentUserMember?.id || currentUserId || '';

  // --- Derive category ---
  const modalCategory: 'gig' | 'quote' | 'rehearsal' =
    initialType === 'rehearsal' ||
    editingEvent?.eventType?.toLowerCase() === 'rehearsal' ||
    editingEvent?.status?.toUpperCase() === 'REHEARSAL'
      ? 'rehearsal'
      : initialType === ('quote' as any) ||
          editingEvent?.status?.toUpperCase() === 'QUOTE' ||
          editingEvent?.status?.toUpperCase() === 'QUOTED'
        ? 'quote'
        : 'gig';

  useEffect(() => {
    if (!isAdmin && modalCategory === 'quote') {
      onClose();
    }
  }, [isAdmin, modalCategory, onClose]);

  // Members never schedule rehearsals here: AuthenticatedApp routes them to
  // ProposeRehearsalModal. Defensive redirect in case one gets through.
  useEffect(() => {
    if (!isAdmin && modalCategory === 'rehearsal') {
      onClose();
      onOpenProposeRehearsal?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, modalCategory]);

  // --- Pricing Settings ---
  const [pricingSettings, setPricingSettings] = useState<BandPricingSettings>(() => unreadPricing(selectedBand?.id));

  const currencySymbol = symbolFor(pricingSettings.currency);

  const getAutoFeeForMember = useCallback(
    (
      memberId: string,
      currentSelected: string[],
      settings: BandPricingSettings = pricingSettings,
      memberObj?: BandMember
    ): string => {
      const member = memberObj || MEMBERS.find(m => m.id === memberId || m.user_id === memberId);
      if (member?.fee && parseFloat(member.fee) > 0) {
        return member.fee;
      }
      // Rates nobody set are no fee (Dec 22). Back on a gig being edited: the fee it had for them.
      if (!hasBandRates(settings)) return editingEvent?.memberFeeMap?.[member?.user_id || memberId] || '';
      const idx = currentSelected.includes(memberId)
        ? currentSelected.indexOf(memberId)
        : currentSelected.length;
      const isCore = idx < (settings.core_members_count ?? 1);
      return String((isCore ? settings.core_member_rate : settings.session_musician_rate) || 0);
    },
    [MEMBERS, pricingSettings, editingEvent]
  );

  // --- Form State ---
  const editingType = useMemo<EventType | null>(() => {
    if (!editingEvent) return null;
    if (editingEvent.eventType) return editingEvent.eventType as EventType;
    const s = editingEvent.status?.toUpperCase();
    if (s === 'REHEARSAL') return 'rehearsal';
    if (s === 'QUOTED' || s === 'QUOTE') return 'wedding';
    return 'club';
  }, [editingEvent]);

  // Default eventType is null for quotes unless editing or explicitly passed
  const defaultEventType: EventType | null =
    initialType && initialType !== ('quote' as any)
      ? initialType
      : editingType || (modalCategory === 'quote' ? null : 'club');

  const [eventType, setEventType] = useState<EventType | null>(() => (ds?.eventType as EventType | null | undefined) ?? defaultEventType);
  // iPhone Duo: the wizard's close sits in the system column under the clock
  // (Figma "Closed · New gig / 1 Event & lineup").
  // Closing "New gig" with something typed in asks to keep it as a draft.
  const requestCloseRef = useRef<() => void>(onClose);
  const requestClose = useCallback(() => requestCloseRef.current(), []);
  const closeInRail = useRailAction(!isEditing && eventType !== 'rehearsal' ? requestClose : undefined, {
    label: modalCategory === 'quote' ? t('Close quote wizard') : t('Close gig wizard'),
    icon: <X />,
    pane: true,
  });
  // Display-only labels; the ids (event_type, setting) stay English.
  const eventTypeLabels: Record<string, { label: string }> = {
    wedding: { label: t('Wedding') },
    corporate: { label: t('Corporate') },
    private: { label: t('Private party') },
    festival: { label: t('Festival') },
    club: { label: t('Club') },
    pub: { label: t('Pub') },
    other: { label: t('Other') },
  };
  // capitalize(eventType) / raw eventType as shown before.
  const typeCapLabels: Record<string, string> = {
    wedding: t('Wedding'),
    corporate: t('Corporate'),
    private: t('Private'),
    festival: t('Festival'),
    club: t('Club'),
    pub: t('Pub'),
    other: t('Other'),
    gig: t('Gig'),
  };
  const typeCap = (v?: string | null) => (v && typeCapLabels[v]) || capitalize(v);
  const rawWordLabels: Record<string, string> = {
    wedding: t('wedding'),
    corporate: t('corporate'),
    private: t('private'),
    festival: t('festival'),
    club: t('club'),
    pub: t('pub'),
    other: t('other'),
    gig: t('gig'),
    quote: t('quote'),
    rehearsal: t('rehearsal'),
    indoor: t('indoor'),
    outdoor: t('outdoor'),
  };
  const rawWord = (v: string) => rawWordLabels[v] ?? v;
  const settingCap = (v: string | null) =>
    v === 'indoor' ? t('Indoor') : v === 'outdoor' ? t('Outdoor') : v ? capitalize(v) : t('Indoor or outdoor?');
  const musiciansText = (n: number) =>
    n === 1 ? t('{count} musician', { count: n }) : t('{count} musicians', { count: n });
  const setsText = (n: number) => (n === 1 ? t('{count} set', { count: n }) : t('{count} sets', { count: n }));
  const songsText = (n: number) => (n === 1 ? t('{count} song', { count: n }) : t('{count} songs', { count: n }));
  const tasksText = (n: number) => (n === 1 ? t('{count} task', { count: n }) : t('{count} tasks', { count: n }));
  const guestsText = (n: number) => (n === 1 ? t('{count} guest', { count: n }) : t('{count} guests', { count: n }));
  const stepsShown = STEPS.map((st, i) => ({
    ...st,
    title: [t('What'), t('When and where'), t('Who and fees'), t('Check and create')][i] ?? st.title,
  }));
  const skyLabel = (sky: string) =>
    (({
      clear: t('clear'),
      'partly cloudy': t('partly cloudy'),
      overcast: t('overcast'),
      fog: t('fog'),
      drizzle: t('drizzle'),
      rain: t('rain'),
      snow: t('snow'),
      storms: t('storms'),
      cloudy: t('cloudy'),
    }) as Record<string, string>)[sky] ?? sky;
  const [performanceType, setPerformanceType] = useState<PerformanceType>(() => ds?.performanceType ?? 'full_band');
  // No choice made: none (Dec 20 feedback 92), never "indoor" by itself.
  const [setting, setSettingState] = useState<SettingType | null>(() =>
    ds?.setting !== undefined
      ? ds.setting
      : editingEvent?.indoorOutdoor === 'outdoor' || editingEvent?.indoorOutdoor === 'indoor'
        ? editingEvent.indoorOutdoor
        : null,
  );
  // Editing: an untouched choice keeps the saved value (also "hybrid" or none,
  // which this form cannot show) instead of resetting it to indoor.
  const settingTouchedRef = useRef(false);
  const setSetting = (value: SettingType) => {
    settingTouchedRef.current = true;
    setSettingState(value);
  };

  const [details, setDetails] = useState(() => {
    const base = {
    title: editingEvent?.title || '',
    clientName: editingEvent?.clientName || '',
    venue: editingEvent?.location || '',
    address: addressWithoutCity(editingEvent?.venueAddress, editingEvent?.venueCity),
    city: editingEvent?.venueCity || '',
    province: '',
    zip: '',
    country: '',
    // A new gig has no date until one is picked (owner, Dec 15: today was
    // taken for a choice); a day tapped on the calendar comes as initialDate.
    date: editingEvent?.date || initialDate || (modalCategory === 'rehearsal' ? todayLocal() : ''),
    // Saved times come back as 20:00:00; the wizard works in HH:MM. A gig
    // with no start time opens with none (#73: its 19:00 placeholder was saved).
    startTime: editStartTime(editingEvent),
    endTime: editEndTime(editingEvent),
    // Optional call times for gigs (events.load_in_time / soundcheck_time).
    loadInTime: editingEvent?.loadInTime?.slice(0, 5) || '',
    soundcheckTime: editingEvent?.soundcheckTime?.slice(0, 5) || '',
    guests: editingEvent?.guests || 0,
    // Performance duration (247): the saved one, else start to end.
    duration: performanceMinutes(
      editingEvent?.performanceMinutes,
      editStartTime(editingEvent),
      editEndTime(editingEvent),
    ),
    pay: editingEvent?.price || '',
    };
    return { ...base, ...(ds?.details || {}) } as typeof base;
  });
  /** The page as it opened: an edit saves only what differs from it (second audit E1). */
  const [openedDetails] = useState(details);
  // The duration set by hand stays; until then it follows the start and end times.
  const [durationManual, setDurationManual] = useState(
    () => (editingEvent ? editingEvent.performanceMinutes != null : !!ds?.durationManual),
  );
  useEffect(() => {
    if (durationManual) return;
    const w = windowMinutes(details.startTime, details.endTime);
    if (w != null) setDetails(prev => (prev.duration === w ? prev : { ...prev, duration: w }));
  }, [details.startTime, details.endTime, durationManual]);
  const [titleManuallyEdited, setTitleManuallyEdited] = useState(() => !!editingEvent || !!ds?.titleManuallyEdited);
  const forecast = useGigForecast(details.date, details.city);
  const pickerEvents = useMemo(
    () => toDatePickerEvents(existingEvents, editingEvent?.eventId),
    [existingEvents, editingEvent?.eventId]
  );

  const [selectedMembers, setSelectedMembers] = useState<string[]>(() => {
    if (Array.isArray(ds?.selectedMembers)) return ds!.selectedMembers;
    if (editingEvent?.memberUserIds?.length) {
      return editingEvent.memberUserIds
        .map(uid => {
          const member = MEMBERS.find(m => m.user_id === uid);
          return member?.id || uid;
        })
        .filter(Boolean);
    }
    if (isEditing) return [];
    // The band's usual lineup: the last gig's here; the core lineup once the price list loads.
    return defaultGigLineup({ memberIds: MEMBERS.map(m => m.id), currentUserMemberId, lastUsed: lastGigLineup(selectedBand?.id) });
  });
  // Leave-sheet baseline (see typedSnapshot): declared early, the price-list effect moves it.
  const baselineRef = useRef<string | null>(null);
  const lastSnapshotRef = useRef<string | null>(null);
  const rebaseDirtyRef = useRef(false);
  // The core lineup is applied once, when the price list arrives (no last gig here).
  const usualLineupAppliedRef = useRef(isEditing || Array.isArray(ds?.selectedMembers) || !!lastGigLineup(selectedBand?.id));

  // The user changed the lineup by hand: an empty one stays empty.
  const lineupTouchedRef = useRef(false);
  // Editing: how many were on the lineup when the form opened.
  const initialLineupCount = useRef(editingEvent?.memberUserIds?.length ?? 0).current;

  // Final total audit #3: fees typed by hand (an explicit 0 too, and a
  // restored draft's) are never replaced by the band's rates; the others take
  // the rates once the price list has loaded, never the built-in ones.
  const feeByHandRef = useRef<Set<string>>(
    new Set(ds?.memberFees && typeof ds.memberFees === 'object' ? Object.keys(ds.memberFees) : []),
  );
  const feePricedRef = useRef<Set<string>>(new Set());
  // Added to a gig being edited before the band's rates came: they take them as soon as they do.
  const awaitingRatesRef = useRef<Set<string>>(new Set());
  // Codex final F1: the amount typed for each, kept while a preset takes them off the lineup.
  const handFeesRef = useRef<Record<string, string>>(
    ds?.memberFees && typeof ds.memberFees === 'object' ? { ...(ds.memberFees as Record<string, string>) } : {},
  );
  const pricingLoadedRef = useRef(false);
  // Final total audit #2: an edit that leaves the money alone keeps the fee it was saved with.
  const moneyTouchedRef = useRef(false);

  const [memberFees, setMemberFees] = useState<Record<string, string>>(() => {
    if (ds?.memberFees && typeof ds.memberFees === 'object') return ds.memberFees;
    if (editingEvent?.memberUserIds?.length && editingEvent.memberFeeMap) {
      const fees: Record<string, string> = {};
      editingEvent.memberUserIds.forEach(uid => {
        const member = MEMBERS.find(m => m.user_id === uid);
        const id = member?.id || uid;
        fees[id] = editingEvent.memberFeeMap?.[uid] || '0';
      });
      return fees;
    }
    if (isEditing) return {};
    // Only who is on the starting lineup gets a fee (final audit #2: the last gig's lineup may leave you out).
    if (currentUserMemberId && selectedMembers.includes(currentUserMemberId)) {
      const m = MEMBERS.find(mem => mem.id === currentUserMemberId || mem.user_id === currentUserMemberId);
      // Their own fee; the band's rates come once its price list has loaded.
      return { [currentUserMemberId]: m?.fee && parseFloat(m.fee) > 0 ? m.fee : '' };
    }
    return {};
  });

  // Load Band Pricing Settings and auto-populate fees if not editing
  useEffect(() => {
    if (!selectedBand?.id) return;
    let isCancelled = false;
    getBandPricing(selectedBand.id).then(settings => {
      if (isCancelled) return;
      setPricingSettings(settings);
      pricingLoadedRef.current = true;
      const awaiting = [...awaitingRatesRef.current].filter((id) => !feeByHandRef.current.has(id));
      awaitingRatesRef.current.clear();
      if (isEditing && awaiting.length > 0 && hasBandRates(settings)) {
        setMemberFees((prev) => {
          const next = { ...prev };
          for (const id of awaiting) if (selectedMembers.includes(id) && !next[id]) next[id] = getAutoFeeForMember(id, selectedMembers, settings);
          return next;
        });
      }
      if (!isEditing) {
        // A new gig starts from the band's core lineup (owner, Dec 15), you
        // among them, until the lineup is changed by hand.
        let lineup = selectedMembers;
        if (!usualLineupAppliedRef.current && !lineupTouchedRef.current && MEMBERS.length > 0) {
          usualLineupAppliedRef.current = true;
          lineup = defaultGigLineup({ memberIds: MEMBERS.map(m => m.id), currentUserMemberId, coreCount: settings.core_members_count });
          // Not a change of the user's: an untouched form stays untouched (closing it doesn't ask to save a draft).
          rebaseDirtyRef.current = baselineRef.current === lastSnapshotRef.current;
          setSelectedMembers(lineup);
        } else if (selectedMembers.length === 0 && currentUserMemberId && !lineupTouchedRef.current) {
          lineup = [currentUserMemberId];
          setSelectedMembers(lineup);
        }
        {
          setMemberFees(prev => {
            let changed = false;
            const updated = { ...prev };
            lineup.forEach((id, index) => {
              // Set by hand (0 too): kept. Filled before the price list came: replaced.
              if (feeByHandRef.current.has(id)) return;
              if (!updated[id] || !feePricedRef.current.has(id)) {
                const m = MEMBERS.find(mem => mem.id === id || mem.user_id === id);
                const isCore = index < (settings.core_members_count ?? 1);
                const rate =
                  m?.fee && parseFloat(m.fee) > 0
                    ? m.fee
                    : hasBandRates(settings)
                      ? String(isCore ? settings.core_member_rate : settings.session_musician_rate)
                      : '';
                feePricedRef.current.add(id);
                if ((updated[id] ?? '') !== rate) {
                  updated[id] = rate;
                  changed = true;
                }
              }
            });
            return changed ? updated : prev;
          });
        }
      }
    });
    return () => {
      isCancelled = true;
    };
  }, [selectedBand?.id, isEditing, currentUserMemberId, MEMBERS, selectedMembers]);

  const [setlist, setSetlist] = useState<any[]>(() => (Array.isArray(ds?.setlist) ? ds!.setlist : []));
  // Editing: start from the songs already on the gig (the screen showed them,
  // the form used to open with 0). Until they have loaded, the setlist can't
  // be edited (see setlistLoad): nothing is added to a setlist nobody saw.
  const editingSetlistId: string | undefined = isEditing ? editingEvent?.setlistId : undefined;
  const savedSongCountRef = useRef(0);
  // Editing: the setlist as it loaded, so the save never overwrites a newer one (188).
  const savedSetlistRef = useRef<{ id: string | null; songs: { song_id: string; set_number: number; id?: string }[] } | null>(null);
  // Edit: what the form held once the saved setlist and to-dos loaded, to ask
  // before closing with changes (set below, after the snapshot).
  const editBaselineRef = useRef<string | null>(null);
  const editDirtyRef = useRef(false);
  const rebaseEdit = () => {
    if (!editDirtyRef.current) editBaselineRef.current = null;
  };
  // A save refused here, before anything is sent: shown over the Save button.
  const [saveError, setSaveError] = useState<string | null>(null);
  // Editing a gig that has a setlist: where its load stands. The setlist is
  // edited only once it is 'ready'. While 'loading' the section says so, and
  // 'failed' shows why instead of the editor: songs added on top of a setlist
  // that had not loaded yet replaced it when saved (25 songs became 3).
  // 'none': a new gig, or a gig with no setlist, editable at once.
  // A gig made offline that still waits: its songs are in the queue with it (final audit H4).
  const waitingGigId: string | undefined = isEditing && !editingSetlistId && isOfflineEventId(editingEvent?.eventId) ? editingEvent?.eventId : undefined;
  const setlistLoadStart = (): 'none' | 'loading' => ((editingSetlistId || waitingGigId) && !Array.isArray(ds?.setlist) ? 'loading' : 'none');
  const [setlistLoad, setSetlistLoad] = useState<'none' | 'loading' | 'ready' | 'failed'>(setlistLoadStart);
  const setlistEditable = setlistLoad === 'none' || setlistLoad === 'ready';
  useEffect(() => {
    // Another gig (or none): nothing is loaded for it yet. savedSetlistRef
    // stays null until the gig's setlist has loaded; a load that fails leaves
    // it null, and the save then refuses songs (handleCreate, Codex C1).
    savedSetlistRef.current = null;
    savedSongCountRef.current = 0;
    setSaveError(null);
    setSetlistLoad(setlistLoadStart());
    if (Array.isArray(ds?.setlist)) return;
    let cancelled = false;
    if (waitingGigId) {
      const none = () => {
        if (!cancelled) setSetlistLoad('none');
      };
      waitingGigExtras(waitingGigId).then(({ realId, extras }) => {
        const queued = extras?.setlist;
        // Sent since, the card is an old one: opened again it has the gig's setlist.
        if (realId && !cancelled) return setSetlistLoad('failed');
        if (cancelled || !queued?.songs.length) return none();
        savedSetlistRef.current = { id: queued.clientId ?? null, songs: setlistOrder(queued.songs) };
        const sets = setsFromSetlistSongs(queued.songs.map((s) => ({ ...s, song: queued.names?.[s.song_id] ?? null })), (n) => t('Set {n}', { n }));
        savedSongCountRef.current = setSongCount(sets);
        rebaseEdit();
        setSetlist(sets);
        setSetlistLoad('ready');
      }).catch(none);
      return () => {
        cancelled = true;
      };
    }
    if (!editingSetlistId) return;
    const failed = () => {
      if (!cancelled) setSetlistLoad('failed');
    };
    getSetlist(editingSetlistId).then(({ data, error }) => {
      if (cancelled) return;
      if (error || !data) return failed();
      savedSetlistRef.current = { id: editingSetlistId, songs: setlistOrder(data.songs ?? []) };
      setSetlistLoad('ready');
      if (!data.songs?.length) return;
      const sets = setsFromSetlistSongs(data.songs, (n) => t('Set {n}', { n }));
      savedSongCountRef.current = setSongCount(sets);
      rebaseEdit();
      // The saved songs are the form's songs: none could be added before them.
      setSetlist(sets);
    }, failed);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingSetlistId, waitingGigId]);
  const [tasks, setTasks] = useState<any[]>(() =>
    Array.isArray(ds?.tasks) ? ds!.tasks : (initialTasks || []).map((t, i) => ({
      uid: newRowKey('t-init'),
      title: t.title,
      completed: false,
      templateId: t.templateId,
      dueOffset: t.dueOffset,
      required: !!t.required,
    })),
  );
  const [newTaskText, setNewTaskText] = useState<string>(() => ds?.newTaskText ?? '');
  // Editing: show the tasks already saved on the event, so they can be
  // renamed or removed (ids kept to sync on save).
  const [originalTaskIds, setOriginalTaskIds] = useState<string[]>([]);
  const editingEventId: string | undefined = editingEvent?.eventId;
  useEffect(() => {
    if (!isEditing || !editingEventId) return;
    let cancelled = false;
    listEventTasks(editingEventId).then(({ data }) => {
      if (cancelled || data.length === 0) return;
      setOriginalTaskIds(data.map(t => t.id));
      rebaseEdit();
      setTasks(prev => [
        ...data.map(t => ({ uid: `t-saved-${t.id}`, id: t.id, title: t.title, completed: t.is_completed, was: { title: t.title } })),
        ...prev.filter(t => !t.id),
      ]);
    });
    return () => {
      cancelled = true;
    };
  }, [isEditing, editingEventId]);
  const [notes, setNotes] = useState<string>(() => editingEvent?.notes || ds?.notes || '');
  // The extra band fee isn't stored on its own: the event fee is members +
  // extra, so when editing it is what the saved fee has beyond the members.
  // "Fee TBD": confirm the date before the money is agreed (events.payment_status = 'tbd').
  const wasFeeTbd = editingEvent?.paymentStatus === 'tbd';
  const [feeTbd, setFeeTbd] = useState<boolean>(() => wasFeeTbd || !!ds?.feeTbd);
  const savedPrice = parseFloat(String(editingEvent?.price ?? '').replace(/[^0-9.]/g, '')) || 0;
  const extraBeyond = (feeMap: Record<string, string> | undefined) => {
    const members = Object.values(feeMap || {}).reduce((acc, f) => acc + (parseFloat(f) || 0), 0);
    const extra = Math.round((savedPrice - members) * 100) / 100;
    return extra > 0 ? String(extra) : '';
  };
  const [extraBandFee, setExtraBandFee] = useState<string>(() =>
    editingEvent ? extraBeyond(editingEvent.memberFeeMap) : ds?.extraBandFee ?? '',
  );

  // #118: the lineup or its fees could not be read as the form opened. It stays
  // closed, and the save writes nothing on it, until "Try again" reads it.
  const [reread, setReread] = useState<EditLineup | null>(null);
  const [rereading, setRereading] = useState(false);
  const lineupUnread = isEditing && editingEvent?.lineupKnown === false && !reread;
  const opened = reread ?? editingEvent;
  const openedMemberIds = opened?.memberUserIds;
  // The read failed and this phone had a copy: the part works on it, and only
  // the admin's changes against it are sent.
  const fromCopy = isEditing && !!opened?.lineupFromCopy;
  const uidOf = (id: string) => MEMBERS.find(m => m.id === id || m.user_id === id)?.user_id || id;
  // The fees as the form holds them ("Fee TBD" switched on here means 0 for everyone).
  const lineupNow = () =>
    selectedMembers.map(id => ({
      id: uidOf(id),
      role: MEMBERS.find(m => m.id === id || m.user_id === id)?.role || 'Member',
      fee: feeTbd ? (wasFeeTbd ? opened?.memberFeeMap?.[uidOf(id)] || '0' : '0') : memberFees[id] || '0',
    }));
  const extraChange = () => (parseFloat(extraBandFee) || 0) - (parseFloat(extraBeyond(opened?.memberFeeMap)) || 0);
  const retryLineup = async () => {
    if (!editingEvent?.eventId) return;
    setRereading(true);
    const next = await readEditLineup(editingEvent.eventId);
    setRereading(false);
    if (!next.lineupKnown) return;
    const idOf = (uid: string) => MEMBERS.find(m => m.user_id === uid)?.id || uid;
    // What the admin had changed on the copy stays, on top of what was just read.
    const mine = fromCopy ? lineupChanges(opened!, lineupNow(), extraChange()) : null;
    const fees: Record<string, string> = { ...next.memberFeeMap };
    let ids = next.memberUserIds;
    mine?.rows.forEach(r => {
      if (!mine.base.includes(r.user_id) && !ids.includes(r.user_id)) ids = [...ids, r.user_id];
      fees[r.user_id] = String(r.fee);
    });
    const off = new Set(mine?.base.filter(id => !mine.rows.some(r => r.user_id === id)));
    ids = ids.filter(id => !off.has(id));
    setSelectedMembers(ids.map(idOf));
    setMemberFees(Object.fromEntries(ids.map(uid => [idOf(uid), fees[uid] || '0'])));
    if (!mine?.extra) setExtraBandFee(extraBeyond(next.memberFeeMap));
    // What was just read is not a change of the user's.
    if (!mine || (mine.base.length === 0 && mine.rows.length === 0 && !mine.extra)) rebaseEdit();
    setReread(next);
  };
  const couldNotLoadLineup = t('Couldn’t load the lineup. Saving leaves it as it is.');

  const activeAccentColor = useMemo(
    () => getEventAccentColor(eventType, modalCategory),
    [eventType, modalCategory]
  );

  const activeAccentFg = useMemo(() => {
    if (modalCategory === 'rehearsal') return 'var(--accent-rehearsal-fg)';
    if (modalCategory === 'quote') return 'var(--accent-quote-fg)';
    return 'var(--accent-gig-fg)';
  }, [modalCategory]);

  // Only who plays is paid: a fee left behind for someone off the lineup is not counted (final audit #2).
  const totalPayout = useMemo(
    () => selectedMembers.reduce((acc, id) => acc + (parseFloat(memberFees[id] ?? '') || 0), 0),
    [memberFees, selectedMembers]
  );

  const grandTotalFee = useMemo(
    () => totalPayout + (parseFloat(extraBandFee) || 0),
    [totalPayout, extraBandFee]
  );

  const calculatedDurationBadge = useMemo(() => {
    if (!details.startTime || !details.endTime) return formatDurationOption(details.duration);
    const [sh, sm] = details.startTime.split(':').map(Number);
    const [eh, em] = details.endTime.split(':').map(Number);
    if (isNaN(sh) || isNaN(sm) || isNaN(eh) || isNaN(em)) return formatDurationOption(details.duration);
    let totalMinutes = eh * 60 + em - (sh * 60 + sm);
    if (totalMinutes < 0) totalMinutes += 24 * 60;
    if (totalMinutes === 0) return formatDurationOption(details.duration);
    return formatDurationOption(totalMinutes);
  }, [details.startTime, details.endTime, details.duration]);

  const formattedDateStr = useMemo(() => {
    if (!details.date) return t('DATE TBD');
    const d = new Date(details.date + 'T00:00:00');
    if (isNaN(d.getTime())) return details.date;
    return d.toLocaleDateString(intlLocale(), {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }, [details.date, t]);

  const maxAccessibleStep = useMemo(() => {
    if (isEditing) return STEPS.length - 1;
    // What, and when and where, until there is a date.
    if (!details.date) return 1;
    return STEPS.length - 1;
  }, [isEditing, eventType, details.date]);

  const getEffectiveTitle = useCallback(() => {
    if (details.title.trim()) return details.title.trim();
    const rawLabel = eventType ? eventType.charAt(0).toUpperCase() + eventType.slice(1) : 'Event';
    // Saved as the title: English as before, otherwise in the app language.
    const typeLabel =
      getLocale() === 'en'
        ? rawLabel
        : eventType
          ? t(EVENT_TYPE_OPTIONS.find(o => o.value === eventType)?.label ?? rawLabel)
          : t('Event');
    if (details.clientName.trim()) {
      return `${typeLabel} - ${details.clientName.trim()}`;
    }
    // No title, no client: the venue names the gig ("Gig at Blue Lantern"),
    // never the placeholder "New gig" (owner, Dec 15).
    const venueName = details.venue.trim();
    if (modalCategory === 'gig' && venueName && venueName !== builtinText('TBD')) {
      return t('Gig at {venue}', { venue: venueName });
    }
    const suffix = modalCategory === 'quote' ? 'Quote' : 'Gig';
    // Avoid "Gig Gig" when the default event type is already "gig".
    if (rawLabel === suffix) return modalCategory === 'quote' ? t('New quote') : t('New gig');
    return modalCategory === 'quote' ? t('{type} Quote', { type: typeLabel }) : t('{type} Gig', { type: typeLabel });
  }, [details.title, details.clientName, details.venue, eventType, modalCategory, t]);

  // Next without a date: say a date is needed, instead of a dead button.
  const [dateNudge, setDateNudge] = useState(false);
  const handleNext = () => {
    if (step === 1 && !details.date) {
      setDateNudge(true);
      return;
    }
    if (step < STEPS.length - 1) setStep(step + 1);
    else handleCreate();
  };

  const handleBack = () => {
    if (step > 0) setStep(step - 1);
  };

  const toggleMember = (memberId: string) => {
    lineupTouchedRef.current = true;
    moneyTouchedRef.current = true;
    feeByHandRef.current.delete(memberId);
    feePricedRef.current.delete(memberId);
    delete handFeesRef.current[memberId];
    if (selectedMembers.includes(memberId)) {
      // Anyone can come off, you too: an admin who doesn't play this gig
      // still manages it (lib/eventLineup.ts).
      setSelectedMembers(prev => prev.filter(id => id !== memberId));
      const newFees = { ...memberFees };
      delete newFees[memberId];
      setMemberFees(newFees);
    } else {
      const nextSelected = [...selectedMembers, memberId];
      setSelectedMembers(nextSelected);
      const autoFee = getAutoFeeForMember(memberId, selectedMembers, pricingSettings);
      if (pricingLoadedRef.current) feePricedRef.current.add(memberId);
      else awaitingRatesRef.current.add(memberId);
      setMemberFees(prev => ({ ...prev, [memberId]: autoFee }));
    }
  };

  const updateFee = useCallback((memberId: string, amount: string) => {
    feeByHandRef.current.add(memberId);
    handFeesRef.current[memberId] = amount;
    moneyTouchedRef.current = true;
    setMemberFees(prev => ({ ...prev, [memberId]: amount }));
  }, []);

  const applyPerformancePreset = (preset: { label: string; count: number; type: PerformanceType }) => {
    lineupTouchedRef.current = true;
    moneyTouchedRef.current = true;
    setPerformanceType(preset.type);
    const newSelected = lineupPresetMembers(preset.count, MEMBERS.map(m => m.id), currentUserMemberId);
    setSelectedMembers(newSelected);
    const newFees: Record<string, string> = {};
    newSelected.forEach((id, idx) => {
      if (feeByHandRef.current.has(id) || (memberFees[id] && memberFees[id] !== '0')) {
        newFees[id] = memberFees[id] ?? handFeesRef.current[id] ?? '0';
      } else {
        newFees[id] = getAutoFeeForMember(id, newSelected.slice(0, idx), pricingSettings);
        if (pricingLoadedRef.current) feePricedRef.current.add(id);
        else awaitingRatesRef.current.add(id);
      }
    });
    setMemberFees(newFees);
  };

  const [isSaving, setIsSaving] = useState(false);
  // Opened again while it was still fading out after a save: ready to save.
  const present = useIsPresent();
  useEffect(() => (present ? undefined : () => setIsSaving(false)), [present]);

  // Rider & stage in the iPad composer (Figma iPad · 04 "New gig"): admins of
  // a band gig. Saved with the gig (AuthenticatedApp → persistComposerStage).
  const riderLineup = useMemo(
    () =>
      selectedMembers
        .map(id => MEMBERS.find(m => m.id === id || m.user_id === id))
        .filter((m): m is NonNullable<typeof m> => !!m)
        .map(m => ({ name: m.name, instrument: m.instrument || null })),
    [selectedMembers, MEMBERS],
  );
  const riderAllowed = isAdmin && !!selectedBand?.id && !isEditing && modalCategory === 'gig';
  const draftStage = useDraftStage({
    lineup: riderLineup,
    isAdmin: riderAllowed,
    units: stageUnitsFor(selectedBand),
    bandId: selectedBand?.id,
    // Dec 20 feedback 97: a draft brings its rider & stage back.
    initial: ds ? { stage: (ds.riderStage as StageData | null | undefined) ?? null, riderWanted: !!ds.riderWanted } : null,
  });
  // 307: what this gig needs. Starts as the band's last gig had it; from the first tap it is this gig's own.
  const [needsPicked, setNeedsPicked] = useState<ReadinessKey[] | null>(() => (Array.isArray(ds?.notNeeded) ? notNeededOf(ds.notNeeded) : null));
  // A residency's own answer, for its nights only.
  const [seriesPicked, setSeriesPicked] = useState<ReadinessKey[] | null>(() => (Array.isArray(ds?.seriesNotNeeded) ? notNeededOf(ds.seriesNotNeeded) : null));
  const [needsLast, setNeedsLast] = useState<ReadinessKey[]>(() => knownNotNeeded(selectedBand?.id));
  const needsBandId = riderAllowed ? selectedBand?.id : undefined;
  useEffect(() => {
    if (!needsBandId) return;
    let live = true;
    setNeedsLast(knownNotNeeded(needsBandId));
    void lastNotNeeded(needsBandId)
      .catch(() => null)
      .then((keys) => live && keys && setNeedsLast(keys));
    return () => {
      live = false;
    };
  }, [needsBandId]);
  // A rider being typed here is needed, whatever the last gig did: only a tap leaves it out.
  const riderTyped = draftStage.edited || draftStage.riderWanted;
  const needsStart = seriesPicked ?? needsLast;
  const notNeeded = needsPicked ?? (riderTyped ? needsStart.filter((k) => k !== 'rider') : needsStart);
  // A residency asks the same in its own form (over this one), for every night: a rider typed here isn't theirs.
  const seriesNotNeeded = seriesPicked ?? needsPicked ?? needsLast;
  const needsShown = riderAllowed && !residencyPreview;
  const riderOff = needsShown && notNeeded.includes('rider');
  const renderNeeds = (shown = needsShown, out = notNeeded, pick: (keys: ReadinessKey[]) => void = setNeedsPicked) =>
    shown && (
      <div className="flex flex-col gap-2" data-testid="gig-needs">
        <FieldLabel>{t('What does this gig need?')}</FieldLabel>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('What does this gig need?')}>
          {FORM_NEEDS.map((k) => {
            const on = !out.includes(k);
            return (
              <Selector key={k} size="md" selected={on} onClick={() => pick(on ? [...out, k] : out.filter((x) => x !== k))}>
                {readinessName(k, t)}
              </Selector>
            );
          })}
        </div>
        <p className="bw-body-sm text-muted-foreground">{t('Turn off what you don’t use. You can add it later.')}</p>
      </div>
    );
  /** Right above Create: what was left out, in one line. */
  const renderLeftOut = (shown = needsShown, out = notNeeded) =>
    shown && out.length > 0 && (
      <p className="bw-body-sm text-muted-foreground" data-testid="gig-left-out">
        {t('Not needed: {items}', { items: notNeededWords(out, t) })}
      </p>
    );
  // The rider & stage as edited here (not the suggestion shown before any edit).
  const editedStage = draftStage.edited ? draftStage.state.stage : null;

  const handleCreate = async () => {
    if (isSaving) return;
    setSaveError(null);
    // The gig has a setlist, and this form does not hold it as it is saved
    // (the load failed, has not come back yet, or was skipped): songs sent
    // now would replace all of it, unchecked. Nothing is saved (Codex C1).
    const setlistUnknown = isEditing && !!editingSetlistId && !savedSetlistRef.current;
    if (setlistUnknown && setSongCount(setlist) > 0) {
      setSaveError(t('The setlist could not be loaded. Close and reopen the gig.'));
      return;
    }
    const fallbackTitle = getEffectiveTitle();

    const membersWithUserIds = (lineupUnread ? [] : selectedMembers).map(id => {
      const member = MEMBERS.find(m => m.id === id || m.user_id === id);
      return {
        id: member?.user_id || id,
        memberId: id,
        fee: feeTbd ? '0' : memberFees[id] || '0',
        name: member?.name || 'Unknown',
        role: member?.role || 'Member',
      };
    });

    const eventData = {
      details: {
        ...details,
        // Saved only when set by hand (247); otherwise the times say it.
        duration: durationManual ? details.duration : null,
        title: fallbackTitle,
        time: details.startTime,
        // Final total audit #2: the money left alone keeps the saved fee (a
        // residency night's venue fee is not the musicians' total).
        pay: lineupUnread
          ? String(savedPrice)
          : feeTbd
          ? '0'
          : isEditing && !moneyTouchedRef.current && !wasFeeTbd
            ? String(savedPrice)
            : // Urgent 12-20 #71: an edit brought to $0 saves 0, not the old fee.
              String(isEditing ? grandTotalFee : grandTotalFee || details.pay || '0'),
      },
      eventType: (eventType || (modalCategory === 'quote' ? 'wedding' : 'club')) as EventType,
      _originalEventType: editingEvent?.eventType || eventType || 'club',
      // The lineup this edit started from: only the change from it is
      // saved, online and from the offline queue (Codex review 12-13 A3).
      // Always, also when the lineup could not be read (re-review M1): without it
      // the save removes everyone not in the form.
      ...(isEditing && openedMemberIds ? { _loadedMemberIds: [...openedMemberIds], _loadedMemberFees: { ...opened?.memberFeeMap } } : {}),
      // Unread: no lineup is sent at all, and nobody is "kept meanwhile" (L5).
      ...(lineupUnread ? { _lineupKnown: false } : {}),
      // On a copy: only what was changed against it is written.
      ...(fromCopy ? { _lineupChanges: lineupChanges(opened!, lineupNow(), feeTbd ? 0 : extraChange(), currentUserId) } : {}),
      performanceType,
      setting: isEditing && !settingTouchedRef.current ? (editingEvent?.indoorOutdoor ?? null) : setting,
      members: membersWithUserIds,
      audienceIds: membersWithUserIds.map(m => m.id),
      // Everyone taken off on purpose (an empty lineup alone means "unchanged").
      _lineupCleared: !lineupUnread && lineupCleared(isEditing, reread?.memberUserIds.length ?? initialLineupCount, membersWithUserIds.length),
      setlist,
      // Every song removed from a saved setlist: empty it (no songs alone means "unchanged").
      // A setlist that never loaded is never "emptied": no songs leaves it as it is.
      _setlistCleared: isEditing && !setlistUnknown && savedSongCountRef.current > 0 && setSongCount(setlist) === 0,
      // No setlist when the gig was opened: a setlist someone adds meanwhile is never written over (B3).
      _setlistExpected: isEditing ? (editingSetlistId ? savedSetlistRef.current : savedSetlistRef.current ?? { id: null, songs: [] }) : null,
      // A task typed but not yet added with the button still counts.
      tasks: newTaskText.trim()
        ? [...tasks, { uid: `t-${Date.now()}`, title: newTaskText.trim(), completed: false }]
        : tasks,
      _originalTaskIds: originalTaskIds,
      notes,
      feeTbd: modalCategory === 'gig' ? feeTbd : false,
      _wasFeeTbd: wasFeeTbd,
      status: modalCategory === 'quote' ? 'tentative' : 'confirmed',
      ...(needsShown ? { notNeeded } : {}),
      // Rider & stage turned off: what was typed in it stays in the form, not on the gig.
      ...(riderOff
        ? {}
        : riderAllowed && composerLayout.composer && (draftStage.pending || draftStage.riderWanted)
          ? { _stage: draftStage.pending, _createRider: draftStage.riderWanted }
          : riderAllowed && draftStage.pending
            ? // Phone wizard, solo gig: its own setup over the band rider's copy (208).
              { _stage: draftStage.pending, _createRider: false }
            : {}),
      ...(isEditing && editingEvent
        ? {
            _editing: true, _editingEventId: editingEvent.eventId, _editingLocalId: editingEvent.id,
            _openedForm: {
              details: { ...openedDetails, duration: editingEvent.performanceMinutes ?? null, time: openedDetails.startTime },
              notes: editingEvent.notes || '',
              setting: editingEvent.indoorOutdoor ?? null,
            },
          }
        : {}),
    };
    setIsSaving(true);
    let saved: boolean | void;
    try {
      saved = await onCreate(eventData);
    } catch (err) {
      console.error('[gig] save failed:', err);
      saved = false;
    }
    // Saved, it stays "saving" until the app closes it: a move that waits for the
    // save must not get the draft question in between, and leave with it.
    if (saved === false) {
      setIsSaving(false);
      // Not saved: the form stays open, and a new gig is also kept in Drafts.
      if (draftsEnabled) persistDraft();
      return false;
    }
    doneRef.current = true;
    deleteEventDraft(draftIdRef.current);
    if (needsShown) rememberNotNeeded(selectedBand?.id, notNeeded);
    // The next gig starts from this lineup.
    if (!isEditing && modalCategory === 'gig' && selectedMembers.length > 0) rememberGigLineup(selectedBand?.id, selectedMembers);
    return true;
  };

  // ── Drafts ──────────────────────────────────────────────────
  // What the user typed (fees filled in automatically don't count).
  const draftState = {
    step,
    wizard: CREATE_WIZARD_LAYOUT,
    eventType,
    performanceType,
    setting,
    details,
    titleManuallyEdited,
    durationManual,
    selectedMembers,
    memberFees,
    setlist,
    tasks,
    newTaskText,
    notes,
    extraBandFee,
    feeTbd,
    // Dec 20 feedback 97, 98: the rider & stage and the residency being typed.
    riderStage: editedStage,
    riderWanted: draftStage.riderWanted,
    ...(needsPicked ? { notNeeded: needsPicked } : {}),
    ...(seriesPicked ? { seriesNotNeeded: seriesPicked } : {}),
    residency: residencyValue,
  };
  const typedSnapshot = JSON.stringify({
    eventType,
    performanceType,
    setting,
    details: { ...details, duration: durationManual ? details.duration : undefined },
    members: [...selectedMembers].sort(),
    setlist: setlist.map((s: any) => [s.title, (s.songs || []).map((sg: any) => sg.songId || sg.title)]),
    tasks: tasks.map((t: any) => t.title),
    newTaskText: newTaskText.trim(),
    notes: notes.trim(),
    extraBandFee,
    feeTbd,
    stage: editedStage,
    riderWanted: draftStage.riderWanted,
    needs: [needsPicked, seriesPicked],
    residency: residencyValue,
  });
  if (baselineRef.current === null) baselineRef.current = typedSnapshot;
  // The band's usual lineup arrived on an untouched form: it is the new starting point.
  if (rebaseDirtyRef.current) {
    rebaseDirtyRef.current = false;
    baselineRef.current = typedSnapshot;
  }
  lastSnapshotRef.current = typedSnapshot;
  const isDirty = typedSnapshot !== baselineRef.current;
  if (editBaselineRef.current === null) editBaselineRef.current = typedSnapshot;
  const editDirty = isEditing && typedSnapshot !== editBaselineRef.current;
  editDirtyRef.current = editDirty;
  const [editLeaveOpen, setEditLeaveOpen] = useState(false);
  // Edit event: Close / Cancel / Back with changes not saved asks first.
  const requestEditClose = () => (editDirty ? setEditLeaveOpen(true) : onClose());
  useSystemBack(editDirty, () => {
    if (editLeaveOpen) setEditLeaveOpen(false);
    else if (savedSetlistsOpen) setSavedSetlistsOpen(false);
    else if (songPickerOpen) {
      setSongPickerOpen(false);
      setSongPickerTargetSet(null);
    } else setEditLeaveOpen(true);
    return true;
  });
  // Dec 20 feedback 94/302: the tab bar, the menu or a notification asks
  // first too (runGuarded); while it saves, the move waits.
  // Review: the same question as Close (with Save); Discard closes the form
  // without reopening the event, and the move goes on.
  const editNavGuard = useLeaveGuard({
    dirty: editDirty,
    busy: isSaving,
    onSave: async () => (await handleCreate()) === true,
    title: t('Save your changes?'),
    onLeave: onDismiss ?? onClose,
  });
  const draftsEnabled = !isEditing && modalCategory === 'gig' && !!currentUserId;
  const [leaveOpen, setLeaveOpen] = useState(false);
  // "Save draft" on a device that can't store it: the question stays, with the reason.
  const [draftNotStored, setDraftNotStored] = useState(false);
  useEffect(() => {
    if (!leaveOpen) setDraftNotStored(false);
  }, [leaveOpen]);

  // Dec 20 feedback 24: the draft keeps itself while the gig is typed (a
  // moment after each change, and at once when the page is hidden or
  // reloaded), so a reload or the phone closing the app finds it on Home.
  const autosavedRef = useRef(false);
  /** Created, saved as a draft or discarded: nothing more is kept. */
  const doneRef = useRef(false);
  // Navigation that asked (runGuarded): where to go after Save draft or Discard.
  const navLeaveRef = useRef<WaitingMove | null>(null);

  requestCloseRef.current = () => {
    if (draftsEnabled && isDirty) setLeaveOpen(true);
    else {
      // Typed and then put back as it was: no autosaved draft of a half-way state.
      if (draftsEnabled && autosavedRef.current && !doneRef.current) {
        if (draft) persistRef.current();
        else deleteEventDraft(draftIdRef.current);
      }
      onClose();
    }
  };

  // One id for this form: a draft kept after a failed save is replaced, not
  // duplicated, and removed once the gig is saved.
  const draftIdRef = useRef<string | null>(draft?.id ?? null);

  /** False: the device can't store it. */
  const persistDraft = (): boolean => {
    if (!currentUserId) return false;
    if (!draftIdRef.current) draftIdRef.current = newDraftId();
    return saveEventDraft({
      id: draftIdRef.current,
      userId: currentUserId,
      bandId: selectedBand?.id ?? null,
      title: getEffectiveTitle(),
      date: details.date || undefined,
      venue: details.venue || undefined,
      eventType,
      // A fee left empty because the band has no rates isn't one emptied by hand: back on the
      // draft with the rates set, it takes them (review, Dec 22).
      state: { ...draftState, memberFees: Object.fromEntries(Object.entries(memberFees).filter(([id, fee]) => fee !== '' || feeByHandRef.current.has(id))) },
    }) !== null;
  };

  const persistRef = useRef(persistDraft);
  persistRef.current = persistDraft;
  const autosave = () => {
    if (doneRef.current) return;
    persistRef.current();
    autosavedRef.current = true;
  };
  const autosaveRef = useRef(autosave);
  autosaveRef.current = autosave;
  const keepDraft = draftsEnabled && isDirty;
  useEffect(() => {
    if (!keepDraft) return;
    const timer = setTimeout(() => autosaveRef.current(), 800);
    return () => clearTimeout(timer);
  }, [keepDraft, typedSnapshot]);
  useEffect(() => {
    if (!keepDraft) return;
    const flush = () => autosaveRef.current();
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    // The browser asks before a reload or closing the tab (and the draft is kept).
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      flush();
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [keepDraft]);
  // The tab bar, a notification, another row: the same question first.
  useUnsavedGuard(keepDraft, (proceed, cancel) => {
    navLeaveRef.current?.cancel();
    navLeaveRef.current = { proceed, cancel, afterSave: isSaving };
    if (!isSaving) setLeaveOpen(true);
  });
  useMoveAfterSave(isSaving, navLeaveRef, () => setLeaveOpen(true));
  const keepEditing = () => {
    setLeaveOpen(false);
    const nav = navLeaveRef.current;
    navLeaveRef.current = null;
    nav?.cancel();
  };
  const leaveForNav = () => {
    const nav = navLeaveRef.current;
    navLeaveRef.current = null;
    nav?.proceed();
  };

  const handleSaveDraft = () => {
    if (!currentUserId) return;
    if (!persistDraft()) {
      setDraftNotStored(true);
      setLeaveOpen(true);
      return;
    }
    doneRef.current = true;
    haptic.confirm();
    setLeaveOpen(false);
    onClose();
    leaveForNav();
  };

  const handleDiscardDraft = () => {
    // Reopened from a draft: throwing it away removes it from Drafts too.
    deleteEventDraft(draftIdRef.current);
    doneRef.current = true;
    setLeaveOpen(false);
    onClose();
    leaveForNav();
  };

  // Android Back: the leave sheet first, then the song picker, then close.
  // Tablet composer: the sheet open over it (setlist, tasks, logistics).
  const [composerSheet, setComposerSheet] = useState<null | 'setlist' | 'rider' | 'tasks' | 'logistics'>(null);
  useSystemBack(!isEditing && eventType !== 'rehearsal', () => {
    if (leaveOpen) keepEditing();
    else if (songPickerOpen) {
      setSongPickerOpen(false);
      setSongPickerTargetSet(null);
    } else if (composerSheet) setComposerSheet(null);
    else requestClose();
    return true;
  });

  // iPad (Figma iPad · 04 "New gig"): every step on one screen, with a live
  // preview. Only a new gig on a tablet-sized window; phones and the iPhone
  // Duo keep the step wizard. Same state and save as the steps.
  const composerLayout = useComposerLayout();
  const composerOn = composerLayout.composer && !isEditing && modalCategory === 'gig' && eventType !== 'rehearsal';
  const composerFree = useBandFreeDays({
    bandId: selectedBand?.id,
    from: details.date,
    to: details.date,
    start: details.startTime,
    end: details.endTime,
    // The phone wizard shows the picked day's count under the date too.
    enabled: !isEditing && modalCategory === 'gig' && !!details.date,
  });

  // iPhone Duo book layout (Figma "Duo · 04"): the leading page shows
  // the gig as it will be saved, filling in as the user types, on every step
  // (it left after When and where, and Home showed there: 12-22).
  // Called before the rehearsal passthrough so the hook order never changes.
  // In Laptop pose the same preview fills the Display under the header on
  // every step (the fields are on the Deck), like the quote wizard's desk.
  const laptopPose = useLaptopPose();
  // 250: while the residency form is open, the preview shows the residency.
  const residencyNames = residencyPreview
    ? residencyPreview.memberIds.map((u) => MEMBERS.find((m) => m.user_id === u)?.name).filter((n): n is string => !!n)
    : [];
  const gigPreview = residencyPreview ? (
    <LiveGigPreview
      kindLabel={t('Residency')}
      title={residencyPreview.venue.trim() || t('New residency')}
      dateLabel={residencyPreview.datesLabel}
      timeLabel={clockRange(residencyPreview.startTime, residencyPreview.endTime) || null}
      venue={residencyPreview.venue}
      city={residencyPreview.city}
      lineupCount={residencyPreview.memberIds.length}
      lineupNames={residencyNames}
      accent={activeAccentColor}
      accentFg={activeAccentFg}
    />
  ) : (
    <LiveGigPreview
      kindLabel={modalCategory === 'quote' ? t('Quote') : t('Gig')}
      typeLabel={eventType ? eventTypeLabels[eventType]?.label ?? eventType : null}
      settingLabel={setting}
      title={getEffectiveTitle()}
      dateLabel={details.date ? formattedDateStr : null}
      timeLabel={clockRange(details.startTime, details.endTime) || null}
      venue={details.venue}
      city={details.city}
      lineupCount={selectedMembers.length}
      lineupNames={selectedMembers
        .map(id => MEMBERS.find(m => m.id === id || m.user_id === id)?.name)
        .filter((n): n is string => !!n)}
      fee={isAdmin && grandTotalFee > 0 ? `${currencySymbol}${grandTotalFee.toLocaleString(intlLocale())}` : null}
      accent={activeAccentColor}
      accentFg={activeAccentFg}
    />
  );
  const previewBeside = useLeadingCompanion(gigPreview, !isEditing && eventType !== 'rehearsal' && !composerOn);

  // Members never see quotes (the effect above closes the wizard). This sits
  // after every hook above so the hook order never changes with the role.
  if (!isAdmin && modalCategory === 'quote') {
    return null;
  }

  // --- Rehearsal passthrough ---
  if (eventType === 'rehearsal') {
    if (!isAdmin) return null; // redirected to ProposeRehearsalModal (effect above)
    return (
      <RehearsalCreationWizard
        onClose={onClose}
        onDismiss={onDismiss}
        onCreate={onCreate}
        editingEvent={editingEvent}
        onOpenPollBuilder={onOpenPollBuilder}
        existingEvents={existingEvents}
        draft={draft}
        initialTasks={initialTasks}
        initialDate={initialDate}
        forGig={forGig}
      />
    );
  }

  // --- Inline Song & Setlist Handlers for Review Step ---
  // A song is in the setlist once: one picked from another set moves to this one.
  const newWizardSet = () => ({ uid: `set-${Date.now()}`, title: '', songs: [] as any[] });
  const pickedAsSongs = (picked: PickedSong[]) =>
    picked.map(p => ({
      uid: newRowKey('song'),
      title: p.title,
      artist: p.artist,
      songId: p.id,
    }));
  const handlePickedSong = (picked: PickedSong) => {
    setSetlist(prev => addSongsToSet(prev, songPickerTargetSet, pickedAsSongs([picked]), newWizardSet));
  };

  const handleRemovedSongs = (songIds: string[]) => {
    setSetlist(prev => {
      const target = prev.find((s: any) => s.uid === songPickerTargetSet) || prev[0];
      return target ? prev.map((s: any) => (s.uid === target.uid ? removeSongsFromSets([s], songIds)[0] : s)) : prev;
    });
  };

  const handlePickedMultipleSongs = (picked: PickedSong[]) => {
    setSetlist(prev => addSongsToSet(prev, songPickerTargetSet, pickedAsSongs(picked), newWizardSet));
    setSongPickerOpen(false);
    setSongPickerTargetSet(null);
  };

  const loadSavedSetlist = async (sl: Setlist) => {
    const { data, error } = await getSetlist(sl.id);
    if (error) {
      setLibraryError(userMessage(error, t('Couldn’t load “{name}”. {error}', { name: sl.name, error: '' }).trim()));
      return;
    }
    setLibraryError(null);
    if (!data?.songs?.length) return;

    setSetlist(setsFromSetlistSongs(data.songs, (n) => t('Set {n}', { n })));
  };

  /** New set at the end; the picker opens for it. */
  const addSet = () => {
    const set = newWizardSet();
    setSetlist(prev => [...prev, set]);
    openSongPicker(set.uid);
  };

  const removeSongFromSet = (setUid: string, songUid: string) => {
    setSetlist(prev =>
      prev.map(s =>
        s.uid === setUid
          ? { ...s, songs: (s.songs || []).filter((song: any) => song.uid !== songUid) }
          : s
      )
    );
  };

  // Plain values, not hooks: this code runs after the rehearsal passthrough.
  const totalSongCount = setlist.reduce((acc: number, s: any) => acc + (s.songs || []).length, 0);
  // Play numbers (01, 02, …) run across sets, as on the gig detail and in Stage mode.
  const setStarts = setStartNumbers(setlist);
  const reorderHint =
    isAdmin && totalSongCount > 1 ? (
      <p className="bw-label-xs text-muted-foreground">{t('Long-press a song and drag to reorder')}</p>
    ) : null;

  const handleAddNewTask = () => {
    if (!newTaskText.trim()) return;
    setTasks(prev => [
      ...prev,
      {
        uid: `t-${Date.now()}`,
        title: newTaskText.trim(),
        completed: false,
      },
    ]);
    setNewTaskText('');
  };

  const warnField = (field: string) => {
    if (!isEditing) return false;
    if (!editingWarnings.includes(field)) return false;
    if (field === 'members' && selectedMembers.length > 0) return false;
    if (field === 'venue' && details.venue && details.venue !== 'TBD') return false;
    if (field === 'date' && details.date) return false;
    if (field === 'fee' && details.pay && details.pay !== '0') return false;
    return true;
  };

  // ── Shared field blocks (wizard steps and edit view) ─────────
  const selectEventType = (value: EventType) => {
    setEventType(value);
    if (!titleManuallyEdited) {
      const typeLabel = value.charAt(0).toUpperCase() + value.slice(1);
      const title = details.clientName ? `${typeLabel} - ${details.clientName}` : '';
      setDetails(prev => ({ ...prev, title }));
    }
  };

  const handleClientChange = (val: string) => {
    setDetails(prev => ({ ...prev, clientName: val }));
    if (!titleManuallyEdited) {
      const typeLabel = eventType ? eventType.charAt(0).toUpperCase() + eventType.slice(1) : 'Event';
      const title = val ? `${typeLabel} - ${val}` : '';
      setDetails(prev => ({ ...prev, title }));
    }
  };

  const handleTitleChange = (val: string) => {
    setDetails(prev => ({ ...prev, title: val }));
    setTitleManuallyEdited(true);
  };

  const lineupPresets = [
    { label: t('Solo'), count: 1, type: 'solo' as PerformanceType },
    { label: t('Duo'), count: 2, type: 'duo' as PerformanceType },
    { label: t('Trio'), count: 3, type: 'trio' as PerformanceType },
    { label: t('Full band'), count: MEMBERS.length || 1, type: 'full_band' as PerformanceType },
  ];
  // Selected only on an exact lineup match (lib/lineupPresets), not a count.
  const selectedPreset = selectedLineupPreset(
    lineupPresets,
    selectedMembers.map(id => MEMBERS.find(m => m.id === id || m.user_id === id)?.id ?? id),
    MEMBERS.map(m => m.id),
    currentUserMemberId,
    performanceType,
  );

  const activeServices = (pricingSettings.custom_services || []).filter(s => s.is_active);

  // One compact chip row (as in the tablet composer), not seven big cards
  // that filled the first screen before "who's playing" (owner, Dec 15).
  const renderEventTypeGrid = () => (
    <div className="flex flex-col gap-2">
      <FieldLabel>{t('Event type')}</FieldLabel>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Event type')}>
        {EVENT_TYPE_OPTIONS.map(opt => (
          <Selector
            key={opt.value}
            size="md"
            selected={eventType === opt.value}
            onClick={() => selectEventType(opt.value)}
          >
            {eventTypeLabels[opt.value]?.label ?? opt.label}
          </Selector>
        ))}
      </div>
    </div>
  );

  const renderTitleField = () => (
    <PillField
      label={t('Event title')}
      value={details.title}
      onChange={e => handleTitleChange(e.target.value)}
      placeholder={getEffectiveTitle()}
    />
  );

  const renderClientField = () => (
    <PillField
      label={t('Client / promoter')}
      icon={<User className="w-5 h-5" />}
      value={details.clientName}
      onChange={e => handleClientChange(e.target.value)}
      placeholder={t('e.g. Sarah Miller or Brooklyn Bowl')}
    />
  );

  const renderPresets = () => (
    <div className="flex flex-col gap-2">
      <FieldLabel>{t("Who’s playing")}</FieldLabel>
      <div className="flex flex-wrap gap-2">
        {lineupPresets.map(preset => (
          <Selector
            key={preset.label}
            size="md"
            selected={selectedPreset === preset.type}
            onClick={() => applyPerformancePreset(preset)}
          >
            {preset.label}
          </Selector>
        ))}
      </div>
    </div>
  );

  const renderRosterRows = () => (
    <div className="flex flex-col">
      {MEMBERS.map(member => {
        const isSelected = selectedMembers.includes(member.id);
        const isCurrentUser = member.id === currentUserMemberId;
        const showFee = isSelected && isAdmin && !feeTbd;

        return (
          <div key={member.id} className="flex items-center gap-3 py-2 min-h-[57px]">
            <div
              role="checkbox"
              aria-checked={isSelected}
              tabIndex={0}
              onClick={() => toggleMember(member.id)}
              onKeyDown={(e) => {
                if (e.key !== ' ' && e.key !== 'Enter') return;
                e.preventDefault();
                toggleMember(member.id);
              }}
              className="flex items-center gap-3 min-w-0 flex-1 rounded-[12px] outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
            >
              {/* Part U · U1.4: a picked member is the inverse surface (DotCheckbox's default), not lime. */}
              <DotCheckbox checked={isSelected} inactiveColor="var(--dot-mid)" />
              <MemberAvatar initials={member.initials} />
              <div className="min-w-0 flex flex-col">
                <span className={cn('bw-label-md truncate', isSelected ? 'text-foreground' : 'text-muted-foreground')}>
                  {member.name}
                </span>
                <span className="bw-body-sm text-muted-foreground truncate">
                  {(() => {
                    // The instrument says who they are here; the raw band role ("admin") is a fallback, translated.
                    const role = member.instrument ? instrumentText(member.instrument) : member.role === 'admin' ? t('Admin') : t('Member');
                    return isCurrentUser ? t('You · {role}', { role }) : role;
                  })()}
                </span>
              </div>
            </div>

            {showFee && (
              <label className="flex items-center gap-1 h-10 px-3 rounded-full bg-field border border-border focus-within:border-foreground shrink-0 cursor-text">
                <span className="bw-body-md text-muted-foreground">{currencySymbol}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  aria-label={t('Fee for {name}', { name: member.name })}
                  value={memberFees[member.id] || ''}
                  onChange={e => updateFee(member.id, e.target.value)}
                  placeholder={getAutoFeeForMember(member.id, selectedMembers, pricingSettings) || '0'}
                  className="w-14 bg-transparent text-right bw-label-md text-foreground placeholder:text-muted-foreground/60 focus:outline-none"
                />
              </label>
            )}
          </div>
        );
      })}
      {/* Nobody set this band's rates: said where the fees go, until one is typed. */}
      {isAdmin && !feeTbd && ratesNeverSet(pricingSettings) && selectedMembers.length > 0 && totalPayout === 0 && (
        <p className="bw-body-sm text-muted-foreground pt-1" data-testid="no-fees-yet">
          {t('No fees yet. Type them here, or set your usual rates in Settings.')}
        </p>
      )}
    </div>
  );

  const renderExtraFee = (withTbd = true) =>
    isAdmin && (
      <div className="flex flex-col gap-3">
        {modalCategory === 'gig' && withTbd && (
          <Selector
            selected={feeTbd}
            onClick={() => setFeeTbd(v => !v)}
            aria-pressed={feeTbd}
          >
            {t('Fee to be discussed (TBD)')}
          </Selector>
        )}
        {feeTbd && (
          <span className="bw-body-sm text-muted-foreground">
            {t('The gig is confirmed on the calendar; set the fees once the deal is closed.')}
          </span>
        )}
        {!feeTbd && <>
        <PillField
          label={t('Extra band fee / services')}
          type="number"
          inputMode="decimal"
          icon={<span className="bw-body-lg text-muted-foreground w-5 text-center">{currencySymbol}</span>}
          value={extraBandFee}
          onChange={e => {
            moneyTouchedRef.current = true;
            setExtraBandFee(e.target.value);
          }}
          placeholder="0"
        />
        <span className="bw-body-sm text-muted-foreground -mt-1">
          {t("On top of the musicians’ fees: what the band keeps for gear, travel or extras. Members don’t see it.")}
        </span>
        {activeServices.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {activeServices.map(service => (
              <Selector
                key={service.id}
                size="sm"
                selected={false}
                onClick={() => {
                  const current = parseFloat(extraBandFee) || 0;
                  moneyTouchedRef.current = true;
                  setExtraBandFee(String(current + service.price));
                }}
              >
                + {service.name} ({currencySymbol}
                {service.price})
              </Selector>
            ))}
          </div>
        )}
        </>}
      </div>
    );

  const renderVenueField = (placeholder: string) => (
    <div className="flex flex-col gap-2">
      <FieldLabel>{t('Venue / location')}</FieldLabel>
      <div className="relative">
        <MapPin className="w-5 h-5 absolute left-4 top-4 z-[1] pointer-events-none text-foreground" />
        <VenueAutocomplete
          value={details.venue}
          onChange={val => setDetails(prev => ({ ...prev, venue: val }))}
          onSelect={place => {
            const { location, isNamedPlace } = venueFields(place);
            setDetails(prev => ({
              ...prev,
              venue: location,
              // The street is the venue itself when the pick is just an address.
              address: isNamedPlace ? place.address || '' : '',
              ...(place.city ? { city: place.city } : {}),
              ...(place.state ? { province: place.state } : {}),
              ...(place.postcode ? { zip: place.postcode } : {}),
              ...(place.country ? { country: place.country } : {}),
            }));
          }}
          placeholder={placeholder}
          className="h-[52px] pl-12 pr-10 pb-0 rounded-full bg-field border border-border text-foreground text-lg font-medium normal-case placeholder:text-muted-foreground/60 focus:border-2 focus:border-foreground"
        />
      </div>
    </div>
  );

  const pickedDayFree = !isEditing && details.date ? composerFree?.get(details.date) ?? null : null;
  // 258: a band event's new day or start time asks the lineup's yes again
  // (server-side, owner 12-16): said here before Save.
  const reask = editingEvent
    ? asksLineupAgain(
        { band_id: (editingEvent as { band_id?: string | null }).band_id ?? selectedBand?.id, status: editingEvent.status, eventType: editingEvent.eventType, cancelled: editingEvent.cancelled },
        { date: editingEvent.date, startTime: editStartTime(editingEvent) },
        { date: details.date, startTime: details.startTime },
        todayLocal(),
      )
    : null;
  const reaskNote = reask ? (
    <p className="bw-body-sm text-muted-foreground" role="note" data-testid="date-reask-note">
      {reaskWords(t, reask)}
    </p>
  ) : null;
  const renderDateField = () => (
    <div className="flex flex-col gap-2">
      <FieldLabel>{t('Event date')}</FieldLabel>
      {!details.date && !isEditing ? (
        // No date yet: the calendar is open, one tap picks the day.
        <InlineMonthCalendar
          value={details.date}
          onChange={d => {
            setDateNudge(false);
            setDetails(prev => ({ ...prev, date: d }));
          }}
          events={pickerEvents}
          accent={activeAccentColor}
          accentFg={activeAccentFg}
        />
      ) : (
      <DatePicker
        value={details.date}
        onChange={d => setDetails(prev => ({ ...prev, date: d }))}
        accentColor={activeAccentColor}
        placeholder={t('Select event date')}
        className={PICKER_FIELD}
        events={pickerEvents}
        availability={{ bandId: selectedBand?.id, start: details.startTime, end: details.endTime, excludeEventId: editingEvent?.eventId }}
      />
      )}
      {pickedDayFree && (
        <p className={cn('bw-label-xs flex items-center gap-2', freeTone(pickedDayFree))} aria-live="polite">
          <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
          {heatLevel(pickedDayFree) === 4
            ? t('{free} of {total} free · no conflicts', { free: pickedDayFree.free, total: pickedDayFree.total })
            : t('{free} of {total} free', { free: pickedDayFree.free, total: pickedDayFree.total })}
        </p>
      )}
    </div>
  );

  // Figma "Picker / Time" overline: "Gig · Sat 12 Dec".
  const timeOverline = (() => {
    const kindLabel = modalCategory === 'quote' ? t('Quote') : t('Gig');
    const d = details.date ? new Date(details.date + 'T00:00:00') : null;
    if (!d || isNaN(d.getTime())) return kindLabel;
    return `${kindLabel} · ${d.toLocaleDateString(intlLocale(), { weekday: 'short', day: 'numeric', month: 'short' })}`;
  })();

  const renderTimeFields = () => (
    <div className="flex flex-col gap-4">
    <div className="grid grid-cols-2 gap-3">
      <div className="flex flex-col gap-2 min-w-0">
        <FieldLabel htmlFor="cem-start-time">{t('Start time')}</FieldLabel>
        <TimePicker
          id="cem-start-time"
          value={details.startTime}
          allowEmpty={startTimeOptional}
          emptyLabel={t('Add')}
          onChange={val => setDetails(prev => ({ ...prev, startTime: val }))}
          accentColor={activeAccentColor}
          textSize="text-lg"
          showIcon
          className={PICKER_FIELD}
          overline={timeOverline}
        />
      </div>
      <div className="flex flex-col gap-2 min-w-0">
        <FieldLabel htmlFor="cem-end-time" trailing={<span className="bw-label-sm text-foreground">{calculatedDurationBadge}</span>}>
          {t('End time')}
        </FieldLabel>
        <TimePicker
          id="cem-end-time"
          value={details.endTime}
          allowEmpty={endTimeOptional}
          emptyLabel={t('Add')}
          onChange={val => setDetails(prev => ({ ...prev, endTime: val }))}
          accentColor={activeAccentColor}
          align="end"
          textSize="text-lg"
          showIcon
          className={PICKER_FIELD}
          overline={timeOverline}
        />
      </div>
    </div>
    {reaskNote}
    {renderCallTimes()}
    </div>
  );

  // Call times: shown on the event and the member's Home card.
  const renderCallTimes = () => (
    <div className="grid grid-cols-2 gap-3">
      <div className="flex flex-col gap-2 min-w-0">
        <FieldLabel htmlFor="cem-loadin-time">{t('Load-in (optional)')}</FieldLabel>
        <TimePicker
          id="cem-loadin-time"
          value={details.loadInTime}
          onChange={val => setDetails(prev => ({ ...prev, loadInTime: val }))}
          accentColor={activeAccentColor}
          textSize="text-lg"
          showIcon
          allowEmpty
          emptyLabel={t('Add')}
          className={PICKER_FIELD}
          overline={timeOverline}
        />
      </div>
      <div className="flex flex-col gap-2 min-w-0">
        <FieldLabel htmlFor="cem-soundcheck-time">{t('Soundcheck (optional)')}</FieldLabel>
        <TimePicker
          id="cem-soundcheck-time"
          value={details.soundcheckTime}
          onChange={val => setDetails(prev => ({ ...prev, soundcheckTime: val }))}
          accentColor={activeAccentColor}
          align="end"
          textSize="text-lg"
          showIcon
          allowEmpty
          emptyLabel={t('Add')}
          className={PICKER_FIELD}
          overline={timeOverline}
        />
      </div>
    </div>
  );

  const renderSettingField = () => (
    <div className="flex flex-col gap-2">
      <FieldLabel>{t('Setting')}</FieldLabel>
      <div className="flex gap-2">
        <Selector size="md" selected={setting === 'indoor'} onClick={() => setSetting('indoor')}>
          {t('Indoor')}
        </Selector>
        <Selector size="md" selected={setting === 'outdoor'} onClick={() => setSetting('outdoor')}>
          {t('Outdoor')}
        </Selector>
      </div>
    </div>
  );

  const renderGuestsField = (label: string) => (
    <div className="flex flex-col gap-2">
      <PillField
        label={label}
        type="number"
        inputMode="numeric"
        min={0}
        placeholder={t('Not set')}
        value={details.guests > 0 ? String(details.guests) : ''}
        onChange={e => {
          const n = parseInt(e.target.value, 10);
          setDetails(prev => ({ ...prev, guests: Number.isFinite(n) && n > 0 ? n : 0 }));
        }}
      />
      <div className="flex flex-wrap gap-2">
        {[50, 100, 150, 200, 300].map(n => (
          <Selector
            key={n}
            size="sm"
            selected={details.guests === n}
            onClick={() => setDetails(prev => ({ ...prev, guests: n }))}
          >
            {String(n)}
          </Selector>
        ))}
      </div>
    </div>
  );

  const renderDurationField = (label: string) => {
    const tooLong = longerThanWindow(details.duration, details.startTime, details.endTime);
    const w = windowMinutes(details.startTime, details.endTime);
    return (
      <div className="flex flex-col gap-2">
        <PillField
          label={label}
          type="number"
          inputMode="numeric"
          min={0}
          step={5}
          data-testid="performance-minutes"
          value={String(details.duration)}
          trailing={<span className="bw-label-sm text-muted-foreground">{t('min')} · {durationLabel(details.duration, t)}</span>}
          onChange={e => {
            const n = parseInt(e.target.value, 10);
            setDurationManual(true);
            setDetails(prev => ({ ...prev, duration: Number.isFinite(n) && n >= 0 ? n : 0 }));
          }}
        />
        {tooLong && w != null && (
          <p className="bw-body-sm text-muted-foreground" aria-live="polite">
            {t('Longer than the time from start to end ({window}).', { window: durationLabel(w, t) })}
          </p>
        )}
      </div>
    );
  };

  const renderTaskInput = () => (
    <div className="flex items-center gap-2">
      <PillField
        label={t('New task')}
        hideLabel
        className="flex-1"
        value={newTaskText}
        onChange={e => setNewTaskText(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault();
            handleAddNewTask();
          }
        }}
        placeholder={t('Add a preparation task...')}
      />
      <PillButton variant="primary" size="md" fullWidth={false} onClick={handleAddNewTask} disabled={!newTaskText.trim()}>
        {t('Add')}
      </PillButton>
    </div>
  );

  const renderNotesField = (label: string, placeholder: string) => (
    <div className="flex flex-col gap-2">
      <FieldLabel htmlFor="event-band-notes">{label}</FieldLabel>
      <textarea
        id="event-band-notes"
        value={notes}
        onChange={e => setNotes(e.target.value)}
        placeholder={placeholder}
        rows={3}
        className="w-full rounded-[24px] bg-field border border-border p-4 bw-body-md text-foreground placeholder:text-muted-foreground/60 resize-none focus:outline-none focus:border-2 focus:border-foreground"
      />
    </div>
  );

  function openSongPicker(setUid: string | null) {
    if (!setlistEditable) return;
    setSongPickerTargetSet(setUid);
    setSongPickerOpen(true);
  }
  // The sets as blocks (SetBlocks), the same as in the gig and the Repertoire.
  const setBlocks = (
    <SetBlocks
      sets={setlist.map((s: any) => ({ ...s, songs: s.songs || [] }))}
      canEdit={isAdmin && setlistEditable}
      layerZ={110}
      onReorder={(uid, songs) => setSetlist(prev => withSetSongs(prev, uid, songs))}
      onRemoveSong={removeSongFromSet}
      onMoveSong={(songUid, to) => setSetlist(prev => moveSongToSet(prev, songUid, to, newWizardSet))}
      onAddSongs={openSongPicker}
      onNewSet={addSet}
      onMoveSet={(uid, delta) => setSetlist(prev => moveSet(prev, uid, delta))}
      onRemoveSet={uid => setSetlist(prev => removeSet(prev, uid))}
    />
  );
  const savedSetlistButton = savedSetlists.length > 0 && (
    <PillButton
      variant={totalSongCount === 0 ? 'outline' : 'ghost'}
      size="sm"
      fullWidth={false}
      className={totalSongCount === 0 ? undefined : 'px-0 self-start'}
      icon={<Folder className="w-4 h-4" />}
      onClick={() => setSavedSetlistsOpen(true)}
    >
      {totalSongCount === 0 ? t('Start from a saved setlist') : t('Replace with a saved setlist')}
    </PillButton>
  );
  const savedSetlistSheet = (
    <SavedSetlistSheet
      open={savedSetlistsOpen}
      setlists={savedSetlists}
      bandId={selectedBand?.id}
      excludeId={editingSetlistId}
      replacing={totalSongCount > 0}
      zIndex={110}
      onPick={sl => {
        setSavedSetlistsOpen(false);
        void loadSavedSetlist(sl);
      }}
      onClose={() => setSavedSetlistsOpen(false)}
    />
  );

  // ── STEP 01: EVENT & LINEUP ─────────────────────────────────
  // 250: a residency (same venue every week) from the gig wizard, admins only.
  const residencyEntry =
    !isEditing && modalCategory === 'gig' && isAdmin && selectedBand?.id ? (
      <ResidencyEntry
        bandId={selectedBand.id}
        members={MEMBERS.filter((m) => !!m.user_id).map((m) => ({ user_id: m.user_id as string, name: m.name, initials: m.initials, instrument: m.instrument, role: m.role }))}
        currentUserId={currentUserId}
        currency={pricingSettings.currency}
        // The wizard's lineup: the band's usual one (#628) or what was picked.
        defaultMemberIds={selectedMembers.map((id) => MEMBERS.find((m) => m.id === id)?.user_id).filter((u): u is string => !!u)}
        defaultFees={Object.fromEntries(MEMBERS.filter((m) => !!m.user_id && m.fee).map((m) => [m.user_id as string, String(m.fee)]))}
        isAdmin
        onPreview={setResidencyPreview}
        initial={residencyValue}
        onChange={setResidencyValue}
        onSaving={setIsSaving}
        needs={renderNeeds(riderAllowed, seriesNotNeeded, setSeriesPicked)}
        leftOut={renderLeftOut(riderAllowed, seriesNotNeeded)}
        notNeeded={riderAllowed && (seriesPicked || needsPicked || seriesNotNeeded.length > 0) ? seriesNotNeeded : null}
        onCreated={(c, lineup, needsNotSaved) => {
          // Like a one-night gig: the next one starts from this lineup (member ids).
          rememberGigLineup(
            selectedBand.id,
            lineup.map((u) => MEMBERS.find((m) => m.user_id === u)?.id).filter((id): id is string => !!id),
          );
          if (riderAllowed) rememberNotNeeded(selectedBand.id, seriesNotNeeded);
          onResidencyCreated?.(c);
          if (needsNotSaved) showAppToast(t('The nights are created, but what they don’t need wasn’t saved. Open a night and tap Skip, then “All upcoming nights”.'), 'error');
          // Review: created, so its autosaved draft goes (no "Draft" left on Home).
          doneRef.current = true;
          deleteEventDraft(draftIdRef.current);
          onClose();
        }}
      />
    ) : null;

  // Roster card: who's playing, folded to faces; Customize opens the rows.
  const renderRosterCard = () => (
    <>
      <div className="bg-card text-card-foreground rounded-[24px] p-4 flex flex-col gap-1">
        <div className="flex items-center justify-between gap-3 min-h-9">
          <span className="bw-label-md">
            {t('Musicians · {count} of {total}', { count: selectedMembers.length, total: MEMBERS.length })}
          </span>
          <PillButton
            variant="ghost"
            size="sm"
            fullWidth={false}
            className="px-0"
            icon={<Edit3 className="w-3.5 h-3.5" />}
            aria-expanded={isRosterExpanded}
            onClick={() => setIsRosterExpanded(!isRosterExpanded)}
          >
            {isRosterExpanded ? t('Done') : t('Customize')}
          </PillButton>
        </div>

        {!isRosterExpanded && (
          <div className="flex items-center gap-3 pt-2 min-w-0">
            <div className="flex -space-x-1.5 shrink-0">
              {MEMBERS.filter(m => selectedMembers.includes(m.id))
                .slice(0, 5)
                .map(m => (
                  <MemberAvatar key={m.id} initials={m.initials} title={m.name} />
                ))}
              {selectedMembers.length > 5 && (
                <MemberAvatar initials={`+${selectedMembers.length - 5}`} className="bg-foreground/[0.08] text-foreground" />
              )}
            </div>
            <span className="bw-body-sm text-muted-foreground truncate">
              {musiciansText(selectedMembers.length)}
              {isAdmin && grandTotalFee > 0 ? ` · ${t('{amount} est. total', { amount: `${currencySymbol}${grandTotalFee}` })}` : ''}
            </span>
          </div>
        )}

        <AnimatePresence initial={false}>
          {isRosterExpanded && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              {renderRosterRows()}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

    </>
  );

  // ── STEP 01: WHEN & WHERE ───────────────────────────────────
  const renderStep1 = () => (
    <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-right-4 duration-300">
      {renderDateField()}
      {renderTimeFields()}
      {renderVenueField(t('Search venue or location...'))}

      {/* TBD + the band's own recent venues (gigs and quotes, latest first). */}
      <div role="group" aria-label={t('Recent venues')} className="flex flex-wrap gap-2 -mt-1">
        <Selector
          size="sm"
          selected={details.venue === builtinText('TBD')}
          onClick={() => setDetails(prev => ({ ...prev, venue: builtinText('TBD'), address: '', city: '', province: '', zip: '' }))}
        >
          {builtinText('TBD')}
        </Selector>
        {recentVenues.map(v => (
          <Selector
            key={`${v.name}|${v.city || ''}`}
            size="sm"
            selected={details.venue === v.name && (!v.city || !details.city || details.city === v.city)}
            onClick={() =>
              setDetails(prev => ({
                ...prev,
                venue: v.name,
                address: v.address || '',
                city: v.city || '',
                province: '',
                zip: '',
                ...(v.country ? { country: v.country } : {}),
              }))
            }
          >
            {v.name}
          </Selector>
        ))}
      </div>

      {forecast && (
        <p className="bw-body-sm text-muted-foreground -mt-1" aria-live="polite">
          {t('Forecast: {temp}° {sky}', { temp: toTemperature(forecast.temp), sky: skyLabel(forecast.sky) })}
          {forecast.sunset ? ` · ${t('sunset {time}', { time: clockLabel(forecast.sunset) || forecast.sunset })}` : ''}
        </p>
      )}
    </div>
  );

  // Setlist and tasks editors: the review step and the tablet composer's sheets.
  const renderSetlistEditor = () => (
    <>
      {libraryError && (
        <p role="alert" className="bw-body-sm text-destructive [overflow-wrap:anywhere]">
          {libraryError}
        </p>
      )}
      {setlist.length === 0 && (
        <p className="bw-body-sm text-muted-foreground">
          {t('No songs yet. Start from a saved setlist or add songs from your library.')}
        </p>
      )}
      {setBlocks}
      {savedSetlistButton}
    </>
  );

  // Who a task can be given to (235): the band's members.
  const taskPeople = bandTaskPeople(selectedBand?.members, t('Member'));
  const renderTasksEditor = () => (
    <>
      {taskTemplates.length > 0 && tasks.length === 0 && (
        <div className="flex flex-col gap-2">
          <FieldLabel>{t('Load a to-do list')}</FieldLabel>
          <div className="flex flex-wrap gap-2">
            {taskTemplates.map(tpl => (
              <Selector
                key={tpl.id}
                size="sm"
                selected={false}
                onClick={() => {
                  const loaded = tpl.tasks.map((tk: any) => ({
                    uid: newRowKey('t'),
                    title: tk.title,
                    completed: false,
                    templateId: tpl.id,
                    dueOffset: tk.dueOffset ?? tk.due_offset,
                    required: !!tk.required,
                  }));
                  setTasks(loaded);
                }}
                icon={<Folder className="w-3.5 h-3.5" />}
              >
                {tpl.name}
                <span className="opacity-60">({tpl.tasks.length})</span>
              </Selector>
            ))}
          </div>
        </div>
      )}

      {renderTaskInput()}

      {tasks.length > 0 && (
        <div className="flex flex-col gap-2">
          {tasks.map((task, idx) => (
            <div
              key={task.uid || idx}
              className="flex flex-col gap-2 rounded-[16px] bg-foreground/[0.08] pl-4 pr-1 py-1"
            >
              <div className="flex items-center gap-3 min-h-11 min-w-0">
                <span className="bw-body-md text-foreground truncate flex-1 min-w-0">{task.title}</span>
                {task.required && <span className="bw-label-xs text-foreground shrink-0">{t('Required')}</span>}
                <IconButton
                  label={t('Delete task')}
                  variant="ghost"
                  size="sm"
                  icon={<X />}
                  onClick={() => setTasks(tasks.filter((_, i) => i !== idx))}
                />
              </div>
              {/* Who does it (235). */}
              <TaskAssignees
                task={task.title}
                people={taskPeople}
                value={Array.isArray(task.assignedTo) ? task.assignedTo : []}
                onChange={(ids) => setTasks((prev) => prev.map((x, i) => (i === idx ? { ...x, assignedTo: ids } : x)))}
                className="pb-2"
              />
            </div>
          ))}
        </div>
      )}

      {renderNotesField(t('Band notes'), t('Any details, directions, or notes for the band...'))}
    </>
  );

  // ── STEP 03: REVIEW & OPTIONAL EXTRAS ───────────────────────
  const setlistSummary =
    totalSongCount === 0 && setlist.length === 0
      ? t('Optional · No setlist')
      : t('Optional · {sets}, {songs}', { sets: setsText(setlist.length), songs: songsText(totalSongCount) });
  const logisticsSummary = [t('Optional'), settingCap(setting), details.guests > 0 ? t('~{count} guests', { count: details.guests }) : null]
    .filter(Boolean)
    .join(' · ');
  const tasksSummary = t('Optional · {tasks}', { tasks: tasksText(tasks.length) });
  const lineupLabel = (() => {
    const n = selectedMembers.length;
    if (n > 1 && n === MEMBERS.length) return t('Full band');
    if (n === 1) return t('Solo');
    if (n === 2) return t('Duo');
    if (n === 3) return t('Trio');
    return t('Custom lineup');
  })();
  const lineupSummary = [
    lineupLabel,
    musiciansText(selectedMembers.length),
    isAdmin && grandTotalFee > 0 ? `${currencySymbol}${grandTotalFee.toLocaleString(intlLocale())}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // What happens next (owner, Dec 15): who gets told and asked, and the fee rule.
  const nextStepLine = gigNextStepText(t, {
    others: selectedMembers
      .filter(id => id !== currentUserMemberId)
      .map(id => MEMBERS.find(m => m.id === id || m.user_id === id)?.name)
      .filter((n): n is string => !!n),
    feeTbd,
    isAdmin,
  });
  const renderNextStep = () =>
    modalCategory === 'gig' && (
      <p className="bw-body-sm text-muted-foreground" data-testid="gig-next-step">
        {nextStepLine}
      </p>
    );

  // ── STEPS 3 AND 4: WHO AND FEES, THEN CHECK AND CREATE ───────
  const feesSummary = feeTbd
    ? t('Fee to be discussed (TBD)')
    : [t('Optional'), grandTotalFee > 0 ? `${currencySymbol}${grandTotalFee.toLocaleString(intlLocale())}` : null].filter(Boolean).join(' · ');

  // Step 1, what (96): the name, the client and the kind of gig.
  const renderWhatStep = () => (
    <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-right-4 duration-300">
      {/* One night or a residency (#660): what it is, first. */}
      {residencyEntry}
      {renderTitleField()}
      {renderClientField()}
      {renderEventTypeGrid()}
      {renderNeeds()}
    </div>
  );

  // Step 3, who and fees (96).
  const renderWhoStep = () => (
    <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-right-4 duration-300">
      {renderPresets()}
      {renderRosterCard()}
      {isAdmin && (
        <EditAccordionCard
          isOpen={isReviewFeesExpanded}
          onToggle={() => setIsReviewFeesExpanded(!isReviewFeesExpanded)}
          title={t('Fees')}
          summary={feesSummary}
        >
          {renderExtraFee()}
        </EditAccordionCard>
      )}
    </div>
  );

  // Step 4, check and create (96): the optional extras, then the gig as it
  // will be saved, last, right above Create.
  const cardElsewhere = laptopPose || previewBeside;
  const editDateButton = (
      <PillButton variant={cardElsewhere ? 'outline' : 'dark'} size="sm" fullWidth={!cardElsewhere} className={cardElsewhere ? 'self-start' : undefined} icon={<Edit3 className="w-3.5 h-3.5" />} onClick={() => setStep(1)}>
        {t('Edit date & venue')}
      </PillButton>
  );
  // Laptop and book: the card already stands on the other half, only its button lies here.
  const renderSummaryCard = () => cardElsewhere ? <div className="flex">{editDateButton}</div> : (
      <div
        className="rounded-[24px] p-5 flex flex-col gap-3"
        style={{ backgroundColor: activeAccentColor, color: activeAccentFg }}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <Tag variant="solid">{modalCategory === 'quote' ? t('Quote') : t('Gig')}</Tag>
          {eventType !== modalCategory && <span className="bw-label-xs">{eventType ? rawWord(eventType) : t('Event')}</span>}
          {setting && <span className="bw-label-xs opacity-85">{rawWord(setting)}</span>}
        </div>
        <h3 className="bw-display-lg [overflow-wrap:anywhere]">{getEffectiveTitle()}</h3>

        <div className="flex items-start gap-2">
          <Calendar className="w-4 h-4 shrink-0 mt-[3px]" />
          <span className="bw-body-md">
            {details.date ? formattedDateStr : t('Date TBD')}
            {/* A gig with no start time shows the day only (#73). */}
            {startTimeOptional && !details.startTime ? null : ` · ${clockRange(details.startTime || '20:00', details.endTime || (endTimeOptional ? '' : '23:30'))}`}
          </span>
        </div>
        <div className="flex items-start gap-2 min-w-0">
          <MapPin className="w-4 h-4 shrink-0 mt-[3px]" />
          <span className="bw-body-md truncate">
            {details.venue || t('Venue TBD')}
            {details.city ? `, ${details.city}` : ''}
          </span>
        </div>
        <div className="flex items-start gap-2">
          <Users className="w-4 h-4 shrink-0 mt-[3px]" />
          <span className="bw-body-md">{lineupSummary}</span>
        </div>

        <div className="pt-1">{editDateButton}</div>
      </div>
  );

  const renderStep2 = () => (
    <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-right-4 duration-300">
      {/* Accordion 1: Setlist & songs */}
      <EditAccordionCard
        isOpen={isReviewSetlistExpanded}
        onToggle={() => setIsReviewSetlistExpanded(!isReviewSetlistExpanded)}
        title={t('Setlist & songs')}
        summary={setlistSummary}
      >
        {renderSetlistEditor()}
      </EditAccordionCard>

      {/* Accordion 2: Logistics, guests & setting */}
      <EditAccordionCard
        isOpen={isReviewLogisticsExpanded}
        onToggle={() => setIsReviewLogisticsExpanded(!isReviewLogisticsExpanded)}
        title={t('Logistics, guests & setting')}
        summary={logisticsSummary}
      >
        {renderSettingField()}
        {renderGuestsField(t('Estimated guests'))}
        {renderDurationField(t('Performance duration'))}
      </EditAccordionCard>

      {/* Accordion 3: Tasks & band notes */}
      <EditAccordionCard
        isOpen={isReviewTasksExpanded}
        onToggle={() => setIsReviewTasksExpanded(!isReviewTasksExpanded)}
        title={t('Tasks & band notes')}
        summary={tasksSummary}
      >
        {renderTasksEditor()}
      </EditAccordionCard>

      {renderSummaryCard()}
      {renderLeftOut()}
      {renderNextStep()}
    </div>
  );

  // ── ACCORDION EDIT VIEW (FOR isEditing === true) ─────────────
  const renderEditAccordionView = () => (
    <div className="flex flex-col gap-4">
      {/* Section 1: Event basics & client */}
      <EditAccordionCard
        isOpen={!!expandedSections.basics}
        onToggle={() => toggleEditSection('basics')}
        stepNumber="01"
        title={t('Event basics & client')}
        summary={`${typeCap(eventType) || t('Event')} · ${details.clientName ? t('Client: {name}', { name: details.clientName }) : t('No client')} · ${guestsText(details.guests || 0)} · ${settingCap(setting)}`}
      >
        {renderEventTypeGrid()}
        {renderClientField()}
        {renderTitleField()}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {renderGuestsField(t('Guests'))}
          {renderSettingField()}
        </div>
      </EditAccordionCard>

      {/* Section 2: Date, time & venue */}
      <EditAccordionCard
        isOpen={!!expandedSections.date_venue}
        onToggle={() => toggleEditSection('date_venue')}
        stepNumber="02"
        title={t('Date, time & venue')}
        summary={[formattedDateStr, clockRange(details.startTime, details.endTime), details.venue || t('Venue TBD')].filter(Boolean).join(' · ')}
        hasWarning={warnField('date') || warnField('venue') || warnField('time')}
      >
        {renderDateField()}
        {renderTimeFields()}
        {renderVenueField(t('Venue name'))}
      </EditAccordionCard>

      {/* Section 3: Band roster & compensation */}
      <EditAccordionCard
        isOpen={!!expandedSections.team_pay}
        onToggle={() => toggleEditSection('team_pay')}
        stepNumber="03"
        title={t('Band & compensation')}
        summary={lineupUnread ? t('Not loaded') : t('{count} of {musicians} · Total {amount}', {
          count: selectedMembers.length,
          musicians: musiciansText(MEMBERS.length),
          amount: `${currencySymbol}${grandTotalFee}`,
        })}
        hasWarning={lineupUnread || warnField('members') || warnField('fee')}
      >
        {lineupUnread ? (
          <>
            <LoadFailed compact message={couldNotLoadLineup} onRetry={retryLineup} retrying={rereading} />
            {renderDurationField(t('Duration'))}
          </>
        ) : (
        <>
        {fromCopy && <StaleCopyNote savedAt={lastSyncedAt()} onRetry={retryLineup} />}
        {renderPresets()}
        {renderRosterRows()}
        {renderExtraFee()}
        {renderDurationField(t('Duration'))}
        <div className="flex items-center justify-between gap-3 pt-3 border-t border-border">
          <span className="bw-label-sm text-muted-foreground">{t('Total estimate')}</span>
          <span className="bw-h2 tabular-nums">
            {currencySymbol}
            {grandTotalFee}
          </span>
        </div>
        </>
        )}
      </EditAccordionCard>

      {/* Section 4: Setlist, tasks & notes */}
      <EditAccordionCard
        isOpen={!!expandedSections.setlist_tasks}
        onToggle={() => toggleEditSection('setlist_tasks')}
        stepNumber="04"
        title={t('Setlist, tasks & notes')}
        summary={[
          // The song count only once the gig's setlist is in: "0 songs" while it loads would be wrong.
          setlistEditable ? songsText(totalSongCount) : setlistLoad === 'loading' ? t('Loading setlist…') : null,
          tasksText(tasks.length),
          notes ? t('Notes attached') : t('No notes'),
        ]
          .filter(Boolean)
          .join(' · ')}
      >
        <div
          className="rounded-[16px] bg-foreground/[0.08] p-4 flex items-center justify-between gap-3"
          aria-busy={setlistLoad === 'loading' || undefined}
        >
          <div className="flex flex-col gap-1 min-w-0">
            <span className="bw-label-sm text-muted-foreground">{t('Setlist')}</span>
            {setlistLoad === 'failed' ? (
              // Not loaded: said here, in place of the editor (nothing to add songs to).
              <p role="alert" className="bw-body-sm text-destructive [overflow-wrap:anywhere]">
                {t('The setlist could not be loaded. Close and reopen the gig.')}
              </p>
            ) : setlistLoad === 'loading' ? (
              <span role="status" className="bw-body-lg text-muted-foreground">
                {t('Loading setlist…')}
              </span>
            ) : (
              <span className="bw-body-lg text-foreground">
                {setsText(setlist.length)} · {songsText(totalSongCount)}
              </span>
            )}
          </div>
        </div>

        {/* The sets, once the gig's setlist is in (nothing is added to a setlist nobody has seen). */}
        {isAdmin && setlistEditable && (
          <>
            {setBlocks}
            {savedSetlistButton}
          </>
        )}

        <div className="flex flex-col gap-2">
          <FieldLabel>{t('Tasks')}</FieldLabel>
          {renderTaskInput()}
          {tasks.map((task, i) => (
            <div key={task.uid || i} className="flex items-center gap-2">
              <input
                type="text"
                aria-label={t('Task {number}', { number: i + 1 })}
                value={task.title}
                onChange={e => {
                  const newTasks = [...tasks];
                  newTasks[i] = { ...newTasks[i], title: e.target.value };
                  setTasks(newTasks);
                }}
                placeholder={t('Task description...')}
                className="flex-1 min-w-0 h-11 px-4 rounded-full bg-field border border-border bw-body-md text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:border-foreground"
              />
              <IconButton
                label={t('Delete task')}
                variant="ghost"
                size="sm"
                icon={<X />}
                onClick={() => setTasks(tasks.filter((_, idx) => idx !== i))}
              />
            </div>
          ))}
        </div>

        {renderNotesField(t('Notes for the band'), t('Any details or notes for the band...'))}
      </EditAccordionCard>
    </div>
  );

  // SongPicker: the set the songs land in, and the songs of the other sets.
  const songPickerIndex = Math.max(0, setlist.findIndex((s: any) => s.uid === songPickerTargetSet));
  const songPickerOverline = setlist.length > 1 ? t('Set {n}', { n: songPickerIndex + 1 }) : t('Setlist');
  const songPickerSet = setlist[songPickerIndex];
  const songPickerElsewhere = setNamesBySong(setlist, songPickerSet?.uid ?? null, n => t('Set {n}', { n }));
  const songPickerSelected = (songPickerSet?.songs || []).filter((sg: any) => sg.songId).map((sg: any) => sg.songId);

  const isLastStep = step === STEPS.length - 1;
  const isFirstStep = step === 0;

  const canProceed = (() => {
    switch (step) {
      case 0:
        return eventType !== null;
      case 1:
        // Tapping Next without a date explains it (dateNudge).
        return true;
      default:
        return true;
    }
  })();

  const rightButtonLabel = isLastStep
    ? modalCategory === 'quote'
      ? t('Create quote')
      : t('Create gig')
    : t('Next');

  const rightButtonAction = isLastStep ? handleCreate : handleNext;

  const headerPadTop = { paddingTop: 'var(--wizard-header-pt, calc(var(--safe-top) + 8px))' };
  const ctaPadBottom = { paddingBottom: 'calc(var(--safe-bottom) + 16px)' };

  // ── EDIT MODE RENDER ────────────────────────────────────────
  if (isEditing) {
    return (
      <>
        <motion.div
          data-modal-open="true"
          data-wizard-type={modalCategory}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          style={{ '--wizard-accent': activeAccentColor } as React.CSSProperties}
          className="bw-pane-detail bw-fold-form fixed inset-0 z-[100] bg-background text-foreground flex flex-col h-full overflow-hidden"
        >
          {/* Header */}
          <div className="bw-edit-head shrink-0 px-4 pb-3 flex flex-col gap-2" style={headerPadTop}>
            <div className="h-11 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <Tag variant="solid">{t('Editing')}</Tag>
                <Tag variant="subtle">{rawWord(modalCategory)}</Tag>
                {eventType && eventType !== modalCategory && <Tag variant="subtle">{rawWord(eventType)}</Tag>}
              </div>
              <RailCover pane />
              <HeaderAction
                pane
                label={t('Close edit {kind} modal', { kind: rawWord(modalCategory) })}
                variant="outline"
                size="sm"
                icon={<X />}
                onClick={requestEditClose}
              />
            </div>
            <h1 className="bw-h1 truncate">{getEffectiveTitle()}</h1>
            <span className="bw-edit-sub bw-body-sm text-muted-foreground truncate">
              {[formattedDateStr, clockRange(details.startTime, details.endTime), details.venue || t('Venue TBD')].filter(Boolean).join(' · ')}
            </span>
          </div>

          {/* Scrollable body */}
          <PeekingScrollContainer className="flex-1 px-4 pt-2 pb-6 min-h-0">
            {renderEditAccordionView()}
          </PeekingScrollContainer>

          {/* CTA bar */}
          <div className="bw-edit-cta shrink-0 px-4 pt-3 bg-background" style={ctaPadBottom}>
            {saveError && (
              <p role="alert" className="bw-body-sm text-destructive mb-2 [overflow-wrap:anywhere]">
                {saveError}
              </p>
            )}
            <div className="grid grid-cols-[2fr_3fr] gap-3">
              <PillButton variant="outline" size="lg" onClick={requestEditClose}>
                {t('Cancel')}
              </PillButton>
              <PillButton
                variant="primary"
                size="lg"
                icon={<Check className="w-5 h-5" />}
                onClick={handleCreate}
                disabled={!details.date}
                loading={isSaving}
              >
                {t('Save changes')}
              </PillButton>
            </div>
          </div>
        </motion.div>

        {/* SongPicker overlay */}
        <AnimatePresence>
          {songPickerOpen && (
            <SongPicker
              isOpen={songPickerOpen}
              onClose={() => {
                setSongPickerOpen(false);
                setSongPickerTargetSet(null);
              }}
              onSelect={handlePickedSong}
              onSelectMultiple={handlePickedMultipleSongs}
              onRemoveSelected={handleRemovedSongs}
              multiSelect={true}
              selectedIds={songPickerSelected}
              elsewhere={songPickerElsewhere}
              theme="lime"
              overline={songPickerOverline}
            />
          )}
        </AnimatePresence>
        {savedSetlistSheet}
        {editNavGuard.sheet}
        <UnsavedChangesSheet
          open={editLeaveOpen}
          title={t('Save your changes?')}
          body={t('You changed this event. Save to keep the changes, or discard them.')}
          saving={isSaving}
          onKeepEditing={() => setEditLeaveOpen(false)}
          onDiscard={() => {
            setEditLeaveOpen(false);
            onClose();
          }}
          onSave={() => {
            setEditLeaveOpen(false);
            void handleCreate();
          }}
        />
      </>
    );
  }

  // ── TABLET COMPOSER (Figma iPad · 04 "New gig") ─────────────
  // Every step on one screen in numbered cards, and the gig as the band will
  // see it beside them. Fields, drafts and save are the wizard's own.
  const renderComposer = () => {
    const landscape = composerLayout.landscape;
    const money = (n: number) => `${currencySymbol}${n.toLocaleString(intlLocale())}`;
    const compactMoney = (n: number) =>
      n >= 1000 ? `${currencySymbol}${(Math.round(n / 100) / 10).toString()}K` : `${currencySymbol}${Math.round(n)}`;
    const venueSet = !!details.venue.trim() && details.venue !== 'TBD';
    const feeSet = feeTbd || grandTotalFee > 0;
    const doneEvent = !!eventType;
    const doneDate = !!details.date;
    const doneLineup = selectedMembers.length > 0;
    const ready = [doneEvent, doneDate, venueSet, doneLineup, feeSet].filter(Boolean).length;
    // Without a date, Create gig says one is needed (dateNudge).
    const canCreate = !!eventType;
    const dateShort = details.date
      ? new Date(details.date + 'T00:00:00').toLocaleDateString(intlLocale(), {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        })
      : null;
    const whenLine = [dateShort, clockLabel(details.startTime)].filter(Boolean).join(', ');
    const addressLine = [addressWithoutCity(details.address, details.city), details.city].filter(Boolean).join(', ');
    const dayFree = details.date ? composerFree?.get(details.date) ?? null : null;
    const feeLabel = feeTbd ? t('TBD') : grandTotalFee > 0 ? money(grandTotalFee) : null;

    const typeChips = (
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Event type')}>
        {EVENT_TYPE_OPTIONS.map(opt => (
          <Selector
            key={opt.value}
            size="md"
            selected={eventType === opt.value}
            onClick={() => selectEventType(opt.value)}
          >
            {eventTypeLabels[opt.value]?.label ?? opt.label}
          </Selector>
        ))}
      </div>
    );

    const eventCard = (
      <ComposerCard n={1} title={t('Event')} done={doneEvent}>
        {residencyEntry}
        {typeChips}
        {renderTitleField()}
        {renderClientField()}
        {renderNeeds()}
      </ComposerCard>
    );

    const dateCard = (
      <ComposerCard n={2} title={t('Date & time')} done={doneDate}>
        <InlineMonthCalendar
          value={details.date}
          onChange={d => {
            setDateNudge(false);
            setDetails(prev => ({ ...prev, date: d }));
          }}
          events={pickerEvents}
          accent={activeAccentColor}
          accentFg={activeAccentFg}
        />
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-2 min-w-0">
            <FieldLabel htmlFor="cmp-start-time">{t('Start time')}</FieldLabel>
            <TimePicker
              id="cmp-start-time"
              value={details.startTime}
              allowEmpty={startTimeOptional}
              emptyLabel={t('Add')}
              onChange={val => setDetails(prev => ({ ...prev, startTime: val }))}
              accentColor={activeAccentColor}
              textSize="text-lg"
              className={PICKER_FIELD}
              overline={timeOverline}
            />
          </div>
          <div className="flex flex-col gap-2 min-w-0">
            <FieldLabel
              htmlFor="cmp-end-time"
              trailing={<span className="bw-label-sm text-foreground">{calculatedDurationBadge}</span>}
            >
              {t('End time')}
            </FieldLabel>
            <TimePicker
              id="cmp-end-time"
              value={details.endTime}
              allowEmpty={endTimeOptional}
              emptyLabel={t('Add')}
              onChange={val => setDetails(prev => ({ ...prev, endTime: val }))}
              accentColor={activeAccentColor}
              align="end"
              textSize="text-lg"
              className={PICKER_FIELD}
              overline={timeOverline}
            />
          </div>
        </div>
        {reaskNote}
        {dayFree && (
          <p className={cn('bw-label-xs flex items-center gap-2', freeTone(dayFree))} aria-live="polite">
            <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
            {heatLevel(dayFree) === 4
              ? t('{free} of {total} free · no conflicts', { free: dayFree.free, total: dayFree.total })
              : t('{free} of {total} free', { free: dayFree.free, total: dayFree.total })}
          </p>
        )}
        {forecast && (
          <p className="bw-label-xs text-muted-foreground" aria-live="polite">
            {t('Forecast: {temp}° {sky}', { temp: toTemperature(forecast.temp), sky: skyLabel(forecast.sky) })}
            {forecast.sunset ? ` · ${t('sunset {time}', { time: clockLabel(forecast.sunset) || forecast.sunset })}` : ''}
          </p>
        )}
      </ComposerCard>
    );

    const venueCard = (
      <ComposerCard n={3} title={t('Venue')} done={venueSet}>
        {renderVenueField(t('Search venue or location...'))}
        {addressLine && <p className="bw-label-xs text-muted-foreground px-1 [overflow-wrap:anywhere]">{addressLine}</p>}
      </ComposerCard>
    );

    const lineupCard = (
      <ComposerCard n={4} title={t('Lineup')} done={doneLineup}>
        <div className="flex flex-wrap gap-2">
          {lineupPresets.map(preset => (
            <Selector
              key={preset.label}
              size="md"
              selected={selectedPreset === preset.type}
              onClick={() => applyPerformancePreset(preset)}
            >
              {preset.label}
            </Selector>
          ))}
        </div>
        {renderRosterRows()}
      </ComposerCard>
    );

    const feeCard = isAdmin ? (
      <ComposerCard n={5} title={t('Fee')} done={feeSet}>
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex-1 min-w-0 h-[52px] rounded-full bg-field border border-border px-5 flex items-center">
            <span className="bw-h2 tabular-nums truncate" aria-live="polite">
              {feeTbd ? t('TBD') : money(grandTotalFee)}
            </span>
          </div>
          <Segmented
            label={t('Fee')}
            value={feeTbd ? 'tbd' : 'fixed'}
            onChange={v => setFeeTbd(v === 'tbd')}
            options={[
              { value: 'fixed', label: t('Fixed') },
              { value: 'tbd', label: t('TBD') },
            ]}
            className="shrink-0 w-[150px]"
          />
        </div>
        {feeTbd ? (
          <p className="bw-body-sm text-muted-foreground">
            {t('The gig is confirmed on the calendar; set the fees once the deal is closed.')}
          </p>
        ) : (
          <>
            <p className="bw-label-xs text-muted-foreground px-1">
              {t('Musicians {amount}', { amount: money(totalPayout) })}
              {parseFloat(extraBandFee) > 0 ? ` · ${t('Band {amount}', { amount: money(parseFloat(extraBandFee)) })}` : ''}
            </p>
            {renderExtraFee(false)}
          </>
        )}
      </ComposerCard>
    ) : null;

    const riderSet = draftStage.edited || draftStage.riderWanted;
    const extras: { key: 'setlist' | 'rider' | 'tasks' | 'logistics'; label: string; icon: React.ReactNode; count?: number }[] = [
      { key: 'setlist', label: t('Setlist'), icon: <ListMusic className="w-4 h-4" />, count: totalSongCount },
      ...(riderAllowed && !riderOff
        ? [{
            key: 'rider' as const,
            label: t('Rider & stage'),
            icon: riderSet ? <Check className="w-4 h-4" /> : <ScrollText className="w-4 h-4" />,
          }]
        : []),
      { key: 'logistics', label: t('Logistics'), icon: <Truck className="w-4 h-4" /> },
      { key: 'tasks', label: t('Tasks'), icon: <ListChecks className="w-4 h-4" />, count: tasks.length },
    ];
    const extraButtons = (
      <div className={cn('gap-3', landscape ? 'flex flex-wrap' : extras.length > 3 ? 'grid grid-cols-4' : 'grid grid-cols-3')}>
        {extras.map(x => (
          <PillButton
            key={x.key}
            variant="outline"
            size="md"
            fullWidth={!landscape}
            icon={x.icon}
            onClick={() => setComposerSheet(x.key)}
          >
            {x.label}
            {x.count ? ` · ${x.count}` : ''}
          </PillButton>
        ))}
      </div>
    );

    const createButton = (
      <div className="flex flex-col gap-2 min-w-0">
        {dateNudge && !details.date && (
          <p role="alert" data-testid="gig-date-needed" className="bw-body-sm text-foreground flex items-center gap-2">
            <Calendar className="w-4 h-4 shrink-0 text-warning" aria-hidden />
            {t('Pick the gig’s date to go on. You can change it later.')}
          </p>
        )}
        <PillButton
          variant="primary"
          size="lg"
          icon={<Check className="w-5 h-5" />}
          onClick={() => (details.date ? handleCreate() : setDateNudge(true))}
          disabled={!canCreate}
          loading={isSaving}
          style={{ backgroundColor: activeAccentColor, color: activeAccentFg }}
        >
          {t('Create gig')}
        </PillButton>
      </div>
    );

    const lineupDots = (
      <span aria-hidden className="flex flex-wrap gap-[5px] max-w-[96px]">
        {MEMBERS.slice(0, 10).map((m, i) => (
          <span
            key={m.id}
            className="w-2.5 h-2.5 rounded-full"
            style={{ backgroundColor: i < selectedMembers.length ? 'currentColor' : 'color-mix(in srgb, currentColor 25%, transparent)' }}
          />
        ))}
      </span>
    );

    const previewMetrics = (size: number) => (
      <div className="flex items-end gap-6 flex-wrap">
        <div className="flex flex-col gap-1.5">
          {landscape && lineupDots}
          <span className="bw-label-xs">{t('Lineup')}</span>
          <DotText
            text={`${selectedMembers.length}/${MEMBERS.length || selectedMembers.length}`}
            size={size}
            label={t('{count} of {total}', { count: selectedMembers.length, total: MEMBERS.length })}
          />
        </div>
        {isAdmin && (
          <div className="flex flex-col gap-1.5">
            <span className="bw-label-xs">{t('Fee')}</span>
            {feeTbd ? (
              <DotText text="TBD" size={size} label={t('TBD')} />
            ) : (
              <DotText text={compactMoney(grandTotalFee)} size={size} label={money(grandTotalFee)} />
            )}
          </div>
        )}
      </div>
    );

    const checklist = (
      <ul className="flex flex-col gap-2">
        <ComposerCheck done={doneEvent}>
          {t('Event & client')}
          {details.clientName.trim() ? ` · ${details.clientName.trim()}` : ''}
        </ComposerCheck>
        <ComposerCheck done={doneDate}>
          {doneDate ? `${t('Date')} · ${whenLine}` : t('Date TBD')}
        </ComposerCheck>
        <ComposerCheck done={venueSet}>{venueSet ? `${t('Venue')} · ${details.venue}` : t('Venue TBD')}</ComposerCheck>
        <ComposerCheck done={doneLineup}>
          {t('Lineup')} · {musiciansText(selectedMembers.length)}
        </ComposerCheck>
        {isAdmin && <ComposerCheck done={feeSet}>{`${t('Fee')} · ${feeLabel ?? '—'}`}</ComposerCheck>}
      </ul>
    );

    const previewCard = (
      <div
        className="rounded-[28px] p-5 flex flex-col gap-4 min-w-0"
        style={{ backgroundColor: activeAccentColor, color: activeAccentFg }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Calendar aria-hidden className="w-4 h-4 shrink-0" />
          <span className="bw-label-xs">{t('Gig')}</span>
          <span className="bw-label-xs rounded-full px-2 py-0.5 bg-black/10">{feeTbd ? t('TBD') : t('Confirmed')}</span>
        </div>
        <h3 className="bw-display-lg text-[clamp(26px,11cqw,44px)] [overflow-wrap:anywhere]">{getEffectiveTitle()}</h3>
        <p className="bw-label-xs [overflow-wrap:anywhere]">
          {venueSet ? details.venue : t('Venue TBD')}
          {addressLine ? <><br />{addressLine}</> : null}
        </p>
        {previewMetrics(30)}
      </div>
    );

    const sheetTitle =
      composerSheet === 'setlist'
        ? t('Setlist & songs')
        : composerSheet === 'rider'
          ? t('Rider & stage')
          : composerSheet === 'tasks'
            ? t('Tasks & band notes')
            : t('Logistics, guests & setting');

    return (
      <>
        <ComposerShell
          kind={modalCategory}
          title={t('New gig')}
          subline={[draft ? t('Draft') : null, selectedBand?.name].filter(Boolean).join(' · ')}
          closeLabel={t('Close gig wizard')}
          onClose={requestClose}
          ready={{ done: ready, total: 5 }}
          onSaveDraft={landscape && draftsEnabled ? handleSaveDraft : undefined}
          accent={activeAccentColor}
          accentFg={activeAccentFg}
        >
          {landscape ? (
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.05fr)] gap-4 items-start">
              <div className="flex flex-col gap-4 min-w-0">
                {eventCard}
                {venueCard}
                {feeCard}
              </div>
              <div className="flex flex-col gap-4 min-w-0">
                {dateCard}
                {lineupCard}
              </div>
              <ComposerPreview
                label={t('Live preview')}
                caption={t('As the band sees it')}
                className="sticky top-0 min-h-[min(720px,calc(100dvh-140px))]"
                footer={createButton}
              >
                {previewCard}
                {checklist}
                {renderLeftOut()}
                {renderNextStep()}
                <div className="flex flex-col gap-3">
                  <span className="bw-label-xs text-muted-foreground">{t('Add now or later')}</span>
                  {extraButtons}
                </div>
              </ComposerPreview>
            </div>
          ) : (
            <>
              <div
                className="rounded-[28px] p-6 flex items-end gap-6 min-w-0"
                style={{ backgroundColor: activeAccentColor, color: activeAccentFg }}
                aria-live="polite"
              >
                <div className="flex flex-col gap-2 min-w-0 flex-1">
                  <span className="bw-label-xs flex items-center gap-2">
                    <Calendar aria-hidden className="w-4 h-4" />
                    {t('Live preview')} · {t('Gig')}
                  </span>
                  <h3 className="bw-display-lg [overflow-wrap:anywhere]">{getEffectiveTitle()}</h3>
                  <span className="bw-label-xs [overflow-wrap:anywhere]">
                    {[whenLine || t('Date TBD'), venueSet ? details.venue : t('Venue TBD')].join(' · ')}
                  </span>
                </div>
                <div className="shrink-0">{previewMetrics(26)}</div>
              </div>
              <div className="grid grid-cols-2 gap-4 items-start">
                <div className="flex flex-col gap-4 min-w-0">
                  {eventCard}
                  {venueCard}
                  {feeCard}
                </div>
                <div className="flex flex-col gap-4 min-w-0">
                  {dateCard}
                  {lineupCard}
                </div>
              </div>
              {extraButtons}
              {renderLeftOut()}
              {renderNextStep()}
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)] gap-3 pt-4">
                <PillButton variant="outline" size="lg" onClick={draftsEnabled ? handleSaveDraft : requestClose}>
                  {draftsEnabled ? t('Save draft') : t('Cancel')}
                </PillButton>
                {createButton}
              </div>
            </>
          )}
        </ComposerShell>

        <BwSheet
          open={composerSheet !== null}
          onClose={() => setComposerSheet(null)}
          title={sheetTitle}
          overline={getEffectiveTitle()}
          tone="light"
          zIndex={106}
          footer={
            <PillButton variant="primary" size="lg" onClick={() => setComposerSheet(null)}>
              {t('Done')}
            </PillButton>
          }
        >
          <div className="flex flex-col gap-4">
            {composerSheet === 'setlist' && renderSetlistEditor()}
            {composerSheet === 'rider' && (
              <RiderStageContent
                state={draftStage.state}
                isAdmin={riderAllowed}
                eventTitle={getEffectiveTitle()}
                people={riderLineup.map(p => p.name.trim().split(/\s+/)[0] || p.name)}
                canEditPlot
                layout="board"
                draft={{ riderWanted: draftStage.riderWanted }}
              />
            )}
            {composerSheet === 'tasks' && renderTasksEditor()}
            {composerSheet === 'logistics' && (
              <>
                {renderCallTimes()}
                {renderSettingField()}
                {renderGuestsField(t('Estimated guests'))}
                {renderDurationField(t('Performance duration'))}
              </>
            )}
          </div>
        </BwSheet>
      </>
    );
  };

  // ── CREATION MODE RENDER (3-ZONE SHELL) ─────────────────────
  return (
    <>
      {composerOn && renderComposer()}
      {!composerOn && (
      <motion.div
        data-modal-open="true"
        data-wizard-type={modalCategory}
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 20 }}
        style={{ '--wizard-accent': activeAccentColor } as React.CSSProperties}
        className="bw-pane-detail bw-fold-form fixed inset-0 z-[100] bg-background text-foreground flex flex-col h-full overflow-hidden"
      >
        {/* Top bar (Figma Top Bar Style=Canvas) + wizard steps */}
        <div
          className={cn('shrink-0 bg-background', laptopPose && 'flex flex-col')}
          style={laptopPose ? { ...headerPadTop, maxHeight: 'var(--bw-display-h)' } : headerPadTop}
        >
          <div className="h-14 px-4 flex items-center gap-3 bw-status-clear">
            <NavBackButton
              pane
              label={isFirstStep ? (modalCategory === 'quote' ? t('Cancel new quote') : t('Cancel new gig')) : t('Back')}
              size="sm"
              onClick={isFirstStep ? requestClose : handleBack}
            />
            <h2 className="bw-h2 flex-1 min-w-0 truncate">{modalCategory === 'quote' ? t('New quote') : t('New gig')}</h2>
            {!closeInRail && (
              <IconButton
                label={modalCategory === 'quote' ? t('Close quote wizard') : t('Close gig wizard')}
                variant="ghost"
                size="sm"
                icon={<X />}
                onClick={requestClose}
                className="-mr-1.5"
              />
            )}
          </div>
          <div className="px-4 pb-3">
            <InteractiveStepIndicator
              current={step}
              total={STEPS.length}
              steps={stepsShown}
              maxAccessibleStep={maxAccessibleStep}
              onSelectStep={s => setStep(s)}
              activeColor="var(--fg)"
            />
          </div>
          {/* Laptop pose: the gig as it will be saved fills the rest of the Display. */}
          {laptopPose && (
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
              {React.cloneElement(gigPreview, { compact: true })}
            </div>
          )}
        </div>

        {/* Scrollable body */}
        <PeekingScrollContainer className="flex-1 px-4 pt-2 pb-6 min-h-0">
          {step === 0 && renderWhatStep()}
          {step === 1 && renderStep1()}
          {step === 2 && renderWhoStep()}
          {step === 3 && renderStep2()}
        </PeekingScrollContainer>

        {/* CTA bar */}
        <div className="shrink-0 px-4 pt-3 bg-background" style={ctaPadBottom}>
          {step === 1 && dateNudge && !details.date && (
            <p role="alert" data-testid="gig-date-needed" className="bw-body-sm text-foreground mb-3 flex items-center gap-2">
              <Calendar className="w-4 h-4 shrink-0 text-warning" aria-hidden />
              {t('Pick the gig’s date to go on. You can change it later.')}
            </p>
          )}
          <div className="grid grid-cols-[2fr_3fr] gap-3">
            <PillButton variant="outline" size="lg" onClick={isFirstStep ? requestClose : handleBack}>
              {isFirstStep ? t('Cancel') : t('Back')}
            </PillButton>
            <PillButton
              variant="primary"
              size="lg"
              onClick={rightButtonAction}
              disabled={!canProceed}
              loading={isLastStep && isSaving}
              icon={isLastStep ? <Check className="w-5 h-5" /> : undefined}
              trailingIcon={isLastStep ? undefined : <ArrowUpRight className="w-5 h-5" />}
              className={isLastStep ? undefined : 'justify-center gap-2'}
            >
              {rightButtonLabel}
            </PillButton>
          </div>
        </div>
      </motion.div>
      )}

      {/* SongPicker overlay */}
      <AnimatePresence>
        {songPickerOpen && (
          <SongPicker
            isOpen={songPickerOpen}
            onClose={() => {
              setSongPickerOpen(false);
              setSongPickerTargetSet(null);
            }}
            onSelect={handlePickedSong}
            onSelectMultiple={handlePickedMultipleSongs}
            onRemoveSelected={handleRemovedSongs}
            multiSelect={true}
            selectedIds={songPickerSelected}
            elsewhere={songPickerElsewhere}
            theme="lime"
            overline={songPickerOverline}
          />
        )}
      </AnimatePresence>
      {savedSetlistSheet}

      {draftsEnabled && (
        <LeaveWizardSheet
          open={leaveOpen}
          what="gig"
          onSaveDraft={handleSaveDraft}
          notStored={draftNotStored}
          onDiscard={handleDiscardDraft}
          onKeepEditing={keepEditing}
          discardLabel={draft ? t('Delete draft') : undefined}
        />
      )}
    </>
  );
};
