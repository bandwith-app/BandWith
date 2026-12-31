import type { CountsIn } from '@/lib/services/countsIn';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ArtistKey, StageSetEnd, StageUpNext, type CrewMember } from './StageSetlist';
import { SetHead, StageV2LaptopDeck, StageV2Rail, StageV2TitleRow, StageV2TopDeck, useLiveLayout, type SetlistRowsProps } from './StageV2Wide';
import { lyricColumns } from '@/lib/liveLayout';
import { CloseWhenPicking, OptionsGlyph, V2LeaderTools, StageV2Options, StageV2Strip, StageV2Transport, useBigChords, useSideways, useSongFacts, type V2View } from './StageV2';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { liveHeads, setlistLine } from '@/lib/setlistAware';
import { followsNow } from '@/lib/followsNow';
import { transportState } from '@/lib/liveTransport';
import { StepButton, StepHint, useStepHint } from './StageStep';
import { useKeepReading } from './useKeepReading';
import { useWholeLines } from '@/lib/songPage/wholeLines';
import { usePedals, usePedalsRest, useSwipeNav } from './useSwipeNav';
import { undoLive, type Step } from '@/lib/swipeNav';
import { nowMs } from '@/lib/stageClick';
import { useNoStrayTaps } from './useNoStrayTaps';
import { moved, placeBack, placeLeft, type LiveUndo } from '@/lib/undoPlace';
import { inSetCount, liveNumber, stepOver } from '@/lib/stageLive';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { ChevronLeft, ChevronRight, Maximize, Minimize, Minus, Plus, Square, StickyNote, X } from '@/app/components/icons';
import { useLyricsSize } from '@/app/components/ui/LyricsViewer';
import { MyNotesBar, PersonalLayerScope } from '@/app/components/songs/PersonalLayer';
import { BandPlays, MyMarks } from '@/app/components/songs/pencil/MyMarks';
import { useBandPencil, useMyMarks } from '@/lib/songPage/myMarks';
import { SongOverScope } from '@/app/components/ui/SongOver';
import { ScoreWordsContext } from '@/app/components/score/ScoreJump';
import { useWordsOnce } from '@/app/components/dashboard/useWordsOnce';
import { SongBody, SongViewTabs, bodyChordSource, songViewLabel, useSongViewsPreference } from '@/app/components/ui/SongViews';
import { availableViews, hasSomethingToRead, normalizeLyrics, resolveView } from '@/lib/songFormat';
import type { SongChart } from '@/lib/ireal';
import { durations, easings } from '@/styles/motion';
import { haptic } from '@/lib/haptics';
import { FIT, FitText } from '@/app/components/bw/FitText';
import { BwSheet, HeaderAction, IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { useUnsavedGuard } from '@/lib/unsavedGuard';
import { askToLeaveLive, useLiveAsk } from '@/lib/liveAsk';
import { stopMusicForGood } from '@/lib/musicPlace';
import { RailCover, useRailTone } from '@/lib/railActions';
import { setStatusBarTone } from '@/lib/systemBars';
import { useRailLayout } from '@/lib/deviceRegions';
import { canBrowserFullScreen, exitBrowserFullScreen, requestBrowserFullScreen, setStageSongOnly, useBrowserFullScreenExit, useLiveOwnsScreen, useStageBarHidden, useStageFullScreen, useStageSongOnly } from '@/lib/stageChrome';
import { StageResumeLine } from './StageResumeLine';
import { QuietLiveRow } from './QuietLive';
import { FoldSplit, useLaptopPose } from '@/app/components/duo/FoldSplit';
import { StageSongOnly } from './StageSongOnly';
import { VoiceAssignmentScope } from '@/app/components/songs/WhoSingsWhat';
import '@/styles/stage.css';
import { useHeldForSong, useHeldInLive, useShowsStageSong } from '@/lib/stageSong';
import { useOnlineToSay } from '@/lib/offline/onlineToSay';
import { useBeOnStage } from '@/lib/onStage';
import { LiveLayerContext } from '@/lib/liveLockLayer';
import { bandNow, lockGate } from '@/lib/liveLock';
import { AllSongsRow, LockOfferRow, LockSign, useLockOffer } from '@/app/components/livelock/LiveLockBits';
import { useT } from '@/lib/i18n';
import { useSystemBack } from '@/lib/backStack';
import { timelineDates } from '@/lib/gigTiming';
import { cn } from '@/app/components/ui/utils';
import { SortableSongList } from '@/app/components/ui/SortableSongList';
import { prefersFlats } from '@/lib/transpose';
import { TransposeControl, TransposeProvider, useKeyInSet, useSongTranspose } from '@/app/components/ui/Transpose';
import { setShift } from '@/lib/songPage/setKeys';
import { accidentals, chordLabel, songKeyOf } from '@/lib/ireal';
import { firstChordOf, playedCue } from '@/lib/setlistAware';
import { transposeChord } from '@/lib/transpose';
import { StageClickButton, StageClickFrame, useStageClickUi, type StageClickControls } from './StageClick';
import { FollowArea, FollowChordReadout, FollowStrip, FollowTempoSwitch, placeText, useFollowTempo, type StageFollowPlayhead } from './StageFollow';
import { wallNow } from '@/lib/liveAudio';
import { CountInButton, CountInSheet, StageCountInOverlay, useBandCountsIn, useCountInUi, useCountsInAgain, type StageCountInControls } from './StageCountIn';
import { StageOptionsSheet } from './StageOptions';
import { countInAgain, CountInRoomArea } from './countInRoom';
import { useKeepAwake } from '@/lib/posture';
import type { StageSaveState } from '@/app/components/event/useStageLive';
import type { StageBleStatus } from '@/app/components/event/useStageBle';
import { bleLinked, followLabel } from '@/lib/stageBleNotice';
import { StagePeekPill } from './StagePeek';
import { StageBleNoticeLine } from '@/app/components/event/StageBleNoticeLine';
import type { LiveKind } from '@/lib/liveMode';
import { quietUsed } from '@/lib/quietLive';
import type { RehearsalSessionControls } from '@/app/components/event/useRehearsalSession';
import { RehearsalDeckControls, RehearsalSessionBar, RehearsalSummaryDialog, summaryOf } from './RehearsalSession';
import { NoteSheetsHost, RehearsalNotesBar, WedgeNotesPad, marksToWrite, useNoteSheets, type LiveNotes } from './RehearsalNotes';
import { EarlierNotesSheet } from './FromLastTime';
import { openCountBySong } from '@/lib/toPractise';
import { useRegiaMediaKeys } from '@/app/components/event/useRegiaMediaKeys';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import { HoldButton, NowPlayingStrip, RegiaBar, RegiaExtraSheet, RegiaFollowRow, RegiaOptionsEntry, RegiaPinned, RegiaRowPlay, RegiaRowWhy, RegiaSheet, rowSays, rowFailure, StopRow, TrackHint, useSmallCard } from './StageRegia';
import { StageRegiaFull, useRegiaFullScreen } from './StageRegiaFull';
import { canStop, playForAll, regiaBusy, RegiaStop, RegiaTransport, stopAll, stopsAll, StopButton, type BandReach, type RegiaSync } from './StageRegiaTransport';
import { drumsToken } from '@/lib/track/plan';
import type { CountFile } from '@/lib/countIn';
import { enterScreen } from '@/lib/appAnalytics';
import { WaitingChangesTag } from '@/app/components/event/WaitingChangesTag';
import { packSavedLabel } from '@/app/components/event/OfflineReadyRow';
import { dateName } from '@/lib/i18n';
import type { LiveSongExtras } from '@/lib/livePack';
import type { LiveSongFields } from '@/lib/stageSongs';
import type { WithScore } from '@/lib/score/stage';
import { arrangementOrder, arrangementWords, resolveArrangement, trackArrangementFor } from '@/lib/arrangement';
import { firstBarBpm, saidBpm } from '@/lib/tempoMap';
import { planPlayed } from '@/lib/track/timeline';
import { useTrackPart, useTrackPartRoom } from '@/app/components/songs/track/useTrackPart';
import { buildTimeline, stopPlayhead } from '@/lib/playhead';
import { countStartBar, pausedFileMs } from '@/lib/playSequence';
import { saveArrangement } from '@/lib/services/arrangements';
import { ConfirmSheet } from '@/app/components/bw/Sheets';
import { ArrangementSheet } from './ArrangementSheet';
import { clockLabel } from '@/lib/clock';
import { useAppOffline } from '@/lib/offline/useAppOffline';
import { watchSize } from '@/lib/watchSize';
import { AtRehearsal } from '@/lib/atRehearsal';
import { lazyScreen } from '@/app/components/ui/lazyLayer';

// Try-out builds only (lib/trackStatus): no other build holds the line or its file.
const TrackStatusLine = import.meta.env.VITE_TRACK_STATUS === '1' ? lazyScreen(() => import('./TrackStatusLine')) : null;

export interface StageStep {
  label: string;
  /** Which phase it is. Absent on the gig's four (load in, soundcheck, show, end): read from their order. */
  kind?: StageStepKind;
  /** Raw "HH:MM" (24h) used to work out what comes next. */
  time?: string;
  /** Formatted time shown on screen. */
  display: string;
}

export type StageStepKind = 'loadIn' | 'soundcheck' | 'show' | 'end';
const GIG_STEP_ORDER: StageStepKind[] = ['loadIn', 'soundcheck', 'show', 'end'];

/** The saved copy's time in the top line's few letters: today its hour, before that its day. */
const shortSaved = (savedAt: string, t: ReturnType<typeof useT>) => {
  const d = new Date(savedAt);
  return d.toDateString() === new Date().toDateString() ? packSavedLabel(savedAt, t) : dateName(d, { day: 'numeric', month: 'short' });
};

/**
 * The run of show: load in, soundcheck, show, end, each by its own name (a
 * member's "Your call" was the soundcheck, 90 minutes after the load in). A
 * member doesn't get a load in or a soundcheck nobody set, unless none is.
 */
export function stageStepsFor(steps: StageStep[], member: boolean): (StageStep & { kind?: StageStepKind })[] {
  const withKind = steps.map((s, i) => ({ ...s, kind: s.kind ?? (steps.length === GIG_STEP_ORDER.length ? GIG_STEP_ORDER[i] : undefined) }));
  const before = (s: StageStep) => s.kind === 'loadIn' || s.kind === 'soundcheck';
  if (!member || !withKind.some((s) => before(s) && s.time)) return withKind;
  return withKind.filter((s) => !before(s) || s.time);
}

/**
 * A setlist song in live mode: the live pack's extras (voice parts…) and the
 * tempo fields read for Follow the tempo and the count-in (171).
 */
export interface StageSong extends Omit<LiveSongExtras, 'lineTiming'>, LiveSongFields, WithScore {
  /** setlist_songs row id (live order and current song follow it). */
  id?: string;
  /** songs.id, needed to save a new order. */
  songId?: string;
  setNumber?: number;
  setName?: string;
  spare?: boolean;
  title: string;
  artist?: string;
  duration?: string;
  key?: string;
  /** The song's own key, when this setlist plays it in another (livePack.songFromRow). */
  ownKey?: string;
  /** songs.bpm: the visual metronome's tempo. */
  bpm?: number;
  /** songs.lyrics (Markdown / JSON, src/lib/lyrics.ts). */
  lyrics?: string;
  /** songs.chord_chart (iReal Pro import, src/lib/ireal.ts). */
  chart?: SongChart;
  /** songs.audio_url: what the Regia plays (stage manager mode). */
  audio?: string;
  /** songs.chart_url: the score, a view like the others (case 46; livePack.songFromRow). */
  score?: string;
}

/**
 * Live Stage mode (useStageLive): the current song, PREV / NEXT, "follow the
 * leader" for members, and reordering for the band admin. Without it Stage
 * mode is the plain read-only view.
 */
/** How long the old leader reads "{name} took the lead" (C-3). */
const TAKEN_NOTICE_MS = 5000;

export interface StageLiveControls {
  index: number;
  select: (index: number) => void;
  go: (delta: number) => void;
  following: boolean;
  setFollowing: (on: boolean) => void;
  /** Live opened on the song where it was tonight, not moved yet; `startOver` goes to the first song. */
  resumed?: boolean;
  startOver?: () => void;
  /** …a member, and the leader is on another song: `startOver` goes there. */
  leaderElsewhere?: boolean;
  /** The song on screen was removed from the setlist (its title): shown in its artist's place, said here (useStageLive). */
  removed?: string | null;
  /** The first row the song had in this Live: removed and put back it is another one, and the screen keeps its place. */
  rowKey?: (id: string | undefined) => string | undefined;
  /** Live v2 (band flag live_v2): follow with peek, chord-level sync. */
  v2?: boolean;
  /** Live v2 (followPeek.ts): following / peeking / on your own. Absent: following is a plain switch. */
  followMode?: 'following' | 'peeking' | 'own';
  /** Live v2, peeking: when the screen goes back to the live song (Date.now ms). */
  peekUntil?: number | null;
  /** Live v2, peeking: stay on this song (on your own). */
  stayHere?: () => void;
  /** Live v2, peeking: a touch restarts the countdown. */
  touchPeek?: () => void;
  leaderSeen: boolean;
  /** The leader's phone is in Stage mode and reachable, song picked or not. */
  leaderHere?: boolean;
  connected: boolean;
  /** Bluetooth link in the native apps (offline on stage). */
  bluetooth?: StageBleStatus;
  /** Leader: phones linked over Bluetooth. */
  bluetoothFollowers?: number;
  /** Leader: leading over Bluetooth with no key pair (the status line says so). */
  bluetoothUnsigned?: boolean;
  /** Allow Bluetooth / turn it on. */
  fixBluetooth?: () => void | Promise<void>;
  isLeader: boolean;
  /** An admin's phone following another leader: Take the lead (audit 12-15 C-3). */
  canTakeLead?: boolean;
  /** …and nobody has led for a while: it is the main button (E7). */
  leadOpen?: boolean;
  takeLead?: () => void;
  /** The followed leader's first name (C-4). */
  leaderName?: string | null;
  /** The followed leader's app id (walk 8, C2: a new lead reads who counts again). */
  leaderId?: string | null;
  /** Goes up each time an admin says who counts changed. */
  countsInSaid?: number;
  /** Says to the phones in Live that who counts changed. */
  tellCountsIn?: () => void;
  /** This phone's lead was taken by another admin (C-3): by whom, and when (Date.now ms). */
  leadTaken?: { name: string | null; at: number } | null;
  /** The leader may also save (setlist, band settings): an admin, not a member named stage manager. Absent: as `isLeader`. */
  canEdit?: boolean;
  canReorder: boolean;
  move: (from: number, to: number) => void;
  saveState: StageSaveState;
  /** Songs struck off tonight (row ids): crossed out, Prev / Next skip them. */
  skipped?: ReadonlySet<string>;
  /** The leader can strike songs off. */
  canStrike?: boolean;
  toggleSkip?: (index: number) => void;
  /** Visual metronome (useStageLive): newest click, ours or the leader's. */
  click?: StageClickControls;
  /** Count-in (useStageLive): the leader's reaches every phone. */
  countIn?: StageCountInControls;
  /** Follow the tempo (useStageLive): the leader's playhead; the count-in starts it at bar 1. */
  playhead?: StageFollowPlayhead;
}

interface StageModeProps {
  /**
   * 'gig' (default): Stage mode with the evening's run of show.
   * 'rehearsal': Live mode, the same live screen without phases and times
   * (pass no steps) and without striking songs off for tonight.
   */
  kind?: LiveKind;
  title: string;
  venue?: string;
  /** Venue city, shown after the venue ("Venue · City"). */
  city?: string;
  dateLabel: string;
  /** ISO date of the event, used with each step's time to find the next step. */
  date?: string;
  steps: StageStep[];
  songs: StageSong[];
  /** The event's band: my notes on its songs (109). */
  bandId?: string;
  songsLoading?: boolean;
  /** The setlist couldn't be loaded (offline, nothing kept on the device). */
  songsError?: boolean;
  /**
   * No signal: the songs come from the live pack downloaded at this time
   * (ISO). Shows "Offline · …" (plan §3.4).
   */
  offlineFrom?: string;
  /** Signed-in person: "N changes waiting for signal" (plan §3.5). */
  currentUserId?: string;
  /** Live v2 (plan L5): the lineup, to name who starts a song ("Drums start", "You start"). */
  crew?: CrewMember[];
  onRetrySongs?: () => void;
  accentColor?: string;
  live?: StageLiveControls;
  /** Rehearsal session (Live mode timer, plan A1b): rehearsals only. */
  session?: RehearsalSessionControls;
  /** Rehearsal notes (plan A2): Mark, the notes, writing them at the pause. */
  notes?: LiveNotes;
  /** Stage manager mode (useStageRegia): the admin device that plays the audio. */
  regia?: StageRegia;
  /**
   * Song view open (controlled, optional): shared with the Laptop pose
   * (FloorWedgeMode) so folding keeps the lyrics up.
   */
  songOpen?: boolean;
  onSongOpenChange?: (open: boolean) => void;
  /**
   * The rehearsal summary is up (or down). In Laptop pose the floor wedge (FloorWedgeMode, over
   * Stage mode) steps aside while it is, so the summary is never under it (12-20 feedback case 245).
   */
  onSummaryOpenChange?: (open: boolean) => void;
  /** A bump opens the summary of an ended rehearsal (the floor wedge's Summary). */
  summaryRequest?: number;
  /**
   * Set to Stage mode's own Exit (which asks first while the band's audio, beat light, count-in or
   * Play run): the floor wedge's Exit goes through it (12-20 feedback case 241).
   */
  exitRef?: React.MutableRefObject<(() => void) | null>;
  onClose: () => void;
}

// fonts.css forces `font-family: inherit` on every element, which beats the
// Tailwind mono utility class, so the mono face is set inline.
const MONO: React.CSSProperties = { fontFamily: 'var(--font-mono)' };


/** The big button of a rehearsal: a second tap within this does nothing (Pause and Resume are the same button). */
const DOUBLE_TAP_MS = 600;

/** A song read in the key its setlist plays it in, and my own on top, as the one being played. */
const InItsKey: React.FC<{ song: StageSong; children: React.ReactNode }> = ({ song, children }) => {
  const { semitones, songKey } = useKeyInSet(song.songId, songKeyOf(song.key, song.chart), song.ownKey);
  return <TransposeProvider semitones={semitones} songKey={songKey}>{children}</TransposeProvider>;
};

/**
 * Stage mode: an OLED-black, glanceable view for gig day. Big times, the next
 * step highlighted, the setlist in large type. No decoration and no looping
 * animation; the only motion is the 200ms fade on entry.
 */
const StageScreen: React.FC<StageModeProps> = ({
  kind = 'gig',
  title,
  venue,
  city,
  dateLabel,
  offlineFrom,
  currentUserId,
  crew,
  date,
  steps,
  songs,
  bandId,
  songsLoading,
  songsError,
  onRetrySongs,
  accentColor = 'var(--accent-gig, #D5FB46)',
  live,
  session: sessionProp,
  notes: notesProp,
  regia,
  songOpen,
  onSongOpenChange,
  onSummaryOpenChange,
  summaryRequest,
  exitRef,
  onClose,
}) => {
  useBeOnStage();
  const lockOffer = useLockOffer();
  const t = useT();
  const rehearsal = kind === 'rehearsal';
  const session = rehearsal && sessionProp?.enabled ? sessionProp : undefined;
  const notes = rehearsal && notesProp?.controls.enabled ? notesProp : undefined;
  const noteSheets = useNoteSheets(notes?.controls);
  // A3: each song's open notes from last time, as a badge that opens them.
  const earlier = notes?.earlier;
  const earlierCounts = useMemo(() => (earlier ? openCountBySong(earlier.notes) : {}), [earlier]);
  const [earlierSong, setEarlierSong] = useState<string | null>(null);
  // The summary: up when the session ends, or on request once ended.
  const [summaryAsked, setSummaryAsked] = useState(false);
  const summaryOpen = !!session && session.status === 'ended' && (session.justEnded || summaryAsked);
  const summary = summaryOpen ? summaryOf(session.state, inSetCount(songs)) : null;
  const closeSummary = () => {
    setSummaryAsked(false);
    session?.dismissSummary();
  };
  // Case 245: the parent hears when the summary is up (the floor wedge steps aside), and can ask for it.
  const summaryChangeRef = useRef(onSummaryOpenChange);
  summaryChangeRef.current = onSummaryOpenChange;
  useEffect(() => {
    summaryChangeRef.current?.(summaryOpen);
  }, [summaryOpen]);
  useEffect(() => () => summaryChangeRef.current?.(false), []);
  const summaryAskSeen = useRef(summaryRequest);
  useEffect(() => {
    if (summaryRequest === summaryAskSeen.current) return;
    summaryAskSeen.current = summaryRequest;
    if (summaryRequest) setSummaryAsked(true);
  }, [summaryRequest]);
  // Struck off for tonight is a gig-night thing: not on rehearsals.
  const canStrike = !rehearsal && !!live?.canStrike;
  // Stage manager mode: the Regia's ▶ on each song with audio, and a song off the setlist.
  const regiaOn = !!regia?.on && !!live;
  // The stage manager's own full screen (StageRegiaFull): open while the Regia is on, unless the
  // admin went back to Stage (kept per device); turning the Regia on opens it again.
  const [regiaFullPref, setRegiaFullPref] = useRegiaFullScreen();
  const regiaWasOn = useRef(!!regia?.on);
  useEffect(() => {
    if (regia?.on && !regiaWasOn.current) setRegiaFullPref(true);
    regiaWasOn.current = !!regia?.on;
  }, [regia?.on, setRegiaFullPref]);
  const regiaFull = regiaOn && regiaFullPref && songs.length > 0;
  const [extraOpen, setExtraOpen] = useState(false);
  // Locked in Live, what changes the band's things in the person's name asks for the unlock.
  const askExtra = useCallback(function ask() {
    if (!lockGate(ask)) setExtraOpen(true);
  }, []);
  // The pick wasn't added (the setlist changed meanwhile): the sheet says so,
  // and opens again once the setlist reloaded (or after a moment, if the
  // reload brings nothing new).
  const [extraChanged, setExtraChanged] = useState(false);
  const reopenExtra = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openExtraAgain = useCallback(() => {
    if (reopenExtra.current === null) return;
    clearTimeout(reopenExtra.current);
    reopenExtra.current = null;
    setExtraOpen(true);
  }, []);
  useEffect(() => openExtraAgain(), [songs, openExtraAgain]);
  useEffect(() => () => clearTimeout(reopenExtra.current ?? undefined), []);
  const inSetlist = useMemo(() => new Set(songs.map((s) => s.songId).filter((id): id is string => !!id)), [songs]);
  // The screen stays on while Stage mode is open (lyrics and chords are read
  // hands-free; a locked leader's phone stops the band's sync too).
  useKeepAwake(true);
  const [now, setNow] = useState(() => new Date());
  const current = live && songs.length > 0 ? live.index : -1;
  // Next stops before the Spares; on a spare it goes back into the setlist (366).
  const canNext = songs[current]?.spare ? inSetCount(songs) > 0 : current < songs.length - 1 && !songs[current + 1]?.spare;
  // Struck off tonight by the leader (crossed out; Prev / Next skip them).
  const isStruck = (song: StageSong) => !!song.id && !!live?.skipped?.has(song.id);
  const struckCount = live?.skipped ? songs.filter((s) => !!s.id && live.skipped!.has(s.id)).length : 0;
  // One song: singular ("1 tolto", not "1 tolti").
  const struckText = struckCount === 1 ? t('1 struck off') : t('{count} struck off', { count: struckCount });
  // Rows for the sortable list (dnd-kit needs a stable id per row).
  const stageRows = useMemo(
    () => songs.map((song, i) => ({ uid: song.id ?? `${song.title}-${i}`, title: song.title, song })),
    [songs],
  );
  const listRef = useRef<HTMLDivElement | null>(null);
  // Usage analytics: Stage (gigs) or Live mode (rehearsals) while open.
  useEffect(() => enterScreen(rehearsal ? 'Live mode' : 'Stage'), [rehearsal]);
  // The leader's save status shows while saving, on an error, and briefly once saved.
  const saveState = live?.saveState ?? 'idle';
  const [showSaved, setShowSaved] = useState(false);
  useEffect(() => {
    if (saveState !== 'saved') return;
    setShowSaved(true);
    const id = window.setTimeout(() => setShowSaved(false), 2000);
    return () => window.clearTimeout(id);
  }, [saveState]);
  const showSave = saveState === 'saving' || saveState === 'error' || saveState === 'waiting' || (saveState === 'saved' && showSaved);
  // Lyrics view: the current song's lyrics, following it (also when the leader moves).
  // Chords view: the same for its chord chart.
  // Song view: lyrics, chords or structure, from the player's instrument or last pick (one tap switches).
  const hasSong = songs.some(hasSomethingToRead);
  type StageView = 'setlist' | 'song';
  const views: StageView[] = ['setlist', ...(hasSong ? (['song'] as const) : [])];
  // Live v2: the song is the screen; the setlist opens from the strip on top.
  const [ownView, setOwnView] = useState<StageView>(live?.v2 && hasSong ? 'song' : 'setlist');
  const view: StageView = songOpen === undefined ? ownView : songOpen ? 'song' : 'setlist';
  // The band flag can arrive after Stage opens: the song comes up then, unless a view was picked.
  const viewPicked = useRef(false);
  const v2Ready = !!live?.v2 && hasSong;
  const songOpenChange = useRef(onSongOpenChange);
  songOpenChange.current = onSongOpenChange;
  useEffect(() => {
    if (!v2Ready || viewPicked.current) return;
    // Controlled (EventDetail shares it with the Laptop pose): ask for it; else open it here.
    if (songOpen === undefined) setOwnView('song');
    else if (!songOpen) songOpenChange.current?.(true);
  }, [v2Ready, songOpen]);
  // Where the song was read when the setlist was opened over it: back there, not at its top.
  const readAt = useRef<{ song: string; body: number; column: number } | null>(null);
  // The setlist opened over a song keeps the song's bar at the bottom: opening it changes nothing under the thumb.
  const overSong = v2Ready && view === 'setlist';
  const setView = (v: StageView) => {
    viewPicked.current = true;
    if (v === 'setlist' && showLyrics) {
      readAt.current = { song: `${lyricsRow}|${lyricsSong?.title}|${shownView}`, body: lyricsRef.current?.scrollTop ?? 0, column: sectionRef.current?.scrollTop ?? 0 };
    }
    setOwnView(v);
    onSongOpenChange?.(v === 'song');
  };
  const showLyrics = view === 'song' && hasSong;
  const lyricsSong = songs[Math.max(0, current)];
  const lyricsRow = live?.rowKey ? live.rowKey(lyricsSong?.id) : lyricsSong?.id;
  const { viewFor, pick: pickView } = useSongViewsPreference();
  const savedViewOf = (song: StageSong | undefined) => viewFor(song?.digital, song?.score ?? null);
  const savedView = savedViewOf(lyricsSong);
  // A score that can't follow: its words for this song, the saved view untouched.
  const wordsKey = (song: StageSong | undefined, i: number) => song?.id ?? i;
  const wordsOnce = useWordsOnce(wordsKey(lyricsSong, current));
  const songView = wordsOnce.words ? 'lyrics' : savedView;
  const setSongView = (v: typeof savedView) => {
    wordsOnce.end();
    pickView(v, lyricsSong?.digital, lyricsSong?.score ?? null);
  };
  // The score uploaded to the song is a view like the others (case 46).
  const lyricsContent = useMemo(
    () => ({ lyrics: normalizeLyrics(lyricsSong?.lyrics), chart: lyricsSong?.chart, score: lyricsSong?.score ?? null, digital: lyricsSong?.digital, marks: lyricsSong?.bandMarks }),
    [lyricsSong?.lyrics, lyricsSong?.chart, lyricsSong?.score, lyricsSong?.digital, lyricsSong?.bandMarks],
  );
  const shownView = resolveView(songView, lyricsContent);
  const showChords = showLyrics && shownView !== 'lyrics';
  // Live v2: the NOW box reads the chords where the song body draws them (bars or lyrics).
  const chordSource = bodyChordSource(lyricsContent, songView);
  const lyricsSize = useLyricsSize();
  // Transpose for this player only (kept per song on the device).
  // In another key for this setlist: that one first, then mine.
  const { semitones, songKey: lyricsKey, mine: myShift, setMine: setMyShift, key: keyHere } = useKeyInSet(
    lyricsSong?.songId,
    songKeyOf(lyricsSong?.key, lyricsSong?.chart),
    lyricsSong?.ownKey,
  );
  // My notes and files over the band's version (109), only I see them.
  const mine = useMemo(
    () =>
      lyricsSong?.songId && bandId
        ? { id: lyricsSong.songId, band_id: bandId, title: lyricsSong.title, lyrics: lyricsContent.lyrics }
        : null,
    [lyricsSong?.songId, lyricsSong?.title, bandId, lyricsContent.lyrics],
  );
  const lyricsHasChords = !!lyricsSong && showChords && (!!lyricsSong.chart || /\[[A-G][^\]\s]{0,15}\]/.test(lyricsSong.lyrics || ''));
  // Live v2's Options: transpose and Big chords whenever the song has chords, in any view.
  const lyricsHasChordsAny = !!lyricsSong && (!!lyricsSong.chart || /\[[A-G][^\]\s]{0,15}\]/.test(lyricsSong.lyrics || ''));

  // Visual metronome: shows while a click runs on the current song.
  const click = live?.click;
  const currentSong = songs[Math.max(0, current)];
  // Follow the tempo (StageFollow): the switch, the strip, the lit bar / line.
  // Live v2 (S3): an arrangement saved here plays on this phone at once (the
  // band's get it through the setlist's realtime and the live pack).
  const [arrSaved, setArrSaved] = useState<{ gig: Record<string, unknown>; song: Record<string, unknown> }>({ gig: {}, song: {} });
  const asSaved = useCallback(
    (song: StageSong): StageSong => {
      const gig = song.id && song.id in arrSaved.gig ? arrSaved.gig[song.id] : song.setlistArrangement;
      const own = song.songId && song.songId in arrSaved.song ? arrSaved.song[song.songId] : song.arrangement;
      return { ...song, setlistArrangement: gig ?? undefined, arrangement: own ?? undefined } as StageSong;
    },
    [arrSaved],
  );
  const followSong = useMemo(() => (lyricsSong ? { ...asSaved(lyricsSong), lyrics: lyricsContent.lyrics } : null), [lyricsSong, lyricsContent.lyrics, asSaved]);
  // The admin's Arrangement row and sheet: the sections as written and the order played on them. In the stage
  // manager's Options too, for the song looked at there (`arrOf`: whose sheet is up).
  const [arrOpen, setArrOpen] = useState(false);
  const [arrOf, setArrOf] = useState<string | null>(null);
  const canArrange = !!live?.v2 && !!live.canReorder;
  const arrangementOf = useCallback(
    (song: StageSong | null) => {
      if (!canArrange || !song) return null;
      const written = buildTimeline({ chart: song.chart, form: song.form, lyrics: song.lyrics, timeSignature: song.timeSignature, trackPlan: planPlayed(song.trackPlan, song.audio, song) })?.sections ?? [];
      if (written.length < 2) return null;
      // D4: with no order of the band's, the sections the cut track plays.
      const track = trackArrangementFor(song.trackArrangement, song.audio);
      const resolved = resolveArrangement(song.arrangement, song.setlistArrangement, { track });
      const order = resolved ? arrangementOrder(resolved, written) : null;
      return { song, written, order, track: !!track, words: song.backingTrack ? t('As the recording') : arrangementWords(order ?? written.map((_, i) => i), written, t) };
    },
    [canArrange, t],
  );
  const arrangementUi = useMemo(() => arrangementOf(followSong), [arrangementOf, followSong]);
  const sheetSong = (song: StageSong) => ({ ...asSaved(song), lyrics: normalizeLyrics(song.lyrics) });
  const arrShown = arrOf && arrOf !== followSong?.id ? songs.find((s) => s.id === arrOf) : undefined;
  const arrSheet = arrShown ? arrangementOf(sheetSong(arrShown)) : arrOf ? arrangementUi : null;
  const arrangementRow = (ui: ReturnType<typeof arrangementOf>) =>
    ui && {
      words: ui.words,
      open: function openOrder() {
        if (lockGate(openOrder)) return;
        setArrOf(ui.song.id ?? null);
        setArrOpen(true);
      },
    };
  const follow = useFollowTempo({ playhead: live?.playhead, song: followSong, isLeader: !!live?.isLeader, click, chords: !!live?.v2, countIn: live?.countIn?.state });
  // Live v2 (part T): the click ticks on the playhead's bars, so it follows a track whose tempo changes.
  const clickFollow = useMemo(
    () => (live?.v2 && follow.ctx ? { timeline: follow.ctx.timeline, playhead: live.playhead?.state, offset: live.playhead?.offset ?? 0 } : null),
    [live?.v2, follow.ctx, live?.playhead?.state, live?.playhead?.offset],
  );
  // Count-in (plan §6): the leader's button by the click, the countdown on every phone.
  // Who counts it (the band's choice): the app, or somebody in the band; then Play is pressed on the one.
  const [countSheet, setCountSheet] = useState(false);
  const [countsIn, setCountsIn, countsInFailed] = useBandCountsIn(bandId, live?.tellCountsIn);
  const byBand = !!live?.v2 && countsIn === 'band';
  const regiaPlaying = (!!regia?.on && regia.status === 'playing') || !!regia?.nowPlaying?.state.playing;
  // Case 68: counted in at the tempo of the first section played (an intro left out of the order doesn't set it).
  // The same for every song that can be counted in, the band's or one cued by the stage manager.
  const toCountIn = useCallback(
    (song: StageSong) => {
      const s = asSaved(song);
      return { ...song, arrangement: resolveArrangement(s.arrangement, s.setlistArrangement, { track: trackArrangementFor(s.trackArrangement, s.audio) }) };
    },
    [asSaved],
  );
  const countInSong = useMemo(() => (currentSong ? toCountIn(currentSong) : currentSong), [currentSong, toCountIn]);
  // The click started by hand takes its tempo from the same song as the count: the order played here.
  const clickUi = useStageClickUi(click, countInSong);
  const { state: clickState, running: clickRunning, hidden: clickHidden, show: showClick, press: pressClick } = clickUi;
  const countUi = useCountInUi({ countIn: live?.countIn, click, playhead: live?.playhead, song: countInSong, isLeader: !!live?.isLeader, regiaPlaying, regiaOn: !!regia?.anywhere, byBand, v2: !!live?.v2 });
  // This song starts as Play is pressed: Play says so. (A count in the track is the track's.)
  const onTheOne = byBand && countUi.available && !(countInSong?.backingTrack && countInSong.countInBars === 0);
  // Whoever is in Live already learns who counts: with the sheet, a new lead, or the leader's word (walk 8, C2).
  useCountsInAgain(bandId, `${countSheet}|${live?.isLeader}|${live?.leaderId}|${live?.countsInSaid}`, countUi.counting);
  const countStopping = countUi.counting && countUi.mine;
  const countButton =
    countUi.available || countStopping ? <CountInButton counting={countStopping} onPress={countStopping ? countUi.stop : countUi.start} play={!!live?.v2} byBand={byBand} /> : null;
  const countForce =
    countUi.forceable && !countUi.available
      ? { reason: currentSong?.backingTrack ? t('This song is played with a backing track: the track starts the band.') : t('Playback is running this song.'), start: countUi.start }
      : null;
  const lyricsRef = useRef<HTMLDivElement | null>(null);
  // Live v2 (plan L6): a swipe on the song or a pedal steps the song. A
  // member's step is a peek (L1); the leader's moves the band, with a 3 s Undo.
  const [swipeUndo, setSwipeUndo] = useState<LiveUndo | null>(null);
  /** Undo brought the song back but not the music: where it was isn't certain, so it says so. */
  const [undoLost, setUndoLost] = useState<string | null>(null);
  /**
   * The leader's song change reaches every phone: for 3 s "Moved the band
   * to X · Undo" (v1 too, audit 12-15 C-2: an admin tapping a song to read
   * it moved the whole band with no way back). Called before the move, from
   * every way there is to make one: what the band leaves is kept for Undo.
   */
  const leaderTo = (to: number) => {
    if (!live) return;
    const from = Math.max(0, live.index);
    if (!live.isLeader || to === from || to < 0 || to >= songs.length) return;
    const row = songs[from]?.id ?? null;
    const left = placeLeft({ row, head: live.playhead?.state, mine: !!live.playhead?.mine, counting: countUi.counting, timeline: follow.ctx?.timeline ?? null, now: nowMs() });
    setUndoLost(null);
    setSwipeUndo((prev) => moved(prev, { from, to, row, left }, Date.now()));
  };
  /** The song this many steps away (struck songs are stepped over): Prev, Next, a pedal, a swipe. */
  const stepSong = (d: Step) => {
    if (!live) return;
    const to = stepOver(songs, Math.max(0, live.index), d, live.skipped ?? new Set());
    if (to === Math.max(0, live.index) || to < 0 || to >= songs.length) return;
    leaderTo(to);
    live.go(d);
  };
  const swipeStep = (d: Step) => {
    haptic.tap();
    stepSong(d);
  };
  /** A song tapped in a list. */
  const goToSong = (i: number) => {
    leaderTo(i);
    live?.select(i);
  };
  const undoMove = (u: LiveUndo) => {
    const row = u.row ? songs.findIndex((s) => s.id === u.row) : -1;
    const to = row >= 0 ? row : u.from;
    haptic.tap();
    setSwipeUndo(null);
    live?.select(to);
    const head = placeBack(u.left, nowMs());
    if (head) live?.playhead?.set(head);
    else if (u.left.kind === 'lost') setUndoLost(songs[to]?.title ?? null);
  };
  useEffect(() => {
    if (!undoLost) return;
    const id = window.setTimeout(() => setUndoLost(null), UNDO_LOST_MS);
    return () => window.clearTimeout(id);
  }, [undoLost]);
  const appOffline = useAppOffline();
  useEffect(() => {
    if (!swipeUndo) return;
    const id = window.setTimeout(() => setSwipeUndo(null), Math.max(0, swipeUndo.until - Date.now()));
    return () => window.clearTimeout(id);
  }, [swipeUndo]);
  // With no signal and nobody on Bluetooth, only this screen moved (offline study, Dec 24). The channel may still say connected for a while.
  const bandFollows = !!live && ((live.connected && !appOffline) || live.bluetooth === 'connected' || (live.bluetooth === 'leading' && live.bluetoothFollowers !== 0));
  /** Who Play and a move get to: the stage manager says it before Play is pressed. */
  const reach: BandReach = !live || (live.connected && !appOffline) ? 'all' : bandFollows ? 'bluetooth' : 'none';
  /**
   * Skipping a song tonight reaches everyone following, so it is asked for first ("Skip a song"):
   * the button was on every row, one tap wide, beside the grip and under a thumb that scrolls (2.0).
   * One song, then the rows are clean again, and Undo stays a few seconds.
   */
  const [skipping, setSkipping] = useState(false);
  const [skipUndo, setSkipUndo] = useState<{ key: string; title: string; skipped: boolean } | null>(null);
  useEffect(() => {
    if (!skipUndo) return;
    const id = window.setTimeout(() => setSkipUndo(null), SKIP_UNDO_MS);
    return () => window.clearTimeout(id);
  }, [skipUndo]);
  const skipOffered = canStrike && !!live?.toggleSkip && !showLyrics && songs.length > 0;
  const skipNow = skipping && skipOffered;
  // A song opened meanwhile (by hand, or with the count): asked again back in the setlist, or a tap on a row there would skip it for everyone.
  useEffect(() => {
    if (showLyrics) setSkipping(false);
  }, [showLyrics]);
  const skipKey = (song: StageSong) => song.id ?? song.title;
  const skipSong = (song: StageSong, i: number) => {
    haptic.confirm();
    const skipped = !isStruck(song);
    live?.toggleSkip?.(i);
    setSkipping(false);
    setSkipUndo({ key: skipKey(song), title: song.title, skipped });
  };
  /** On every row only while a song is being picked to skip; a skipped one keeps its way back. */
  const skipButton = (song: StageSong, i: number) => {
    const struck = isStruck(song);
    if (!skipOffered || !(skipNow || struck)) return null;
    return (
      <button
        type="button"
        onClick={() => skipSong(song, i)}
        // While a song is being picked the whole row does this, by the same name: heard once.
        aria-hidden={skipNow || undefined}
        tabIndex={skipNow ? -1 : undefined}
        aria-label={struck ? t('Bring back {title}', { title: song.title }) : t('Skip {title} tonight', { title: song.title })}
        className="min-h-11 px-4 shrink-0 rounded-full border border-white/60 text-white bw-label-xs whitespace-nowrap"
      >
        {struck ? t('Bring back') : t('Skip', { context: 'song' })}
      </button>
    );
  };
  // Not once the band plays the new song: the move was meant, and Undo would cut it.
  const newSongOn = countUi.counting || (!!live?.playhead?.state?.on && live.playhead.state.songId === songs[live.index]?.id);
  const undoShown = !!live?.isLeader && !newSongOn && undoLive(swipeUndo, Date.now(), live.index) ? swipeUndo : null;
  // Leaving stops this phone's beat light, count-in and Play on every phone:
  // ask first (audit 12-15 C-10, one mis-tap mid-song stopped the band's click).
  const [leaveAsk, setLeaveAsk] = useState(false);
  // One leader at a time (C-3): Take the lead asks first while someone leads; the old leader is told.
  const [takeAsk, setTakeAsk] = useState(false);
  const [takenShown, setTakenShown] = useState<{ name: string | null; at: number } | null>(null);
  const leadTaken = live?.leadTaken ?? null;
  useEffect(() => {
    if (!leadTaken) return;
    setTakenShown(leadTaken);
    const timer = window.setTimeout(() => setTakenShown((s) => (s === leadTaken ? null : s)), TAKEN_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [leadTaken]);
  const takeLeadNow = () => {
    haptic.confirm();
    setTakeAsk(false);
    live?.takeLead?.();
  };
  // The stage manager's Play on standby (Codex audit 12-17, 03 #1): sound to the mixer moves the
  // band, so it takes the lead; asked first while someone leads, then the song plays.
  const regiaLeadAsk = regia?.leadAsk ?? null;
  const regiaAsks = regiaLeadAsk !== null && !!live?.canTakeLead && !!live.takeLead;
  const regiaAsksNobody = regiaAsks && !live?.leaderHere;
  // Nobody leads: nobody to ask about, the lead is taken at once (once per Play).
  const takeLeadRef = useRef(live?.takeLead);
  takeLeadRef.current = live?.takeLead;
  useEffect(() => {
    if (regiaAsksNobody) takeLeadRef.current?.();
  }, [regiaAsksNobody]);
  const cancelTake = () => {
    setTakeAsk(false);
    regia?.cancelLeadAsk();
  };
  const playheadHere = !!live?.playhead?.state?.on && live.playhead.state.songId === currentSong?.id;
  const songEnded = useSyncExternalStore(follow.store.subscribe, () => follow.store.get()?.status.kind === 'end', () => false);
  // The last song is over and nothing of it still sounds: nothing to stop, only Live to leave.
  const sounding = !!regia?.nowPlaying?.state.playing && regia.nowPlaying.state.songId === currentSong?.id;
  const setFinished = songEnded && !sounding && !setlistLine(songs, Math.max(0, current), live?.skipped)?.next;
  // (The last song has ended: its playhead is still on, and nothing runs. Leaving puts it off on every phone, as ever.)
  const runsForBand =
    !!live?.isLeader && ((clickRunning && !!click?.mine) || (countUi.counting && countUi.mine) || (!!live.playhead?.mine && !!live.playhead.state?.on && !setFinished));
  // This device plays the band's audio to the mixer (the stage manager, 12-20 feedback case 241):
  // leaving Live stops it mid-song. Exit, Back, Android Back and the tab bar (Home, Calendar,
  // Chat on an open Duo or a tablet, case 243) ask first, and the same way when only the
  // band's click, count-in or Play runs.
  const audioToMixer = !!regia?.on && regia.status === 'playing';
  const [audioAsk, setAudioAsk] = useState(false);
  // Live opens: a song that was playing in the app stops, with nothing to resume.
  useEffect(() => stopMusicForGood(), []);
  // One started beside Live since then stops as the band's song starts, also with no count to stop it.
  const startedSong = live?.v2 && live.playhead?.state?.on ? live.playhead.state.songId : null;
  useEffect(() => {
    if (startedSong) stopMusicForGood();
  }, [startedSong]);
  // The move held by the question (a tab, a notification), or null: only closing Live.
  const navLeave = useRef<{ proceed: () => void; cancel: () => void } | null>(null);
  const askLeave = (nav: { proceed: () => void; cancel: () => void } | null) => {
    navLeave.current?.cancel();
    navLeave.current = nav;
    if (audioToMixer) setAudioAsk(true);
    else setLeaveAsk(true);
  };
  useUnsavedGuard(runsForBand || audioToMixer, (proceed, cancel) => askLeave({ proceed, cancel }));
  // A notification asks also with nothing running (12-21), once: not again when the question above let it go.
  const leaving = useRef(false);
  const present = useIsPresent();
  useEffect(() => {
    if (present) leaving.current = false;
  }, [present]);
  useLiveAsk((proceed, stay) => {
    // Locked: nothing leaves Live until the device's own unlock.
    if (present && !leaving.current && lockGate(() => askToLeaveLive(proceed, stay))) return;
    if (leaving.current || !present) proceed();
    else askLeave({ proceed, cancel: stay });
  });
  const stayInLive = () => {
    const nav = navLeave.current;
    navLeave.current = null;
    setAudioAsk(false);
    setLeaveAsk(false);
    nav?.cancel();
  };
  /** Every way out of Live comes through here or the two below: locked, it waits for the unlock. */
  const locked = () => lockGate(() => requestCloseRef.current());
  const leaveLive = () => {
    if (locked()) return stayInLive();
    const nav = navLeave.current;
    navLeave.current = null;
    setAudioAsk(false);
    setLeaveAsk(false);
    leaving.current = true;
    onClose();
    nav?.proceed();
  };
  const stopAndExit = () => {
    // Before the music is stopped: the lock never stops it.
    if (locked()) return stayInLive();
    void regia?.stop();
    leaveLive();
  };
  const requestClose = () => {
    if (locked()) return;
    if (runsForBand || audioToMixer) askLeave(null);
    else onClose();
  };
  const requestCloseRef = useRef(requestClose);
  requestCloseRef.current = requestClose;
  const sectionRef = useRef<HTMLElement | null>(null);
  /** The upright half in Laptop pose: the song's own box there, that scrolls by itself. */
  const uprightHalf = useRef<HTMLElement | null>(null);
  // Drawn a moment after the pose (FoldSplit finds its place first): who listens on it waits for it.
  const [uprightThere, setUprightThere] = useState(false);
  const uprightRef = useCallback((el: HTMLDivElement | null) => {
    uprightHalf.current = el?.closest<HTMLElement>('.bw-fold-display') ?? null;
    setUprightThere(!!el);
  }, []);
  useLayoutEffect(() => {
    lyricsRef.current?.scrollTo?.({ top: 0 });
    sectionRef.current?.scrollTo?.({ top: 0 });
    // Laptop pose: the song is on the upright half, which scrolls by itself.
    uprightHalf.current?.scrollTo?.({ top: 0 });
    const at = readAt.current;
    if (showLyrics) readAt.current = null;
    if (showLyrics && at?.song === `${lyricsRow}|${lyricsSong?.title}|${shownView}`) {
      if (lyricsRef.current) lyricsRef.current.scrollTop = at.body;
      if (sectionRef.current) sectionRef.current.scrollTop = at.column;
    }
    // During a count-in the first line goes clear of the strip again, before anything is drawn (useCountInRoom).
    countInAgain();
  }, [lyricsRow, lyricsSong?.title, showLyrics, shownView]);

  // Keep the current song in view when it changes (also when the leader
  // moves), and after the layout changes (full screen, turning the device,
  // back to the setlist tab), which leaves the list at its old scroll.
  const [layoutTick, setLayoutTick] = useState(0);
  useEffect(() => {
    const bump = () => setLayoutTick((n) => n + 1);
    window.addEventListener('resize', bump);
    window.addEventListener('bwlayout', bump);
    return () => {
      window.removeEventListener('resize', bump);
      window.removeEventListener('bwlayout', bump);
    };
  }, []);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const row = listRef.current?.querySelector('[aria-current="true"]');
      const page = listRef.current?.closest('[data-setlist-scroll]');
      if (!row || !page || getComputedStyle(page).overflowY !== 'auto') return row?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
      // Large text, one page with its head: the song on and the ones after it have the whole height. At the first one the page starts from its head, with Exit.
      if (current > 0) row.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
      else page.scrollTo?.({ top: 0, behavior: 'smooth' });
    });
    return () => cancelAnimationFrame(id);
  }, [current, layoutTick, view]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Android Back and Escape leave Stage mode first, not the gig beneath.
  // An Escape that just left the browser's full screen leaves only that.
  const fsLeftAt = useRef(0);
  useSystemBack(true, () => {
    if (Date.now() - fsLeftAt.current < 600) return true;
    requestClose();
  });
  // The setlist opened over a song goes back to the song, not out of Live.
  useSystemBack(v2Ready && viewPicked.current && !showLyrics, () => setView('song'));
  // …and the rehearsal summary on top of it first.
  useSystemBack(summaryOpen, closeSummary);

  // Steps in order on the gig day; an end after midnight lands on the next day.
  const member = !!live && !live.isLeader && !live.canTakeLead;
  const shownSteps = useMemo(() => stageStepsFor(steps, member), [steps, member]);
  const stepDates = useMemo(() => timelineDates(date, shownSteps.map((s) => s.time)), [date, shownSteps]);

  const nextIndex = useMemo(
    () => stepDates.findIndex((at) => (at ? at.getTime() > now.getTime() : false)),
    [stepDates, now],
  );

  const isDone = (i: number) => {
    const at = stepDates[i];
    return at ? at.getTime() <= now.getTime() : false;
  };

  const handleClose = () => {
    haptic.tap();
    requestClose();
  };
  const handleCloseRef = useRef(handleClose);
  handleCloseRef.current = handleClose;
  useEffect(() => {
    if (!exitRef) return;
    exitRef.current = () => handleCloseRef.current();
    return () => {
      exitRef.current = null;
    };
  }, [exitRef]);

  // Black canvas: light system icons, and the iPhone Duo rail in dark glass.
  useEffect(() => setStatusBarTone('dark'), []);
  useRailTone('dark');

  // Full screen (src/lib/stageChrome.ts), on every device: the app's chrome
  // (the iPhone Duo rail, the list pane on two-pane layouts, the nav) and the
  // system bars go, the header shrinks to one line, the screen stays on.
  // Remembered per device; system Back or the button leaves it.
  const { twoPane } = useRailLayout();
  const [full, setFull] = useStageBarHidden();
  // The full-screen layout: the person's choice, and always the live v2 screen (it owns the
  // screen: both panes, no rail). `full` alone keeps the toggle, the system bars and Back.
  const layoutFull = full || !!live?.v2;
  // Song only: the song clean and full screen (StageSongOnly; the Laptop
  // pose shows it on the floor wedge). Full screen while it is on.
  const [songOnlyOn, setSongOnly] = useStageSongOnly();
  const laptop = useLaptopPose();
  // Live v2 has no Song only layer (its Full screen keeps the live screen).
  const songOnly = songOnlyOn && showLyrics && !!lyricsSong && !live?.v2;
  // The offline bar pushes the page down: in Live it neither comes nor goes, and where it isn't the top line says it.
  useShowsStageSong(`${lyricsRow ?? ''}|${showLyrics}|${songOnly}`);
  const saysOffline = !useOnlineToSay(!appOffline);
  const barUp = useHeldInLive(saysOffline);
  const packTag = useHeldForSong(!!offlineFrom && !appOffline);
  // Live v2 (plan part D): with a song open, the strip, the transport and one Options sheet.
  const v2Song = !!live?.v2 && showLyrics && !!lyricsSong;
  // The Duo folded like a laptop: the song is on the upright half, over the page.
  const laptopSong = v2Song && laptop && !regiaFull && !summaryOpen;
  // Live v2 owns the screen: no rail, pill or nav over it (src/lib/stageChrome.ts).
  useLiveOwnsScreen(!!live?.v2);
  // Live v2: this song's backing track is playing (on this phone as the Regia, or on the Regia's device).
  const trackOn =
    !!currentSong?.id &&
    ((!!regia?.on && regia.status === 'playing' && regia.loadedId === currentSong.id) || (!!regia?.nowPlaying?.state.playing && regia.nowPlaying.state.songId === currentSong.id));
  // Live v2: the old header (with its Offline tag) is gone; the strip / title row say it. Where the songs
  // come from only while the app's bar isn't up (it says it, C-13); never "Leading" with no signal.
  // First of all, that the leader's moves don't arrive: the song would stay on screen while the band goes on.
  const bandCut = !!live && !(live.connected && !appOffline);
  /** Nothing of the leader reaches this phone: said once, the same, on top and in the bar (2-E E1). */
  const cutOff = bandCut && !live.isLeader && !bleLinked(live.bluetooth);
  // Nobody leads: not for a phone with no signal to say, unless its Bluetooth is looking and finds no one.
  const nobodyLeads = !!live && !live.leaderHere && live.leadOpen !== false && !(cutOff && live.bluetooth !== 'searching');
  /** Just back in front, and the phone not sure yet: nothing says "no signal" until it is, as the app's bar. */
  const unsure = appOffline && !saysOffline;
  const v2Offline = !live?.v2 || unsure
    ? null
    : cutOff && live.followMode !== 'own'
      ? t('Offline · alone')
      : offlineFrom && !barUp
        ? t('Offline · {time}', { time: shortSaved(offlineFrom, t) })
        : !bandCut
          ? null
          : (live.bluetooth === 'leading' && live.bluetoothFollowers !== 0) || bleLinked(live.bluetooth)
            ? t('Offline · Bluetooth')
            : t('Offline');
  const countHint = (i: number) => {
    if (byBand) return undefined;
    const song = songs[i] && toCountIn(songs[i]);
    return song?.bpm ? t('Count-in · {bpm} BPM', { bpm: saidBpm(firstBarBpm(song, { marks: true }) ?? song.bpm, song.bpm) }) : undefined;
  };
  const trackPart = useTrackPart(lyricsSong?.trackPlan, follow.ctx?.timeline, live?.playhead?.state, live?.playhead?.offset ?? 0);
  const trackPartRoom = useTrackPartRoom(lyricsSong?.trackPlan, follow.ctx?.timeline);
  // Live v2: the key on my screen (mine if I moved it, and it says so) and the tempo; who leads, how Play starts it.
  const { facts: songFacts, shownKey: v2Key, printedKey } = useSongFacts(lyricsSong, keyHere, myShift, live?.v2 && countUi.available ? countHint(Math.max(0, current)) : undefined, trackPart, trackPartRoom);
  // Live v2: the first chord, under the count (the start cue's, else the song's; transposed for me).
  const countSong = live?.countIn?.state?.on ? songs.find((s) => !!s.id && s.id === live.countIn!.state!.songId) : undefined;
  // Resume (rehearsals): the chord of the bar it comes back on.
  const headNow = live?.playhead?.state;
  const resumeBar = countStartBar(headNow, live?.countIn?.state);
  const [countMyKey] = useSongTranspose(countSong?.songId);
  const countCue = live?.v2 && countSong && resumeBar === 0 ? playedCue(countSong, countMyKey)?.first : undefined;
  const countBar = live?.v2 && countSong && countSong === lyricsSong && resumeBar != null ? firstChordOf(follow.ctx?.timeline, resumeBar) : undefined;
  const countFirst = countCue ? chordLabel(countCue) : countBar ? chordLabel(transposeChord(countBar, semitones, prefersFlats(lyricsKey, semitones))) : null;
  // The count starts while the setlist is up here: the song opens, its first line lit, there is
  // about a bar to find it (owner 12-22). Once per count: back to the setlist by hand stays. Not for
  // whoever is on their own, nor the stage manager running the songs from the list.
  const countState = live?.countIn?.state;
  // (Somebody in the band counts: no count to open it, the song has just started.)
  const head = live?.playhead?.state;
  const justOn = !!head?.on && head.bar === 0 && !countState?.on && head.songId === currentSong?.id && Math.abs(wallNow() + (live?.playhead?.offset ?? 0) - head.startAt) < 3000;
  const startOf = countUi.counting ? countState?.seq : justOn ? head!.seq : undefined;
  const withBand = !!live && (live.isLeader || (live.followMode ? live.followMode === 'following' : live.following));
  const opensSong = startOf != null && withBand && !regiaOn && hasSomethingToRead(currentSong) && (justOn || countSong === currentSong);
  const openedFor = useRef<number | null>(null);
  useEffect(() => {
    if (!opensSong || startOf == null || openedFor.current === startOf) return;
    openedFor.current = startOf;
    if (view === 'song') return;
    if (songOpen === undefined) setOwnView('song');
    else songOpenChange.current?.(true);
  }, [opensSong, startOf, view, songOpen]);
  // Rehearsals (owner, 12-22): Pause, then Resume from the start of that bar. A gig only stops.
  const canPause = rehearsal && !!live?.v2 && live.isLeader && countUi.available && follow.available && !!follow.ctx;
  // The songs whose playhead this phone followed to the end: what it can say was played (2-E E3). Right after a change of
  // song `songEnded` is still the last one's, the store is not.
  const [playedOut, setPlayedOut] = useState<ReadonlySet<string>>(new Set());
  const endedId = songEnded && playheadHere ? currentSong?.id : undefined;
  useEffect(() => {
    if (endedId && follow.store.get()?.status.kind === 'end') setPlayedOut((was) => (was.has(endedId) ? was : new Set(was).add(endedId)));
  }, [endedId, follow.store]);
  const pausedAt = follow.paused && follow.ctx && live?.playhead?.state ? placeText(follow.ctx.timeline, live.playhead.state.bar, t) : undefined;
  const pausedHead = follow.paused ? live?.playhead?.state : null;
  // Paused: the stage manager's time stays where the file comes back in, wherever it is shown, whoever leads.
  const pausedFile = pausedHead && follow.ctx ? pausedFileMs(pausedHead, follow.ctx.timeline, songs.find((s) => s.id === pausedHead.songId)?.firstDownbeatMs) : undefined;
  const regiaTimed = regia && pausedFile != null && regia.loadedId === pausedHead?.songId && regia.status !== 'playing' ? { ...regia, positionMs: pausedFile } : regia;
  // …and on the other phones, where it reads what the stage manager's device last sent.
  const file = regia?.nowPlaying;
  const fileTimed = file && pausedFile != null && !file.state.playing && file.state.songId === pausedHead?.songId ? { ...file, state: { ...file.state, positionMs: pausedFile } } : file;
  // One button under the thumb: the second of two quick taps does nothing.
  const flippedAt = useRef(-Infinity);
  const tooQuick = () => {
    const now = performance.now();
    if (canPause && now - flippedAt.current < DOUBLE_TAP_MS) return true;
    flippedAt.current = now;
    return false;
  };
  const flip = (fn: () => void) => () => {
    if (!tooQuick()) fn();
  };
  const pauseSong = flip(follow.pause);
  const resumeSong = flip(() => follow.ctx && countUi.resume(follow.ctx.timeline));
  const playSong = flip(countUi.start);
  // In Resume's count-in: back to paused, in the same place (countUi.stop).
  const stopSong = flip(() => {
    regia?.dropKept?.();
    if (countUi.counting) countUi.stop();
    if (!countUi.counting || !canPause) follow.stop();
  });
  // The setlist has the same Pause and Resume, at a gig the same Stop (Play there would start the song from bar 1).
  const bandButton =
    canPause && !countUi.counting && (follow.paused || (playheadHere && !songEnded)) ? (
      <CountInButton counting={false} band={follow.paused ? 'resume' : 'pause'} place={pausedAt} onPress={follow.paused ? resumeSong : pauseSong} />
    ) : live?.v2 && live.isLeader && !countUi.counting && playheadHere && !songEnded ? (
      <HoldButton label={t('Stop')} hint={t('Hold to stop')} tells onHold={stopSong} className="min-h-14 min-w-16 px-3 rounded-[20px] flex flex-col items-center justify-center leading-none bg-white/10 text-white">
        <Square className="w-5 h-5" aria-hidden />
        <span className="bw-label-xs mt-1">{t('Stop')}</span>
      </HoldButton>
    ) : null;
  // The rehearsal is over: so is the pause.
  const sessionOver = session?.status === 'ended';
  const forgetPause = useRef(() => {});
  forgetPause.current = () => {
    const head = live?.playhead?.state;
    if (live?.isLeader && head?.paused) live.playhead!.set(stopPlayhead(head));
  };
  useEffect(() => {
    if (sessionOver) forgetPause.current();
  }, [sessionOver]);
  // The set under way (the show time passed, or the band past the first song): the header
  // shrinks to one line, "Live · Fri · Show 9:00 PM", and the setlist gets the room (W-13).
  const showStep = shownSteps.findIndex((s) => s.kind === 'show');
  const setUnderWay = shownSteps.length > 0 && (current > 0 || (showStep >= 0 && isDone(showStep)));
  // The show is under way: a song plays, or is counted in.
  const showOn = setUnderWay || regiaPlaying || countUi.counting || playheadHere || (!!session && session.status !== 'idle');
  useEffect(quietUsed, [showOn, regiaPlaying, countUi.counting, playheadHere, live?.playhead?.state?.seq]);
  const smallCard = useSmallCard();
  // Rehearsals: the file and the band pause and resume together, never the file alone.
  const regiaBand = canPause && follow.paused ? { paused: true, press: resumeSong } : canPause && playheadHere && !countUi.counting && !songEnded ? { press: pauseSong } : undefined;
  useRegiaMediaKeys(regia, regiaBand);
  const regiaBar =
    regia && live && songs.length > 0 ? (
      <RegiaBar
        regia={regiaTimed ?? regia}
        songs={songs}
        currentIndex={Math.max(0, current)}
        onFullScreen={regia.on ? () => setRegiaFullPref(true) : undefined}
        started={showOn}
        quiet
        accent={accentColor}
        // A phone or the closed Duo on its side: the column scrolls, so the card keeps its whole
        // height above the song instead of shrinking to a strip (release gate 2, D7).
        className={cn('mb-2 [@media(max-height:520px)]:mb-1', showLyrics && '[@media(max-height:520px)_and_(min-width:600px)]:shrink-0')}
      />
    ) : null;
  // Becoming the stage manager is a setting (the first row of Options) until this device plays or lost the role:
  // the first song sits near the top (2.0; with a song open live v2 had it there already).
  const regiaInOptions = !!regia && !regia.on && regia.lostTo === null;
  /** The stage manager's rows, first in both Options: off, the way in; on, its screen and the rarer things. */
  const regiaRows = regiaInOptions ? regiaBar : regiaOn && live && songs.length > 0 ? (
    <RegiaOptionsEntry
      regia={regia!}
      onFullScreen={() => {
        setOptionsOpen(false);
        setRegiaFullPref(true);
      }}
      onAddSong={live.canReorder && bandId ? () => {
        setOptionsOpen(false);
        askExtra();
      } : undefined}
      onPlayNow={live.v2 && currentSong?.audio && !rowFailure(regia!, currentSong) && regia!.status !== 'playing' && regia!.status !== 'loading' ? () => {
        setOptionsOpen(false);
        void regia!.play(Math.max(0, current), true);
      } : undefined}
    />
  ) : null;
  // Live v2 in Laptop pose: the song and the deck cover Stage mode, so the card goes on the deck
  // (the flat half, clear of the hinge) instead of under them (release gate 2, D6).
  // "Start rehearsal" with Mark and Notes beside it (its admins, until it starts).
  const startBeside = !!notes && !!session && session.status === 'idle' && session.canControl;
  const regiaInDeck = v2Song && laptop && !!live && !regiaFull && !!regiaBar && !regiaInOptions;
  const [optionsOpen, setOptionsOpen] = useState(false);
  /** The song whose warning mark was tapped: why it can't play here. */
  const [why, setWhy] = useState<ReturnType<typeof rowFailure>>(null);
  // "Play audio here" in Options opens the Regia's full screen: the sheet closes, not left under it (gate 12-03).
  useEffect(() => {
    if (regiaFull) setOptionsOpen(false);
  }, [regiaFull]);
  // The setlist's own Options (and the song's, without live v2).
  const hasOptions = !v2Song && !!live && songs.length > 0;
  const openStageOptions = () => {
    haptic.tap();
    setOptionsOpen(true);
  };
  const [savedBig, setSavedBig] = useBigChords();
  const bigChords = wordsOnce.words ? false : savedBig;
  const setBigChords = (v: boolean) => {
    wordsOnce.end();
    setSavedBig(v);
  };
  // (A follower's own beat light plays nothing for the band: it holds nothing.)
  const bandClick = clickRunning && !(!!live && !live.isLeader && !!click?.mine);
  // Over by its own line, with nothing of it still sounding: the bar says so, Play starts it from the top.
  const songOver = songEnded && playheadHere && !sounding && !trackOn && !bandClick && !countUi.counting && !(!!regia?.on && regia.status === 'playing');
  const transport = transportState({
    live: !!live,
    isLeader: !!live?.isLeader,
    followMode: live?.followMode,
    following: !!live?.following,
    peekUntil: live?.peekUntil,
    counting: countUi.counting,
    playing: playheadHere,
    canPlay: countUi.available,
    canPause,
    paused: follow.paused,
    ended: songEnded,
    finished: setFinished,
    over: songOver,
    leaderHere: live?.leaderHere,
    cut: cutOff && !unsure,
    leadOpen: nobodyLeads && !!live?.leadOpen && !!live.takeLead,
  });
  // No leader on the channel or linked: the strip says "On your own", not "Following" (12-14).
  // Nor "Looking" for a step made with no signal: nothing takes it back until there is one (X1).
  const v2Mode = (live?.followMode === 'following' && followsNow({ leads: live.isLeader, leaderHere: live.leaderHere }) === 'waiting') || (live?.followMode === 'peeking' && !live.peekUntil) ? 'own' : live?.followMode;
  /** A finger never moves the whole band in the middle of a song (owner, 12-26): Prev, Next, a pedal and the setlist do. */
  const songPlays = countUi.counting || trackOn || ((playheadHere || bandClick) && !songEnded && !follow.paused);
  // Locked, with the repertoire or "BandWith is locked" over Live: the band counting in or pressing Play brings Live
  // back (not another song alone). The repertoire is told what is on, and whether it plays.
  const bandMoves = countUi.counting || songPlays || regiaPlaying;
  const onNow = (bandMoves ? songs.find((s) => s.id === live?.playhead?.state?.songId)?.songId : undefined) ?? songs[current]?.songId ?? null;
  useEffect(() => bandNow(bandMoves, onNow), [bandMoves, onNow]);
  const swiped = (d: 1 | -1) => (live?.isLeader && songPlays ? undefined : swipeStep(d));
  const stepHint = useStepHint(songPlays);
  useSwipeNav(lyricsRef, !!live?.v2 && showLyrics && !regiaFull, swiped);
  // The Duo folded like a laptop: the same finger on the half the song is on.
  useSwipeNav(uprightHalf, !!laptopSong && !!live && uprightThere, swiped);
  // Never the chords of a line over the fold with its words under it.
  useWholeLines(uprightHalf, !!laptopSong && uprightThere, `${lyricsRow}|${lyricsSong?.title}|${shownView}|${lyricsSize.size}|${semitones}`, true);
  useKeepReading(!!laptopSong, `${lyricsRow}|${lyricsSong?.title}|${shownView}`, showLyrics && !songPlays, () => {
    if (laptopSong) return uprightHalf.current;
    const body = lyricsRef.current;
    return body && body.scrollHeight > body.clientHeight + 1 ? body : sectionRef.current;
  });
  // From Get ready to the first bar nothing moves, on this screen and on the ones over it.
  usePedalsRest(countUi.counting);
  // Song only has its own pedals.
  // Live v2 (S3): the leader's pedal while the band plays the song steps its sections.
  usePedals(!!live?.v2 && !songOnly && !regiaFull, (d) => {
    if (follow.stepSection(d)) return;
    // While the song runs, whoever moves the band holds the pedal for another song, like the finger on Next.
    if (!(live?.isLeader && songPlays)) return swipeStep(d);
    stepHint.tell();
    return () => swipeStep(d);
  });
  useStageFullScreen(full || songOnly || regiaFull);
  // Leaving Stage mode leaves Song only: it always opens with everything shown.
  useEffect(() => () => setStageSongOnly(false), []);
  // Full screen moves the list into another column: bring the current song back into view.
  useEffect(() => setLayoutTick((n) => n + 1), [layoutFull]);
  const exitFull = () => {
    setFull(false);
    void exitBrowserFullScreen();
  };
  // Full screen with songs to read is Song only (11-20, the band's ask): only
  // the song, nothing above it. The chrome-less setlist stays for setlists
  // with no lyrics or charts; an older choice of it gives way to Song only.
  // (Live v2 keeps its own screen in full screen: no Song only.)
  const v2On = !!live?.v2;
  useEffect(() => {
    if (full && hasSong && !v2On) setFull(false);
  }, [full, hasSong, setFull, v2On]);
  const toggleFull = () => {
    if (full) {
      haptic.tap();
      exitFull();
      return;
    }
    if (hasSong) {
      openSongOnly();
      return;
    }
    haptic.tap();
    setFull(true);
    // The browser's own full screen needs this tap (web build, iPad Safari).
    void requestBrowserFullScreen();
  };
  // Live v2: Full screen keeps the live screen (strip / rail / deck) and only takes the whole
  // screen; the old Song only layer has its own controls and is not part of v2.
  const toggleFullV2 = () => {
    haptic.tap();
    if (full) {
      exitFull();
      return;
    }
    setFull(true);
    void requestBrowserFullScreen();
  };
  // Escape or the browser's UI left the browser's full screen: follow it (Song only too).
  useBrowserFullScreenExit(full || songOnlyOn, () => {
    fsLeftAt.current = Date.now();
    setFull(false);
    leaveSongOnly();
  });
  // System Back (Android Back, Escape, the web's Back) leaves full screen before Stage mode.
  useSystemBack(full, exitFull);
  // Song only opened from the setlist goes back to the setlist.
  const songOnlyFrom = useRef<StageView | null>(null);
  const leaveSongOnly = () => {
    setSongOnly(false);
    if (songOnlyFrom.current && songOnlyFrom.current !== view) setView(songOnlyFrom.current);
    songOnlyFrom.current = null;
  };
  const openSongOnly = () => {
    haptic.tap();
    songOnlyFrom.current = view;
    if (view !== 'song') setView('song');
    setSongOnly(true);
    // The browser's own full screen needs this tap (web build, iPad Safari).
    void requestBrowserFullScreen();
  };
  const showAll = () => {
    leaveSongOnly();
    if (!full) void exitBrowserFullScreen();
  };
  // …and Song only before full screen.
  useSystemBack(songOnlyOn, showAll);
  // Closing Stage mode leaves the browser's full screen; the choice stays for next time.
  useEffect(() => () => void exitBrowserFullScreen(), []);
  const fullLabel = full ? t('Exit full screen') : t('Full screen');
  const fullIcon = full ? <Minimize /> : <Maximize />;
  const exitLabel = rehearsal ? t('Exit rehearsal') : t('Exit Live');

  // Full screen across two panes: times and steps on the leading pane, the
  // setlist / lyrics on the trailing one, split at the panes' edge (the fold
  // on the Duo) so nothing sits on the crease.
  const contentRef = useRef<HTMLDivElement | null>(null);
  const [split, setSplit] = useState<{ col: number; gap: number } | null>(null);
  useLayoutEffect(() => {
    if (!layoutFull || !twoPane) {
      setSplit(null);
      return;
    }
    const measure = () => {
      const el = contentRef.current;
      if (!el) return;
      const root = getComputedStyle(document.documentElement);
      const leading = parseFloat(root.getPropertyValue('--bw-pane-leading-w'));
      const trailingX = parseFloat(root.getPropertyValue('--bw-pane-trailing-x'));
      const box = el.getBoundingClientRect();
      const own = getComputedStyle(el);
      const left = box.left + (parseFloat(own.paddingLeft) || 0);
      const right = box.right - (parseFloat(own.paddingRight) || 0);
      const col = Math.round(leading - 16 - left);
      const gap = Math.round(trailingX - leading + 32);
      // Both columns need room for the step cards and song titles.
      const ok = Number.isFinite(col) && Number.isFinite(gap) && col >= 260 && right - left - col - gap >= 300;
      setSplit((prev) => (ok ? (prev?.col === col && prev.gap === gap ? prev : { col, gap }) : null));
    };
    // Also when it gets its real width a moment after opening: read once only, the Duo as a book kept the song across the fold.
    const stop = watchSize(contentRef.current, measure);
    window.addEventListener('resize', measure);
    window.addEventListener('bwlayout', measure);
    return () => {
      stop();
      window.removeEventListener('resize', measure);
      window.removeEventListener('bwlayout', measure);
    };
  }, [layoutFull, twoPane]);

  // Reading a song in one pane (phone, or the Duo's Book posture beside the
  // app): a one-line header so the lyrics get the room.
  // The Regia's player over the setlist on a short phone (the Duo closed, an iPhone SE): the
  // title on one line too, so three songs stay in view under it (release gate 12-03, D5).
  const shortScreen = useShortScreen();
  const regiaPlayer = regiaOn && shortScreen;
  const showTime = showStep >= 0 ? clockLabel(shownSteps[showStep].time).replace(/ /g, '\u00a0') : ''; // "9 PM" stays on one line.
  // 2.0: one line always, the screen belongs to the setlist; only the two-pane split has a column for a big title.
  // The Duo folded like a laptop, the setlist open: what is read (the gig, its times) on the upright half,
  // what is tapped (the songs, Play) on the flat one, so no row lies across the fold.
  const deckList = !!live?.v2 && laptop && !v2Song && !regiaFull;
  /** The setlist open in one pane: what large text lays out again (large-text.css). */
  const setlistPage = !showLyrics && !split && !deckList;
  /** On two pages (the Duo as a book), the head with Play on the first. */
  const setlistBeside = !showLyrics && !!split && !deckList;
  /** The stage manager's card on the page, unless it is in Options or on the laptop's deck. */
  const regiaCard = regiaBar && !regiaInOptions && !regiaInDeck ? regiaBar : null;
  const regiaUp = deckList && !!regiaCard;
  const bigHead = !!split || deckList;
  // With the card under them the times are one line, as on a phone.
  const bigTimes = bigHead && !regiaUp;
  const compactHead = !bigHead;
  const phone = usePhoneScreen();
  const sideways = useSideways();
  const leadingLabel = (phone || sideways) && skipOffered ? t('Leading') : t('Leading · the band follows you');
  // A phone or the closed Duo on its side: the Stage manager card scrolls with the song in one column,
  // and the follow scroll takes it off the top. Its head (Turn off, full screen, back to the card) then
  // pins atop the column, during playback and after Stop (release gate 3, D7-follow).
  const regiaPinnable = !!regia?.on && showLyrics && !split && !!regiaBar && !regiaInOptions && !regiaInDeck;
  const [regiaCardOut, setRegiaCardOut] = useState(false);
  useEffect(() => {
    const root = sectionRef.current;
    if (!regiaPinnable || !root) {
      setRegiaCardOut(false);
      return;
    }
    const measure = () => {
      const card = root.querySelector<HTMLElement>('[data-regia-card]');
      if (!card) return setRegiaCardOut(false);
      const top = root.getBoundingClientRect().top + (parseFloat(getComputedStyle(root).paddingTop) || 0);
      // Out once the column's edge starts to cut its buttons (py-3, 12 px under its top): between there and
      // the whole head row gone, Turn off was half away and the pinned one not up yet.
      setRegiaCardOut(card.getBoundingClientRect().top + 12 < top);
    };
    measure();
    root.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    return () => {
      root.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [regiaPinnable]);
  // Reading a song with room to the side (phone on its side, iPad, both Duo
  // panes): the setlist stays beside it, one tap to another song.
  // The layout's breakpoints read the window, but next to a list pane (iPad,
  // the open Duo when not full screen) Stage mode only has that pane: there
  // the side column would squeeze the lyrics to a few letters, so it keeps
  // the tabs, as on a phone.
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [inNarrowPane, setInNarrowPane] = useState(false);
  useLayoutEffect(() => {
    if (!twoPane || layoutFull) {
      setInNarrowPane(false);
      return;
    }
    const el = stageRef.current;
    if (!el) return;
    const measure = () => setInNarrowPane(el.getBoundingClientRect().width < 900);
    const stop = watchSize(el, measure);
    window.addEventListener('resize', measure);
    return () => {
      stop();
      window.removeEventListener('resize', measure);
    };
  }, [twoPane, layoutFull]);
  const liveSize = useLiveLayout(stageRef);
  // Live v2: liveLayout() decides (the Duo as a book is always the rail; Laptop keeps the strip for now).
  const v2Layout = !v2Song ? null : split ? 'rail' : liveSize.layout === 'deck' ? 'strip' : liveSize.layout;
  const v2Wide = v2Layout === 'rail' || v2Layout === 'topDeck';
  // The music column: beside the rail (30 %, or the left page / pane when split), else the whole screen.
  const musicWidth = split ? liveSize.width - split.col - split.gap : v2Layout === 'rail' ? liveSize.width * 0.7 - 32 : liveSize.width;
  const lyricCols = v2Layout ? lyricColumns(v2Layout, liveSize.width, musicWidth) : 1;
  const place = [venue, city && city !== venue ? city : ''].filter(Boolean).join(' · ') || null;
  // The stage manager's screen: any song in the view picked; the band's song with its
  // transpose, voice parts and Follow (Big chords while the band plays it).
  const renderRegiaSong = (song: StageSong, i: number, columns: 1 | 2) => {
    const content = song === lyricsSong ? lyricsContent : { lyrics: normalizeLyrics(song.lyrics), chart: song.chart, score: song.score ?? null, digital: song.digital, marks: song.bandMarks };
    const key = wordsKey(song, i);
    const body = (
      <SongBody
        song={content}
        view={wordsOnce.has(key) ? 'lyrics' : savedBig ? 'chords' : savedViewOf(song)}
        songId={song.songId}
        title={song.title}
        size={lyricsSize.size}
        muted="text-white/60"
        line="border-white/25"
        className={cn(wordsColumns(columns), 'pb-6')}
        chartClassName="w-full flex flex-col gap-5 pt-1 pb-6 text-white"
      />
    );
    // "Open the words" here opens this song's words, whichever one is playing.
    const songBody = <ScoreWordsContext.Provider value={live ? () => wordsOnce.open(key) : null}>{body}</ScoreWordsContext.Provider>;
    // Not the band's (cued on this screen alone): its chords in the key it is played in here too.
    // With the count's room above it as every song has: cueing, or sending it, moves no word.
    if (i !== Math.max(0, current) || song !== lyricsSong)
      return (
        <CountInRoomArea songId={song.id} running={false} light={false} accent={accentColor}>
          <InItsKey song={song}>{songBody}</InItsKey>
        </CountInRoomArea>
      );
    return (
      <TransposeProvider semitones={semitones} songKey={lyricsKey}>
        <VoiceAssignmentScope
          songId={lyricsSong?.songId}
          setlistSongId={rehearsal ? undefined : lyricsSong?.id}
          songTitle={lyricsSong?.title}
          lyrics={lyricsContent.lyrics}
          songParts={lyricsSong?.vocalParts}
          setlistParts={lyricsSong?.setlistVocalParts}
          live
        >
          <FollowArea follow={follow} accent={accentColor}>
            {live?.v2 && bigChords && follow.active ? <FollowChordReadout follow={follow} accent={accentColor} size="big" className="pt-6" /> : songBody}
          </FollowArea>
        </VoiceAssignmentScope>
      </TransposeProvider>
    );
  };
  const startOver = () => {
    // The whole band moves: with Undo, like any song change of the leader's.
    leaderTo(songs.findIndex((s) => !!s.id && !live?.skipped?.has(s.id)));
    live?.startOver?.();
  };
  const resumeLine =
    live?.resumed && live.startOver && currentSong ? <StageResumeLine title={currentSong.title} toLeader={live.leaderElsewhere} onStartOver={startOver} className="pb-2" /> : null;
  const v2Me = crew?.find((m) => !!currentUserId && m.userId === currentUserId);
  const showSide = showLyrics && songs.length > 1 && (!!split || !inNarrowPane) && !v2Layout;
  const sideRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!showSide) return;
    sideRef.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [current, showSide]);

  /** Holding a line at a rehearsal: a note for the band there, too. */
  const bandNoteOn = (song: StageSong | null | undefined) =>
    notes?.controls && song?.songId ? ({ section, line }: { section: string | null; line: string }) => noteSheets.newNote({ songId: song.songId!, songTitle: song.title, section, line }) : undefined;
  /** "Mark now, write later": the song on screen, at this second of the rehearsal. */
  const markNow = () => notes?.controls.mark({ songId: songs[current]?.songId ?? null, songTitle: songs[current]?.title ?? null, markedAtS: notes.elapsed() });
  // The Regia's file, as heard on this device's screen (the Regia's own device has its card).
  const track = regia?.nowPlaying;
  const trackOffset = live?.v2 && track?.state.clock && track.state.clock === live.playhead?.state?.from ? live.playhead.offset : null;
  const regiaSync: RegiaSync | undefined = live?.v2
    ? {
        // Live's Play for the song shown (release gate 12-03, D3): everyone moves
        // to it, the count-in and the shared playhead start, the file plays on it.
        play: (i) => {
          // (This gig's order, as the button's "Count-in · 120 BPM" reads it.)
          const song = songs[i] && toCountIn(songs[i]);
          if (!song?.id || !countUi.canStartFor(song)) return false;
          if (tooQuick()) return true;
          if (i !== current) live.select(i);
          countUi.startFor(song);
          return true;
        },
        stop: live.isLeader ? stopSong : undefined,
        counting: countUi.counting,
        byBand,
        onTheOne,
        // Rehearsals: Pause and Resume, as in Live.
        pause: canPause && !countUi.counting && !songEnded ? pauseSong : undefined,
        paused: canPause && follow.paused && live.playhead?.state?.songId ? { songId: live.playhead.state.songId, place: pausedAt ?? '', resume: resumeSong } : undefined,
        bandPaused: follow.paused && !live.isLeader,
        // Both over, the song and its file: nothing to stop, the bar goes on with the next one.
        songId: live.playhead?.state?.on && !(songEnded && regia?.status === 'ended') ? live.playhead.state.songId ?? null : null,
      }
    : undefined;
  // The lead taken for a Play that waited for it: started as any other, counted in for everyone (useStageRegia).
  const startWith = regia?.startWith;
  const startNow = regiaSync?.play;
  const countedByBand = regia?.byBand;
  useLayoutEffect(() => {
    if (countedByBand) countedByBand.current = byBand;
    if (!startWith) return;
    startWith.current = startNow ?? null;
    return () => {
      startWith.current = null;
    };
  });
  // Away from the band (peeking, on their own) the bar says how to come back, as for anyone; Stop stays in reach.
  const regiaRuns = regiaOn && !!live && (live.isLeader || ['following', 'alone', 'cut', 'take'].includes(transport.kind) || !!regia!.silenced);
  const followRow =
    regiaOn && live && !live.isLeader && ['following', 'follow', 'back'].includes(transport.kind) ? (
      <RegiaFollowRow
        on={transport.kind === 'following'}
        leaderName={live.leaderName}
        onChange={live.setFollowing}
        accent={accentColor}
      />
    ) : null;
  // Something plays, and this phone can end it: the Stop beside the main button, and the one to tap in Options.
  const songOn = countUi.counting || (!!live?.playhead?.state?.on && !setFinished);
  const stopRow =
    regiaOn && canStop(regia!, regiaSync, false) ? { forAll: stopsAll(regiaSync), press: () => stopAll(regia!, regiaSync) }
    : live?.v2 && live.isLeader && songOn ? { forAll: true, press: stopSong } : null;
  const optionsTop = stopRow || (followRow && regiaRuns) || regiaRows ? (
    <>
      {stopRow && (
        <StopRow
          forAll={stopRow.forAll}
          press={() => {
            setOptionsOpen(false);
            stopRow.press();
          }}
        />
      )}
      {regiaRows}
      {regiaRuns && followRow}
    </>
  ) : null;
  // A member's beat light, within reach: the same one as Options', for a song with a tempo.
  const memberBeat =
    member && click && (currentSong?.bpm || clickRunning) ? (
      <StageClickButton bar bpm={currentSong?.bpm} running={clickRunning} following={clickRunning && !click.mine} hidden={clickHidden} onPress={pressClick} accent={accentColor} />
    ) : undefined;
  // Live v2: A's labelled transport (the strip, the rail and the Laptop deck).
  const renderV2Transport = (p: { onOptions?: () => void; style?: React.CSSProperties; className?: string }) => {
    // Beside the stage manager's card there may be no room for it: there the bar says it.
    const saysEnd = !!p.onOptions && follow.active && !regiaInDeck;
    // Under the stage manager's own screen: its bar is the one.
    return regiaFull ? null : live && regiaRuns ? (
      // This device plays the band's audio: its Play is the only one on screen (Dec 27, two at once).
      <RegiaTransport
        reach={reach}
        regia={regia!}
        songs={songs}
        index={Math.max(0, current)}
        sync={regiaSync}
        canPrev={current > 0}
        canNext={canNext}
        onPrev={() => stepSong(-1)}
        onNext={() => stepSong(1)}
        held={songPlays}
        told={stepHint.told}
        over={songOver}
        saysEnd={saysEnd}
        onOptions={p.onOptions}
        style={p.style}
        accent={accentColor}
        className={p.className}
      />
    ) : live ? (
      <StageV2Transport
        state={transport}
        canPrev={current > 0}
        canNext={canNext}
        onPrev={() => stepSong(-1)}
        onNext={() => stepSong(1)}
        held={songPlays}
        told={stepHint.told}
        at={Math.max(0, current)}
        onPlay={playSong}
        onPause={pauseSong}
        onResume={resumeSong}
        place={pausedAt}
        byBand={byBand}
        onTheOne={onTheOne ? t('Press on the one') : undefined}
        // As on the stage manager's screen: Stop always in the same place, held.
        beside={live.isLeader ? <StopButton counting={countUi.counting} over={songOver} off={!songOn} onStop={stopSong} main={transport.kind === 'going'} /> : regiaOn ? <RegiaStop regia={regia!} sync={regiaSync} /> : memberBeat}
        play={live.isLeader ? { again: songOver, label: songOver ? t('From the top') : t('Play', { context: 'live' }), spoken: byBand ? t('Play: the song starts at once') : t('Play: count in the band, then the song starts') } : undefined}
        // Beside the song (the setlist, the deck) it is said already.
        playHint={songOver && live.isLeader && !saysEnd ? t('End of the song') : undefined}
        onFollow={() => live.setFollowing(true)}
        onStayOwn={() => live.setFollowing(false)}
        onTake={takeLeadNow}
        hint={
          track && track.state.songId === currentSong?.id ? <TrackHint nowPlaying={fileTimed ?? track} clockOffset={trackOffset} /> : follow.paused && !live.isLeader ? t('Paused') : songOver && !live.isLeader && !saysEnd ? t('End of the song') : trackOn ? t('Track + band') : undefined
        }
        leaderName={live.leaderName}
        onOptions={p.onOptions}
        style={p.style}
        accent={accentColor}
        className={p.className}
      />
    ) : null;
  };

  // The setlist's rows say the same on every screen of the stage: "Up next", how the recording is doing here, how long it is.
  const heads = liveHeads(songs, t);
  const upNext = live?.v2 ? setlistLine(songs, Math.max(0, current), live.skipped)?.next?.index ?? -1 : -1;
  const songSays = (song: StageSong, i: number) => [i === upNext && t('Up next'), regiaOn && rowSays(regia!, song, t)].filter(Boolean).join(' · ') || null;
  /** Mid-song, the second tap of a double one never moves the band again, as on the stage manager's screen. */
  const noStray = useNoStrayTaps([songPlays, songs[current]?.id].join());
  const liveRows: Pick<SetlistRowsProps, 'says' | 'length' | 'guard'> = { guard: live?.isLeader ? noStray : undefined, says: (song, i) => songSays(song as StageSong, i), length: (song) => (song as StageSong).duration ?? null };

  // Where the bar at the bottom of the setlist goes, in every layout.
  // No room for Previous, the two buttons between and Next in one line (the closed Duo on its side): Previous and
  // Next go under them, each half of it. (In one line Next was squeezed to nothing.)
  const twoRows = click && countButton ? '@max-[264px]:order-1' : '';
  const footerCell = cn(
    '[@media(max-height:520px)_and_(min-width:600px)]:col-start-1 [@media(max-height:520px)_and_(min-width:600px)]:row-start-3 [@media(max-height:520px)_and_(min-width:600px)]:self-end',
    split && 'col-start-1 row-start-3 self-end',
    split && showSide && 'row-start-4',
    showSide && !split && '[@media(min-width:900px)_and_(min-height:521px)]:col-start-2 [@media(min-width:900px)_and_(min-height:521px)]:row-start-3',
  );

  // On a grid (a phone on its side, the Duo as a book, a tablet's rail) it lies over the foot of the song's own column.
  const undoCell = cn(
    '[@media(max-height:520px)_and_(min-width:600px)]:col-start-2 [@media(max-height:520px)_and_(min-width:600px)]:row-start-1 [@media(max-height:520px)_and_(min-width:600px)]:row-span-3 [@media(max-height:520px)_and_(min-width:600px)]:self-end [@media(max-height:520px)_and_(min-width:600px)]:justify-self-center [@media(max-height:520px)_and_(min-width:600px)]:z-10 [@media(max-height:520px)_and_(min-width:600px)]:bg-black',
    v2Layout === 'rail' ? 'col-start-2 row-start-2 self-end justify-self-center z-10 bg-black' : split && 'col-start-2 row-start-1 row-span-3 self-end justify-self-center z-10 bg-black',
  );
  /** The last song is over: over its words, or in Laptop pose on the flat half, whole over the transport. */
  const setEnd = (className?: string, over?: boolean) =>
    live?.v2 && (
      <StageSetEnd
        over={over}
        follow={follow}
        songs={songs}
        index={Math.max(0, current)}
        skipped={live.skipped}
        playedOut={playedOut}
        onExit={handleClose}
        accent={accentColor}
        sounding={sounding}
        className={className}
      />
    );
  /** "Moved the band to X · Undo", wherever the move was made from; and, when the music couldn't come back with the song, that. */
  const undoBar = (className?: string) => {
    if (undoShown && !skipUndo) {
      const text = t(bandFollows ? 'Moved the band to {title} · Undo' : '{title}, only on this device · Undo', { title: songs[undoShown.to]?.title ?? '' });
      return (
        <button type="button" data-swipe-undo onClick={() => undoMove(undoShown)} aria-label={text} className={cn(UNDO_BAR, className)}>
          <UndoWords accent={accentColor} text={text} />
        </button>
      );
    }
    return undoLost && !newSongOn ? (
      <p role="status" data-undo-lost className={cn(UNDO_BAR, 'bw-body-sm', className)}>
        {t('{title} stopped. Press Play to start it again.', { title: undoLost })}
      </p>
    ) : null;
  };

  // A score that can't follow says so in Live, with the words one tap away (ScorePane).
  const openWords = live ? () => wordsOnce.open() : null;

  const leaderStatus = live?.isLeader ? (
    <LiveStatus
      // Without signal nobody follows, whatever the channel still believes for a while.
      on={bandFollows}
      label={
        showSave
          ? saveLabel(live.saveState, t, rehearsal)
          : bandFollows
            ? live.removed
              ? t('Removed from the setlist')
              : leadingLabel
            : t('Offline')
      }
      room={leadingLabel}
      accentColor={accentColor}
    />
  ) : null;
  // A phone on its side: said under the gig's name, where there is room. Beside the tabs it took a line of the setlist's.
  // The Duo like a laptop: on its upright half, for the same reason.
  const statusLeft = ((sideways && skipOffered && views.length > 1) || deckList) && !!leaderStatus;

  return (
    <BandPlays.Provider value={follow.running}>
    <ScoreWordsContext.Provider value={openWords}>
    <motion.div
      ref={stageRef}
      role="dialog"
      aria-modal="true"
      // The floor wedge (Laptop pose) lies over this dialog: it tells it from a sheet on top by this.
      data-bw-stage=""
      data-bw-live-root=""
      data-bw-lock-ok=""
      // Live v2: which layout liveLayout() picked, and the lyric columns (tests and support read these).
      data-live-layout={v2Layout ?? undefined}
      data-lyric-cols={v2Layout ? lyricCols : undefined}
      // Live v2: any touch while peeking restarts the countdown back to live.
      onPointerDownCapture={live?.followMode === 'peeking' ? live.touchPeek : undefined}
      aria-label={rehearsal ? t('Rehearsal: {title}', { title }) : t('Live: {title}', { title })}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: durations.normal, ease: easings.standard }}
      className={cn('bw-stage bw-pane-detail fixed inset-0 z-[120] flex flex-col bg-black text-white select-none', layoutFull && 'bw-stage-full')}
      style={{
        paddingTop: 'calc(var(--safe-top) + 12px)',
        paddingBottom: 'calc(var(--safe-bottom) + 16px)',
      }}
    >
      {/* Short and wide (phone or closed Duo on its side): times and steps on
          the left, the setlist on the right. */}
      <div
        ref={contentRef}
        data-live-song-grid={v2Song && !split ? '' : undefined}
        data-live-list-grid={setlistPage ? '' : setlistBeside ? 'beside' : undefined}
        aria-hidden={songOnly && !laptop ? true : undefined}
        className={cn(
          'flex flex-col flex-1 min-h-0 w-full max-w-[640px] mx-auto px-4',
          // Song only covers it: nothing of it to read or tab to underneath.
          songOnly && !laptop && 'invisible',
          compactHead || deckList ? 'gap-3' : 'gap-6',
          '[@media(max-height:520px)_and_(min-width:600px)]:grid [@media(max-height:520px)_and_(min-width:600px)]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] [@media(max-height:520px)_and_(min-width:600px)]:grid-rows-[auto_auto_1fr] [@media(max-height:520px)_and_(min-width:600px)]:max-w-[1100px] [@media(max-height:520px)_and_(min-width:600px)]:gap-x-6 [@media(max-height:520px)_and_(min-width:600px)]:gap-y-3',
          // Full screen on two panes: the whole width, one column per pane.
          layoutFull && twoPane && 'max-w-none [@media(max-height:520px)_and_(min-width:600px)]:max-w-none',
          split && (showSide ? 'grid grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-y-3' : 'grid grid-rows-[auto_auto_1fr] gap-y-3'),
          showSide &&
            !split &&
            '[@media(max-height:520px)_and_(min-width:600px)]:grid-rows-[auto_minmax(0,1fr)_auto] [@media(min-width:900px)_and_(min-height:521px)]:grid [@media(min-width:900px)_and_(min-height:521px)]:grid-cols-[minmax(0,300px)_minmax(0,1fr)] [@media(min-width:900px)_and_(min-height:521px)]:grid-rows-[auto_minmax(0,1fr)_auto] [@media(min-width:900px)_and_(min-height:521px)]:max-w-[1100px] [@media(min-width:900px)_and_(min-height:521px)]:gap-x-8 [@media(min-width:900px)_and_(min-height:521px)]:gap-y-3',
        )}
        style={
          v2Layout === 'rail'
            ? {
                display: 'grid',
                gridTemplateColumns: split ? `${split.col}px minmax(0,1fr)` : 'minmax(280px, 30%) minmax(0,1fr)',
                gridTemplateRows: 'auto minmax(0,1fr) auto',
                columnGap: split ? split.gap : 32,
                rowGap: 12,
                maxWidth: 'none',
              }
            : v2Layout === 'topDeck'
              ? { maxWidth: 'none' }
              : split
                ? { gridTemplateColumns: `${split.col}px minmax(0,1fr)`, columnGap: split.gap }
                : undefined
        }
      >
        {/* In large text on a phone the setlist's head goes up with its songs (large-text.css): it left them half a row. */}
        <div data-setlist-scroll={setlistPage ? '' : undefined} className="contents">
        <div
          data-stage-display={deckList ? '' : undefined}
          data-setlist-head={setlistPage || setlistBeside ? '' : undefined}
          className={deckList ? 'shrink-0 flex flex-col justify-between gap-3 overflow-y-auto overscroll-contain pb-3' : 'contents'}
          style={
            deckList
              ? { height: 'calc(var(--bw-display-h) - var(--safe-top) - 12px)', marginBottom: 'calc(var(--bw-deck-top) - var(--bw-display-h))' }
              : undefined
          }
        >
        {/* Header (live v2, a song open: the one-line strip instead; in Laptop pose the two halves carry it) */}
        {laptopSong ? null : v2Layout === 'topDeck' ? (
          <TransposeProvider semitones={semitones} songKey={lyricsKey}>
          <StageV2TopDeck
            songs={songs}
            index={Math.max(0, current)}
            skipped={live?.skipped}
            place={place}
            mode={v2Mode}
            leader={!!live?.isLeader}
            onStay={live?.stayHere}
            follow={follow}
            over={songOver}
            me={v2Me}
            crew={crew}
            onSelect={goToSong}
            accent={accentColor}
            chordSource={chordSource}
            guard={liveRows.guard}
            offline={v2Offline} removed={!!live?.removed} facts={songFacts}
            onSetlist={() => setView('setlist')}
            className="bw-status-clear-shift"
          />
          </TransposeProvider>
        ) : v2Layout === 'rail' ? (
          <>
            <div style={{ gridColumn: 2, gridRow: 1 }} className="bw-status-clear-shift">
              <StageV2TitleRow songs={songs} index={Math.max(0, current)} mode={v2Mode} leader={!!live?.isLeader} onStay={live?.stayHere} accent={accentColor} offline={v2Offline} removed={!!live?.removed} facts={songFacts} onSetlist={() => setView('setlist')} skipped={live?.skipped} />
            </div>
            <div style={{ gridColumn: 1, gridRow: '1 / span 3' }} className="min-h-0 flex flex-col">
              <TransposeProvider semitones={semitones} songKey={lyricsKey}>
              <StageV2Rail
                songs={songs}
                index={Math.max(0, current)}
                skipped={live?.skipped}
                place={place}
                follow={follow}
                over={songOver}
                me={v2Me}
                crew={crew}
                onSelect={goToSong}
                accent={accentColor}
                chordSource={chordSource}
                rows={liveRows}
                className="flex-1"
              />
              </TransposeProvider>
            </div>
          </>
        ) : v2Song ? (
          <StageV2Strip
            songs={songs}
            index={Math.max(0, current)}
            skipped={live?.skipped}
            mode={v2Mode}
            peekUntil={live?.peekUntil}
            onStay={live?.stayHere}
            onSetlist={() => setView('setlist')}
            onOptions={() => setOptionsOpen(true)}
            onExit={handleClose}
            follow={follow}
            accent={accentColor}
            offline={v2Offline}
            removed={!!live?.removed}
            facts={songFacts}
            leader={!!live?.isLeader}
            leaderName={live?.leaderName}
            className="bw-status-clear-shift"
          />
        ) : (
        <div data-bw-clock-row style={{ '--head-buttons': (hasOptions ? 1 : 0) + (!phone || !hasOptions ? 1 : 0) + 1 } as React.CSSProperties} className={cn('flex items-start justify-between gap-4 shrink-0 bw-status-clear-shift [@media(max-height:520px)_and_(min-width:600px)]:col-start-1 [@media(max-height:520px)_and_(min-width:600px)]:row-start-1', split && 'col-start-1 row-start-1', showSide && !split && '[@media(min-width:900px)_and_(min-height:521px)]:col-span-2')}>
          <div className={cn('flex flex-col min-w-0 flex-1', compactHead ? 'gap-1.5' : 'gap-2')}>
            <span className="flex items-center gap-2 bw-label-sm text-white min-w-0">
              <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: accentColor }} />
              <span className={cn('min-w-0', compactHead && !sideways && 'truncate')}>
              {saysOffline && !barUp
                ? `${t('Offline')} · ${dateLabel}`
                : !rehearsal && setUnderWay && showTime && !bigHead
                ? t('Live · {date} · Show {time}', { date: dateLabel, time: showTime })
                : [rehearsal ? t('Rehearsal · {date}', { date: dateLabel }) : t('Live · {date}', { date: dateLabel }), compactHead && (venue || city)].filter(Boolean).join(' · ')}
              </span>
              {!leaderStatus && <LockSign />}
            </span>
            <FitText as="h1" text={title} sizes={compactHead ? FIT.stageCompact : FIT.stage} maxLines={compactHead ? 1 : 2} wholeWords className="bw-display-lg text-white" />
            {statusLeft && leaderStatus}
            {(venue || city) && !compactHead && (
              <span className="bw-label-md text-white truncate">
                {[venue, city && city !== venue ? city : ''].filter(Boolean).join(' · ')}
              </span>
            )}
            {offlineFrom && packTag && !barUp && (
              <span
                role="status"
                className="self-start inline-flex items-center gap-1.5 min-h-6 max-w-full px-2.5 rounded-full border border-white/40 bw-label-xs text-white/80 whitespace-nowrap overflow-hidden text-ellipsis"
              >
                <span aria-hidden className="w-1.5 h-1.5 rounded-full shrink-0 bg-white/60" />
                <span className="truncate">{t('Offline · {time}', { time: shortSaved(offlineFrom, t) })}</span>
              </span>
            )}
            {!appOffline && <WaitingChangesTag userId={currentUserId} stage />}
          </div>
          <RailCover pane />
          {layoutFull ? (
            // The rail is hidden: Exit full screen and Exit stay on screen
            // here, stacked in the narrow column of the short-and-wide layout.
            <span data-head-buttons className="flex items-center gap-2 shrink-0 [@media(max-height:520px)_and_(min-width:600px)]:flex-col">
              {hasOptions && <IconButton label={t('Options')} variant="sheet" icon={<OptionsGlyph />} onClick={openStageOptions} className="border-white/40 text-white" />}
              {/* A phone has it in Options, unless it has to come back from there. */}
              {(!phone || !hasOptions) && <IconButton label={fullLabel} variant="sheet" icon={fullIcon} onClick={toggleFull} className="border-white/40 text-white" />}
              <IconButton label={exitLabel} variant="sheet" icon={<X />} onClick={handleClose} className="border-white text-white" />
            </span>
          ) : (
            <span data-head-buttons className="flex items-center gap-2 shrink-0">
              {hasOptions && <HeaderAction pane label={t('Options')} variant="sheet" icon={<OptionsGlyph />} onClick={openStageOptions} className="border-white/40 text-white" />}
              {/* A phone has it in Options: the title needs the room. */}
              {(!phone || !hasOptions) && <HeaderAction pane label={fullLabel} variant="sheet" icon={fullIcon} onClick={toggleFull} className="border-white/40 text-white" />}
              <HeaderAction pane label={exitLabel} variant="sheet" icon={<X />} onClick={handleClose} className="border-white text-white" />
            </span>
          )}
        </div>
        )}

        {/* Run of show (its own container: one row of four when short and wide enough) */}
        {/* Hidden while reading lyrics: the song needs the room more than the times. */}
        {/* None on a rehearsal (no steps): no load in, soundcheck or show. */}
        {shownSteps.length > 0 && (
        <div
          className={cn(
            '@container shrink-0 [@media(max-height:520px)_and_(min-width:600px)]:col-start-1 [@media(max-height:520px)_and_(min-width:600px)]:row-start-2',
            split && 'col-start-1 row-start-2',
            v2Layout && 'hidden',
            // The set under way: the times are behind the band, the setlist needs the room (W-13).
            setUnderWay && !bigHead && 'hidden',
            // Split across two panes the times keep their own column.
            showLyrics && !split && 'hidden',
            // The Regia's player needs the room on a short screen (the Duo closed or as a book) and on
            // any phone held upright: the stage manager runs the songs, the setlist must stay in view
            // under the player (a 412×815 Android phone had one row left, 11-20).
            regia?.on && !split && '[@media(max-height:760px)_and_(min-height:521px)]:hidden [@media(max-width:599px)_and_(min-height:521px)]:hidden',
          )}
        >
        <ol
          className={cn(
            'grid shrink-0',
            // One line under the title; a split's own column keeps the big tiles (2.0).
            bigTimes
              ? cn('gap-3', shownSteps.length === 3 ? 'grid-cols-3' : 'grid-cols-2')
              : cn('gap-x-3 gap-y-2', shownSteps.length === 3 ? 'grid-cols-3' : 'grid-cols-2 @min-[300px]:grid-cols-[repeat(4,minmax(min-content,1fr))]', '@max-[900px]:[.bw-large-text_&]:grid-cols-2'),
          )}
          aria-label={t('Run of show')}
        >
          {shownSteps.map((s, i) => {
            const next = i === nextIndex;
            const done = isDone(i);
            return (
              <li
                key={s.label}
                aria-current={next ? 'step' : undefined}
                className={cn('flex flex-col gap-1 min-w-0', bigTimes ? 'rounded-[16px] px-4 py-3 border @max-[260px]:px-3' : 'pt-2 border-t-2')}
                style={{
                  borderColor: next ? accentColor : 'rgba(255,255,255,0.15)',
                  opacity: done && !next ? 0.4 : 1,
                }}
              >
                <span className="bw-label-xs text-white">
                  {bigTimes && next ? t('Next · {label}', { label: s.label }) : s.label}
                  {!bigTimes && next && <span className="sr-only"> · {t('Next step')}</span>}
                </span>
                {/* No nowrap: "11:30 PM" in a tile narrower than it (the Duo closed on its side) sets PM under the digits, nothing spills. */}
                <span
                  className={cn('bw-num min-w-0 leading-[1.1]', bigTimes ? (shownSteps.length === 3 ? 'text-[clamp(18px,6cqw,28px)]' : 'text-[clamp(20px,9cqw,32px)]') : 'text-[14px] @min-[480px]:text-[20px]')}
                  style={{ ...MONO, color: next ? accentColor : '#fff' }}
                >
                  {clockLabel(s.time) || s.display || t('TBD')}
                </span>
              </li>
            );
          })}
        </ol>
        </div>
        )}

        {/* The Duo like a laptop, the setlist open: the stage manager's card stands up here, where there is room, and the flat half is the list's (R7). */}
        {regiaUp && regiaCard}
        </div>

        {/* Setlist beside the song (wide layouts only; a phone held upright keeps the tabs). */}
        {showSide && (
          <nav
            ref={sideRef}
            onClickCapture={liveRows.guard}
            aria-label={t('Setlist')}
            className={cn(
              'hidden min-h-0 overflow-y-auto overscroll-contain -mx-2 px-2',
              split ? 'block col-start-1 row-start-3' : '[@media(max-height:520px)_and_(min-width:600px)]:block [@media(max-height:520px)_and_(min-width:600px)]:col-start-1 [@media(max-height:520px)_and_(min-width:600px)]:row-start-2 [@media(min-width:900px)_and_(min-height:521px)]:block [@media(min-width:900px)_and_(min-height:521px)]:col-start-1 [@media(min-width:900px)_and_(min-height:521px)]:row-start-2 [@media(min-width:900px)_and_(min-height:521px)]:row-span-2',
            )}
          >
            <ol className="flex flex-col">
              {songs.map((song, i) => {
                const isCurrent = i === current;
                return (
                  <React.Fragment key={song.id ?? `${song.title}-${i}`}>
                  {heads[i] && <SetHead label={heads[i]} className={i === 0 ? 'pb-1' : 'pt-4 pb-1'} />}
                  <li className="border-b border-white/10 last:border-b-0">
                    <button
                      type="button"
                      disabled={!live}
                      aria-current={isCurrent ? 'true' : undefined}
                      onClick={() => {
                        haptic.tap();
                        goToSong(i);
                      }}
                      aria-label={isCurrent ? t('Now playing: {title}', { title: song.title }) : t('Go to {title}', { title: song.title })}
                      className="flex w-full min-w-0 items-center gap-3 min-h-11 py-2 text-left"
                    >
                      <span
                        className="bw-num text-[14px] font-medium w-6 shrink-0"
                        style={{ ...MONO, color: isCurrent ? accentColor : 'rgba(255,255,255,0.5)' }}
                      >
                        {liveNumber(songs[i], i)}
                      </span>
                      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <span
                          className={cn('bw-label-md normal-case line-clamp-2 [overflow-wrap:anywhere]', !isCurrent && 'text-white/80', isStruck(song) && 'line-through text-white/40')}
                          style={isCurrent ? { color: accentColor } : undefined}
                        >
                          {song.title}
                          {isStruck(song) && <span className="sr-only"> · {t('struck off')}</span>}
                        </span>
                        {/* Title, artist, key, as in every song row. */}
                        {!isStruck(song) && <ArtistKey song={song} className="bw-num text-[12px] font-medium leading-[1.25] text-white/70" style={MONO} />}
                      </span>
                    </button>
                  </li>
                  </React.Fragment>
                );
              })}
            </ol>
          </nav>
        )}

        {/* Setlist */}
        <section ref={sectionRef} data-live-column={showLyrics && !split ? '' : undefined} data-live-words={v2Song ? '' : undefined} style={v2Layout === 'rail' ? { gridColumn: 2, gridRow: 2 } : undefined} className={cn('flex flex-col flex-1 min-h-0 gap-1 [@media(max-height:520px)_and_(min-width:600px)]:col-start-2 [@media(max-height:520px)_and_(min-width:600px)]:row-start-1 [@media(max-height:520px)_and_(min-width:600px)]:row-span-3', split && 'col-start-2 row-start-1 row-span-3', split && showSide && 'row-span-4', showSide && !split && '[@media(min-width:900px)_and_(min-height:521px)]:col-start-2 [@media(min-width:900px)_and_(min-height:521px)]:row-start-2',
          // A phone sideways: the bars above a song's chart or lyrics leave it no
          // height, so the whole column scrolls and the chart gets its full length.
          showLyrics && !split && '[@media(max-height:520px)_and_(min-width:600px)]:overflow-y-auto [@media(max-height:520px)_and_(min-width:600px)]:overscroll-contain [@media(max-height:520px)_and_(min-width:600px)]:-mx-2 [@media(max-height:520px)_and_(min-width:600px)]:px-2')} aria-label={t('Setlist')}>
          {/* One line before the rehearsal starts: Start, Mark, Notes (at the largest text two, where Start's words ran out of it). Running, the timer has its own. */}
          {(session || notes) && (
            <div className={cn('shrink-0 pb-2', startBeside ? 'flex items-center gap-2 min-w-0 [.bw-large-text_&]:flex-wrap' : 'flex flex-col gap-2 empty:hidden')}>
              {session && (
                <RehearsalSessionBar session={session} accentColor={accentColor} onShowSummary={() => setSummaryAsked(true)} className={cn(startBeside && 'flex-1 min-w-0 [.bw-large-text_&]:basis-[220px]')} />
              )}
              {notes && (
                <RehearsalNotesBar
                  controls={notes.controls}
                  sheets={noteSheets}
                  accentColor={accentColor}
                  paused={session?.status === 'paused'}
                  compact={startBeside}
                  onMark={markNow}
                />
              )}
            </div>
          )}
          {regiaPinnable && regiaCardOut && regia && (
            <RegiaPinned
              regia={regiaTimed ?? regia}
              title={songs.find((s) => !!s.id && s.id === regia.loadedId)?.title ?? null}
              onShowCard={() => sectionRef.current?.querySelector('[data-regia-card]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}
              onFullScreen={() => setRegiaFullPref(true)}
              accent={accentColor}
            />
          )}
          {live && !laptopSong && lockOffer && <LockOfferRow className="pb-2" />}
          {live && !laptopSong && !lockOffer && <QuietLiveRow over={regiaFull || (smallCard && !!regia?.on && !!regiaBar)} overList={deckList} className="pb-2" regia={regia} started={showOn} />}
          {!regiaUp && regiaCard}
          {/* (Live v2, a song open: in the transport instead, so the track's start moves no word.) */}
          {regia?.nowPlaying && live && !v2Song && (
            <NowPlayingStrip
              nowPlaying={fileTimed ?? regia.nowPlaying}
              inView={regia.nowPlaying.state.songId === songs[Math.max(0, current)]?.id}
              onGo={!live.isLeader ? () => live.setFollowing(true) : undefined}
              accent={accentColor}
              className="pb-1"
              clockOffset={trackOffset}
            />
          )}
          {/* The tabs never shrink under the pills: when both don't fit (a member's
              "Waiting for the leader" by Count-in on a phone), the pills take a line of their own.
              Live v2 with a song open: the strip and the transport say all this. */}
          {!v2Song && (
          <div className={cn('flex items-center justify-between gap-y-1 shrink-0 pb-2 [@media(max-height:700px)]:pb-1 min-h-11', statusLeft ? 'gap-x-2' : 'flex-wrap gap-x-3')}>
            {views.length > 1 ? (
              // The app's own tabs, on black. A phone: a line of their own, the words beside them under it.
              // Wider: both halves as wide as the longer name needs, so none is cut and the words still fit beside them.
              <div className={cn('dark', phone ? 'basis-full' : 'shrink-0')}>
                <SegmentedTabs
                  className={phone ? undefined : 'inline-grid grid-flow-col auto-cols-fr'}
                  label={t('Setlist')}
                  value={view}
                  onChange={(v) => {
                    haptic.tap();
                    setView(v);
                  }}
                  tabs={views.map((v) => ({
                    value: v,
                    // Live v2: how the song is read is picked in Options; here it is just the way back to it.
                    label:
                      v === 'setlist' ? (
                        <>
                          {t('Setlist')}
                          {/* With tabs there is no room for the "· 1 struck off" line: a short count on the tab. */}
                          {!songsLoading && struckCount > 0 && (
                            <>
                              <span aria-hidden className="ml-1.5 bw-num text-[12px] opacity-70" style={MONO}>−{struckCount}</span>
                              <span className="sr-only"> · {struckText}</span>
                            </>
                          )}
                        </>
                      ) : overSong ? t('Song') : songViewLabel(shownView ?? songView, t),
                  }))}
                />
              </div>
            ) : (
              <span className="flex items-baseline gap-3 min-w-0">
                <span className="bw-label-sm text-white shrink-0">{t('Setlist')}</span>
                <span className="bw-num text-[14px] font-medium text-white/70 whitespace-nowrap truncate" style={MONO}>
                  {songsLoading ? '…' : inSetCount(songs) === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: inSetCount(songs) })}
                  {/* A phone: the short count, so the line stays one line and the list stays where it is. */}
                  {!songsLoading && struckCount > 0 && (phone ? <><span aria-hidden> −{struckCount}</span><span className="sr-only"> · {struckText}</span></> : ` · ${struckText}`)}
                </span>
              </span>
            )}
            {live && songs.length > 0 && (
              <span className={cn('flex items-center gap-2 min-w-0 max-w-full ml-auto', phone && views.length > 1 ? 'w-full justify-between' : 'justify-end')}>
                {statusLeft ? null : live.isLeader ? (
                  leaderStatus
                ) : overSong ? null : live.followMode === 'peeking' && live.peekUntil && live.stayHere ? (
                  <StagePeekPill
                    until={live.peekUntil}
                    accentColor={accentColor}
                    onFollow={() => live.setFollowing(true)}
                    onStay={live.stayHere}
                  />
                ) : (
                  <button
                    type="button"
                    aria-pressed={live.following}
                    onClick={() => {
                      haptic.tap();
                      live.setFollowing(!live.following);
                    }}
                    className={cn(
                      'flex items-center gap-2 min-h-11 px-3 rounded-full border bw-label-xs whitespace-nowrap min-w-0',
                      live.following ? 'border-transparent text-black' : 'border-white/40 text-white',
                    )}
                    style={live.following ? { backgroundColor: accentColor } : undefined}
                  >
                    <span
                      aria-hidden
                      className={cn('w-2 h-2 rounded-full shrink-0', live.following ? 'bg-black' : 'border border-white')}
                    />
                    <span className="truncate">
                      {followLabel({ ...live, connected: live.connected && !appOffline })}
                    </span>
                  </button>
                )}
                {skipOffered && (
                  <button
                    type="button"
                    aria-pressed={skipNow}
                    onClick={() => {
                      haptic.tap();
                      setSkipping((v) => !v);
                    }}
                    className={cn('min-h-11 px-3 rounded-full border bw-label-xs', statusLeft ? 'min-w-0 leading-[1.2] text-center' : 'whitespace-nowrap shrink-0', skipNow ? 'bg-white text-black border-white' : 'border-white/40 text-white')}
                  >
                    {skipNow ? t('Cancel') : t('Skip a song')}
                  </button>
                )}
                {live.canTakeLead && live.takeLead && (
                  <button
                    type="button"
                    onClick={() => {
                      haptic.tap();
                      // Nobody leads now: no one to ask about. Someone leads: ask first.
                      if (nobodyLeads) takeLeadNow();
                      else setTakeAsk(true);
                    }}
                    className="flex items-center min-h-11 px-3 rounded-full border border-white/40 text-white bw-label-xs whitespace-nowrap shrink-0"
                  >
                    {nobodyLeads ? t('Nobody is leading · Take the lead') : t('Take the lead')}
                  </button>
                )}
              </span>
            )}
          </div>
          )}
          {live && songs.length > 0 && (
            <StageBleNoticeLine
              className="shrink-0 pb-2"
              hold={v2Song}
              status={live.bluetooth}
              online={live.connected && !appOffline}
              isLeader={live.isLeader}
              followers={live.bluetoothFollowers}
              unsigned={live.bluetoothUnsigned}
              onFix={live.fixBluetooth}
              accentColor={accentColor}
            />
          )}
          {resumeLine}
          {showLyrics && lyricsSong ? (
            <div data-live-song className={cn('flex flex-col flex-1 min-h-0', !split && '[@media(max-height:520px)_and_(min-width:600px)]:flex-none')} role="tabpanel" aria-label={showChords ? t('Chords · {title}', { title: lyricsSong.title }) : t('Lyrics · {title}', { title: lyricsSong.title })}>
              {!v2Song && (
              <>
              <div className="flex items-center gap-3 shrink-0 pb-2">
                <span className="bw-num text-[16px] font-medium shrink-0" style={{ ...MONO, color: accentColor }}>
                  {liveNumber(songs[Math.max(0, current)], Math.max(0, current))}
                </span>
                <span className="flex-1 min-w-0 bw-h2 normal-case leading-[1.15] line-clamp-2 [overflow-wrap:anywhere]" style={{ color: accentColor }} aria-live="polite">
                  {lyricsSong.title}
                </span>
                {/* Text size, where there is text. */}
                {shownView && (
                  <>
                    <button
                      type="button"
                      disabled={lyricsSize.min}
                      onClick={() => lyricsSize.step(-1)}
                      aria-label={t('Smaller text')}
                      className="w-11 h-11 flex items-center justify-center rounded-full border border-white/30 shrink-0 disabled:opacity-30"
                    >
                      <Minus className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      disabled={lyricsSize.max}
                      onClick={() => lyricsSize.step(1)}
                      aria-label={t('Bigger text')}
                      className="w-11 h-11 flex items-center justify-center rounded-full border border-white/30 shrink-0 disabled:opacity-30"
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 shrink-0 pb-2">
                <SongViewTabs
                  song={lyricsContent}
                  view={shownView ?? songView}
                  onChange={(v) => {
                    haptic.tap();
                    setSongView(v);
                  }}
                  on="bg-white text-black"
                  off="text-white/60"
                  className="min-w-0 -ml-1 overflow-x-auto scrollbar-hide"
                />
                <FollowTempoSwitch follow={follow} accent={accentColor} canEditSong={live ? !!live.isLeader || !!live.canReorder : true} />
                {lyricsHasChords && <TransposeControl tone="stage" semitones={myShift} onChange={setMyShift} songKey={keyHere} own={lyricsSong?.ownKey} className="ml-auto" />}
              </div>
              </>
              )}
              {/* Sticky: where the whole column scrolls (a phone on its side), following the line keeps it in view. */}
              <FollowStrip follow={follow} accent={accentColor} className="pb-2 sticky top-0 z-[1] bg-black" noStart={!!live?.v2 && countUi.forceable} compact={v2Song} noStatus={v2Wide} />
              {!laptopSong && setEnd('sticky top-0 z-[2]', true)}
              {live?.v2 && !v2Wide && (
                <StageUpNext
                  follow={follow}
                  songs={songs}
                  index={Math.max(0, current)}
                  skipped={live.skipped}
                  me={crew?.find((m) => !!currentUserId && m.userId === currentUserId)}
                  crew={crew}
                  accent={accentColor}
                  className="shrink-0 mb-2"
                />
              )}
              <MyNotesScope song={mine} still={follow.running} onBandNote={bandNoteOn(lyricsSong)}>
              {mine && !laptopSong && <MyNotesBar className="shrink-0 pb-2" parts={v2Song ? 'content' : 'all'} />}
              {/* Inside the scope: My notes' buttons live in Options (the sheet portals to body). */}
              {v2Song && (
                <StageV2Options
                  open={optionsOpen}
                  onClose={() => setOptionsOpen(false)}
                  notes={
                    mine ? (
                      <>
                        <MyNotesBar parts="controls" />
                        <CloseWhenPicking onPick={() => setOptionsOpen(false)} />
                      </>
                    ) : null
                  }
                  regia={optionsTop}
                  leaderTools={<V2LeaderTools follow={follow} accent={accentColor} />}
                  song={lyricsContent}
                  view={(bigChords ? 'big' : shownView ?? songView) as V2View}
                  onView={(v) => {
                    setBigChords(v === 'big');
                    if (v !== 'big') setSongView(v);
                  }}
                  bigChords={follow.chords && follow.canFollow && lyricsHasChordsAny}
                  size={{ value: lyricsSize.size, min: lyricsSize.min, max: lyricsSize.max, step: lyricsSize.step }}
                  transpose={lyricsHasChordsAny ? { semitones: myShift, set: setMyShift, label: v2Key ? accidentals(v2Key) : null, by: v2Key ? setShift(v2Key, printedKey) : myShift } : null}
                  follow={follow}
                  connection={{ internet: !!live?.connected && !appOffline, bluetooth: live?.bluetooth === 'leading' || bleLinked(live?.bluetooth) }}
                  connectionSays={live && <StageBleNoticeLine className="py-2" status={live.bluetooth} online={live.connected && !appOffline} isLeader={live.isLeader} followers={live.bluetoothFollowers} unsigned={live.bluetoothUnsigned} onFix={live.fixBluetooth} accentColor={accentColor} />}
                  onClick={click ? () => {
                    setOptionsOpen(false);
                    pressClick();
                  } : null}
                  onCountIn={live?.countIn ? () => {
                    setOptionsOpen(false);
                    setCountSheet(true);
                  } : null}
                  full={{ on: full, toggle: toggleFullV2 }}
                  arrangement={arrangementRow(arrangementUi)}
                  onExit={() => {
                    setOptionsOpen(false);
                    handleClose();
                  }}
                  accent={accentColor}
                />
              )}
              {/* Around both: in Laptop pose the song drawn on the upright half has its singers too. */}
              <VoiceAssignmentScope
                songId={lyricsSong?.songId}
                setlistSongId={rehearsal ? undefined : lyricsSong?.id}
                songTitle={lyricsSong?.title}
                lyrics={lyricsContent.lyrics}
                songParts={lyricsSong?.vocalParts}
                setlistParts={lyricsSong?.setlistVocalParts}
                live
              >
              <TransposeProvider semitones={semitones} songKey={lyricsKey}>
              <div ref={lyricsRef} data-stage-song-body className={cn('flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-4 px-4 pb-6', !split && '[@media(max-height:520px)_and_(min-width:600px)]:flex-none [@media(max-height:520px)_and_(min-width:600px)]:overflow-visible')}>
                <FollowArea follow={follow} accent={accentColor}>
                {v2Song && bigChords && follow.active ? (
                  <FollowChordReadout follow={follow} accent={accentColor} size="big" className="pt-6" />
                ) : (
                <SongBody
                  song={lyricsContent}
                  view={songView}
                  songId={lyricsSong?.songId}
                  title={lyricsSong?.title}
                  size={lyricsSize.size}
                  muted="text-white/60"
                  line="border-white/25"
                  className={wordsColumns(lyricCols)}
                  chartClassName="w-full flex flex-col gap-5 pt-1 text-white"
                />
                )}
                </FollowArea>
              </div>
              </TransposeProvider>
              {/* Live v2, Duo in Laptop pose (part D): the song on the upright half, B's deck on the flat half.
                  Drawn over the page (a portal), but inside the notes' scope: a line held up there opens the note too. */}
              {laptopSong && live && (
                <FoldSplit
                  variant="stage"
                  // Explicit, as FloorWedgeMode: over Stage mode (120), and kept when a hub pane is open
                  // (index.css hides splits without their own z-index while a hub fills the screen).
                  zIndex={125}
                  displayLabel={t('Song')}
                  deckLabel={t('Controls')}
                  display={
                    <div className="bw-fold-pad flex flex-col gap-3 px-4 pt-3 pb-6 text-white">
                      {/* Pinned: the display half scrolls to the lit line, the title stays in sight. */}
                      <StageV2TitleRow songs={songs} index={Math.max(0, current)} mode={v2Mode} leader={!!live.isLeader} onStay={live.stayHere} accent={accentColor} offline={v2Offline} removed={!!live?.removed} facts={songFacts} onSetlist={() => setView('setlist')} skipped={live.skipped} className="sticky top-0 z-[2] bg-black -mt-3 pt-3 pb-2 bw-count-room" count />
                      {mine && <MyNotesBar className="shrink-0" parts="content" />}
                      <TransposeProvider semitones={semitones} songKey={lyricsKey}>
                        <FollowArea follow={follow} accent={accentColor}>
                          <div ref={uprightRef} data-v2-laptop-song>
                            <SongBody
                              song={lyricsContent}
                              view={songView}
                              songId={lyricsSong?.songId}
                              title={lyricsSong?.title}
                              size={lyricsSize.size}
                              muted="text-white/60"
                              line="border-white/25"
                              className="w-full flex flex-col gap-6 pt-1 text-white"
                              chartClassName="w-full flex flex-col gap-5 pt-1 text-white"
                            />
                          </div>
                        </FollowArea>
                      </TransposeProvider>
                    </div>
                  }
                  deck={
                    <TransposeProvider semitones={semitones} songKey={lyricsKey}>
                    <StageV2LaptopDeck songs={songs} index={Math.max(0, current)} skipped={live.skipped} follow={follow} over={songOver} me={v2Me} crew={crew} accent={accentColor} chordSource={chordSource} regia={regiaInDeck ? regiaBar : null} bar={
                        <div className="flex flex-col gap-2">
                          {/* The page under this pose is covered: its one-time and silence rows are here, at the hands. */}
                          {lockOffer && <LockOfferRow />}
                          {!lockOffer && !regiaInDeck && <QuietLiveRow regia={regia} started={showOn} />}
                          {setEnd()}
                          {undoBar()}
                          {renderV2Transport({ onOptions: () => setOptionsOpen(true) })}
                        </div>
                      }>
                      {resumeLine}
                      {/* The rehearsal's Pause, End and Summary (case 245): Live's timer bar is under the fold split. */}
                      {/* (Clear of the notes' chips under it.) */}
                      {session && <RehearsalDeckControls className="pb-2" session={session} clock onShowSummary={() => setSummaryAsked(true)} />}
                      {/* Mark while the band plays, in one tap, as the floor wedge had it: the bar with it lies under the two halves. */}
                      {notes && (
                        <WedgeNotesPad
                          controls={notes.controls}
                          sheets={noteSheets}
                          song={currentSong ? { songId: currentSong.songId, title: currentSong.title, lyrics: currentSong.lyrics } : null}
                          onMark={markNow}
                        />
                      )}
                    </StageV2LaptopDeck>
                    </TransposeProvider>
                  }
                />
              )}
              </VoiceAssignmentScope>
              </MyNotesScope>
            </div>
          ) : (
          <div
            ref={listRef}
            data-setlist-songs=""
            className={cn(
              'flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-4 px-4',
              // A phone sideways: the rows go on to the bottom of the screen, where nothing else is.
              sideways && !split && 'bw-list-to-edge',
              // Under the Regia's player, on a phone upright: always three rows (title, then artist and key: 73 px each,
              // 61 where rowPad tightens them). The Duo like a laptop: what the deck has left, never under Next.
              regiaOn && songs.length > 0 && (deckList ? 'min-h-0' : 'min-h-[160px] [@media(max-height:520px)]:min-h-0 [@media(min-height:661px)]:min-h-[184px] [@media(min-height:741px)]:min-h-[220px]'),
            )}
          >
            {songs.length === 0 && !songsLoading && songsError ? (
              <div className="flex flex-col items-start gap-3">
                <p className="bw-body-md text-white/70">{t('Offline: the setlist couldn’t be loaded.')}</p>
                {onRetrySongs && (
                  <button
                    type="button"
                    onClick={() => {
                      haptic.tap();
                      onRetrySongs();
                    }}
                    className="min-h-11 px-4 rounded-full border border-white/40 text-white bw-label-sm"
                  >
                    {t('Try again')}
                  </button>
                )}
              </div>
            ) : songs.length === 0 && !songsLoading ? (
              <p className="bw-body-md text-white/70">
                {rehearsal ? t('No songs picked for this rehearsal yet.') : t('No setlist attached to this gig.')}
              </p>
            ) : (
              <SortableSongList
                songs={stageRows}
                canReorder={!!live?.canReorder && !skipNow}
                onMove={(from, to) => {
                  live?.move(from, to);
                }}
                label={t('Setlist')}
                rowHead={(i) => heads[i] && <SetHead label={heads[i]} className={i === 0 ? 'pb-1 [@media(max-height:700px)]:pb-0' : 'pt-5 pb-1'} />}
                tone="stage"
                rowClassName="rounded-none pl-0 border-b border-white/15 last:border-b-0"
                rowPad={deckList ? 'py-1.5' : regiaOn ? '[@media(max-height:740px)]:py-1.5' : undefined}
                isCurrent={(_, i) => i === current}
                rowAction={
                  regiaOn
                    ? (row, i) => {
                        const struck = isStruck(row.song);
                        return (
                          <span className="flex items-center gap-2">
                            {struck ? null : rowFailure(regia!, row.song) ? (
                              <RegiaRowWhy title={row.song.title} onWhy={() => setWhy(rowFailure(regia!, row.song))} accent={accentColor} />
                            ) : row.song.audio && !regiaBusy(regia!, row.song, i === current, regiaSync) ? (
                              <RegiaRowPlay title={row.song.title} audio={regia!.audio[row.song.audio]} onPlay={() => playForAll(regia!, regiaSync, i)} accent={accentColor} />
                            ) : null}
                            {skipButton(row.song, i)}
                          </span>
                        );
                      }
                    : earlier
                    ? (row) => {
                        const id = row.song.songId;
                        const count = id ? earlierCounts[id] ?? 0 : 0;
                        if (!id || count === 0) return null;
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              haptic.tap();
                              setEarlierSong(id);
                            }}
                            aria-label={t('From last time · {title}: {count}', { title: row.song.title, count })}
                            className="min-w-11 h-11 px-3 flex items-center justify-center gap-1 rounded-full border border-white/40 text-white bw-label-sm"
                          >
                            <StickyNote className="w-4 h-4" aria-hidden />
                            {count}
                          </button>
                        );
                      }
                    : canStrike
                    ? (row, i) => skipButton(row.song, i)
                    : undefined
                }
                onRowClick={
                  live
                    ? (row, i) => {
                        // Picking a song to skip, a tap on its name means that song: it never moves the band.
                        if (skipNow) return skipSong(row.song, i);
                        haptic.tap();
                        goToSong(i);
                      }
                    : undefined
                }
                rowLabel={(row, i) =>
                  skipNow
                    ? isStruck(row.song) ? t('Bring back {title}', { title: row.song.title }) : t('Skip {title} tonight', { title: row.song.title })
                    : i === current ? t('Now playing: {title}', { title: row.song.title }) : t('Go to {title}', { title: row.song.title })
                }
                renderRow={(row, { index, overlay }) => {
                  const isCurrent = index === current;
                  const struck = isStruck(row.song);
                  const { duration } = row.song;
                  const says = songSays(row.song, index);
                  return (
                    <>
                      <span
                        className="bw-num text-[16px] font-medium w-7 shrink-0"
                        style={{ ...MONO, color: isCurrent ? accentColor : struck ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.5)' }}
                      >
                        {liveNumber(songs[index], index)}
                      </span>
                      <span className="flex-1 min-w-0 flex flex-col gap-1">
                        <span
                          className={cn('min-w-0 flex items-baseline justify-between gap-3 bw-h2 normal-case leading-[1.1] [overflow-wrap:anywhere]', struck && 'line-through decoration-2 text-white/40')}
                          style={isCurrent ? { color: accentColor } : undefined}
                        >
                          <span className="min-w-0">
                            {row.song.title}
                            {struck && <span className="sr-only"> · {t('struck off')}</span>}
                          </span>
                          {/* On the title's first line, in every row: one column to read down. */}
                          {duration && !overlay && !struck && (
                            <span data-row-length className="bw-num text-[14px] font-medium text-white/70 shrink-0" style={MONO}>
                              {duration}
                            </span>
                          )}
                        </span>
                        {/* Title, artist, key: the order of every song row (Dec 26); what there is to say before them (as the stage manager's). */}
                        {!overlay && !struck && (
                            <span className={cn('min-w-0 flex', deckList ? 'flex-wrap items-baseline gap-x-2' : 'flex-col')}>
                              {says && (
                                <span className="bw-body-sm leading-[1.25] font-semibold text-white" style={index === upNext ? { color: accentColor } : undefined}>
                                  {says}
                                </span>
                              )}
                              <ArtistKey song={row.song} className="bw-num text-[14px] font-medium leading-[1.25] text-white/70" style={MONO} />
                            </span>
                        )}
                      </span>
                    </>
                  );
                }}
              />
            )}
            <AllSongsRow />
          </div>
          )}
        </section>
        </div>

        {skipUndo && !showLyrics && (
          <button
            type="button"
            data-skip-undo
            onClick={() => {
              haptic.tap();
              const at = songs.findIndex((x) => skipKey(x) === skipUndo.key);
              if (at >= 0 && isStruck(songs[at]) === skipUndo.skipped) live?.toggleSkip?.(at);
              setSkipUndo(null);
            }}
            aria-label={t(skipUndo.skipped ? '{title} skipped tonight, for everyone · Undo' : '{title} is back, for everyone · Undo', { title: skipUndo.title })}
            className={cn(UNDO_BAR, undoCell)}
          >
            <UndoWords accent={accentColor} text={t(skipUndo.skipped ? '{title} skipped tonight, for everyone · Undo' : '{title} is back, for everyone · Undo', { title: skipUndo.title })} />
          </button>
        )}
        {!laptopSong && !songOnly && undoBar(undoCell)}
        {/* Live v2, a song open: A's labelled transport (Prev · state · Next).
            In Laptop pose the deck carries it: one transport, not two. */}
        {v2Song && live && !laptop && (
          renderV2Transport({
            onOptions: v2Wide ? () => setOptionsOpen(true) : undefined,
            style: v2Layout === 'rail' ? { gridColumn: 2, gridRow: 3 } : undefined,
            className: '[@media(max-height:520px)_and_(min-width:600px)]:col-start-1 [@media(max-height:520px)_and_(min-width:600px)]:row-start-3 [@media(max-height:520px)_and_(min-width:600px)]:self-end',
          })
        )}
        {!v2Song && live && songs.length > 0 && (overSong || regiaOn) && renderV2Transport({ className: footerCell })}
        {/* Without Live v2 the count isn't part of Play. */}
        {regiaOn && live && !live.v2 && countButton}
        {/* Song steps: the leader's reach the whole band. */}
        {live && songs.length > 0 && !v2Song && !overSong && !regiaOn && (
          <div className={cn('@container relative shrink-0', footerCell)}>
          <StepHint show={stepHint.told} />
          {/* Narrow (a 360 phone, the Duo closed): Previous is its arrow and Next, the one pressed all night, takes the room. */}
          <div className={cn('grid gap-3', click && countButton ? 'grid-cols-[1fr_auto_auto_1fr] @max-[352px]:grid-cols-[48px_auto_auto_1fr] @max-[352px]:gap-2 @max-[264px]:grid-cols-2' : click || countButton ? 'grid-cols-[1fr_auto_1fr]' : 'grid-cols-2')}>
            <StepButton
              held={songPlays}
              at={current}
              disabled={current <= 0}
              onStep={() => stepSong(-1)}
              onShortPress={stepHint.tell}
              label={t('Previous song')}
              className={cn('flex items-center justify-center gap-2 min-h-14 rounded-[20px] bg-white/10 text-white bw-button-sm disabled:opacity-40', twoRows)}
            >
              {/* Closed Duo on its side: the left column is too narrow for the words. */}
              <ChevronLeft className="w-6 h-6 shrink-0" /> <span className={cn('[@media(max-height:520px)_and_(min-width:600px)_and_(max-width:760px)]:sr-only', click && countButton && '@max-[352px]:sr-only')}>{t('Prev')}</span>
            </StepButton>
            {click && (
              <StageClickButton
                bpm={currentSong?.bpm}
                running={clickRunning}
                following={clickRunning && !click.mine}
                hidden={clickHidden}
                onPress={pressClick}
                accent={accentColor}
              />
            )}
            {bandButton ?? countButton}
            <StepButton
              held={songPlays}
              at={current}
              disabled={!canNext}
              onStep={() => stepSong(1)}
              onShortPress={stepHint.tell}
              label={t('Next song')}
              className={cn('flex items-center justify-center gap-2 min-h-14 rounded-[20px] text-black bw-button-sm disabled:opacity-40', twoRows)}
              style={{ backgroundColor: accentColor }}
            >
              <span className="[@media(max-height:520px)_and_(min-width:600px)_and_(max-width:760px)]:sr-only">{t('Next')}</span> <ChevronRight className="w-6 h-6 shrink-0" />
            </StepButton>
          </div>
          </div>
        )}
      </div>
      {showClick && clickState && click && !(songOnly && !laptop) && (
        <StageClickFrame state={clickState} offset={click.offset} accent={accentColor} onDone={clickUi.onDone} follow={clickFollow} />
      )}
      {songOnly && !laptop && lyricsSong && (
        <VoiceAssignmentScope songId={lyricsSong.songId} setlistSongId={rehearsal ? undefined : lyricsSong.id} songTitle={lyricsSong.title} lyrics={lyricsContent.lyrics} songParts={lyricsSong.vocalParts} setlistParts={lyricsSong.setlistVocalParts} live>
        <StageSongOnly
          title={lyricsSong.title}
          index={Math.max(0, current)}
          count={inSetCount(songs)}
          spare={songs[Math.max(0, current)]?.spare}
          song={lyricsContent}
          view={songView}
          size={lyricsSize.size}
          semitones={semitones}
          songKey={lyricsKey}
          canPrev={!!live && current > 0}
          canNext={!!live && canNext}
          onStep={(d) => stepSong(d < 0 ? -1 : 1)}
          held={songPlays}
          leads={!!live?.isLeader}
          undo={undoBar('mx-4')}
          accent={accentColor}
          onShowAll={showAll}
          follow={follow}
          click={
            click || countButton ? (
              <div className="flex gap-3">
                {click && (
                  <StageClickButton
                    bpm={currentSong?.bpm}
                    running={clickRunning}
                    following={clickRunning && !click.mine}
                    hidden={clickHidden}
                    onPress={pressClick}
                    accent={accentColor}
                  />
                )}
                {countButton}
              </div>
            ) : undefined
          }
          clickFrame={
            showClick && clickState && click ? (
              <StageClickFrame state={clickState} offset={click.offset} accent={accentColor} onDone={clickUi.onDone} follow={clickFollow} />
            ) : undefined
          }
        />
        </VoiceAssignmentScope>
      )}
      {live?.countIn?.state?.on && (
        <StageCountInOverlay
          key={live.countIn.state.seq}
          state={live.countIn.state}
          offset={live.countIn.offset}
          file={countFileOf(songs.find((s) => s.id && s.id === live.countIn!.state!.songId) ?? currentSong, regia)}
          title={songs.find((s) => s.id && s.id === live.countIn!.state!.songId)?.title ?? currentSong?.title}
          accent={accentColor}
          canStop={live.countIn.mine}
          onStop={countUi.stop}
          // The stage manager's screen: the same places on its own copy of them.
          over={regiaFull ? (laptop ? undefined : sideways ? '[data-regia-full] [data-v2-strip]' : v2Layout === 'rail' ? '[data-regia-title]' : undefined) : songOnly && !laptop ? '.bw-song-only > div' : live.v2 && sideways && !laptop ? '[data-v2-strip]' : v2Layout === 'rail' ? '[data-v2-title-row]' : undefined}
          aside={!songOnly}
          firstChord={countFirst}
        />
      )}
      {hasOptions && (
        <StageOptionsSheet
          open={optionsOpen}
          onClose={() => setOptionsOpen(false)}
          onCountIn={
            live?.countIn
              ? () => {
                  setOptionsOpen(false);
                  setCountSheet(true);
                }
              : undefined
          }
          countAnyway={
            countForce
              ? {
                  reason: countForce.reason,
                  start: () => {
                    setOptionsOpen(false);
                    countForce.start();
                  },
                }
              : null
          }
          beat={
            (overSong || regiaOn) && click
              ? {
                  on: clickRunning && !clickHidden,
                  bpm: currentSong?.bpm,
                  press: () => {
                    setOptionsOpen(false);
                    pressClick();
                  },
                }
              : null
          }
          regia={optionsTop}
          full={
            phone
              ? {
                  on: full,
                  toggle: () => {
                    setOptionsOpen(false);
                    toggleFull();
                  },
                }
              : null
          }
          onExit={() => {
            setOptionsOpen(false);
            handleClose();
          }}
          accent={accentColor}
        />
      )}
      <CountInSheet
        open={countSheet}
        onClose={() => setCountSheet(false)}
        force={countForce}
        who={live?.v2 && bandId ? { value: countsIn, set: live.isLeader && (live.canEdit ?? true) ? function who(by: CountsIn) { if (!lockGate(() => who(by))) setCountsIn(by); } : undefined, failed: countsInFailed } : null}
      />
      <AnimatePresence>
        {summary && session && (
          <RehearsalSummaryDialog
            summary={summary}
            accentColor={accentColor}
            onResume={
              session.canControl
                ? () => {
                    closeSummary();
                    session.resume();
                  }
                : undefined
            }
            onClose={closeSummary}
            marks={notes ? marksToWrite(notes.controls).length : 0}
            onWriteMarks={notes ? () => noteSheets.setListOpen(true) : undefined}
          />
        )}
      </AnimatePresence>
      <ConfirmSheet
        open={takeAsk || (regiaAsks && !regiaAsksNobody)}
        title={t('Take the lead?')}
        body={
          live?.leaderName
            ? t('{name} leads now. They will be told, and the band follows you from this song.', { name: live.leaderName })
            : t('Another admin leads now. They will be told, and the band follows you from this song.')
        }
        confirmLabel={t('Take the lead')}
        cancelLabel={t('Cancel')}
        onConfirm={takeLeadNow}
        onCancel={cancelTake}
      />
      {live?.removed && (
        <span role="status" className="sr-only">
          {t('{title} was removed from the setlist', { title: live.removed })}
        </span>
      )}
      {takenShown && (
        <div
          role="status"
          className="fixed left-1/2 -translate-x-1/2 bottom-[calc(env(safe-area-inset-bottom)+96px)] z-[130] max-w-[calc(100vw-32px)] px-4 py-3 rounded-full bg-white text-black bw-label-sm shadow-lg"
        >
          {takenShown.name ? t('{name} took the lead', { name: takenShown.name }) : t('Another admin took the lead')}
        </div>
      )}
      <BwSheet
        open={audioAsk}
        onClose={stayInLive}
        title={t('Stop the band’s audio?')}
        tone="light"
        zIndex={188}
        footer={
          <div className="flex flex-col gap-2">
            <PillButton spoken={rehearsal ? t('Stay in rehearsal') : t('Stay in Live')} onClick={stayInLive}>{t('Stay')}</PillButton>
            <PillButton variant="outline" onClick={stopAndExit}>
              {t('Stop and exit')}
            </PillButton>
          </div>
        }
      >
        <p className="bw-body-md text-muted-foreground">{t('It’s playing to the mixer.')}</p>
      </BwSheet>
      <ConfirmSheet
        open={leaveAsk}
        title={rehearsal ? t('Leave rehearsal?') : t('Leave Live?')}
        body={
          runsForBand
            ? t('The beat light, the count-in and Play stop for the whole band.')
            : kind === 'rehearsal'
              ? t('You can open it again from the rehearsal.')
              : t('You can open it again from the gig.')
        }
        // L-B5 (243): staying is the main answer.
        stayFirst
        confirmLabel={runsForBand ? t('Stop and leave') : t('Leave')}
        cancelLabel={t('Stay')}
        onConfirm={leaveLive}
        onCancel={stayInLive}
        // Over the count-in (243) and the offline bar (187); under 190, where Back would no longer be the sheet's.
        zIndex={188}
      />
      {regiaFull && live && (
        <StageRegiaFull
          regia={regiaTimed!}
          songs={songs}
          rowKey={live.rowKey}
          current={Math.max(0, current)}
          skipped={live.skipped}
          place={place}
          offline={v2Offline ?? (bandCut && !unsure ? t('Offline') : null)}
          reach={reach}
          viewOf={savedViewOf}
          onView={(v, song) => {
            wordsOnce.end();
            pickView(v, song.digital, song.score ?? null);
          }}
          bigAvailable={!!live.v2 && follow.chords && follow.canFollow && lyricsHasChordsAny}
          big={bigChords}
          onBig={setBigChords}
          renderSong={renderRegiaSong}
          wordsFor={(song, i) => wordsOnce.has(wordsKey(song, i))}
          canAddSongs={live.canReorder && !!bandId}
          onAddSong={askExtra}
          onExit={() => setRegiaFullPref(false)}
          accent={accentColor}
          removed={!!live.removed}
          follow={follow}
          chordSource={chordSource}
          crew={crew}
          me={v2Me}
          bandKey={{ semitones, songKey: lyricsKey }}
          countHint={countHint}
          options={{
            size: { value: lyricsSize.size, min: lyricsSize.min, max: lyricsSize.max, step: lyricsSize.step },
            connection: { internet: live.connected && !appOffline, bluetooth: live.bluetooth === 'leading' || bleLinked(live.bluetooth) },
            connectionSays: <StageBleNoticeLine className="py-2" status={live.bluetooth} online={live.connected && !appOffline} isLeader={live.isLeader} followers={live.bluetoothFollowers} unsigned={live.bluetoothUnsigned} onFix={live.fixBluetooth} accentColor={accentColor} />,
            onClick: click ? pressClick : null,
            onCountIn: live.countIn ? () => setCountSheet(true) : null,
            leaderTools: live.v2 ? <V2LeaderTools follow={follow} accent={accentColor} /> : undefined,
            // In the apps this screen is always the whole one; in a browser its bars are still there.
            full: canBrowserFullScreen() ? { on: full, toggle: toggleFullV2 } : null,
          }}
          arrangementFor={(song) => arrangementRow(song.id && song.id === followSong?.id ? arrangementUi : arrangementOf(sheetSong(song)))}
          withNotes={bandId ? (song, node) => (
            <SongNotesScope song={song} bandId={bandId} still={follow.running} onBandNote={bandNoteOn(song)}>
              {node}
            </SongNotesScope>
          ) : undefined}
          role={live.isLeader ? null : v2Mode === 'own' ? t('On your own') : v2Mode === 'peeking' ? t('Looking') : live.leaderName ? t('Following {name}', { name: live.leaderName }) : t('Following')}
          followRow={followRow}
          away={regiaRuns ? null : { state: transport, onFollow: () => live.setFollowing(true), onStayOwn: () => live.setFollowing(false), leaderName: live.leaderName }}
          sync={regiaSync}
        />
      )}
      {arrSheet && (
        <ArrangementSheet
          open={arrOpen}
          onClose={() => setArrOpen(false)}
          songTitle={arrSheet.song.title}
          sections={arrSheet.written}
          order={arrSheet.order}
          songHas={arrSheet.song.arrangement != null}
          gigHas={arrSheet.song.setlistArrangement != null}
          trackHas={arrSheet.track}
          backingTrack={!!arrSheet.song.backingTrack}
          gigScope={!rehearsal && !!arrSheet.song.id}
          onSave={async (scope, value) => {
            if (lockGate()) return { error: new Error('locked') };
            const res = await saveArrangement({ scope, rowId: arrSheet.song.id, songId: arrSheet.song.songId, value });
            if (!res.error) {
              const key = scope === 'gig' ? arrSheet.song.id : arrSheet.song.songId;
              if (key) setArrSaved((prev) => ({ ...prev, [scope]: { ...prev[scope], [key]: value } }));
            }
            return res;
          }}
        />
      )}
      {regiaOn && why && !regiaFull && (
        <RegiaSheet
          failed={[why]}
          onRetry={() => {
            setWhy(null);
            void regia!.retry();
          }}
          onClose={() => setWhy(null)}
        />
      )}
      {regiaOn && (
        <RegiaExtraSheet
          open={extraOpen}
          bandId={bandId}
          inSetlist={inSetlist}
          notice={extraChanged ? t('The setlist changed meanwhile. Pick the song again.') : null}
          onPick={(song) => {
            setExtraOpen(false);
            setExtraChanged(false);
            // Changed meanwhile: the picker opens again on the latest setlist.
            void regia!.playExtra(song).then((r) => {
              if (r !== 'changed') return;
              setExtraChanged(true);
              clearTimeout(reopenExtra.current ?? undefined);
              reopenExtra.current = setTimeout(openExtraAgain, 1500);
            });
          }}
          onClose={() => {
            setExtraOpen(false);
            setExtraChanged(false);
          }}
          accent={accentColor}
        />
      )}
      {earlier && (
        <EarlierNotesSheet
          songId={earlierSong}
          title={songs.find((s) => s.songId === earlierSong)?.title ?? ''}
          earlier={earlier}
          onClose={() => setEarlierSong(null)}
        />
      )}
      {notes && (
        <NoteSheetsHost
          sheets={noteSheets}
          controls={notes.controls}
          songs={notes.songs}
          members={notes.members}
          currentSongId={songs[current]?.songId ?? null}
        />
      )}
    </motion.div>
    </ScoreWordsContext.Provider>
    </BandPlays.Provider>
  );
};

