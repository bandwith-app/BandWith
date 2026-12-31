import { LinkedText } from '@/app/components/ui/LinkedText';
import { leftScroll, useLeftOpen } from '@/app/nav/leftOpen';
import { LearningCard, SetlistDisplay, songRow, SongWords } from '@/app/components/strong/SongRows';
import { EmptyState, NoMatch, SkeletonRows } from '@/app/components/ui/EmptyState';
import { Toggle } from '@/app/components/bw/Toggle';
import { Selector } from '@/app/components/bw/Form';
import { ActionAbout } from '@/app/components/bw/BottomAction';
import { canDraw, songShape } from '@/lib/songShape';
import { useBandMarks } from '@/lib/useBandMarks';
import { usesSeen } from '@/lib/services/deleteUses';
import { onDeviceAccountLeaves } from '@/lib/deviceAccount';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import React, { useLayoutEffect, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { raiseAboveOpenPanes, revealMenu, MENU_SCROLL_MARGIN } from '@/lib/raiseLayer';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Plus,
  X,
  Music2,
  Trash2,
  Loader2,
  Search,
  RefreshCw,
  Pause,
  Play,
  ListMusic,
  Check,
  Save,
  AlertTriangle,
  ChevronRight,
  Calendar,
  FileText,
  Upload,
  MessageSquare,
  Clock,
  AlertCircle,
  Pencil,
  Volume2,
  Copy,
  Users,
  Lock,
  ListChecks,
  ArrowDown,
} from '@/app/components/icons';
import { closePracticePage, keyInPractice, hasTrack, openPracticeReader, practiceNeighbour, PRACTICE_PAGE, practiceStep, resumePractice, setlistGoesOn, setSetlistGoesOn, setSongGoesOn, songGoesOn, startPractice, takePracticePage, updatePractice, usePracticeSession } from '@/lib/practiceSession';
import { keepNewer, useFollowSongFiles } from '@/lib/useFollowSongFiles';
import { songFilesChanged } from '@/lib/takenOffFiles';
import { MiniPlayerEndSpacer } from '@/app/components/ui/MiniPlayerEndSpacer';
import { haptic } from '@/lib/haptics';
import {
  countPendingSuggestions,
  openSongSuggestions,
  closeSongSuggestions,
  useSongSuggestionsScreen,
  openSuggestChange,
  SUGGESTIONS_CHANGED,
} from '@/lib/services/songSuggestions';
import { ultimateGuitarSearchUrl } from '@/lib/ultimateGuitar';
import { openLinkInApp } from '@/lib/openLink';
import { closeLyrics, currentLyricsDoc, openLyrics } from '@/lib/lyrics';
import { firstKeys } from '@/lib/services/rehearsalSubs';
import { asSongChart } from '@/lib/ireal';
import { LIST_TITLE } from '@/app/components/home/HomeLabel';
import { cn } from '@/app/components/ui/utils';
import { useBand } from '@/lib/BandContext';
import { useAuth } from '@/lib/AuthContext';
import { newLocalId } from '@/lib/sessionUser';
import { CHART_OFFLINE_MISSING, openBandChart } from '@/lib/bandChartOpen';
import { openChordEditor, SONG_SAVED } from '@/app/components/songs/ChordEditor';
import {
  getSong, getSongs, createSong, deleteSong, updateSong,
  getSetlists, getSetlist, createSetlist, deleteSetlist,
  replaceSetlistSongs, duplicateSetlist, bulkCreateSongs, deleteSongs, songsThere,
  getSongUsage, getUpcomingGigsForSetlists, updateSetlist } from '@/lib/services/songs';
import { deleteOp, stillGone, useDeleteRefused, withoutGone } from '@/lib/heldDeletes';
import { flushDeletes, scheduleDelete } from '@/lib/deferredDelete';
import { useAddToSetlist } from '@/app/components/songs/useAddToSetlist';
import { dismissAppToastSaying, showAppToast } from '@/lib/appToast';
import { needsDeleteConfirm, setlistDeleteText, songDeleteText } from '@/lib/deleteImpact';
import { DeleteChatSheet } from '@/app/components/chat/DeleteChatSheet';
import { PasteListSheet } from '@/app/components/songs/PasteListSheet';
import { looksBinary } from '@/lib/lrc';
import { analyzeSongList, decodeSongListBytes, NotTextError, SONG_LIST_ACCEPT, type AnalyzedSongList } from '@/lib/songListImport';
import { SongChecklistSheet } from '@/app/components/songs/SongChecklistSheet';
import { useConfirm } from '@/app/components/bw/Sheets';
import type { Song, Setlist, SetlistSong, SetlistState } from '@/lib/services/songs';
import { diffSetlist, entriesFromRows } from '@/lib/setlistChanges';
import { notifySetlistSaved } from '@/lib/services/setlistNotify';
import { PaneHead } from '@/app/components/bw/PaneHead';
import { ScreenHeader, IconButton, SearchField, BwSheet, ListRow } from '@/app/components/bw/Screen';
import { ToPractiseRow } from '@/app/components/songs/ToPractiseRow';
import { SiteSetlistCard } from '@/app/components/setlists/SiteSetlistSheet';
import { SITE_SETLIST_EVENT, siteAbout, siteAboutText } from '@/lib/siteSetlist';
import { NewBadge, useNewBadge } from '@/app/components/onboarding/NewBadge';
import { ConfirmSheet, OptionsButton, OptionsSheet } from '@/app/components/bw/Sheets';
import { LoadFailed, NoSignal, useNoSignal } from '@/app/components/bw/LoadFailed';
import { HubLayout, useHubShell, type HubTab } from '@/app/components/bw/HubLayout';
import { PillButton, PillField, FormError } from '@/app/components/bw/Form';
import { FilterRow } from '@/app/components/bw/FilterRow';
import { adoptSuggestionFiles, hasUnadoptedFiles, isStorageFullError, isStoredSongFile, openSongResource, songFilesFit, storageFullError, sweepAdoptedFiles } from '@/lib/services/songFiles';
import { formatHoursMinutes } from '@/lib/songGenres';
import { playerState, playTrack, togglePlay, usePlayerStatus } from '@/lib/audioPlayer';
import { SONG_GONE, SONG_NOT_ON_PHONE, SONG_NOT_READ } from '@/lib/practiceOpen';
import { useSongPageV2 } from '@/lib/songPageV2';
import type { SongInSetlist } from '@/lib/songPage/inSetlist';
import { farFrom, ownKeyOf, playedKeyOf, setShift } from '@/lib/songPage/setKeys';
import { withMyKeys } from '@/lib/songPage/setKeyOutbox';
import { givePlayerDock } from '@/lib/playerDock';
import { SetGlance } from '@/app/components/songs/reading/SetGlance';
import { useSetKeySaver } from '@/app/components/songs/reading/useSetKeySaver';
import { KeyTag, SetKeySheet, useSetKeySpoken } from '@/app/components/songs/reading/SetKey';
import { closeLyricsByHand, playsFrom, stopMusicForGood, useMusicBack, useMusicList, useMusicPage } from '@/lib/musicPlace';
import { useRailLayout } from '@/lib/deviceRegions';
import { useToPractisePage } from '@/lib/toPractisePage';
import { bandNotesChanged } from '@/app/components/event/useBandNotes';
import { layerIn } from '@/app/nav/navModel';
import { hubCovered, useNavOptional } from '@/app/nav/useNav';
import { useBeneath } from '@/app/nav/useBeneath';
import { t, useT } from '@/lib/i18n';
import { userMessage } from '@/lib/userError';
import { useSystemBack } from '@/lib/backStack';
import { besideList, paneMotion, useHubInFront, useHubWaits, waitsUnder, useRestingId, useRestingTouch } from '@/lib/restingPane';
import { useUnsavedGuard } from '@/lib/unsavedGuard';
import { UnsavedChangesSheet } from '@/app/components/bw/UnsavedChanges';
import { AcademyHelpButton } from '@/app/components/academy/AcademyHelpButton';
import { fetchBandPlan } from '@/lib/usePlan';
import { BandRequiredScreen } from '@/app/components/band/BandRequired';
import { useBandFeatures } from '@/lib/bandFeatures';
import { withoutSongs } from '@/lib/mySongs/lists';
import { allSetlists, useRepertoirePlace, type Place, type PlaceTarget } from '@/app/components/mysongs/RepertoirePlaces';
import { AllBandsList, failedWords, PlaceSongRow, SongOwnerRow, useAllBandsRows } from '@/app/components/mysongs/AllBandsList';
import { PlaceButton, PlaceChips, WhereSheet } from '@/app/components/mysongs/BandPicker';
import { mySongsChanged, stateOfLink } from '@/lib/services/mySongs';
import { asksOf, makeMyVersion, readWhole, UpdateBandsSheet, VersionsSheet, type VersionAsk } from '@/app/components/mysongs/SongVersions';
import { isOnlyMine } from '@/lib/mySongs/onlyMine';
import { dropSharing } from '@/lib/offline/keptActions';
import { versionsUnder, waitingLiveOrder, withWaitingOrder } from '@/lib/offline/liveOrderKept';
import { dropLiveOrder, LIVE_OUTBOX_EVENT } from '@/lib/liveOutbox';
import { changedParts } from '@/lib/mySongs/versions';
import { rowWith, versionsOf } from '@/lib/mySongs/oneList';
import { SongStateLine, mainLink } from '@/app/components/mysongs/state';
import { SongBandsSheet, SongStateRow } from '@/app/components/mysongs/SongBandsSheet';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { BringSheet } from '@/app/components/mysongs/BringSheet';
import { madeWithMark } from '@/lib/planText';
import { useSongBehind } from '@/app/components/songs/reading/useSongFull';
import { SongPage, type SongOpenAt } from '@/app/components/songs/SongPage';
import { OPEN_SONG_AT, REPERTOIRE_LIST, takeSongTarget } from '@/lib/songEdit';
import { lightAround, newestRows } from '@/lib/repertoireSpot';
import { askSpot, clearSpot, spotGone, spotGoneLine, useSpotAsk, useSpotLoaded, type SpotAsk } from '@/lib/spotlight';
import { AddSongSheet, type ManyInfo } from '@/app/components/songs/QuickAddSong';
import { bandFilesOf, withBandFiles } from '@/lib/mySongs/files';
import { songHeard } from '@/lib/songAudio';
import { SongAddPage } from '@/app/components/songs/editor/SongAddPage';
import { runGuarded } from '@/lib/unsavedGuard';
import { OfflineAudioCard } from '@/app/components/event/OfflineAudioCard';
import { SetlistSongs, SetlistSummary } from '@/app/components/setlist/SetlistSongs';
import { groupSets, hasMarks, headShown, inPlay, marksFields, setLabel } from '@/lib/setMarks';
import { exportSetlistPdf } from '@/lib/services/exportSetlist';
import { SongPicker, type PickedSong } from '@/app/components/ui/SongPicker';
import { addBlock, addSongsToSet, dropUnfilled, NEW_SPARES, moveSet, moveSongToSet, setNamesBySong } from '@/lib/setBlocks';
import { useSetUndo } from '@/app/components/ui/useSetUndo';
import { keepRepertoire, keptSetlist, readRepertoire, rowsInOrder, savedOrder, type KeptSetlist } from '@/lib/offline/repertoire';
import { setlistLine, setlistShown } from '@/lib/setlistSeconds';
import { beforeCutoff, createSetlistOrQueue, keptOnPhoneText, saveSetlistOrQueue, saveSongEditOrQueue, SEND_CUTOFF_MS, songsWithEdits, setlistsWithSaves, usePendingRepertoire, waitingSongEdit } from '@/lib/offline/repertoireQueue';
import { asEdited, draftOf } from '@/lib/songDraft';
import { enqueueMutation, getPendingMutations, removeQueuedMutations, type OfflineMutation } from '@/lib/offline/syncQueue';
import { WaitingChangesTag, OPEN_NOT_SAVED_EVENT } from '@/app/components/event/WaitingChangesTag';
import { isOfflineError } from '@/lib/offline/networkErrors';
import { useAlive } from '@/lib/useAlive';
import { useSuggestionsToReview } from '@/app/components/home/useAdminAsks';
import { looksLikeText, pickerAccept } from '@/lib/filePick';

const NO_ASKS: VersionAsk[] = [];
/** Readiness dots: 16 per row, one dot per song (scaled down past 48 songs). */
const READINESS_COLS = 16;
const READINESS_MAX = 48;
/** Told apart by their shape, in the color of the words: lime is only for the action and what is live. */
const READY_DOT = {
  ready: 'bg-current',
  learning: 'border-[1.5px] border-current',
  suggested: 'bg-[var(--dot-mid)]',
  other: 'bg-current opacity-20',
};

const ReadinessDots: React.FC<{ ready: number; learning: number; suggested: number; total: number }> = ({ ready, learning, suggested, total }) => {
  const scale = total > READINESS_MAX ? READINESS_MAX / total : 1;
  const n = Math.max(0, Math.round(total * scale));
  const r = Math.round(ready * scale);
  const l = Math.round(learning * scale);
  const s = Math.round(suggested * scale);
  const looks = Array.from({ length: n }).map((_, i) => READY_DOT[i < r ? 'ready' : i < r + l ? 'learning' : i < r + l + s ? 'suggested' : 'other']);
  return (
    <div className="grid gap-y-2.5 justify-between" style={{ gridTemplateColumns: `repeat(${READINESS_COLS}, 10px)` }} aria-hidden>
      {looks.map((look, i) => (
        <span key={i} className={cn('w-2.5 h-2.5 rounded-full', look)} />
      ))}
    </div>
  );
};


/** One song in the setlist editor (a song can only appear once, but rows need stable keys). */
interface EditorItem {
  uid: string;
  songId: string;
  /** The stored row this performance is (188 keeps it: notes, singers); none for a song just added. */
  rowId?: string;
  /** The key it is played in here only (330); none: the song's own. */
  key?: string | null;
}

let editorKeySeq = 0;
const newEditorKey = () => `new-${++editorKeySeq}`;

/** Renumber set numbers to 1, 2, 3… keeping their order (empty sets disappear). */
const compactSets = (sets: number[]): number[] => {
  const distinct = Array.from(new Set(sets)).sort((a, b) => a - b);
  return sets.map((n) => distinct.indexOf(n) + 1);
};

/** A set of the setlist being edited (SetBlocks). */
interface EditorBlock {
  uid: string;
  songs: EditorItem[];
  name?: string;
  spare?: boolean;
}

/** The blocks' own names and Spares, as a change to them is seen (366). */
const marksOfBlocks = (blocks: EditorBlock[]) => blocks.filter((b) => b.songs.length).map((b) => [b.name ?? null, !!b.spare]);

/** Translated reason, never the server's own text (src/lib/userError.ts). */
const errorText = (error: unknown, fallback: string) => userMessage(error ?? new Error(''), fallback);

interface SetlistManagerViewProps {
  onClose: () => void;
  /** No band (solo schedule): "Band required" offers this. */
  onCreateBand?: () => void;
  /** Setlists of a gig or a rehearsal in the next days: having their audio on the device comes first. */
  soonSetlists?: readonly string[];
  /** "New rehearsal" in a setlist's options (admins): the page that makes one, with these songs. */
  onNewRehearsal?: (bandId: string, songIds: string[], keys?: Record<string, string>) => void;
}

type ViewMode = 'songs' | 'setlists';

/** A song's page asked for from another place. */
interface CameFor {
  id: string;
  title: string | null;
  setlistId: string | null;
  /** That setlist is a gig's. */
  gig?: boolean;
  back?: () => void;
  practise?: boolean;
  start?: boolean;
}

// Row ids too: the same song twice swapped is a change (Codex r6 M1).
const editorSnapshot = (name: string, blocks: EditorBlock[]) => {
  const items = blocks.flatMap((b) => b.songs);
  const sets = blocks.flatMap((b, i) => b.songs.map(() => i + 1));
  return JSON.stringify([name.trim(), items.map((it) => it.songId), compactSets(sets), items.map((it) => it.rowId ?? null), marksOfBlocks(blocks)]);
};

/**
 * A list with an answer of the server in it that isn't the last one asked for. Over the kept copy (`copy`: its
 * rows as they were put on screen) it takes their place, and what was added or changed here since stays as it is.
 */
function overCopy<T extends { id: string }>(shown: T[], got: T[], copy: ReadonlySet<unknown> | undefined): T[] {
  const mine = shown.filter((x) => (copy ? !copy.has(x) : !got.some((s) => s.id === x.id)));
  return [...mine, ...got.filter((s) => !mine.some((x) => x.id === s.id))];
}

type SongFilter = 'all' | 'ready' | 'learning' | 'suggested';

/**
 * Songs of an imported list sent with no answer, by band, title and artist → the id made for each: the
 * same file picked again after Cancel asks for the same songs, never a second copy (audit of #725, M3).
 */
const importTried = new Map<string, string>();
onDeviceAccountLeaves(() => {
  importTried.clear();
});
const triedKey = (bandId: string, s: { title: string; artist?: string | null }) => JSON.stringify([bandId, s.title, s.artist ?? '']);

/** What a notification can ask for here. */
const REPERTOIRE_SPOTS = ['song', 'setlist'] as const;
type OwnAsk = SpotAsk & { id: string };
/** The last one opened: left and opened again by hand, the Repertoire doesn't open it once more. */
let openedAsk = 0;

const SET_KEY_DONE = 'bw-set-key-changed';

