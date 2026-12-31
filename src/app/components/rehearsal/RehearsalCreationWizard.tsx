import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { FormTitle } from '@/app/components/bw/FormTitle';
import { BottomAction } from '@/app/components/bw/BottomAction';
import { AboveButton, AboveButtonHome, AboveButtonSlot } from '@/app/components/bw/AboveButton';
import { useOnline } from '@/lib/offline/useOnline';
import { askedText } from '@/lib/gigNextStep';
import { motion, AnimatePresence } from 'motion/react';
import {
  Calendar, Clock, MapPin, ArrowLeft, ArrowUpRight, Plus, AlertCircle,
  ChevronDown, X, Layers, CurrencyIcon, Guitar, Check,
  Drum, Sliders, Mic, Edit3, Music2, CheckSquare, Users, ChevronRight
} from '@/app/components/icons';
import { cn } from '@/app/components/ui/utils';
import { SongPicker, type PickedSong } from '@/app/components/ui/SongPicker';
import { getRehearsalAccentColor } from '@/app/components/ui/WizardAccentRail';
import { BwSheet, Card, IconButton, NavBackButton, PillButton, PillField, Selector, Tag } from '@/app/components/bw';
import { PeekingScrollContainer } from '@/app/components/ui/PeekingScrollContainer';
import { KeepAddress, useVenueRetype } from '@/app/components/ui/KeepAddress';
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
import { getSetlistSongIds, type Song, type Setlist } from '@/lib/services/songs';
import { loadRehearsalLibrary } from '@/lib/rehearsalLibrary';
import { supabase } from '@/lib/supabase';
import { LeaveWizardSheet } from '@/app/components/bw/LeaveWizardSheet';
import { saveEventDraft, deleteEventDraft, newDraftId, type EventDraft } from '@/lib/wizardDrafts';
import { useAutosavedDraft } from '@/app/hooks/useAutosavedDraft';
import { useSystemBack } from '@/lib/backStack';
import { useLeavesWithList } from '@/app/nav/useLeavesWithList';
import { useUnsavedGuard } from '@/lib/unsavedGuard';
import { useMoveAfterSave, type WaitingMove } from '@/app/hooks/useMoveAfterSave';
import { UnsavedChangesSheet } from '@/app/components/bw/UnsavedChanges';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';

import { FormTodos, useFormUndo } from '@/app/components/tasks/FormTodos';
import type { FormTodo } from '@/lib/todos';
import { RehearsalSetlistEditorModal } from './RehearsalSetlistEditorModal';
import { useRemovedToast } from '@/app/components/ui/useSetUndo';
import { putBack } from '@/lib/setBlocks';
import { RehearsalReviewSetlistModal } from './RehearsalReviewSetlistModal';
import { RehearsalSubsCard } from './RehearsalSubsCard';
import { SavedSetlistPicker, setlistHint, unreadText } from './SavedSetlistPicker';
import { toLocalDateString } from '../../../lib/dates';
import { getActiveSymbol as sym, useCurrency } from '@/lib/currency';
import { personName, personInitials } from '@/lib/personName';
import { parseGenres } from '@/lib/songGenres';
import { SavedCopyLine } from '@/app/components/bw/LoadFailed';
import { durationLabel } from '@/lib/gigDuration';
import { dateName, t, useT, getLocale } from '@/lib/i18n';
import { instrumentText } from '@/lib/instruments';
import { useToastClear } from '@/app/hooks/useToastClear';
import { builtinText } from '@/lib/i18n/builtins';
import { ComposerPreview, ComposerShell, useComposerLayout } from '@/app/components/composer/Composer';
import { useBandFreeDays, useBandFreeSlots } from '@/lib/bandAvailability';
import { heatLevel, toMinutes } from '@/lib/freeSlots';
import { freeTone, heatStyle } from '@/app/components/ui/FreeHeat';
import { fitsSession, sessionAudience } from '@/lib/sessionRoster';
import { memberInstrument } from '@/lib/bandMembership';
import { useFocusSuggestions } from './useFocusSuggestions';
import { newUuid } from '@/lib/uuid';
import { lineupChanges, readEditLineup, type EditLineup } from '@/lib/services/editLineup';
import { LoadFailed, StaleCopyNote } from '@/app/components/bw/LoadFailed';
import { lastSyncedAt } from '@/lib/lastSynced';
import { clockLabel, clockRange } from '@/lib/clock';
import { recurrenceOf } from '@/lib/eventOverviewEdit';
import { defaultSeriesEnd, readSeriesEnd, seriesSpan, withSeriesEnd, type SeriesEnd } from '@/lib/seriesEnds';
import { rehearsalCadence } from '@/app/components/event/format';
import { SeriesEndsField } from '@/app/components/series/SeriesEndsField';
import { recentRehearsalPlaces, type PlaceSourceEvent } from '@/lib/rehearsalPlaces';
import { listGigSubsForRehearsal } from '@/lib/services/rehearsalSubs';
import { bandRehearsals, betterDay, nextFreeDay, proposeRehearsal, takenBy, weekOf, type PlannedEvent } from '@/lib/nextRehearsal';
import { useBusyDaysOn, whoIsBusy, type BandDate } from '@/lib/whoIsBusy';
import { lineupWords } from '@/lib/lineupWords';
import { FormCard, FormRow, ROW_FIELD, ROW_LEAD, RowInput } from '@/app/components/bw/FormRow';
import { FoldCard } from '@/app/components/bw/FoldCard';
import { HomeLabel, ROW_TITLE } from '@/app/components/home/HomeLabel';
import { SongWords } from '@/app/components/strong/SongRows';
import { LiveGigPreview } from '@/app/components/duo/previews/LiveGigPreview';
import { useLaptopPose, useLeadingCompanion } from '@/app/components/duo';
import { tickWords } from '@/lib/tickWords';

/** The gig's booked subs, when the picker had not read them yet; none if they can't be read now. */
const bookedSubIds = async (gigId: string): Promise<string[]> => {
  const read = listGigSubsForRehearsal(gigId).then(({ data, error }) => (error ? [] : data.map((s) => s.deputy_id)));
  return Promise.race([read, new Promise<string[]>((done) => setTimeout(() => done([]), 4000))]).catch(() => []);
};

/** The series' end: as picked, else 3 months from its first date (owner request Dec 15). */
const cadenceOf = (r: string) => ({ frequency: r === 'biweekly' ? 'weekly' : r, interval: r === 'biweekly' ? 2 : 1 });
const seriesEndOf = (d: { date: string; recurrence: string; seriesEnd?: SeriesEnd }): SeriesEnd =>
  d.seriesEnd ?? defaultSeriesEnd(d.date || '', d.recurrence === 'once' ? null : cadenceOf(d.recurrence));