/** The words, in one column or two (Live and the stage manager's screen). */
const wordsColumns = (columns: number) =>
  columns === 2 ? 'w-full block columns-2 gap-x-12 pt-1 text-white [&>*]:break-inside-avoid [&>*]:mb-6' : 'w-full flex flex-col gap-6 pt-1 text-white';

/** "September skipped tonight, for everyone" and, at its end, what the tap does: Undo. */
const UNDO_BAR = 'self-center shrink-0 min-h-14 max-w-full px-5 py-2 rounded-[28px] border border-white/30 text-white flex items-center justify-between gap-5 text-left';
const UndoWords: React.FC<{ text: string; accent: string }> = ({ text, accent }) => {
  const at = text.lastIndexOf(' · ');
  return (
    <>
      <span role="status" className="bw-body-sm min-w-0 [overflow-wrap:anywhere]">
        {text.slice(0, at)}
      </span>
      <span className="bw-button-sm shrink-0" style={{ color: accent }}>
        {text.slice(at + 3)}
      </span>
    </>
  );
};


const saveLabel = (state: StageSaveState, t: ReturnType<typeof useT>, rehearsal: boolean) =>
  state === 'saving'
    ? t('Saving…')
    : state === 'error'
      ? t('Not saved')
      : state === 'waiting'
        ? t('Saved on this device')
        : state === 'saved'
          ? t('Saved')
          : rehearsal ? t('Rehearsal') : t('Live');