export const SetlistManagerView: React.FC<SetlistManagerViewProps> = ({ onClose, onCreateBand, soonSetlists, onNewRehearsal }) => {
  const t = useT();
  const { selectedBand, bands, isAdmin, refreshBands, loading: bandsLoading } = useBand();
  // No real band (src/lib/bandFeatures.ts): there is no band library to load,
  // ever. Songs only need a place to be kept: when the personal band exists,
  // this is one of the gates to lift.
  const bandFeatures = useBandFeatures();
  // A band account whose bands could not be loaded: no band is coming either.
  // (Only while the band list is still loading is the loader below right.)
  const bandsNotLoaded = bandFeatures && !selectedBand?.id && !bandsLoading && !bands?.length;
  const { user } = useAuth();
  // My songs (flag `my_songs`): this same screen, on a band's songs, on all my bands' together, or on mine.
  const places = useRepertoirePlace();
  const mine = places?.place === 'mine';
  const all = places?.place === 'all';
  /** What is open is mine: in My songs, or a song or setlist of mine opened from "All". */
  const own = mine || (!!places?.mineId && selectedBand?.id === places.mineId);
  const severalBands = (places?.bands.length ?? 0) > 1;
  /** Another version of the song on the page (`of`), looked at in its place: the list under it, and its place in a setlist, stay. */
  const [look, setLook] = useState<{ of: string; song: Song } | null>(null);
  const [versionsOpen, setVersionsOpen] = useState(false);
  /** Mine changed: the bands it could go to. */
  const [askBands, setAskBands] = useState<{ mine: Song; asks: VersionAsk[]; saved?: boolean } | null>(null);
  const [whereOpen, setWhereOpen] = useState<'song' | 'setlist' | null>(null);
  const [bringOpen, setBringOpen] = useState(false);
  /** My song's sheet about its bands; `about`: opened at that one. */
  const [bandsSheetFor, setBandsSheetFor] = useState<{ songId: string; about?: string } | null>(null);
  /** My version is being made from the band's song on the page. */
  const linksOf = (songId: string) => (places?.links ?? []).filter((l) => l.song_id === songId);
  // Setlists are written by admins only (migration 074); members read them.
  const canEditSetlists = isAdmin;
  const [viewMode, setViewMode] = useState<ViewMode>('songs');
  /** The band's songs as the server gave them, with the changes saved here since. */
  const [storedSongs, setSongs] = useState<Song[]>([]);
  const [setlists, setSetlists] = useState<KeptSetlist[]>([]);
  const [loading, setLoading] = useState(true);
  // The band whose songs were last loaded (also when it has none).
  const [songsFor, setSongsFor] = useState<string | null>(null);
  /** The band whose songs and setlists were both last read from the server, and when. */
  const [fresh, setFresh] = useState<{ bandId: string; at: number } | null>(null);
  // 317: songs and setlists made or saved with no signal, waiting on this phone (or refused).
  const pending = usePendingRepertoire(selectedBand?.id, user?.id);
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  /** As this phone shows them: with the changes that still wait to be sent. */
  const songs = useMemo(() => songsWithEdits(storedSongs, pending.edits), [storedSongs, pending.edits]);
  /** A waiting setlist deleted, during its Undo: hidden. */
  const [hiddenWaiting, setHiddenWaiting] = useState<Set<string>>(() => new Set());
  /** A waiting song opened: its sheet, to change it before it goes. */
  const [waitingSong, setWaitingSong] = useState<Song | null>(null);
  const shownSongs = useMemo(() => {
    const here = new Set(songs.map((s) => s.id));
    const extra = [...pending.songs, ...pending.refusedSongs].filter((s) => !here.has(s.id) && (here.add(s.id), true));
    return extra.length ? [...extra, ...songs] : songs;
  }, [songs, pending.songs, pending.refusedSongs]);
  /** Deleted here: a song leaves every setlist at once, in every place's lists, until they are read again without it. */
  const [deletedSongs, setDeletedSongs] = useState<ReadonlySet<string>>(() => new Set());
  /** The same, setlists too, for an answer that was asked for before it was deleted and comes after. */
  const deletedNow = useRef<ReadonlySet<string>>(new Set());
  const withoutDeleted = <T extends { id: string }>(what: 'song' | 'setlist', rows: T[]): T[] => withoutGone(what, rows).filter((r) => !deletedNow.current.has(r.id));
  const deletedHere = (id: string, deleted: boolean) => {
    deletedNow.current = new Set(deleted ? [...deletedNow.current, id] : [...deletedNow.current].filter((x) => x !== id));
    setDeletedSongs((prev) => (prev.has(id) === deleted ? prev : new Set(deleted ? [...prev, id] : [...prev].filter((x) => x !== id))));
    places?.hide(id, deleted);
  };
  const shownSetlists = useMemo(() => {
    const base = withoutSongs(setlistsWithSaves(setlists, pending.saves), deletedSongs);
    const here = new Set(base.map((s) => s.id));
    const extra = [...pending.setlists, ...pending.refusedSetlists].filter((s) => !here.has(s.id) && !hiddenWaiting.has(s.id) && (here.add(s.id), true));
    return extra.length ? [...extra, ...base] : base;
  }, [setlists, pending.saves, pending.setlists, pending.refusedSetlists, hiddenWaiting, deletedSongs]);
  /** "Waiting to send" / "Not saved" on a row. */
  const rowState = (id: string): 'waiting' | 'notSaved' | null =>
    pending.notSaved.has(id) ? 'notSaved' : pending.waiting.has(id) ? 'waiting' : null;
  const [searchQuery, setSearchQuery] = useState('');
  // Part U · U1.5 (b): the tablet hub shell (rail / top) and its status filter.
  const hubShell = useHubShell();
  const allRows = useAllBandsRows(places?.place === 'all' ? places : null, viewMode, searchQuery);
  /** Two columns: a song or a setlist is always beside the list (restingPane.ts). */
  const beside = hubShell === 'rail' || hubShell === 'book';
  const inFront = useHubInFront();
  const waits = useHubWaits('repertoire');
  /** The setlist that opened by itself there, until it is touched. */
  const [setlistByItself, setSetlistByItself] = useState<string | null>(null);
  const [songFilter, setSongFilter] = useState<SongFilter>('all');
  const [showAddSong, setShowAddSong] = useState(false);
  // What's new (Part N): "New" on Add song (title suggestions, #340) until it is opened.
  const addSongBadge = useNewBadge('add-song');
  useEffect(() => {
    if (showAddSong) addSongBadge.seen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showAddSong]);
  const [showAddSetlist, setShowAddSetlist] = useState(false);
  const [openSongId, setOpenSongId] = useState<string | null>(null);
  // Repertoire 2.0 (song_page_v2): an admin adds a song on the editor's own screen.
  const songPageV2 = useSongPageV2();
  const addOnPage = songPageV2 && isAdmin;
  /** Just added there: the list goes to it. */
  const [addedSongId, setAddedSongId] = useState<string | null>(null);
  // openSongAt (block 3): a song's page, or its editor at a step, asked from elsewhere.
  const [songOpenAt, setSongOpenAt] = useState<SongOpenAt>(null);
  /** The page asked for from somewhere else (a gig, Home, To practice): shown while it is read, and its Back is there. */
  const [cameFor, setCameFor] = useState<CameFor | null>(null);
  // Asked for again while a gig opened since covers it (two columns): it comes in front, as a new page. Set below.
  const [pick, setPick] = useState(0);
  const beneathRef = useRef(false);
  const bringToFront = () => {
    // What is being typed in it is asked about first, as when another one is tapped.
    if (beneathRef.current) runGuarded(() => setPick((n) => n + 1));
  };
  // A setlist on the song page (Repertoire 2.0): which song it is on is the practice session's to say.
  const cameForRef = useRef(cameFor);
  cameForRef.current = cameFor;
  useEffect(() => {
    // Another song opened in the list beside it: that one's Back is the list.
    if (cameFor && !cameFor.setlistId && openSongId && openSongId !== cameFor.id) setCameFor(null);
  }, [openSongId, cameFor]);
  const songPages = useSongPageV2();
  const laptop = useLaptopPose();
  const marks = useBandMarks();
  const practice = usePracticeSession();
  const [setPageOpen, setSetPageOpen] = useState(false);
  /** "Next song starts by itself" was changed, in the setlist's Options or on the song page: read again. */
  const [goesOnSet, setGoesOnSet] = useState(0);
  const setGoesOn = useCallback((setlistId: string | null | undefined, on: boolean) => {
    setSetlistGoesOn(setlistId, on);
    setGoesOnSet((n) => n + 1);
  }, []);
  const setSongOn = useCallback((setlistId: string, song: Parameters<typeof setSongGoesOn>[1], on: boolean) => {
    setSongGoesOn(setlistId, song, on);
    setGoesOnSet((n) => n + 1);
  }, []);
  const setPage = setPageOpen && practice?.page ? practice : null;
  /** The setlist's page goes over what is open, but never over its own song: Resume brings back both, the song first. */
  const songInFront = useRef(false);
  const undock = useRef<(() => void) | null>(null);
  songInFront.current = !!setPage;
  const raiseSetlist = useCallback((el: HTMLElement | null) => {
    if (!songInFront.current) raiseAboveOpenPanes(el);
  }, []);
  const closeSetPage = () => {
    closePracticePage();
    setSetPageOpen(false);
  };
  /** Something tapped in the list beside it: the setlist's song gives its place (it plays on, in the small player). */
  const leaveSetPage = (after: () => void) => {
    if (!setPage) {
      // Its setlist is still being read: it doesn't come over what was tapped meanwhile.
      if (cameFor?.setlistId) setCameFor(null);
      return after();
    }
    runGuarded(() => {
      closeSetPage();
      setCameFor(null);
      after();
    });
  };
  const closeSetPageRef = useRef(closeSetPage);
  closeSetPageRef.current = closeSetPage;
  // What is played may be one of My songs, or another band's than the one shown: the Repertoire goes there first.
  const goToSongsOf = (bandId: string | null | undefined, open?: PlaceTarget): boolean => {
    if (!places || !bandId || bandId === selectedBand?.id) return false;
    places.go(places.bands.some((b) => b.id === bandId) ? 'band' : 'mine', { bandId, open });
    return true;
  };
  const goToSongsOfRef = useRef(goToSongsOf);
  goToSongsOfRef.current = goToSongsOf;
  const practiceRef = useRef(practice);
  practiceRef.current = practice;
  const openSetFromRef = useRef<(from: CameFor) => Promise<void>>(async () => {});
  useEffect(() => {
    // The mini player's Lyrics, or Resume.
    const show = () => {
      if (!takePracticePage()) return;
      const s = practiceRef.current;
      goToSongsOfRef.current(s?.songs[s.index]?.band_id);
      setSetPageOpen(true);
    };
    show();
    window.addEventListener(PRACTICE_PAGE, show);
    return () => {
      window.removeEventListener(PRACTICE_PAGE, show);
      closePracticePage(true);
    };
  }, []);
  useEffect(() => {
    const take = () => {
      const target = takeSongTarget();
      if (!target) return;
      const from = target.page && (target.back || target.setlistId) ? { id: target.id, title: target.title ?? null, setlistId: target.setlistId ?? null, gig: target.gig, back: target.back, practise: target.practise, start: target.start } : null;
      setCameFor(from);
      closeSetPageRef.current();
      if (!from && goToSongsOfRef.current(target.bandId, { kind: 'song', id: target.id })) return;
      setSongOpenAt({ id: target.id, step: target.step, page: target.page });
      if (from?.setlistId) {
        void openSetFromRef.current(from);
        return;
      }
      setViewMode('songs');
      setOpenSongId(target.id);
      bringToFront();
    };
    take();
    window.addEventListener(OPEN_SONG_AT, take);
    return () => window.removeEventListener(OPEN_SONG_AT, take);
  }, []);
  // The song or setlist a notification is about (askSpot): opened at once, and lit, or said
  // to be gone, once the lists were read after the tap (`after`: the reads started before it).
  // (A gig's own setlist, with the gig's scope, is on the gig's page.)
  const asked = useSpotAsk(REPERTOIRE_SPOTS, 'repertoire');
  const askedRef = useRef(asked);
  askedRef.current = asked;
  // This screen says itself when one is gone; until then it is waited for.
  useSpotLoaded('song', false, 'repertoire');
  useSpotLoaded('setlist', false, 'repertoire');
  /** Resume brought this song or setlist back: gone meanwhile, it is said and the music stops. */
  const [returned, setReturned] = useState<string | null>(null);
  const [songSpot, setSongSpot] = useState<{ ask: OwnAsk; bandId?: string; after: number; ready?: true } | null>(null);
  const [setlistSpot, setSetlistSpot] = useState<{ id: string; rows: string[]; at: number } | null>(null);
  /** Reads of the lists started, and the last one that ended. */
  const readNo = useRef(0);
  const [lastRead, setLastRead] = useState<{ no: number; bandId: string; songs: boolean } | null>(null);
  /** One that couldn't be read: the screen's own Try again asks for it again. */
  const retryAsk = useRef<OwnAsk | null>(null);
  const openAskedRef = useRef<(ask: OwnAsk) => void>(() => {});
  // Before the effect that reads the band's lists: just opened, its first read is after the tap.
  useEffect(() => {
    if (!asked?.id || asked.at <= openedAsk) return;
    openedAsk = asked.at;
    openAskedRef.current(asked as OwnAsk);
    // Open for a while: what the notification says changed isn't in these lists yet.
    if (readNo.current) void fetchDataRef.current();
  }, [asked?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Its line; past the time a tap is waited for, said here. */
  const sayGone = (kind: 'song' | 'setlist') => (askedRef.current ? spotGone(kind) : setNotice({ text: spotGoneLine(kind), gone: true }));
  // A song's band notes (songs.notes), shown read-only.
  const [notesSong, setNotesSong] = useState<Song | null>(null);
  /** Feedback line above the lists (import results, failed actions). */
  // `action`: one button in the notice (the import's Undo).
  const [notice, setNotice] = useState<{ text: string; error?: boolean; /** Said by a failed load: gone with the next good one. */ load?: boolean; /** What a notification was about is gone: brought into view, the list may be scrolled. */ gone?: true; action?: { label: string; run: () => void } } | null>(null);
  const noticeRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (notice?.gone) noticeRef.current?.scrollIntoView?.({ block: 'center' });
  }, [notice]);
  const [addSetlistError, setAddSetlistError] = useState<string | null>(null);
  const [addingSetlist, setAddingSetlist] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  /** The setlist couldn't be read: saving would wipe its songs, so it is blocked. */
  /** What couldn't be read for this band, with no copy to show instead: said in the list's place (60). */
  const [notRead, setNotRead] = useState<{ bandId: string; songs: boolean; setlists: boolean } | null>(null);
  /** The band each list on screen belongs to (read from the server, or the copy kept here). */
  const listOf = useRef<{ songs?: string; setlists?: string }>({});
  /** The rows of the kept copy, while it is all that list has: an answer of the server takes their place. */
  const copyRows = useRef<{ songs?: Set<unknown>; setlists?: Set<unknown> }>({});
  const [editorLoadFailed, setEditorLoadFailed] = useState(false);
  /** The setlist as loaded (name, songs, sets), to tell unsaved edits apart. */
  const [editorBaseline, setEditorBaseline] = useState<string | null>(null);

  /** A delete that touches an upcoming gig asks first, with what it takes along (U2.5). */
  const [confirmDelete, setConfirmDelete] = useState<{ kind: 'song' | 'setlist'; id: string; title: string; body: string } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [newSetlistName, setNewSetlistName] = useState('');

  // Setlist editor state
  const [editingSetlistId, setEditingSetlistId] = useState<string | null>(null);
  const [editingSetlistName, setEditingSetlistName] = useState('');
  // An opened setlist reads first (Practice setlist for everyone); admins tap Edit to change it (case 51).
  const [setlistEditing, setSetlistEditing] = useState(false);
  /** The sets being edited, one block each (SetBlocks); an empty one lasts until Save. */
  const [editorBlocks, setEditorBlocks] = useState<EditorBlock[]>([]);
  /** Every song in play order, and each one's set number (as saved). */
  const { removeSong: removeEditorSong, removeSet: removeEditorSet, asBefore: asBeforeInSet, forget: forgetRemoved, close: closeRemovedToast } = useSetUndo<EditorItem, EditorBlock>(editorBlocks, setEditorBlocks);
  const editorItems = useMemo(() => editorBlocks.flatMap((b) => b.songs), [editorBlocks]);
  const editorSets = useMemo(() => editorBlocks.flatMap((b, i) => b.songs.map(() => i + 1)), [editorBlocks]);
  /** The song picker for this set (SongPicker, as in the gig). */
  const [editorPickerSet, setEditorPickerSet] = useState<string | null>(null);
  const [editorPickerOpen, setEditorPickerOpen] = useState(false);
  const [setlistEditorLoading, setSetlistEditorLoading] = useState(false);
  const [setlistEditorSaving, setSetlistEditorSaving] = useState(false);

  const alive = useAlive();
  /**
   * The band of the setlist in the editor, with your role there: a band changed
   * meanwhile never takes its draft, nor decides what you can do with it.
   */
  const bandNow = { id: selectedBand?.id, name: selectedBand?.name, isAdmin };
  const bandNowRef = useRef(bandNow);
  bandNowRef.current = bandNow;
  const editorBandRef = useRef(bandNow);
  if (editorBandRef.current.id === bandNow.id) editorBandRef.current = bandNow;
  /** Songs of the editor that aren't in the list: of its band after a change, or just added from its picker. */
  const [editorOwnSongs, setEditorOwnSongs] = useState<Song[]>([]);
  // A file removed or replaced, or a song deleted, here or by a bandmate, stops if it sounds.
  useFollowSongFiles(selectedBand?.id, listOf.current.songs === selectedBand?.id ? songs : null);
  const songsById = useMemo(() => new Map([...editorOwnSongs, ...shownSongs].map((s) => [s.id, s])), [editorOwnSongs, shownSongs]);
  const lastBandRef = useRef(selectedBand?.id);
  useEffect(() => {
    if (lastBandRef.current && lastBandRef.current !== selectedBand?.id) {
      // Nothing of the band left behind stays listed, also when the new one can't be read.
      setSongs([]);
      setSetlists([]);
      setSongsFor(null);
      setWaitingSong(null);
      if (editorDirty) {
        // Its own band's songs stay at hand (once: a third band's list isn't them).
        if (editorBandRef.current.id === lastBandRef.current) setEditorOwnSongs((prev) => [...prev, ...shownSongs]);
        setEditorPickerOpen(false);
        // Back in its own band: nothing to ask.
        setEditorLeaveAction(editorBandRef.current.id === selectedBand?.id ? null : () => closeSetlistEditor);
      } else if (editingSetlistId) closeSetlistEditor();
    }
    lastBandRef.current = selectedBand?.id;
    if (selectedBand?.id) {
      fetchData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on the band's change only
  }, [selectedBand?.id]);

  // My songs: a search result of the other place opens there.
  const openHere = places?.open;
  useEffect(() => {
    if (!openHere) return;
    setSearchQuery('');
    if (openHere.kind === 'setlist') {
      setOpenSongId(null);
      setViewMode('setlists');
      void openSetlistEditor(openHere.id);
      return;
    }
    setViewMode('songs');
    setOpenSongId(openHere.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each thing asked for
  }, [openHere]);

  // The song reader opened from a row belongs to Repertoire: leaving Repertoire
  // (Back, the Duo rail) closes it instead of leaving it over the next screen.
  useEffect(() => () => closeLyrics(), []);
  // U2.5: deletes still waiting for their Undo run as the screen closes.
  useEffect(() => () => void flushDeletes(), []);

  // Suggestions from members (108): admins see how many wait for them,
  // members how many of theirs are still waiting.
  const [mineWaiting, setMineWaiting] = useState(0);
  // The same count as on Home: what this device said yes to with no signal isn't waiting any more, here as in the list beside.
  const toAnswer = useSuggestionsToReview(isAdmin ? selectedBand?.id ?? null : null, '', user?.id);
  const pendingSuggestions = isAdmin ? toAnswer : mineWaiting;
  const suggestionsScreen = useSongSuggestionsScreen();
  const toPractisePage = useToPractisePage();
  useEffect(() => {
    const bandId = selectedBand?.id;
    if (!bandId) return;
    let alive = true;
    const refresh = (reloadSongs: boolean) => {
      if (!isAdmin) void countPendingSuggestions(bandId, user?.id).then((n) => alive && setMineWaiting(n));
      if (reloadSongs) void fetchData();
    };
    refresh(false);
    const onChange = () => refresh(true);
    // A chord edit or a song-page section changes one song: patch it here
    // rather than downloading every song (with lyrics) and every setlist again.
    const onSongSaved = (e: Event) => {
      const detail = (e as CustomEvent<{ id?: string; lyrics?: string; patch?: Partial<Song> } | undefined>).detail;
      if (!detail?.id || (typeof detail.lyrics !== 'string' && !detail.patch)) {
        refresh(true);
        return;
      }
      const { id, lyrics, patch } = detail;
      const next: Partial<Song> = { ...(patch ?? {}), ...(typeof lyrics === 'string' ? { lyrics } : {}) };
      setSongs((prev) => prev.map((s) => (s.id === id ? { ...s, ...next } : s)));
    };
    window.addEventListener(SUGGESTIONS_CHANGED, onChange);
    window.addEventListener(SONG_SAVED, onSongSaved);
    return () => {
      alive = false;
      window.removeEventListener(SUGGESTIONS_CHANGED, onChange);
      window.removeEventListener(SONG_SAVED, onSongSaved);
    };
  }, [selectedBand?.id, isAdmin, user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchDataRef = useRef<() => Promise<void>>(async () => {});
  const bandIdRef = useRef(selectedBand?.id);
  bandIdRef.current = selectedBand?.id;
  const fetchData = async () => {
    const bandId = selectedBand?.id;
    // A late call for a band left behind (a song saved after a switch): not this screen's lists.
    if (!bandId || bandIdRef.current !== bandId) return;
    const no = ++readNo.current;
    // Lists already on screen stay there while they are read again.
    const has = (what: 'songs' | 'setlists') => listOf.current[what] === bandId;
    if (!has('songs') || !has('setlists')) setLoading(true);
    // Another band's lists never stay on screen while, or after, this one's fail to load.
    if ([listOf.current.songs, listOf.current.setlists].some((of) => of && of !== bandId)) {
      listOf.current = {};
      copyRows.current = {};
      setSongs([]);
      setSetlists([]);
      // Or the emptied lists would be kept as that band's offline copy.
      setSongsFor(null);
      setFresh(null);
      setLastRead(null);
    }

    const asked = Promise.all([getSongs(bandId), getSetlists(bandId, { withRows: true })]);
    // The copy kept on this device first: no signal, or a weak one, and the
    // repertoire is there all the same (partner, 12-11).
    let answered = false;
    void asked.then(([a, b]) => (answered = !!a.data && !!b.data), () => undefined);
    const kept = has('songs') && has('setlists') ? null : await readRepertoire(user?.id, bandId);
    const here = () => alive.current && bandIdRef.current === bandId;
    if (kept && !answered && here()) {
      // Only where there is nothing yet: a list read since is newer than the copy.
      if (!has('songs')) {
        const rows = withoutDeleted('song', kept.songs);
        copyRows.current.songs = new Set(rows);
        setSongs(rows);
      }
      // A key changed here meanwhile (330) is in it from the start.
      if (!has('setlists')) {
        const rows = withoutDeleted('setlist', kept.setlists).map((s) => (s.rows ? { ...s, rows: withMyKeys(s.rows, kept.savedAt) } : s));
        copyRows.current.setlists = new Set(rows);
        setSetlists(rows);
      }
      listOf.current = { songs: bandId, setlists: bandId };
      setLoading(false);
    }
    const [songsRes, setlistsRes] = await asked;
    if (!here()) return;

    // Asked again since: a song added meanwhile isn't in this answer, so it never takes the place of a list on
    // screen. Only where there is none yet, or only the older copy kept here, it is shown, until the newer answer
    // comes (or if that one failed).
    if (no !== readNo.current) {
      const copy = copyRows.current;
      const gotSongs = has('songs') && !copy.songs ? null : songsRes.data;
      const gotSetlists = has('setlists') && !copy.setlists ? null : setlistsRes.data;
      if (gotSongs) {
        const was = copy.songs;
        setSongs((prev) => overCopy(prev, withoutDeleted('song', gotSongs), was));
        setSongsFor(bandId);
        listOf.current.songs = bandId;
        copy.songs = undefined;
      }
      if (gotSetlists) {
        const was = copy.setlists;
        setSetlists((prev) => overCopy(prev, withoutDeleted('setlist', gotSetlists), was));
        listOf.current.setlists = bandId;
        copy.setlists = undefined;
      }
      // What failed since was said over the copy: this is newer than that.
      if (gotSongs && gotSetlists) setNotice((n) => (n?.load ? null : n));
      if (listOf.current.songs === bandId && listOf.current.setlists === bandId) {
        setNotRead(null);
        setLoading(false);
      }
      return;
    }

    if (songsRes.data) {
      const got = withoutDeleted('song', songsRes.data);
      const copy = copyRows.current.songs;
      setSongs((prev) => keepNewer(prev, got, copy));
      setSongsFor(bandId);
      listOf.current.songs = bandId;
      copyRows.current.songs = undefined;
    }
    if (setlistsRes.data) {
      setSetlists(withoutDeleted('setlist', setlistsRes.data));
      listOf.current.setlists = bandId;
      copyRows.current.setlists = undefined;
    }
    if (songsRes.data && setlistsRes.data) setFresh({ bandId, at: Date.now() });
    const missing = { songs: !songsRes.data && listOf.current.songs !== bandId, setlists: !setlistsRes.data && listOf.current.setlists !== bandId };
    setNotRead(missing.songs || missing.setlists ? { bandId, ...missing } : null);
    // A list still on screen is an older one: said above it. Offline, the app already says so.
    const older = (missing.songs ? null : songsRes.error) || (missing.setlists ? null : setlistsRes.error);
    if (older && !isOfflineError(older)) {
      setNotice({ text: errorText(older, t('Could not load your songs and setlists')), error: true, load: true });
    } else if (songsRes.data && setlistsRes.data) setNotice((n) => (n?.load ? null : n));
    setLastRead({ no, bandId, songs: !!songsRes.data });
    setLoading(false);
  };
  fetchDataRef.current = fetchData;
  // One of them wasn't deleted after all: shown again once the lists are read.
  useDeleteRefused(async () => {
    deletedNow.current = stillGone(deletedNow.current);
    await fetchData();
    setDeletedSongs(stillGone);
  });

  // The website's setlist added, or taken back: the lists are read again.
  useEffect(() => {
    const again = () => void fetchDataRef.current();
    window.addEventListener(SITE_SETLIST_EVENT, again);
    return () => window.removeEventListener(SITE_SETLIST_EVENT, again);
  }, []);

  // 317: something waiting left the queue (sent, or a change of a song refused): the lists are read again.
  const waitingBefore = useRef<Set<string>>(new Set());
  useEffect(() => {
    const before = waitingBefore.current;
    waitingBefore.current = pending.waiting;
    const isNew = (id: string) => pending.refusedSongs.some((x) => x.id === id) || pending.refusedSetlists.some((x) => x.id === id);
    if ([...before].some((id) => !pending.waiting.has(id) && !isNew(id))) void fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on the queue's changes only
  }, [pending.waiting]);

  // What the server gave, with the changes made here since, kept for offline.
  useEffect(() => {
    if (!fresh || fresh.bandId !== selectedBand?.id || songsFor !== fresh.bandId) return;
    void keepRepertoire(user?.id, fresh.bandId, { songs: storedSongs, setlists, savedAt: fresh.at });
  }, [storedSongs, setlists, fresh, songsFor, selectedBand?.id, user?.id]);

  const handleAddSetlist = async () => {
    if (!selectedBand?.id || !newSetlistName.trim() || addingSetlist) return;
    setAddingSetlist(true);
    setAddSetlistError(null);

    // 317: its id is made here; with no signal (or no answer in 4 s) it waits on the phone.
    const bandId = selectedBand.id;
    const made = await createSetlistOrQueue({ bandId, name: newSetlistName.trim(), owner: user?.id });
    setAddingSetlist(false);
    const data = made.setlist ?? made.queued;

    if (made.error || !data) {
      setAddSetlistError(errorText(made.error, t('Could not create the setlist')));
      return;
    }
    // The band was changed meanwhile: it's in its own band's list, never opened in this one.
    if (bandIdRef.current !== bandId) {
      if (made.timedOut) showAppToast(t('No answer from the server. Saved on this device, it will be sent when the signal is back.'), 'info');
      setNewSetlistName('');
      setShowAddSetlist(false);
      return;
    }
    if (made.setlist) setSetlists(prev => [made.setlist!, ...prev]);
    // A waiting one is listed from the queue; the list shows it at once all the same.
    else if (made.queued) pendingRef.current = { ...pendingRef.current, setlists: [made.queued, ...pendingRef.current.setlists] };
    if (made.timedOut) showAppToast(t('No answer from the server. Saved on this device, it will be sent when the signal is back.'), 'info');
    setNewSetlistName('');
    setShowAddSetlist(false);
    // A new setlist is empty: open it and its song picker, so the next step
    // (adding songs) is right there instead of back on the list.
    if (await openSetlistEditor(data.id, { edit: true, name: data.name })) openEditorPicker(null);
  };

  /**
   * U2.5 · Undo instead of "Are you sure?": the song leaves the list now and
   * is deleted after 10 s (or as the screen closes / the app goes to the
   * background). Undo, or a delete that fails, puts it back where it was.
   * A song an upcoming gig plays (or whose use can't be checked) asks first,
   * naming the setlists and gigs that lose it.
   */
  const requestDeleteSong = async (song: Song) => {
    setOpenSongId(null);
    const [usage, had] = await Promise.all([getSongUsage(song.id), usesSeen('song', song.id)]);
    if (needsDeleteConfirm(usage ? usage.gigs : null)) {
      const hasFiles = isStoredSongFile(song.audio_url) || isStoredSongFile(song.chart_url);
      setConfirmDelete({ kind: 'song', id: song.id, title: t('Delete {title}?', { title: song.title }), body: songDeleteText(usage, hasFiles) });
      return;
    }
    const index = songs.findIndex((s) => s.id === song.id);
    setSongs((prev) => prev.filter((s) => s.id !== song.id));
    deletedHere(song.id, true);
    scheduleDelete({
      key: `song:${song.id}`,
      label: song.title,
      keep: deleteOp('song', song, song.title, had),
      run: () => deleteSongHere(song.id),
      // Not in the list of a band chosen since.
      restore: () => {
        deletedHere(song.id, false);
        // Its files are its own again, also with this screen gone.
        songFilesChanged(song.id, [], [song.audio_url, song.other_audio_url].filter(Boolean) as string[]);
        if (bandIdRef.current === song.band_id) setSongs((prev) => putBack(prev, song, index));
      },
    });
  };

  /** Deleted, with the change of it that may still wait on this phone (nothing left to write on). */
  const deleteSongHere = async (id: string) => {
    const res = await deleteSong(id);
    if (!res.error) await removeQueuedMutations((m) => m.type === 'edit_song' && m.payload?.songId === id);
    return res;
  };

  /** After "Delete" in the confirm: deleted now. */
  const handleDeleteSong = async (songId: string) => {
    const { error } = await deleteSongHere(songId);
    if (error) {
      // The song's page may cover the list: said over it (Dec 23).
      showAppToast(errorText(error, t('Could not delete the song')), 'error');
      return;
    }
    setSongs((prev) => prev.filter((s) => s.id !== songId));
    setEditorOwnSongs((prev) => prev.filter((s) => s.id !== songId));
    deletedHere(songId, true);
  };

  /**
   * An accepted suggested song's files go into the band's folders, as when
   * it is accepted in review: the member who suggested it can no longer
   * replace or delete them (audit 09 #5). A move that stopped half-way is
   * finished here too, once per song while the repertoire is open.
   */
  const adoptTried = useRef(new Set<string>());
  const adoptFiles = useCallback(async (song: Pick<Song, 'id' | 'audio_url' | 'chart_url'>) => {
    adoptTried.current.add(song.id);
    // Its approval still waits on this phone: the server would refuse. Tried once it is sent (the list is read again).
    if (await waitingSongEdit(song.id)) {
      adoptTried.current.delete(song.id);
      return;
    }
    const { refs, error } = await adoptSuggestionFiles(song);
    if (!alive.current) return;
    if (Object.keys(refs).length) setSongs((prev) => prev.map((s) => (s.id === song.id ? { ...s, ...refs } : s)));
    // No room in the band's storage: said (every retry would fail the same way).
    if (isStorageFullError(error)) setNotice({ text: error!.message, error: true });
  }, []);
  // Originals left by a move that could not delete them (recorded on the
  // server, 197), lapsed delete claims and unused copies: tidied once per
  // visit, once the songs are loaded, also when the band has none left (the
  // last one's file may be waiting). Several admins or devices at once are
  // safe: the server decides who repoints and what may be deleted.
  const swept = useRef<string | null>(null);
  useEffect(() => {
    if (!isAdmin) return;
    // (Not over the copy kept on the device: its files may have moved since.)
    if (songsFor === selectedBand?.id) for (const song of storedSongs) if (hasUnadoptedFiles(song) && !adoptTried.current.has(song.id)) void adoptFiles(song);
    const bandId = selectedBand?.id;
    if (bandId && songsFor === bandId && swept.current !== bandId) {
      swept.current = bandId;
      void sweepAdoptedFiles(bandId);
    }
  }, [storedSongs, songsFor, isAdmin, adoptFiles, selectedBand?.id]);

  /**
   * Admins move a suggested song to Learning / Ready (and back). With no
   * signal, or no answer in 4 s, the change waits on this phone ('queued' /
   * 'timedOut'). False when it wasn't written: said as a toast, since the
   * song's page covers the list (Dec 23). `quiet`: said by who asked instead
   * (the editor, above its Save: case 42).
   */
  const handleSetSongStatus = async (song: Song, status: Song['status'], how?: { quiet?: boolean }): Promise<boolean | 'queued' | 'timedOut'> => {
    const previous = song.status;
    const offline = !getIsNetworkOnline();
    // Accepting a suggested song whose files don't fit in the band's storage:
    // it stays suggested (its move would fail; Codex review of #295).
    if (!offline && previous === 'suggested' && status !== 'suggested'
        && hasUnadoptedFiles({ status, audio_url: song.audio_url, chart_url: song.chart_url })) {
      const fits = await beforeCutoff(songFilesFit(selectedBand?.id, [song.audio_url, song.chart_url]), Date.now() + SEND_CUTOFF_MS);
      if (fits.done && fits.value === false) {
        showAppToast(storageFullError(selectedBand?.id).message, 'error');
        return false;
      }
    }
    // Files move only once the new status is saved (not on the optimistic one).
    const adoptWaits = !adoptTried.current.has(song.id);
    adoptTried.current.add(song.id);
    const show = (to: Song['status']) => setSongs((prev) => prev.map((s) => (s.id === song.id ? { ...s, status: to } : s)));
    show(status);
    const loaded = asEdited(song);
    let result: Awaited<ReturnType<typeof saveSongEditOrQueue<void>>>;
    try {
      result = await saveSongEditOrQueue<void>({
        loaded,
        draft: { ...draftOf(loaded), status },
        owner: user?.id,
        send: async () => {
          const { error } = await updateSong(song.id, { status });
          if (error) throw error;
        },
      });
    } catch (error) {
      if (adoptWaits) adoptTried.current.delete(song.id);
      show(previous);
      if (!how?.quiet) showAppToast(errorText(error as Error, t('Could not update the song')), 'error');
      return false;
    }
    if ('queued' in result) {
      // Its files are adopted once the list is read with the new status.
      if (adoptWaits) adoptTried.current.delete(song.id);
      if (!how?.quiet) showAppToast(keptOnPhoneText(t, !!result.timedOut), 'info');
      return result.timedOut ? 'timedOut' : 'queued';
    }
    // An earlier failure is over.
    setNotice((n) => (n?.error ? null : n));
    if (status !== 'suggested' && hasUnadoptedFiles({ status, audio_url: song.audio_url, chart_url: song.chart_url })) void adoptFiles(song);
    return true;
  };

  const handlePlaySong = async (song: Song, fromList = false, setKey?: string | null) => {
    // A recording (uploaded file, Drive or any audio link) plays in the app's
    // mini player; only Spotify / YouTube open outside.
    if (song.audio_url) {
      if (fromList) playsFrom('songs', 'repertoire');
      void playTrack({ id: song.id, title: song.title, artist: song.artist, lyrics: song.lyrics, bandId: song.band_id, song, setKey: setKey ?? (song as { setKey?: string | null }).setKey }, song.audio_url);
      return;
    }
    const opened = await openSongResource([
      song.audio_url,
      song.spotify_id ? `https://open.spotify.com/track/${encodeURIComponent(song.spotify_id)}` : undefined,
      song.youtube_url,
    ]);
    if (!opened) setNotice({ text: t('Could not open this song. Check its recording or links.'), error: true });
  };

  // D-21: offline, the copy the gig's pack keeps; none here says offline, not "Try again".
  const handleOpenChart = async (song: Song) => {
    const r = await openBandChart(user?.id, song);
    if (r === 'offline-missing') setNotice({ text: t(CHART_OFFLINE_MISSING), error: true });
    else if (r === 'failed') setNotice({ text: t('Could not open the score. Try again.'), error: true });
  };

  const importInputRef = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const [repOptionsOpen, setRepOptionsOpen] = useState(false);
  const [setlistOptionsOpen, setSetlistOptionsOpen] = useState(false);
  const setImportStatus = (text: string, error = false) => setNotice({ text, error });

  // Song list from CSV/TXT (Excel, Numbers, Sheets, Notes) → a preview first
  // (partner 12-02: a .txt made ~120 songs named "a", "b"… straight away).
  const [importPreview, setImportPreview] = useState<{ fileName: string; bandId: string; list: AnalyzedSongList; ids: string[] } | null>(null);
  /** The import of the ticked songs failed: said in the preview, which stays (case 65). */
  const [importError, setImportError] = useState<string | null>(null);
  // Imported songs come in as Learning, to be checked; "Ready to play" is the band saying they already play them.
  const [importAsReady, setImportAsReady] = useState(false);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  // "Paste a list": the text stays until its songs are in (or another band is opened).
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState({ band: '', text: '' });
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmNode, confirm] = useConfirm();

  /** A list's text, from a file or pasted: its preview, or why there is none. */
  const previewList = (text: string, fileName: string, bandId: string): { text: string; error: boolean } | null => {
    const list = analyzeSongList(text, songs);
    if (list.songs.length === 0) {
      return list.duplicates.length > 0
        ? { text: list.duplicates.length === 1 ? t('1 song is already in your library.') : t('All {count} songs are already in your library.', { count: list.duplicates.length }), error: false }
        : { text: t('No songs found. Use one song per line or a CSV with a “title” column.'), error: true };
    }
    setNotice(null);
    setImportAsReady(false);
    setImportError(null);
    const ids = list.songs.map((s) => {
      const tried = importTried.get(triedKey(bandId, s));
      if (tried && !songs.some((x) => x.id === tried)) return tried;
      // That song is here, renamed since: this one is another song (and Undo must not touch that one).
      importTried.delete(triedKey(bandId, s));
      return newLocalId();
    });
    setImportPreview({ fileName, bandId, list, ids });
    return null;
  };

  const notASongList = () => t('This can’t be read as a song list. Use a text or CSV file.');

  const readPastedList = (text: string): string | null => {
    if (!selectedBand?.id || !isAdmin) return null;
    if (looksBinary(text)) return notASongList();
    const problem = previewList(text, '', selectedBand.id);
    if (!problem) setPasteOpen(false);
    return problem?.text ?? null;
  };

  const handleImportList = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedBand?.id || !isAdmin) return;
    if (file.size > 2 * 1024 * 1024) {
      setImportStatus(t('That file is too large for a song list (max 2 MB).'), true);
      return;
    }
    setImporting(true);
    try {
      // A phone offers every file (filePick.ts): a PDF or a picture read as text would become a list of nonsense.
      const text = decodeSongListBytes(await file.arrayBuffer());
      const problem = looksLikeText(text)
        ? previewList(text, file.name, selectedBand.id)
        : { text: t('Pick a song list exported from Excel, Numbers or Google Sheets (CSV), or a plain text list with one song per line, like “Superstition - Stevie Wonder”.'), error: true };
      if (problem) setImportStatus(problem.text, problem.error);
    } catch (err) {
      setImportStatus(err instanceof NotTextError ? notASongList() : errorText(err, t('Could not read that file')), true);
    } finally {
      setImporting(false);
    }
  };

  /** "Add n songs" in the preview: only the ticked ones, then Undo in the notice. */
  const confirmImport = async (ids: string[]) => {
    if (!importPreview) return;
    // The band the file was picked for, whatever band is open now.
    const { bandId } = importPreview;
    const picked = ids.map(Number).filter((i) => importPreview.list.songs[i]);
    const pickedIds = picked.map((i) => importPreview.ids[i]);
    // Sent before with no answer, from this file (here, or in a preview closed since): they may be in already.
    const keys = importPreview.list.songs.map((s) => triedKey(bandId, s));
    const triedIds = keys.map((k) => importTried.get(k)).filter((x): x is string => !!x);
    picked.forEach((i) => importTried.set(keys[i], importPreview.ids[i]));
    setBulkBusy(true);
    const { data, error } = await bulkCreateSongs(
      bandId,
      picked.map((i) => importPreview.list.songs[i]).map((p, n) => ({
        id: pickedIds[n],
        title: p.title,
        artist: p.artist,
        key: p.key,
        bpm: p.bpm,
        duration_seconds: p.duration,
        genre: p.genre,
        // The import is admin-only (button and RLS). Learning unless the admin says they are ready.
        status: importAsReady ? ('ready' as const) : ('learning' as const),
        priority: 'medium' as const,
      })) as Parameters<typeof bulkCreateSongs>[1],
      triedIds.length > 0,
    );
    setBulkBusy(false);
    if (error) {
      // The preview stays with the ticked songs, the error and Try again (case 65).
      setImportError(userMessage(error, t('Couldn’t import.')));
      return;
    }
    setImportError(null);
    setImportPreview(null);
    // In: the pasted text has done its job.
    if (!importPreview.fileName) setPasted({ band: '', text: '' });
    // After a retry, what is really in: the first try may have gone in, with what was ticked then. All of it is counted and undone.
    const sentIds = [...new Set([...triedIds, ...pickedIds])];
    const created = triedIds.length ? (await songsThere(sentIds)) ?? pickedIds : pickedIds;
    keys.forEach((k) => importTried.delete(k));
    const count = created.length;
    setNotice({
      text: count === 1 ? t('Imported {count} song.', { count }) : t('Imported {count} songs.', { count }),
      action: created.length
        ? {
            label: t('Undo'),
            run: () => void undoImport(created),
          }
        : undefined,
    });
    await fetchData();
  };

  const undoImport = async (ids: string[]) => {
    setNotice(null);
    const { deleted, error } = await deleteSongs(ids);
    if (error) setImportStatus(errorText(error, t('Could not delete the songs')), true);
    else setImportStatus(deleted === 1 ? t('Removed the imported song.') : t('Removed the {count} imported songs.', { count: deleted }));
    await fetchData();
  };

  /** "Delete songs" in the Repertoire options: tick many, confirm once. */
  const deleteManySongs = async (ids: string[]) => {
    const ok = await confirm({
      title: ids.length === 1 ? t('Delete 1 song?') : t('Delete {count} songs?', { count: ids.length }),
      body: t('They are removed from every setlist too, with their files. This can’t be undone.'),
      confirmLabel: ids.length === 1 ? t('Delete 1 song') : t('Delete {count} songs', { count: ids.length }),
      destructive: true,
      zIndex: 170,
    });
    if (!ok) return;
    setBulkBusy(true);
    const { deleted, error } = await deleteSongs(ids);
    setBulkBusy(false);
    setBulkDeleteOpen(false);
    if (error) setNotice({ text: errorText(error, t('Could not delete the songs')), error: true });
    else setNotice({ text: deleted === 1 ? t('Deleted 1 song.') : t('Deleted {count} songs.', { count: deleted }) });
    setOpenSongId(null);
    await fetchData();
  };

  const formatDuration = (seconds?: number) => {
    if (!seconds) return '-';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  /** A song being added beside the list gives its place to the row tapped, asking first about what is typed. */
  const leaveAddSong = (after: () => void) =>
    addOnPage && showAddSong
      ? runGuarded(() => {
          setShowAddSong(false);
          after();
        })
      : after();
  // 317: a waiting song opens its sheet (to change it before it goes); a refused one, the not-saved list.
  const openSongRow = (song: Song, open: boolean) => {
    leaveAddSong(() => leaveSetPage(() => showSongRow(song, open && !setPage)));
  };
  const showSongRow = (song: Song, open: boolean) => {
    // (A song of the band with a change waiting, or refused, opens as always.)
    if (pending.songs.some((x) => x.id === song.id)) setWaitingSong(song);
    else if (!storedSongs.some((x) => x.id === song.id) && pending.refusedSongs.some((x) => x.id === song.id)) window.dispatchEvent(new Event(OPEN_NOT_SAVED_EVENT));
    // A setlist open beside the list gives its place to the song (1), asking first about unsaved changes.
    else if (editingSetlistId) guardEditor(() => {
      closeSetlistEditor();
      setOpenSongId(song.id);
    });
    else if (open && beneathRef.current) bringToFront();
    // Beside its list the open one stays: there is no page without one.
    else setOpenSongId(open && !beside ? null : song.id);
  };

  // Added on the new page: the list goes to the new song, whatever was searched before. It looks
  // again a moment later, when the page has closed and the list has been read: until a tap or a scroll.
  useEffect(() => {
    if (!addedSongId || !shownSongs.some((s) => s.id === addedSongId)) return;
    const show = () => {
      const row = document.querySelector<HTMLElement>(`[data-song-row="${CSS.escape(addedSongId)}"]`);
      if (!row) return;
      const { top, bottom } = row.getBoundingClientRect();
      if (!row.contains(document.activeElement) || top < 0 || bottom > window.innerHeight) row.scrollIntoView({ block: 'center' });
      row.querySelector<HTMLElement>('[data-testid="rep-song-row"]')?.focus({ preventScroll: true });
    };
    const done = () => setAddedSongId(null);
    const ids = [window.setTimeout(show, 80), window.setTimeout(show, 700), window.setTimeout(done, 1500)];
    const hands = ['pointerdown', 'wheel', 'keydown'] as const;
    hands.forEach((h) => window.addEventListener(h, done, { passive: true, once: true }));
    return () => {
      ids.forEach((id) => window.clearTimeout(id));
      hands.forEach((h) => window.removeEventListener(h, done));
    };
  }, [addedSongId, shownSongs]);

  // Part U · U1.1: the one add action, pinned at the bottom once there is a list (empty: the card's button).
  const songsNotRead = notRead?.bandId === selectedBand?.id && !!notRead?.songs;
  const setlistsNotRead = notRead?.bandId === selectedBand?.id && !!notRead?.setlists;
  const listNotRead = viewMode === 'songs' ? songsNotRead : setlistsNotRead;
  const repCta = all ? places.one.length > 0 || places.bands.some((b) => typeof places.lists[b.id] === 'object') : !loading && (viewMode === 'songs' ? !listNotRead || shownSongs.length > 0 : canEditSetlists && (!listNotRead || shownSetlists.length > 0));
  const query = searchQuery.trim().toLowerCase();
  const statusFilter = hubShell && songFilter !== 'all' ? songFilter : null;
  const filteredSongs = shownSongs.filter(song =>
    (song.title.toLowerCase().includes(query) ||
      song.artist?.toLowerCase().includes(query)) &&
    // The status chips live in the tablet rail only; the phone lists every song.
    (!statusFilter || song.status === statusFilter)
  );

  // My songs: a search looks in both places, and each result says where it is.
  const elsewhere =
    places && query && viewMode === 'songs'
      ? places.others.filter((s) => s.title.toLowerCase().includes(query) || !!s.artist?.toLowerCase().includes(query))
      : [];

  const filteredSetlists = shownSetlists.filter(setlist =>
    setlist.name.toLowerCase().includes(query)
  );

  /** Nothing here with what was typed, or with the status chosen (found in the other place, that is shown instead). A list that didn't load says so. */
  const noMatch = viewMode === 'songs' ? (!!query || (!!statusFilter && shownSongs.length > 0)) && filteredSongs.length === 0 && elsewhere.length === 0 : !!query && filteredSetlists.length === 0;

  // Counted as the tabs count, with what waits on this phone: one number, not two (walk 5).
  const stats = useMemo(() => {
    const totalSongs = shownSongs.length;
    const totalDurationSeconds = shownSongs.reduce((acc, song) => acc + (song.duration_seconds || 0), 0);
    
    const readySongs = shownSongs.filter(s => s.status === 'ready').length;
    const learningSongs = shownSongs.filter(s => s.status === 'learning').length;
    const suggestedSongs = shownSongs.filter(s => (s as any).status === 'suggested').length;
    
    return {
      totalSongs,
      totalDuration: formatHoursMinutes(totalDurationSeconds),
      ready: readySongs,
      learning: learningSongs,
      suggested: suggestedSongs,
      totalSetlists: shownSetlists.length
    };
  }, [shownSongs, shownSetlists]);

  // ── Setlist Editor Logic ──

  // The load awaited now (a number per tap, not the setlist id), and the
  // setlist the editor holds. On iPad / Duo the list stays next to the
  // editor: tapping A then B must never let A's late answer fill B's editor,
  // or Save would write A over B (audit 09 #4); and A, B, A again must never
  // let the first A answer replace what the user typed after the second.
  const editorRequestRef = useRef(0);
  const [editorLoadedId, setEditorLoadedId] = useState<string | null>(null);
  // The setlist as loaded (saved only over it, 188) and, after a save found
  // it changed by someone else, what is stored now.
  const editorLoadedStateRef = useRef<SetlistState | null>(null);
  const [editorConflict, setEditorConflict] = useState<SetlistState | null>(null);

  // No signal: the copy kept on this device. Saving still compares with the server's (188).
  const keptRef = useRef({ userId: user?.id, bandId: selectedBand?.id });
  const shownSongsRef = useRef(shownSongs);
  shownSongsRef.current = shownSongs;
  keptRef.current = { userId: user?.id, bandId: selectedBand?.id };
  const getSetlistOrKept = useCallback(async (setlistId: string): Promise<Awaited<ReturnType<typeof getSetlist>> & { /** The copy on this device, maybe older than the server's. */ kept?: true }> => {
    const { userId, bandId } = keptRef.current;
    // 317: a setlist waiting to be sent (new, or saved with no signal): as it waits here.
    const p = pendingRef.current;
    const waitingNew = p.setlists.find((s) => s.id === setlistId);
    const saved = p.saves[setlistId];
    if (waitingNew || saved) {
      const kept = waitingNew ?? (bandId ? keptSetlist(await readRepertoire(userId, bandId), setlistId) : null) ?? setlists.find((s) => s.id === setlistId);
      if (kept) {
        const before = (kept as { songs?: SetlistSong[] }).songs;
        const rows = saved
          ? rowsInOrder(setlistId, saved.songs, before).map((r) => ({ ...r, id: r.id ?? '' }))
          : (waitingNew?.rows ?? []);
        const byId = new Map(shownSongsRef.current.map((s) => [s.id, s]));
        return { data: { ...kept, name: saved?.name ?? kept.name, songs: rows.map((r) => ({ ...r, song: byId.get(r.song_id) ?? (before?.find((x) => x.song_id === r.song_id) as { song?: Song } | undefined)?.song })) } as never, error: null };
      }
    }
    const copy = async () => (bandId ? keptSetlist(await readRepertoire(userId, bandId), setlistId) : null);
    if (!getIsNetworkOnline()) {
      const kept = await copy();
      if (kept) return { data: kept, error: null, kept: true };
    }
    const answer = await getSetlist(setlistId);
    if (answer.data || !isOfflineError(answer.error)) return answer;
    const kept = await copy();
    return kept ? { data: kept, error: null, kept: true } : answer;
  }, []);

  /** A song's options › Add to a setlist. */
  const setlistAdder = useAddToSetlist({
    setlists: shownSetlists,
    bandId: selectedBand?.id,
    userId: user?.id,
    openId: editingSetlistId,
    read: getSetlistOrKept,
    onAdded: (id, song, saved) =>
      setSetlists((prev) =>
        prev.map((sl) =>
          sl.id === id
            ? { ...sl, song_count: (sl.song_count ?? 0) + 1, total_duration_seconds: (sl.total_duration_seconds ?? 0) + (song.duration_seconds || 0), ...savedOrder(sl as KeptSetlist, saved?.rows, saved?.at ?? 0) }
            : sl,
        ),
      ),
  });

  /** The order made in Live that waits on this phone, as the open setlist shows it. */
  const liveOrderRef = useRef<{ setlistId: string; order: NonNullable<ReturnType<typeof waitingLiveOrder>> } | null>(null);

  /** One opening of the editor: reloading the same setlist goes on in it, closing it (or another one) ends it. */
  const openingRef = useRef(0);
  /** While the latest version is on its way: songs added meanwhile, put in it when it comes. */
  const addedMeanwhileRef = useRef<{ item: EditorItem; set: number | typeof NEW_SPARES }[] | null>(null);
  const namesRef = useRef(new Map<string, string>());
  namesRef.current = new Map(shownSetlists.map((x) => [x.id, x.name]));
  /** Opens a setlist in the editor; true once it has loaded and is still the one open. */
  const openSetlistEditor = useCallback(async (setlistId: string, opts?: { keepDraftUntilLoaded?: boolean; edit?: boolean; name?: string; /** From a notification: what to light, or that it's gone. */ ask?: OwnAsk; /** From Resume: gone, it is said too. */ back?: boolean }): Promise<boolean> => {
    setSetlistByItself(null);
    const request = ++editorRequestRef.current;
    // "Load the latest version": the draft stays until the latest version
    // has arrived; if it can't be fetched, nothing the user typed is lost.
    if (opts?.keepDraftUntilLoaded) {
      setEditorError(null);
      addedMeanwhileRef.current ??= [];
      const { data, error } = await getSetlist(setlistId);
      if (editorRequestRef.current !== request) return false;
      const meanwhile = addedMeanwhileRef.current ?? [];
      addedMeanwhileRef.current = null;
      if (!data || (data.id && data.id !== setlistId)) {
        setEditorError(errorText(error, t('Could not load this setlist')));
        return false;
      }
      applyLoadedSetlist(setlistId, data);
      for (const { item, set } of meanwhile) addToSet([item], set === NEW_SPARES ? set : null, set === NEW_SPARES ? -1 : set);
      setEditorConflict(null);
      return true;
    }
    openingRef.current += 1;
    addedMeanwhileRef.current = null;
    setEditorLoadedId(null);
    editorLoadedStateRef.current = null;
    setEditorConflict(null);
    setSetlistEditing(!!opts?.edit);
    setEditingSetlistId(setlistId);
    editorBandRef.current = bandNowRef.current;
    setEditorOwnSongs([]);
    // Its own name from the start: one that can't be loaded never wears the last one's.
    setEditingSetlistName(opts?.name ?? namesRef.current.get(setlistId) ?? '');
    setSetlistEditorLoading(true);
    setEditorPickerOpen(false);
    setEditorError(null);
    setEditorLoadFailed(false);
    setEditorBlocks([]);
    setEditorBaseline(null);

    const { data, error, kept } = await getSetlistOrKept(setlistId);
    // Opened again (this or another setlist), or closed, meanwhile: drop this answer.
    if (editorRequestRef.current !== request) return false;
    if (data && data.id && data.id !== setlistId) return false;
    if (data) {
      applyLoadedSetlist(setlistId, data);
      retryAsk.current = null;
      if (opts?.ask) setSetlistSpot({ id: setlistId, rows: kept ? [] : newestRows(data.songs, opts.ask.added), at: opts.ask.at });
    } else if ((opts?.ask || opts?.back) && (error as { code?: string } | null)?.code === 'PGRST116') {
      // Deleted since: its list, with a line that says so.
      closeSetlistEditor();
      if (opts.back) stopMusicForGood();
      sayGone('setlist');
      return false;
    } else {
      if (opts?.ask) {
        retryAsk.current = opts.ask;
        if (askedRef.current?.at === opts.ask.at) clearSpot();
      }
      setEditorError(errorText(error, t('Could not load this setlist')));
      setEditorLoadFailed(true);
    }
    setSetlistEditorLoading(false);
    return !!data;
  }, [t]);

  /** Into the set `uid`; reloading the setlist renames its sets: then the one in the same place. */
  function addToSet(items: EditorItem[], uid: string | null, index: number) {
    setEditorBlocks((prev) => {
      let list = prev;
      let into = uid;
      if (uid !== NEW_SPARES && !prev.some((b) => b.uid === uid)) {
        // By its place among the sets, never the Spares; a set they don't have is made again (366).
        const sets = prev.filter((b) => !b.spare);
        if (index >= sets.length && sets.length) {
          into = newEditorKey();
          list = addBlock<EditorBlock>(prev, { uid: into, songs: [] });
        } else into = sets[index]?.uid ?? null;
      }
      return addSongsToSet<EditorItem, EditorBlock>(list, into, asBeforeInSet(prev, items), () => ({ uid: newEditorKey(), songs: [] }));
    });
  }

  /** A setlist from the website: what came with it, the only text of a setlist shown. */
  const [fromSite, setFromSite] = useState<{ id: string; about: string; notes: Map<string, string> } | null>(null);
  const [allAbout, setAllAbout] = useState(false);
  const [removingAbout, setRemovingAbout] = useState(false);

  // A loaded setlist into the editor, in play order. A song played twice
  // (a reprise) stays twice.
  function applyLoadedSetlist(setlistId: string, data: NonNullable<Awaited<ReturnType<typeof getSetlist>>['data']>) {
    setEditorLoadedId(setlistId);
    forgetRemoved();
    const ordered = withMyKeys(data.songs)
      .slice()
      .sort((a, b) => ((a.set_number ?? 1) - (b.set_number ?? 1)) || (a.position - b.position) || String(a.id).localeCompare(String(b.id)));
    // Row by row, with who sings it: saved only over exactly this (188, Codex r6 M1).
    editorLoadedStateRef.current = {
      name: data.name,
      songs: ordered.map((s) => ({
        ...(s.id ? { id: s.id } : {}),
        song_id: s.song_id,
        set_number: s.set_number ?? 1,
        vocal_parts: (s as { vocal_parts?: unknown }).vocal_parts ?? null,
        ...(s.set_name ? { set_name: s.set_name } : {}),
        ...(s.spare ? { spare: true } : {}),
      })),
    };
    const about = (data as { description?: string | null }).description;
    setFromSite(siteAboutText(about, 0) !== null
      ? {
          id: setlistId,
          about: about!,
          notes: new Map(ordered.flatMap((s) => {
            const note = (s as { notes?: string | null }).notes?.trim();
            return s.id && note ? [[s.id, note] as [string, string]] : [];
          })),
        }
      : null);
    setAllAbout(false);
    setEditingSetlistName(data.name);
    // Its order changed in Live with no signal: as the gig and Live show it. (Saved here since, that save has its own.)
    const order = pendingRef.current.saves[setlistId] ? null : waitingLiveOrder(keptRef.current.userId, setlistId);
    liveOrderRef.current = order && { setlistId, order };
    const played = withWaitingOrder(ordered.map((s) => ({ ...s, setNumber: s.set_number ?? 1, setName: s.set_name ?? undefined, spare: !!s.spare })), order);
    // One out of the repertoire (archived) and still in this setlist is played, so it is shown.
    const here = new Set(shownSongsRef.current.map((s) => s.id));
    const beside = withoutGone('song', ordered.flatMap((s) => { const { song } = s as { song?: Song | null }; return song && !here.has(song.id) ? [song] : []; }));
    if (beside.length) setEditorOwnSongs((prev) => [...prev, ...beside]);
    const blocks: EditorBlock[] = groupSets(played, (s) => ({ n: s.setNumber, name: s.setName, spare: s.spare })).map((g) => ({
      uid: newEditorKey(),
      songs: g.items.map((s) => ({ uid: s.id || newEditorKey(), songId: s.song_id, ...(s.id ? { rowId: s.id } : {}), key: s.key ?? null })),
      ...(g.name ? { name: g.name } : {}),
      ...(g.spare ? { spare: true } : {}),
    }));
    setEditorBlocks(blocks);
    setEditorBaseline(editorSnapshot(data.name, blocks));
    setEditorLoadFailed(false);
  }

  // Setlist → PDF (share sheet on phones, download on the web).
  const [exportingPdf, setExportingPdf] = useState(false);
  const handleExportSetlistPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const { id: bandId, name: bandName } = editorBandRef.current;
      await exportSetlistPdf({
        name: editingSetlistName.trim() || 'Setlist',
        bandId,
        bandName,
        songs: editorRows.map(({ item, fullIndex, song }) => ({
          title: song.title,
          artist: song.artist,
          own: ownKeyOf(song),
          // The key this setlist plays it in.
          inSet: item.key,
          bpm: song.bpm,
          durationSeconds: song.duration_seconds,
          setNumber: editorSets[fullIndex] ?? 1,
          setName: editorBlocks[(editorSets[fullIndex] ?? 1) - 1]?.name,
          spare: editorBlocks[(editorSets[fullIndex] ?? 1) - 1]?.spare,
        })),
      });
    } catch {
      setEditorError(t('Could not export the setlist PDF. Try again.'));
    } finally {
      setExportingPdf(false);
    }
  };

  const closeSetlistEditor = () => {
    forgetRemoved();
    editorRequestRef.current += 1;
    openingRef.current += 1;
    addedMeanwhileRef.current = null;
    // Nothing left to ask about.
    setEditorLeaveAction(null);
    editorLoadedStateRef.current = null;
    setEditorConflict(null);
    setEditorLoadedId(null);
    setEditingSetlistId(null);
    setEditorPickerOpen(false);
    setEditorError(null);
    setEditorOwnSongs([]);
  };
  // Leaving the editor with changes not saved asks first.
  const editorDirty =
    !!editingSetlistId &&
    editorBaseline !== null &&
    editorSnapshot(editingSetlistName, editorBlocks) !== editorBaseline;
  // An order made in Live is sent, let go or made while its setlist is open here: read again, unless it is being changed.
  const quietEditor = useRef(false);
  quietEditor.current = !!editingSetlistId && editorLoadedId === editingSetlistId && !editorDirty && !setlistEditing && !setlistEditorSaving;
  useEffect(() => {
    const id = editingSetlistId;
    if (!id) return;
    const check = () => {
      const shown = liveOrderRef.current?.setlistId === id ? liveOrderRef.current.order : null;
      const order = pendingRef.current.saves[id] ? null : waitingLiveOrder(keptRef.current.userId, id);
      if (JSON.stringify(order?.rows) === JSON.stringify(shown?.rows)) return;
      if (quietEditor.current) {
        const request = editorRequestRef.current;
        void getSetlistOrKept(id).then(({ data }) => {
          if (data && quietEditor.current && editorRequestRef.current === request) applyLoadedSetlist(id, data);
        });
      }
    };
    window.addEventListener(LIVE_OUTBOX_EVENT, check);
    return () => window.removeEventListener(LIVE_OUTBOX_EVENT, check);
  }, [editingSetlistId, getSetlistOrKept]); // eslint-disable-line react-hooks/exhaustive-deps
  // What to do once the user leaves: just close, or open another setlist.
  const [editorLeaveAction, setEditorLeaveAction] = useState<null | (() => void)>(null);
  const leaveActionRef = useRef(editorLeaveAction);
  leaveActionRef.current = editorLeaveAction;
  const guardEditor = (after: () => void) => (editorDirty ? setEditorLeaveAction(() => after) : after());
  const requestCloseSetlistEditor = () => guardEditor(closeSetlistEditor);
  // The tab bar or the hub closing (iPad, Duo open) ask first too.
  const navCancel = useRef<(() => void) | null>(null);
  useUnsavedGuard(editorDirty, (proceed, cancel) => {
    navCancel.current?.();
    navCancel.current = cancel;
    setEditorLeaveAction(() => () => { closeSetlistEditor(); proceed(); });
  });
  // A notification's song or setlist: its page, over whatever is open here (its changes were asked about first).
  openAskedRef.current = (ask) => {
    retryAsk.current = null;
    setNotice(null);
    setSearchQuery('');
    setSongFilter('all');
    setSetlistSpot(null);
    if (setPage) closeSetPage();
    if (ask.kind === 'song') {
      if (ask.practise) bandNotesChanged(bandIdRef.current);
      if (editingSetlistId) closeSetlistEditor();
      setViewMode('songs');
      setOpenSongId(ask.id);
      setSongSpot({ ask, bandId: bandIdRef.current, after: readNo.current });
      return;
    }
    setSongSpot(null);
    setOpenSongId(null);
    setViewMode('setlists');
    void openSetlistEditor(ask.id, { ask });
  };
  /** Asked for again (Try again): from the start, as when it was tapped. */
  const askAgain = ({ kind, id, parts, added, practise }: OwnAsk) => askSpot({ kind, id, parts, added, practise }, { scope: 'repertoire' });
  const rereadEditor = () => {
    if (!editingSetlistId) return;
    if (retryAsk.current?.id === editingSetlistId) askAgain(retryAsk.current);
    else void openSetlistEditor(editingSetlistId, { edit: setlistEditing, name: editingSetlistName });
  };
  // No signal and no copy here: no fault to say; it is read by itself when the signal is back.
  const noSignalHere = useNoSignal(editorLoadFailed ? rereadEditor : undefined);
  const editorUnread = editorLoadFailed && noSignalHere;
  /** Nothing to light any more: it isn't waited for either. */
  const dropSongSpot = () => {
    if (songSpot && askedRef.current?.at === songSpot.ask.at) clearSpot();
    setSongSpot(null);
  };
  useEffect(() => {
    if (!songSpot || songSpot.ready) return;
    const { ask } = songSpot;
    // Another one was tapped: this effect runs again with it.
    if (asked && asked.at !== ask.at) return;
    const listed = songs.some((s) => s.id === ask.id);
    // Something else was opened meanwhile (here, or from another notification), the band
    // changed, or it took too long: it never opens or lights up later by itself.
    if (!asked || openSongId !== ask.id || viewMode !== 'songs' || editingSetlistId || (songSpot.bandId ?? selectedBand?.id) !== selectedBand?.id) {
      dropSongSpot();
      if (openSongId === ask.id && !listed) setOpenSongId(null);
      return;
    }
    if (!lastRead || lastRead.no <= songSpot.after || lastRead.bandId !== selectedBand?.id) return;
    if (listed) {
      // Not read again: its page, from an older list; nothing there to light as changed.
      if (lastRead.songs) setSongSpot({ ...songSpot, ready: true });
      else dropSongSpot();
      return;
    }
    setOpenSongId(null);
    if (lastRead.songs) {
      setSongSpot(null);
      sayGone('song');
      return;
    }
    dropSongSpot();
    // No list at all: the screen says so, and its Try again opens the song.
    if (songsNotRead) retryAsk.current = ask;
    else setNotice({ text: t('Could not load this song.'), gone: true, action: { label: t('Try again'), run: () => askAgain(ask) } });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- songsNotRead changes with lastRead
  }, [songSpot, asked?.at, openSongId, viewMode, editingSetlistId, lastRead, songs, selectedBand?.id, t]);
  // Its line (and its Try again) leaves once something else is opened, or with the band.
  useEffect(() => {
    // (Not by the setlist that is there by itself: the line is about the one that is gone.)
    if (!openSongId && (!editingSetlistId || editingSetlistId === setlistByItself)) return;
    retryAsk.current = null;
    setNotice((n) => (n?.gone ? null : n));
  }, [openSongId, editingSetlistId, setlistByItself]);
  useEffect(() => {
    retryAsk.current = null;
  }, [viewMode]);
  useEffect(() => {
    retryAsk.current = null;
    setNotice((n) => (n?.gone ? null : n));
  }, [selectedBand?.id]);
  // Lit once, when its page is there: the songs just added, else its name.
  const setlistPaneRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!setlistSpot || setlistSpot.id !== editingSetlistId || setlistEditorLoading) return;
    const pane = setlistPaneRef.current;
    if (!pane) return;
    const rows = setlistSpot.rows
      .map((id) => pane.querySelector(`[data-setlist-row="${id}"]`)?.closest<HTMLElement>('li'))
      .filter((el): el is HTMLElement => !!el);
    const title = pane.querySelector<HTMLElement>('h1');
    // Another notification tapped meanwhile has its own light.
    if (askedRef.current?.at === setlistSpot.at) lightAround(rows.length ? rows : title ? [title] : []);
    setSetlistSpot(null);
  }, [setlistSpot, editingSetlistId, setlistEditorLoading]);
  // Asked for by a notification while a song or a setlist is open here (its changes were asked about first).
  useEffect(() => {
    const showList = () => {
      setOpenSongId(null);
      if (editingSetlistId) closeSetlistEditor();
    };
    window.addEventListener(REPERTOIRE_LIST, showList);
    return () => window.removeEventListener(REPERTOIRE_LIST, showList);
  });
  // The music belongs to the page it was started from (musicPlace.ts): a song's, a setlist's, or this list.
  const rail = useRailLayout();
  const nav = useNavOptional();
  const covered = !!nav && (!layerIn(nav.top, 'repertoire') || hubCovered(nav, nav.top, 'repertoire'));
  // (What opened by itself is shown, not gone to: the music and Resume don't follow it.)
  const pageOpen = setPage?.setlistId ? `setlist:${setPage.setlistId}` : editingSetlistId && editingSetlistId !== setlistByItself ? `setlist:${editingSetlistId}` : viewMode === 'songs' && openSongId ? `song:${openSongId}` : null;
  const frontKey = nav?.top.detail && !nav.top.detail.own ? nav.top.detail.key : null;
  // On two columns a gig or a chat opened since is where that page was.
  const beneath = useBeneath(pageOpen && `${pageOpen}#${pick}`, frontKey) || !!suggestionsScreen || !!toPractisePage;
  beneathRef.current = !!pageOpen && beneath;
  const listAlone = !pageOpen && !beneath && !(rail.twoPane && frontKey);
  useMusicPage(covered ? null : pageOpen ? (beneath ? null : pageOpen) : listAlone ? 'songs' : null, { hub: 'repertoire', ready: !!setPage || (!!editingSetlistId && !setlistByItself) || !openSongId || songs.some((s) => s.id === openSongId) });
  useMusicList(rail.twoPane && !covered ? 'repertoire' : null);
  useSongBehind(covered || beneath);
  // Two columns: another song or setlist tapped in the list with the lyrics open over this one. It would
  // open under them, a tap that does nothing: they close, and the song plays on in the small player.
  const pageWas = useRef(pageOpen);
  useEffect(() => {
    const was = pageWas.current;
    pageWas.current = pageOpen;
    if (pageOpen && pageOpen !== was && currentLyricsDoc()) closeLyricsByHand();
  }, [pageOpen]);
  /** A song's page or a setlist's, open again: Resume, or Back from what was opened over the Repertoire. */
  const openAgain = (place: string) => {
    const [kind, id] = place.split(':');
    if (kind === 'setlist') {
      setOpenSongId(null);
      setViewMode('setlists');
      if (editingSetlistId !== id) void openSetlistEditor(id, { back: true });
      else setSetlistByItself(null);
      return;
    }
    if (editingSetlistId) closeSetlistEditor();
    setViewMode('songs');
    setOpenSongId(kind === 'song' ? id : null);
    setReturned(kind === 'song' ? id : null);
  };
  useMusicBack(openAgain);
  const mineNow = { scope: selectedBand?.id, ready: !!selectedBand?.id };
  useLeftOpen('repertoire', 'page', setPage?.back ? null : pageOpen, openAgain, mineNow);
  /** Asked for from a gig: its Back is still that gig. Nothing starts by itself again. */
  const sameSong = (a: CameFor, b: CameFor) => a.id === b.id && a.setlistId === b.setlistId;
  const quiet = (from: CameFor): CameFor => ({ ...from, practise: undefined, start: undefined });
  useLeftOpen('repertoire', 'from', cameFor?.setlistId ? null : cameFor, (from) => setCameFor(quiet(from)), { ...mineNow, same: sameSong });
  // A setlist's song, on the setlist's page.
  const setAt = setPage?.setlistId ? setPage.songs[setPage.index] : undefined;
  useLeftOpen<CameFor>('repertoire', 'set', setAt ? { id: setAt.id, title: setAt.title, setlistId: setPage!.setlistId!, gig: setPage!.gig, back: setPage!.back } : null, (from) => {
    setCameFor(from);
    void openSetFromRef.current(from);
  }, { ...mineNow, same: sameSong });
  useLeftOpen('repertoire', 'tab', viewMode, setViewMode, { inList: true });
  useLeftOpen('repertoire', 'search', searchQuery, setSearchQuery, { inList: true });
  useLeftOpen('repertoire', 'filter', songFilter, setSongFilter, { inList: true });
  useEffect(() => {
    if (!returned || !lastRead?.songs || lastRead.bandId !== selectedBand?.id) return;
    setReturned(null);
    if (openSongId !== returned || shownSongs.some((s) => s.id === returned)) return;
    setOpenSongId(null);
    stopMusicForGood();
    sayGone('song');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- looked at once, with the lists just read
  }, [returned, lastRead]);
  // Android Back and Escape leave the editor for the library, not the library itself.
  // Its song's page, in front of it, closes first: brought back by Resume, the setlist can come after it and be asked before.
  // Beside its list only the song's page over it and changes to it are steps back.
  useSystemBack(!!editingSetlistId && (!beside || !!setPage || setlistEditing || editorDirty), () => {
    if (setPage) return closeSongPage();
    return requestCloseSetlistEditor();
  });
  // A song row's menu is the top layer: Back and Escape close just the menu.

  /**
   * `over`: save over this state instead of the loaded one ("Save mine instead").
   * true: saved; 'conflict': changed meanwhile, nothing saved (the choice shows).
   */
  const saveSetlist = useCallback(async (over?: SetlistState): Promise<boolean | 'conflict'> => {
    if (!editingSetlistId || !editingSetlistName.trim() || setlistEditorSaving || editorLoadFailed) return false;
    // Only what was loaded for this very setlist is saved to it.
    if (editorLoadedId !== editingSetlistId) return false;
    setSetlistEditorSaving(true);
    setEditorError(null);
    closeRemovedToast();
    const name = editingSetlistName.trim();
    const sets = compactSets(editorSets);
    // Saved: on to what was tapped (from the question, or while it was being saved).
    const opening = openingRef.current;
    // What is saved here has the order made in Live: that one alone has nothing left to say.
    const liveOrder = liveOrderRef.current?.setlistId === editingSetlistId ? liveOrderRef.current.order : null;
    const orderSaved = () => {
      liveOrderRef.current = null;
      if (liveOrder && user?.id) dropLiveOrder(user.id, liveOrder);
    };
    const closeAndGo = (waiting = false) => {
      // Another setlist was opened meanwhile (nothing was changed here): it stays.
      if (openingRef.current !== opening) return;
      const go = leaveActionRef.current;
      const id = editingSetlistId;
      closeSetlistEditor();
      if (go) go();
      // Saved: the setlist itself, as the band sees it, with Play and its keys; not the list it was opened from.
      else if (!waiting) void openSetlistEditor(id, { name });
    };

    try {
      // Name, songs and count in one transaction (188): a failure or a lost
      // signal half-way leaves the setlist as it was, never empty.
      // Each performance names its row: the same song twice keeps each one's notes and singers.
      // The key on screen: written for a song just added (the server may give it the row, and the key, of the
      // one taken out), and for all of them when these are saved over somebody else's. A row that stays has its own.
      // Names and spares are sent when there is one, or there was: else the database keeps what it has (366).
      const loaded = editorLoadedStateRef.current;
      const sendMarks = hasMarks(editorBlocks.filter((b) => b.songs.length)) || !!(over ?? loaded)?.songs?.some((s) => s.set_name || s.spare);
      const blockOfItem = editorBlocks.flatMap((b) => b.songs.map(() => b));
      const rows = editorItems.map((it, i) => ({ ...(it.rowId ? { id: it.rowId } : {}), song_id: it.songId, set_number: sets[i] ?? 1, ...(it.rowId && !over ? {} : { key: it.key ?? null }), ...marksFields(blockOfItem[i] ?? {}, sendMarks) }));
      // Only over the setlist as loaded: another admin's songs are never dropped unseen.
      const asLoaded = over ?? loaded ?? undefined;
      const expected = asLoaded?.songs && sendMarks
        ? { ...asLoaded, songs: asLoaded.songs.map((s) => ({ ...s, set_name: s.set_name ?? null, spare: !!s.spare })) }
        : asLoaded;
      // 317: with no signal (or no answer in 4 s, or a song of it still waiting) it waits on the phone.
      const previousName = setlists.find((sl) => sl.id === editingSetlistId)?.name ?? editorLoadedStateRef.current?.name;
      const askedAt = Date.now();
      const res = await saveSetlistOrQueue({
        setlistId: editingSetlistId,
        bandId: editorBandRef.current.id ?? '',
        name,
        songs: rows.map((r) => ({ ...r, ...(songsById.get(r.song_id)?.title ? { title: songsById.get(r.song_id)!.title } : {}) })),
        ...(expected ? { expected } : {}),
        // The order made in Live may be on the server by now.
        ...(liveOrder ? { mine: versionsUnder(liveOrder) } : {}),
        previousName,
        owner: user?.id,
      });
      if (res.queued) {
        if (res.timedOut) showAppToast(t('No answer from the server. Saved on this device, it will be sent when the signal is back.'), 'info');
        orderSaved();
        setEditorConflict(null);
        // Its row in the list says that it waits to be sent.
        closeAndGo(true);
        return true;
      }
      const { error: songsError, conflict } = res;
      const previous = res.saved?.previous;
      const savedRows = res.saved?.rows;
      if (songsError) {
        setEditorError(errorText(songsError, t('Could not save the setlist')));
        return false;
      }
      if (conflict) {
        setEditorConflict(conflict);
        return 'conflict';
      }
      orderSaved();
      setEditorConflict(null);
      editorLoadedStateRef.current = {
        name,
        songs: (savedRows
          ? savedRows.map(({ id, song_id, set_number }) => ({ id, song_id, set_number }))
          : rows.map(({ song_id, set_number }) => ({ song_id, set_number }))
        ).map((s, i) => ({ ...s, ...(rows[i]?.set_name ? { set_name: rows[i].set_name } : {}), ...(rows[i]?.spare ? { spare: true } : {}) })),
      };
      const renamed = name !== (previousName ?? name);
      setSetlists(prev => prev.map(sl =>
        sl.id === editingSetlistId
          ? {
              ...sl,
              name,
              song_count: editorRows.length - editorBlocks.filter((b) => b.spare).reduce((n, b) => n + b.songs.length, 0),
              total_duration_seconds: editorBlocks.filter((b) => !b.spare).flatMap((b) => b.songs).reduce((sum, it) => sum + (songsById.get(it.songId)?.duration_seconds || 0), 0),
              // The order kept for offline: as saved, or read again next time.
              ...savedOrder(sl as KeptSetlist, savedRows, askedAt),
            }
          : sl
      ));
      // One push to the band with what changed (107).
      void notifySetlistSaved({
        setlistId: editingSetlistId,
        change: diffSetlist(entriesFromRows(previous ?? []), rows.map(r => ({ songId: r.song_id, setNumber: r.set_number }))),
        renamed,
      });
      closeAndGo();
      return true;
    } finally {
      setSetlistEditorSaving(false);
    }
  }, [editingSetlistId, editorLoadedId, editingSetlistName, editorItems, editorSets, editorBlocks, setlistEditorSaving, editorLoadFailed, setlists, songsById, user?.id, t, closeRemovedToast, openSetlistEditor]);
  const handleSaveSetlist = useCallback(() => saveSetlist(), [saveSetlist]);

  /**
   * U2.5: the setlist leaves at once; Undo (10 s) or a failed delete brings
   * it back. Attached to an upcoming gig (or unknown, offline): asks first.
   */
  const requestDeleteSetlist = async () => {
    if (!editingSetlistId) return;
    const id = editingSetlistId;
    // 317: a new setlist still waiting isn't on the server: it leaves the queue (after its Undo).
    const mine = (m: OfflineMutation) => (m.type === 'create_setlist' || m.type === 'save_setlist') && m.payload?.setlistId === id;
    const readMine = () => getPendingMutations().then((all) => all.filter(mine)).catch(() => null);
    // Of a band left meanwhile: `pending` is the new band's, the queue itself says.
    const ofOther = editorBandRef.current.id !== selectedBand?.id && !!(await readMine())?.some((m) => m.type === 'create_setlist');
    if (ofOther || pending.setlists.some((s) => s.id === id)) {
      // Out of the queue at once (the signal coming back can't send it meanwhile); Undo puts it back.
      const read = await readMine();
      if (!read) {
        setNotice({ text: t('Could not delete the setlist'), error: true });
        return;
      }
      const taken = read;
      setHiddenWaiting((prev) => new Set(prev).add(id));
      closeSetlistEditor();
      await removeQueuedMutations(mine);
      scheduleDelete({
        key: `setlist:${id}`,
        label: editingSetlistName.trim() || t('Setlist'),
        run: async () => ({ error: null }),
        restore: () => {
          void (async () => {
            // Every copy is tried; any back in the queue shows the row again (it will be sent).
            let failed: unknown = null;
            let back = 0;
            for (const m of taken) {
              try {
                await enqueueMutation(m.type, m.payload, undefined, { owner: m.payload?.owner ?? user?.id ?? null });
                back++;
              } catch (error) {
                failed = failed ?? error;
              }
            }
            if (failed) setNotice({ text: errorText(failed, t('Could not restore the setlist')), error: true });
            if (!back && taken.length) return;
            setHiddenWaiting((prev) => {
              const next = new Set(prev);
              next.delete(id);
              return next;
            });
          })();
        },
      });
      return;
    }
    const [{ data: gigs }, had] = await Promise.all([getUpcomingGigsForSetlists([id]), usesSeen('setlist', id)]);
    if (needsDeleteConfirm(gigs)) {
      setConfirmDelete({
        kind: 'setlist',
        id,
        title: t('Delete {name}?', { name: editingSetlistName.trim() || t('Setlist') }),
        body: setlistDeleteText(gigs),
      });
      return;
    }
    const index = setlists.findIndex((sl) => sl.id === id);
    const removed: Setlist | undefined = setlists[index];
    setSetlists((prev) => prev.filter((sl) => sl.id !== id));
    deletedHere(id, true);
    closeSetlistEditor();
    scheduleDelete({
      key: `setlist:${id}`,
      label: editingSetlistName.trim() || t('Setlist'),
      keep: deleteOp('setlist', removed ?? { id }, editingSetlistName.trim() || t('Setlist'), had),
      run: () => deleteSetlist(id),
      restore: () => {
        deletedHere(id, false);
        if (removed && bandIdRef.current === removed.band_id) setSetlists((prev) => putBack(prev, removed, index));
      },
    });
  };

  const confirmDeletion = async () => {
    const pending = confirmDelete;
    if (!pending || deleting) return;
    setDeleting(true);
    try {
      if (pending.kind === 'song') await handleDeleteSong(pending.id);
      else await handleDeleteSetlist(pending.id);
    } finally {
      setDeleting(false);
      setConfirmDelete(null);
    }
  };

  /** After "Delete" in the confirm: deleted now. */
  const handleDeleteSetlist = async (id: string) => {
    setEditorError(null);
    const { error } = await deleteSetlist(id);
    if (error) {
      setEditorError(errorText(error, t('Could not delete the setlist')));
      return;
    }
    setSetlists((prev) => prev.filter((sl) => sl.id !== id));
    deletedHere(id, true);
    closeSetlistEditor();
  };

  const handleEditorRemoveSong = (setUid: string, uid: string) =>
    removeEditorSong(setUid, uid, editorRows.find((r) => r.item.uid === uid)?.song.title ?? '');

  // Adding to a set: a song in another set moves here (a song is in a setlist once).
  // `opening`: the setlist it was picked for; one that ends after that was closed stays in the library only.
  const handleEditorAddSongs = (picked: PickedSong[], opening: number) => {
    const fresh = picked.filter((p) => p.id && !songsById.has(p.id));
    // One by one: a new song. Several together were ticked in the picker's list.
    if (picked.length === 1 && fresh.length) void readNewSong(fresh[0].id);
    if (openingRef.current !== opening) return;
    const items = picked.filter((p) => p.id).map((p) => ({ uid: newEditorKey(), songId: p.id }));
    const meant = editorPickerSet === NEW_SPARES || editorBlocks[editorPickerIndex]?.spare ? NEW_SPARES : editorPickerIndex;
    addedMeanwhileRef.current?.push(...items.map((item) => ({ item, set: meant })));
    addToSet(items, editorPickerSet, editorPickerIndex);
    // Just added to the library: its title now, the rest of it (lyrics, recording) when it's read.
    if (fresh.length) setEditorOwnSongs((prev) => [...prev, ...fresh.map((p) => ({ ...p, band_id: editorBandRef.current.id }) as unknown as Song)]);
  };
  /** A song just added to the library, read alone (never the whole list, which could undo a save made meanwhile). */
  const readNewSong = async (id: string) => {
    if (!getIsNetworkOnline()) return; // listed from the queue
    const { data } = await getSong(id);
    if (!data || !alive.current) return;
    if (data.band_id === bandIdRef.current) setSongs((prev) => (prev.some((x) => x.id === id) ? prev : [data, ...prev]));
    else if (data.band_id === editorBandRef.current.id) setEditorOwnSongs((prev) => [...prev, data]);
  };
  /** A copy of the saved setlist, opened: next week's set starts from this one. */
  const handleDuplicateSetlist = async () => {
    const id = editingSetlistId;
    if (!id) return;
    setSetlistOptionsOpen(false);
    if (navigator.onLine === false) {
      setEditorError(t('You’re offline. Duplicating a setlist needs a connection.'));
      return;
    }
    const name = t('{name} (copy)', { name: editingSetlistName.trim() });
    const { data, error } = await duplicateSetlist(id, name);
    if (error || !data) {
      setEditorError(errorText(error, t('Could not duplicate the setlist')));
      return;
    }
    setSetlists((prev) => [data, ...prev]);
    closeSetlistEditor();
    showAppToast(t('Setlist duplicated. You’re in the copy.'), 'success');
    void openSetlistEditor(data.id, { name });
    void fetchData();
  };

  /** The set "New set" made for the picker now open: closed with nothing picked, it goes. */
  const madeSetRef = useRef<string | null>(null);
  const closeEditorPicker = () => {
    const made = madeSetRef.current;
    madeSetRef.current = null;
    setEditorPickerOpen(false);
    setEditorBlocks((prev) => dropUnfilled(prev, made));
  };
  const openEditorPicker = (setUid: string | null) => {
    madeSetRef.current = null;
    setEditorPickerSet(setUid);
    setEditorPickerOpen(true);
  };
  const handleEditorNewSet = () => {
    const uid = newEditorKey();
    setEditorBlocks((prev) => addBlock<EditorBlock>(prev, { uid, songs: [] }));
    openEditorPicker(uid);
    madeSetRef.current = uid;
  };

  /** Editor rows whose song is in the library (with their position in `editorItems`). */
  const editorRows = useMemo(
    () =>
      editorItems
        .map((item, fullIndex) => ({ item, fullIndex, song: songsById.get(item.songId) }))
        .filter((r): r is { item: EditorItem; fullIndex: number; song: Song } => !!r.song),
    [editorItems, songsById],
  );
  const myLinks = places?.links ?? null;
  // My songs play the bands' recordings where they have none (326).
  const lentFiles = useMemo(() => new Map((myLinks ?? []).map((l) => [l.song_id, bandFilesOf(myLinks!.filter((x) => x.song_id === l.song_id))])), [myLinks]);
  const editorSongs = useMemo(
    () => {
      const reserve = new Set(editorBlocks.filter((b) => b.spare).flatMap((b) => b.songs.map((it) => it.uid)));
      return editorRows.map((r) => ({ ...songHeard(withBandFiles(r.song, lentFiles.get(r.song.id))), rowId: r.item.rowId, setKey: r.item.key, ...(reserve.has(r.item.uid) ? { spare: true } : {}) }));
    },
    [editorRows, editorBlocks, lentFiles],
  );
  /** For "Audio on this device": every song with a recording. */
  const audioFirst = !!editingSetlistId && !!soonSetlists?.includes(editingSetlistId);
  const editorAudio = useMemo(() => editorSongs.flatMap((s) => [s.audio_url, s.other_audio_url].filter((x, i) => x || !i).map((x) => ({ title: s.title, audio: x || undefined }))), [editorSongs]);

  /** Running time of the setlist, plus songs with no duration. */
  const editorTotals = useMemo(() => {
    let seconds = 0;
    let missing = 0;
    const reserve = new Set(editorBlocks.filter((b) => b.spare).flatMap((b) => b.songs.map((it) => it.uid)));
    for (const { item, song } of editorRows) {
      if (reserve.has(item.uid)) continue;
      const d = song.duration_seconds || 0;
      seconds += d;
      if (!d) missing += 1;
    }
    return { seconds, missing, count: editorRows.filter((r) => !reserve.has(r.item.uid)).length };
  }, [editorRows, editorBlocks]);

  /** "5 songs · 19 min" under a set's name. */
  const editorSetMeta = (items: EditorItem[]) => {
    const here = items.flatMap((it) => songsById.get(it.songId) ?? []);
    return setlistLine({ count: here.length, seconds: here.reduce((n, s) => n + (s.duration_seconds || 0), 0) }, t);
  };
  const pickingFor = openingRef.current;
  /** Admin of the setlist's own band. */
  const canEditThis = editorBandRef.current.isAdmin;
  const editorPickerIndex = editorPickerSet === NEW_SPARES
    ? editorBlocks.findIndex((b) => b.spare)
    : Math.max(0, editorBlocks.findIndex((b) => b.uid === editorPickerSet));
  // Reading the setlist (everyone) or changing it (admins, after Edit): case 51.
  // One that couldn't be loaded has nothing to change yet: Try again first.
  const editMode = canEditThis && setlistEditing && !editorLoadFailed;
  // The setlist drawn, while reading it. Not on the Duo as a laptop: its Display has the song playing (SetGlance).
  const strongSet = !editMode && editorRows.length > 0 && !(laptop && songPages);
  const editDeck = laptop && editMode;
  const editorDrawn = strongSet
    ? editorBlocks.flatMap((b, i) => (b.spare ? [] : b.songs).flatMap((it) => {
        const song = songsById.get(it.songId);
        return song ? [{ title: song.title, seconds: song.duration_seconds || 0, setNumber: i + 1, setName: b.name }] : [];
      }))
    : [];
  const editName = (
    <PillField
      label={t('Setlist name')}
      value={editingSetlistName}
      onChange={(e) => setEditingSetlistName(e.target.value)}
      placeholder={t('Setlist name')}
    />
  );
  // Setlist order: nothing to say about one that couldn't be loaded.
  const editSummary = !editorLoadFailed && <SetlistSummary drawn={editorDrawn} strong={strongSet} rows={editorTotals.count} total={editorTotals} said={songPages && !editMode && editorRows.length > 0} canEdit={canEditThis} opens={songPages} />;
  const editSave = (
    <div className="max-w-[40rem] w-full flex flex-col gap-3">
      {editorError && <FormError>{editorError}</FormError>}
      {editorConflict ? (
        <div className="flex flex-col gap-3" data-bar-panel>
          <p role="alert" className="bw-body-md flex gap-3 items-start">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
            <span className="min-w-0">
              {t('Someone else changed this setlist while you were editing. Your changes are still here, not saved yet.')}
            </span>
          </p>
          <p className="bw-body-sm text-muted-foreground">
            {t('Load the latest version to see their changes (yours are dropped), or save yours over theirs.')}
          </p>
          <div className="flex flex-wrap gap-2">
            <PillButton
              size="md"
              variant="outline"
              fullWidth={false}
              disabled={setlistEditorSaving}
              onClick={() => editingSetlistId && void openSetlistEditor(editingSetlistId, { keepDraftUntilLoaded: true, edit: true })}
            >
              {t('Load the latest version')}
            </PillButton>
            <PillButton
              size="md"
              variant="dark"
              fullWidth={false}
              loading={setlistEditorSaving}
              onClick={() => void saveSetlist(editorConflict)}
            >
              {t('Save mine instead')}
            </PillButton>
          </div>
        </div>
      ) : (
      <PillButton spoken={t('Save setlist')}
        onClick={handleSaveSetlist}
        loading={setlistEditorSaving}
        idle={!editorDirty}
        disabled={!editingSetlistName.trim() || editorLoadFailed || setlistEditorSaving || editorLoadedId !== editingSetlistId}
        icon={<Save className="w-[18px] h-[18px]" />}
      >
        {t('Save')}
      </PillButton>
      )}
    </div>
  );
  /** The website's lines under the title, as far as they still hold. */
  const aboutText = fromSite && fromSite.id === editingSetlistId
    ? siteAboutText(fromSite.about, editorBlocks.filter((b) => b.songs.length).length)
    : '';
  const removeAbout = async () => {
    const id = fromSite?.id;
    setRemovingAbout(false);
    if (!id) return;
    // The mark stays: the songs' notes are still the website's.
    const about = siteAbout(0, [], []);
    const { error } = await updateSetlist(id, { description: about });
    if (error) setEditorError(errorText(error, t('Could not save the setlist')));
    else {
      setFromSite((was) => (was?.id === id ? { ...was, about } : was));
      // The copy kept for offline too.
      setSetlists((prev) => prev.map((sl) => (sl.id === id ? { ...sl, description: about } : sl)));
    }
  };
  /** Practice setlist (case 51): its songs in order in the reader, the next one starting by itself (52). */
  const practiceSetlist = () => {
    if (!editorSongs.length) return;
    haptic.tap();
    if (songPages) return openSetAt(0, true);
    startPractice(editorSongs, 0, { name: editingSetlistName.trim() || t('Setlist'), setlistId: editingSetlistId });
  };
  /** The setlist on the song page, on one of its songs; `start`: it starts by itself, and so do the ones after it. */
  const openSetAt = (index: number, start = false) => {
    // The song already playing from this setlist: its page, the music goes on.
    if (!start && running?.page && running.index === index && playerState().track?.id === editorSongs[index]?.id) return openPracticeReader();
    startPractice(editorSongs, index, { name: editingSetlistName.trim() || t('Setlist'), setlistId: editingSetlistId, page: true, start });
    setSetPageOpen(true);
  };
  /** A gig's song, in the gig's setlist: read first (or the copy kept here); not in it any more, or not read: the song alone. */
  openSetFromRef.current = async (from) => {
    const { data } = await getSetlistOrKept(from.setlistId!);
    if (!alive.current) return;
    const rows = withMyKeys(data?.songs ?? [])
      .slice()
      .sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position || String(a.id).localeCompare(String(b.id)))
      .flatMap((r) => {
        const s = songsById.get(r.song_id) ?? (r as { song?: Song }).song;
        return s ? [{ ...s, rowId: r.id, setKey: r.key ?? null, setSingers: (r as { vocal_parts?: unknown }).vocal_parts ?? null, ...(r.spare ? { spare: true } : {}) }] : [];
      });
    // The Spares at the foot, whatever their number (an older app may have added a set after them).
    rows.sort((a, b) => Number(!!a.spare) - Number(!!b.spare));
    const index = rows.findIndex((s) => s.id === from.id);
    // Another one asked for, or its Back pressed, meanwhile.
    if (cameForRef.current?.id !== from.id || cameForRef.current.setlistId !== from.setlistId) return;
    if (!data || index < 0) {
      setCameFor({ ...from, setlistId: null });
      setViewMode('songs');
      setOpenSongId(from.id);
      return;
    }
    setOpenSongId(null);
    startPractice(rows, index, { name: data.name?.trim() || t('Setlist'), setlistId: from.setlistId, page: true, back: from.back, gig: from.gig,
      // From an event's page it looked like the show starting (E5): it says it is only for this person, and waits.
      start: from.start && 'tap' });
    setCameFor(null);
    setSetPageOpen(true);
  };
  // This setlist is the one being practiced (owner, 12-22: its button looked as if nothing had started):
  // the button pauses and resumes it, and its song is marked. Played to its end, it starts over.
  const running = !!practice && !practice.done && !!editingSetlistId && practice.setlistId === editingSetlistId ? practice : null;
  // While it plays, its page's bar is the player itself (MiniPlayer): one Pause, not two. Not under its song's page.
  const dockId = songPages && running && !setPage ? editingSetlistId : null;
  const playerDock = useCallback((el: HTMLElement | null) => {
    undock.current?.();
    undock.current = el && dockId ? givePlayerDock(el, dockId) : null;
  }, [dockId]);
  // Changed and saved while it is practiced: it goes on in the new order (from the next song, if the one playing was taken out).
  const practicedId = running && !editMode && editorLoadedId === editingSetlistId ? editingSetlistId : null;
  useEffect(() => {
    if (practicedId && editorSongs.length) updatePractice(practicedId, editorSongs, editingSetlistName.trim() || t('Setlist'));
  }, [practicedId, running?.index, editorSongs, editingSetlistName, t]);
  const playerStatus = usePlayerStatus();
  const practicePlays = playerStatus === 'playing' || playerStatus === 'loading';
  const practicedRow = running
    ? (editorRows[running.index]?.song.id === running.songs[running.index]?.id
        ? editorRows[running.index]
        : editorRows.find((r) => r.song.id === running.songs[running.index]?.id))?.item.uid
    : undefined;

  // ── Render ──

  const formatClock = (seconds?: number) => (seconds ? formatDuration(seconds) : '—');

  // One band's numbers (or mine): none for all my bands together, the line under the title has theirs.
  const repertoireCard = !all && !loading && !songsNotRead && !setlistsNotRead && (songs.length > 0 || setlists.length > 0) ? (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-[24px] p-5 bg-surface-inverse text-surface-inverse-foreground flex flex-col gap-4"
    >
      <h2 className="bw-label-sm">{mine ? t('My songs') : t('Band repertoire')}</h2>
      {/* Counts on the left, total playing time on the right */}
      <dl className="flex flex-wrap items-end gap-x-4 gap-y-3">
        {[
          { label: t('Songs'), value: stats.totalSongs },
          { label: t('Setlists'), value: stats.totalSetlists },
        ].map((s) => (
          <div key={s.label} className="flex flex-col gap-1">
            <dt className="bw-label-xs">{s.label}</dt>
            <dd className="bw-h2">{s.value}</dd>
          </div>
        ))}
        <div className="ml-auto flex flex-col gap-1 text-right">
          <dt className="bw-label-xs">{t('Total duration')}</dt>
          <dd className="bw-h2">{stats.totalDuration}</dd>
        </div>
      </dl>

      {stats.totalSongs > 0 && (
        <>
          <h3 className="bw-label-xs" aria-label={t('Status readiness: {ready} of {total} ready', { ready: stats.ready, total: stats.totalSongs })}>
            {t('Status readiness')}
          </h3>
          <ReadinessDots ready={stats.ready} learning={stats.learning} suggested={stats.suggested} total={stats.totalSongs} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {[
              { label: t('Ready'), value: stats.ready, look: READY_DOT.ready },
              { label: t('Learning'), value: stats.learning, look: READY_DOT.learning },
              { label: t('Suggested'), value: stats.suggested, look: READY_DOT.suggested },
            ].map((l) => (
              <span key={l.label} className="flex items-center gap-2 bw-label-sm">
                <span className={cn('w-2.5 h-2.5 rounded-full', l.look)} aria-hidden />
                {l.label} {l.value}
              </span>
            ))}
          </div>
        </>
      )}
    </motion.section>
  ) : null;

  const setlistsHere = all ? allSetlists(places.lists, places.bands, places.mineId).length : 0;
  // Walk 3-T T1: "All" is counted only once every place was read: with no signal it said 0, or a part.
  const allUnread = all && (places.mineState !== 'read' || places.bands.some((b) => typeof places.lists[b.id] !== 'object'));
  const songsInAll = !all || allUnread ? undefined : places.one.length;
  const setlistsInAll = !all || allUnread ? undefined : setlistsHere;
  const repertoireLine = all ? (
    !allUnread && (places.one.length || setlistsHere)
      ? [
          severalBands ? t('{count} bands', { count: places.bands.length }) : null,
          places.one.length === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: places.one.length }),
          setlistsHere === 1 ? t('1 setlist') : t('{count} setlists', { count: setlistsHere }),
        ]
          .filter(Boolean)
          .join(' · ')
      : undefined
  ) :
    // Totals only when both lists were read ("0 setlists" beside a list that failed).
    !loading && !songsNotRead && !setlistsNotRead && (songs.length > 0 || setlists.length > 0)
      ? [
          stats.totalSongs === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count: stats.totalSongs }),
          stats.totalSetlists === 1 ? t('1 setlist') : t('{count} setlists', { count: stats.totalSetlists }),
          stats.totalSongs > 0 ? t('{count} ready', { count: stats.ready }) : null,
          stats.totalDuration,
        ]
          .filter(Boolean)
          .join(' · ')
      : undefined;

  const setSong = setPage ? (songsById.get(setPage.songs[setPage.index]?.id) ?? (setPage.songs[setPage.index] as Song | undefined) ?? null) : null;
  // A key for this setlist only (330): on screen at once, here and on its page.
  const spokenKey = useSetKeySpoken();
  const [keyRow, setKeyRow] = useState<{ rowId: string; songId: string; setlistId: string | null; name: string } | null>(null);
  const showSetKey = (rowId: string, key: string | null) => {
    setEditorBlocks((prev) => prev.map((b) => (b.songs.some((x) => x.rowId === rowId) ? { ...b, songs: b.songs.map((x) => (x.rowId === rowId ? { ...x, key } : x)) } : b)));
    keyInPractice(rowId, key);
    // The copy kept for offline says it too.
    setSetlists((prev) => {
      const has = (sl: KeptSetlist) => sl.rows?.some((r) => r.id === rowId && (r.key ?? null) !== key);
      return prev.some(has) ? prev.map((sl: KeptSetlist) => (has(sl) ? { ...sl, rows: sl.rows!.map((r) => (r.id === rowId ? { ...r, key } : r)) } : sl)) : prev;
    });
  };
  // Said until it has been done once on this device: the framed keys are buttons to see.
  const [keyChanged, setKeyChanged] = useState(() => {
    try {
      return localStorage.getItem(SET_KEY_DONE) === '1';
    } catch {
      return false;
    }
  });
  const noteKeyChanged = () => {
    setKeyChanged(true);
    try {
      localStorage.setItem(SET_KEY_DONE, '1');
    } catch {
      // Private mode: only for this visit.
    }
  };
  const { change: changeSetKey, sendNow: sendSetKey } = useSetKeySaver(showSetKey);
  const keyInRow = (rowId: string) => editorItems.find((x) => x.rowId === rowId)?.key ?? practice?.songs.find((x) => x.rowId === rowId)?.setKey ?? null;
  const inSetlist = useMemo<SongInSetlist | null>(() => {
    if (!setPage) return null;
    const { songs: list, index, setlistId } = setPage;
    const name = setPage.name || t('Setlist');
    const of = (i: number) => {
      const s = list[i] && (songsById.get(list[i].id) ?? list[i]);
      return s ? { id: s.id, title: s.title, key: ownKeyOf(s), inSet: ownKeyOf(s) ? playedKeyOf(list[i].setKey, ownKeyOf(s)!) : null, bpm: s.bpm } : null;
    };
    const { rowId, id } = list[index] ?? {};
    // As on its row: after the last one nothing comes.
    const before = practiceNeighbour(setPage, -1);
    const after = practiceNeighbour(setPage, 1);
    const spare = !!list[index]?.spare;
    const ownAfter = !!setlistId && !!list[index] && !spare && after !== null && hasTrack(list[index]);
    return {
      name,
      index,
      total: inPlay(list).length,
      ...(spare ? { spare: true, backAt: after ?? undefined } : {}),
      key: list[index]?.setKey ?? null,
      // On another version of the song: not from there, the setlist plays the band's.
      changeKey: isAdmin && rowId && !look ? () => setKeyRow({ rowId, songId: id, setlistId: setlistId ?? null, name }) : undefined,
      gig: setPage.gig && rowId && !look ? { rowId, singers: list[index]?.setSingers } : undefined,
      prev: before === null ? null : of(before),
      next: after === null ? null : of(after),
      go: (dir, start) => void practiceStep(dir, { auto: start }),
      ended: () => void practiceStep(1, { auto: true, ended: true }),
      start: setPage.start ?? null,
      // A choice kept from when something came after it says nothing here.
      goesOn: ownAfter ? songGoesOn(setlistId, list[index]) : setlistGoesOn(setlistId),
      goesOnIsIts: ownAfter,
      setGoesOn: (on) => (ownAfter ? setSongOn(setlistId!, list[index], on) : setGoesOn(setlistId, on)),
    };
  }, [setPage, songsById, goesOnSet, setGoesOn, setSongOn, isAdmin, look, t]);

  /** On the rows of a setlist read here: what comes after a song with a backing track. The others have nothing of the kind. */
  const afterRow = (item: EditorItem) => {
    const song = songsById.get(item.songId);
    // After the last one, and after a spare, the setlist starts nothing by itself.
    const reserve = new Set(editorBlocks.filter((b) => b.spare).flatMap((b) => b.songs.map((x) => x.uid)));
    if (!songPages || editMode || !editingSetlistId || !song || !hasTrack(song) || reserve.has(item.uid) || [...editorRows].reverse().find((r) => !reserve.has(r.item.uid))?.item.uid === item.uid) return null;
    const there = { ...song, rowId: item.rowId };
    const on = songGoesOn(editingSetlistId, there);
    const Its = on ? ArrowDown : Pause;
    return (
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={t('After {song}, the next one starts by itself', { song: song.title })}
        data-after-song={item.rowId}
        onClick={() => {
          haptic.selection();
          setSongOn(editingSetlistId, there, !on);
        }}
        className="w-11 h-11 shrink-0 flex items-center justify-center"
      >
        {/* Framed as the key beside it: a button to see, and no word. */}
        <span className="w-7 h-7 rounded-full border border-muted-foreground/60 flex items-center justify-center" aria-hidden>
          <Its className="w-4 h-4" />
        </span>
      </button>
    );
  };

  // One song large, the others flat under it. Beside filters, only over the whole list.
  const learning = viewMode === 'songs' && !all && !mine && !searchQuery && (!hubShell || songFilter === 'all') ? shownSongs.filter((x) => x.status === 'learning') : [];
  // The first with a shape to show, else the first.
  const toLearn = learning.find((x) => x.duration_seconds && songShape(x)) ?? learning[0];
  const listScope = `${places?.place ?? ''} ${selectedBand?.id ?? ''} ${viewMode}`;
  const listReady = beside && !loading && !inFront;
  const isHere = (x: { id: string }) => songs.some((s) => s.id === x.id);
  /** Asked for by a notification, or brought back: these lists may not have it yet. */
  const songAwaited = (!!songSpot && !songSpot.ready) || !!returned || !!cameFor;
  // The open song isn't in the list just read: another band's, it closes; this one's, it was deleted elsewhere, and that is said.
  const openSeen = useRef<string | null>(null);
  const openListed = !!openSongId && songsFor === selectedBand?.id && songs.some((s) => s.id === openSongId);
  useEffect(() => {
    const here = `${selectedBand?.id} ${openSongId}`;
    if (openListed) openSeen.current = here;
    else if (openSongId && !songAwaited && !loading && lastRead?.songs && lastRead.bandId === selectedBand?.id && songsFor === selectedBand?.id) {
      setOpenSongId(null);
      if (openSeen.current === here) sayGone('song');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as the open one or the lists change
  }, [openSongId, openListed, songAwaited, loading, lastRead, songsFor, selectedBand?.id]);
  const restingSong = useRestingId({
    // A song being added has the column (it would stand over what is typed, turned flat again).
    on: listReady && viewMode === 'songs' && !editingSetlistId && !setPage && !cameFor && !(addOnPage && showAddSong),
    open: openSongId,
    keep: songAwaited,
    ids: songs.map((s) => s.id),
    first: (toLearn && isHere(toLearn) ? toLearn : all ? places.one.flatMap((r) => versionsOf(r)).find(isHere) : filteredSongs.find(isHere))?.id,
    scope: listScope,
  });
  useRestingTouch(!!restingSong, () => setOpenSongId(restingSong));
  const shownSongId = restingSong ?? openSongId;
  /** The suggestions, To practice, or a song being added, stand beside the list: no row of it is the one open. */
  const besideTaken = beside && (!!suggestionsScreen || !!toPractisePage || (addOnPage && showAddSong));
  // Closed from elsewhere (the Repertoire asked for again), it stays beside the list but not as it was left: not its
  // editor, nor playing on the whole window over the list.
  const lastOpen = useRef<string | null>(null);
  const closedTimes = useRef(0);
  if (restingSong && lastOpen.current === restingSong) closedTimes.current += 1;
  lastOpen.current = restingSong ? null : openSongId;
  const isSetlistHere = (x: { id: string }) => setlists.some((s) => s.id === x.id);
  const restingSetlist = useRestingId({
    on: listReady && viewMode === 'setlists' && !openSongId && !setPage && !cameFor,
    open: editingSetlistId,
    // (Its own page, with its songs and what is typed in it: a setlist not in the list yet stays.)
    keep: true,
    ids: setlists.map((s) => s.id),
    // The next gig's, else the first.
    first: (shownSetlists.find((s) => s.id === soonSetlists?.[0] && isSetlistHere(s)) ?? (all ? setlists[0] : filteredSetlists.find(isSetlistHere)))?.id,
    scope: listScope,
  });
  useRestingTouch(!!setlistByItself, () => setSetlistByItself(null));
  useLayoutEffect(() => {
    if (restingSetlist) {
      void openSetlistEditor(restingSetlist);
      setSetlistByItself(restingSetlist);
    } else if (setlistByItself && !beside && !setPage) {
      // Upright again, the list comes first.
      setSetlistByItself(null);
      if (editingSetlistId === setlistByItself && !editorDirty) closeSetlistEditor();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- as the one beside the list changes
  }, [restingSetlist, beside]);

  // (Of the place on screen: gone to My songs, or to another band, the page left behind never speaks for the new one.)
  const openSong = shownSongId ? songs.find((x) => x.id === shownSongId && (!x.band_id || !selectedBand?.id || x.band_id === selectedBand.id)) ?? null : null;
  /** The song the page was opened on; `pageSong`: the version of it on screen. */
  const pageOf = setPage ? setSong : openSong;
  const pageSong = look && look.of === pageOf?.id ? look.song : pageOf;
  const pageOfId = pageOf?.id;
  useEffect(() => {
    setLook(null);
    setVersionsOpen(false);
  }, [pageOfId]);
  /** Mine, whichever place the list under it shows. */
  const pageOwn = !!places && !!pageSong && (pageSong === pageOf ? own : !places.bands.some((b) => b.id === pageSong.band_id));
  // Its versions in my other bands: their lists are read once a song is opened.
  const wantsAll = !!pageOfId && !!places?.canAll;
  const readAll = places?.readAll;
  useEffect(() => {
    if (wantsAll) readAll?.();
  }, [wantsAll, readAll]);

  if (!mine && (!bandFeatures || bandsNotLoaded)) {
    return (
      <BandRequiredScreen
        onBack={onClose}
        backLabel={t('Go back')}
        overline={t('Songs & setlists')}
        title={t('Repertoire')}
        onCreateBand={onCreateBand}
        notLoaded={bandsNotLoaded}
        onRetry={() => void refreshBands?.()}
      />
    );
  }

  const repActions = (
    <>
      <AcademyHelpButton article={viewMode === 'songs' ? 'repertoire-overview' : 'setlists-and-sets'} />
      {/* Bulk import goes straight into the library: admins only.
          Members suggest one song at a time, reviewed by an admin. */}
      {/* Part U · U1.1: import is secondary (Options); the one add action is pinned at the bottom. */}
      {viewMode === 'songs' && isAdmin && !all && <OptionsButton disabled={importing} onClick={() => setRepOptionsOpen(true)} />}
    </>
  );

  /** All of them, mine or a band's. First on the page: it decides everything under it (HubLayout's `lead`; in landscape over the list). */
  const goPlace = (to: Place, bandId?: string) =>
    guardEditor(() =>
      leaveAddSong(() =>
        leaveSetPage(() => {
          if (to === 'all') places?.refresh();
          places?.go(to, { bandId });
        }),
      ),
    );
  const whoseSongs = places && places.band !== undefined ? <PlaceChips places={places} onPick={goPlace} /> : null;
  // Members suggest changes; admins review them (108).
  const hasSuggestions = viewMode === 'songs' && !all && !mine && (isAdmin ? pendingSuggestions > 0 : true);
  const toReview = pendingSuggestions === 1 ? t('1 to review') : t('{count} to review', { count: pendingSuggestions });
  const suggestionsLabel = isAdmin
    ? `${t('Suggestions from members')}, ${toReview}`
    : [t('My suggestions'), pendingSuggestions === 0 ? '' : pendingSuggestions === 1 ? t('1 waiting for the admin') : t('{count} waiting for the admin', { count: pendingSuggestions })].filter(Boolean).join(', ');
  const suggestionsPill = hasSuggestions ? (
    <button
      type="button"
      aria-label={suggestionsLabel}
      onClick={() => openSongSuggestions({ bandId: selectedBand?.id })}
      className="relative h-9 px-3 rounded-full border-[1.5px] border-foreground inline-flex items-center gap-2 bw-label-sm cursor-pointer after:absolute after:-inset-1.5 after:content-['']"
    >
      <MessageSquare className="w-4 h-4 shrink-0" aria-hidden />
      <span aria-hidden>{isAdmin ? toReview : t('My suggestions')}{!isAdmin && pendingSuggestions > 0 && ` · ${pendingSuggestions}`}</span>
    </button>
  ) : null;

  /** A row with an arrow, as it opens a page: not one more chip beside the choices above it. */
  const suggestionsRow = hasSuggestions && (
    <button
      type="button"
      aria-label={suggestionsLabel}
      onClick={() => openSongSuggestions({ bandId: selectedBand?.id })}
      className="w-full min-h-11 px-4 py-1 rounded-[20px] bg-card text-card-foreground flex items-center gap-3 text-left active:scale-[0.99] transition-transform"
    >
      <MessageSquare className="w-5 h-5 shrink-0" aria-hidden />
      <span className="flex-1 min-w-0 bw-body-md">{isAdmin ? t('Suggestions from members') : t('My suggestions')}</span>
      {pendingSuggestions > 0 && <span className="bw-label-sm shrink-0">{pendingSuggestions}</span>}
      <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
    </button>
  );

  const songStatusLabel = (status?: string | null) =>
    status === 'ready' ? t('Ready') : status === 'learning' ? t('Learning') : status === 'suggested' ? t('Suggested') : '—';

  /** Whose the song or setlist on screen is, when it isn't simply the open band's. */
  const notOpenBand = places && !own && (all || selectedBand?.id !== places.openBand?.id) ? selectedBand?.name : undefined;
  /** In "All" (or found from My songs): that thing's page, over the same list. */
  const openIn = (what: PlaceTarget, bandId: string) => guardEditor(() => leaveAddSong(() => places?.go(mine && places.band ? 'band' : 'all', { bandId, open: what })));
  // Said wherever there is more than one place it could go to.
  const addHere = () => (all ? setWhereOpen(viewMode === 'songs' ? 'song' : 'setlist') : viewMode === 'songs' ? setShowAddSong(true) : setShowAddSetlist(true));
  const addWords = viewMode !== 'songs' ? t('New setlist') : isAdmin || all || mine ? t('Add song') : t('Suggest');
  /** Which band's: said over the button, where a person has more than one. */
  const addTo = severalBands && !all && !mine && selectedBand ? (viewMode === 'songs' ? t('To {name}', { name: selectedBand.name }) : t('For {band}', { band: selectedBand.name })) : null;
  const addSpoken =
    viewMode === 'songs'
      ? mine
        ? t('Add to My songs')
        : severalBands && !all && selectedBand
          ? isAdmin ? t('Add song to {band}', { band: selectedBand.name }) : t('Suggest a song to {band}', { band: selectedBand.name })
          : isAdmin || all ? t('Add song') : t('Suggest a song')
      : severalBands && !all && !mine && selectedBand
        ? t('New setlist for {band}', { band: selectedBand.name })
        : t('New setlist');
  /** Over the page's name: the band's, on the band's songs; My songs and all the bands' together have none. */
  const overBand = mine || all ? undefined : selectedBand?.name;
  const addButton = (variant: 'primary' | 'outline') => (
    <div className="flex flex-col gap-2">
      {addTo && <ActionAbout>{addTo}</ActionAbout>}
      <PillButton size="main" variant={variant} spoken={addSpoken === addWords ? undefined : addSpoken} icon={<Plus className="w-[18px] h-[18px] shrink-0" />} className={ADD_WRAPS} onClick={addHere}>
        {addWords}
        {viewMode === 'songs' && addSongBadge.shown && <NewBadge className="ml-2" />}
      </PillButton>
    </div>
  );
  // A member suggests; only an admin adds and imports.
  const noSongsLine = isAdmin ? t('Add your first song or import your song list.') : t('Suggest the first song. The admins add it to the repertoire.');
  const notReady = (status: string | null | undefined) => (status === 'suggested' ? t('Suggested') : status === 'learning' ? t('Learning') : null);
  const otherPlace = mine ? (places?.band?.name ?? t('All my bands')) : t('My songs');
  const elsewhereList = elsewhere.length > 0 && (
    <section className="flex flex-col gap-4">
      <h2 className="bw-label-sm text-muted-foreground">{otherPlace}</h2>
      <ul className="flex flex-col divide-y divide-border" aria-label={otherPlace}>
        {elsewhere.map((song) => (
          <li key={song.id}>
            <PlaceSongRow
              song={song}
              band={mine && !places?.band ? places?.nameOf(song.band_id) : undefined}
              mark={marks[song.band_id]}
              where={mine ? undefined : <SongStateLine links={linksOf(song.id)} song={song} songKey={song.key} />}
              onOpen={() => (mine ? openIn({ kind: 'song', id: song.id }, song.band_id) : guardEditor(() => leaveAddSong(() => places?.go('mine', { open: { kind: 'song', id: song.id } }))))}
            />
          </li>
        ))}
      </ul>
    </section>
  );

  const songItem = (song: Song, i: number) => {
    const canPlay = !!(song.spotify_id || song.youtube_url || song.audio_url);
    const hasChart = !!song.chart_url;
    const open = shownSongId === song.id;
    const lit = open && !besideTaken;
    return (
      <motion.li
        key={song.id}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: Math.min(i * 0.02, 0.3) }}
        className="relative"
        data-song-row={song.id}
      >
        {hubShell ? (
          // The song opens beside the list, with its Play: the row has only its facts. In
          // portrait they stand in columns. The one open is lit past the text's edges.
          <button
            type="button"
            onClick={() => openSongRow(song, open)}
            data-lit-under={(open && besideTaken) || undefined}
            aria-current={lit ? 'true' : undefined}
            data-testid="rep-song-row"
            data-hub-row
            data-repertoire-row={rowState(song.id) ?? ''}
            className={songRow(lit)}
          >
            {/* In portrait the key, the tempo and the status have their own columns. */}
            <SongWords
              on={lit}
              title={song.title}
              artist={song.artist}
              where={mine && <SongStateLine links={linksOf(song.id)} song={song} songKey={hubShell === 'top' ? null : song.key} />}
              {...(hubShell === 'top' ? {} : { songKey: song.key, bpm: mine ? null : song.bpm, state: notReady(song.status) })}
            >
              <RowState state={rowState(song.id)} on={lit} />
            </SongWords>
            {hubShell === 'top' && (
              <>
                <span className="w-14 shrink-0 text-center bw-label-sm">{song.key ? <KeyTag {...farFrom(song.key, mine ? mainLink(linksOf(song.id), song)?.link.song?.key : null)} /> : '—'}</span>
                <span className="w-16 shrink-0 text-center bw-label-sm">{song.bpm || '—'}</span>
                <span data-rep-state className={cn('w-24 shrink-0 text-right bw-label-xs', lit ? '' : song.status === 'ready' ? 'text-muted-foreground' : 'text-foreground')}>{songStatusLabel(song.status)}</span>
              </>
            )}
            {(hubShell === 'top' || !!song.duration_seconds) && <span className={cn('bw-label-md shrink-0', hubShell === 'top' && 'w-14 text-right')}>{song.duration_seconds ? formatClock(song.duration_seconds) : '—'}</span>}
            {lit ? <Check className="w-5 h-5 shrink-0" aria-hidden /> : <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />}
          </button>
        ) : (
          <div data-repertoire-row={rowState(song.id) ?? ''} className="flex items-center gap-3 py-2">
            <IconButton label={t('Play {title}', { title: song.title })} size="sm" icon={<Play />} disabled={!canPlay} onClick={() => handlePlaySong(songHeard(song), true)} />
            <button type="button" onClick={() => openSongRow(song, false)} data-testid="rep-song-row" className="flex-1 min-w-0 min-h-11 flex items-center gap-3 text-left active:opacity-70">
              <SongWords title={song.title} artist={song.artist} songKey={song.key} bpm={mine ? null : song.bpm} state={notReady(song.status)} where={mine && <SongStateLine links={linksOf(song.id)} song={song} songKey={song.key} />}>
                <RowState state={rowState(song.id)} />
              </SongWords>
              {!!song.duration_seconds && <span className="bw-label-md shrink-0">{formatClock(song.duration_seconds)}</span>}
              <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />
            </button>
          </div>
        )}
      </motion.li>
    );
  };

  const repBody = (
    <>
        {/* 317: a song or setlist the server refused: "1 change wasn't saved" opens what it was. */}
        {pending.notSaved.size > 0 && <WaitingChangesTag userId={user?.id} />}
        {notice && (
          notice.error ? (
            <FormError>{notice.text}</FormError>
          ) : (
            <div ref={noticeRef} role="status" className="flex items-center gap-3 px-4 py-3 rounded-[16px] bg-card bw-body-sm">
              <span className="flex-1 min-w-0">{notice.text}</span>
              {notice.action && (
                <PillButton size="sm" variant="outline" fullWidth={false} onClick={notice.action.run}>
                  {notice.action.label}
                </PillButton>
              )}
            </div>
          )
        )}
        {/* Whose, what and the search: three rows; one on a phone in landscape, so the songs are on screen (index.css). */}
        <div className={cn('bw-rep-find', hubShell ? 'contents' : 'flex flex-col gap-3')}>
          {/* What first (one of two), then whose (the only row of chips). */}
          {!hubShell && (
            <SegmentedTabs
              className="bw-rep-kind"
              label={t('Songs & setlists')}
              value={viewMode}
              onChange={setViewMode}
              tabs={[
                { value: 'songs', label: t('Songs'), count: all ? songsInAll : songsNotRead ? undefined : shownSongs.length },
                { value: 'setlists', label: t('Setlists'), count: all ? setlistsInAll : setlistsNotRead ? undefined : shownSetlists.length },
              ]}
            />
          )}
          {!hubShell && whoseSongs}
          {!hubShell && (
            <>
              <SearchField
                value={searchQuery}
                onChange={setSearchQuery}
                label={viewMode === 'songs' ? t('Search songs') : t('Search setlists')}
                placeholder={viewMode === 'songs' ? t('Search songs, artists…') : t('Search setlists…')}
                shortHint={t('Search')}
              />
            </>
          )}
        </div>
        {!hubShell && suggestionsRow}

        {all ? (
          <AllBandsList places={places} view={viewMode} query={searchQuery} onClear={() => setSearchQuery('')} covered={besideTaken} openId={viewMode === 'songs' ? shownSongId : editingSetlistId} onOpen={openIn} />
        ) : mine && places.failed ? (
          <LoadFailed message={t('Could not load your songs and setlists')} noSignal={t('No signal. Open Repertoire once with signal and it stays on this device.')} onRetry={places.retry} />
        ) : loading ? (
          <SkeletonRows count={6} look={viewMode === 'songs' ? 'plain' : 'cards'} />
        ) : (
          <>
            {/* Band repertoire (Figma: inverse card): iPad only now; the phone has
                the line under the title. Duo Laptop: on the Display. */}
            {!laptop && !hubShell && repertoireCard && <div className="hidden [[data-bw-wide]_&]:block">{repertoireCard}</div>}

            {/* Two columns: the song itself is beside, on its own display; here those being learned come first. */}
            {toLearn && !beside && (
              <LearningCard
                title={toLearn.title}
                artist={toLearn.artist}
                songKey={toLearn.key}
                bpm={toLearn.bpm}
                seconds={toLearn.duration_seconds}
                shape={songShape(toLearn)}
                count={learning.length}
                onOpen={() => openSongRow(toLearn, !!hubShell && openSongId === toLearn.id)}
              />
            )}

            {/* Songs with open rehearsal notes, also the ones hidden from Home (live v2 Q4). */}
            {viewMode === 'songs' && !mine && <ToPractiseRow bandId={selectedBand?.id} userId={user?.id} />}

            {/* A setlist from the website put off with "Not now". */}
            {user?.id && !mine && <SiteSetlistCard userId={user.id} bandId={selectedBand?.id ?? null} />}

            {/* List */}
            {/* What waits on this phone (317) still shows under it. */}
            {listNotRead && <LoadFailed message={t('Could not load your songs and setlists')} noSignal={t('No signal. Open Repertoire once with signal and it stays on this device.')} onRetry={() => (retryAsk.current?.kind === 'song' ? askAgain(retryAsk.current) : void fetchData())} />}
            <NoMatch
              read={!listNotRead && (viewMode !== 'songs' || !query || !places || places.othersState === 'read')}
              when={noMatch}
              // The list here is said above; the other place, where the search looks too, here.
              unread={listNotRead ? null : places?.othersState === 'failed' ? (
                <LoadFailed
                  message={mine && places.band ? t('Could not load {band}’s songs and setlists', { band: places.band.name }) : t('Could not load your songs and setlists')}
                  noSignal={mine && places.band ? t('No signal. Open {band}’s repertoire once with signal and it stays on this device.', { band: places.band.name }) : t('No signal. Open Repertoire once with signal and it stays on this device.')}
                  onRetry={places.retry}
                />
              ) : <SkeletonRows look="plain" count={2} />}
              query={searchQuery}
              onClear={() => setSearchQuery('')}
              filter={viewMode === 'songs' && statusFilter ? { name: statusFilter === 'ready' ? t('Ready') : statusFilter === 'learning' ? t('Learning') : t('Suggested'), onClear: () => setSongFilter('all') } : null}
            />
            {listNotRead && (viewMode === 'songs' ? filteredSongs : filteredSetlists).length === 0 ? null : viewMode === 'songs' ? (
              filteredSongs.length === 0 && elsewhere.length > 0 ? null : filteredSongs.length === 0 && mine && !query && !noMatch ? (
                <EmptyState
                  title={t('Songs of your own')}
                  data-testid="my-songs-empty"
                  actions={places.bands.length > 0 ? [{ label: t('Bring from a band'), onClick: () => setBringOpen(true) }] : undefined}
                >
                  {t('Only you see them, and they follow you in every band. When one is ready, suggest it.')}
                </EmptyState>
              ) : filteredSongs.length === 0 ? (
                query || noMatch ? null : (
                  <EmptyState
                    title={t('No songs in library')}
                    // Straight into the library: admins only (members suggest songs).
                    actions={isAdmin ? [{ label: t('Paste a list'), onClick: () => setPasteOpen(true) }, { label: t('Import list (CSV/TXT)'), loading: importing, onClick: () => importInputRef.current?.click() }] : undefined}
                  >
                    {noSongsLine}
                  </EmptyState>
                )
              ) : (
                <>
                {hubShell === 'top' && (
                  <div data-rep-head className="flex items-center gap-4 bw-label-xs text-muted-foreground" aria-hidden>
                    <span className="flex-1">{t('Title · artist')}</span>
                    <span className="w-14 text-center">{t('Key')}</span>
                    <span className="w-16 text-center">{t('Tempo')}</span>
                    <span className="w-24 text-right">{t('Status')}</span>
                    <span className="w-14 text-right">{t('Length')}</span>
                    <span className="w-5" />
                  </div>
                )}
                {elsewhere.length > 0 && <h2 className="bw-label-sm text-muted-foreground">{mine ? t('My songs') : places?.band?.name}</h2>}
                <ul className="flex flex-col divide-y divide-border" aria-label={t('All songs ({count})', { count: filteredSongs.length })}>
                  {(beside ? [...learning, ...filteredSongs.filter((x) => !learning.includes(x))] : filteredSongs).map(songItem)}
                </ul>
                </>
              )
            ) : filteredSetlists.length === 0 ? (
              noMatch ? null : <EmptyState title={t('No setlists yet')}>{t('Organize your repertoire into performance sets, weddings or gig playlists.')}</EmptyState>
            ) : (
              <ul className="flex flex-col gap-4" aria-label={t('All setlists ({count})', { count: filteredSetlists.length })}>
                {filteredSetlists.map((setlist, i) => (
                  <motion.li
                    key={setlist.id}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.04, 0.3) }}
                  >
                    <button
                      type="button"
                      data-repertoire-row={rowState(setlist.id) ?? ''}
                      onClick={() =>
                        // 317: a new setlist the server refused isn't there to open: the not-saved list says what it was.
                        // (There, but changed by the band meanwhile: it opens as the band has it.)
                        rowState(setlist.id) === 'notSaved' && pending.refusedSetlists.some((x) => x.id === setlist.id) && !setlists.some((x) => x.id === setlist.id)
                          ? window.dispatchEvent(new Event(OPEN_NOT_SAVED_EVENT))
                          : setlist.id === editingSetlistId
                            ? leaveAddSong(() => leaveSetPage(() => (setSetlistByItself(null), bringToFront())))
                            : guardEditor(() => leaveAddSong(() => leaveSetPage(() => {
                                // Not in a band chosen since (it was being saved).
                                if (!setlist.band_id || setlist.band_id === bandIdRef.current) void openSetlistEditor(setlist.id);
                              })))
                      }
                      data-hub-row
                      data-lit-under={(besideTaken && setlist.id === editingSetlistId) || undefined}
                      aria-current={hubShell && !besideTaken && setlist.id === editingSetlistId ? 'true' : undefined}
                      className={cn(
                        'w-full flex items-center gap-3 p-4 rounded-[24px] text-left active:scale-[0.99] transition-transform',
                        hubShell && !besideTaken && setlist.id === editingSetlistId ? 'bw-row-open' : 'bg-card text-card-foreground',
                      )}
                    >
                      {/* Beside a page the column is narrow: the room goes to the names. */}
                      {!beside && (
                        <span className={cn('w-11 h-11 rounded-full flex items-center justify-center shrink-0', hubShell && !besideTaken && setlist.id === editingSetlistId ? 'bg-current/15' : 'bg-foreground/[0.08]')}>
                          <ListMusic className="w-5 h-5" />
                        </span>
                      )}
                      <span className="flex-1 min-w-0 flex flex-col gap-1">
                        <span className={LIST_TITLE}>{setlist.name}</span>
                        <span className="bw-label-sm text-muted-foreground">{setlistLine(setlistShown(setlist, songsById), t)}</span>
                        <RowState state={rowState(setlist.id)} />
                      </span>
                      {hubShell && !besideTaken && setlist.id === editingSetlistId
                        ? <Check className="w-5 h-5 shrink-0" aria-hidden />
                        : <ChevronRight className="w-5 h-5 shrink-0" aria-hidden />}
                    </button>
                  </motion.li>
                ))}
              </ul>
            )}
            {elsewhereList}
          </>
        )}
    </>
  );

  /** The list on the new song: nothing searched or filtered hides it. */
  const goToAdded = (id: string) => {
    setViewMode('songs');
    setSearchQuery('');
    setSongFilter('all');
    setAddedSongId(id);
  };
  const manyAdded = (added: Song[], { alreadyThere, late }: ManyInfo) => {
    // Several songs from an iReal Pro playlist (case 44): the list, with what was added.
    // Ones kept on the phone (317) are listed from the queue, "Waiting to send".
    // Late (the sheet was closed meanwhile): a sheet opened since stays as it is.
    if (!late) {
      setShowAddSong(false);
      setViewMode('songs');
      const text = [
        added.length ? (added.length === 1 ? t('Added 1 song.') : t('Added {count} songs.', { count: added.length })) : '',
        alreadyThere ? (alreadyThere === 1 ? t('1 was already in your library.') : t('{count} were already in your library.', { count: alreadyThere })) : '',
      ].filter(Boolean).join(' ');
      setNotice(text ? { text } : null);
    }
    // Ended after the band was changed: these songs belong to the other band's list.
    const mine = added.filter((x) => x.band_id === bandIdRef.current);
    if (!mine.length) return;
    setSongs((prev) => [...mine.filter((x) => !prev.some((p) => p.id === x.id)), ...prev]);
    void fetchData();
  };

  const pageRow = places && pageOf ? rowWith(places.one, pageOf.id) : null;
  const versions = pageRow ? versionsOf(pageRow).filter((x) => x.status !== 'suggested' || x.id === pageSong?.id) : [];
  const showVersion = (x: Song) => {
    setVersionsOpen(false);
    if (pageOf) setLook(x.id === pageOf.id ? null : { of: pageOf.id, song: x });
  };
  /** A version on the page saved, or its status changed: it isn't in the list this screen holds. */
  const keepLook = (x: Partial<Song> & { id: string }) => setLook((l) => (l?.song.id === x.id ? { ...l, song: { ...l.song, ...x } } : l));
  /** Mine was changed: the bands that play it are never changed by that. Asked once, when there is something to send, also with no signal: the bands' songs are the ones kept here. */
  const afterEdit = async (before: Song, after: Song) => {
    if (!places) return;
    const own = pageOwn;
    const changed = changedParts(before, after).length > 0;
    // The lists beside and under it say the new title, key and artist.
    if (changed) mySongsChanged();
    if (!own || !changed) return;
    // A yes that hasn't gone yet was for the song as it was: it is asked again.
    await dropSharing(after.id).catch(() => undefined);
    const theirs = rowWith(places.one, after.id)?.bands ?? [];
    const read = await Promise.all(theirs.map(async (x) => ({ song: x, whole: places.links.some((l) => l.song_id === after.id && l.band_id === x.band_id) ? null : await readWhole(x, user?.id) })));
    const asks = asksOf(after, read, places.links, places.bands);
    // "Only my version", answered once: Versions still has it.
    if (!asks.length || !alive.current || isOnlyMine(after.id)) return;
    dismissAppToastSaying(t('Saved'));
    setAskBands({ mine: after, asks, saved: true });
  };
  // A band's song and mine: the one I have of it, or the way to make it.
  const inMySongs = !pageOwn && pageSong ? places?.links.find((l) => l.source_song_id === pageSong.id) : undefined;
  const makeMine = async (song: Song): Promise<string | null> => {
    const made = await makeMyVersion(song);
    if (alive.current && made.song) showVersion(made.song);
    return made.error;
  };
  /** Mine of the band's song on the page, in its place there; not read here yet: in My songs. */
  const openMine = () => {
    if (pageRow?.mine) showVersion(pageRow.mine);
    else guardEditor(() => {
      if (setPage) closeSetPage();
      places?.go('mine', { open: { kind: 'song', id: inMySongs!.song_id } });
    });
  };
  /** Mine of the song on the page: what its sheet about the bands speaks of. */
  const pageMine = pageOwn ? pageSong : (pageRow?.mine ?? null);
  const sendTo = pageOwn && pageSong ? bands.filter((b) => {
    const link = linksOf(pageSong.id).find((l) => l.band_id === b.id);
    return !link || ['mine', 'declined', 'refused', 'gone'].includes(stateOfLink(link, pageSong));
  }) : [];
  /** Asked for from elsewhere and not here yet: its page says so, never the list under it. */
  const listRead = !loading && songsFor === selectedBand?.id;
  const waitingFor = cameFor && (cameFor.setlistId || openSongId) && !setPage && !openSong
    ? {
        id: cameFor.id,
        title: cameFor.title,
        inSetlist: !!cameFor.setlistId,
        failed: cameFor.setlistId || !openSongId || (!listRead && !songsNotRead)
          ? null
          : songsNotRead
            ? (getIsNetworkOnline() ? SONG_NOT_READ() : SONG_NOT_ON_PHONE())
            : getIsNetworkOnline() ? SONG_GONE() : SONG_NOT_ON_PHONE(),
        retry: songsNotRead || !getIsNetworkOnline() ? () => void fetchData() : undefined,
      }
    : null;
  /** The song's page closed: back to where it was asked for, or to what is under it here. */
  const closeSongPage = () => {
    const back = setPage ? setPage.back : cameFor?.back;
    if (setPage) closeSetPage();
    setLook(null);
    setOpenSongId(null);
    setCameFor(null);
    back?.();
  };
  const repOverlays = (
    <>
      <SetKeySheet
        song={keyRow ? songsById.get(keyRow.songId) ?? null : null}
        inSet={keyRow ? keyInRow(keyRow.rowId) : null}
        set={keyRow?.name ?? ''}
        others={((editorBandRef.current.id === selectedBand?.id ? selectedBand : bands?.find((b) => b.id === editorBandRef.current.id))?.members ?? []).filter((m) => m.is_active !== false).length > 1}
        onChange={(key) => {
          if (!keyRow) return;
          noteKeyChanged();
          const song = songsById.get(keyRow.songId);
          changeSetKey({ rowId: keyRow.rowId, bandId: editorBandRef.current.id ?? selectedBand?.id, title: song?.title, set: keyRow.name, own: song ? ownKeyOf(song) : null }, keyInRow(keyRow.rowId), key);
        }}
        onClose={() => {
          sendSetKey();
          setKeyRow(null);
        }}
      />
      {/* Part U · U2.4: tapping a song opens its page (a pane beside the list on tablets and the open Duo). */}
      <SongPage
        key={`${pick} ${closedTimes.current}`}
        song={setPage || viewMode === 'songs' ? pageSong : null}
        pageOf={pageOf?.id}
        version={pageSong && versions.length > 1 ? { name: pageOwn ? t('My version') : (places?.nameOf(pageSong.band_id) ?? ''), onOpen: () => setVersionsOpen(true) } : null}
        onEdited={(before, after) => void afterEdit(before, after)}
        setlist={setSong ? inSetlist : null}
        extraActions={canEditSetlists ? setlistAdder.actionFor : undefined}
        over={setPage ? editingSetlistId : null}
        waiting={waitingFor}
        practise={(!!cameFor?.practise && cameFor.id === openSongId) || (!!songSpot?.ask.practise && songSpot.ask.id === openSongId)}
        isAdmin={isAdmin}
        pane={!!hubShell}
        beside={beside && !setPage && !cameFor?.back}
        resting={!!restingSong}
        beneath={beneath}
        onClose={closeSongPage}
        openAt={songOpenAt}
        onSpotDone={(lit) => (lit ? setSongSpot(null) : dropSongSpot())}
        spot={songSpot ? { id: songSpot.ask.id, fields: songSpot.ask.parts, n: songSpot.ask.at, ready: !!songSpot.ready } : null}
        onPlay={(x, setKey) => void handlePlaySong(x, false, setKey)}
        onOpenChart={(x) => void handleOpenChart(x)}
        onSaved={(x) => {
          setSongs((prev) => prev.map((s) => (s.id === x.id ? { ...s, ...x } : s)));
          keepLook(x);
        }}
        onSuggestChange={(x) => openSuggestChange({ id: x.id, band_id: x.band_id, title: x.title, artist: x.artist, lyrics: x.lyrics, notes: x.notes, key: x.key, bpm: x.bpm, duration_seconds: x.duration_seconds })}
        onSetStatus={async (x, status, how) => {
          keepLook({ id: x.id, status });
          const done = await handleSetSongStatus(x, status, how);
          if (done === false) keepLook({ id: x.id, status: x.status });
          return done;
        }}
        onDelete={(x) => {
          if (setPage) closeSetPage();
          setCameFor(null);
          void requestDeleteSong(x);
        }}
        onOpenExternal={(x) => void openLinkInApp(ultimateGuitarSearchUrl(x.title, x.artist))}
        // The version's name says it already.
        owner={notOpenBand && pageSong && versions.length < 2 ? <SongOwnerRow name={notOpenBand} /> : undefined}
        mySongs={
          pageOwn && pageSong
            ? {
                own: true,
                files: lentFiles.get(pageSong.id),
                action: sendTo.length ? { key: 'propose', label: sendTo.every((b) => b.user_role === 'admin') ? t('Add to a band') : t('Suggest to a band'), icon: <Users />, more: true, onSelect: () => setBandsSheetFor({ songId: pageSong.id }) } : undefined,
                state: <SongStateRow song={pageSong} links={linksOf(pageSong.id)} canPropose={places!.bands.length > 0} onOpen={() => setBandsSheetFor({ songId: pageSong.id })} />,
              }
            : places && pageSong
              ? { action: inMySongs || pageRow?.mine
                  ? { key: 'mine', label: t('Open my version'), hint: t('Only you play this one'), icon: <Lock />, more: true, onSelect: openMine }
                  : { key: 'mine', label: t('Make my version'), hint: t('Only you see it'), icon: <Lock />, onSelect: () => undefined, work: () => makeMine(pageSong), working: t('Making…') } }
              : undefined
        }
      />
      {setlistAdder.sheet}
      {places && (
        <>
          {pageSong && (
            <VersionsSheet
              open={versionsOpen}
              onClose={() => setVersionsOpen(false)}
              versions={versions}
              mine={pageMine}
              shown={pageSong}
              bands={places.bands}
              links={places.links}
              userId={user?.id}
              onPick={showVersion}
              onUpdate={(asks) => {
                setVersionsOpen(false);
                if (pageMine) setAskBands({ mine: pageMine, asks });
              }}
              onClash={(about) => {
                setVersionsOpen(false);
                if (pageMine) setBandsSheetFor({ songId: pageMine.id, about });
              }}
            />
          )}
          <UpdateBandsSheet mine={askBands?.mine ?? null} asks={askBands?.asks ?? NO_ASKS} saved={askBands?.saved} onClose={() => setAskBands(null)} />
          <WhereSheet
            open={!!whereOpen}
            what={whereOpen ?? (viewMode === 'songs' ? 'song' : 'setlist')}
            onClose={() => setWhereOpen(null)}
            places={places}
            onPick={(id) => {
              setWhereOpen(null);
              guardEditor(() => {
                places.go(id ? 'band' : 'mine', { bandId: id ?? undefined });
                if (whereOpen === 'setlist') setShowAddSetlist(true);
                else setShowAddSong(true);
              });
            }}
          />
        </>
      )}
      {places && pageMine && (
        <SongBandsSheet
          open={bandsSheetFor?.songId === pageMine.id}
          about={bandsSheetFor?.about}
          song={pageMine}
          links={linksOf(pageMine.id)}
          onClose={() => setBandsSheetFor(null)}
          onSaved={(x) => {
            setSongs((prev) => prev.map((s) => (s.id === x.id ? { ...s, ...x } : s)));
            keepLook(x);
          }}
          onOpenInBand={(bandId, songId) => {
            setBandsSheetFor(null);
            if (setPage) closeSetPage();
            places.go('band', { bandId, open: { kind: 'song', id: songId } });
          }}
        />
      )}
      {mine && (
        <BringSheet
          open={bringOpen}
          onClose={() => setBringOpen(false)}
          links={places.links}
          onBrought={(r) => {
            setBringOpen(false);
            setViewMode(r.setlistId ? 'setlists' : 'songs');
            setNotice({ text: [r.added === 1 ? t('Added 1 song.') : t('Added {count} songs.', { count: r.added }), r.there > 0 ? t('You already had {count}.', { count: r.there }) : ''].filter(Boolean).join(' ') });
            void fetchData();
          }}
        />
      )}
      <input
        ref={importInputRef}
        type="file"
        accept={pickerAccept(SONG_LIST_ACCEPT)}
        className="hidden"
        onChange={handleImportList}
        aria-hidden
        tabIndex={-1}
      />
      <OptionsSheet
        open={repOptionsOpen}
        onClose={() => setRepOptionsOpen(false)}
        overline={t('Repertoire')}
        zIndex={101}
        actions={[
          ...(mine && places.bands.length ? [{ key: 'bring', label: t('Bring from a band'), hint: t('Songs or a whole setlist'), icon: <Copy />, more: true, onSelect: () => setBringOpen(true) }] : []),
          { key: 'paste', label: t('Paste a list'), hint: t('One song a line, from a chat or your notes'), icon: <ListChecks />, onSelect: () => setPasteOpen(true) },
          { key: 'import', label: t('Import song list'), icon: <Upload />, disabled: importing, onSelect: () => importInputRef.current?.click() },
          ...(isAdmin && songs.length > 0
            ? [{ key: 'delete-many', label: t('Delete songs'), hint: t('Pick several and delete them at once'), icon: <Trash2 />, danger: true, onSelect: () => setBulkDeleteOpen(true) }]
            : []),
        ]}
      />
      <SongChecklistSheet
        open={!!importPreview}
        onClose={() => {
          if (bulkBusy) return;
          setImportPreview(null);
          // A failed import may have gone in: the list shows it (the same file picked again keeps its ids, importTried).
          if (importError) void fetchData();
        }}
        title={t('Import song list')}
        overline={importPreview ? importPreview.fileName || t('Pasted list') : undefined}
        rows={(importPreview?.list.songs ?? []).map((p, i) => ({ id: String(i), title: p.title, artist: p.artist, songKey: p.key, off: p.doubt }))}
        initiallyChecked
        summary={
          importPreview && (
            <>
              <span className="bw-label-md">
                {/* What is ticked: a line left in doubt is not yet a new song. */}
                {(() => {
                  const sure = importPreview.list.songs.filter((s) => !s.doubt).length || importPreview.list.songs.length;
                  return sure === 1 ? t('1 new song in this list.') : t('{count} new songs in this list.', { count: sure });
                })()}
              </span>
              {importPreview.list.duplicates.length > 0 && (
                <span>{t('{count} already in your library: left out.', { count: importPreview.list.duplicates.length })}</span>
              )}
              {/* Which ones, so nothing seems to have gone missing. */}
              {importPreview.list.duplicates.length > 0 && (
                <span className="bw-body-sm [overflow-wrap:anywhere]" data-already-in>
                  {importPreview.list.duplicates.slice(0, 8).join(' · ') + (importPreview.list.duplicates.length > 8 ? ` · +${importPreview.list.duplicates.length - 8}` : '')}
                </span>
              )}
              {importPreview.list.chat && <span>{t('Chat dates, names and marks were removed.')}</span>}
              {importPreview.list.skipped.length > 0 && (
                <span>
                  {t(importPreview.list.skipped.length === 1 ? '1 line skipped (too short or not a song): {lines}' : '{count} lines skipped (too short or not a song): {lines}', {
                    count: importPreview.list.skipped.length,
                    lines: importPreview.list.skipped.slice(0, 5).map((l) => `“${l}”`).join(', ') + (importPreview.list.skipped.length > 5 ? '…' : ''),
                  })}
                </span>
              )}
              <div className="flex items-start gap-3 pt-2">
                <span className="flex-1 flex flex-col gap-0.5">
                  <span className="bw-label-md">{t('Ready to play')}</span>
                  <span className="bw-body-sm">{importAsReady ? t('They come in as Ready.') : t('Off: they come in as Learning, so the band can check them first.')}</span>
                </span>
                <Toggle checked={importAsReady} onCheckedChange={setImportAsReady} aria-label={t('Ready to play')} />
              </div>
            </>
          )
        }
        warning={importPreview?.list.oneWordPerLine ? t('Most lines have only one word. Is each song on its own line? Check the list before adding it.') : null}
        actionLabel={(n) => (n === 1 ? t('Add 1 song') : t('Add {count} songs', { count: n }))}
        busy={bulkBusy}
        error={importError}
        onConfirm={(ids) => void confirmImport(ids)}
        onEdit={(id, to) =>
          setImportPreview((now) =>
            now && { ...now, list: { ...now.list, songs: now.list.songs.map((song, i) => (String(i) === id ? { ...song, title: to.title, artist: to.artist || undefined, key: to.songKey || undefined } : song)) } },
          )
        }
      />
      <PasteListSheet
        open={pasteOpen}
        onClose={() => setPasteOpen(false)}
        text={pasted.band === selectedBand?.id ? pasted.text : ''}
        onText={(text) => setPasted({ band: selectedBand?.id ?? '', text })}
        onRead={readPastedList}
      />
      <SongChecklistSheet
        open={bulkDeleteOpen}
        onClose={() => !bulkBusy && setBulkDeleteOpen(false)}
        title={t('Delete songs')}
        overline={t('Repertoire')}
        rows={songs.map((x) => ({ id: x.id, title: x.title, artist: x.artist, songKey: x.key }))}
        initiallyChecked={false}
        searchable
        danger
        actionLabel={(n) => (n === 1 ? t('Delete 1 song') : t('Delete {count} songs', { count: n }))}
        busy={bulkBusy}
        onConfirm={(ids) => void deleteManySongs(ids)}
      />
      {confirmNode}

      {/* Add songs to a set: the same picker as in a gig; a song from another set moves here. */}
      {editingSetlistId && editorPickerOpen && typeof document !== 'undefined' &&
        createPortal(
          <SongPicker
            isOpen
            multiSelect
            withWaiting
            // Over the setlist's panel, which stands at 105 where it slides over the list (tablet.css): at 95 the
            // picker opened under it, and nothing could be picked.
            zIndex={120}
            bandId={editorBandRef.current.id}
            bandAdmin={canEditThis}
            overline={editorPickerSet === NEW_SPARES ? t('Spares') : headShown(editorBlocks) ? setLabel(editorBlocks, editorPickerIndex, t) : editingSetlistName.trim() || t('Setlist')}
            selectedIds={(editorBlocks[editorPickerIndex]?.songs ?? []).map((it) => it.songId)}
            elsewhere={setNamesBySong(editorBlocks, editorBlocks[editorPickerIndex]?.uid ?? null, (_, i) => setLabel(editorBlocks, i, t))}
            onClose={closeEditorPicker}
            onSelect={(song) => handleEditorAddSongs([song], pickingFor)}
            onRemoveSelected={(ids) => {
              const uid = editorBlocks[editorPickerIndex]?.uid;
              if (uid) setEditorBlocks((prev) => prev.map((b) => (b.uid === uid ? { ...b, songs: b.songs.filter((it) => !ids.includes(it.songId)) } : b)));
            }}
            onSelectMultiple={(picked) => {
              handleEditorAddSongs(picked, pickingFor);
              setEditorPickerOpen(false);
            }}
          />,
          document.body,
        )}

      {/* The setlist editor's Options: Export PDF, and Delete setlist last and red. */}
      <OptionsSheet
        open={setlistOptionsOpen}
        onClose={() => setSetlistOptionsOpen(false)}
        overline={editingSetlistName.trim() || t('Setlist')}
        zIndex={120}
        actions={[
          // While it plays the bar is the player's, and Edit is here.
          ...(running && songPages && !editMode && canEditThis && !editorLoadFailed
            ? [{ key: 'edit', label: t('Edit setlist'), icon: <Pencil />, onSelect: () => setSetlistEditing(true) }]
            : []),
          // What this setlist does when it is played here: a thing of its own, never on its songs' rows.
          ...(songPages && !editMode && editingSetlistId && !editorLoadFailed && editorRows.length > 1
            ? [{ key: 'goes-on', label: t('Next song starts by itself'), hint: t('In this setlist, when a song ends'), icon: <ListMusic />, on: setlistGoesOn(editingSetlistId), onSelect: () => setGoesOn(editingSetlistId, !setlistGoesOn(editingSetlistId)) }]
            : []),
          // Not while the setlist is being changed: the rehearsal takes the saved one.
          ...(onNewRehearsal && canEditThis && !editMode && !own && editorBandRef.current.id && editorRows.length > 0
            ? [{ key: 'rehearsal', label: t('New rehearsal'), icon: <Calendar />, onSelect: () => onNewRehearsal(editorBandRef.current.id!, editorRows.map((r) => r.item.songId), firstKeys(editorRows.map((r) => ({ song_id: r.item.songId, key: r.item.key })))) }]
            : []),
          // Of the setlist as saved: not while it is being changed.
          ...(canEditThis && !editMode && !editorLoadFailed
            ? [{ key: 'duplicate', label: t('Duplicate setlist'), icon: <Copy />, onSelect: () => void handleDuplicateSetlist() }]
            : []),
          {
            key: 'export',
            label: t('Export setlist as PDF'),
            icon: <FileText />,
            disabled: exportingPdf || editorRows.length === 0,
            onSelect: () => void handleExportSetlistPdf(),
          },
          ...(canEditThis
            ? [{ key: 'delete', label: t('Delete setlist'), icon: <Trash2 />, danger: true, onSelect: () => void requestDeleteSetlist() }]
            : []),
        ]}
      />

      {/* Adding takes ten seconds: one short sheet, then the new song's page
          (song editor redesign, 12-15). Members suggest with title, artist, link. */}
      {selectedBand?.id && addOnPage && (
        <SongAddPage
          open={showAddSong}
          onClose={() => setShowAddSong(false)}
          bandId={selectedBand.id}
          mine={mine}
          pane={!!hubShell}
          songs={shownSongs}
          initialTitle={viewMode === 'songs' ? searchQuery.trim() : ''}
          onOpenSong={(x) => {
            const row = shownSongs.find((s) => s.id === x.id);
            setShowAddSong(false);
            if (row) showSongRow(row, false);
          }}
          onSaved={(song) => {
            setShowAddSong(false);
            if (song.band_id && song.band_id !== bandIdRef.current) return;
            goToAdded(song.id);
            setSongs((prev) => (prev.some((x) => x.id === song.id) ? prev : [song, ...prev]));
            // Beside the list there is room for the song itself.
            if (hubShell) setOpenSongId(song.id);
            void fetchData();
          }}
          onKept={(song, how) => {
            if (!how.late) {
              setShowAddSong(false);
              goToAdded(song.id);
            }
            if (!how.queued) void fetchData();
          }}
          onSavedMany={manyAdded}
        />
      )}
      {selectedBand?.id && !addOnPage && (
        <AddSongSheet
          open={showAddSong}
          onClose={() => setShowAddSong(false)}
          bandId={selectedBand.id}
          isAdmin={isAdmin}
          onSaved={(song) => {
            setShowAddSong(false);
            // Saved after the band was changed: it belongs to the other band's list.
            if (song.band_id && song.band_id !== bandIdRef.current) return;
            setViewMode('songs');
            // In the list first, so its page opens with the song.
            setSongs((prev) => (prev.some((x) => x.id === song.id) ? prev : [song, ...prev]));
            setOpenSongId(song.id);
            void fetchData();
          }}
          // 317: kept on the phone (listed from the queue, "Waiting to send"), or saved after the sheet was closed.
          onKept={(_song, how) => {
            // Late (the sheet was closed meanwhile): a sheet opened since stays as it is.
            if (!how?.late) {
              setShowAddSong(false);
              setViewMode('songs');
            }
            // Saved on the server (not waiting here): read the list again.
            if (!how?.queued) void fetchData();
          }}
          onSavedMany={manyAdded}
        />
      )}
      {/* 317: a song waiting to be sent, changed before it goes. */}
      {selectedBand?.id && (
        <AddSongSheet
          open={!!waitingSong}
          onClose={() => setWaitingSong(null)}
          bandId={selectedBand.id}
          isAdmin={isAdmin}
          waiting={waitingSong}
          // Sent while it was open: saved in the library, read again.
          onSaved={() => {
            setWaitingSong(null);
            void fetchData();
          }}
          onKept={(_song, how) => {
            if (!how?.late) setWaitingSong(null);
          }}
        />
      )}

      <UnsavedChangesSheet
        open={!!editorLeaveAction}
        title={t('Save the setlist changes?')}
        saving={setlistEditorSaving}
        error={editorError}
        onKeepEditing={() => {
          setEditorLeaveAction(null);
          navCancel.current?.();
          navCancel.current = null;
        }}
        onDiscard={() => {
          navCancel.current = null;
          const go = editorLeaveAction;
          setEditorLeaveAction(null);
          closeSetlistEditor();
          go?.();
        }}
        onSave={async () => {
          // Saved, it goes on by itself (closeAndGo).
          const saved = await handleSaveSetlist();
          // Changed meanwhile: back to the editor, where the choice shows
          // (load the latest or save mine); nothing retried with the old version.
          if (saved === 'conflict') setEditorLeaveAction(null);
        }}
      />

      <BwSheet
        open={!!notesSong}
        onClose={() => setNotesSong(null)}
        overline={t('Band notes')}
        title={notesSong?.title || ''}
        zIndex={80}
      >
        <p className="bw-body-md text-muted-foreground whitespace-pre-wrap [overflow-wrap:anywhere]"><LinkedText text={notesSong?.notes?.trim()} /></p>
      </BwSheet>

      {/* New setlist (Figma Sheet, Style=Dark) */}
      <BwSheet
        open={showAddSetlist}
        onClose={() => {
          setShowAddSetlist(false);
          setAddSetlistError(null);
        }}
        overline={t('New setlist')}
        title={t('Create setlist')}
        zIndex={80}
        footer={
          <PillButton icon={<Check className="w-[18px] h-[18px]" />} onClick={handleAddSetlist} loading={addingSetlist} disabled={!newSetlistName.trim() || addingSetlist}>
            {t('Create setlist')}
          </PillButton>
        }
      >
        <PillField
          label={t('Setlist name *')}
          value={newSetlistName}
          onChange={(e) => setNewSetlistName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddSetlist())}
          placeholder={t('Jazz night 1st set, wedding main set…')}
          autoFocus
        />
        {addSetlistError && <FormError className="mt-3">{addSetlistError}</FormError>}
      </BwSheet>

      {/* ═══ SETLIST EDITOR ═══ */}
      {/* On <body>, not inside the list-column hub, which clips fixed layers. */}
      {createPortal(
      <AnimatePresence>
        {editingSetlistId && (
          <motion.div
            key={`setlist-${pick}`}
            {...paneMotion(beside)}
            {...besideList(beside, !!setlistByItself)}
            {...waitsUnder(waits)}
            ref={setlistPaneRef}
            data-under-song={setPage ? '' : undefined}
            data-setlist-editing={editMode ? '' : undefined}
            // As a song's page, under a chat (z-80) opened since: one opened over the chat is lifted (raiseSetlist).
            className="bw-pane-detail fixed inset-0 z-[72] bg-background text-foreground flex flex-col"
            style={{
              overscrollBehaviorX: 'none',
              touchAction: 'pan-y',
            }}
          >
            <span ref={raiseSetlist} hidden aria-hidden />
            {setlistEditorLoading ? (
              <div className="flex-1 flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <>
                {/* Laptop pose (`bw-fold-form`, a form that scrolls as one): the
                    header holds the Display and the songs scroll on the Deck
                    under it, so no row lies across the fold. */}
                <motion.div layoutScroll {...leftScroll('repertoire', `setlist ${editingSetlistId}`)} className="bw-fold-form flex-1 overflow-y-auto">
                  {beside && !editMode ? (
                    <PaneHead
                      title={editingSetlistName.trim() || t('Setlist')}
                      facts={editorLoadFailed ? undefined : [notOpenBand, setlistLine(editorTotals, t)].filter(Boolean).join(' · ')}
                      actions={<OptionsButton disabled={exportingPdf} onClick={() => setSetlistOptionsOpen(true)} />}
                    />
                  ) : (
                  <ScreenHeader
                    pane
                    onBack={requestCloseSetlistEditor}
                    backLabel={beside ? t('Back') : t('Back to repertoire')}
                    overline={
                      editorLoadFailed
                        ? undefined
                        : editMode
                          ? // Counted as the order below it: not the Spares (366).
                            editorTotals.count === 1
                            ? t('Setlist · {count} song', { count: 1 })
                            : t('Setlist · {count} songs', { count: editorTotals.count })
                          : [notOpenBand, strongSet ? t('Setlist') : setlistLine(editorTotals, t)].filter(Boolean).join(' · ')
                    }
                    title={editingSetlistName.trim() || t('Setlist')}
                    titleSize="h1"
                    collapseTitle={laptop ? undefined : editingSetlistName.trim() || t('Setlist')}
                    actions={
                      // Part U · U1.1: export and delete are in the setlist's Options.
                      <OptionsButton
                        disabled={exportingPdf}
                        onClick={() => setSetlistOptionsOpen(true)}
                      />
                    }
                  >
                    {/* As a laptop, editing: what is typed and pressed stands upright, the list has the whole flat half (walk A7). */}
                    {editDeck && (
                      <div className="flex flex-col gap-3 max-w-[40rem] w-full">
                        {editName}
                        {editSummary}
                        {editorRows.length > 1 && <p className="bw-label-xs text-muted-foreground">{songPages ? t('Tap a song to open it, long-press and drag to reorder') : t('Long-press a song and drag to reorder')}</p>}
                        {editSave}
                      </div>
                    )}
                    {laptop && songPages && !editMode && editorRows.length > 0 && (
                      <SetGlance
                        songs={editorRows.map(({ item, song }) => ({ id: song.id, title: song.title, key: ownKeyOf(song), inSet: ownKeyOf(song) ? playedKeyOf(item.key, ownKeyOf(song)!) : null, bpm: song.bpm, seconds: song.duration_seconds, sounds: !!song.audio_url, spare: !!editorBlocks[(editorSets[editorRows.findIndex((r) => r.item.uid === item.uid)] ?? 1) - 1]?.spare }))}
                        index={practicedRow ? editorRows.findIndex((r) => r.item.uid === practicedRow) : null}
                        playing={practicePlays}
                      />
                    )}
                  </ScreenHeader>
                  )}

                  {/* Under its name, on a wide pane too: never in the middle with the name at the edge. */}
                  <div className={cn('bw-pane-col px-4 pb-8 flex flex-col gap-6 max-w-2xl w-full', strongSet ? 'pt-3' : 'pt-6')}>
                    {editMode && !editDeck && editName}

                    {aboutText && !editorLoadFailed && (
                      <div className="flex flex-col items-start gap-1" data-testid="setlist-about">
                        <p className={cn('bw-body-sm text-muted-foreground whitespace-pre-line [overflow-wrap:anywhere]', !allAbout && 'line-clamp-3')}>
                          {aboutText}
                        </p>
                        <div className="flex flex-wrap gap-4">
                          {(aboutText.split('\n').length > 3 || aboutText.length > 140) && (
                            <button type="button" aria-expanded={allAbout} className="min-h-11 bw-label-sm text-muted-foreground" onClick={() => setAllAbout((v) => !v)}>
                              {allAbout ? t('Show less') : t('Show all')}
                            </button>
                          )}
                          {editMode && (
                            <button type="button" className="min-h-11 bw-label-sm text-muted-foreground" onClick={() => setRemovingAbout(true)}>
                              {t('Remove')}
                            </button>
                          )}
                        </div>
                        <ConfirmSheet
                          open={removingAbout}
                          title={t('Remove these lines?')}
                          body={t('They are removed for everyone in the band. Songs and their notes don’t change.')}
                          confirmLabel={t('Remove')}
                          onConfirm={() => void removeAbout()}
                          onCancel={() => setRemovingAbout(false)}
                        />
                      </div>
                    )}

                    {/* Its recordings on this device, for every member (nothing without recordings): over the
                        songs only when they are played in the next days, else a line under them. */}
                    {/* On the Duo as a laptop, while it plays: the Deck is for the songs and the buttons. */}
                    {audioFirst && !(laptop && running) && <OfflineAudioCard personal line songs={editorAudio} bandId={editorBandRef.current.id} />}

                    {/* Setlist order: nothing to say about one that couldn't be loaded. */}
                    {!editorLoadFailed && <section className="flex flex-col gap-3">
                      {!editDeck && editSummary}
                      {editorItems.length === 0 && (
                        <EmptyState title={t('Setlist is empty')}>{editMode ? t('Tap Add songs to build your set.') : undefined}</EmptyState>
                      )}
                      {songPages && canEditThis && !editMode && editorRows.length > 0 && !(laptop && running) && !(strongSet && keyChanged) && (
                        <p className="bw-body-sm text-muted-foreground">{t('Tap a key to change it only here.')}</p>
                      )}
                      {editorRows.some((r) => afterRow(r.item)) && !(laptop && running) && (
                        <p className="bw-body-sm text-muted-foreground flex flex-wrap gap-x-4 gap-y-1" data-testid="after-legend">
                          <span className="inline-flex items-center gap-1.5"><ArrowDown className="w-4 h-4 shrink-0" aria-hidden />{t('The next song starts by itself')}</span>
                          <span className="inline-flex items-center gap-1.5"><Pause className="w-4 h-4 shrink-0" aria-hidden />{t('The next song waits for you')}</span>
                        </p>
                      )}
                      {/* The sets as blocks and their rows, the same as in a gig. */}
                      <SetlistSongs<EditorItem>
                        sets={editorBlocks.map((b) => ({ ...b, songs: b.songs.map((it) => ({ ...it, title: songsById.get(it.songId)?.title })) }))}
                        canEdit={editMode}
                        layerZ={90}
                        onReorder={(setUid, list) => setEditorBlocks((prev) => prev.map((b) => (b.uid === setUid ? { ...b, songs: list } : b)))}
                        onRemoveSong={handleEditorRemoveSong}
                        onMoveSong={(songUid, to) => setEditorBlocks((prev) => moveSongToSet(prev, songUid, to, () => ({ uid: newEditorKey(), songs: [] })))}
                        noHint={editDeck}
                        onAddSongs={openEditorPicker}
                        onNewSet={handleEditorNewSet}
                        onNameSet={(uid, name) => setEditorBlocks((prev) => prev.map((b) => (b.uid === uid ? { ...b, name } : b)))}
                        onMoveSet={(uid, delta) => setEditorBlocks((prev) => moveSet(prev, uid, delta))}
                        onRemoveSet={removeEditorSet}
                        // A tap opens the song, with the setlist around it; while editing too, as in a gig.
                        openWhileEditing
                        onOpenSong={songPages ? (item) => {
                          const at = editorRows.findIndex((r) => r.item.uid === item.uid);
                          if (at >= 0) openSetAt(at);
                        } : undefined}
                        facts={(item) => {
                          const song = songsById.get(item.songId);
                          return { title: song?.title, artist: song?.artist, own: song && ownKeyOf(song), inSet: item.key, seconds: song?.duration_seconds, rowId: item.rowId };
                        }}
                        // Reading, the key is at the end of the row, where a tap changes it for the band's admins.
                        keyAtEnd={songPages}
                        onKey={canEditThis ? (item) => setKeyRow({ rowId: item.rowId!, songId: item.songId, setlistId: editingSetlistId, name: editingSetlistName.trim() || t('Setlist') }) : undefined}
                        after={afterRow}
                        marker={(item) => item.uid === practicedRow ? (
                          <span className="min-w-5 shrink-0 -mx-1 w-7 h-7 rounded-full bg-accent text-accent-foreground flex items-center justify-center" data-testid="practiced-row">
                            {practicePlays ? <Volume2 className="w-4 h-4" aria-hidden /> : <Pause className="w-4 h-4" aria-hidden />}
                            <span className="sr-only">{t('Practicing now')}</span>
                          </span>
                        ) : null}
                        note={(item) => fromSite?.id === editingSetlistId && item.rowId && fromSite.notes.has(item.rowId) ? (
                          <span className="bw-body-sm text-muted-foreground mt-1 [overflow-wrap:anywhere]">{fromSite.notes.get(item.rowId)}</span>
                        ) : null}
                      />
                    </section>}
                    {!audioFirst && <OfflineAudioCard personal line className="border-t border-border pt-3" songs={editorAudio} bandId={editorBandRef.current.id} />}
                  </div>
                  {/* Its last songs rest above the mini player. */}
                  <MiniPlayerEndSpacer watch={editMode} />
                </motion.div>

                {/* Reading: Practice setlist for everyone, Edit apart for admins (case 51). */}
                {!editMode && (editorSongs.length > 0 || canEditThis || !!editorError) && (
                  <div className="bw-setlist-bar bw-pane-col shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
                    {/* Not loaded, not deleted, not exported: said while reading too. */}
                    {editorUnread && <NoSignal className="max-w-[40rem] w-full">{t('No signal. Open this setlist once with signal and it stays on this device.')}</NoSignal>}
                    {editorError && !editorUnread && <div className="max-w-[40rem] w-full pb-3"><FormError>{editorError}</FormError></div>}
                    {running && songPages && <div ref={playerDock} data-player-dock className="max-w-[40rem] w-full" />}
                    <div className={cn('max-w-[40rem] w-full flex flex-wrap items-center gap-3', running && songPages && !editorLoadFailed && 'hidden')}>
                      {editorSongs.length > 0 && running && !songPages && (
                        <PillButton
                          className="flex-1"
                          variant={practicePlays ? 'dark' : 'primary'}
                          icon={practicePlays ? <Pause className="w-[18px] h-[18px]" /> : <Play className="w-[18px] h-[18px]" />}
                          loading={playerStatus === 'loading'}
                          onClick={() => {
                            haptic.tap();
                            if (practicePlays) togglePlay();
                            else resumePractice();
                          }}
                        >
                          {practicePlays ? t('Pause') : t('Resume')}
                        </PillButton>
                      )}
                      {editorSongs.length > 0 && !running && (
                        <PillButton className="flex-1" icon={<Play className="w-[18px] h-[18px]" />} onClick={practiceSetlist}>
                          {songPages ? t('Play setlist') : t('Practice setlist')}
                        </PillButton>
                      )}
                      {editorLoadFailed && !editorUnread && editingSetlistId && (
                        <PillButton icon={<RefreshCw className="w-[18px] h-[18px]" />} onClick={rereadEditor}>
                          {t('Try again')}
                        </PillButton>
                      )}
                      {canEditThis && !editorLoadFailed && (
                        <PillButton
                          variant="outline"
                          fullWidth={editorSongs.length === 0}
                          icon={<Pencil className="w-[18px] h-[18px]" />}
                          onClick={() => setSetlistEditing(true)}
                        >
                          {t('Edit')}
                        </PillButton>
                      )}
                    </div>
                  </div>
                )}
                {editMode && !editDeck && <div className="bw-setlist-bar bw-pane-col shrink-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
                  {editSave}
                </div>}
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>,
      document.body,
      )}

      <DeleteChatSheet
        open={!!confirmDelete}
        title={confirmDelete?.title}
        body={confirmDelete?.body}
        deleting={deleting}
        onCancel={() => !deleting && setConfirmDelete(null)}
        onConfirm={() => void confirmDeletion()}
      />
    </>
  );

  // The same place in both layouts: a tablet turned or a foldable opened keeps
  // the open song, its editor and what is being typed (they were closed).
  const overlays = <React.Fragment key="over">{repOverlays}</React.Fragment>;

  if (hubShell) {
    const repTabs: HubTab[] = [
      { key: 'songs', label: t('Songs'), count: all ? songsInAll : songsNotRead ? undefined : shownSongs.length },
      { key: 'setlists', label: t('Setlists'), count: all ? setlistsInAll : setlistsNotRead ? undefined : shownSetlists.length },
    ];
    const filters: { key: SongFilter; label: string; count?: number }[] = [
      { key: 'all', label: t('All') },
      { key: 'ready', label: t('Ready'), count: stats.ready },
      { key: 'learning', label: t('Learning'), count: stats.learning },
      ...(stats.suggested > 0 ? [{ key: 'suggested' as const, label: t('Suggested'), count: stats.suggested }] : []),
    ];
    const showFilters = viewMode === 'songs' && !all && songs.length > 0;
    const extra = (
      <>
        {showFilters && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <FilterRow label={t('Filter by status')} choices={filters} value={songFilter} onPick={setSongFilter} size={beside ? 'md' : 'sm'} />
            {!beside && suggestionsPill}
          </div>
        )}
        {beside ? suggestionsRow : !showFilters && suggestionsPill && <div className="flex">{suggestionsPill}</div>}
      </>
    );
    /** Two columns with nothing to open: the empty list's words and ways stand on the right (bw/StartPage.tsx). */
    // It says what the list says: every place under "All", nothing to tap when a search or a filter shows none.
    const start = all
      ? allRows.length
        ? { line: allRows.found.length + allRows.foundSets.length === 0 ? undefined : viewMode === 'songs' ? t('Tap a song to play it, open its lyrics or edit it.') : t('Pick a setlist to edit it here.') }
        : allRows.failed
          ? { failed: { ...failedWords(allRows.failedBands, places!, t), onRetry: () => { places!.refresh(); places!.retry(); } } }
          : allRows.read ? { empty: true, title: viewMode === 'songs' ? t('No songs yet') : t('No setlists yet') } : {}
      : listNotRead || (mine && places.mineState === 'failed')
      ? { failed: { message: t('Could not load your songs and setlists'), noSignal: t('No signal. Open Repertoire once with signal and it stays on this device.'), onRetry: mine && places.failed ? places.retry : () => (retryAsk.current?.kind === 'song' ? askAgain(retryAsk.current) : void fetchData()) } }
      : viewMode === 'setlists'
        ? shownSetlists.length ? { line: filteredSetlists.length ? t('Pick a setlist to edit it here.') : undefined } : { empty: true, title: t('No setlists yet'), line: t('Organize your repertoire into performance sets, weddings or gig playlists.') }
        : shownSongs.length
          ? { line: filteredSongs.length ? t('Tap a song to play it, open its lyrics or edit it.') : undefined }
          : mine
            ? {
                empty: true,
                testId: 'my-songs-empty',
                title: t('Songs of your own'),
                line: t('Only you see them, and they follow you in every band. When one is ready, suggest it.'),
                rows: places?.bands.length ? [{ icon: <Music2 />, title: t('Bring from a band'), onClick: () => setBringOpen(true) }] : [],
              }
            : {
                empty: true,
                title: t('No songs in library'),
                line: noSongsLine,
                rows: isAdmin
                  ? [
                      { icon: <FileText />, title: t('Paste a list'), onClick: () => setPasteOpen(true) },
                      { icon: <Upload />, title: t('Import list (CSV/TXT)'), onClick: () => importInputRef.current?.click() },
                    ]
                  : [],
              };
    return (
      <>
        <HubLayout
          data-testid="repertoire-hub"
          hub="repertoire"
          title={mine ? t('My songs') : t('Repertoire')}
          overline={overBand}
          context={repertoireLine}
          onBack={onClose}
          actions={repActions}
          lead={whoseSongs}
          place={beside && whoseSongs && places ? <PlaceButton places={places} onPick={goPlace} /> : undefined}
          search={{
            value: searchQuery,
            onChange: setSearchQuery,
            placeholder: viewMode === 'songs' ? t('Search songs, artists…') : t('Search setlists…'),
          }}
          tabs={repTabs}
          tab={viewMode}
          // 12-20 case 1: the setlist open on the right closes with its tab
          // (asking first when it has changes), so a song picked next shows.
          closeDetailOnTab={false}
          onTab={(k) => {
            if (k === viewMode) return;
            guardEditor(() => leaveAddSong(() => leaveSetPage(() => {
              if (editingSetlistId) closeSetlistEditor();
              setOpenSongId(null);
              setViewMode(k as ViewMode);
            })));
          }}
          extra={extra}
          primary={repCta ? addButton : undefined}
          waiting={loading}
          // Two columns: the suggestions are the detail too (12-20 case 2). Elsewhere they cover the hub on their
          // own (z-74) and must not get the hub's scrim over them.
          // A song opened in its setlist (from a gig), or still being read, is beside the list too.
          detailOpen={(addOnPage && showAddSong) || !!editingSetlistId || !!setPage || !!waitingFor || (viewMode === 'songs' && !!openSong) || (beside && !!suggestionsScreen)}
          onCloseDetail={(goingOn) => {
            if (addOnPage && showAddSong) runGuarded(() => setShowAddSong(false));
            else if (beside && suggestionsScreen) closeSongSuggestions();
            // Closing it goes back to where it was asked for (a gig, Home): not when another row or tab was tapped,
            // which takes its place by itself (leaveSetPage).
            else if (setPage || waitingFor) {
              if (!goingOn) closeSongPage();
            }
            else if (openSongId) setOpenSongId(null);
            else requestCloseSetlistEditor();
          }}
          start={start}
        >
          <div className="bw-rep-list flex flex-col gap-4 pt-2 pb-6">{repBody}</div>
        </HubLayout>
        {overlays}
      </>
    );
  }

  return (
    <>
    <motion.div
      key="phone"
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ type: 'tween', duration: 0.3, ease: 'easeOut' }}
      {...leftScroll('repertoire', `list ${viewMode}`)}
      className="bw-rep-page bw-pane-hub fixed inset-0 z-[70] bg-background text-foreground flex flex-col overflow-y-auto"
      style={{
        overscrollBehaviorX: 'none',
        touchAction: 'pan-y',
      }}
    >
      <ScreenHeader
        onBack={onClose}
        backLabel={t('Go back')}
        overline={overBand}
        title={mine ? t('My songs') : t('Repertoire')}
        // Back stays in reach down the list, as on every other page of the band.
        collapseTitle={mine ? t('My songs') : t('Repertoire')}
        // Part U · U1.3: the numbers are one line under the title, so the
        // songs start above the fold (the full card stays on iPad and the Duo Display).
        context={repertoireLine}
        actions={repActions}
      >
        {laptop && repertoireCard && <div className="bw-hub-fold">{repertoireCard}</div>}
      </ScreenHeader>

      <div className="bw-rep-body flex-1 flex flex-col gap-4 px-4 pt-4 max-w-2xl mx-auto w-full" style={{ paddingBottom: repCta ? 24 : 'calc(var(--safe-bottom) + 40px)' }}>
        {repBody}
      </div>

      {/* Part U · U1.1: the screen's one primary, pinned at the bottom (the empty states have their own). */}
      {repCta && (
        <div className="bw-sticky-cta sticky bottom-0 px-4 pt-3 bg-background" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
          <div className="max-w-2xl mx-auto w-full">
            {addButton('primary')}
          </div>
        </div>
      )}

    </motion.div>
    {overlays}
    </>
  );
};

