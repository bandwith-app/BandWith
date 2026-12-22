import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Calendar, Clock, MapPin, ArrowLeft, ArrowUpRight, Plus, AlertCircle,
  ChevronDown, X, Layers, CurrencyIcon, Guitar, Check,
  Drum, Sliders, Mic, Edit3, Music2, CheckSquare, Users, ChevronLeft, ChevronRight
} from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { SongPicker, type PickedSong } from '@/app/components/ui/SongPicker';
import { getRehearsalAccentColor } from '@/app/components/ui/WizardAccentRail';
import { BwSheet, Card, IconButton, NavBackButton, PillButton, PillField, Selector, Tag } from '@/app/components/bw';
import { useRailAction } from '@/lib/railActions';
import { PeekingScrollContainer } from '@/app/components/ui/PeekingScrollContainer';
import { VenueAutocomplete } from '@/app/components/ui/VenueAutocomplete';
import { venueFields } from '@/lib/services/location';
import { TimePicker } from '@/app/components/ui/TimePicker';
import { DatePicker, toDatePickerEvents } from '@/app/components/ui/DatePicker';
import {
  RehearsalState,
  RehearsalCarry,
  RehearsalType,
  RehearsalSong,
  RehearsalTask,
  RehearsalMember,
  SetlistTemplate,
  RehearsalSetlistSnapshotFinal,
  RecurrenceType,
} from './types';
import { useBand } from '@/lib/BandContext';
import { CREATE_WIZARD_LAYOUT, REHEARSAL_STEPS, rehearsalStepOfDraft } from '@/lib/createWizardSteps';
import { getSetlistSongIds, type Song, type Setlist } from '@/lib/services/songs';
import { loadRehearsalLibrary } from '@/lib/rehearsalLibrary';
import { supabase } from '@/lib/supabase';
import { LeaveWizardSheet } from '@/app/components/bw/LeaveWizardSheet';
import { saveEventDraft, deleteEventDraft, newDraftId, type EventDraft } from '@/lib/wizardDrafts';
import { useSystemBack } from '@/lib/backStack';
import { useUnsavedGuard } from '@/lib/unsavedGuard';
import { useMoveAfterSave, type WaitingMove } from '@/app/hooks/useMoveAfterSave';
import { UnsavedChangesSheet } from '@/app/components/bw/UnsavedChanges';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';

import { TaskAssignees } from '@/app/components/tasks/TaskAssignees';
import { RehearsalAddTaskModal } from './RehearsalAddTaskModal';
import { RehearsalSetlistEditorModal } from './RehearsalSetlistEditorModal';
import { RehearsalTaskDetailModal } from './RehearsalTaskDetailModal';
import { RehearsalReviewSetlistModal } from './RehearsalReviewSetlistModal';
import { RehearsalSubsCard } from './RehearsalSubsCard';
import { SavedSetlistPicker } from './SavedSetlistPicker';
import { toLocalDateString } from '../../../lib/dates';
import { getActiveSymbol as sym, useCurrency } from '@/lib/currency';
import { personName, personInitials } from '@/lib/personName';
import { parseGenres } from '@/lib/songGenres';
import { t, useT, intlLocale, getLocale } from '@/lib/i18n';
import { builtinText } from '@/lib/i18n/builtins';
import { ComposerCard, ComposerCheck, ComposerPreview, ComposerShell, Segmented as ComposerSegmented, useComposerLayout } from '@/app/components/composer/Composer';
import { useBandFreeDays, useBandFreeSlots } from '@/lib/bandAvailability';
import { heatLevel, toMinutes } from '@/lib/freeSlots';
import { FreeDots, freeTone, heatStyle } from '@/app/components/ui/FreeHeat';
import { fitsSession, sessionAudience } from '@/lib/sessionRoster';
import { memberInstrument } from '@/lib/bandMembership';
import { useFocusSuggestions } from './useFocusSuggestions';
import { newUuid } from '@/lib/uuid';
import { lineupChanges, readEditLineup, type EditLineup } from '@/lib/services/editLineup';
import { LoadFailed, StaleCopyNote } from '@/app/components/bw/LoadFailed';
import { lastSyncedAt } from '@/lib/lastSynced';
import { clockLabel, clockRange } from '@/lib/clock';
import { recurrenceOf } from '@/lib/eventOverviewEdit';
import { defaultSeriesEnd, readSeriesEnd, type SeriesEnd } from '@/lib/seriesEnds';
import { rehearsalCadence } from '@/app/components/event/format';
import { SeriesEndsField } from '@/app/components/series/SeriesEndsField';
import { recentRehearsalPlaces, type PlaceSourceEvent } from '@/lib/rehearsalPlaces';
import { FitText, FIT } from '@/app/components/bw/FitText';
import { listGigSubsForRehearsal } from '@/lib/services/rehearsalSubs';

interface TaskTemplateDB {
  id: string;
  name: string;
  category: string;
  tasks: { id: string; title: string; dueOffset: number; required: boolean }[];
}

/** The gig's booked subs, when the picker had not read them yet; none if they can't be read now. */
const bookedSubIds = async (gigId: string): Promise<string[]> => {
  const read = listGigSubsForRehearsal(gigId).then(({ data, error }) => (error ? [] : data.map((s) => s.deputy_id)));
  return Promise.race([read, new Promise<string[]>((done) => setTimeout(() => done([]), 4000))]).catch(() => []);
};

/** The series' end: as picked, else 3 months from its first date (owner request Dec 15). */
const seriesEndOf = (d: { date: string; seriesEnd?: SeriesEnd }): SeriesEnd => d.seriesEnd ?? defaultSeriesEnd(d.date || '');

function dbSongToRehearsalSong(song: Song): RehearsalSong {
  const secs = song.duration_seconds || 0;
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return {
    id: song.id,
    title: song.title,
    artist: song.artist || 'Unknown',
    duration: secs > 0 ? `${m}:${String(s).padStart(2, '0')}` : '0:00',
    priority: song.priority || 'medium',
    type: 'song',
    // Library groups and filters by genre (first tag), then the old folder.
    category: parseGenres(song.genre)[0] || song.category,
  };
}

function dbSetlistToTemplate(setlist: Setlist, songIds: string[]): SetlistTemplate {
  return {
    id: setlist.id,
    name: setlist.name,
    songIds,
    version: 1,
    updatedAt: setlist.updated_at || setlist.created_at,
    updatedBy: setlist.created_by || '',
  };
}

const DEFAULT_CHECKLIST = ['Instrument', 'Cables', 'Tuner', 'Power Supply', 'Spare Strings/Sticks', 'Earplugs'];

// Dec 20 feedback 96: src/lib/createWizardSteps.ts.
const STEPS = REHEARSAL_STEPS;

const TYPE_OPTIONS: {
  value: RehearsalType;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { value: 'full_band', label: 'Full Band', subtitle: 'Everyone, full set', icon: Users },
  { value: 'vocals', label: 'Vocals', subtitle: 'Harmonies & leads', icon: Mic },
  { value: 'rhythm', label: 'Rhythm', subtitle: 'Drums, bass, keys', icon: Drum },
  { value: 'acoustic', label: 'Acoustic', subtitle: 'Unplugged set', icon: Guitar },
  { value: 'custom', label: 'Other', subtitle: 'Custom lineup', icon: Sliders },
];

interface EditingEvent {
  id: number;
  eventId?: string;
  /** The rehearsal's setlist when the page opened (233: what a save may replace). */
  setlistId?: string;
  title: string;
  status: string;
  date: string;
  time: string;
  location: string;
  price: string;
  endTime?: string;
  notes?: string;
  venueAddress?: string;
  venueCity?: string;
  eventType?: string;
  memberUserIds?: string[];
  memberFeeMap?: Record<string, string>;
  /** false: the lineup could not be read as the form opened (#118). */
  lineupKnown?: boolean;
  lineupFromCopy?: boolean;
}

interface Props {
  onClose: () => void;
  /** Closes the wizard without going anywhere (a navigation move goes on after it). */
  onDismiss?: () => void;
  /** Resolves false when nothing was saved: the wizard stays open. */
  onCreate: (data: any) => Promise<boolean | void> | boolean | void;
  editingEvent?: EditingEvent | null;
  /** Gets what was typed, so the poll starts from it (owner L1, Dec 15). */
  onOpenPollBuilder?: (carry: RehearsalCarry) => void;
  /** Band calendar, so the date picker can mark busy days and suggest a free one. */
  existingEvents?: Array<NonNullable<PickerSourceEvents>[number] & PlaceSourceEvent>;
  /** Reopen an unfinished "New rehearsal" saved as a draft (lib/wizardDrafts). */
  draft?: EventDraft | null;
  /** To-dos to start with (a to-do list template). */
  initialTasks?: { title: string; templateId?: string; dueOffset?: number; required?: boolean }[];
  /** The day picked in Calendar ("Add rehearsal" on an empty date), YYYY-MM-DD (audit 05 #12). */
  initialDate?: string;
  /** "Add a rehearsal" on a gig (190): the gig, its lineup and songs to start from. */
  forGig?: { id: string; title: string; date: string; memberIds?: string[]; songIds?: string[] } | null;
}

type PickerSourceEvents = Parameters<typeof toDatePickerEvents>[0];

// ── Local building blocks (Figma "Rehearsal / New" frames) ──────────────

/** Wizard steps: three 6pt segments + "Step n of 3" / step name (Label/SM). */
const WizardSteps: React.FC<{
  current: number;
  steps: { title: string }[];
  maxAccessibleStep: number;
  onSelectStep: (step: number) => void;
}> = ({ current, steps, maxAccessibleStep, onSelectStep }) => (
  <div className="flex flex-col gap-2">
    <div className="flex gap-2">
      {steps.map((s, i) => (
        <button
          key={i}
          type="button"
          onClick={() => i <= maxAccessibleStep && onSelectStep(i)}
          disabled={i > maxAccessibleStep}
          aria-label={t('Step {step}: {title}', { step: i + 1, title: s.title })}
          aria-current={i === current ? 'step' : undefined}
          className="flex-1 py-1 -my-1 cursor-pointer disabled:cursor-not-allowed"
        >
          <span
            className={cn(
              'block h-1.5 rounded-full transition-colors duration-300',
              i <= current ? 'bg-accent-rehearsal' : 'bg-foreground/15'
            )}
          />
        </button>
      ))}
    </div>
    <div className="flex items-center justify-between gap-3">
      <span className="bw-label-sm text-muted-foreground">
        {t('Step {step} of {total}', { step: current + 1, total: steps.length })}
      </span>
      <span className="bw-label-sm text-foreground">{steps[current]?.title}</span>
    </div>
  </div>
);

/** Figma "Segmented": card pill track, rehearsal-blue selected segment. */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex p-1 gap-1 rounded-full bg-card">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(o.value)}
            className={cn(
              'flex-1 min-w-0 h-9 px-2 rounded-full bw-button-sm whitespace-nowrap transition-colors cursor-pointer',
              selected
                ? 'bg-surface-inverse text-surface-inverse-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** Figma "Input" shell hosting a picker (date, time, venue search). */
const PillShell: React.FC<{
  label: string;
  htmlFor?: string;
  icon: React.ReactNode;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ label, htmlFor, icon, aside, children, className }) => (
  <div className={cn('flex flex-col gap-2 min-w-0', className)}>
    <div className="flex items-center justify-between gap-2">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="bw-label-sm text-muted-foreground">
          {label}
        </label>
      ) : (
        <span className="bw-label-sm text-muted-foreground">{label}</span>
      )}
      {aside}
    </div>
    <div className="flex items-center gap-3 h-[52px] px-4 rounded-full bg-field border border-border text-foreground focus-within:border-2 focus-within:border-foreground transition-[border-color]">
      <span className="shrink-0 flex [&_svg]:w-5 [&_svg]:h-5">{icon}</span>
      <div className="flex-1 min-w-0 h-full flex items-center">{children}</div>
    </div>
  </div>
);

/** Figma "Control": 24pt dot-grid check — solid dots on, a dotted outline off. */
const DotCheck: React.FC<{ checked: boolean; className?: string }> = ({ checked, className }) => (
  <span aria-hidden className={cn('grid grid-cols-4 gap-[2.67px] w-6 h-6 shrink-0', className)}>
    {Array.from({ length: 16 }).map((_, i) => {
      const r = Math.floor(i / 4);
      const c = i % 4;
      const edge = r === 0 || r === 3 || c === 0 || c === 3;
      return (
        <span
          key={i}
          className={cn('w-1 h-1 rounded-full bg-current transition-opacity', !checked && (edge ? 'opacity-35' : 'opacity-0'))}
        />
      );
    })}
  </span>
);

/** Figma "Avatar" (28pt, initials). */
const Initials: React.FC<{ initials: string; title?: string; className?: string }> = ({ initials, title, className }) => (
  <span
    title={title}
    className={cn(
      'w-7 h-7 rounded-full bg-field border border-foreground/20 text-foreground bw-label-xs flex items-center justify-center shrink-0',
      className
    )}
  >
    {initials}
  </span>
);