/**
 * Leader's live dot and status. `room`: the words it shows most of the time. A shorter "Offline" or
 * "Saved" keeps their room, or the row would go back beside the tabs and the song would move up a line.
 */
const LiveStatus: React.FC<{ on: boolean; label: string; room: string; accentColor: string }> = ({ on, label, room, accentColor }) => (
  <span className="flex items-center gap-2 bw-label-xs text-white/80 whitespace-nowrap min-w-0" role="status">
    <span
      aria-hidden
      className="w-2 h-2 rounded-full shrink-0"
      style={on ? { backgroundColor: accentColor } : { border: '1px solid rgba(255,255,255,0.6)' }}
    />
    <span data-room={room} className="grid min-w-0 after:content-[attr(data-room)] after:invisible after:h-0 after:overflow-hidden">
      <span className="truncate">{label}</span>
    </span>
    <LockSign />
  </span>
);

/** How long "Superstition skipped tonight · Undo" stays: longer than a song step's, it is read in the dark. */
const SKIP_UNDO_MS = 8000;
/** How long "Canal Street stopped. Press Play to start it again." stays. */
const UNDO_LOST_MS = 6000;

/** A phone held upright: Full screen is in Options there. */
const PHONE_SCREEN = '(max-width: 599px)';
function usePhoneScreen(): boolean {
  return React.useSyncExternalStore(
    (onChange) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const q = window.matchMedia(PHONE_SCREEN);
      q.addEventListener('change', onChange);
      return () => q.removeEventListener('change', onChange);
    },
    () => (typeof window !== 'undefined' && !!window.matchMedia ? window.matchMedia(PHONE_SCREEN).matches : false),
    () => false,
  );
}