function dbSongToRehearsalSong(song: Song): RehearsalSong {
  const secs = song.duration_seconds || 0;
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return {
    id: song.id,
    title: song.title,
    artist: song.artist || '',
    key: song.key,
    duration: secs > 0 ? `${m}:${String(s).padStart(2, '0')}` : '0:00',
    priority: song.priority || 'medium',
    type: 'song',
    // Library groups and filters by genre (first tag), then the old folder.
    category: parseGenres(song.genre)[0] || song.category,
  };
}

function dbSetlistToTemplate(setlist: Setlist, songIds: string[], keys?: Record<string, string>): SetlistTemplate {
  return {
    id: setlist.id,
    name: setlist.name,
    songIds,
    keys,
    version: 1,
    updatedAt: setlist.updated_at || setlist.created_at,
    updatedBy: setlist.created_by || '',
  };
}

const DEFAULT_CHECKLIST = ['Instrument', 'Cables', 'Tuner', 'Power Supply', 'Spare Strings/Sticks', 'Earplugs'];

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
  existingEvents?: Array<NonNullable<PickerSourceEvents>[number] & PlaceSourceEvent & PlannedEvent & Partial<BandDate>>;
  /** Reopen an unfinished "New rehearsal" saved as a draft (lib/wizardDrafts). */
  draft?: EventDraft | null;
  /** Whose drafts: with no signal the server can't be asked who I am. */
  currentUserId?: string | null;
  /** To-dos to start with (a to-do list template). */
  initialTasks?: { title: string; templateId?: string; dueOffset?: number; required?: boolean; who?: string[] }[];
  /** The day picked in Calendar ("Add rehearsal" on an empty date), YYYY-MM-DD (audit 05 #12). */
  initialDate?: string;
  /** "Add a rehearsal" on a gig (190): the gig, its lineup and songs to start from. */
  forGig?: { id: string; title: string; date: string; memberIds?: string[]; songIds?: string[]; songKeys?: Record<string, string> } | null;
  /** Started from a setlist: its songs, in its order. */
  startSongIds?: string[] | null;
  /** The keys that setlist plays them in, by song (330). */
  startSongKeys?: Record<string, string> | null;
}

type PickerSourceEvents = Parameters<typeof toDatePickerEvents>[0];

// ── Local building blocks (Figma "Rehearsal / New" frames) ──────────────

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
    <div role="radiogroup" aria-label={label} className={cn('p-1 gap-1 bg-card', options.length > 3 ? 'grid grid-cols-2 rounded-[22px]' : 'flex rounded-full')}>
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
            <Tag className="bg-foreground text-background" icon={<AlertCircle />}>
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