/** Collapsible card used for the optional review sections and the edit accordion. */
const RehearsalAccordionCard: React.FC<{
  isOpen: boolean;
  onToggle: () => void;
  stepNumber?: string;
  icon?: React.ReactNode;
  title: string;
  summary: string;
  optional?: boolean;
  hasWarning?: boolean;
  warningLabel?: string;
  children: React.ReactNode;
}> = ({ isOpen, onToggle, stepNumber, icon, title, summary, optional, hasWarning, warningLabel = t('Needs attention'), children }) => (
  <div className="rounded-[24px] bg-card text-card-foreground overflow-hidden">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      className="w-full p-4 flex items-center gap-3 text-left cursor-pointer"
    >
      {icon && (
        <span className="w-10 h-10 rounded-full bg-foreground/[0.08] flex items-center justify-center shrink-0 [&_svg]:w-5 [&_svg]:h-5">
          {icon}
        </span>
      )}
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="flex items-center gap-2 flex-wrap">
          {stepNumber && <span className="bw-label-sm text-muted-foreground">{stepNumber}</span>}
          <span className="bw-h3">{title}</span>
          {optional && <Tag variant="outline">{t('Optional')}</Tag>}
          {hasWarning && (
            <Tag className="bg-warning text-warning-foreground" icon={<AlertCircle />}>
              {warningLabel}
            </Tag>
          )}
        </span>
        <span className="bw-body-sm text-muted-foreground truncate">{summary}</span>
      </span>
      <motion.span
        animate={{ rotate: isOpen ? 180 : 0 }}
        transition={{ duration: 0.2 }}
        className="w-9 h-9 rounded-full border-[1.5px] border-foreground flex items-center justify-center shrink-0"
      >
        <ChevronDown className="w-4 h-4" />
      </motion.span>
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
          <div className="px-4 pb-4 flex flex-col gap-4">{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  </div>
);

export const RehearsalCreationWizard: React.FC<Props> = ({ onClose, onDismiss, onCreate, editingEvent, onOpenPollBuilder, existingEvents, draft, initialTasks, initialDate, forGig }) => {
  const t = useT();
  const pickerEvents = useMemo(
    () => toDatePickerEvents(existingEvents, editingEvent?.eventId),
    [existingEvents, editingEvent?.eventId]
  );
  // One-tap places: where this band rehearsed lately, never made-up ones (UX review Dec 15).
  const recentPlaces = useMemo(() => recentRehearsalPlaces(existingEvents), [existingEvents]);
  useCurrency(); // re-render money labels when the band currency changes
  const { selectedBand, isAdmin } = useBand();
  const isEditing = !!editingEvent;
  // A draft restores the wizard where it was left (creation only).
  const ds = (!editingEvent && draft?.state ? draft.state : null) as Record<string, any> | null;
  const [step, setStep] = useState<number>(() => rehearsalStepOfDraft(ds));
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data: authData }) => {
      if (authData?.user?.id) {
        setCurrentUserId(authData.user.id);
      }
    });
  }, []);

  const realMembers: RehearsalMember[] = useMemo(() => {
    if (!selectedBand?.members) return [];
    return selectedBand.members.map(m => ({
      id: m.user_id,
      name: personName(m.profile, 'Unknown'),
      role: memberInstrument(m) || m.role || 'Member',
      initials: personInitials(m.profile, 'U'),
      // Rehearsals have no member fee: the default gig fee is not copied (116).
      fee: '0',
      status: 'confirmed' as const,
    }));
  }, [selectedBand?.members]);

  const currentUserInitials = useMemo(() => {
    if (currentUserId) {
      const found = realMembers.find(m => m.id === currentUserId);
      if (found?.initials) return found.initials;
    }
    return realMembers[0]?.initials || 'ME';
  }, [currentUserId, realMembers]);

  // Modal state
  const [isAddTaskModalOpen, setIsAddTaskModalOpen] = useState(false);
  const [isSetlistEditorOpen, setIsSetlistEditorOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<SetlistTemplate | null>(null);
  const [isTaskDetailOpen, setIsTaskDetailOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<RehearsalTask | null>(null);
  const [isReviewSetlistOpen, setIsReviewSetlistOpen] = useState(false);
  const [isSetlistConfirmed, setIsSetlistConfirmed] = useState(false);

  const [templates, setTemplates] = useState<SetlistTemplate[]>([]);
  const [library, setLibrary] = useState<RehearsalSong[]>([]);
  const [songPickerOpen, setSongPickerOpen] = useState(false);
  // The rehearsal's setlist has songs (233 review, item 5): this page never
  // shows them, so it picks none; the Setlist sheet edits them. Unknown
  // (still reading, or the read failed) counts as songs.
  const editSetlistId = isEditing ? editingEvent?.setlistId : undefined;
  const [savedSetlistEmpty, setSavedSetlistEmpty] = useState(false);
  useEffect(() => {
    setSavedSetlistEmpty(false);
    if (!editSetlistId) return;
    let live = true;
    void getSetlistSongIds([editSetlistId])
      .then(({ data: ids, error }) => {
        if (live) setSavedSetlistEmpty(!error && (ids.get(editSetlistId)?.length ?? 0) === 0);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [editSetlistId]);
  const songsInSetlistSheet = !!editSetlistId && !savedSetlistEmpty;
  const [taskTemplatesDB, setTaskTemplatesDB] = useState<TaskTemplateDB[]>([]);

  useEffect(() => {
    if (!selectedBand?.id) return;
    let live = true;
    const fetchSongData = async () => {
      const [lib, taskTplRes] = await Promise.all([
        loadRehearsalLibrary(selectedBand.id),
        supabase.from('task_templates').select('*').eq('band_id', selectedBand.id).order('created_at', { ascending: false }),
      ]);
      if (!live) return;
      setLibrary(lib.songs.map(dbSongToRehearsalSong));
      setTemplates(lib.setlists.map(({ setlist, songIds }) => dbSetlistToTemplate(setlist, songIds)));
      if (taskTplRes.data) {
        setTaskTemplatesDB(taskTplRes.data);
      }
    };
    fetchSongData();
    return () => {
      live = false;
    };
  }, [selectedBand?.id]);

  // Saved times come back as 22:00:00; the wizard works in HH:MM.
  const [endTime, setEndTime] = useState<string>((typeof ds?.endTime === 'string' && ds.endTime) || editingEvent?.endTime?.slice(0, 5) || '22:00');
  const [checklistChecked, setChecklistChecked] = useState<Set<number>>(new Set());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRosterExpanded, setIsRosterExpanded] = useState(false);
  const [isSetlistExpanded, setIsSetlistExpanded] = useState(false);
  const [isTasksExpanded, setIsTasksExpanded] = useState(false);
  const [newTaskText, setNewTaskText] = useState('');

  // "Every 2 weeks" is weekly with interval 2: read as such, or a new date saved it as weekly.
  const initialRecurrence: RecurrenceType = recurrenceOf((editingEvent as any)?.is_recurring, (editingEvent as any)?.recurrence_rule);

  // Restored draft, or the to-dos of a template ("Use this list").
  const withDraft = (base: RehearsalState): RehearsalState => {
    if (ds?.data && typeof ds.data === 'object') return { ...base, ...(ds.data as Partial<RehearsalState>) };
    if (!editingEvent && initialTasks?.length) {
      const stamp = Date.now().toString(36);
      return {
        ...base,
        tasks: initialTasks
          .filter((t) => t.title?.trim())
          .map((t, i) => ({
            id: `task-tpl-${stamp}-${i}`,
            text: t.title.trim(),
            completed: false,
            assignedTo: ['all'],
            type: 'prepare' as const,
            dueOffset: t.dueOffset,
            required: !!t.required,
          })),
      };
    }
    return base;
  };

  const [data, setData] = useState<RehearsalState>(() => withDraft({
    type: 'full_band',
    title: editingEvent?.title || '',
    location: editingEvent?.location || '',
    address: editingEvent?.venueAddress || '',
    date: editingEvent?.date || initialDate || toLocalDateString(new Date(Date.now() + 86400000)),
    time: editingEvent?.time?.slice(0, 5) || '20:00',
    duration: '2h',
    recurrence: initialRecurrence,
    // A series saved without an end keeps none; a new one ends in 3 months (seriesEndOf).
    seriesEnd: editingEvent && initialRecurrence !== 'once' ? readSeriesEnd((editingEvent as any).recurrence_rule) : undefined,
    venueType: editingEvent?.price && parseFloat(editingEvent.price) > 0 ? 'paid' : 'free',
    showCost: false,
    totalCost: editingEvent?.price || '0',
    splitMethod: 'equal',
    audienceIds: editingEvent?.memberUserIds || forGig?.memberIds || [],
    forEventId: forGig?.id,
    members: [],
    setlist: [],
    setlistSnapshotFinal: undefined,
    selectedTemplateIdsInOrder: [],
    tasks: [],
    defaultChecklist: DEFAULT_CHECKLIST,
    personalChecklist: [],
    bandChecklist: ['PA System Check', 'Extension Cords', 'Backup Cables', 'First Aid Kit'],
    reminderTime: '1_day',
    status: 'scheduled',
  }));
  /** The page as it opened: an edit saves only what differs from it (second audit E1). */
  const [openedForm] = useState(() => ({ title: data.title.trim(), date: data.date, time: data.time, endTime, location: data.location, address: data.address, notes: data.notes, recurrence: data.recurrence, seriesEnd: data.recurrence !== 'once' ? seriesEndOf(data) : undefined }));

  const activeAccentColor = useMemo(() => getRehearsalAccentColor(data.type), [data.type]);

  // "Poll availability" keeps what was typed here (owner L1, Dec 15).
  const carryOut = (): RehearsalCarry => ({
    title: data.title.trim() || undefined,
    location: data.location.trim() || undefined,
    notes: data.notes?.trim() || undefined,
    // Only a day picked (or seen on step 2): tomorrow's default is not a date the poll offers.
    date: data.date && (data.date !== initialDateRef.current || step >= 1 || !!ds?.dated || !!initialDate) ? data.date : undefined,
    start: data.time || undefined,
    end: endTime || undefined,
    // Dec 20 feedback 104: people, songs, tasks, the room, the repeat, the session.
    audienceIds: !data.audienceNone && data.audienceIds.length > 0 && data.audienceIds.length < data.members.length ? data.audienceIds : undefined,
    audienceNone: data.audienceNone || undefined,
    setlist: data.setlist.length > 0 ? data.setlist : undefined,
    tasks: data.tasks.length > 0 ? data.tasks : undefined,
    cost: data.venueType === 'paid' ? { venueType: data.venueType, showCost: data.showCost, totalCost: data.totalCost, splitMethod: data.splitMethod } : undefined,
    recurrence: data.recurrence !== 'once' ? data.recurrence : undefined,
    // The end on the screen, also when it was left as offered (audit of #760).
    seriesEnd: data.recurrence !== 'once' ? seriesEndOf(data) : undefined,
    type: data.type !== 'full_band' ? data.type : undefined,
    // The poll asks the gig's subs for dates too (285).
    forEventId: data.forEventId,
    subIds: data.forEventId ? data.subIds : undefined,
  });

  // #118: the lineup could not be read as the form opened. It stays closed,
  // and the save writes nothing on it, until "Try again" reads it.
  const [reread, setReread] = useState<EditLineup | null>(null);
  const [rereading, setRereading] = useState(false);
  const lineupUnread = isEditing && editingEvent?.lineupKnown === false && !reread;
  // The read failed and this phone had a copy (see the gig form).
  const opened = reread ?? editingEvent;
  const fromCopy = isEditing && !!opened?.lineupFromCopy;
  const changesOnCopy = () => {
    const ids = data.audienceIds.length ? data.audienceIds : data.members.map(m => m.id);
    return lineupChanges(
      opened!,
      ids.map(id => {
        const m = data.members.find(x => x.id === id);
        // No fee field here: who was on it keeps theirs.
        return { id, role: m?.role, fee: opened?.memberUserIds?.includes(id) ? opened.memberFeeMap?.[id] : m?.fee };
      }),
      0,
      currentUserId ?? undefined,
    );
  };
  const retryLineup = async () => {
    if (!editingEvent?.eventId) return;
    setRereading(true);
    const next = await readEditLineup(editingEvent.eventId);
    setRereading(false);
    if (!next.lineupKnown) return;
    const mine = fromCopy ? changesOnCopy() : null;
    const off = new Set(mine?.base);
    const added = mine?.rows.map(r => r.user_id).filter(id => !next.memberUserIds.includes(id)) ?? [];
    setData(prev => ({ ...prev, audienceIds: [...next.memberUserIds.filter(id => !off.has(id)), ...added] }));
    setReread(next);
  };
  const couldNotLoadLineup = t('Couldn’t load the lineup. Saving leaves it as it is.');

  useEffect(() => {
    if (realMembers.length > 0) {
      let members = realMembers;
      const feeMap = reread?.memberFeeMap ?? editingEvent?.memberFeeMap;
      if (isEditing && feeMap) {
        members = realMembers.map(m => ({
          ...m,
          fee: feeMap[m.id] || m.fee,
        }));
      }
      setData(prev => ({ ...prev, members }));
    }
  }, [realMembers, isEditing, editingEvent, reread]);

  useEffect(() => {
    if (data.time && endTime) {
      const [sh, sm] = data.time.split(':').map(Number);
      const [eh, em] = endTime.split(':').map(Number);
      const startMins = sh * 60 + sm;
      const endMins = eh * 60 + em;
      const diff = endMins >= startMins ? endMins - startMins : (24 * 60 - startMins) + endMins;
      const hours = Math.floor(diff / 60);
      const mins = diff % 60;
      const duration = mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
      setData(prev => ({ ...prev, duration }));
    }
  }, [data.time, endTime]);

  // Smart default title helper
  const getEffectiveTitle = useCallback(() => {
    if (data.title && data.title.trim()) return data.title.trim();
    const opt = TYPE_OPTIONS.find(o => o.value === data.type);
    // Saved as the title: English as before, otherwise in the app language.
    return opt ? t('{type} Rehearsal', { type: getLocale() === 'en' ? opt.label : t(opt.label) }) : t('Rehearsal');
  }, [data.title, data.type]);

  // One date of a repeating rehearsal given a new date: only this date, or
  // the whole series? Asked on the first date too (Claude #297 round 4).
  const askMoveScope = isEditing && !!editingEvent?.eventId && initialRecurrence !== 'once'
    && data.recurrence !== 'once' && !!data.date && data.date !== (editingEvent?.date || '').slice(0, 10);
  const [scopeAskOpen, setScopeAskOpen] = useState(false);
  // One request id per wizard: a retry of "Only this date" creates nothing more.
  const moveRequestRef = useRef<string>(newUuid()); // a real uuid on every browser (Codex #297 r7 M3)

  const [accountError, setAccountError] = useState(false);
  const accountErrorLine = accountError && (
    <p role="alert" className="bw-body-sm text-destructive pb-3">
      {t('Could not save the changes.')} {t('Check your connection and try again.')}
    </p>
  );

  // Navigation (the buttons pass their click event: only a scope string counts).
  const handleSubmit = async (scopeArg?: unknown) => {
    if (isSubmitting) return;
    const scope = scopeArg === 'date' || scopeArg === 'series' ? scopeArg : undefined;
    if (askMoveScope && !scope) {
      setScopeAskOpen(true);
      return;
    }
    setIsSubmitting(true);
    const finalTitle = getEffectiveTitle();
    // Nobody picked (106) before the account was read: an empty list would mean everyone.
    const me = currentUserId || (data.audienceNone ? (await supabase.auth.getUser().catch(() => null))?.data?.user?.id : null);
    setAccountError(!!data.audienceNone && !me);
    if (data.audienceNone && !me) {
      setIsSubmitting(false);
      return;
    }
    // A task typed but not added with "Add" is part of the rehearsal (236):
    // it is saved, and stays on screen as added if the save fails.
    const typedTask = newTaskText.trim();
    const tasks = typedTask ? [...data.tasks, makeTask(typedTask)] : data.tasks;
    if (typedTask) {
      setData(prev => ({ ...prev, tasks }));
      setNewTaskText('');
    }
    const submitData = {
      ...data,
      tasks,
      // Nobody picked (106): only you are on it; an empty list would mean everyone.
      ...(data.audienceNone ? { audienceIds: [me] } : {}),
      title: finalTitle,
      endTime,
      seriesEnd: data.recurrence !== 'once' ? seriesEndOf(data) : undefined,
      // 189: the gig it is for and the subs to ask (none when no gig).
      forEventId: isEditing ? undefined : data.forEventId,
      // Unset: the gig's subs were not read yet (every booked sub): read now.
      subIds: !isEditing && data.forEventId ? (data.subIds ?? (await bookedSubIds(data.forEventId))) : [],
      ...(isEditing && editingEvent ? {
        _editing: true,
        _openedForm: openedForm,
        _editingEventId: editingEvent.eventId,
        _editingLocalId: editingEvent.id,
        _originalEventType: editingEvent.eventType || 'rehearsal',
        // This page never loads the rehearsal's songs: it starts from an empty
        // list. Its songs may replace only that (the setlist it opened with,
        // still empty); a setlist with songs is never written over (233, L-A4).
        _setlistExpected: { id: editingEvent.setlistId ?? null, songs: [] },
        // Who was on it as this page opened: only the change from it is saved.
        _loadedMemberIds: [...(opened?.memberUserIds ?? [])],
        _loadedMemberFees: { ...opened?.memberFeeMap },
      } : {}),
      ...(askMoveScope && scope ? { _moveScope: scope, _moveClientId: moveRequestRef.current } : {}),
      // Unread: nothing about the lineup is sent (an empty pick would mean everyone).
      ...(lineupUnread ? { members: [], audienceIds: [], _lineupKnown: false } : {}),
      ...(fromCopy ? { _lineupChanges: changesOnCopy() } : {}),
    };
    let saved: boolean | void;
    try {
      saved = await onCreate(submitData);
    } catch (err) {
      console.error('[rehearsal] save failed:', err);
      saved = false;
    }
    if (saved === false) {
      // Not saved: keep the wizard open, and a new rehearsal in Drafts too.
      setIsSubmitting(false);
      if (draftsEnabled) persistDraft();
      return false;
    }
    deleteEventDraft(draftIdRef.current);
    return true;
  };

  // ── Drafts ──────────────────────────────────────────────────
  // What the user typed (the roster and the duration fill in by themselves).
  const typedSnapshot = JSON.stringify({ ...data, members: undefined, duration: undefined, endTime });
  const baselineRef = useRef<string | null>(null);
  if (baselineRef.current === null) baselineRef.current = typedSnapshot;
  const initialDateRef = useRef(data.date);
  const isDirty = typedSnapshot !== baselineRef.current;
  const draftsEnabled = !isEditing && !!currentUserId;
  const [leaveOpen, setLeaveOpen] = useState(false);
  // "Save draft" on a device that can't store it: the question stays, with the reason.
  const [draftNotStored, setDraftNotStored] = useState(false);
  useEffect(() => {
    if (!leaveOpen) setDraftNotStored(false);
  }, [leaveOpen]);

  const requestCloseRef = useRef<() => void>(onClose);
  requestCloseRef.current = () => {
    if (draftsEnabled && isDirty) setLeaveOpen(true);
    else onClose();
  };
  const requestClose = useCallback(() => requestCloseRef.current(), []);
  // Dec 20 feedback 302: the tab bar, or "+ › New gig" over a typed new
  // rehearsal, asks the same question first; it goes on after Save draft or Discard.
  const navLeaveRef = useRef<WaitingMove | null>(null);
  useUnsavedGuard(draftsEnabled && isDirty, (proceed, cancel) => {
    navLeaveRef.current?.cancel();
    navLeaveRef.current = { proceed, cancel, afterSave: isSubmitting };
    if (!isSubmitting) setLeaveOpen(true);
  });
  useMoveAfterSave(isSubmitting, navLeaveRef, () => setLeaveOpen(true));
  const endNavLeave = (go: boolean) => {
    const nav = navLeaveRef.current;
    navLeaveRef.current = null;
    if (go) nav?.proceed();
    else nav?.cancel();
  };

  // One id for this wizard: a draft kept after a failed save is replaced, not
  // duplicated, and removed once the rehearsal is saved.
  const draftIdRef = useRef<string | null>(draft?.id ?? null);

  /** False: the device can't store it. */
  const persistDraft = (): boolean => {
    if (!currentUserId) return false;
    if (!draftIdRef.current) draftIdRef.current = newDraftId();
    // The date counts once the user picked it (or saw it on step 2):
    // otherwise it is only tomorrow's default and the draft stays undated.
    const dated = !!data.date && (data.date !== initialDateRef.current || step >= 1 || !!ds?.dated || !!initialDate);
    return saveEventDraft({
      id: draftIdRef.current,
      userId: currentUserId,
      bandId: selectedBand?.id ?? null,
      title: getEffectiveTitle(),
      date: dated ? data.date : undefined,
      venue: data.location || undefined,
      eventType: 'rehearsal',
      state: { step, wizard: CREATE_WIZARD_LAYOUT, data, endTime, dated },
    }) !== null;
  };

  const handleSaveDraft = () => {
    if (!currentUserId) return;
    if (!persistDraft()) {
      setDraftNotStored(true);
      setLeaveOpen(true);
      return;
    }
    setLeaveOpen(false);
    onClose();
    endNavLeave(true);
  };

  const handleDiscardDraft = () => {
    // Reopened from a draft: throwing it away removes it from Drafts too.
    deleteEventDraft(draftIdRef.current);
    setLeaveOpen(false);
    onClose();
    endNavLeave(true);
  };

  // Android Back: the leave sheet first, then the step before, then close.
  useSystemBack(!isEditing, () => {
    if (leaveOpen) {
      setLeaveOpen(false);
      endNavLeave(false);
    }
    // The tablet composer has no steps: Back closes it.
    else if (step > 0 && !composerOn) setStep(step - 1);
    else requestClose();
    return true;
  });

  // Edit rehearsal: Close / Cancel / Back with changes not saved asks first
  // (as Edit gig does), instead of dropping them.
  const editDirty = isEditing && isDirty;
  const [editLeaveOpen, setEditLeaveOpen] = useState(false);
  const requestEditClose = () => (editDirty ? setEditLeaveOpen(true) : onClose());
  useSystemBack(editDirty, () => {
    setEditLeaveOpen((open) => !open);
    return true;
  });
  // Dec 20 feedback 94/302: the tab bar, the menu or a notification asks
  // first too (runGuarded); while it saves, the move waits.
  // Review: the same question as Close (with Save); Discard closes the wizard
  // without reopening the rehearsal, and the move goes on.
  const editNavGuard = useLeaveGuard({
    dirty: editDirty,
    busy: isSubmitting,
    // A repeating date that moved first asks which dates (re-review): no Save
    // here then, the wizard's own Save asks it; Keep editing / Discard only.
    onSave: askMoveScope ? undefined : async () => (await handleSubmit()) === true,
    // With no Save to offer the shared title says so ("Leave without saving?").
    title: askMoveScope ? undefined : t('Save your changes?'),
    onLeave: onDismiss ?? onClose,
  });

  const handleNext = () => {
    if (step < STEPS.length - 1) setStep(step + 1);
    else handleSubmit();
  };
  const handleBack = () => {
    if (step > 0) setStep(step - 1);
    else requestClose();
  };

  const editingWarnings = useMemo(() => {
    if (!editingEvent) return [];
    const w: string[] = [];
    if (!data.location || data.location === 'TBD') w.push('location');
    if (!data.date) w.push('date');
    if (!data.title && !getEffectiveTitle()) w.push('title');
    return w;
  }, [editingEvent, data.location, data.date, data.title, getEffectiveTitle]);

  const maxAccessibleStep = useMemo(() => {
    if (isEditing) return STEPS.length - 1;
    if (!data.location.trim() || !data.date) return 1;
    return STEPS.length - 1;
  }, [isEditing, data.location, data.date]);

  const [expandedEditSections, setExpandedEditSections] = useState<Record<string, boolean>>(() => {
    return {
      basics: false,
      when_where: true,
      roster: editingEvent?.lineupKnown === false,
      setlist: false,
      prep_tasks: false,
    };
  });

  const toggleEditSection = (key: string) => {
    setExpandedEditSections(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const canProceed = (() => {
    switch (step) {
      case 0: return true;
      case 1: return data.location.trim() !== '' && !!data.date;
      default: return true;
    }
  })();

  const totalDuration = useMemo(() => {
    const durations = data.setlistSnapshotFinal
      ? data.setlistSnapshotFinal.songs.map(s => s.durationAtSnapshot)
      : data.setlist.map(s => s.duration);

    let totalSecs = 0;
    durations.forEach(d => {
      if (!d) return;
      const parts = d.split(':').map(Number);
      if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        totalSecs += parts[0] * 60 + parts[1];
      }
    });

    if (totalSecs === 0) return '0m';
    const hours = Math.floor(totalSecs / 3600);
    const mins = Math.round((totalSecs % 3600) / 60);
    return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
  }, [data.setlist, data.setlistSnapshotFinal]);

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '';
    const parts = dateStr.split('-').map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    // The same long date as the date field ("Wed, Dec 16, 2026"), never 12/16/2026.
    return d.toLocaleDateString(intlLocale(), { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  };

  const handleTypeChange = (newType: RehearsalType) => {
    setData(prev => {
      // Focused sessions pick members by instrument (src/lib/sessionRoster.ts):
      // Rhythm is drums, bass and keys, as its card says.
      // Nobody fits (no singer for Vocals): nobody is picked, and the roster
      // says so, instead of the whole band (Dec 20 feedback 106).
      const newAudienceIds: string[] = newType === 'full_band' ? [] : sessionAudience(newType, prev.members);
      return { ...prev, type: newType, audienceIds: newAudienceIds, audienceNone: newType !== 'full_band' && newAudienceIds.length === 0 };
    });
  };

  const toggleAudienceMember = (memberId: string) => {
    setData(prev => {
      const currentIds = prev.audienceNone ? [] : prev.audienceIds.length === 0 ? prev.members.map(m => m.id) : prev.audienceIds;
      const newIds = currentIds.includes(memberId)
        ? currentIds.filter(id => id !== memberId)
        : [...currentIds, memberId];
      // The last one unticked leaves nobody picked (106), never the whole band again.
      return { ...prev, audienceIds: newIds, audienceNone: newIds.length === 0 };
    });
  };

  // Setlist logic
  const openSetlistEditor = (template: SetlistTemplate | null) => {
    setEditingTemplate(template);
    setIsSetlistEditorOpen(true);
  };

  const handleSaveTemplate = (updatedTemplate: SetlistTemplate) => {
    setTemplates(prev => prev.map(t => t.id === updatedTemplate.id ? updatedTemplate : t));
  };

  // 231: a saved setlist's songs, in its order, become the rehearsal's songs.
  const songsOf = (ids: string[]) => ids.map((id) => library.find((s) => s.id === id)).filter((s): s is RehearsalSong => !!s);
  const applySavedSetlist = (tpl: SetlistTemplate) => {
    const songs = songsOf(tpl.songIds);
    setData(prev => ({ ...prev, setlist: songs, setlistSnapshotFinal: undefined }));
  };

  const handleCreateTemplate = (newTemplate: SetlistTemplate) => {
    setTemplates(prev => [newTemplate, ...prev]);
    applySavedSetlist(newTemplate);
  };

  // 190: started from a gig, its songs come in once the catalog is loaded.
  const gigSongsApplied = useRef(false);
  useEffect(() => {
    if (gigSongsApplied.current || !forGig?.songIds?.length || library.length === 0) return;
    gigSongsApplied.current = true;
    const songs = forGig.songIds.map((id) => library.find((s) => s.id === id)).filter((s): s is RehearsalSong => !!s);
    setData(prev => (prev.setlist.length > 0 ? prev : { ...prev, setlist: songs }));
  }, [forGig, library]);

  // 189: the gig this rehearsal is for, and the subs asked (new rehearsals, admins).
  const subsCard = !isEditing && isAdmin ? (
    <RehearsalSubsCard
      bandId={selectedBand?.id}
      fixedGig={forGig ? { id: forGig.id, title: forGig.title, date: forGig.date } : null}
      forEventId={data.forEventId}
      subIds={data.subIds}
      onChange={({ forEventId, subIds }) => setData(prev => ({ ...prev, forEventId, subIds }))}
    />
  ) : null;
  const invitesSubs = !!data.forEventId && (data.subIds?.length ?? 0) > 0;

  // 12-11 one song picker: several songs at once, as in a gig's sets (#536).
  const handleSongsPicked = (pickedSongs: PickedSong[]) => {
    const songs: RehearsalSong[] = pickedSongs.map((picked) => ({
      id: picked.id,
      title: picked.title,
      artist: picked.artist,
      duration: picked.duration_seconds
        ? `${Math.floor(picked.duration_seconds / 60)}:${String(picked.duration_seconds % 60).padStart(2, '0')}`
        : '0:00',
      priority: 'medium',
      type: 'song',
      category: picked.category,
    }));
    const fresh = songs.filter((song) => !library.some((s) => s.id === song.id));
    if (fresh.length > 0) setLibrary(prev => [...fresh, ...prev]);
    // A song is in the setlist once: picking one that's "In set" again is a no-op.
    setData(prev => {
      const add = songs.filter((song, i) => !prev.setlist.some(s => s.id === song.id) && songs.findIndex(x => x.id === song.id) === i);
      return add.length > 0 ? { ...prev, setlist: [...prev.setlist, ...add] } : prev;
    });
  };

  // Plan A3 (097): songs with open rehearsal notes, one tap to add as focus songs.
  const focusSuggest = useFocusSuggestions(selectedBand?.id, !isEditing && isAdmin);
  const focusLeft = focusSuggest.songs.filter((s) => !data.setlist.some((x) => x.id === s.id));
  const addSuggested = (s: { id: string; title: string }) => {
    const known = library.find((x) => x.id === s.id);
    const song: RehearsalSong = known ?? { id: s.id, title: s.title, artist: '', duration: '0:00', priority: 'medium', type: 'song' };
    setData((prev) => (prev.setlist.some((x) => x.id === song.id) ? prev : { ...prev, setlist: [...prev.setlist, song] }));
  };
  const renderFocusSuggestions = () =>
    focusLeft.length > 0 ? (
      <div className="flex flex-col gap-2" role="group" aria-label={t('From open rehearsal notes')}>
        <span className="bw-label-xs text-muted-foreground">{t('From open rehearsal notes')}</span>
        <div className="flex flex-wrap gap-2">
          {focusLeft.map((s) => (
            <Selector key={s.id} size="md" selected={false} onClick={() => addSuggested(s)} ariaLabel={t('Add focus song: {title}', { title: s.title })} icon={<Plus className="w-3.5 h-3.5" />}>
              {s.title}
            </Selector>
          ))}
        </div>
      </div>
    ) : null;

  const handleAddToQueue = (templateId: string) => {
    setData(prev => ({
      ...prev,
      selectedTemplateIdsInOrder: [...(prev.selectedTemplateIdsInOrder || []), templateId]
    }));
  };

  const handleRemoveFromQueue = (index: number) => {
    setData(prev => ({
      ...prev,
      selectedTemplateIdsInOrder: (prev.selectedTemplateIdsInOrder || []).filter((_, i) => i !== index)
    }));
  };

  const handleBuildSnapshot = () => {
    const queueIds = data.selectedTemplateIdsInOrder || [];
    if (queueIds.length === 0) return;

    const existingSnapshot = data.setlistSnapshotFinal;
    const queueTemplates = queueIds.map(id => templates.find(t => t.id === id)).filter(Boolean) as SetlistTemplate[];

    const mergedSongs: RehearsalSetlistSnapshotFinal['songs'] = existingSnapshot ? [...existingSnapshot.songs] : [];
    const seenSongIds = new Set<string>(mergedSongs.map(s => s.songId));
    const skippedSongIds: string[] = [];
    const existingSources = existingSnapshot ? [...existingSnapshot.sources] : [];
    const existingSkipped = existingSnapshot?.mergeReport.duplicatesSkippedSongIds || [];

    queueTemplates.forEach(tpl => {
      tpl.songIds.forEach(sid => {
        if (seenSongIds.has(sid)) {
          skippedSongIds.push(sid);
        } else {
          seenSongIds.add(sid);
          const song = library.find(s => s.id === sid);
          if (song) {
            mergedSongs.push({
              songId: sid,
              titleAtSnapshot: song.title,
              artistAtSnapshot: song.artist,
              durationAtSnapshot: song.duration,
              sourceTemplateId: tpl.id
            });
          }
        }
      });
    });

    const allSources = [
      ...existingSources,
      ...queueTemplates
        .filter(t => !existingSources.some(s => s.templateId === t.id))
        .map(t => ({ templateId: t.id, templateName: t.name, templateVersion: t.version }))
    ];

    const allSkipped = [...existingSkipped, ...skippedSongIds];
    const totalBeforeDedupe = (existingSnapshot?.mergeReport.totalSongsBeforeDedupe || 0)
      + queueTemplates.reduce((acc, t) => acc + t.songIds.length, 0);

    const snapshot: RehearsalSetlistSnapshotFinal = {
      id: existingSnapshot?.id || `snap-${Date.now()}`,
      name: t('Rehearsal Setlist'),
      createdAt: existingSnapshot?.createdAt || new Date().toISOString(),
      createdBy: existingSnapshot?.createdBy || currentUserInitials,
      sources: allSources,
      songs: mergedSongs,
      mergeReport: {
        totalImportedTemplates: allSources.length,
        totalSongsBeforeDedupe: totalBeforeDedupe,
        totalDuplicatesSkipped: allSkipped.length,
        duplicatesSkippedSongIds: allSkipped
      }
    };
    const legacySongs = mergedSongs.map(ms => library.find(s => s.id === ms.songId)).filter(Boolean) as RehearsalSong[];
    setData(prev => ({ ...prev, setlistSnapshotFinal: snapshot, setlist: legacySongs, selectedTemplateIdsInOrder: [] }));
    setIsSetlistConfirmed(false);
  };

  const handleUpdateSnapshot = (updatedSnapshot: RehearsalSetlistSnapshotFinal) => {
    const legacySongs = updatedSnapshot.songs
      .map(ms => library.find(s => s.id === ms.songId))
      .filter(Boolean) as RehearsalSong[];
    setData(prev => ({ ...prev, setlistSnapshotFinal: updatedSnapshot, setlist: legacySongs }));
  };

  const handleConfirmSetlist = () => {
    setIsSetlistConfirmed(true);
    setIsReviewSetlistOpen(false);
  };

  const handleDeselectSetlist = () => {
    setIsSetlistConfirmed(false);
    setData(prev => ({
      ...prev,
      setlistSnapshotFinal: undefined,
      setlist: [],
      selectedTemplateIdsInOrder: [],
    }));
    setIsReviewSetlistOpen(false);
  };

  // Task logic
  const openTaskEdit = (task: RehearsalTask) => {
    setEditingTask(task);
    setIsTaskDetailOpen(true);
  };

  const handleSaveTask = (updatedTask: RehearsalTask) => {
    setData(prev => ({
      ...prev,
      tasks: prev.tasks.map(t => t.id === updatedTask.id ? updatedTask : t)
    }));
  };

  const handleDeleteTask = (taskId: string) => {
    setData(prev => ({ ...prev, tasks: prev.tasks.filter(t => t.id !== taskId) }));
  };

  const makeTask = (text: string): RehearsalTask => ({
    id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text,
    completed: false,
    assignedTo: ['all'],
    type: 'prepare'
  });
  const handleAddQuickTask = (text: string) => {
    const newTask = makeTask(text);
    setData(prev => ({ ...prev, tasks: [...prev.tasks, newTask] }));
  };

  const handleAddNewTask = () => {
    if (!newTaskText.trim()) return;
    handleAddQuickTask(newTaskText.trim());
    setNewTaskText('');
  };

  // "Who does it?" on each task (235): the band's members ('all' = nobody in particular).
  const taskPeople = useMemo(() => data.members.filter(m => m.id).map(m => ({ id: m.id, name: m.name })), [data.members]);
  const setTaskPeople = (taskId: string, ids: string[]) =>
    setData(prev => ({ ...prev, tasks: prev.tasks.map(x => (x.id === taskId ? { ...x, assignedTo: ids.length ? ids : ['all'] } : x)) }));
  const renderTaskRows = () => (
    <ul className="flex flex-col gap-2">
      {data.tasks.map(task => (
        <li key={task.id} className="flex flex-col gap-2 pl-4 pr-1 py-2 rounded-[16px] bg-background">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex-1 min-w-0 bw-body-md truncate">{task.text}</span>
            {task.required && <Tag variant="accent">{t('Required')}</Tag>}
            <IconButton label={t('Delete task {task}', { task: task.text })} icon={<X />} variant="ghost" size="sm" onClick={() => handleDeleteTask(task.id)} />
          </div>
          <TaskAssignees
            task={task.text}
            people={taskPeople}
            value={task.assignedTo.filter(id => id !== 'all')}
            onChange={(ids) => setTaskPeople(task.id, ids)}
            className="pb-1"
          />
        </li>
      ))}
    </ul>
  );

  const loadTaskTemplate = (tpl: TaskTemplateDB) => {
    const loaded: RehearsalTask[] = tpl.tasks.map((t, i) => ({
      id: `task-${Date.now()}-${i}`,
      text: t.title,
      completed: false,
      assignedTo: ['all'],
      type: t.required ? 'prepare' as const : 'other' as const,
      dueOffset: t.dueOffset,
      required: !!t.required,
    }));
    setData(prev => ({ ...prev, tasks: [...prev.tasks, ...loaded] }));
  };

  // ── Shared field groups ───────────────────────────────────

  // "Ends: never / on a date / after N times" under Recurrence (owner request Dec 15).
  const renderSeriesEnds = () => {
    if (data.recurrence === 'once' || !data.date) return null;
    const cadence = { frequency: data.recurrence === 'biweekly' ? 'weekly' : data.recurrence, interval: data.recurrence === 'biweekly' ? 2 : 1 };
    return (
      <SeriesEndsField
        startYmd={String((isEditing && (editingEvent as any)?.seriesDate) || data.date).slice(0, 10)}
        cadence={cadence}
        value={seriesEndOf(data)}
        onChange={(end) => setData((prev) => ({ ...prev, seriesEnd: end }))}
        cadenceLabel={rehearsalCadence(true, cadence, data.date)}
        countLabel={(count) => t('{count} rehearsals', { count })}
        accentColor={activeAccentColor}
      />
    );
  };

  const recurrenceOptions: { value: RecurrenceType; label: string }[] = [
    { value: 'once', label: t('One time') },
    { value: 'weekly', label: t('Weekly') },
    { value: 'biweekly', label: t('Biweekly') },
    { value: 'monthly', label: t('Monthly') },
  ];

  // Display text of the session types and steps (TYPE_OPTIONS / STEPS keep the English for logic and saved titles).
  const typeText: Record<string, { label: string; subtitle: string }> = {
    full_band: { label: t('Full Band'), subtitle: t('Everyone, full set') },
    vocals: { label: t('Vocals'), subtitle: t('Harmonies & leads') },
    rhythm: { label: t('Rhythm'), subtitle: t('Drums, bass, keys') },
    acoustic: { label: t('Acoustic'), subtitle: t('Unplugged set') },
    custom: { label: t('Other'), subtitle: t('Custom lineup') },
  };
  const stepTitles: Record<string, string> = {
    what: t('What'),
    datetime: t('When and where'),
    who: t('Who and fees'),
    review: t('Check and create'),
  };
  const warningFieldText: Record<string, string> = {
    location: t('location'),
    date: t('date'),
    title: t('title'),
  };
  const taskTypeText: Record<string, string> = {
    study: t('study'),
    bring: t('bring'),
    fix: t('fix'),
    prepare: t('prepare'),
    other: t('other'),
  };

  // Who comes: everyone (no picks), the people picked, or nobody yet (106).
  const inAudience = (id: string) => !data.audienceNone && (data.audienceIds.length === 0 || data.audienceIds.includes(id));
  const audienceCount = data.audienceNone ? 0 : data.audienceIds.length === 0 ? data.members.length : data.audienceIds.length;
  // What happens on Create, said before it (UX review Dec 15): the others on
  // the roster are told; you are marked as going.
  const toldCount = data.members.filter(
    m => m.id !== currentUserId && inAudience(m.id)
  ).length;
  const whoIsToldLine = toldCount === 0
    ? t('Only you are on this rehearsal: nobody else is told.')
    : toldCount === 1
      ? t('1 member gets a notification, and the rehearsal shows up in their calendar.')
      : t('{count} members get a notification, and the rehearsal shows up in their calendar.', { count: toldCount });
  const costNumber = parseFloat(data.totalCost || '0') || 0;
  const perPerson = costNumber / Math.max(audienceCount, 1);
  const perPersonLabel = `${sym().trim()} ${Number.isInteger(perPerson) ? perPerson : perPerson.toFixed(2)}`;

  const renderTypeTiles = () => (
    <div className="flex flex-col gap-2">
      <span id="session-type-label" className="bw-label-sm text-muted-foreground">
        {t('Session type')}
      </span>
      <div role="radiogroup" aria-labelledby="session-type-label" className="grid grid-cols-2 gap-3">
        {TYPE_OPTIONS.map((opt, idx) => {
          const isSelected = data.type === opt.value;
          const isLastOdd = idx === TYPE_OPTIONS.length - 1 && TYPE_OPTIONS.length % 2 !== 0;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => {
                handleTypeChange(opt.value);
                if (opt.value === 'custom') {
                  setIsRosterExpanded(true);
                }
              }}
              className={cn(
                'min-w-0 flex flex-col gap-1 p-4 rounded-[20px] border text-left transition-colors cursor-pointer active:scale-[0.98]',
                isLastOdd && 'col-span-2',
                isSelected
                  ? 'bg-surface-inverse text-surface-inverse-foreground border-surface-inverse'
                  : 'bg-card text-foreground border-border'
              )}
            >
              <span className="bw-label-md">{typeText[opt.value]?.label ?? opt.label}</span>
              <span className={cn('bw-body-sm truncate', isSelected ? 'opacity-85' : 'text-muted-foreground')}>
                {typeText[opt.value]?.subtitle ?? opt.subtitle}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );

  // Nobody picked (106): the roster says why and what to do.
  const audienceNote = data.audienceNone ? (
    <p className="bw-body-sm text-muted-foreground py-1" role="status" data-testid="roster-nobody">
      {data.type === 'vocals' && data.members.length > 0 && !data.members.some(m => fitsSession('vocals', m.role))
        ? t('Nobody sings in this band yet. Pick people one by one.')
        : data.type !== 'full_band' && data.type !== 'custom' && !data.members.some(m => fitsSession(data.type, m.role))
          ? t('Nobody in this band fits this session yet. Pick people one by one.')
          : t('Nobody picked yet: only you are on this rehearsal. Pick people one by one, or Select all.')}
    </p>
  ) : null;

  const renderMemberRow = (member: RehearsalMember) => {
    const isSelected = inAudience(member.id);
    return (
      <li key={member.id}>
        <button
          type="button"
          aria-pressed={isSelected}
          onClick={() => toggleAudienceMember(member.id)}
          className="w-full flex items-center gap-3 py-2 text-left cursor-pointer"
        >
          <DotCheck checked={isSelected} className={isSelected ? 'text-foreground' : 'text-muted-foreground'} />
          <Initials initials={member.initials} title={member.name} />
          <span className="flex-1 min-w-0 flex flex-col gap-0.5">
            <span className={cn('bw-label-md truncate', !isSelected && 'text-muted-foreground')}>
              {member.id === currentUserId ? t('You') : member.name}
            </span>
            <span className="bw-body-sm text-muted-foreground truncate">{member.role || t('Member')}</span>
          </span>
        </button>
      </li>
    );
  };

  const renderLocationField = (placeholder: string) => (
    <PillShell label={t('Location / studio')} icon={<MapPin />}>
      <VenueAutocomplete
        value={data.location}
        onChange={val => setData(prev => ({ ...prev, location: val }))}
        onSelect={place => {
          // Location = venue (or street), Address = the rest: never the same text twice.
          const { location, address } = venueFields(place);
          setData(prev => ({ ...prev, location, address }));
        }}
        placeholder={placeholder}
        className="border-0 pb-0 h-11 text-lg font-medium normal-case tracking-normal text-foreground placeholder:text-muted-foreground/60"
      />
    </PillShell>
  );

  // The band's recent rehearsal places, then "Not booked yet" (saved as TBD:
  // the rehearsal page asks for the place later).
  const renderPlaceChips = () => (
    <div className="flex flex-wrap gap-2 -mt-1">
      {recentPlaces.map((place) => (
        <Selector
          key={place.name}
          selected={data.location === place.name}
          onClick={() => setData(prev => ({ ...prev, location: place.name, address: place.address ?? '' }))}
        >
          {place.name}
        </Selector>
      ))}
      <Selector
        selected={data.location === builtinText('TBD')}
        onClick={() => setData(prev => ({ ...prev, location: builtinText('TBD'), address: '' }))}
      >
        {t('Not booked yet')}
      </Selector>
    </div>
  );

  const renderDateTimeFields = () => (
    <>
      <PillShell label={t('Rehearsal date')} htmlFor="rehearsal-date" icon={<Calendar />}>
        <DatePicker
          id="rehearsal-date"
          value={data.date}
          onChange={d => setData(prev => ({ ...prev, date: d }))}
          accentColor={activeAccentColor}
          placeholder={t('Select rehearsal date…')}
          showIcon={false}
          events={pickerEvents}
          availability={{ bandId: selectedBand?.id, start: data.time, end: endTime, excludeEventId: editingEvent?.eventId }}
          className="h-full border-0 pb-0 text-lg font-medium hover:border-0"
        />
      </PillShell>

      <div className="grid grid-cols-2 gap-3">
        <PillShell label={t('Start time')} htmlFor="rehearsal-start" icon={<Clock />}>
          <TimePicker
            id="rehearsal-start"
            value={data.time}
            onChange={val => setData(prev => ({ ...prev, time: val }))}
            accentColor={activeAccentColor}
            textSize="bw-body-lg"
            showIcon={false}
            className="h-full border-0 pb-0 [&_span]:font-medium hover:border-0"
          />
        </PillShell>
        <PillShell
          label={t('End time')}
          htmlFor="rehearsal-end"
          icon={<Clock />}
          aside={<span className="bw-label-sm text-foreground">{data.duration}</span>}
        >
          <TimePicker
            id="rehearsal-end"
            value={endTime}
            onChange={val => setEndTime(val)}
            accentColor={activeAccentColor}
            align="end"
            textSize="bw-body-lg"
            showIcon={false}
            className="h-full border-0 pb-0 [&_span]:font-medium hover:border-0"
          />
        </PillShell>
      </div>
    </>
  );

  // Only an equal split exists (the rehearsal stores one total, events.fee),
  // so the card shows no split choice.
  const renderCostCard = () => (
    <Card className="gap-4">
      <div className="flex items-end justify-between gap-3">
        <label className="flex flex-col gap-2 min-w-0">
          <span className="bw-label-sm text-muted-foreground">{t('Total studio cost')}</span>
          <span className="flex items-baseline gap-2">
            <span className="bw-value-lg">{sym()}</span>
            <input
              type="number"
              min="0"
              inputMode="decimal"
              value={data.totalCost}
              onChange={e => setData(prev => ({ ...prev, totalCost: e.target.value }))}
              className="w-28 min-w-0 bg-transparent outline-none bw-value-lg text-foreground placeholder:text-muted-foreground/40"
              placeholder="0"
            />
          </span>
        </label>
        <div className="flex flex-col gap-2 items-end text-right shrink-0">
          <span className="bw-label-sm text-muted-foreground">{t('Per person')}</span>
          <span className="bw-value-md">{perPersonLabel}</span>
        </div>
      </div>
    </Card>
  );

  const songRowCls = 'flex items-center gap-3 pl-4 pr-1 py-2 rounded-[16px] bg-background';

  // ── STEP 0: SESSION & ROSTER ──────────────────────────────

  // ── STEP 1: WHAT (96): how it is scheduled, its name and the session ──
  const renderSessionRosterStep = () => {
    return (
      <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-right-4 duration-300">
        {/* Scheduling Mode */}
        {!isEditing && onOpenPollBuilder && isAdmin && (
          <Segmented
            label={t('Scheduling mode')}
            value="direct"
            options={[
              { value: 'direct', label: t('Schedule directly') },
              { value: 'poll', label: t('Poll availability') },
            ]}
            onChange={(v) => {
              if (v === 'poll') {
                onClose();
                onOpenPollBuilder(carryOut());
              }
            }}
          />
        )}

        <PillField
          label={t('Rehearsal title (optional)')}
          value={data.title}
          onChange={e => setData(prev => ({ ...prev, title: e.target.value }))}
          placeholder={t('e.g. New setlist run-through')}
        />

        {renderTypeTiles()}
      </div>
    );
  };

  // ── STEP 3: WHO AND FEES (96) ─────────────────────────────

  const renderWhoStep = () => {
    const selectedCount = audienceCount;
    const totalAvailable = data.members.length;
    const visibleMembers = isRosterExpanded ? data.members : data.members.slice(0, 4);
    const hiddenCount = data.members.length - visibleMembers.length;

    return (
      <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-right-4 duration-300">
        {/* Band roster */}
        <Card className="gap-1">
          <div className="flex items-center justify-between gap-3 min-h-9">
            <h3 className="bw-label-md">
              {t('Band roster · {selected} of {total}', { selected: selectedCount, total: totalAvailable })}
            </h3>
            <PillButton
              variant="ghost"
              size="sm"
              fullWidth={false}
              className="-mr-3"
              icon={<Check className="w-4 h-4" />}
              onClick={() => setData(prev => ({ ...prev, audienceIds: [], audienceNone: false }))}
            >
              {t('Select all')}
            </PillButton>
          </div>

          {data.members.length === 0 ? (
            <p className="bw-body-sm text-muted-foreground py-2">{t('No band members yet.')}</p>
          ) : (
            <>
              {audienceNote}
              <ul className="flex flex-col">{visibleMembers.map(renderMemberRow)}</ul>
            </>
          )}

          {hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setIsRosterExpanded(true)}
              className="self-start py-2 bw-label-sm text-muted-foreground hover:text-foreground cursor-pointer"
            >
              {t('+ {count} more', { count: hiddenCount })}
            </button>
          )}
          {isRosterExpanded && data.members.length > 4 && (
            <button
              type="button"
              onClick={() => setIsRosterExpanded(false)}
              className="self-start py-2 bw-label-sm text-muted-foreground hover:text-foreground cursor-pointer"
            >
              {t('Show less')}
            </button>
          )}
        </Card>

        {subsCard && <Card className="gap-1">{subsCard}</Card>}
        {/* Venue cost (admin only) */}
        {isAdmin && (
          <div className="flex flex-col gap-2">
            <span className="bw-label-sm text-muted-foreground">{t('Venue cost')}</span>
            <Segmented
              label={t('Venue cost')}
              value={data.venueType}
              options={[
                { value: 'free', label: t('Free') },
                { value: 'paid', label: t('Paid') },
              ]}
              onChange={(v) =>
                setData(prev => (v === 'free' ? { ...prev, venueType: 'free', totalCost: '0' } : { ...prev, venueType: 'paid' }))
              }
            />
            <AnimatePresence>
              {data.venueType === 'paid' && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden pt-2"
                >
                  {renderCostCard()}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    );
  };

  // ── STEP 2: WHEN AND WHERE ────────────────────────────────

  const renderDateLocationStep = () => (
    <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-right-4 duration-300">
      {renderLocationField(t('Search venue or studio…'))}

      {renderPlaceChips()}
      {!data.location.trim() && (
        <p className="bw-body-sm text-muted-foreground -mt-1">{t('Add a place to go on, or tap Not booked yet.')}</p>
      )}

      {renderDateTimeFields()}

      <div className="flex flex-col gap-2">
        <span className="bw-label-sm text-muted-foreground">{t('Recurrence')}</span>
        <Segmented
          label={t('Recurrence')}
          value={data.recurrence}
          options={recurrenceOptions}
          onChange={(freq) => setData(prev => ({ ...prev, recurrence: freq }))}
        />
      </div>
      {renderSeriesEnds()}
    </div>
  );

  // ── STEP 2: REVIEW & CONFIRM ──────────────────────────────

  const renderSongLists = () => (
    <>
      {renderFocusSuggestions()}
      {data.setlist.length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="bw-label-sm text-muted-foreground">{t('Selected songs')} · {data.setlist.length}</span>
          <ol className="flex flex-col gap-2">
            {data.setlist.map((song, idx) => (
              <li key={`${song.id}-${idx}`} className={songRowCls}>
                <span className="bw-label-sm text-muted-foreground w-5 shrink-0">{idx + 1}</span>
                <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <span className="bw-body-md truncate">{song.title}</span>
                  {song.artist && <span className="bw-body-sm text-muted-foreground truncate">{song.artist}</span>}
                </div>
                <span className="bw-label-sm text-muted-foreground shrink-0">{song.duration}</span>
                <IconButton
                  label={t('Remove {title}', { title: song.title })}
                  icon={<X />}
                  variant="ghost"
                  size="sm"
                  onClick={() => setData(prev => ({ ...prev, setlist: prev.setlist.filter((_, i) => i !== idx) }))}
                />
              </li>
            ))}
          </ol>
        </div>
      )}

    </>
  );

  const renderReviewExtrasStep = () => {
    const selectedCount = audienceCount;
    const totalAvailable = data.members.length;
    const recurrenceLabel = data.recurrence === 'once'
      ? t('One-time')
      : recurrenceOptions.find(o => o.value === data.recurrence)?.label ?? data.recurrence.charAt(0).toUpperCase() + data.recurrence.slice(1);
    const typeLabel = typeText[data.type]?.label || t('Full Band');
    const isPaid = isAdmin && data.venueType === 'paid' && costNumber > 0;
    const songCount = data.setlist.length;

    return (
      <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-right-4 duration-300">
        {/* Setlist (optional) */}
        <RehearsalAccordionCard
          isOpen={isSetlistExpanded}
          onToggle={() => setIsSetlistExpanded(!isSetlistExpanded)}
          icon={<Music2 />}
          title={t('Setlist')}
          optional
          summary={
            songCount === 0
              ? t('No songs yet')
              : songCount === 1 ? t('{count} song', { count: songCount }) : t('{count} songs', { count: songCount })
          }
        >
          <div className="flex flex-wrap gap-2">
            <PillButton variant="outline" size="sm" fullWidth={false} icon={<Plus className="w-4 h-4" />} onClick={() => setSongPickerOpen(true)}>
              {t('Add songs')}
            </PillButton>
            <PillButton
              variant="outline"
              size="sm"
              fullWidth={false}
              icon={<Layers className="w-4 h-4" />}
              onClick={() => {
                if (data.setlistSnapshotFinal) {
                  setIsReviewSetlistOpen(true);
                } else {
                  openSetlistEditor(null);
                }
              }}
            >
              {t('Setlist template')}
            </PillButton>
          </div>
          {!isEditing && <SavedSetlistPicker templates={templates} onPick={applySavedSetlist} />}

          {renderSongLists()}

          {data.setlist.length === 0 && (
            <p className="bw-body-sm text-muted-foreground">
              {t('Add songs from your catalog, or a new song to learn.')}
            </p>
          )}
        </RehearsalAccordionCard>

        {/* Band Preparation Tasks (optional) */}
        <RehearsalAccordionCard
          isOpen={isTasksExpanded}
          onToggle={() => setIsTasksExpanded(!isTasksExpanded)}
          icon={<CheckSquare />}
          title={t('Prep tasks')}
          optional
          summary={
            data.tasks.length === 0
              ? t('No tasks yet')
              : data.tasks.length === 1
                ? t('{count} task assigned', { count: data.tasks.length })
                : t('{count} tasks assigned', { count: data.tasks.length })
          }
        >
          <div className="flex flex-col gap-2">
            <span className="bw-label-sm text-muted-foreground">{t('Quick add')}</span>
            <div className="flex flex-wrap gap-2">
              {/* The suggestion is added as the task text, so it is saved in the language it is shown in. */}
              {[
                t('Bring chord charts'),
                t('Set up PA early'),
                t('Record audio'),
                t('Review bridge vocal harmonies'),
                t('Bring spare cables'),
              ].map(suggestion => (
                <Selector key={suggestion} selected={false} onClick={() => handleAddQuickTask(suggestion)}>
                  + {suggestion}
                </Selector>
              ))}
            </div>
          </div>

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
              placeholder={t('Add a preparation task…')}
            />
            <PillButton variant="dark" size="md" fullWidth={false} onClick={handleAddNewTask} disabled={!newTaskText.trim()}>
              {t('Add')}
            </PillButton>
          </div>

          {data.tasks.length > 0 ? (
            <div className="flex flex-col gap-2">
              <span className="bw-label-sm text-muted-foreground">{t('Band tasks')} · {data.tasks.length}</span>
              {renderTaskRows()}
            </div>
          ) : (
            <p className="bw-body-sm text-muted-foreground">{t('Add action items for the band to prepare ahead of time.')}</p>
          )}
        </RehearsalAccordionCard>

        {/* Summary, last (96): the rehearsal as it will be saved, right above Create. */}
        <Card className="gap-4">
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <Tag variant="rehearsal">{typeLabel}</Tag>
              <Tag variant="subtle">{recurrenceLabel}</Tag>
              <Tag variant="subtle" icon={isPaid ? <CurrencyIcon /> : undefined}>
                {isPaid ? data.totalCost : t('Free studio')}
              </Tag>
            </div>
            <h3 className="bw-h2 [overflow-wrap:anywhere]">{getEffectiveTitle()}</h3>
          </div>

          <div className="flex items-start gap-3">
            <Calendar className="w-5 h-5 shrink-0" />
            <div className="min-w-0 flex flex-col gap-0.5">
              <span className="bw-body-lg">{data.date ? formatDate(data.date) : t('Date TBD')}</span>
              <span className="bw-body-sm text-muted-foreground">
                {clockRange(data.time, endTime)}{data.duration ? ` · ${data.duration}` : ''}
              </span>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <MapPin className="w-5 h-5 shrink-0" />
            <div className="min-w-0 flex flex-col gap-0.5">
              <span className="bw-body-lg truncate">{data.location || t('Studio TBD')}</span>
              {data.address && <span className="bw-body-sm text-muted-foreground truncate">{data.address}</span>}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 shrink-0" />
            <span className="flex-1 min-w-0 bw-body-lg truncate">
              {t('{selected} of {total} members', { selected: selectedCount, total: totalAvailable })}
            </span>
            <div className="flex -space-x-1.5 shrink-0">
              {data.members
                .filter(m => inAudience(m.id))
                .slice(0, 5)
                .map(m => (
                  <Initials key={m.id} initials={m.initials} title={m.name} />
                ))}
              {selectedCount > 5 && <Initials initials={`+${selectedCount - 5}`} />}
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <PillButton variant="outline" size="sm" fullWidth={false} icon={<Edit3 className="w-4 h-4" />} onClick={() => setStep(2)}>
              {t('Band roster')}
            </PillButton>
            <PillButton variant="outline" size="sm" fullWidth={false} icon={<Edit3 className="w-4 h-4" />} onClick={() => setStep(1)}>
              {t('Date & studio')}
            </PillButton>
          </div>
        </Card>
      </div>
    );
  };

  // ── ACCORDION EDIT VIEW (FOR isEditing === true) ───────────

  const renderEditAccordionView = () => {
    const queueIds = data.selectedTemplateIdsInOrder || [];
    const hasQueue = queueIds.length > 0;
    const selectedCount = audienceCount;
    const totalAvailable = data.members.length;
    const isAllSelected = !data.audienceNone && (data.audienceIds.length === 0 || data.audienceIds.length === data.members.length);

    return (
      <div className="flex flex-col gap-4">
        {/* Warnings */}
        {editingWarnings.length > 0 && (
          <div role="alert" className="flex items-start gap-3 p-4 rounded-[20px] border-2 border-warning">
            <AlertCircle className="w-5 h-5 text-warning shrink-0" />
            <div className="flex flex-col gap-1">
              <span className="bw-label-sm text-warning">
                {editingWarnings.length === 1
                  ? t('{count} field needs attention', { count: editingWarnings.length })
                  : t('{count} fields need attention', { count: editingWarnings.length })}
              </span>
              <span className="bw-body-sm">{t('Please complete: {fields}.', { fields: editingWarnings.map(w => warningFieldText[w] ?? w).join(', ') })}</span>
            </div>
          </div>
        )}

        {/* Section 1: Session type & recurrence */}
        <RehearsalAccordionCard
          isOpen={!!expandedEditSections.basics}
          onToggle={() => toggleEditSection('basics')}
          stepNumber="01"
          title={t('Session & recurrence')}
          summary={`${(typeText[data.type]?.label || t('Full Band'))} · ${recurrenceOptions.find(o => o.value === data.recurrence)?.label || t('One time')}`}
          hasWarning={!data.title.trim()}
          warningLabel={t('Missing title')}
        >
          <PillField
            label={t('Session title')}
            value={data.title}
            onChange={e => setData(prev => ({ ...prev, title: e.target.value }))}
            placeholder={getEffectiveTitle()}
          />
          {renderTypeTiles()}
          <div className="flex flex-col gap-2">
            <span className="bw-label-sm text-muted-foreground">{t('Recurrence')}</span>
            <Segmented
              label={t('Recurrence')}
              value={data.recurrence}
              options={recurrenceOptions}
              onChange={(freq) => setData(prev => ({ ...prev, recurrence: freq }))}
            />
          </div>
          {renderSeriesEnds()}
        </RehearsalAccordionCard>

        {/* Section 2: Date, time & studio */}
        <RehearsalAccordionCard
          isOpen={!!expandedEditSections.when_where}
          onToggle={() => toggleEditSection('when_where')}
          stepNumber="02"
          title={t('Date, time & studio')}
          summary={`${formatDate(data.date)} · ${clockRange(data.time, endTime)} · ${data.location || t('Location TBD')}`}
          hasWarning={!data.location.trim() || data.location === 'TBD' || !data.date}
        >
          {renderLocationField(t('Venue or studio name'))}

          <div className="flex flex-col gap-2">
            <PillField
              label={t('Address')}
              value={data.address}
              onChange={e => setData(prev => ({ ...prev, address: e.target.value }))}
              placeholder={t('Street, city, ZIP, country')}
            />
            {data.address && (
              <div className="flex flex-wrap gap-1.5">
                {data.address.split(',').map((tag, i) =>
                  tag.trim() ? (
                    <Tag key={i} variant="outline">
                      {tag.trim()}
                    </Tag>
                  ) : null
                )}
              </div>
            )}
          </div>

          {renderDateTimeFields()}

          <div className="flex flex-col gap-2">
            <span className="bw-label-sm text-muted-foreground">{t('Studio cost')}</span>
            <Segmented
              label={t('Studio cost')}
              value={data.venueType}
              options={
                isAdmin
                  ? [
                      { value: 'free', label: t('Free') },
                      { value: 'paid', label: t('Paid') },
                    ]
                  : [{ value: 'free', label: t('Free') }]
              }
              onChange={(v) => setData(prev => ({ ...prev, venueType: v }))}
            />
            {data.venueType === 'paid' && isAdmin && <div className="pt-2">{renderCostCard()}</div>}
          </div>
        </RehearsalAccordionCard>

        {/* Section 3: Band roster */}
        <RehearsalAccordionCard
          isOpen={!!expandedEditSections.roster}
          onToggle={() => toggleEditSection('roster')}
          stepNumber="03"
          title={t('Band roster')}
          summary={lineupUnread ? t('Not loaded') : t('{selected} of {total} musicians selected', { selected: selectedCount, total: totalAvailable })}
          hasWarning={lineupUnread}
        >
          {lineupUnread ? (
            <LoadFailed compact message={couldNotLoadLineup} onRetry={retryLineup} retrying={rereading} />
          ) : (
          <>
          {fromCopy && <StaleCopyNote savedAt={lastSyncedAt()} onRetry={retryLineup} />}
          <div className="flex gap-2">
            <Selector size="md" selected={isAllSelected} onClick={() => setData(prev => ({ ...prev, audienceIds: [], audienceNone: false }))}>
              {t('Select all')} · {totalAvailable}
            </Selector>
            <Selector
              size="md"
              selected={!isAllSelected}
              onClick={() => {
                if (data.audienceIds.length === 0 && !data.audienceNone) {
                  setData(prev => ({ ...prev, audienceIds: prev.members.map(m => m.id) }));
                }
              }}
            >
              {t('Custom')}
            </Selector>
          </div>
          {audienceNote}
          <ul className="flex flex-col">{data.members.map(renderMemberRow)}</ul>
          </>
          )}
        </RehearsalAccordionCard>

        {/* Section 4: Setlist */}
        <RehearsalAccordionCard
          isOpen={!!expandedEditSections.setlist}
          onToggle={() => toggleEditSection('setlist')}
          stepNumber="04"
          title={t('Setlist')}
          summary={songsInSetlistSheet ? '' : (() => {
            const n = data.setlistSnapshotFinal?.songs.length || data.setlist.length;
            return n === 1 ? t('{count} song', { count: n }) : t('{count} songs', { count: n });
          })()}
        >
          {songsInSetlistSheet ? (
            <p className="bw-body-md text-muted-foreground">{t("Edit focus songs from the rehearsal's Setlist sheet.")}</p>
          ) : (<>
          {data.setlistSnapshotFinal ? (
            <button
              type="button"
              onClick={() => setIsReviewSetlistOpen(true)}
              className={cn(
                'w-full flex flex-col gap-3 p-4 rounded-[16px] text-left cursor-pointer active:scale-[0.99] transition-transform',
                isSetlistConfirmed ? 'bg-accent-rehearsal text-accent-rehearsal-foreground' : 'bg-background'
              )}
            >
              <span className="flex items-center justify-between gap-3">
                <span className={cn('bw-label-sm', !isSetlistConfirmed && 'text-muted-foreground')}>{t('Active setlist')}</span>
                <span className={cn('bw-label-sm', !isSetlistConfirmed && 'text-muted-foreground')}>{t('Tap to edit')}</span>
              </span>
              <span className="flex items-baseline gap-2">
                <span className="bw-value-lg">{data.setlistSnapshotFinal.songs.length}</span>
                <span className="bw-label-sm">{data.setlistSnapshotFinal.songs.length === 1 ? t('Song') : t('Songs')}</span>
              </span>
              <span className="flex items-center gap-1.5 flex-wrap">
                <Tag variant={isSetlistConfirmed ? 'solid' : 'subtle'}>{totalDuration}</Tag>
                <Tag variant={isSetlistConfirmed ? 'solid' : 'subtle'}>
                  {data.setlistSnapshotFinal.sources.length === 1
                    ? t('{count} source', { count: data.setlistSnapshotFinal.sources.length })
                    : t('{count} sources', { count: data.setlistSnapshotFinal.sources.length })}
                </Tag>
              </span>
            </button>
          ) : (
            <div className="flex items-center justify-between gap-3 p-4 rounded-[16px] bg-background">
              <span className="bw-label-sm text-muted-foreground">{t('No setlist attached')}</span>
              <PillButton variant="dark" size="sm" fullWidth={false} icon={<Plus className="w-4 h-4" />} onClick={() => setSongPickerOpen(true)}>
                {t('Add songs')}
              </PillButton>
            </div>
          )}

          {!data.setlistSnapshotFinal && renderSongLists()}

          {hasQueue && (
            <div className="flex flex-col gap-2 p-4 rounded-[16px] bg-background">
              <span className="bw-label-sm text-muted-foreground">{t('Queue')} · {queueIds.length}</span>
              <ul className="flex flex-col gap-1">
                {queueIds.map((tid, i) => {
                  const tpl = templates.find(tp => tp.id === tid);
                  return (
                    <li key={`${tid}-${i}`} className="flex items-center gap-3">
                      <span className="flex-1 min-w-0 bw-body-md truncate">{tpl?.name || t('Unknown')}</span>
                      <IconButton label={t('Remove {name} from queue', { name: tpl?.name || t('template') })} icon={<X />} variant="ghost" size="sm" onClick={() => handleRemoveFromQueue(i)} />
                    </li>
                  );
                })}
              </ul>
              <PillButton variant="dark" size="md" onClick={handleBuildSnapshot}>
                {t('Merge into setlist')}
              </PillButton>
            </div>
          )}

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <span className="bw-label-sm text-muted-foreground">{t('Available setlists')}</span>
              <PillButton variant="ghost" size="sm" fullWidth={false} className="-mr-3" icon={<Plus className="w-4 h-4" />} onClick={() => openSetlistEditor(null)}>
                {t('New setlist')}
              </PillButton>
            </div>
            {templates.length === 0 && <p className="bw-body-sm text-muted-foreground">{t('No saved setlists yet.')}</p>}
            <ul className="flex flex-col gap-2">
              {templates.slice(0, 4).map(template => {
                const inQueue = queueIds.includes(template.id);
                return (
                  <li key={template.id} className="flex items-center gap-3 pl-4 pr-2 py-2 rounded-[16px] bg-background">
                    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <span className="bw-body-md truncate">{template.name}</span>
                      <span className="bw-body-sm text-muted-foreground">
                        {template.songIds.length === 1
                          ? t('{count} song', { count: template.songIds.length })
                          : t('{count} songs', { count: template.songIds.length })}
                      </span>
                    </span>
                    <PillButton
                      variant={inQueue ? 'dark' : 'outline'}
                      size="sm"
                      fullWidth={false}
                      icon={inQueue ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                      onClick={() => handleAddToQueue(template.id)}
                    >
                      {inQueue ? t('Queued') : t('Add')}
                    </PillButton>
                  </li>
                );
              })}
            </ul>
          </div>
          </>)}

        </RehearsalAccordionCard>

        {/* Section 5: Gear, checklists & tasks */}
        <RehearsalAccordionCard
          isOpen={!!expandedEditSections.prep_tasks}
          onToggle={() => toggleEditSection('prep_tasks')}
          stepNumber="05"
          title={t('Gear & tasks')}
          summary={`${data.tasks.length === 1 ? t('{count} task', { count: data.tasks.length }) : t('{count} tasks', { count: data.tasks.length })} · ${t('{checked} of {total} gear checked', { checked: checklistChecked.size, total: data.defaultChecklist.length })}`}
        >
          <div className="flex flex-col gap-2">
            <span className="bw-label-sm text-muted-foreground">{t('My gear checklist')}</span>
            <div className="grid grid-cols-2 gap-2">
              {data.defaultChecklist.map((item, i) => {
                const checked = checklistChecked.has(i);
                return (
                  <button
                    key={i}
                    type="button"
                    aria-pressed={checked}
                    className="flex items-center gap-3 p-3 rounded-[16px] bg-background text-left cursor-pointer"
                    onClick={() =>
                      setChecklistChecked(prev => {
                        const next = new Set(prev);
                        if (next.has(i)) next.delete(i);
                        else next.add(i);
                        return next;
                      })
                    }
                  >
                    <DotCheck checked={checked} className={checked ? 'text-foreground' : 'text-muted-foreground'} />
                    <span className={cn('bw-body-sm truncate', !checked && 'text-muted-foreground')}>{builtinText(item)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3">
              <span className="bw-label-sm text-muted-foreground">{t('Tasks')} · {data.tasks.length}</span>
              <PillButton variant="ghost" size="sm" fullWidth={false} className="-mr-3" icon={<Plus className="w-4 h-4" />} onClick={() => setIsAddTaskModalOpen(true)}>
                {t('Add task')}
              </PillButton>
            </div>

            {taskTemplatesDB.length > 0 && data.tasks.length === 0 && (
              <div className="flex flex-col gap-2">
                <span className="bw-label-sm text-muted-foreground">{t('Load template')}</span>
                <div className="flex flex-wrap gap-2">
                  {taskTemplatesDB.map(tpl => (
                    <Selector key={tpl.id} selected={false} onClick={() => loadTaskTemplate(tpl)}>
                      {tpl.name}
                    </Selector>
                  ))}
                </div>
              </div>
            )}

            <ul className="flex flex-col gap-2">
              {data.tasks.map(task => (
                <li key={task.id}>
                  <button
                    type="button"
                    onClick={() => openTaskEdit(task)}
                    className="w-full flex items-center gap-3 p-4 rounded-[16px] bg-background text-left cursor-pointer"
                  >
                    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <span className="bw-body-md truncate">{task.text}</span>
                      <span className="bw-label-xs text-muted-foreground">{taskTypeText[task.type] ?? task.type}</span>
                    </span>
                    <DotCheck checked={task.completed} className={task.completed ? 'text-foreground' : 'text-muted-foreground'} />
                  </button>
                </li>
              ))}
            </ul>
            {data.tasks.length === 0 && <p className="bw-body-sm text-muted-foreground">{t('No tasks assigned yet.')}</p>}
          </div>
        </RehearsalAccordionCard>
      </div>
    );
  };

  // ── MODALS (shared by both modes) ─────────────────────────

  const modals = (
    <>
      <BwSheet
        open={scopeAskOpen}
        onClose={() => setScopeAskOpen(false)}
        overline={t('Recurrence')}
        title={t('Move which dates?')}
        closeLabel={t('Keep editing')}
        tone="light"
        zIndex={170}
        portal
        footer={
          <div className="flex flex-col gap-2">
            <PillButton onClick={() => { setScopeAskOpen(false); void handleSubmit('date'); }}>{t('Only this date')}</PillButton>
            <PillButton variant="outline" onClick={() => { setScopeAskOpen(false); void handleSubmit('series'); }}>{t('The whole series')}</PillButton>
          </div>
        }
      >
        <p className="bw-body text-muted-foreground">{t('Only this date leaves the series as a one-off; the other dates stay as they are.')}</p>
      </BwSheet>
      <RehearsalAddTaskModal
        isOpen={isAddTaskModalOpen}
        onClose={() => setIsAddTaskModalOpen(false)}
        members={data.members}
        songs={data.setlist}
        onAdd={(task) => setData(prev => ({ ...prev, tasks: [...prev.tasks, task] }))}
      />
      <RehearsalSetlistEditorModal
        isOpen={isSetlistEditorOpen}
        onClose={() => setIsSetlistEditorOpen(false)}
        initialTemplate={editingTemplate}
        library={library}
        onSave={handleSaveTemplate}
        onCreate={handleCreateTemplate}
        currentUserInitials={currentUserInitials}
        bandId={selectedBand?.id}
        onSongCreated={(song) => {
          if (!library.find(s => s.id === song.id)) {
            setLibrary(prev => [song, ...prev]);
          }
        }}
      />
      <RehearsalTaskDetailModal
        isOpen={isTaskDetailOpen}
        onClose={() => setIsTaskDetailOpen(false)}
        task={editingTask}
        members={data.members}
        onSave={handleSaveTask}
        onDelete={handleDeleteTask}
      />
      <RehearsalReviewSetlistModal
        isOpen={isReviewSetlistOpen}
        onClose={() => setIsReviewSetlistOpen(false)}
        snapshot={data.setlistSnapshotFinal}
        totalDuration={totalDuration}
        onUpdateSnapshot={handleUpdateSnapshot}
        onConfirmSetlist={handleConfirmSetlist}
        onDeselectSetlist={handleDeselectSetlist}
        isConfirmed={isSetlistConfirmed}
      />
      <AnimatePresence>
        {songPickerOpen && (
          <SongPicker
            isOpen={songPickerOpen}
            multiSelect
            onClose={() => setSongPickerOpen(false)}
            // A new song (Manual) lands at once; ticked songs on Add.
            onSelect={(song) => handleSongsPicked([song])}
            onSelectMultiple={handleSongsPicked}
            onRemoveSelected={(ids) => setData(prev => ({ ...prev, setlist: prev.setlist.filter(s => !ids.includes(s.id)) }))}
            selectedIds={data.setlist.map(s => s.id)}
            overline={t('Setlist')}
          />
        )}
      </AnimatePresence>
    </>
  );

  // ── TABLET COMPOSER (Figma iPad · 05 "Rehearsal / New · Schedule directly")
  // Every step on one screen with the band's free counts (never who is busy)
  // and the rehearsal as the band will see it. Phones and the Duo keep the steps.
  const composerLayout = useComposerLayout();
  const composerOn = composerLayout.composer && !isEditing;
  const todayStr = toLocalDateString(new Date());
  // The 7-day strip starts today, or on the chosen day when it is further out.
  const [stripFrom, setStripFrom] = useState<string>(() => {
    const t0 = new Date();
    const weekOut = toLocalDateString(new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() + 6));
    return data.date && data.date > weekOut ? data.date : todayStr;
  });
  const stripDays = useMemo(() => {
    const base = new Date(stripFrom + 'T00:00:00');
    return Array.from({ length: 7 }, (_, i) => toLocalDateString(new Date(base.getFullYear(), base.getMonth(), base.getDate() + i)));
  }, [stripFrom]);
  const stripFree = useBandFreeDays({
    bandId: selectedBand?.id,
    from: stripDays[0],
    to: stripDays[6],
    start: data.time,
    end: endTime,
    excludeEventId: editingEvent?.eventId,
    enabled: composerOn,
  });
  // Hour bars: from two hours before the start to an hour after the end.
  const barWindow = useMemo(() => {
    const s = toMinutes(data.time);
    let e = toMinutes(endTime);
    if (s == null || e == null) return null;
    if (e <= s) e += 1440;
    const from = Math.max(0, Math.floor(s / 60) * 60 - 120);
    const to = Math.min(from + 12 * 60, Math.ceil(e / 60) * 60 + 60);
    const hhmm = (m: number) => `${String(Math.floor((m % 1440) / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    return { start: hhmm(from), end: hhmm(to), s, e };
  }, [data.time, endTime]);
  const hourFree = useBandFreeSlots({
    bandId: selectedBand?.id,
    from: data.date,
    to: data.date,
    start: barWindow?.start,
    end: barWindow?.end,
    slotMinutes: 60,
    excludeEventId: editingEvent?.eventId,
    enabled: composerOn && !!data.date,
  });

  const dayFreeMap = useBandFreeDays({
    bandId: selectedBand?.id,
    from: data.date,
    to: data.date,
    start: data.time,
    end: endTime,
    excludeEventId: editingEvent?.eventId,
    enabled: composerOn && !!data.date,
  });

  const renderComposer = () => {
    const landscape = composerLayout.landscape;
    const dayFree = data.date ? dayFreeMap?.get(data.date) ?? null : null;
    const busyKinds = new Map<string, string>();
    pickerEvents.forEach(e => busyKinds.set(e.date.slice(0, 10), e.kind));
    const dateLong = (d: string, opts: Intl.DateTimeFormatOptions) =>
      new Date(d + 'T00:00:00').toLocaleDateString(intlLocale(), opts);
    const dateLine = data.date ? dateLong(data.date, { weekday: 'short', day: 'numeric', month: 'short' }) : t('Date TBD');
    const isPaid = isAdmin && data.venueType === 'paid' && costNumber > 0;
    const ready = [true, !!(data.date && data.time && endTime), !!data.location.trim(), audienceCount > 0].filter(Boolean).length;
    const canCreate = !!data.date && !!data.location.trim();
    const shiftStrip = (days: number) => {
      const b = new Date(stripFrom + 'T00:00:00');
      const next = toLocalDateString(new Date(b.getFullYear(), b.getMonth(), b.getDate() + days));
      setStripFrom(next < todayStr ? todayStr : next);
    };
    const freeLine = (c: { free: number; total: number }) =>
      heatLevel(c) === 4
        ? t('{free} of {total} free · no conflicts', { free: c.free, total: c.total })
        : t('{free} of {total} free', { free: c.free, total: c.total });

    const sessionCard = (
      <ComposerCard n={1} title={t('Session')} done>
        <PillField
          label={t('Rehearsal title (optional)')}
          hideLabel
          value={data.title}
          onChange={e => setData(prev => ({ ...prev, title: e.target.value }))}
          placeholder={getEffectiveTitle()}
        />
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Session type')}>
          {TYPE_OPTIONS.map(opt => (
            <Selector
              key={opt.value}
              size="md"
              selected={data.type === opt.value}
              onClick={() => handleTypeChange(opt.value)}
            >
              {typeText[opt.value]?.label ?? opt.label}
            </Selector>
          ))}
        </div>
      </ComposerCard>
    );

    const invitedCard = (
      <ComposerCard
        title={t("Who's invited")}
        trailing={
          dayFree ? (
            <span className={cn('bw-label-xs whitespace-nowrap', freeTone(dayFree))}>
              {t('{free} of {total} free', { free: dayFree.free, total: dayFree.total })}
            </span>
          ) : undefined
        }
      >
        {data.members.length === 0 ? (
          <p className="bw-body-sm text-muted-foreground">{t('No band members yet.')}</p>
        ) : (
          <>
            {audienceNote}
            <ul className="flex flex-col divide-y divide-border">{data.members.map(renderMemberRow)}</ul>
          </>
        )}
        {subsCard}
      </ComposerCard>
    );

    const dateCard = (
      <ComposerCard n={2} title={t('Date & time')} done={!!(data.date && data.time && endTime)}>
        <div className="flex items-center gap-1 min-w-0">
          <span className="bw-body-lg font-semibold shrink-0 mr-1">
            {stripFrom === todayStr ? t('Next 7 days') : `${dateLong(stripDays[0], { day: 'numeric', month: 'short' })} – ${dateLong(stripDays[6], { day: 'numeric', month: 'short' })}`}
          </span>
          <span className="bw-label-xs text-muted-foreground flex-1 min-w-0 truncate text-right">{t('From band calendars')}</span>
          <IconButton label={t('Previous week')} icon={<ChevronLeft />} variant="ghost" size="sm" onClick={() => shiftStrip(-7)} disabled={stripFrom <= todayStr} />
          <IconButton label={t('Next week')} icon={<ChevronRight />} variant="ghost" size="sm" onClick={() => shiftStrip(7)} />
        </div>
        <div className="grid grid-cols-7 gap-1.5" role="radiogroup" aria-label={t('Rehearsal date')}>
          {stripDays.map(d => {
            const c = stripFree?.get(d) ?? null;
            const on = d === data.date;
            const kind = busyKinds.get(d);
            const dt = new Date(d + 'T00:00:00');
            return (
              <button
                key={d}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={`${dateLong(d, { weekday: 'long', day: 'numeric', month: 'long' })}${c ? `, ${t('{free} of {total} free', { free: c.free, total: c.total })}` : ''}`}
                onClick={() => setData(prev => ({ ...prev, date: d }))}
                className={cn(
                  'min-w-0 rounded-[20px] py-2.5 flex flex-col items-center gap-1 cursor-pointer transition-colors',
                  on ? 'bg-surface-inverse text-surface-inverse-foreground' : 'bg-background text-foreground hover:bg-foreground/[0.06]',
                )}
              >
                <span className="bw-label-xs opacity-85">{dateLong(d, { weekday: 'short' })}</span>
                <span className="bw-h2 tabular-nums leading-none">{dt.getDate()}</span>
                {c ? (
                  <>
                    <FreeDots count={c} size={5} onColor={on ? 'var(--accent-gig)' : 'var(--success)'} />
                    <span className="bw-label-xs text-[9px] leading-tight text-center opacity-80">
                      {c.free}/{c.total}
                      <br />
                      {t('free')}
                    </span>
                  </>
                ) : (
                  <span className="bw-label-xs text-[9px] opacity-60 h-[26px] flex items-center">
                    {kind === 'gig' ? t('Gig') : '—'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <PillShell label={t('Start time')} htmlFor="cmp-reh-start" icon={<Clock />}>
            <TimePicker
              id="cmp-reh-start"
              value={data.time}
              onChange={val => setData(prev => ({ ...prev, time: val }))}
              accentColor={activeAccentColor}
              textSize="bw-body-lg"
              showIcon={false}
              className="h-full border-0 pb-0 [&_span]:font-medium hover:border-0"
            />
          </PillShell>
          <PillShell
            label={t('End time')}
            htmlFor="cmp-reh-end"
            icon={<Clock />}
            aside={<span className="bw-label-sm text-foreground">{data.duration}</span>}
          >
            <TimePicker
              id="cmp-reh-end"
              value={endTime}
              onChange={val => setEndTime(val)}
              accentColor={activeAccentColor}
              align="end"
              textSize="bw-body-lg"
              showIcon={false}
              className="h-full border-0 pb-0 [&_span]:font-medium hover:border-0"
            />
          </PillShell>
        </div>
        {hourFree && barWindow && (
          <div className="flex flex-col gap-2">
            <span className="bw-label-xs text-muted-foreground">
              {t("Who's free · {date}", { date: dateLong(data.date, { weekday: 'short', day: 'numeric', month: 'short' }) })}
            </span>
            <div className="flex gap-1.5" role="list">
              {hourFree.map(r => {
                const startM = toMinutes(r.slotStart) ?? 0;
                // Slots after midnight count from the start of the window.
                const m = startM < (toMinutes(barWindow.start) ?? 0) ? startM + 1440 : startM;
                const inside = m + 60 > barWindow.s && m < barWindow.e;
                return (
                  <div key={r.slotStart} role="listitem" className="flex-1 min-w-0 flex flex-col items-center gap-1">
                    <span
                      role="img"
                      aria-label={`${clockLabel(r.slotStart)}: ${t('{free} of {total} free', { free: r.free, total: r.total })}`}
                      className={cn('w-full h-7 rounded-lg', heatLevel(r) === 0 && 'bg-foreground/[0.08]', !inside && 'opacity-45')}
                      style={heatStyle(r)}
                    />
                    <span className={cn('bw-label-xs text-[10px] tabular-nums', inside ? 'text-foreground' : 'text-muted-foreground')}>
                      {clockLabel(r.slotStart)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {dayFree && (
          <p className={cn('bw-label-xs flex items-center gap-2', freeTone(dayFree))} aria-live="polite">
            <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-current shrink-0" />
            {freeLine(dayFree)}
          </p>
        )}
        <div className="flex flex-col gap-2">
          <span className="bw-label-xs text-muted-foreground">{t('Recurrence')}</span>
          <Segmented
            label={t('Recurrence')}
            value={data.recurrence}
            options={recurrenceOptions}
            onChange={freq => setData(prev => ({ ...prev, recurrence: freq }))}
          />
        </div>
        {renderSeriesEnds()}
      </ComposerCard>
    );

    const placeCard = (
      <ComposerCard n={3} title={isAdmin ? t('Place & cost') : t('Place')} done={!!data.location.trim()}>
        {renderLocationField(t('Search venue or studio…'))}
        {renderPlaceChips()}
        {data.address && <p className="bw-label-xs text-muted-foreground px-1 [overflow-wrap:anywhere]">{data.address}</p>}
        {isAdmin && (
          <>
            <Segmented
              label={t('Venue cost')}
              value={data.venueType}
              options={[
                { value: 'free', label: t('Free') },
                { value: 'paid', label: t('Paid') },
              ]}
              onChange={v =>
                setData(prev => (v === 'free' ? { ...prev, venueType: 'free', totalCost: '0' } : { ...prev, venueType: 'paid' }))
              }
            />
            {data.venueType === 'paid' && renderCostCard()}
          </>
        )}
      </ComposerCard>
    );

    const focusCard = (
      <ComposerCard
        n={4}
        title={t('Focus, note & tasks')}
        done={data.setlist.length > 0 || data.tasks.length > 0 || !!data.notes?.trim()}
      >
        <div className="flex flex-col gap-2">
          <span className="bw-label-xs text-muted-foreground">{t('Focus songs')}</span>
          <div className="flex flex-wrap gap-2">
            {data.setlist.map((song, idx) => (
              <button
                key={`${song.id}-${idx}`}
                type="button"
                aria-label={t('Remove {title}', { title: song.title })}
                onClick={() => setData(prev => ({ ...prev, setlist: prev.setlist.filter((_, i) => i !== idx) }))}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-background bw-label-sm cursor-pointer hover:bg-foreground/[0.06]"
              >
                {song.title}
                <X aria-hidden className="w-3.5 h-3.5 opacity-60" />
              </button>
            ))}
            <Selector size="md" selected={false} onClick={() => setSongPickerOpen(true)} icon={<Plus className="w-3.5 h-3.5" />}>
              {t('Add')}
            </Selector>
          </div>
          {!isEditing && <SavedSetlistPicker templates={templates} onPick={applySavedSetlist} />}
        </div>
        {renderFocusSuggestions()}
        <div className="flex flex-col gap-2">
          <label htmlFor="cmp-rehearsal-note" className="bw-label-xs text-muted-foreground">
            {t('Goal / notes (optional)')}
          </label>
          <textarea
            id="cmp-rehearsal-note"
            value={data.notes ?? ''}
            onChange={e => setData(prev => ({ ...prev, notes: e.target.value }))}
            rows={3}
            maxLength={2000}
            placeholder={t('e.g. Focus on ending transitions')}
            className="w-full rounded-[24px] bg-field border border-border px-4 py-3 bw-body-md text-foreground placeholder:text-muted-foreground/60 outline-none resize-none focus:border-2 focus:border-foreground"
          />
        </div>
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
            placeholder={t('Add a preparation task…')}
          />
          <PillButton variant="dark" size="md" fullWidth={false} onClick={handleAddNewTask} disabled={!newTaskText.trim()}>
            {t('Add')}
          </PillButton>
        </div>
        {data.tasks.length > 0 && renderTaskRows()}
      </ComposerCard>
    );

    const createButton = (
      <PillButton
        size="lg"
        onClick={handleSubmit}
        disabled={!canCreate}
        loading={isSubmitting}
        icon={<Check className="w-5 h-5" />}
        style={{ backgroundColor: 'var(--accent-gig)', color: 'var(--accent-gig-fg)' }}
      >
        {invitesSubs ? t('Schedule and invite') : t('Schedule rehearsal')}
      </PillButton>
    );

    const tile = (label: string, value: string) => (
      <div className="flex-1 min-w-0 rounded-[16px] bg-white/15 px-3 py-2 flex flex-col gap-1">
        <span className="bw-label-xs opacity-95">{label}</span>
        <span className="bw-label-md tabular-nums truncate">{value}</span>
      </div>
    );

    const previewCard = (
      <div className="rounded-[28px] p-5 flex flex-col gap-3 min-w-0 bg-accent-rehearsal text-accent-rehearsal-foreground">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="bw-label-xs rounded-full px-2.5 py-1 bg-white text-accent-rehearsal">{t('Rehearsal')}</span>
          <span className="bw-label-xs">{typeText[data.type]?.label}</span>
        </div>
        <h3 className="bw-display-lg text-[clamp(26px,11cqw,44px)] [overflow-wrap:anywhere]">{getEffectiveTitle()}</h3>
        <div className="flex flex-col gap-1.5">
          <span className="bw-body-md flex items-center gap-2">
            <Calendar aria-hidden className="w-4 h-4 shrink-0" />
            {dateLine}, {clockRange(data.time, endTime)}
          </span>
          <span className="bw-body-md flex items-center gap-2 min-w-0">
            <MapPin aria-hidden className="w-4 h-4 shrink-0" />
            <span className="truncate">{data.location.trim() || t('Location TBD')}</span>
          </span>
        </div>
        <div className="flex gap-2">
          {tile(t('Start'), clockLabel(data.time) || '—')}
          {tile(t('End'), clockLabel(endTime) || '—')}
          {isPaid && tile(t('Each'), perPersonLabel)}
        </div>
      </div>
    );

    const rsvpCard = (
      <div className="rounded-[20px] bg-background p-4 flex flex-col gap-3">
        <span className="bw-label-xs text-muted-foreground">{t('Each member gets an RSVP')}</span>
        {/* The two answers the band really gets (EventRSVPSheet, RsvpChoiceCard): no Maybe (case 310). */}
        <div className="grid grid-cols-2 gap-2" data-testid="rehearsal-preview-answers">
          {[
            { icon: <Check className="w-4 h-4" aria-hidden />, label: t('Going') },
            { icon: <X className="w-4 h-4" aria-hidden />, label: t("Can't make it") },
          ].map(x => (
            <span key={x.label} className="h-10 rounded-full bg-foreground/[0.06] flex items-center justify-center gap-1.5 bw-label-sm truncate px-2">
              {x.icon}
              {x.label}
            </span>
          ))}
        </div>
      </div>
    );

    const checklist = (
      <ul className="flex flex-col gap-2">
        <ComposerCheck done={audienceCount > 0}>
          {audienceCount === 1 ? t('{count} musician invited', { count: audienceCount }) : t('{count} musicians invited', { count: audienceCount })}
        </ComposerCheck>
        {isPaid && (
          <ComposerCheck done>
            {t('Room {cost} · split {each} each', { cost: `${sym().trim()}${data.totalCost}`, each: perPersonLabel })}
          </ComposerCheck>
        )}
        <ComposerCheck done={canCreate}>{t("Added to everyone's calendar")}</ComposerCheck>
      </ul>
    );

    const preview = (
      <ComposerPreview
        label={t('Live preview')}
        caption={t('As the band sees it')}
        className={landscape ? 'sticky top-0 min-h-[min(720px,calc(100dvh-140px))]' : undefined}
        footer={<>{accountErrorLine}{createButton}</>}
      >
        {previewCard}
        {rsvpCard}
        {checklist}
      </ComposerPreview>
    );

    const modeSwitch =
      onOpenPollBuilder && isAdmin ? (
        <div className={cn(landscape ? 'w-[340px]' : 'w-full order-last basis-full')}>
          <ComposerSegmented
            label={t('Scheduling mode')}
            value="direct"
            options={[
              { value: 'direct', label: t('Schedule directly') },
              { value: 'poll', label: t('Poll availability') },
            ]}
            onChange={v => {
              if (v === 'poll') {
                onClose();
                onOpenPollBuilder(carryOut());
              }
            }}
          />
        </div>
      ) : undefined;

    return (
      <ComposerShell
        kind="rehearsal"
        title={t('New rehearsal')}
        subline={t('Schedule · the band gets an RSVP')}
        closeLabel={t('Close rehearsal wizard')}
        onClose={requestClose}
        ready={{ done: ready, total: 4 }}
        headerCenter={modeSwitch}
        onSaveDraft={draftsEnabled ? handleSaveDraft : undefined}
        accent="var(--accent-gig)"
        accentFg="var(--accent-gig-fg)"
      >
        {landscape ? (
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1fr)] gap-4 items-start">
            <div className="flex flex-col gap-4 min-w-0">
              {sessionCard}
              {invitedCard}
              {focusCard}
            </div>
            <div className="flex flex-col gap-4 min-w-0">
              {dateCard}
              {placeCard}
            </div>
            {preview}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 items-start">
            <div className="flex flex-col gap-4 min-w-0">
              {sessionCard}
              {dateCard}
              {placeCard}
            </div>
            <div className="flex flex-col gap-4 min-w-0">
              {invitedCard}
              {focusCard}
              {preview}
            </div>
          </div>
        )}
      </ComposerShell>
    );
  };

  // ── MAIN RENDER ───────────────────────────────────────────

  // iPhone Duo: the wizard's close sits in the system column under the clock
  // (Figma "Closed · Rehearsal / New – 1 Session & roster").
  const closeInRail = useRailAction(isEditing ? undefined : requestClose, {
    label: t('Close rehearsal wizard'),
    icon: <X />,
    pane: true,
  });

  if (isEditing) {
    const typeLabel = typeText[data.type]?.label || t('Full Band');
    return (
      <>
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          data-wizard-type="rehearsal"
          style={{ '--wizard-accent': activeAccentColor } as React.CSSProperties}
          className="bw-pane-detail bw-fold-form fixed inset-0 z-[100] bg-background text-foreground flex flex-col h-full overflow-hidden"
        >
          {/* Header */}
          <header className="bw-edit-head shrink-0 px-4 pb-4 flex flex-col gap-3" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
            <div className="flex items-center gap-3 min-h-11">
              <NavBackButton pane label={t('Close edit rehearsal')} onClick={requestEditClose} />
              {/* iPhone Duo: Back is in the rail, so the tag leads the row
                  (as in the gig edit header) instead of floating top-right. */}
              <div className="flex-1 [[data-bw-rail-host]_&]:hidden" />
              <Tag variant="rehearsal">{t('Editing')}</Tag>
            </div>
            <div className="flex flex-col gap-1 min-w-0">
              <p className="bw-label-sm text-muted-foreground">
                {typeLabel}
                {data.recurrence !== 'once' && ` · ${recurrenceOptions.find(o => o.value === data.recurrence)?.label}`}
              </p>
              <h1 className="bw-h1 [overflow-wrap:anywhere]">{getEffectiveTitle()}</h1>
              <p className="bw-edit-sub bw-body-sm text-muted-foreground truncate">
                {formatDate(data.date)} · {clockRange(data.time, endTime)} · {data.location || t('Location TBD')}
              </p>
            </div>
          </header>

          {/* Scrollable body */}
          <PeekingScrollContainer className="flex-1 px-4 pt-1 pb-6 min-h-0">
            {renderEditAccordionView()}
          </PeekingScrollContainer>

          {/* CTA bar */}
          <div className="bw-edit-cta shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
            {accountErrorLine}
            <div className="grid grid-cols-[2fr_3fr] gap-3">
              <PillButton variant="outline" onClick={requestEditClose}>
                {t('Cancel')}
              </PillButton>
              <PillButton
                onClick={handleSubmit}
                disabled={!data.location.trim()}
                loading={isSubmitting}
                icon={<Check className="w-[18px] h-[18px]" />}
              >
                {t('Save rehearsal')}
              </PillButton>
            </div>
          </div>
        </motion.div>
        {modals}
        {editNavGuard.sheet}
        <UnsavedChangesSheet
          open={editLeaveOpen}
          title={t('Save your changes?')}
          body={t('You changed this event. Save to keep the changes, or discard them.')}
          saving={isSubmitting}
          onKeepEditing={() => setEditLeaveOpen(false)}
          onDiscard={() => {
            setEditLeaveOpen(false);
            onClose();
          }}
          onSave={() => {
            setEditLeaveOpen(false);
            void handleSubmit();
          }}
        />
      </>
    );
  }

  return (
    <>
      {composerOn && renderComposer()}
      {!composerOn && (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        data-wizard-type="rehearsal"
        style={{ '--wizard-accent': activeAccentColor } as React.CSSProperties}
        className="bw-pane-detail bw-fold-form fixed inset-0 z-[100] bg-background text-foreground flex flex-col h-full overflow-hidden"
      >
        {/* Header: Top Bar + wizard steps (Figma "Rehearsal / New") */}
        <header className="shrink-0 px-4 pb-3 flex flex-col gap-3" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
          <div className="flex items-center gap-3 min-h-11">
            <NavBackButton pane label={step > 0 ? t('Back') : t('Cancel')} onClick={handleBack} />
            <FitText as="h2" text={t('New rehearsal')} sizes={FIT.h1} maxLines={1} className="flex-1 min-w-0 bw-h1" />
            {!closeInRail && (
              <IconButton label={t('Close rehearsal wizard')} icon={<X />} variant="ghost" onClick={requestClose} />
            )}
          </div>
          <WizardSteps current={step} steps={STEPS.map(s => ({ ...s, title: stepTitles[s.id] ?? s.title }))} maxAccessibleStep={maxAccessibleStep} onSelectStep={(s) => setStep(s)} />
        </header>

        {/* Scrollable body */}
        <PeekingScrollContainer className="flex-1 px-4 pt-2 pb-6 min-h-0">
          {step === 0 && renderSessionRosterStep()}
          {step === 1 && renderDateLocationStep()}
          {step === 2 && renderWhoStep()}
          {step === 3 && renderReviewExtrasStep()}
        </PeekingScrollContainer>

        {/* CTA bar */}
        <div className="shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
          {step === STEPS.length - 1 && (
            <p className="bw-body-sm text-muted-foreground pb-3">{whoIsToldLine}</p>
          )}
          {accountErrorLine}
          <div className="grid grid-cols-[2fr_3fr] gap-3">
            <PillButton variant="outline" onClick={step > 0 ? handleBack : requestClose}>
              {step > 0 ? t('Back') : t('Cancel')}
            </PillButton>
            {step < STEPS.length - 1 ? (
              <PillButton onClick={handleNext} disabled={!canProceed}>
                {t('Next')}
                <ArrowUpRight className="w-5 h-5" />
              </PillButton>
            ) : (
              <PillButton onClick={handleSubmit} loading={isSubmitting} icon={<Check className="w-[18px] h-[18px]" />}>
                {invitesSubs ? t('Create and invite') : t('Create rehearsal')}
              </PillButton>
            )}
          </div>
        </div>
      </motion.div>
      )}
      {modals}
      {draftsEnabled && (
        <LeaveWizardSheet
          open={leaveOpen}
          what="rehearsal"
          onSaveDraft={handleSaveDraft}
          notStored={draftNotStored}
          onDiscard={handleDiscardDraft}
          onKeepEditing={() => {
            setLeaveOpen(false);
            endNavLeave(false);
          }}
          discardLabel={draft ? t('Delete draft') : undefined}
        />
      )}
    </>
  );
};