/** A screen too short for the big Stage title over the Regia's player (the Duo closed is 678 px, an iPhone SE 667). */
const SHORT_SCREEN = '(max-height: 860px)';
function useShortScreen(): boolean {
  return React.useSyncExternalStore(
    (onChange) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => {};
      const q = window.matchMedia(SHORT_SCREEN);
      q.addEventListener('change', onChange);
      return () => q.removeEventListener('change', onChange);
    },
    () => (typeof window !== 'undefined' && !!window.matchMedia ? window.matchMedia(SHORT_SCREEN).matches : false),
    () => false,
  );
}

/**
 * My notes on a song: what I wrote and what I drew on it with my pencil, to be read, on this device only. The same in
 * Live and on the stage manager's screen. A song I never drew on has no layer over it; while the band plays nothing comes in or goes.
 */
const MyNotesScope: React.FC<{ song: React.ComponentProps<typeof PersonalLayerScope>['song']; still: boolean; onBandNote?: React.ComponentProps<typeof PersonalLayerScope>['onBandNote']; children: React.ReactNode }> = ({ song, still, onBandNote, children }) => {
  const bandMarked = useBandPencil(song?.id).length > 0;
  const marked = useMyMarks(song?.id).length > 0 || bandMarked;
  const was = useRef({ song: song?.id, marked });
  if (!still || was.current.song !== song?.id) was.current = { song: song?.id, marked };
  const has = was.current.marked;
  // None while the band plays: nothing comes in under the words being read (null holds off the band's too).
  const marks = useMemo(() => (has ? <MyMarks still={still} /> : still ? null : undefined), [has, still]);
  return (
    <PersonalLayerScope song={song} stage onBandNote={onBandNote}>
      <SongOverScope over={marks}>{children}</SongOverScope>
    </PersonalLayerScope>
  );
};
const SongNotesScope: React.FC<{ song: StageSong; bandId: string; still: boolean; onBandNote?: React.ComponentProps<typeof PersonalLayerScope>['onBandNote']; children: React.ReactNode }> = ({ song, bandId, ...rest }) => {
  const mine = useMemo(() => (song.songId ? { id: song.songId, band_id: bandId, title: song.title, lyrics: normalizeLyrics(song.lyrics) } : null), [song.songId, song.title, song.lyrics, bandId]);
  return <MyNotesScope song={mine} {...rest} />;
};

/** What this phone knows of the recording a count goes over: the phone that plays has this very file, and whether it sounds. */
const countFileOf = (song: StageSong | null | undefined, regia: StageRegia | undefined | null): CountFile => {
  const token = song ? drumsToken(song.trackPlan, song.audio, song) : null;
  return token && regia?.heard?.holds === token ? (regia.heard.playing ? 'playing' : 'ready') : 'none';
};

/** What it draws, and what hangs on it, knows whether this is a rehearsal (its words). */
export const StageMode: React.FC<StageModeProps> = (props) => (
  <AtRehearsal.Provider value={props.kind === 'rehearsal'}>
    {/* What Live draws, its sheets too, stays usable while BandWith is locked. */}
    <LiveLayerContext.Provider value={true}>
      <StageScreen {...props} />
    </LiveLayerContext.Provider>
    {TrackStatusLine && (
      <React.Suspense fallback={null}>
        <TrackStatusLine />
      </React.Suspense>
    )}
  </AtRehearsal.Provider>
);
