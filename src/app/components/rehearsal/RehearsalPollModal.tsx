import React, { useState, useEffect, useMemo } from 'react';
import { AboveButton, AboveButtonHome, AboveButtonSlot } from '@/app/components/bw/AboveButton';
import { useOnline } from '@/lib/offline/useOnline';
import { motion, AnimatePresence } from 'motion/react';
import { X, Calendar, Clock, Sparkles, Send, ChevronLeft, ChevronRight, MapPin, Plus, Check } from '@/app/components/icons';
import { BarTitle } from '@/app/components/bw/BarTitle';
import { useBand } from '@/lib/BandContext';
import { getBandRoster } from '@/lib/services/bands';
import { PeekingScrollContainer } from '@/app/components/ui/PeekingScrollContainer';
import { useLaptopPose, useLeadingCompanion } from '@/app/components/duo';
import { SongPicker, type PickedSong } from '@/app/components/ui/SongPicker';
import { useFocusSuggestions } from './useFocusSuggestions';
import { getActiveSymbol as sym } from '@/lib/currency';
import { pollShareLabel } from './PollDetails';
import { cn } from '@/app/components/ui/utils';
import { IconButton, NavBackButton, PillButton, PillField, FormError } from '@/app/components/bw';
import { useErrorInView } from '@/app/components/bw/useErrorInView';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { SuggestionAccept } from '@/app/components/bw/SuggestInput';
import { useSystemBack } from '@/lib/backStack';
import { useLeavesWithList } from '@/app/nav/useLeavesWithList';
import { RailCover } from '@/lib/railActions';
import { TimePicker } from '@/app/components/ui/TimePicker';
import { VenueAutocomplete } from '@/app/components/ui/VenueAutocomplete';
import { venueFields } from '@/lib/services/location';
import {
  createOrPublishAdminPoll,
  newPublishRequestId,
  POLL_ALREADY_PUBLISHED,
  cleanNotesWithoutDays,
  type PollCarry,
  type RehearsalPoll,
} from '@/lib/services/rehearsalPolls';
import { toLocalDateString } from '../../../lib/dates';
import { DatePicker } from '@/app/components/ui/DatePicker';
import { personName, personInitials } from '@/lib/personName';
import { dateName, useT, shortWeekday } from '@/lib/i18n';
import { useToastClear } from '@/app/hooks/useToastClear';
import { userMessage } from '@/lib/userError';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { useBandFreeDays, useCandidateFreeCounts, slotKey } from '@/lib/bandAvailability';
import { FreeDots, FreeLabel, freeTone } from '@/app/components/ui/FreeHeat';
import { defaultPollWeek, pollWeekDays } from '@/lib/pollWeek';
import { ComposerCard, ComposerPreview, ComposerShell, useComposerLayout } from '@/app/components/composer/Composer';
import { clockLabel, clockRange } from '@/lib/clock';
import type { RehearsalCarry } from './types';
import { RehearsalSubsCard } from './RehearsalSubsCard';
import { tellSubsNotEmailed } from '@/lib/rehearsalTell';
import { takenBy, type PlannedEvent } from '@/lib/nextRehearsal';
import { lineupWords } from '@/lib/lineupWords';
import { builtinText } from '@/lib/i18n/builtins';
import { FormCard, FormRow, ROW_FIELD, ROW_LEAD } from '@/app/components/bw/FormRow';
import { FoldCard } from '@/app/components/bw/FoldCard';
import { HomeLabel, ROW_TITLE } from '@/app/components/home/HomeLabel';
import { EmptyState } from '@/app/components/ui/EmptyState';
import { tickWords } from '@/lib/tickWords';

/** What the poll keeps for the rehearsal it becomes: the to-dos and the repeat (104). */
export function pollCarryOf(carry: RehearsalCarry | null | undefined): PollCarry | null {
  if (!carry) return null;
  const tasks = (carry.tasks ?? [])
    .filter((x) => x.text.trim())
    .map((x) => {
      const who = (x.assignedTo ?? []).filter((id) => id && id !== 'all');
      return {
        title: x.text.trim(), dueOffset: x.dueOffset, ...(x.dueDate ? { dueDate: x.dueDate } : {}), assignedTo: who[0] ?? null,
        ...(who.length > 0 ? { assigneeIds: who } : {}), ...(x.required ? { required: true } : {}), notes: x.notes?.trim() || null,
      };
    });
  const recurrence = carry.recurrence && carry.recurrence !== 'once' ? carry.recurrence : undefined;
  if (tasks.length === 0 && !recurrence) return null;
  return {
    ...(tasks.length > 0 ? { tasks } : {}),
    ...(recurrence ? { recurrence, ...(carry.seriesEnd ? { seriesEnd: carry.seriesEnd } : {}) } : {}),
  };
}

interface TimeSlotDraft {
  id: string;
  proposed_date: string; // YYYY-MM-DD
  start_time: string; // HH:mm
  end_time: string; // HH:mm
}

interface RehearsalPollModalProps {
  isOpen: boolean;
  onClose: () => void;
  bandId: string;
  adminId: string;
  initialProposal?: RehearsalPoll | null;
  onSuccess?: () => void;
  onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
  /**
   * Back to the rehearsal wizard the poll was picked in ("Schedule directly"
   * on the iPad, Back on phones and the Duo). Not offered for a proposal.
   */
  onScheduleDirectly?: (carry: RehearsalCarry) => void;
  /** What was typed in "New rehearsal" before switching here (owner L1, Dec 15). */
  carry?: RehearsalCarry | null;
  /** The calendar on this phone: a day already taken is never proposed. */
  existingEvents?: PlannedEvent[];
}

const DAYS_META = [
  { dayIndex: 1, label: 'Mon' },
  { dayIndex: 2, label: 'Tue' },
  { dayIndex: 3, label: 'Wed' },
  { dayIndex: 4, label: 'Thu' },
  { dayIndex: 5, label: 'Fri' },
  { dayIndex: 6, label: 'Sat' },
  { dayIndex: 0, label: 'Sun' },
];

