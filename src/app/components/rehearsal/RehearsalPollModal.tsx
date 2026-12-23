import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Calendar, Clock, Sparkles, Send, ChevronLeft, ChevronRight, MapPin, Plus, Check } from '@/app/components/icons';
import { useBand } from '@/lib/BandContext';
import { getBandRoster } from '@/lib/services/bands';
import { SongPicker, type PickedSong } from '@/app/components/ui/SongPicker';
import { useFocusSuggestions } from './useFocusSuggestions';
import { getActiveSymbol as sym } from '@/lib/currency';
import { pollShareLabel } from './PollDetails';
import { cn } from '@/app/components/ui/utils';
import { HeaderAction, IconButton, NavBackButton, PillButton, PillField, Selector, Card, FormError } from '@/app/components/bw';
import { useLeaveGuard } from '@/app/components/bw/LeaveGuard';
import { SuggestionAccept } from '@/app/components/bw/SuggestInput';
import { useSystemBack } from '@/lib/backStack';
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
import { useT, intlLocale, shortWeekday } from '@/lib/i18n';
import { useToastClear } from '@/app/hooks/useToastClear';
import { userMessage } from '@/lib/userError';
import { ActionError } from '@/app/components/bw/SaveStatus';
import { useBandFreeDays, useCandidateFreeCounts, slotKey } from '@/lib/bandAvailability';
import { FreeDots, FreeHeatLegend, FreeLabel, freeTone, heatStyle } from '@/app/components/ui/FreeHeat';
import { defaultPollWeek, pollWeekDays } from '@/lib/pollWeek';
import { ComposerCard, ComposerPreview, ComposerShell, Segmented, useComposerLayout } from '@/app/components/composer/Composer';
import { clockLabel, clockRange } from '@/lib/clock';
import type { RehearsalCarry } from './types';
import { RehearsalSubsCard } from './RehearsalSubsCard';
import { tellSubsNotEmailed } from '@/lib/rehearsalTell';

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
}) => {
  const t = useT();
  // A message ("Practice stopped · Resume") shows above its buttons.
  const barRef = useToastClear();
  // iPad (data-bw-wide, no Duo rail): the poll opens as a one-screen composer
  // (Figma iPad · 05 "Rehearsal / New · Poll availability").
  const { composer: composerOn, landscape } = useComposerLayout();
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
  const titleSuggestion = initialProposal ? t('Rehearsal Availability Poll') : t('Upcoming Rehearsal Availability');
  const [notes, setNotes] = useState('');
  const [generatorMode, setGeneratorMode] = useState<'preset' | 'custom'>('preset');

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
      date: first?.proposed_date || (generatorMode === 'custom' ? customDate : undefined) || carry?.date,
      start: first?.start_time || (generatorMode === 'custom' ? customStartTime : presetStartTime),
      end: first?.end_time || (generatorMode === 'custom' ? customEndTime : presetEndTime),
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
  const toWizard = onScheduleDirectly && !initialProposal
    ? () => {
        const go = () => onScheduleDirectly(carryOut());
        return losesTyping ? leave(go) : go();
      }
    : undefined;
  // Picked in the rehearsal wizard: Back returns there; otherwise it closes.
  const goBack = () => (toWizard ? toWizard() : leave(onClose));
  // Android Back, the browser's Back and Escape: one step back, not out of the
  // whole flow. Sheets on top (song picker, the leave sheet) close first.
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
    enabled: isOpen && generatorMode === 'preset',
  });
  const slotFree = useCandidateFreeCounts(
    bandId,
    timeSlots.map((s) => ({ date: s.proposed_date, start: s.start_time, end: s.end_time })),
    isOpen
  );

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
  const handleGenerateWeekPreset = () => {
    if (selectedPresetDays.length === 0) {
      setError(t('Select at least one day of the week to generate slots.'));
      return;
    }

    setError(null);
    const newSlots = presetSlots(timeSlots);

    if (newSlots.length === 0) {
      setError(t('These slots have already been added.'));
      return;
    }

    setTimeSlots((prev) => [...prev, ...newSlots]);
  };

  // Add individual custom slot
  const handleAddCustomSlot = () => {
    if (!customDate || !customStartTime) {
      setError(t('Please select both a date and start time.'));
      return;
    }

    setError(null);
    const exists = timeSlots.some(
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

    setTimeSlots((prev) => [...prev, newSlot]);
  };

  const handleRemoveSlot = (id: string) => {
    setTimeSlots((prev) => prev.filter((s) => s.id !== id));
  };

  // Days picked but not added to the list yet: Publish offers them (phone and
  // Duo builder; the tablet composer adds a day as it is tapped).
  const pendingSlots =
    !composerOn && generatorMode === 'preset' && timeSlots.length === 0 && selectedPresetDays.length > 0
      ? presetSlots([])
      : [];
  const effectiveSlots = timeSlots.length > 0 ? timeSlots : pendingSlots;
  const effectiveTitle = title.trim() || titleSuggestion;
  // Who is asked to vote, said before Publish: everyone invited but you.
  const toldCount = (excluded.length === 0 ? roster.map((m) => m.id) : invitedIds).filter((id) => id !== adminId).length;
  const whoIsToldLine = toldCount === 1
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
    const people = excluded.length > 0 ? roster.length - excluded.length : 0;
    const taskCount = carry.tasks?.length ?? 0;
    const parts = [
      people > 0 ? (people === 1 ? t('1 person') : t('{count} people', { count: people })) : null,
      focusSongs.length > 0 ? (focusSongs.length === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: focusSongs.length })) : null,
      parseFloat(roomCost) > 0 ? `${sym()}${parseFloat(roomCost)}` : null,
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
                  'relative w-12 h-12 rounded-full flex items-center justify-center bw-label-md shrink-0 transition-opacity',
                  chipBg,
                  on ? 'text-foreground' : 'text-muted-foreground opacity-50',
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

  function renderPlaceFields(idp: string, members: number | undefined, chipBg: string) {
    return (
      <>
        <div className="flex flex-col gap-2">
          <label htmlFor={`${idp}-poll-place`} className="bw-label-sm text-muted-foreground">
            {t('Location / studio')}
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
              placeholder={t('e.g. Blackbox Studios · room 2')}
              containerClassName="static flex-1 min-w-0"
              className="outline-none placeholder:text-muted-foreground"
            />
          </div>
        </div>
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
        <div className="flex flex-col gap-2">
          <span className="bw-label-sm text-muted-foreground">{t('Focus songs')}</span>
          <div className="flex flex-wrap gap-2">
            {focusSongs.map(song => (
              <span
                key={song.id}
                className={cn('inline-flex items-center gap-1 h-9 pl-3 pr-1 rounded-full bw-label-sm max-w-full', chipBg)}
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
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-foreground/30 bw-label-sm cursor-pointer hover:bg-foreground/[0.06]"
            >
              <Plus aria-hidden className="w-4 h-4" />
              {t('Add')}
            </button>
          </div>
          {focusSongs.some((s) => suggestedIds.includes(s.id)) && (
            <span className="bw-body-sm text-muted-foreground">{t('Picked from open rehearsal notes. Remove the ones you don’t need.')}</span>
          )}
        </div>
      </>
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

  // ── TABLET COMPOSER ───────────────────────────────────────
  // Same state and publish as the builder below; days are picked on a week
  // strip coloured by how many members are free (095), and the preview shows
  // the slots as members will vote on them.
  function renderComposer() {
    const todayStr = toLocalDateString(new Date());
    const dayLabel = (d: string, opts: Intl.DateTimeFormatOptions) =>
      new Date(d + 'T12:00:00').toLocaleDateString(intlLocale(), opts);
    const sorted = [...timeSlots].sort((a, b) =>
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

    const toggleDay = (date: string) => {
      setError(null);
      const has = timeSlots.some(s => s.proposed_date === date);
      if (has) {
        setTimeSlots(prev => prev.filter(s => s.proposed_date !== date));
        return;
      }
      setTimeSlots(prev => [
        ...prev,
        {
          id: `slot-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          proposed_date: date,
          start_time: presetStartTime,
          end_time: presetEndTime,
        },
      ]);
    };

    const ready = [effectiveTitle.length > 0, timeSlots.length > 0, location.trim().length > 0, voteByOk].filter(Boolean).length;
    const costNumber = parseFloat(roomCost) || 0;
    const share = pollShareLabel(costNumber, memberTotal);

    const placeCard = (
      <ComposerCard n={3} title={t('Place, cost & songs')} done={location.trim().length > 0}>
        {renderPlaceFields('cmp', memberTotal, 'bg-background')}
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
      <ComposerCard n={2} title={t('Candidate slots')} done={timeSlots.length > 0}>
        <div className="flex items-center gap-1 min-w-0">
          <span className="bw-body-lg font-semibold shrink-0 mr-1">
            {weekOffset === 0
              ? t('This week')
              : weekOffset === 1
                ? t('Next week')
                : `${dayLabel(weekDates[0], { day: 'numeric', month: 'short' })} – ${dayLabel(weekDates[6], { day: 'numeric', month: 'short' })}`}
          </span>
          <span className="bw-label-xs text-muted-foreground flex-1 min-w-0 truncate text-right">
            {t('From band calendars')}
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
        <div className="grid grid-cols-7 gap-1.5" role="group" aria-label={t('Candidate days')}>
          {weekDates.map(d => {
            const past = d < todayStr;
            const c = !past ? weekFree?.get(d) ?? null : null;
            const on = timeSlots.some(s => s.proposed_date === d);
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
                    ? 'bg-background text-muted-foreground opacity-50 cursor-not-allowed'
                    : on
                      ? 'bg-surface-inverse text-surface-inverse-foreground cursor-pointer'
                      : 'bg-background text-foreground hover:bg-foreground/[0.06] cursor-pointer'
                )}
              >
                <span className="bw-label-xs opacity-85">{dayLabel(d, { weekday: 'short' })}</span>
                <span className="bw-h2 tabular-nums leading-none">{new Date(d + 'T12:00:00').getDate()}</span>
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
                  <span className="bw-label-xs text-[9px] opacity-60 h-[26px] flex items-center">—</span>
                )}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <TimeField label={t('Start')} value={presetStartTime} onChange={setPresetStartTime} />
          <TimeField label={t('End')} value={presetEndTime} onChange={setPresetEndTime} align="end" />
        </div>
        <p className="bw-label-xs text-muted-foreground">{t('Tap a day to add it with these times')}</p>
        {initialProposal?.preferred_days && initialProposal.preferred_days.length > 0 && (
          <PillButton variant="outline" size="sm" fullWidth={false} onClick={handleGenerateWeekPreset}>
            {t('Add preferred days')}
          </PillButton>
        )}
        {sorted.length > 0 && (
          <ul className="flex flex-col">
            {sorted.map(slot => {
              const f = freeOf(slot);
              return (
                <li key={slot.id} className="flex items-center gap-3 min-h-11 border-t border-foreground/10">
                  <span className="bw-body-md font-semibold w-24 shrink-0 truncate">
                    {dayLabel(slot.proposed_date, { weekday: 'short', day: 'numeric' })}
                  </span>
                  <span className="bw-label-sm tabular-nums flex-1 min-w-0 truncate">
                    {clockRange(slot.start_time, slot.end_time)}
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
        disabled={rosterLoading || timeSlots.length === 0 || (!!voteBy && !voteByOk)}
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
      memberTotal ? t('{voted} of {total} voted', { voted: 0, total: memberTotal }) : null,
    ]
      .filter(Boolean)
      .join(' · ');

    const preview = (
      <ComposerPreview
        label={t('Live preview')}
        caption={t('As members vote')}
        className={landscape ? 'sticky top-0 min-h-[min(720px,calc(100dvh-140px))]' : undefined}
        footer={
          <>
            {(error || rosterNote) && <FormError>{error || rosterNote}</FormError>}
            {toldCount > 0 && <p className="bw-body-sm text-muted-foreground">{whoIsToldLine}</p>}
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
          <p className="bw-body-sm text-muted-foreground text-center py-6">
            {t('No slots yet. Add days above to give the band dates to vote on.')}
          </p>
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

    const modeSwitch = onScheduleDirectly && !initialProposal ? (
      <div className={cn(landscape ? 'w-[340px]' : 'w-full order-last basis-full')}>
        <Segmented
          label={t('Scheduling mode')}
          value="poll"
          options={[
            { value: 'direct', label: t('Schedule directly') },
            { value: 'poll', label: t('Poll availability') },
          ]}
          onChange={v => {
            if (v === 'direct') toWizard?.();
          }}
        />
      </div>
    ) : undefined;

    return (
      <ComposerShell
        kind="rehearsal-poll"
        zClassName="z-[105]"
        title={initialProposal ? t('Proposal to poll') : t('New rehearsal')}
        subline={t('Poll · members vote on dates')}
        closeLabel={t('Close')}
        onClose={requestClose}
        ready={{ done: ready, total: 4 }}
        headerCenter={modeSwitch}
        accent="var(--accent-gig)"
        accentFg="var(--accent-gig-fg)"
      >
        {landscape ? (
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)_minmax(0,1fr)] gap-4 items-start">
            <div className="flex flex-col gap-4 min-w-0">
              {pollCard}
              {placeCard}
            </div>
            <div className="flex flex-col gap-4 min-w-0">
              {slotsCard}
              {deadlineCard}
            </div>
            {preview}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-4 items-start">
            <div className="flex flex-col gap-4 min-w-0">
              {pollCard}
              {slotsCard}
              {placeCard}
            </div>
            <div className="flex flex-col gap-4 min-w-0">
              {deadlineCard}
              {preview}
            </div>
          </div>
        )}
        {renderSongPicker()}
      </ComposerShell>
    );
  }

  if (!isOpen) return null;

  const slotLabel = (slot: TimeSlotDraft) => {
    const parsedDate = new Date(slot.proposed_date + 'T12:00:00');
    const day = parsedDate.toLocaleDateString(intlLocale(), { weekday: 'short', day: 'numeric', month: 'short' });
    return `${day} · ${clockRange(slot.start_time, slot.end_time)}`;
  };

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
        className="bw-pane-detail fixed inset-0 z-[120] bg-background text-foreground flex flex-col"
      >
        {/* Laptop pose: the header holds the Display, the form starts on the Deck. */}
        <div className="bw-fold-form flex-1 min-h-0 overflow-y-auto">
          {/* Figma "Rehearsal / Poll builder": rehearsal-blue header */}
          <header
            className="bg-accent-rehearsal text-accent-rehearsal-foreground px-4 pb-5 flex flex-col gap-2"
            style={{ paddingTop: 'calc(var(--safe-top) + 16px)' }}
          >
            <div className="flex items-center gap-3 min-h-11">
              {/* Before the Back, so the Duo rail keeps this layer's Back. */}
              <RailCover pane />
              <NavBackButton
                pane
                label={toWizard ? t('Back') : t('Cancel')}
                variant="sheet"
                onClick={goBack}
              />
              <p className="flex-1 min-w-0 bw-label-sm truncate">{t('Members vote on dates')}</p>
              <HeaderAction pane label={t('Close')} icon={<X />} variant="sheet" onClick={requestClose} />
            </div>
            <h1 id="poll-builder-title" className="bw-display-lg [overflow-wrap:anywhere]">
              {initialProposal ? t('Proposal to poll') : t('Availability poll')}
            </h1>
          </header>

          <div className="w-full max-w-xl mx-auto px-4 pt-5 pb-6 flex flex-col gap-4">
            {(error || rosterNote) && <FormError>{error || rosterNote}</FormError>}

            {/* Converting banner */}
            {initialProposal && (
              <div className="flex items-start gap-3 p-4 rounded-[16px] bg-card">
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

            {/* Title & Notes */}
            <PillField
              label={t('Poll title')}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={titleSuggestion}
              trailing={<SuggestionAccept value={title} suggestion={titleSuggestion} onAccept={setTitle} />}
            />
            {renderAlreadySet()}
            <PillField
              label={t('Goal / notes (optional)')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={t('e.g. Focus on ending transitions')}
            />

            {/* Who votes (098), as in the iPad composer */}
            {renderRoster('bg-card')}
            {gigField}

            {/* Place, cost & songs (097), as in the iPad composer */}
            <section className="flex flex-col gap-4 pt-2" aria-labelledby="poll-builder-place">
              <h2 id="poll-builder-place" className="bw-label-md text-foreground">
                {t('Place, cost & songs')}
              </h2>
              {renderPlaceFields('bld', memberTotalOf(), 'bg-card')}
            </section>

            {/* Generator mode (Figma Segmented) */}
            <div role="tablist" aria-label={t('Slot generator')} className="flex p-1 gap-1 rounded-full bg-card">
              {([
                ['preset', t('Days of a week')],
                ['custom', t('One date')],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  role="tab"
                  aria-selected={generatorMode === mode}
                  onClick={() => setGeneratorMode(mode)}
                  className={cn(
                    'flex-1 h-9 px-2 rounded-full bw-button-sm transition-colors',
                    generatorMode === mode
                      ? 'bg-surface-inverse text-surface-inverse-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {generatorMode === 'preset' ? (
              <>
                {/* Target Week */}
                <fieldset className="flex flex-col gap-2">
                  <legend className="bw-label-sm text-muted-foreground mb-2">{t('Week of')}</legend>
                  <div className="flex gap-2">
                    <Selector selected={weekOffset === 0} onClick={() => setWeekOffset(0)}>
                      {t('This week')}
                    </Selector>
                    <Selector selected={weekOffset === 1} onClick={() => setWeekOffset(1)}>
                      {t('Next week')}
                    </Selector>
                  </div>
                </fieldset>

                {/* Day Pills */}
                <fieldset className="flex flex-col gap-2">
                  <legend className="bw-label-sm text-muted-foreground mb-2">{t('Include days')}</legend>
                  <div className="flex gap-1.5">
                    {DAYS_META.map((d) => (
                      <Selector
                        key={d.dayIndex}
                        selected={selectedPresetDays.includes(d.dayIndex)}
                        onClick={() => {
                          setDaysTouched(true);
                          setSelectedPresetDays((prev) =>
                            prev.includes(d.dayIndex)
                              ? prev.filter((idx) => idx !== d.dayIndex)
                              : [...prev, d.dayIndex]
                          );
                        }}
                        className="flex-1 min-w-0 justify-center px-0"
                      >
                        {shortWeekday(d.dayIndex)}
                      </Selector>
                    ))}
                  </div>
                  {weekFree && (
                    <>
                      <div className="flex gap-1.5" data-bw-heatmap="">
                        {DAYS_META.map((d, i) => {
                          const c = weekDates[i] >= toLocalDateString(new Date()) ? weekFree.get(weekDates[i]) : undefined;
                          return (
                            <span
                              key={d.dayIndex}
                              className={cn('flex-1 min-w-0 h-7 rounded-full flex items-center justify-center bw-label-xs text-foreground', (!c || c.free === 0) && 'bg-foreground/[0.08] text-muted-foreground')}
                              style={heatStyle(c)}
                              role={c ? 'img' : undefined}
                              aria-label={c ? t('{day}: {free} of {total} free', { day: shortWeekday(d.dayIndex), free: c.free, total: c.total }) : undefined}
                            >
                              {c ? `${c.free}/${c.total}` : '–'}
                            </span>
                          );
                        })}
                      </div>
                      <FreeHeatLegend
                        className="pt-1"
                        total={weekFree.values().next().value?.total}
                      />
                    </>
                  )}
                </fieldset>

                {/* Default Time range */}
                <div className="grid grid-cols-2 gap-3">
                  <TimeField label={t('Start')} value={presetStartTime} onChange={setPresetStartTime} />
                  <TimeField label={t('End')} value={presetEndTime} onChange={setPresetEndTime} align="end" />
                </div>

                <PillButton variant="dark" size="md" onClick={handleGenerateWeekPreset}>
                  {t('Add selected days to poll')}
                </PillButton>
              </>
            ) : (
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
                  <TimeField label={t('Start')} value={customStartTime} onChange={setCustomStartTime} />
                  <TimeField label={t('End')} value={customEndTime} onChange={setCustomEndTime} align="end" />
                </div>

                <PillButton variant="dark" size="md" onClick={handleAddCustomSlot}>
                  {t('Add slot to poll')}
                </PillButton>
              </>
            )}

            {/* Candidate slots */}
            <div className="flex items-center justify-between gap-3 min-h-9 pt-2">
              <h2 className="bw-label-md text-foreground">{t('Candidate slots')} · {timeSlots.length}</h2>
              {timeSlots.length > 0 && (
                <PillButton variant="danger" size="sm" fullWidth={false} onClick={() => setTimeSlots([])}>
                  {t('Clear all')}
                </PillButton>
              )}
            </div>

            {timeSlots.length === 0 ? (
              <Card className="items-center text-center py-8">
                <Clock className="w-6 h-6 text-muted-foreground" />
                {pendingSlots.length > 0 ? (
                  <>
                    <p id="poll-pending-days" className="bw-body-sm text-muted-foreground max-w-xs">
                      {t('Publish offers the days picked above:')}
                    </p>
                    {/* One line per day: a day and its time never wrap apart. */}
                    <ul aria-labelledby="poll-pending-days" className="flex flex-col gap-1 bw-body-sm text-foreground">
                      {[...pendingSlots]
                        .sort((a, b) => a.proposed_date.localeCompare(b.proposed_date))
                        .map((slot) => (
                          <li key={slot.proposed_date} className="whitespace-nowrap">
                            {slotLabel(slot)}
                          </li>
                        ))}
                    </ul>
                  </>
                ) : (
                  <p className="bw-body-sm text-muted-foreground max-w-xs">
                    {t('No slots yet. Add days above to give the band dates to vote on.')}
                  </p>
                )}
              </Card>
            ) : (
              <ul className="flex flex-col gap-4">
                {timeSlots.map((slot, index) => {
                  const free = slotFree.get(slotKey({ date: slot.proposed_date, start: slot.start_time, end: slot.end_time }));
                  return (
                  <li
                    key={slot.id || index}
                    className={cn(
                      'flex items-center gap-3 min-h-[47px] pl-4 pr-1 bg-card',
                      free ? 'rounded-3xl py-2' : 'rounded-full'
                    )}
                  >
                    <Calendar className="w-[18px] h-[18px] shrink-0" />
                    <span className="flex-1 min-w-0 flex flex-col gap-1">
                      <span className="bw-body-md truncate">{slotLabel(slot)}</span>
                      {free && (
                        <span className={cn('flex items-center gap-2', freeTone(free))}>
                          <FreeDots count={free} onColor="currentColor" />
                          <FreeLabel count={free} />
                        </span>
                      )}
                    </span>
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

            {/* Vote by (058) */}
            <div className="pt-2">{renderVoteByField('bld')}</div>
          </div>
        </div>

        {/* CTA bar (hidden while typing: it covered the venue suggestions) */}
        <div
          ref={barRef}
          className="bw-poll-cta shrink-0 px-4 pt-3 bg-background"
          style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}
        >
          {publishErrorLine && <div className="max-w-xl mx-auto pb-3">{publishErrorLine}</div>}
          {toldCount > 0 && <p className="max-w-xl mx-auto bw-body-sm text-muted-foreground pb-3">{whoIsToldLine}</p>}
          <div className="max-w-xl mx-auto grid grid-cols-[2fr_3fr] gap-3">
            <PillButton variant="outline" onClick={toWizard ? goBack : requestClose} disabled={submitting}>
              {toWizard ? t('Back') : t('Cancel')}
            </PillButton>
            <PillButton
              onClick={handlePublish}
              loading={submitting}
              disabled={rosterLoading || effectiveSlots.length === 0}
              icon={<Send className="w-[18px] h-[18px]" />}
            >
              {submitting ? t('Publishing…') : t('Publish poll')}
            </PillButton>
          </div>
        </div>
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