export default SetlistManagerView;

/** A band's name, or another language, can be longer than the button: it goes on two lines, never past its edge. */
const ADD_WRAPS = 'h-auto min-h-14 py-2 whitespace-normal !leading-tight text-balance';

/** Puts a row back where it was (Undo, or its delete failed). */
function putBack<T extends { id: string }>(list: T[], row: T, index: number): T[] {
  if (list.some((r) => r.id === row.id)) return list;
  const at = index < 0 ? list.length : Math.min(index, list.length);
  return [...list.slice(0, at), row, ...list.slice(at)];
}

/** 317: a row's "Waiting to send" (kept on this phone) or "Not saved" (refused: in the not-saved list). */
const RowState: React.FC<{ state: 'waiting' | 'notSaved' | null; /** In the row open now, on the inverse color. */ on?: boolean }> = ({ state, on = false }) => {
  const t = useT();
  if (!state) return null;
  return state === 'waiting' ? (
    <span className={cn('inline-flex items-center gap-1 bw-label-xs', on ? 'opacity-70' : 'text-muted-foreground')}>
      <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden />
      {t('Waiting to send')}
    </span>
  ) : (
    <span className={cn('inline-flex items-center gap-1 bw-label-xs', !on && 'text-destructive')}>
      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden />
      {t('Not saved')}
    </span>
  );
};