export const RehearsalCreationWizard: React.FC<Props> = ({ onClose, onDismiss, onCreate, editingEvent, onOpenPollBuilder, existingEvents, draft, currentUserId: me, initialTasks, initialDate, forGig, startSongIds, startSongKeys }) => {
  const t = useT();
  // A message ("Practice stopped · Resume") shows above its buttons.
  const barRef = useToastClear();
  const pickerEvents = useMemo(
    () => toDatePickerEvents(existingEvents, editingEvent?.eventId),
    [existingEvents, editingEvent?.eventId]
  );
  useCurrency(); // re-render money labels when the band currency changes
  const { selectedBand, isAdmin } = useBand();
  const isEditing = !!editingEvent;
  // One-tap places: where this band rehearsed lately, never made-up ones (UX review Dec 15),
  // nor another band's (the calendar holds them all).
  const recentPlaces = useMemo(() => recentRehearsalPlaces(bandRehearsals(existingEvents, selectedBand?.id)), [existingEvents, selectedBand?.id]);
  // 2.0: the page opens on a real proposal, the next free day at the usual time and place.
  const propose = () => proposeRehearsal({ events: existingEvents, bandId: selectedBand?.id, today: toLocalDateString(new Date()), day: initialDate, before: forGig?.date });
  const [proposal, setProposal] = useState(propose);
  // A draft restores the wizard where it was left (creation only).
  const ds = (!editingEvent && draft?.state ? draft.state : null) as Record<string, any> | null;
  const [askedUserId, setAskedUserId] = useState<string | null>(null);
  const currentUserId = me || askedUserId;

  useEffect(() => {
    if (me) return;
    supabase.auth.getUser().then(({ data: authData }) => {
      if (authData?.user?.id) {
        setAskedUserId(authData.user.id);
      }
    });
  }, [me]);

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
  const [isSetlistEditorOpen, setIsSetlistEditorOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<SetlistTemplate | null>(null);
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

  const online = useOnline();
  /** Songs and setlists come from the copy on this device (its day), or couldn't be read at all. */
  const [copy, setCopy] = useState<{ savedAt?: number; unread?: boolean }>({});
  useEffect(() => {
    if (!selectedBand?.id) return;
    let live = true;
    const fetchSongData = async () => {
      const lib = await loadRehearsalLibrary(selectedBand.id);
      if (!live) return;
      setLibrary(lib.songs.map(dbSongToRehearsalSong));
      setTemplates(lib.setlists.map(({ setlist, songIds, keys, unread, savedAt }) => ({ ...dbSetlistToTemplate(setlist, songIds, keys), unread, savedAt })));
      setCopy({ savedAt: lib.savedAt, unread: lib.unread });
    };
    fetchSongData();
    return () => {
      live = false;
    };
    // Back online: read again.
  }, [selectedBand?.id, online]);

  // Saved times come back as 22:00:00; the wizard works in HH:MM.
  const [endTime, setEndTime] = useState<string>((typeof ds?.endTime === 'string' && ds.endTime) || (editingEvent ? editingEvent.endTime?.slice(0, 5) || '22:00' : proposal.end));
  const [checklistChecked, setChecklistChecked] = useState<Set<number>>(new Set());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newTaskText, setNewTaskText] = useState<string>(() => (typeof ds?.newTaskText === 'string' ? ds.newTaskText : ''));

  // "Every 2 weeks" is weekly with interval 2: read as such, or a new date saved it as weekly.
  const initialRecurrence: RecurrenceType = recurrenceOf((editingEvent as any)?.is_recurring, (editingEvent as any)?.recurrence_rule);

  // Restored draft, or the to-dos of a template ("Use this list").
  const withDraft = (base: RehearsalState): RehearsalState => {
    if (ds?.data && typeof ds.data === 'object') {
      const kept = { ...base, ...(ds.data as Partial<RehearsalState>) };
      // No day was chosen in it: today's proposal, never a stale one.
      return ds.dated ? kept : { ...kept, date: base.date };
    }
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
            assignedTo: t.who?.length ? t.who : ['all'],
            type: 'prepare' as const,
            dueOffset: t.dueOffset,
            required: !!t.required,
          })),
      };
    }
    return base;
  };

  const removedToast = useRemovedToast();
  const [data, setData] = useState<RehearsalState>(() => withDraft({
    type: 'full_band',
    title: editingEvent?.title || '',
    location: editingEvent ? editingEvent.location || '' : proposal.place?.name ?? '',
    address: editingEvent ? editingEvent.venueAddress || '' : proposal.place?.address ?? '',
    date: editingEvent?.date || proposal.date,
    time: editingEvent ? editingEvent.time?.slice(0, 5) || '20:00' : proposal.start,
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

  /** The person chose the day (here, in the calendar or in the draft): not only the proposal. */
  const dayPicked = () => !!data.date && (data.date !== initialDateRef.current || !!ds?.dated || !!initialDate);
  // "Poll availability" keeps what was typed here (owner L1, Dec 15).
  const carryOut = (): RehearsalCarry => ({
    title: data.title.trim() || undefined,
    location: data.location.trim() || undefined,
    notes: data.notes?.trim() || undefined,
    // Only a day picked: the proposal is not a date the poll offers.
    date: dayPicked() ? data.date : undefined,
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
      const duration = durationLabel(diff, t);
      setData(prev => ({ ...prev, duration }));
    }
  }, [data.time, endTime, t]);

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
      // No place yet: saved as "not booked yet", the rehearsal's page asks for it later.
      location: data.location.trim() ? data.location : builtinText('TBD'),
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
    doneRef.current = true;
    deleteEventDraft(draftIdRef.current);
    return true;
  };

  // ── Drafts ──────────────────────────────────────────────────
  // What the user typed (the roster, the duration and the gig's subs fill in by themselves).
  const [filledSubs, setFilledSubs] = useState<string | null>(null);
  const subsKey = (ids?: string[]) => [...(ids ?? [])].sort().join();
  const snapshotOf = (d: RehearsalState, end: string) => JSON.stringify({ ...d, members: undefined, duration: undefined, subIds: filledSubs !== null && subsKey(d.subIds) === filledSubs ? undefined : d.subIds, endTime: end, newTaskText: newTaskText.trim() });
  const typedSnapshot = snapshotOf(data, endTime);
  const baselineRef = useRef<string | null>(null);
  if (baselineRef.current === null) baselineRef.current = typedSnapshot;
  const initialDateRef = useRef(data.date);
  // Back from the poll: what was typed before it, or there, is in no draft yet.
  const [broughtBack] = useState(() => !!ds?.carried && [ds.data?.title, ds.data?.notes, ds.data?.setlist, ds.data?.tasks].some((v) => v?.length > 0));
  const isDirty = broughtBack || typedSnapshot !== baselineRef.current;
  // The calendar came in after the page opened: proposed again, while nothing was typed.
  const seenEvents = useRef(existingEvents);
  useEffect(() => {
    if (seenEvents.current === existingEvents) return;
    const first = !seenEvents.current?.length;
    seenEvents.current = existingEvents;
    if (!first || isEditing || ds || isDirty) return;
    const p = propose();
    const next = { ...data, date: p.date, time: p.start, location: p.place?.name ?? '', address: p.place?.address ?? '' };
    setProposal(p);
    setData((prev) => ({ ...prev, date: next.date, time: next.time, location: next.location, address: next.address }));
    setEndTime(p.end);
    baselineRef.current = snapshotOf(next, p.end);
    initialDateRef.current = p.date;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingEvents]);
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
    else {
      // Typed and then put back as it was: no autosaved draft of a half-way state.
      if (draftsEnabled && autosavedRef.current && !doneRef.current) {
        if (draft && !ds?.carried) persistDraft();
        else deleteEventDraft(draftIdRef.current);
      }
      onClose();
    }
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
    // The date counts once the user picked it: otherwise it is only the proposal and the draft stays undated.
    const dated = dayPicked();
    return saveEventDraft({
      id: draftIdRef.current,
      userId: currentUserId,
      bandId: selectedBand?.id ?? null,
      title: getEffectiveTitle(),
      date: dated ? data.date : undefined,
      venue: data.location || undefined,
      eventType: 'rehearsal',
      state: { data, endTime, dated, newTaskText },
    }) !== null;
  };

  const { doneRef, autosavedRef } = useAutosavedDraft({ on: draftsEnabled && isDirty, typed: typedSnapshot, persist: persistDraft });

  const handleSaveDraft = () => {
    if (!currentUserId) return;
    if (!persistDraft()) {
      setDraftNotStored(true);
      setLeaveOpen(true);
      return;
    }
    doneRef.current = true;
    setLeaveOpen(false);
    onClose();
    endNavLeave(true);
  };

  const handleDiscardDraft = () => {
    // Reopened from a draft: throwing it away removes it from Drafts too.
    deleteEventDraft(draftIdRef.current);
    doneRef.current = true;
    setLeaveOpen(false);
    onClose();
    endNavLeave(true);
  };

  // Android Back: the leave sheet first, then close.
  useSystemBack(!isEditing, () => {
    if (leaveOpen) {
      setLeaveOpen(false);
      endNavLeave(false);
    }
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
  useLeavesWithList(isEditing, onDismiss ?? onClose, { typed: true });

  const editingWarnings = useMemo(() => {
    if (!editingEvent) return [];
    const w: string[] = [];
    if (!data.location || data.location === 'TBD') w.push('location');
    if (!data.date) w.push('date');
    if (!data.title && !getEffectiveTitle()) w.push('title');
    return w;
  }, [editingEvent, data.location, data.date, data.title, getEffectiveTitle]);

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

    return durationLabel(Math.round(totalSecs / 60), t);
  }, [data.setlist, data.setlistSnapshotFinal, t]);

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '';
    const parts = dateStr.split('-').map(Number);
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    // The same long date as the date field ("Wed, Dec 16, 2026"), never 12/16/2026.
    return dateName(d, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  };

  const handleTypeChange = (newType: RehearsalType) => {
    // The one already lit (a lineup picked by hand reads Other): the picks stay.
    if (newType === shownType) return;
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
  // In that setlist's keys (330): the band rehearses what it will play.
  const songsOf = (ids: string[], keys?: Record<string, string> | null) =>
    ids.flatMap((id): RehearsalSong[] => {
      const song = library.find((s) => s.id === id);
      return song ? [keys?.[id] ? { ...song, setKey: keys[id] } : song] : [];
    });
  const songsInSnapshot = (rows: RehearsalSetlistSnapshotFinal['songs']) =>
    songsOf(rows.map((r) => r.songId), Object.fromEntries(rows.flatMap((r) => (r.setKey ? [[r.songId, r.setKey]] : []))));
  const applySavedSetlist = (tpl: SetlistTemplate) => {
    const songs = songsOf(tpl.songIds, tpl.keys);
    setData(prev => ({ ...prev, setlist: songs, setlistSnapshotFinal: undefined }));
  };

  const handleCreateTemplate = (newTemplate: SetlistTemplate) => {
    setTemplates(prev => [newTemplate, ...prev]);
    applySavedSetlist(newTemplate);
  };

  // 190: started from a gig (or a setlist, 2.0), its songs come in once the catalog is loaded.
  const songsToStart = forGig?.songIds ?? startSongIds;
  const gigSongsApplied = useRef(false);
  useEffect(() => {
    if (gigSongsApplied.current || !songsToStart?.length || library.length === 0) return;
    gigSongsApplied.current = true;
    const songs = songsOf(songsToStart, forGig?.songIds ? forGig.songKeys : startSongKeys);
    if (data.setlist.length > 0) return;
    // They come with the page, nobody typed them: leaving at once doesn't ask about a draft.
    if (!isDirty) baselineRef.current = snapshotOf({ ...data, setlist: songs }, endTime);
    setData(prev => ({ ...prev, setlist: songs }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [songsToStart, library]);

  // 189: the gig this rehearsal is for, and the subs asked (new rehearsals, admins).
  const subsCard = !isEditing && isAdmin ? (
    <RehearsalSubsCard
      bandId={selectedBand?.id}
      fixedGig={forGig ? { id: forGig.id, title: forGig.title, date: forGig.date } : null}
      forEventId={data.forEventId}
      subIds={data.subIds}
      onChange={({ forEventId, subIds, filled }) => {
        if (filled) setFilledSubs(subsKey(subIds));
        setData(prev => ({ ...prev, forEventId, subIds }));
      }}
    />
  ) : null;
  const invitesSubs = !!data.forEventId && (data.subIds?.length ?? 0) > 0;

  // 12-11 one song picker: several songs at once, as in a gig's sets (#536).
  const handleSongsPicked = (pickedSongs: PickedSong[]) => {
    const songs: RehearsalSong[] = pickedSongs.map((picked) => ({
      id: picked.id,
      title: picked.title,
      artist: picked.artist,
      key: picked.key,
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
              keyAtSnapshot: song.key,
              ...(tpl.keys?.[sid] ? { setKey: tpl.keys[sid] } : {}),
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
    const legacySongs = songsInSnapshot(mergedSongs);
    setData(prev => ({ ...prev, setlistSnapshotFinal: snapshot, setlist: legacySongs, selectedTemplateIdsInOrder: [] }));
    setIsSetlistConfirmed(false);
  };

  const handleUpdateSnapshot = (updatedSnapshot: RehearsalSetlistSnapshotFinal) => {
    const legacySongs = songsInSnapshot(updatedSnapshot.songs);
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
  const makeTask = (text: string): RehearsalTask => ({
    id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text,
    completed: false,
    assignedTo: ['all'],
    type: 'prepare'
  });
  // Added as the to-do's words, so it is saved in the language it is shown in.
  const suggestions = [t('Bring chord charts'), t('Set up PA early'), t('Record audio'), t('Review bridge vocal harmonies'), t('Bring spare cables')]
    .filter(words => !data.tasks.some(task => task.text === words));
  const tasksText = (n: number) => (n === 1 ? t('{count} to-do', { count: n }) : t('{count} to-dos', { count: n }));
  const taskPeople = useMemo(() => data.members.filter(m => m.id).map(m => ({ id: m.id, name: m.name })), [data.members]);
  const taskRow = (task: RehearsalTask): FormTodo => ({
    key: task.id, title: task.text, who: task.assignedTo.filter(id => id !== 'all'), offset: task.dueOffset ?? null, due: task.dueDate ?? null, required: !!task.required,
  });
  /** The same to-do block as on the rehearsal's page; saved with the form. */
  const todoUndo = useFormUndo();
  const renderTodos = (bare = true, quick?: string[]) => (
    <FormTodos
      undo={todoUndo}
      todos={data.tasks.map(taskRow)}
      onTodos={(change) =>
        setData(prev => {
          const was = new Map(prev.tasks.map(task => [task.id, task]));
          return {
            ...prev,
            tasks: change(prev.tasks.map(taskRow)).map(({ key, title, who, offset, due, required }) => ({
              ...(was.get(key) ?? { completed: false, type: 'prepare' as const }),
              id: key, text: title, assignedTo: who.length ? who : ['all'], dueOffset: offset ?? undefined, dueDate: due ?? null, required: !!required,
            })),
          };
        })
      }
      people={taskPeople}
      meId={currentUserId}
      eventDate={data.date || null}
      bandId={selectedBand?.id}
      text={newTaskText}
      onText={setNewTaskText}
      hint={isEditing ? t('Add new ones here. Those already written are on the rehearsal’s page.') : undefined}
      bare={bare}
      activeColor={activeAccentColor}
      quick={quick}
    />
  );

  // ── Shared field groups ───────────────────────────────────

  // "Ends: never / on a date / after N times" under Recurrence (owner request Dec 15).
  const renderSeriesEnds = () => {
    if (data.recurrence === 'once' || !data.date) return null;
    const cadence = cadenceOf(data.recurrence);
    return (
      <SeriesEndsField
        startYmd={String((isEditing && (editingEvent as any)?.seriesDate) || data.date).slice(0, 10)}
        cadence={cadence}
        value={seriesEndOf(data)}
        onChange={(end) => setData((prev) => ({ ...prev, seriesEnd: end }))}
        cadenceLabel={rehearsalCadence(true, cadence, data.date)}
        countLabel={(count) => (count === 1 ? t('1 rehearsal') : t('{count} rehearsals', { count }))}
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

  // Display text of the session types (TYPE_OPTIONS keeps the English for logic and saved titles).
  const typeText: Record<string, { label: string; subtitle: string }> = {
    full_band: { label: t('Full Band'), subtitle: t('Everyone, full set') },
    vocals: { label: t('Vocals', { context: 'rehearsal' }), subtitle: t('Harmonies & leads') },
    rhythm: { label: t('Rhythm'), subtitle: t('Drums, bass, keys') },
    acoustic: { label: t('Acoustic'), subtitle: t('Unplugged set') },
    custom: { label: t('Other'), subtitle: t('Custom lineup') },
  };
  const warningFieldText: Record<string, string> = {
    location: t('location'),
    date: t('date'),
    title: t('title'),
  };

  // Who comes: everyone (no picks), the people picked, or nobody yet (106).
  const inAudience = (id: string) => !data.audienceNone && (data.audienceIds.length === 0 || data.audienceIds.includes(id));
  const audienceCount = data.audienceNone ? 0 : data.audienceIds.length === 0 ? data.members.length : data.audienceIds.length;
  /** Somebody left out by hand: not the full band any more, a lineup of its own. */
  const shownType: RehearsalType = data.type === 'full_band' && !data.members.every((m) => inAudience(m.id)) ? 'custom' : data.type;
  // What happens on Create, said before it (UX review Dec 15): the others on
  // the roster are told; you are marked as going.
  const others = data.members.filter((m) => m.id !== currentUserId && inAudience(m.id)).map((m) => m.name);
  // With no signal Create keeps it on this device and the notices leave with it, later: said as it is.
  const nextStepLine =
    askedText(t, others, online) ??
    (online ? t('Only you are on this rehearsal: nobody else is told.') : t('No signal: it’s saved on this device and sent when you’re back online.'));
  // The same line, in the same place, as New gig.
  const renderNextStep = () => (
    <p className="bw-body-sm text-muted-foreground" data-testid="rehearsal-next-step">
      {nextStepLine}
    </p>
  );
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
          const isSelected = shownType === opt.value;
          const isLastOdd = idx === TYPE_OPTIONS.length - 1 && TYPE_OPTIONS.length % 2 !== 0;
          return (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={isSelected}
              onClick={() => {
                handleTypeChange(opt.value);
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
          <span className={cn('flex-1 min-w-0 flex flex-col gap-0.5', tickWords(isSelected))}>
            <span className="bw-label-md truncate">
              {member.id === currentUserId ? t('You') : member.name}
            </span>
            <span className="bw-body-sm text-muted-foreground truncate">{instrumentText(member.role) || t('Member')}</span>
          </span>
        </button>
      </li>
    );
  };

  // Walk 7, F2: another place typed doesn't keep this one's address.
  const venuePlace = useVenueRetype({ venue: data.location, address: data.address, city: '' });
  const typePlace = (val: string) =>
    setData(prev => {
      const { venue, address } = venuePlace.retype({ venue: prev.location, address: prev.address, city: '' }, val);
      return { ...prev, location: venue, address };
    });
  const placeCame = (location: string, address: string) => {
    venuePlace.came({ venue: location, address, city: '' });
    setData(prev => ({ ...prev, location, address }));
  };
  const keepAddress = () => {
    const { address } = venuePlace.keep();
    setData(prev => ({ ...prev, address }));
  };

  const renderLocationField = (placeholder: string) => (
    <div className="flex flex-col gap-2 min-w-0">
      <PillShell label={t('Place')} icon={<MapPin />}>
        <VenueAutocomplete
          value={data.location}
          onChange={typePlace}
          onSelect={place => {
            // Location = venue (or street), Address = the rest: never the same text twice.
            const { location, address } = venueFields(place);
            placeCame(location, address);
          }}
          placeholder={placeholder}
          below={<KeepAddress offer={venuePlace.offer} onKeep={keepAddress} />}
          className="border-0 pb-0 h-11 text-lg font-medium normal-case tracking-normal text-foreground placeholder:text-muted-foreground/60"
        />
      </PillShell>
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
        <PillShell label={t('Starts')} htmlFor="rehearsal-start" icon={<Clock />}>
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
          label={t('Ends')}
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

  // ── TABLET COMPOSER (Figma iPad · 05 "Rehearsal / New · Schedule directly")
  // On a tablet and a computer the page is in columns, with the rehearsal as the band will see it beside it.
  const composerLayout = useComposerLayout();
  const composerOn = composerLayout.composer && !isEditing;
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
  }, [data.time, endTime, t]);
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

  // The whole week of the day: a day more of them are free on is said beside it.
  const [weekFrom, weekTo] = data.date ? weekOf(data.date) : ['', ''];
  const dayFreeMap = useBandFreeDays({
    bandId: selectedBand?.id,
    from: weekFrom,
    to: weekTo,
    start: data.time,
    end: endTime,
    excludeEventId: editingEvent?.eventId,
    enabled: !isEditing && !!data.date,
  });

  const dayFree = !isEditing && data.date ? dayFreeMap?.get(data.date) ?? null : null;
  const busyDays = useBusyDaysOn(data.date, !isEditing);
  const notFree = whoIsBusy({
    bandId: selectedBand?.id ?? '',
    members: data.members.map((m) => ({ userId: m.id, name: m.id === currentUserId ? t('You') : m.name.trim().split(/\s+/)[0] || t('Member') })),
    date: data.date,
    start: data.time,
    end: endTime,
    busyDays,
    events: (existingEvents ?? []) as BandDate[],
    count: dayFree,
  });
  // The day is taken: by what, and the next one that isn't (before the gig, when it prepares one).
  const taken = useMemo(() => (isEditing ? null : takenBy(existingEvents, data.date)), [isEditing, existingEvents, data.date]);
  const better = !isEditing && !taken
    ? betterDay({ date: data.date, today: toLocalDateString(new Date()), free: dayFreeMap, events: existingEvents, before: forGig?.date })
    : null;
  const freeAfter = useMemo(() => (taken ? nextFreeDay(existingEvents, data.date, forGig?.date) : null), [taken, existingEvents, data.date, forGig?.date]);

  const songRowCls = 'flex items-center gap-3 pl-4 pr-1 py-2 rounded-[16px] bg-background';

  const removeSetlistSong = (idx: number) => {
    const was = data.setlist.map((song) => ({ uid: song.id, song }));
    const gone = was[idx];
    if (!gone) return;
    setData(prev => ({ ...prev, setlist: prev.setlist.filter((_, i) => i !== idx) }));
    removedToast.song(gone.song.title, () =>
      setData(prev => ({ ...prev, setlist: putBack(prev.setlist.map((song) => ({ uid: song.id, song })), gone, was).map((x) => x.song) })));
  };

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
                <SongWords title={song.title} artist={song.artist} songKey={song.setKey ?? song.key} own={song.key} />
                <span className="bw-label-sm text-muted-foreground shrink-0">{song.duration}</span>
                <IconButton
                  label={t('Remove {title}', { title: song.title })}
                  icon={<X />}
                  variant="ghost"
                  size="sm"
                  onClick={() => removeSetlistSong(idx)}
                />
              </li>
            ))}
          </ol>
        </div>
      )}

    </>
  );

  // ── THE ONE PAGE (2.0) ───────────────────────────────────────
  // A rehearsal is a day, a time and a place, already proposed; its name writes itself
  // and everybody comes. The rest waits, closed, saying what it holds: the same rows as New gig.
  const placeSet = !!data.location.trim() && data.location !== builtinText('TBD');
  const dayText = (d: string) => dateName(new Date(d + 'T00:00:00'), { weekday: 'short', month: 'short', day: 'numeric' });

  /** What the day holds already, by name; or why this day and not the one before. */
  const dayNote = (() => {
    const says = (day: string, e: PlannedEvent) => {
      const hours = e.time ? clockRange(e.time.slice(0, 5), e.endTime?.slice(0, 5)) : '';
      const what = e.title?.trim() || t('Untitled Event');
      return hours ? t('{day} has {event}, {time}.', { day: dayText(day), event: what, time: hours }) : t('{day} has {event}.', { day: dayText(day), event: what });
    };
    if (taken) {
      return (
        <div role="status" data-testid="rehearsal-day-taken" className="flex flex-col items-start gap-2 pt-1 pb-2">
          <p className="bw-body-sm text-foreground [overflow-wrap:anywhere]">{says(data.date, taken)}</p>
          {freeAfter && (
            <PillButton variant="outline" size="md" fullWidth={false} onClick={() => setData((prev) => ({ ...prev, date: freeAfter }))}>
              {t('Move it to {day}', { day: dayText(freeAfter) })}
            </PillButton>
          )}
        </div>
      );
    }
    if (proposal.over && data.date === proposal.date) {
      return (
        <p data-testid="rehearsal-day-why" className="bw-body-sm text-muted-foreground pb-1 [overflow-wrap:anywhere]">
          {says(proposal.over.day, proposal.over.event)} {t('This is the next day with nothing on it.')}
        </p>
      );
    }
    return null;
  })();
  /** Who isn't free, by name when the band already shares it, else how many (as in New gig). */
  const freeText = dayFree
    ? heatLevel(dayFree) === 4
      ? t('{free} of {total} free · no conflicts', { free: dayFree.free, total: dayFree.total })
      : [
          t('{free} of {total} free', { free: dayFree.free, total: dayFree.total }),
          notFree.names.length > 0 ? t('Busy: {names}', { names: notFree.names.join(', ') }) : null,
          notFree.others > 0 ? t('{count} busy in another calendar', { count: notFree.others }) : null,
        ].filter(Boolean).join(' · ')
    : null;
  const freeLine = dayFree && (
    <div className="flex flex-col items-start gap-2">
      <p className={cn('bw-label-sm flex items-baseline gap-2', freeTone(dayFree))} aria-live="polite" data-testid="who-is-not-free">
        <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-current shrink-0 -translate-y-0.5" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{freeText}</span>
      </p>
      {/* Most of them can't: the day of the same week more of them can, one tap away. */}
      {better && (
        <PillButton variant="outline" size="md" fullWidth={false} data-testid="rehearsal-better-day" onClick={() => setData((prev) => ({ ...prev, date: better.day }))}>
          {t('{day}: {free} of {total} free', { day: dayText(better.day), free: better.free, total: better.total })}
        </PillButton>
      )}
    </div>
  );

  const askTheBand = () => {
    // The poll takes what was typed: only a draft that was in Drafts before stays there, as it is now.
    if (draftsEnabled && autosavedRef.current && !doneRef.current) {
      if (draft && !ds?.carried) persistDraft();
      else deleteEventDraft(draftIdRef.current);
    }
    doneRef.current = true;
    onClose();
    onOpenPollBuilder?.(carryOut());
  };
  const pollRow = onOpenPollBuilder && isAdmin && (
    <button
      type="button"
      data-testid="rehearsal-ask-band"
      onClick={askTheBand}
      className="w-full min-h-[64px] px-4 py-3 flex items-center gap-3 text-left cursor-pointer rounded-[24px] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground"
    >
      <span className="flex-1 min-w-0 flex flex-col gap-1">
        <span className={ROW_TITLE}>{t('Not sure of the day?')}</span>
        <span className="bw-body-sm text-muted-foreground [overflow-wrap:anywhere]">{t('Ask the band: everyone votes on the days you offer.')}</span>
      </span>
      <ChevronRight className="w-5 h-5 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );

  const typeChips = (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Session type')}>
      {TYPE_OPTIONS.map(opt => (
        <Selector key={opt.value} size="md" selected={shownType === opt.value} onClick={() => handleTypeChange(opt.value)}>
          {typeText[opt.value]?.label ?? opt.label}
        </Selector>
      ))}
    </div>
  );
  const whoComes = data.members.length === 0
    ? t('No band members yet.')
    : [data.type !== 'full_band' ? typeText[data.type]?.label : null, audienceCount === 0 ? t('Nobody yet') : lineupWords(t, audienceCount, data.members.length)].filter(Boolean).join(' · ');

  const repeatRule = data.recurrence === 'once' ? null : cadenceOf(data.recurrence);
  const repeatSpan = repeatRule && data.date ? seriesSpan(data.date, withSeriesEnd({ ...repeatRule }, seriesEndOf(data), data.date)) : null;
  const repeatText = repeatRule && data.date
    ? [recurrenceOptions.find((o) => o.value === data.recurrence)?.label, repeatSpan ? t('Until {date}', { date: dayText(repeatSpan.last) }) : null].filter(Boolean).join(' · ')
    : t('One time');

  const songsText = data.setlist.length === 0
    ? t('No songs yet')
    : `${data.setlist.length === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: data.setlist.length })} · ${data.setlist.slice(0, 2).map((s) => s.title).join(', ')}`;
  const gigTitle = data.forEventId ? (forGig?.id === data.forEventId ? forGig.title : existingEvents?.find((e) => e.eventId === data.forEventId)?.title) : null;
  const roomPaid = isAdmin && data.venueType === 'paid' && costNumber > 0;

  /** Beside a wide page there is room for who is free hour by hour, around the hours picked. */
  const hoursRow = hourFree && barWindow && (
    <div className="px-4 pt-3 pb-3 flex flex-col gap-2">
      <span className="bw-label-xs text-muted-foreground">
        {t("Who's free · {date}", { date: dateName(new Date(data.date + 'T00:00:00'), { weekday: 'short', day: 'numeric', month: 'short' }) })}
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
              <span className={cn('bw-label-xs tabular-nums', inside ? 'text-foreground' : 'text-muted-foreground')}>
                {clockLabel(r.slotStart)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );

  // The rehearsal in one card of rows, the same on a phone and in the columns of a tablet and a computer.
  const renderRows = () => (
      <FormCard testId="rehearsal-rows">
        <FormRow label={t('Date')} testId="rehearsal-row-date" cue="pick">
          <DatePicker
            id="rehearsal-date"
            value={data.date}
            onChange={d => setData(prev => ({ ...prev, date: d }))}
            accentColor={activeAccentColor}
            placeholder={t('Select rehearsal date…')}
            showIcon={false}
            events={pickerEvents}
            availability={{ bandId: selectedBand?.id, start: data.time, end: endTime }}
            lead
            className={cn(ROW_FIELD, ROW_LEAD)}
          />
          <div className="pb-1 flex flex-col gap-1">
            {freeLine}
            {dayNote}
          </div>
        </FormRow>
        <div className="grid grid-cols-2 divide-x divide-border">
          <FormRow label={t('Starts')} htmlFor="rehearsal-start" cue="pick">
            <TimePicker
              id="rehearsal-start"
              value={data.time}
              onChange={val => setData(prev => ({ ...prev, time: val }))}
              accentColor={activeAccentColor}
              textSize="text-[19px]"
              showIcon={false}
              className={ROW_FIELD}
            />
          </FormRow>
          <FormRow label={t('Ends')} htmlFor="rehearsal-end" side={<span className="bw-label-sm text-muted-foreground">{data.duration}</span>} cue="pick">
            <TimePicker
              id="rehearsal-end"
              value={endTime}
              onChange={val => setEndTime(val)}
              accentColor={activeAccentColor}
              align="end"
              textSize="text-[19px]"
              showIcon={false}
              className={ROW_FIELD}
            />
          </FormRow>
        </div>
        {hoursRow}
        <FormRow label={t('Place')} testId="rehearsal-row-place" cue="type">
          <VenueAutocomplete
            value={placeSet ? data.location : ''}
            onChange={typePlace}
            onSelect={place => {
              // Location = venue (or street), Address = the rest: never the same text twice.
              const { location, address } = venueFields(place);
              placeCame(location, address);
            }}
            placeholder={t('Studio or address')}
            className={ROW_FIELD}
            below={<KeepAddress offer={venuePlace.offer} onKeep={keepAddress} />}
          />
          {placeSet && data.address && <p className="bw-body-sm text-muted-foreground pb-1 [overflow-wrap:anywhere]">{data.address}</p>}
          <div role="group" aria-label={t('Recent places')} className="flex flex-wrap gap-x-2 gap-y-4 pt-1 pb-2">
            {recentPlaces.filter((place) => place.name !== data.location).map((place) => (
              <Selector key={place.name} size="sm" selected={false} onClick={() => placeCame(place.name, place.address ?? '')}>
                {place.name}
              </Selector>
            ))}
            <Selector size="sm" selected={data.location === builtinText('TBD')} onClick={() => placeCame(builtinText('TBD'), '')}>
              {t('Not booked yet')}
            </Selector>
          </div>
        </FormRow>
        <FormRow label={t('Name', { context: 'event' })} htmlFor="rehearsal-title" cue="type">
          <RowInput id="rehearsal-title" value={data.title} onChange={e => setData(prev => ({ ...prev, title: e.target.value }))} placeholder={getEffectiveTitle()} />
        </FormRow>
        <FoldCard bare testId="rehearsal-who" title={t('Who comes')} value={whoComes}>
          {typeChips}
          <div className="flex items-center justify-between gap-3 min-h-11">
            <span className="bw-label-sm text-muted-foreground">
              {t('Band roster · {selected} of {total}', { selected: audienceCount, total: data.members.length })}
            </span>
            {audienceCount < data.members.length && (
              <PillButton variant="ghost" size="sm" fullWidth={false} className="-mr-3 min-h-11" icon={<Check className="w-4 h-4" />} onClick={() => setData(prev => ({ ...prev, audienceIds: [], audienceNone: false }))}>
                {t('Select all')}
              </PillButton>
            )}
          </div>
          {audienceNote}
          <ul className="flex flex-col">{data.members.map(renderMemberRow)}</ul>
        </FoldCard>
        {pollRow}
      </FormCard>
  );
  const renderExtras = () => (
      <section className="flex flex-col gap-3">
        <HomeLabel>{t('Add only if you need it')}</HomeLabel>
        <FormCard testId="rehearsal-extras">
          <FoldCard bare testId="rehearsal-repeats" title={t('Repeats')} summary={repeatText}>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('Repeats')}>
              {recurrenceOptions.map((o) => (
                <Selector key={o.value} size="md" selected={data.recurrence === o.value} onClick={() => setData(prev => ({ ...prev, recurrence: o.value }))}>
                  {o.label}
                </Selector>
              ))}
            </div>
            {renderSeriesEnds()}
          </FoldCard>
          <FoldCard bare testId="rehearsal-songs" title={t('What to practice')} summary={songsText}>
            <div className="flex flex-wrap gap-2">
              <PillButton variant="outline" size="sm" fullWidth={false} icon={<Plus className="w-4 h-4" />} onClick={() => setSongPickerOpen(true)}>
                {t('Add songs')}
              </PillButton>
              <PillButton
                variant="outline"
                size="sm"
                fullWidth={false}
                icon={<Layers className="w-4 h-4" />}
                onClick={() => (data.setlistSnapshotFinal ? setIsReviewSetlistOpen(true) : openSetlistEditor(null))}
              >
                {t('Setlist template')}
              </PillButton>
            </div>
            <SavedSetlistPicker templates={templates} savedAt={copy.savedAt} unread={copy.unread} onPick={applySavedSetlist} />
            {renderSongLists()}
          </FoldCard>
          {subsCard && (
            <FoldCard bare testId="rehearsal-gig" title={t('For a gig')} summary={gigTitle || t('None')} defaultOpen={!!data.forEventId}>
              {subsCard}
            </FoldCard>
          )}
          {isAdmin && (
            <FoldCard bare testId="rehearsal-cost" title={t('Room cost')} summary={roomPaid ? `${sym().trim()}${data.totalCost} · ${t('{amount} each', { amount: perPersonLabel })}` : t('Free')}>
              <Segmented
                label={t('Room cost')}
                value={data.venueType}
                options={[
                  { value: 'free', label: t('Free') },
                  { value: 'paid', label: t('Paid') },
                ]}
                onChange={(v) => setData(prev => (v === 'free' ? { ...prev, venueType: 'free', totalCost: '0' } : { ...prev, venueType: 'paid' }))}
              />
              {data.venueType === 'paid' && renderCostCard()}
            </FoldCard>
          )}
          <FoldCard
            bare
            testId="rehearsal-todos"
            title={t('To-dos & notes')}
            summary={[data.tasks.length > 0 ? tasksText(data.tasks.length) : null, data.notes?.trim() || null].filter(Boolean).join(' · ') || t('Nothing yet')}
          >
            {renderTodos(true, suggestions)}
            {renderNotes('rehearsal-note')}
          </FoldCard>
        </FormCard>
      </section>
  );
  const renderPage = () => (
    <div className="flex flex-col gap-6 pt-1" data-testid="rehearsal-one-page">
      {renderRows()}
      {renderExtras()}
      {renderNextStep()}
    </div>
  );
  /** Under the page, or under the preview beside it: what is still missing, then Create. */
  const renderCreate = () => (
    <>
      {!placeSet && (
        <AboveButton>
          <p className="bw-body-sm text-muted-foreground mb-3" data-testid="rehearsal-still-missing">
            {t('Still missing: the place. You can add it later.')}
          </p>
        </AboveButton>
      )}
      {accountErrorLine}
      <BottomAction tells words={t('Create rehearsal')} about={!invitesSubs ? null : data.subIds?.length === 1 ? t('1 sub gets an invite') : t('{count} subs get an invite', { count: data.subIds?.length ?? 0 })} spoken={invitesSubs ? t('Create and invite') : undefined} onClick={handleSubmit} disabled={!data.date} loading={isSubmitting} icon={<Check className="w-5 h-5" />} />
    </>
  );

  const renderNotes = (id: string) => (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="bw-label-sm text-muted-foreground">
        {t('Goal / notes (optional)')}
      </label>
      <div className="relative">
        <textarea
          id={id}
          value={data.notes ?? ''}
          onChange={e => setData(prev => ({ ...prev, notes: e.target.value }))}
          rows={3}
          maxLength={2000}
          placeholder={t('e.g. Focus on ending transitions')}
          className="w-full rounded-[24px] bg-field border border-border pl-4 pr-12 py-3 bw-body-md text-foreground placeholder:text-muted-foreground/60 outline-none resize-none focus:border-2 focus:border-foreground"
        />
        {/* Typed here: the pencil of every row that is (FormRow's cue). */}
        <span aria-hidden className="absolute right-4 top-3 h-6 flex items-center pointer-events-none text-muted-foreground [&_svg]:w-5 [&_svg]:h-5"><Edit3 /></span>
      </div>
    </div>
  );

  // The rehearsal as it will be saved: beside the page on the Duo, on the Display in Laptop pose (as New gig).
  const laptopPose = useLaptopPose();
  const rehearsalPreview = (
    <LiveGigPreview
      kindLabel={t('Rehearsal')}
      typeLabel={data.type !== 'full_band' ? typeText[data.type]?.label : null}
      title={getEffectiveTitle()}
      dateLabel={data.date ? formatDate(data.date) : null}
      timeLabel={clockRange(data.time, endTime) || null}
      venue={placeSet ? data.location : ''}
      lineupCount={audienceCount}
      lineupNames={data.members.filter((m) => inAudience(m.id)).map((m) => m.name)}
      accent={activeAccentColor}
      accentFg="var(--accent-rehearsal-fg)"
    />
  );
  useLeadingCompanion(rehearsalPreview, !isEditing && !composerOn);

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
          <div role="alert" className="flex items-start gap-3 p-4 rounded-[20px] border-2 border-foreground">
            <AlertCircle className="w-5 h-5 text-foreground shrink-0" />
            <div className="flex flex-col gap-1">
              <span className="bw-label-sm text-foreground">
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
          summary={`${(typeText[shownType]?.label || t('Full Band'))} · ${recurrenceOptions.find(o => o.value === data.recurrence)?.label || t('One time')}`}
          hasWarning={!data.title.trim()}
          warningLabel={t('Missing title')}
        >
          <PillField
            label={t('Name', { context: 'event' })}
            value={data.title}
            onChange={e => setData(prev => ({ ...prev, title: e.target.value }))}
            placeholder={getEffectiveTitle()}
          />
          {renderTypeTiles()}
          <div className="flex flex-col gap-2">
            <span className="bw-label-sm text-muted-foreground">{t('Repeats')}</span>
            <Segmented
              label={t('Repeats')}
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
          summary={lineupUnread ? t('Not loaded') : totalAvailable === 1 ? t('{selected} of {total} musician selected', { selected: selectedCount, total: 1 }) : t('{selected} of {total} musicians selected', { selected: selectedCount, total: totalAvailable })}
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
            <p className="bw-body-md text-muted-foreground">{t('Change the songs on the rehearsal’s page.')}</p>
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
            <SavedCopyLine savedAt={copy.savedAt} />
            {templates.length === 0 && <p className="bw-body-sm text-muted-foreground">{copy.unread ? unreadText('all') : t('No saved setlists yet.')}</p>}
            <ul className="flex flex-col gap-2">
              {templates.slice(0, 4).map(template => {
                const inQueue = queueIds.includes(template.id);
                return (
                  <li key={template.id} className="flex items-center gap-3 pl-4 pr-2 py-2 rounded-[16px] bg-background">
                    <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                      <span className="bw-body-md truncate">{template.name}</span>
                      <span className="bw-body-sm text-muted-foreground">
                        {setlistHint(template)}
                      </span>
                    </span>
                    {!template.unread && <PillButton
                      variant={inQueue ? 'dark' : 'outline'}
                      size="sm"
                      fullWidth={false}
                      icon={inQueue ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                      onClick={() => handleAddToQueue(template.id)}
                    >
                      {inQueue ? t('Queued') : t('Add')}
                    </PillButton>}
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
          title={t('Gear & to-dos')}
          summary={`${tasksText(data.tasks.length)} · ${t('{checked} of {total} gear checked', { checked: checklistChecked.size, total: data.defaultChecklist.length })}`}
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
                    <span className={cn('bw-body-sm truncate', tickWords(checked))}>{builtinText(item)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="bw-label-sm text-muted-foreground">{t('To-dos')}</span>
            {renderTodos()}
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
        overline={t('Repeats')}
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

  // ── TABLET AND COMPUTER ─────────────────────────────────────
  // The phone's page in columns: the rehearsal's rows, what to add only if needed, and the
  // rehearsal as the band will see it. Same rows, state and save.

  const renderComposer = () => {
    const landscape = composerLayout.landscape;
    const preview = (
      <ComposerPreview
        label={t('Preview')}
        caption={t('As the band sees it')}
        className={cn('sticky top-0', landscape && 'min-h-[min(560px,calc(100dvh-140px))]')}
        footer={<div className="flex flex-col">{renderCreate()}</div>}
      >
        {React.cloneElement(rehearsalPreview, { bare: true })}
        {renderNextStep()}
      </ComposerPreview>
    );
    return (
      <ComposerShell
        kind="rehearsal"
        title={t('New rehearsal')}
        subline={[draft && !ds?.carried ? t('Draft') : null, selectedBand?.name].filter(Boolean).join(' · ')}
        closeLabel={t('Close')}
        onClose={requestClose}
        onSaveDraft={draftsEnabled ? handleSaveDraft : undefined}
        accent="var(--accent-gig)"
        accentFg="var(--accent-gig-fg)"
      >
        <div className="grid grid-cols-2 gap-6 items-start">
          <div className="flex flex-col gap-6 min-w-0">
            {renderRows()}
            {renderExtras()}
          </div>
          {preview}
        </div>
      </ComposerShell>
    );
  };

  // ── MAIN RENDER ───────────────────────────────────────────

  if (isEditing) {
    const typeLabel = typeText[shownType]?.label || t('Full Band');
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

          <AboveButtonHome>
          {/* Scrollable body */}
          <PeekingScrollContainer className="flex-1 px-4 pt-1 pb-6 min-h-0">
            {renderEditAccordionView()}
            <AboveButtonSlot />
          </PeekingScrollContainer>

          {/* CTA bar */}
          <div ref={barRef} className="bw-edit-cta shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
            {accountErrorLine}
            <div className="grid grid-cols-[2fr_3fr] gap-3">
              <AboveButton>
              <PillButton variant="outline" onClick={requestEditClose}>
                {t('Cancel')}
              </PillButton>
              </AboveButton>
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
          </AboveButtonHome>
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
        {/* Header: as New gig's */}
        <header
          className={cn('shrink-0 bg-background', laptopPose && 'flex flex-col')}
          style={{ paddingTop: 'var(--wizard-header-pt, calc(var(--safe-top) + 8px))', ...(laptopPose ? { maxHeight: 'var(--bw-display-h)' } : {}) }}
        >
          <div className="h-14 px-4 flex items-center gap-3 bw-status-clear">
            <NavBackButton pane onClick={requestClose} />
            <FormTitle title={t('New rehearsal')} />
            {draft && !ds?.carried && <span className="shrink-0 bw-label-sm text-muted-foreground">{t('Draft')}</span>}
          </div>
          {laptopPose && <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{React.cloneElement(rehearsalPreview, { compact: true })}</div>}
        </header>

        {/* Scrollable body */}
        <AboveButtonHome>
        <PeekingScrollContainer className="flex-1 px-4 pt-2 pb-6 min-h-0">
          {renderPage()}
          <AboveButtonSlot />
        </PeekingScrollContainer>

        {/* CTA bar */}
        <div ref={barRef} className="shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
          {renderCreate()}
        </div>
        </AboveButtonHome>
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