export const RehearsalPollModal: React.FC<RehearsalPollModalProps> = ({
  isOpen,
  onClose,
  bandId,
  adminId,
  initialProposal,
  onSuccess,
  onShowToast,
  onScheduleDirectly,
  carry,
  existingEvents,
}) => {
  const t = useT();
  // A message ("Practice stopped · Resume") shows above its buttons.
  const barRef = useToastClear();
  // iPad (data-bw-wide, no Duo rail): the poll opens as a one-screen composer
  // (Figma iPad · 05 "Rehearsal / New · Poll availability").
  const { composer: composerOn, landscape } = useComposerLayout();
  const laptopPose = useLaptopPose();
  const [voteBy, setVoteBy] = useState('');
  // Place, cost & songs (097), composer only.
  const [location, setLocation] = useState('');
  const [roomCost, setRoomCost] = useState('');
  const [focusSongs, setFocusSongs] = useState<{ id: string; title: string }[]>([]);
  const [songPickerOpen, setSongPickerOpen] = useState(false);
  // The gig it prepares (285): its booked subs are asked for dates too.
  const [forEventId, setForEventId] = useState<string | undefined>(undefined);
  // Who votes and the vote-by time (098). Nobody left out = every member.
  const [excluded, setExcluded] = useState<string[]>([]);
  const [voteByTime, setVoteByTime] = useState('18:00');
  const { selectedBand, refreshMembers } = useBand();
  // Who votes: the roster as it is now (someone may have just joined).
  useEffect(() => {
    if (isOpen) void refreshMembers?.();
  }, [isOpen]);
  // Another band's proposal (band A selected, B's proposal opened): B's
  // roster, loaded here; never A's (Codex #297 B4).
  const otherBand = !!bandId && selectedBand?.id !== bandId;
  const [otherMembers, setOtherMembers] = useState<{ user_id: string | null; profile: any }[] | null>(null);
  // Band B's roster could not be loaded: Publish stays off (an empty list
  // would invite everyone), and the sheet says why (Claude #297 round 3).
  const [rosterFailed, setRosterFailed] = useState(false);
  useEffect(() => {
    if (!isOpen || !otherBand) return;
    let live = true;
    setOtherMembers(null);
    setRosterFailed(false);
    void getBandRoster(bandId).then(
      ({ data, error }) => {
        if (!live) return;
        if (error || !data) setRosterFailed(true);
        else setOtherMembers(data);
      },
      () => { if (live) setRosterFailed(true); },
    );
    return () => { live = false; };
  }, [isOpen, otherBand, bandId]);
  const roster = useMemo(
    () =>
      ((otherBand ? otherMembers : selectedBand?.members) || [])
        .filter((m) => !!m.user_id)
        .map((m) => ({
          id: m.user_id as string,
          name: personName(m.profile, t('Band member')),
          initials: personInitials(m.profile, '?'),
        }))
        .filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i),
    [selectedBand, otherBand, otherMembers]
  );
  // Who votes is band B's: publishing before its roster is in would send an
  // empty or wrong invite list (Claude #297 round 3).
  const rosterLoading = otherBand && otherMembers === null;
  const rosterNote = otherBand && rosterFailed ? t("Couldn't load this band's members. Close and reopen to try again.") : null;
  // One id per opening of the form: a retry of the same publish is recognised (Codex #297 round 3).
  const publishRequestId = React.useRef<string>('');
  if (!publishRequestId.current) publishRequestId.current = newPublishRequestId();
  useEffect(() => {
    if (isOpen) publishRequestId.current = newPublishRequestId();
  }, [isOpen, initialProposal?.id]);
  const invitedIds = excluded.length === 0 ? [] : roster.filter((m) => !excluded.includes(m.id)).map((m) => m.id);
  // People picked in "New rehearsal" (104): everyone else is left out of the vote, once the roster is in.
  const [excludedFromCarry, setExcludedFromCarry] = useState<string[] | null>(null);
  useEffect(() => {
    if (!excludedFromCarry || roster.length === 0) return;
    setExcluded(roster.map((m) => m.id).filter((id) => !excludedFromCarry.includes(id) && id !== adminId));
    setExcludedFromCarry(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [excludedFromCarry, roster]);
  const [title, setTitle] = useState('');
  /** Offered in the empty title field, with an accept button: never typed in for the admin. */
  const titleSuggestion = t('Rehearsal'); // the rehearsal's name once a date is locked in, as one made by hand
  const [notes, setNotes] = useState('');

  // Generator preset state: Mon–Thu still ahead this week, or next week's (UX review Dec 15).
  const [defaultWeek] = useState(() => defaultPollWeek(new Date()));
  const [weekOffset, setWeekOffset] = useState<number>(defaultWeek.weekOffset); // 0 = this week, 1 = next week
  const [presetStartTime, setPresetStartTime] = useState('20:00');
  const [presetEndTime, setPresetEndTime] = useState('22:00');
  const [selectedPresetDays, setSelectedPresetDays] = useState<number[]>(defaultWeek.days);
  // Until a day is tapped, the picked days follow the week shown (this week's
  // days still ahead, or next week's Mon–Thu).
  const [daysTouched, setDaysTouched] = useState(false);
  useEffect(() => {
    if (!daysTouched) setSelectedPresetDays(pollWeekDays(new Date(), weekOffset));
  }, [weekOffset, daysTouched]);

  // Custom single slot inputs
  const [customDate, setCustomDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    return toLocalDateString(d);
  });
  const [customStartTime, setCustomStartTime] = useState('20:00');
  const [customEndTime, setCustomEndTime] = useState('22:00');

  // Candidate slots list
  const [timeSlots, setTimeSlots] = useState<TimeSlotDraft[]>([]);
  // The person has chosen the days: the ones proposed at the start never come back by themselves.
  const [daysChosen, setDaysChosen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Dec 20 feedback 271/272: Publish's own error, shown by the Publish
  // button (not at the top of the form, out of sight); `unsent`: the poll is
  // saved but the band wasn't told, and the button sends the notices again.
  const [publishError, setPublishError] = useState<{ message: string; unsent: boolean; retry: boolean } | null>(null);
  // A changed slot list or vote-by day: an old "can't publish" no longer applies to it.
  // Re-review: "Poll saved. The band wasn't told." stays: its Send it again is the only way to tell them.
  useEffect(() => {
    setPublishError((e) => (e?.unsent ? e : null));
  }, [timeSlots, voteBy, voteByTime]);

  // Leaving with something typed asks first (polls have no drafts).
  const snapshotOf = (v: {
    title: string;
    notes: string;
    location: string;
    roomCost: string;
    focusSongs: { id: string }[];
    excluded: string[];
    timeSlots: TimeSlotDraft[];
    voteBy: string;
    voteByTime: string;
    forEventId?: string;
  }) =>
    JSON.stringify([
      v.title,
      v.notes,
      v.location,
      v.roomCost,
      v.focusSongs.map((s) => s.id),
      v.excluded,
      v.timeSlots.map((s) => [s.proposed_date, s.start_time, s.end_time]),
      v.voteBy,
      v.voteByTime,
      v.forEventId ?? '',
    ]);
  const typedSnapshot = snapshotOf({ title, notes, location, roomCost, focusSongs, excluded, timeSlots, voteBy, voteByTime, forEventId });
  // What the poll opens with, set in the same batch as the prefilled fields,
  // so a render in between (e.g. the roster refresh) can't take a half-filled
  // form as the baseline.
  const [baseline, setBaseline] = useState<string | null>(null);
  const isDirty = baseline !== null && typedSnapshot !== baseline;
  // Every way out asks: X, Back, and a notification or a link tapped meanwhile.
  const { leave, sheet: leaveSheet } = useLeaveGuard({
    dirty: isOpen && isDirty && !submitting,
    title: t('Discard this poll?'),
    body: t('Nothing is sent to the band until you publish. If you leave now, the dates and details you added are lost.'),
    onLeave: onClose,
  });
  const requestClose = () => leave(onClose);
  // "Schedule directly" keeps what was typed (owner L1, Dec 15): the title,
  // place, notes and the first date's day and times. Only what can't come
  // along (more dates, the room cost, who's left out) asks before it's lost.
  const carryOut = (): RehearsalCarry => {
    const first = timeSlots[0];
    // What came from "New rehearsal" and the poll has no field for (tasks,
    // the repeat, the session) goes back as it came; people, songs and the
    // room as they are now here (Dec 20 feedback 104).
    // Still nobody but you, as it came (106): it goes back as nobody.
    // Ticking someone clears it, everyone too; before the roster is in, it stands.
    const nobody = !!carry?.audienceNone && (excludedFromCarry !== null || roster.every((m) => m.id === adminId || excluded.includes(m.id)));
    const picked = excluded.length > 0 && !nobody ? roster.filter((m) => !excluded.includes(m.id)).map((m) => m.id) : undefined;
    const songIds = focusSongs.map((s) => s.id);
    const keptSongs = (carry?.setlist || []).filter((s) => songIds.includes(s.id));
    const setlist = focusSongs.map(
      (f) => keptSongs.find((s) => s.id === f.id) ?? { id: f.id, title: f.title, artist: '', duration: '0:00', priority: 'medium' as const, type: 'song' as const },
    );
    const cost = parseFloat(roomCost) > 0
      ? { venueType: 'paid' as const, showCost: carry?.cost?.showCost ?? true, totalCost: String(parseFloat(roomCost)), splitMethod: carry?.cost?.splitMethod ?? ('equal' as const) }
      : undefined;
    return {
      title: title.trim() || undefined,
      location: location.trim() || undefined,
      notes: notes.trim() || undefined,
      // The day picked there comes back when no slot was added here (301).
      date: first?.proposed_date || carry?.date,
      start: first?.start_time || presetStartTime,
      end: first?.end_time || presetEndTime,
      audienceIds: picked,
      audienceNone: nobody ? true : undefined,
      setlist: setlist.length > 0 ? setlist : undefined,
      tasks: carry?.tasks,
      cost,
      recurrence: carry?.recurrence,
      seriesEnd: carry?.seriesEnd,
      type: carry?.type,
      forEventId,
      // The subs unticked there stay so, for the same gig.
      subIds: forEventId && forEventId === carry?.forEventId ? carry?.subIds : undefined,
    };
  };
  const losesTyping = timeSlots.length > 1;
  // Saved already (only the notices are left): a rehearsal made from it would be the same one twice.
  const toWizard = onScheduleDirectly && !initialProposal && !publishError?.unsent
    ? () => {
        const go = () => onScheduleDirectly(carryOut());
        return losesTyping ? leave(go) : go();
      }
    : undefined;
  // Picked in the rehearsal wizard: Back returns there; otherwise it closes.
  // While it is publishing there is no way back to the wizard either.
  const goBack = () => (!toWizard ? leave(onClose) : submitting ? undefined : toWizard());
  // Android Back, the browser's Back and Escape: one step back, not out of the
  // whole flow. Sheets on top (song picker, the leave sheet) close first.
  useLeavesWithList(isOpen, onClose, { typed: true });
  useSystemBack(isOpen, () => {
    goBack();
    return true;
  });

  // Calculate Monday of the target week
  const targetMonday = useMemo(() => {
    const now = new Date();
    const day = now.getDay();
    // difference to nearest or upcoming Monday
    const diff = now.getDate() - day + (day === 0 ? -6 : 1) + weekOffset * 7;
    const monday = new Date(now.setDate(diff));
    return monday;
  }, [weekOffset]);

  // Free-slot heatmap (095): free members per day of the target week, for
  // the preset window, and per candidate slot.
  const weekDates = useMemo(
    () =>
      DAYS_META.map((d) => {
        const x = new Date(targetMonday);
        x.setDate(targetMonday.getDate() + (d.dayIndex === 0 ? 6 : d.dayIndex - 1));
        return toLocalDateString(x);
      }),
    [targetMonday]
  );
  const weekFree = useBandFreeDays({
    bandId,
    from: weekDates[0],
    to: weekDates[6],
    start: presetStartTime,
    end: presetEndTime,
    enabled: isOpen,
  });

  // A3: songs with open rehearsal notes start picked (not for a member's proposal).
  const focusSuggest = useFocusSuggestions(bandId, isOpen && !initialProposal);
  const [suggestedIds, setSuggestedIds] = useState<string[]>([]);
  const suggestTried = React.useRef(false);
  useEffect(() => {
    if (!isOpen) {
      suggestTried.current = false;
      setSuggestedIds([]);
      return;
    }
    if (initialProposal || suggestTried.current || !focusSuggest.ready || baseline === null) return;
    suggestTried.current = true;
    // Only on an untouched builder: the picks become its starting point.
    if (focusSongs.length > 0 || focusSuggest.songs.length === 0) return;
    setFocusSongs(focusSuggest.songs);
    setSuggestedIds(focusSuggest.songs.map((s) => s.id));
    setBaseline(snapshotOf({ title, notes, location, roomCost, focusSongs: focusSuggest.songs, excluded, timeSlots, voteBy, voteByTime, forEventId }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialProposal, focusSuggest.ready, focusSuggest.songs, baseline]);

  // Pre-fill if opening from a member proposal
  useEffect(() => {
    if (!isOpen) return;
    const start = {
      // A member's own title is kept; the generic one is only offered (12-02 #6).
      title: initialProposal?.title || '',
      notes: initialProposal ? cleanNotesWithoutDays(initialProposal.notes) : '',
      location: initialProposal?.location || '',
      roomCost: initialProposal?.room_cost != null ? String(initialProposal.room_cost) : '',
      // Member proposals carry no songs; the builder never reopens a published poll.
      focusSongs: [],
      excluded: [],
      // If the proposal already had options (e.g. re-editing); otherwise start empty.
      timeSlots: (initialProposal?.options || []).map((o) => ({
        id: o.id || `slot-${Math.random()}`,
        proposed_date: o.proposed_date,
        start_time: o.start_time,
        end_time: o.end_time || '',
      })),
      voteBy,
      voteByTime: '18:00',
    };
    // What the poll opens with is the baseline for "anything typed?".
    setBaseline(snapshotOf(start));

    setLocation(start.location);
    setRoomCost(start.roomCost);
    setFocusSongs(start.focusSongs);
    setExcluded(start.excluded);
    setVoteByTime(start.voteByTime);
    setTitle(start.title);
    setNotes(start.notes);
    setTimeSlots(start.timeSlots);
    // The week shown is the one of the first day proposed, not this one.
    const firstDay = start.timeSlots.map((x) => x.proposed_date).sort()[0];
    if (firstDay) {
      const monday = new Date();
      monday.setHours(12, 0, 0, 0);
      monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
      const weeks = Math.floor((new Date(`${firstDay}T12:00:00`).getTime() - monday.getTime()) / (7 * 86_400_000) + 0.02);
      setWeekOffset(Math.min(8, Math.max(0, weeks)));
    }
    setDaysChosen(false);
    setForEventId(initialProposal ? undefined : carry?.forEventId);
    // Switched here from "New rehearsal": start from what was typed there.
    // The baseline stays the empty form, so closing still asks before it's lost.
    if (!initialProposal && carry) {
      if (carry.title) setTitle(carry.title);
      if (carry.notes) setNotes(carry.notes);
      if (carry.location) setLocation(carry.location);
      if (carry.start) {
        setPresetStartTime(carry.start);
        setCustomStartTime(carry.start);
      }
      if (carry.end) {
        setPresetEndTime(carry.end);
        setCustomEndTime(carry.end);
      }
      if (carry.date) {
        setCustomDate(carry.date);
        // The day picked in "New rehearsal" is the poll's first date (301).
        setTimeSlots([{ id: `slot-carry-${carry.date}`, proposed_date: carry.date, start_time: carry.start || presetStartTime, end_time: carry.end || '' }]);
      }
      // Dec 20 feedback 104: the people, songs and room picked there.
      // Nobody picked (106): only you are ticked to vote.
      if (carry.audienceIds?.length || carry.audienceNone) setExcludedFromCarry(carry.audienceIds ?? []);
      if (carry.setlist?.length) setFocusSongs(carry.setlist.filter((s) => s.type !== 'break').map((s) => ({ id: s.id, title: s.title })));
      if (carry.cost?.venueType === 'paid' && parseFloat(carry.cost.totalCost) > 0) setRoomCost(String(parseFloat(carry.cost.totalCost)));
    }
    if (initialProposal) {
      // If proposal had preferred days, select them in preset generator
      if (initialProposal.preferred_days && initialProposal.preferred_days.length > 0) {
        const dayIndices: number[] = [];
        initialProposal.preferred_days.forEach((dayStr) => {
          const lower = dayStr.toLowerCase();
          if (lower.startsWith('mon')) dayIndices.push(1);
          else if (lower.startsWith('tue')) dayIndices.push(2);
          else if (lower.startsWith('wed')) dayIndices.push(3);
          else if (lower.startsWith('thu')) dayIndices.push(4);
          else if (lower.startsWith('fri')) dayIndices.push(5);
          else if (lower.startsWith('sat')) dayIndices.push(6);
          else if (lower.startsWith('sun')) dayIndices.push(0);
        });
        if (dayIndices.length > 0) {
          setDaysTouched(true);
          setSelectedPresetDays(dayIndices);
        }
      }
    }
  }, [isOpen, initialProposal]);

  /** The slots the picked days of the week stand for, minus those already in the list. */
  const presetSlots = (existing: TimeSlotDraft[]): TimeSlotDraft[] => {
    const newSlots: TimeSlotDraft[] = [];
    // A day already gone this week ("Tue" on a Saturday) means the next one.
    const today = toLocalDateString(new Date());

    selectedPresetDays.forEach((targetDay) => {
      // Find date corresponding to this day in target week
      const dateObj = new Date(targetMonday);
      const dayOffset = targetDay === 0 ? 6 : targetDay - 1; // 0=Sunday (day 6 from Monday)
      dateObj.setDate(targetMonday.getDate() + dayOffset);
      if (toLocalDateString(dateObj) < today) dateObj.setDate(dateObj.getDate() + 7);
      const isoDate = toLocalDateString(dateObj);

      // Avoid duplicates
      const exists = existing.some(
        (s) => s.proposed_date === isoDate && s.start_time === presetStartTime
      );

      if (!exists) {
        newSlots.push({
          id: `slot-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          proposed_date: isoDate,
          start_time: presetStartTime,
          end_time: presetEndTime,
        });
      }
    });
    return newSlots;
  };

  // Fast Week Preset Generation
  const handleAddCustomSlot = () => {
    if (!customDate || !customStartTime) {
      setError(t('Please select both a date and start time.'));
      return;
    }

    setError(null);
    const exists = effectiveSlots.some(
      (s) => s.proposed_date === customDate && s.start_time === customStartTime
    );

    if (exists) {
      setError(t('This slot is already added.'));
      return;
    }

    const newSlot: TimeSlotDraft = {
      id: `slot-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      proposed_date: customDate,
      start_time: customStartTime,
      end_time: customEndTime || '',
    };

    // Added to the days proposed, which are then the person's own.
    setDaysChosen(true);
    setTimeSlots([...effectiveSlots, newSlot]);
  };

  const handleRemoveSlot = (id: string) => {
    setDaysChosen(true);
    setTimeSlots(effectiveSlots.filter((s) => s.id !== id));
  };

  /** A tap on a day offers it, a second takes it out. */
  const toggleDay = (date: string) => {
    setError(null);
    setDaysChosen(true);
    setTimeSlots(
      effectiveSlots.some((s) => s.proposed_date === date)
        ? effectiveSlots.filter((s) => s.proposed_date !== date)
        : [...effectiveSlots, { id: `slot-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`, proposed_date: date, start_time: presetStartTime, end_time: presetEndTime }],
    );
  };
  /** The hours are the poll's: the days offered at the old ones move with them (one added with its own hours stays). */
  const changeHours = (start: string, end: string) => {
    setTimeSlots((prev) => prev.map((s) => (s.start_time === presetStartTime && s.end_time === presetEndTime ? { ...s, start_time: start, end_time: end } : s)));
    setPresetStartTime(start);
    setPresetEndTime(end);
  };

  // Nothing chosen yet: the days proposed (this week's still ahead, or next week's), those with
  // nothing in the calendar. They stand in the strip as picked, and Publish offers them.
  const pendingSlots = useMemo(() => {
    if (daysChosen || timeSlots.length > 0 || selectedPresetDays.length === 0) return [];
    const usual = presetSlots([]);
    const free = initialProposal ? usual : usual.filter((s) => !takenBy(existingEvents, s.proposed_date));
    if (free.length === usual.length) return usual;
    // Some of the usual days are taken: the free ones of the same week stand in, so there is still a choice.
    const today = toLocalDateString(new Date());
    const standIns = weekDates.filter((d) => d > today && !usual.some((s) => s.proposed_date === d) && !takenBy(existingEvents, d));
    return [
      ...free,
      ...standIns.slice(0, usual.length - free.length).map((d) => ({ id: `slot-stand-in-${d}`, proposed_date: d, start_time: presetStartTime, end_time: presetEndTime })),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daysChosen, timeSlots.length, selectedPresetDays, targetMonday, weekDates, presetStartTime, presetEndTime, existingEvents, initialProposal]);
  const effectiveSlots = timeSlots.length > 0 ? timeSlots : pendingSlots;
  const slotFree = useCandidateFreeCounts(
    bandId,
    effectiveSlots.map((s) => ({ date: s.proposed_date, start: s.start_time, end: s.end_time })),
    isOpen
  );
  const pollGigTitle = forEventId ? existingEvents?.find((e) => e.eventId === forEventId)?.title : null;
  const effectiveTitle = title.trim() || titleSuggestion;
  // Who is asked to vote, said before Publish: everyone invited but you.
  const toldCount = (excluded.length === 0 ? roster.map((m) => m.id) : invitedIds).filter((id) => id !== adminId).length;
  // A poll can't wait in the offline queue: with no signal the line and the button say so before the tap.
  const online = useOnline();
  const whoIsToldLine = !online
    ? t('No signal: the poll can’t go out now. Keep this page open and publish it when you’re back online.')
    : toldCount === 1
    ? t('1 member gets a notification to vote.')
    : t('{count} members get a notification to vote.', { count: toldCount });

  const handlePublish = async () => {
    if (rosterLoading) return;
    const slotsToSend = effectiveSlots;
    if (slotsToSend.length === 0) {
      setPublishError({ message: t('Add at least one candidate time slot for members to vote on.'), unsent: false, retry: false });
      return;
    }
    if (voteBy && !voteByCheck().ok) {
      setPublishError({ message: t('Pick a day before the first slot'), unsent: false, retry: false });
      return;
    }

    setSubmitting(true);
    setError(null);
    setPublishError(null);

    const { data: published, error: publishErr } = await createOrPublishAdminPoll({
      pollId: initialProposal?.id,
      bandId,
      adminId,
      // Left empty, the suggested title is the poll's (UX review Dec 15).
      title: effectiveTitle,
      notes: notes.trim(),
      // Vote by (058) and place, cost & songs (097): set in the composer and the builder.
      voteBy: voteBy || null,
      location: location.trim() || null,
      roomCost: parseFloat(roomCost) > 0 ? parseFloat(roomCost) : null,
      focusSongIds: focusSongs.map(s => s.id),
      invitedUserIds: invitedIds,
      voteByTime: voteBy ? voteByTime || null : null,
      // Dec 20 feedback 104: the to-dos and the repeat set in New rehearsal wait for the lock-in.
      carry: pollCarryOf(initialProposal ? undefined : carry),
      forEventId: forEventId ?? null,
      clientId: publishRequestId.current,
      timeSlots: slotsToSend.map((s) => ({
        proposed_date: s.proposed_date,
        start_time: s.start_time,
        end_time: s.end_time || null,
      })),
    });

    setSubmitting(false);

    // A new poll saved whose notices failed: Try again is that same poll
    // (its id is the request id), never a second one (Codex #297 r7 B4).
    if (publishErr && !initialProposal?.id && published?.id) publishRequestId.current = published.id;
    if (publishErr) {
      const code = (publishErr as { code?: string }).code;
      // The poll is saved: leaving loses nothing of what was typed so far.
      if (code === 'poll_notify_failed') setBaseline(typedSnapshot);
      setPublishError(
        code === 'poll_notify_failed'
          ? { message: (publishErr as { subs?: boolean }).subs ? publishErr.message : t('Poll saved. The band wasn’t told.'), unsent: true, retry: true }
          : {
              // Another admin got there first: that message is written for people.
              message: code === POLL_ALREADY_PUBLISHED ? publishErr.message : userMessage(publishErr, t('Failed to publish poll.')),
              unsent: false,
              retry: true,
            }
      );
      return;
    }

    onShowToast?.(t('Rehearsal availability poll published to band!'), 'success');
    if (forEventId) void tellSubsNotEmailed({ what: 'poll', bandId, eventId: forEventId });
    onSuccess?.();
    onClose();
  };

  // Next to the Publish button, with Try again (or Send it again).
  const publishErrorLine = publishError ? (
    <ActionError
      message={publishError.message}
      onRetry={publishError.retry ? () => void handlePublish() : undefined}
      action={publishError.unsent ? { label: t('Send it again'), onClick: () => void handlePublish() } : undefined}
      retrying={submitting}
    />
  ) : null;

  // Place, cost & songs (097): the same fields in the iPad composer card and
  // in the phone / Duo builder. Members get only their share of the room.
  const memberTotalOf = (): number | undefined =>
    excluded.length > 0
      ? invitedIds.length
      : weekFree?.values().next().value?.total ?? slotFree.values().next().value?.total ?? (roster.length || undefined);

  // Dec 20 feedback 104: what came from "New rehearsal", said once at the top.
  function renderAlreadySet() {
    if (!carry || initialProposal) return null;
    const taskCount = carry.tasks?.length ?? 0;
    const parts = [
      taskCount > 0 ? (taskCount === 1 ? t('{count} to-do', { count: 1 }) : t('{count} to-dos', { count: taskCount })) : null,
      carry.recurrence === 'weekly' ? t('Weekly') : carry.recurrence === 'biweekly' ? t('Biweekly') : carry.recurrence === 'monthly' ? t('Monthly') : null,
    ].filter(Boolean);
    if (parts.length === 0) return null;
    return (
      <div className="flex items-start gap-2 rounded-[16px] bg-muted px-4 py-3" data-testid="poll-already-set">
        <Check aria-hidden className="w-4 h-4 mt-0.5 shrink-0" />
        <div className="flex flex-col min-w-0">
          <span className="bw-label-sm">{t('Already set')}</span>
          <span className="bw-body-sm [overflow-wrap:anywhere]">{parts.join(' · ')}</span>
          {taskCount > 0 && <span className="bw-body-sm text-muted-foreground">{t('To-dos come back when the date is locked in.')}</span>}
        </div>
      </div>
    );
  }

  /** 285: the gig the rehearsal is for, and who of its subs is asked too. */
  const gigField = (
    <RehearsalSubsCard bandId={bandId} forEventId={forEventId} subIds={undefined} askAll onChange={(next) => setForEventId(next.forEventId)} />
  );

  /** Who votes: tap a member to leave them out (you always vote). */
  function renderRoster(chipBg: string) {
    if (roster.length === 0) return null;
    const count = roster.length - excluded.length;
    return (
      <div className="flex flex-col gap-2" role="group" aria-label={t('Who votes')}>
        <div className="flex items-center justify-between gap-3">
          <span className="bw-label-sm text-muted-foreground">{t('Who votes')}</span>
          <span className="bw-label-xs text-muted-foreground">{t('{count} of {total}', { count, total: roster.length })}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {roster.map((m) => {
            const on = !excluded.includes(m.id);
            const self = m.id === adminId;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={on}
                aria-label={self ? t('You') : m.name}
                title={m.name}
                disabled={self}
                onClick={() => setExcluded((prev) => (prev.includes(m.id) ? prev.filter((x) => x !== m.id) : [...prev, m.id]))}
                className={cn(
                  'relative w-12 h-12 rounded-full flex items-center justify-center bw-label-md shrink-0',
                  chipBg,
                  'text-foreground',
                  tickWords(on),
                  self ? 'cursor-default' : 'cursor-pointer'
                )}
              >
                {m.initials}
                {on && (
                  <span
                    aria-hidden
                    className="absolute -right-0.5 -bottom-0.5 w-5 h-5 rounded-full bg-surface-inverse text-surface-inverse-foreground flex items-center justify-center"
                  >
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  function renderPlaceSearch(idp: string) {
    return (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${idp}-poll-place`} className="bw-label-sm text-muted-foreground">
            {t('Place')}
          </label>
          {/* `relative` here and `static` on the search: the suggestions open
              under the whole field, as wide as it, not beside the pin. */}
          <div className="relative flex items-center gap-3 h-[52px] px-4 rounded-full bg-field border border-border focus-within:border-2 focus-within:border-foreground">
            <MapPin className="w-5 h-5 shrink-0" />
            {/* Same place search as the rehearsal and gig forms; offline it stays a plain field. */}
            <VenueAutocomplete
              inputId={`${idp}-poll-place`}
              value={location}
              onChange={setLocation}
              onSelect={place => setLocation(venueFields(place).location)}
              placeholder={t('Studio or address')}
              containerClassName="static flex-1 min-w-0"
              className="outline-none placeholder:text-muted-foreground"
            />
          </div>
        </div>
    );
  }

  function renderCost(idp: string, members: number | undefined, chipBg: string) {
    return (
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-2 min-w-0">
            <label htmlFor={`${idp}-poll-cost`} className="bw-label-sm text-muted-foreground">
              {t('Room cost')}
            </label>
            <div className="flex items-center gap-2 h-[52px] px-4 rounded-full bg-field border border-border focus-within:border-2 focus-within:border-foreground">
              <span className="bw-body-lg shrink-0">{sym().trim()}</span>
              <input
                id={`${idp}-poll-cost`}
                type="number"
                inputMode="decimal"
                min={0}
                step="1"
                value={roomCost}
                onChange={e => setRoomCost(e.target.value)}
                placeholder="0"
                className="flex-1 min-w-0 bg-transparent outline-none bw-body-lg text-foreground tabular-nums"
              />
            </div>
          </div>
          <div className="flex flex-col gap-2 min-w-0">
            <span className="bw-label-sm text-muted-foreground">{t('Split')}</span>
            <div className={cn('h-[52px] px-4 rounded-full flex items-center bw-body-lg truncate', chipBg)}>
              {(() => { const share = pollShareLabel(parseFloat(roomCost) || 0, members); return share ? t('{amount} each', { amount: share }) : t('Free'); })()}
            </div>
          </div>
        </div>
    );
  }

  function renderSongs(chipBg: string) {
    return (
        <div className="flex flex-col gap-2">
          <span className="bw-label-sm text-muted-foreground">{t('What to practice')}</span>
          <div className="flex flex-wrap gap-2">
            {focusSongs.map(song => (
              <span
                key={song.id}
                className={cn('inline-flex items-center gap-1 min-h-11 pl-3 pr-1 rounded-full bw-label-sm max-w-full', chipBg)}
              >
                <span className="truncate">{song.title}</span>
                <IconButton
                  label={t('Remove {title}', { title: song.title })}
                  icon={<X />}
                  variant="ghost"
                  size="sm"
                  onClick={() => setFocusSongs(prev => prev.filter(s => s.id !== song.id))}
                />
              </span>
            ))}
            <button
              type="button"
              onClick={() => setSongPickerOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-11 px-4 rounded-full border border-foreground/30 bw-label-sm cursor-pointer hover:bg-foreground/[0.06]"
            >
              <Plus aria-hidden className="w-4 h-4" />
              {t('Add')}
            </button>
          </div>
          {focusSongs.some((s) => suggestedIds.includes(s.id)) && (
            <span className="bw-body-sm text-muted-foreground">{t('Picked from open rehearsal notes. Remove the ones you don’t need.')}</span>
          )}
        </div>
    );
  }

  function renderSongPicker(zIndex?: number) {
    return (
      <AnimatePresence>
        {songPickerOpen && (
          <SongPicker
            isOpen={songPickerOpen}
            onClose={() => setSongPickerOpen(false)}
            onSelect={(song: PickedSong) => {
              setFocusSongs(prev => (prev.some(s => s.id === song.id) ? prev : [...prev, { id: song.id, title: song.title }]));
            }}
            selectedIds={focusSongs.map(s => s.id)}
            // The poll's band, which may not be the selected one (B4); only
            // its admins open this builder.
            bandId={bandId}
            bandAdmin
            theme="blue"
            zIndex={zIndex}
          />
        )}
      </AnimatePresence>
    );
  }

  /** "Vote by" must fall between today and the first candidate slot. */
  const voteByCheck = () => {
    const today = toLocalDateString(new Date());
    const first = [...effectiveSlots].map(s => s.proposed_date).sort()[0];
    return { today, first, ok: !!voteBy && voteBy >= today && (!first || voteBy <= first) };
  };

  function renderVoteByField(idp: string) {
    const { ok } = voteByCheck();
    return (
      <div className="flex flex-col gap-2">
        <label htmlFor={`${idp}-poll-vote-by`} className="bw-label-sm text-muted-foreground">
          {t('Vote by')}
        </label>
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
          {/* The app's date sheet, like every other date (UX review Dec 15: it was the browser's mm/dd/yyyy field). */}
          <div className="flex items-center gap-3 h-[52px] pl-4 pr-1 rounded-full bg-field border border-border focus-within:border-2 focus-within:border-foreground min-w-0">
            <Calendar className="w-5 h-5 shrink-0" />
            <DatePicker
              id={`${idp}-poll-vote-by`}
              value={voteBy}
              onChange={setVoteBy}
              placeholder={t('No deadline')}
              showIcon={false}
              className="flex-1 min-w-0 h-full"
            />
            {voteBy && (
              <IconButton label={t('Remove the deadline')} icon={<X />} variant="ghost" size="sm" onClick={() => setVoteBy('')} />
            )}
          </div>
          <div
            className={cn(
              'flex items-center gap-3 h-[52px] px-4 rounded-full bg-field border border-border text-foreground focus-within:border-2 focus-within:border-foreground min-w-0',
              !voteBy && 'opacity-50 pointer-events-none'
            )}
            aria-disabled={!voteBy}
          >
            <Clock className="w-5 h-5 shrink-0" />
            <TimePicker
              id={`${idp}-poll-vote-by-time`}
              value={voteByTime}
              onChange={setVoteByTime}
              align="end"
              showIcon={false}
              textSize="bw-body-lg"
              className="h-full border-0 pb-0 [&_span]:font-medium hover:border-0"
            />
          </div>
        </div>
        {voteBy && !ok && <p className="bw-label-xs text-destructive">{t('Pick a day before the first slot')}</p>}
      </div>
    );
  }

  const dayLabel = (d: string, opts: Intl.DateTimeFormatOptions) => dateName(new Date(d + 'T12:00:00'), opts);
  const slotsInOrder = [...effectiveSlots].sort((a, b) => (a.proposed_date + a.start_time).localeCompare(b.proposed_date + b.start_time));

  /** The week's seven days: a tap offers one, black is offered, with how many are free. */
  function renderWeek(tileBg: string) {
    const todayStr = toLocalDateString(new Date());
    return (
      <>
        <div className="flex items-center gap-1 min-w-0">
          <span className="flex-1 min-w-0 flex flex-col">
            <span className="bw-body-lg font-semibold">
              {weekOffset === 0
                ? t('This week')
                : weekOffset === 1
                  ? t('Next week')
                  : `${dayLabel(weekDates[0], { day: 'numeric', month: 'short' })} – ${dayLabel(weekDates[6], { day: 'numeric', month: 'short' })}`}
            </span>
            {/* What "3/5" counts is said once, here: the word doesn't fit in a day in most languages. */}
            <span className="bw-label-xs text-muted-foreground">{t('free')} · {t('From band calendars')}</span>
          </span>
          <IconButton
            label={t('Previous week')}
            icon={<ChevronLeft />}
            variant="ghost"
            size="sm"
            onClick={() => setWeekOffset(w => Math.max(0, w - 1))}
            disabled={weekOffset === 0}
          />
          <IconButton
            label={t('Next week')}
            icon={<ChevronRight />}
            variant="ghost"
            size="sm"
            onClick={() => setWeekOffset(w => Math.min(8, w + 1))}
          />
        </div>
        <div className="grid grid-cols-7 gap-1.5" role="group" aria-label={t('Days to vote on')}>
          {weekDates.map(d => {
            const past = d < todayStr;
            const c = !past ? weekFree?.get(d) ?? null : null;
            const on = effectiveSlots.some(s => s.proposed_date === d);
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                disabled={past}
                aria-label={`${dayLabel(d, { weekday: 'long', day: 'numeric', month: 'long' })}${c ? `, ${t('{free} of {total} free', { free: c.free, total: c.total })}` : ''}`}
                onClick={() => toggleDay(d)}
                className={cn(
                  'min-w-0 rounded-[20px] py-2.5 flex flex-col items-center gap-1 transition-colors',
                  past
                    ? cn(tileBg, 'text-muted-foreground opacity-50 cursor-not-allowed')
                    : on
                      ? 'bg-surface-inverse text-surface-inverse-foreground cursor-pointer'
                      : cn(tileBg, 'text-foreground hover:bg-foreground/[0.06] cursor-pointer')
                )}
              >
                <span className="bw-label-xs opacity-85">{dayLabel(d, { weekday: 'short' })}</span>
                <span className="bw-h2 tabular-nums leading-none">{new Date(d + 'T12:00:00').getDate()}</span>
                {c ? (
                  <>
                    <FreeDots count={c} size={5} onColor={on ? 'var(--accent-gig)' : 'var(--success)'} />
                    <span className="bw-label-xs leading-tight text-center opacity-80">
                      {c.free}/{c.total}
                    </span>
                  </>
                ) : (
                  <span className="bw-label-xs opacity-60 leading-tight">—</span>
                )}
              </button>
            );
          })}
        </div>
      </>
    );
  }

  const hoursGrid = (
    <div className="grid grid-cols-2 gap-3">
      <TimeField label={t('Starts')} value={presetStartTime} onChange={(v) => changeHours(v, presetEndTime)} />
      <TimeField label={t('Ends')} value={presetEndTime} onChange={(v) => changeHours(presetStartTime, v)} align="end" />
    </div>
  );

  // What the band will be asked: on the Display of a Duo as a laptop, on the first page of one held as a book.
  const daysAsked = (
    <>
      <p className="bw-label-md">{t('The band votes on')} · {effectiveSlots.length}</p>
      <ul className="flex flex-wrap gap-x-8 gap-y-3">
        {slotsInOrder.map((s) => (
          <li key={s.id} className="flex flex-col">
            <span className="bw-h1">{dayLabel(s.proposed_date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
            <span className="bw-body-md text-muted-foreground">{clockRange(s.start_time, s.end_time)}</span>
          </li>
        ))}
      </ul>
    </>
  );
  useLeadingCompanion(
    <div data-testid="poll-beside" className="h-full overflow-y-auto overscroll-contain p-6 flex flex-col gap-3">{daysAsked}</div>,
    isOpen && !composerOn,
  );

  /** What the band is asked: each day with its hours and who is free, out with its X. */
  function renderSlotList() {
    return (
      <>
        {slotsInOrder.length === 0 && <EmptyState bare>{t('No days yet. Tap the days above to offer them.')}</EmptyState>}
        {slotsInOrder.length === 1 && <p className="bw-body-sm text-muted-foreground pb-1">{t('Offer one more day, so there is something to choose.')}</p>}
        {slotsInOrder.length > 0 && (
          <ul className="flex flex-col" aria-label={t('The band votes on')}>
            {slotsInOrder.map(slot => {
              const f = slotFree.get(slotKey({ date: slot.proposed_date, start: slot.start_time, end: slot.end_time })) ?? null;
              return (
                <li key={slot.id} className="flex items-center gap-3 min-h-11 border-t border-foreground/10">
                  {/* The hours under the day: beside it they were cut on narrow screens. */}
                  <span className="flex-1 min-w-0 py-1.5 flex flex-col gap-0.5">
                    <span className="bw-body-md font-semibold whitespace-nowrap">
                      {dayLabel(slot.proposed_date, { weekday: 'short', month: 'short', day: 'numeric' })}
                    </span>
                    <span className="bw-label-sm tabular-nums whitespace-nowrap">{clockRange(slot.start_time, slot.end_time)}</span>
                  </span>
                  {f && <FreeLabel count={f} className={freeTone(f)} />}
                  <IconButton
                    label={t('Remove slot')}
                    icon={<X />}
                    variant="ghost"
                    size="sm"
                    onClick={() => handleRemoveSlot(slot.id)}
                  />
                </li>
              );
            })}
          </ul>
        )}
      </>
    );
  }

  function renderOneDate() {
    return (
      <>
                <div className="flex flex-col gap-2">
                  <label htmlFor="poll-custom-date" className="bw-label-sm text-muted-foreground">
                    {t('Candidate date')}
                  </label>
                  <div className="flex items-center gap-3 h-[52px] px-4 rounded-full bg-field border border-border focus-within:border-2 focus-within:border-foreground">
                    <Calendar className="w-5 h-5 shrink-0" />
                    <DatePicker
                      id="poll-custom-date"
                      value={customDate}
                      onChange={setCustomDate}
                      placeholder={t('Candidate date')}
                      showIcon={false}
                      className="flex-1 min-w-0 h-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <TimeField label={t('Starts')} value={customStartTime} onChange={setCustomStartTime} />
                  <TimeField label={t('Ends')} value={customEndTime} onChange={setCustomEndTime} align="end" />
                </div>

                <PillButton variant="dark" size="md" onClick={handleAddCustomSlot}>
                  {t('Add slot to poll')}
                </PillButton>
      </>
    );
  }

  // ── TABLET COMPOSER ───────────────────────────────────────
  // Same state and publish as the builder below; days are picked on a week
  // strip coloured by how many members are free (095), and the preview shows
  // the slots as members will vote on them.
  function renderComposer() {
    const todayStr = toLocalDateString(new Date());
    const sorted = [...effectiveSlots].sort((a, b) =>
      (a.proposed_date + a.start_time).localeCompare(b.proposed_date + b.start_time)
    );
    const freeOf = (s: TimeSlotDraft) =>
      slotFree.get(slotKey({ date: s.proposed_date, start: s.start_time, end: s.end_time })) ?? null;
    const memberTotal = memberTotalOf();
    const best = sorted.reduce<TimeSlotDraft | null>((acc, s) => {
      const f = freeOf(s)?.free ?? -1;
      return f > (acc ? freeOf(acc)?.free ?? -1 : -1) ? s : acc;
    }, null);
    const voteByOk = voteByCheck().ok;

    const ready = [effectiveTitle.length > 0, effectiveSlots.length > 0, location.trim().length > 0, voteByOk].filter(Boolean).length;
    const costNumber = parseFloat(roomCost) || 0;
    const share = pollShareLabel(costNumber, memberTotal);

    const placeCard = (
      <ComposerCard n={3} title={t('Place, cost & songs')} done={location.trim().length > 0}>
        {renderPlaceSearch('cmp')}
        {renderCost('cmp', memberTotal, 'bg-background')}
        {renderSongs('bg-background')}
      </ComposerCard>
    );

    const pollCard = (
      <ComposerCard n={1} title={t('Session & roster')} done={effectiveTitle.length > 0}>
        {initialProposal && (
          <div className="flex items-start gap-3 p-4 rounded-[20px] bg-background">
            <Sparkles className="w-5 h-5 shrink-0" />
            <div className="flex flex-col gap-1 min-w-0">
              <p className="bw-body-sm">
                <span className="font-semibold">
                  {t('From {name}:', { name: personName(initialProposal.creator_profile, t('Band member')) })}
                </span>{' '}
                <span className="text-muted-foreground">{initialProposal.title}</span>
              </p>
              {initialProposal.preferred_days && initialProposal.preferred_days.length > 0 && (
                <p className="bw-label-sm text-muted-foreground">
                  {t('Preferred days')} · {initialProposal.preferred_days.map(shortWeekday).join(', ')}
                </p>
              )}
            </div>
          </div>
        )}
        <PillField
          label={t('Poll title')}
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder={titleSuggestion}
          trailing={<SuggestionAccept value={title} suggestion={titleSuggestion} onAccept={setTitle} />}
        />
        {renderAlreadySet()}
        {renderRoster('bg-background') ?? (
          <p className="bw-label-xs text-muted-foreground">
            {memberTotal
              ? t('Sent to every active member · {n}', { n: memberTotal })
              : t('Sent to every active member')}
          </p>
        )}
        {gigField}
      </ComposerCard>
    );

    const slotsCard = (
      <ComposerCard n={2} title={t('Days to vote on')} done={effectiveSlots.length > 0}>
        {renderWeek('bg-background')}
        {hoursGrid}
        {renderSlotList()}
        <FoldCard title={t('Another day or other hours')}>{renderOneDate()}</FoldCard>
        {/* The way back to one known day (on the phone it is the page's Back). */}
        {toWizard && (
          <PillButton variant="outline" size="sm" fullWidth={false} onClick={toWizard} disabled={submitting}>
            {t('Schedule directly')}
          </PillButton>
        )}
      </ComposerCard>
    );

    const deadlineCard = (
      <ComposerCard n={4} title={t('Vote deadline & note')} done={voteByOk}>
        {renderVoteByField('cmp')}
        <div className="flex flex-col gap-2">
          <label htmlFor="cmp-poll-note" className="bw-label-sm text-muted-foreground">
            {t('Goal / notes (optional)')}
          </label>
          <textarea
            id="cmp-poll-note"
            value={notes}
            onChange={e => setNotes(e.target.value)}
            rows={3}
            placeholder={t('e.g. Focus on ending transitions')}
            className="w-full rounded-[24px] bg-field border border-border px-4 py-3 bw-body-md text-foreground outline-none resize-none focus:border-2 focus:border-foreground"
          />
        </div>
      </ComposerCard>
    );

    const publishButton = (
      <PillButton
        size="lg"
        onClick={handlePublish}
        loading={submitting}
        disabled={!online || rosterLoading || effectiveSlots.length === 0 || (!!voteBy && !voteByOk)}
        icon={<Send className="w-5 h-5" />}
        style={{ backgroundColor: 'var(--accent-gig)', color: 'var(--accent-gig-fg)' }}
      >
        {submitting ? t('Publishing…') : t('Publish poll')}
      </PillButton>
    );

    const voteLine = [
      voteByOk
        ? t('Vote by {date}', {
            date: `${dayLabel(voteBy, { weekday: 'short', day: 'numeric', month: 'short' })}${voteByTime ? `, ${voteByTime}` : ''}`,
          })
        : null,
      memberTotal ? t('{answered} of {total} answered', { answered: 0, total: memberTotal }) : null,
    ]
      .filter(Boolean)
      .join(' · ');

    const preview = (
      <ComposerPreview
        label={t('Preview')}
        caption={t('As members vote')}
        className={landscape ? 'sticky top-0 min-h-[min(720px,calc(100dvh-140px))]' : undefined}
        footer={
          <>
            {(error || rosterNote) && <FormError>{error || rosterNote}</FormError>}
            {(toldCount > 0 || !online) && <p className="bw-body-sm text-muted-foreground">{whoIsToldLine}</p>}
            {publishErrorLine}
            {publishButton}
          </>
        }
      >
        <div className="rounded-[28px] p-5 flex flex-col gap-2 min-w-0 bg-accent-rehearsal text-accent-rehearsal-foreground">
          <span className="bw-label-xs">{t('Rehearsal poll · active')}</span>
          <h3 className="bw-display-lg text-[clamp(26px,11cqw,44px)] [overflow-wrap:anywhere]">{effectiveTitle}</h3>
          {voteLine && <span className="bw-label-xs opacity-90">{voteLine}</span>}
          {(location.trim() || share || focusSongs.length > 0) && (
            <div className="flex flex-col gap-1 pt-1">
              {(location.trim() || share) && (
                <span className="bw-body-sm flex items-center gap-2 min-w-0">
                  {location.trim() && <MapPin aria-hidden className="w-4 h-4 shrink-0" />}
                  <span className="truncate">
                    {[location.trim(), share ? t('{amount} each', { amount: share }) : null].filter(Boolean).join(' · ')}
                  </span>
                </span>
              )}
              {focusSongs.length > 0 && (
                <span className="bw-body-sm [overflow-wrap:anywhere]">{focusSongs.map(s => s.title).join(' · ')}</span>
              )}
            </div>
          )}
        </div>
        {sorted.length === 0 ? (
          <EmptyState>{t('No slots yet. Add days above to give the band dates to vote on.')}</EmptyState>
        ) : (
          <ul className="flex flex-col gap-3">
            {sorted.map(slot => {
              const f = freeOf(slot);
              return (
                <li key={slot.id} className="rounded-[20px] bg-background px-4 py-3 flex flex-col gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="bw-body-lg font-semibold flex-1 min-w-0 truncate">
                      {dayLabel(slot.proposed_date, { weekday: 'short', day: 'numeric' })} · {clockLabel(slot.start_time)}
                    </span>
                    {best?.id === slot.id && f && f.free > 0 ? (
                      <span className="bw-label-xs rounded-full px-2.5 py-1 bg-accent-gig text-accent-gig-foreground shrink-0">
                        {t('Top pick')}
                      </span>
                    ) : (
                      f && <span className="bw-label-xs text-muted-foreground shrink-0">{f.free}/{f.total}</span>
                    )}
                  </div>
                  {f && <FreeDots count={f} size={10} onColor="currentColor" className="text-foreground" />}
                </li>
              );
            })}
          </ul>
        )}
      </ComposerPreview>
    );

    return (
      <ComposerShell
        kind="rehearsal-poll"
        zClassName="z-[105]"
        title={initialProposal ? t('Proposal to poll') : t('Ask the band')}
        subline={t('Poll · members vote on dates')}
        closeLabel={t('Close')}
        onClose={requestClose}
        ready={{ done: ready, total: 4 }}
        accent="var(--accent-gig)"
        accentFg="var(--accent-gig-fg)"
      >
        <div className="grid grid-cols-2 gap-6 items-start">
          <div className="flex flex-col gap-4 min-w-0">
            {pollCard}
            {slotsCard}
            {placeCard}
            {landscape && deadlineCard}
          </div>
          <div className={cn('flex flex-col gap-4 min-w-0', landscape && 'sticky top-0')}>
            {!landscape && deadlineCard}
            {preview}
          </div>
        </div>
        {renderSongPicker()}
      </ComposerShell>
    );
  }

  const errorInView = useErrorInView();
  if (!isOpen) return null;

  if (composerOn) return (
    <>
      {renderComposer()}
      {leaveSheet}
    </>
  );

  return (
    <>
    <AnimatePresence>
      <motion.div
        key="rehearsal-poll-builder"
        role="dialog"
        aria-modal="true"
        aria-labelledby="poll-builder-title"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 24 }}
        transition={{ type: 'tween', duration: 0.25, ease: [0.32, 0.72, 0, 1] }}
        className="bw-pane-detail bw-fold-form fixed inset-0 z-[105] bg-background text-foreground flex flex-col"
      >
        <header
          className={cn('shrink-0 bg-background', laptopPose && 'flex flex-col')}
          style={{ paddingTop: 'var(--wizard-header-pt, calc(var(--safe-top) + 8px))', ...(laptopPose ? { maxHeight: 'var(--bw-display-h)' } : {}) }}
        >
          <div className="min-h-14 py-1 px-4 flex items-center gap-3 bw-status-clear">
            {/* Before the Back, so the Duo rail keeps this layer's Back. */}
            <RailCover pane />
            <NavBackButton pane label={toWizard ? t('Back') : t('Cancel')} onClick={goBack} />
            <BarTitle id="poll-builder-title">{initialProposal ? t('Proposal to poll') : t('Ask the band')}</BarTitle>
          </div>
          {/* Laptop pose: what the band will be asked stands on the Display, the form on the Deck. */}
          {laptopPose && (
            <div data-testid="poll-on-display" className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pb-4 flex flex-col justify-center gap-2">
              {daysAsked}
            </div>
          )}
        </header>

        <AboveButtonHome>
        <PeekingScrollContainer ref={errorInView} className="flex-1 px-4 pt-2 pb-6 min-h-0">
          <div className="w-full max-w-xl mx-auto flex flex-col gap-6">
            {(error || rosterNote) && <FormError>{error || rosterNote}</FormError>}

            {/* Converting banner */}
            {initialProposal && (
              <div className="flex items-start gap-3 px-1">
                <Sparkles className="w-5 h-5 shrink-0" />
                <div className="flex flex-col gap-1 min-w-0">
                  <p className="bw-body-sm">
                    <span className="font-semibold">
                      {t('From {name}:', { name: personName(initialProposal.creator_profile, t('Band member')) })}
                    </span>{' '}
                    <span className="text-muted-foreground">{initialProposal.title}</span>
                  </p>
                  {initialProposal.preferred_days && initialProposal.preferred_days.length > 0 && (
                    <p className="bw-label-sm text-muted-foreground">
                      {t('Preferred days')} · {initialProposal.preferred_days.map(shortWeekday).join(', ')}
                    </p>
                  )}
                </div>
              </div>
            )}

            <FormCard testId="poll-page">
              <div className="px-4 pt-3 pb-4 flex flex-col gap-3" role="group" aria-labelledby="poll-days-title">
                <h2 id="poll-days-title" className={cn(ROW_TITLE, ROW_LEAD, 'h-auto min-h-0 pt-1')}>{t('Which days?')}</h2>
                {renderWeek('bg-background')}
              </div>
              <div className="grid grid-cols-2 divide-x divide-border">
                <FormRow label={t('Starts')} htmlFor="poll-start" cue="pick">
                  <TimePicker id="poll-start" value={presetStartTime} onChange={(v) => changeHours(v, presetEndTime)} textSize="text-[19px]" showIcon={false} className={ROW_FIELD} />
                </FormRow>
                <FormRow label={t('Ends')} htmlFor="poll-end" cue="pick">
                  <TimePicker id="poll-end" value={presetEndTime} onChange={(v) => changeHours(presetStartTime, v)} align="end" textSize="text-[19px]" showIcon={false} className={ROW_FIELD} />
                </FormRow>
              </div>
              <div className="px-4 pt-3 pb-1 flex flex-col gap-1">
                <h2 className="bw-label-sm text-muted-foreground">{t('The band votes on')} · {effectiveSlots.length}</h2>
                {renderSlotList()}
              </div>
              <FoldCard bare testId="poll-one-date" title={t('Another day or other hours')}>
                {renderOneDate()}
              </FoldCard>
              <FormRow label={t('Place')} htmlFor="bld-poll-place" cue="type">
                {/* Same place search as the rehearsal and gig forms; offline it stays a plain field. */}
                <VenueAutocomplete
                  inputId="bld-poll-place"
                  value={location === builtinText('TBD') ? '' : location}
                  onChange={setLocation}
                  onSelect={place => setLocation(venueFields(place).location)}
                  placeholder={t('Studio or address')}
                  className={ROW_FIELD}
                />
              </FormRow>
              <FoldCard bare testId="poll-who" title={t('Who votes')} value={lineupWords(t, roster.length - excluded.length, roster.length)}>
                {renderRoster('bg-background')}
              </FoldCard>
            </FormCard>

            <section className="flex flex-col gap-3">
              <HomeLabel>{t('Add only if you need it')}</HomeLabel>
              <FormCard testId="poll-extras">
                <FoldCard bare testId="poll-vote-by" title={t('Vote by')} summary={voteBy ? `${dayLabel(voteBy, { weekday: 'short', month: 'short', day: 'numeric' })}, ${clockLabel(voteByTime)}` : t('No deadline')}>
                  {renderVoteByField('bld')}
                </FoldCard>
                <FoldCard bare testId="poll-songs" title={t('What to practice')} summary={focusSongs.length > 0 ? focusSongs.map((s) => s.title).join(', ') : t('No songs yet')}>
                  {renderSongs('bg-background')}
                </FoldCard>
                <FoldCard bare testId="poll-gig" title={t('For a gig')} summary={pollGigTitle || t('None')} defaultOpen={!!carry?.forEventId}>
                  {gigField}
                </FoldCard>
                <FoldCard bare testId="poll-cost" title={t('Room cost')} summary={parseFloat(roomCost) > 0 ? `${sym().trim()}${parseFloat(roomCost)}` : t('Free')}>
                  {renderCost('bld', memberTotalOf(), 'bg-background')}
                </FoldCard>
                <FoldCard bare testId="poll-name" title={t('Name and notes')} summary={[effectiveTitle, notes.trim()].filter(Boolean).join(' · ')}>
                  <PillField label={t('Poll title')} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={titleSuggestion} trailing={<SuggestionAccept value={title} suggestion={titleSuggestion} onAccept={setTitle} />} />
                  <PillField label={t('Goal / notes (optional)')} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('e.g. Focus on ending transitions')} />
                </FoldCard>
              </FormCard>
              {renderAlreadySet()}
            </section>
          </div>
          <AboveButtonSlot className="max-w-xl mx-auto pt-6" />
        </PeekingScrollContainer>

        {/* CTA bar (hidden while typing: it covered the venue suggestions) */}
        <div
          ref={barRef}
          className="bw-poll-cta shrink-0 px-4 pt-3 bg-background"
          style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
        >
          <div className="max-w-xl mx-auto">
            {publishErrorLine && <div className="pb-3">{publishErrorLine}</div>}
            {(toldCount > 0 || !online) && <AboveButton stay={!online}><p className="bw-body-sm text-muted-foreground pb-3">{whoIsToldLine}</p></AboveButton>}
            <PillButton size="lg" onClick={handlePublish} loading={submitting} disabled={!online || rosterLoading || effectiveSlots.length === 0} icon={<Send className="w-5 h-5" />}>
              {submitting ? t('Publishing…') : t('Publish poll')}
            </PillButton>
          </div>
        </div>
        </AboveButtonHome>
        {renderSongPicker(130)}
      </motion.div>
    </AnimatePresence>
    {leaveSheet}
    </>
  );
};

/** Figma "Input" with a clock glyph, hosting the shared TimePicker. */
const TimeField: React.FC<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  align?: 'start' | 'end';
}> = ({ label, value, onChange, align }) => {
  const id = React.useId();
  return (
    <div className="flex flex-col gap-2 min-w-0">
      <label htmlFor={id} className="bw-label-sm text-muted-foreground">
        {label}
      </label>
      <div className="flex items-center gap-3 h-[52px] px-4 rounded-full bg-field border border-border text-foreground focus-within:border-2 focus-within:border-foreground">
        <Clock className="w-5 h-5 shrink-0" />
        <TimePicker
          id={id}
          value={value}
          onChange={onChange}
          align={align}
          showIcon={false}
          textSize="bw-body-lg"
          className="h-full border-0 pb-0 [&_span]:font-medium hover:border-0"
        />
      </div>
    </div>
  );
};
