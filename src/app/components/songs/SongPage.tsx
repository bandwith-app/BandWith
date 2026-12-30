import { LinkedText } from '@/app/components/ui/LinkedText';
import { leftScroll } from '@/app/nav/leftOpen';
import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  Check,
  FileMusic,
  Guitar,
  Link as LinkIcon,
  Loader2,
  Lock,
  MessageSquare,
  Mic,
  MoreHorizontal,
  Music2,
  Pause,
  Pencil,
  Play,
  Plus,
  StickyNote,
  Trash2,
  Users,
  Youtube,
} from '@/app/components/icons';
import { PaneHead } from '@/app/components/bw/PaneHead';
import { IconButton, ScreenHeader } from '@/app/components/bw/Screen';
import { OptionsSheet, type SheetAction } from '@/app/components/bw/Sheets';
import { useCopyToBands } from './CopyToBandsSheet';
import { PillButton } from '@/app/components/bw/Form';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { useBandFlag } from '@/lib/flags';
import { SongBandScope, useBandOf } from '@/lib/songBand';
import { useOptionalAuth } from '@/lib/AuthContext';
import { loadScores, useSongScore } from '@/lib/score/store';
import { bandScore, followedForm } from '@/lib/score/stage';
import { ScorePane } from '@/app/components/score/ScorePane';
import { ScorePartsSheet } from '@/app/components/score/ScorePartsSheet';
import { useSystemBack } from '@/lib/backStack';
import { besideList, paneMotion, useHubWaits, waitsUnder } from '@/lib/restingPane';
import { closeLyrics, useLyricsDoc } from '@/lib/lyrics';
import { openMarks } from '@/lib/songPage/bandMarks';
import { hasInlineChords, normalizeLyrics, availableViews, type SongView } from '@/lib/songFormat';
import { changeAtNextPlay, holdPlayer, playerState, playTrack, stopPlayer, togglePlay, usePlayer } from '@/lib/audioPlayer';
import { startPractice } from '@/lib/practiceSession';
import { getSongUsage, type Song } from '@/lib/services/songs';
import { needsDeleteConfirm } from '@/lib/deleteImpact';
import { useOnline } from '@/lib/offline/useOnline';
import { useLyricsSize } from '@/app/components/ui/LyricsViewer';
import { SongBody, useSongViewPreference } from '@/app/components/ui/SongViews';
import { TransposeControl, TransposeProvider, useKeyInSet } from '@/app/components/ui/Transpose';
import { asSongChart, songKeyOf } from '@/lib/ireal';
import { VoiceAssignmentScope } from '@/app/components/songs/WhoSingsWhat';
import { MyNotesBar, openNoteFor, PersonalLayerScope, type HeldPlace } from '@/app/components/songs/PersonalLayer';
import { FromRehearsalStrip } from '@/app/components/songs/FromRehearsalStrip';
import { useMemberNames } from '@/app/components/ui/VoiceParts';
import { withBandFiles, type BandFiles } from '@/lib/mySongs/files';
import { filesOf, songHeard, songWith, type SongFileRole } from '@/lib/songAudio';
import { useFollowSongFiles } from '@/lib/useFollowSongFiles';
import { songReadinessLabel, SongReadinessRow, SongReadinessSheet } from '@/app/components/songs/LiveReadiness';
import { LIVE_STEP_OF_CHECK, type LiveStep } from '@/app/components/songs/SongLiveSection';
import { OpenRow } from '@/app/components/songs/editor/parts';
import { FollowHint } from '@/app/components/songs/FollowHint';
import { wantsFollowHint } from '@/lib/songNextStep';
import { SongEditorPage } from '@/app/components/songs/editor/SongEditorPage';
import { SongSuggestPage } from '@/app/components/songs/editor/SongSuggestPage';
import { fileNameOf, SongEditor, type SetStatusResult } from '@/app/components/songs/SongEditor';
import { openSongSuggestions, openSuggestChange } from '@/lib/services/songSuggestions';
import { useWaitingSuggestions } from '@/app/hooks/useWaitingSuggestions';
import { isBrokenLink, isStoredSongFile, resolveSongFileUrl } from '@/lib/services/songFiles';
import { asEdited } from '@/lib/songDraft';
import { OPEN_SONG_SECTION, splitChordsLink, type SongStep } from '@/lib/songEdit';
import { readKeptEdit, songEditorDraftKey } from '@/lib/songEditorDraft';
import { readKeptSuggestion } from '@/lib/suggestDraft';
import { openLinkInApp } from '@/lib/openLink';
import { Capacitor } from '@capacitor/core';
import { SavedAudioRow } from '@/app/components/songs/SavedAudioRow';
import { useKeepAwake } from '@/lib/posture';
import type { ReadinessKey } from '@/lib/liveReadiness';
import { useLiveV2 } from '@/lib/liveV2';
import { lightAround, songPartsOf } from '@/lib/repertoireSpot';
import { useSongPageV2 } from '@/lib/songPageV2';
import { setSongFull, useSongFull } from '@/app/components/songs/reading/useSongFull';
import { SongReading } from '@/app/components/songs/reading/SongReading';
import type { SongStatus } from '@/app/components/songs/reading/SongOptions';
import { usePersonalLayer } from '@/lib/services/personalLayer';
import { usePlaceName } from '@/app/components/songs/reading/SongPlayParts';
import { useSongPlay } from '@/app/components/songs/reading/useSongPlay';
import { useClickTrack } from '@/app/components/songs/track/useClickTrack';
import { planAgainst } from '@/lib/track/plan';
import { outputNow, setOutput, howPlays, setPlaying } from '@/lib/track/playing';
import { playsFromSong } from '@/lib/track/live';
import { useSayOnScreen } from '@/lib/songPage/onScreen';
import { useSetlistStart } from '@/app/components/songs/reading/useSetlistStart';
import type { SongInSetlist } from '@/lib/songPage/inSetlist';
import { raiseAboveOpenPanes } from '@/lib/raiseLayer';
import { useReadingView } from '@/app/components/songs/reading/useReadingView';
import { drawnKey, useSetKeySpoken } from '@/app/components/songs/reading/SetKey';
import { playedKeyOf, setShift } from '@/lib/songPage/setKeys';

/** Ask an open song page to show a step (the chord editor's "Add the lyrics", openSongAt). */
export { OPEN_SONG_SECTION };

/**
 * The song page (Dec 20 feedback, block 3, case 33): a page for playing.
 *   head    artist · in N setlists, the title, chips key / BPM / meter /
 *           length / status, and the views the song has: Lyrics · Chords ·
 *           Chart · Score
 *   body    the band's notes, the song in the view picked, its files (what
 *           each is and where the band uses it, case 45) and "Just for you"
 *   bottom  the lime Practice, the Editor (admins) and Options
 * Admins edit in the Editor, which opens in this page (case 34): Easy or
 * Expert, one draft, one Save (SongEditor). No tabs of sections, no pencils.
 * With the band flag `song_page_v2` (docs/flags.md) the page opens on the music
 * instead (reading/SongReading.tsx); everything it knows and does is still here.
 * Phones: a full-screen page. Tablets and the open Duo: the hub's detail
 * pane (tablet.css / duo-panes.css place `.bw-pane-detail`).
 */

/** The old sections, still accepted by callers (they open the editor at their step). */
export type SongSection = 'info' | 'lyrics' | 'files' | 'notes';
/** The views of the page: the three of the song's text and its score file. */
type PageView = SongView | 'score';

/** Where the page opens: a step of the editor (admins), the page itself for members. */
export type SongOpenAt = {
  id?: string;
  step?: SongStep | LiveStep;
  section?: SongSection | 'live';
  /** Everyone on the page, admins too. */
  page?: boolean;
} | null;

/** A legacy section or Live step → the editor's step. */
export const stepOf = (at: { section?: string; step?: string } | null | undefined): SongStep | null => {
  if (!at) return null;
  if (at.step) return at.step as SongStep;
  if (at.section === 'live') return 'timing';
  if (at.section === 'files' || at.section === 'notes' || at.section === 'lyrics' || at.section === 'info') return at.section;
  return null;
};

export interface SongPageProps {
  song: Song | null;
  isAdmin: boolean;
  /** The page sits in a hub's detail pane (tablet, open Duo) rather than over the screen. */
  pane: boolean;
  /** Beside the list it came from, on two columns: no Back of its own, and it doesn't slide in. `resting`: nobody opened it, it is only shown. */
  beside?: boolean;
  resting?: boolean;
  onClose: () => void;
  onPlay: (song: Song, setKey?: string | null) => void;
  onOpenChart: (song: Song) => void;
  /** @deprecated the Editor edits the song now; kept for callers still passing it. */
  onEdit?: (song: Song) => void;
  /** The editor saved the song: the list shows the saved values. */
  onSaved?: (song: Song) => void;
  /** Open on a step: the editor there (admins), else the page. */
  openAt?: SongOpenAt;
  /** A notification about this song: the page (not its editor), with what changed lit once it is `ready` (read again). */
  spot?: { id: string; fields?: string[]; n: number; ready: boolean } | null;
  /** Lit, or not (the editor was opened meanwhile): the page opened again is only the page. */
  onSpotDone?: (lit: boolean) => void;
  onSuggestChange: (song: Song) => void;
  /** Ready / Learning / approve; resolves false when the status wasn't written (the song keeps its own). */
  onSetStatus: (song: Song, status: Song['status'], how?: { quiet?: boolean }) => Promise<SetStatusResult> | SetStatusResult;
  onDelete: (song: Song) => void;
  onOpenExternal: (song: Song) => void;
  /** More options (e.g. "Copy to my bands"), after the page's own. */
  extraActions?: (song: Song) => SheetAction[];
  /** Asked for from elsewhere and not read yet: the page is there at once, and says why when the song can't be shown. */
  waiting?: { id: string; title: string | null; inSetlist?: boolean; failed: string | null; retry?: () => void } | null;
  /** The page of its setlist, when that one comes after it (Resume): this one goes in front again. */
  over?: string | null;
  /** A gig opened since covers it (two columns): what is asked of it opens it anew, in front. */
  beneath?: boolean;
  /** Opened from To practice: the rehearsal's notes on it are open. */
  practise?: boolean;
  /** Opened from a setlist: its place there, what comes before and after (the new page). */
  setlist?: SongInSetlist | null;
  /**
   * The person's own songs ("My songs" fills it in). `own`: the song is in their private list,
   * where there is no band to suggest to, copy from or write a note for. `action`: its row in
   * Options, right after editing. `state`: its card, first under the title, scrolling with the page.
   * `files`: what its band still lends it, played and read here and never saved on it.
   */
  mySongs?: { own?: boolean; action?: SheetAction | null; state?: React.ReactNode; files?: BandFiles | null };
  /** A song of another of my bands than the open one: whose it is, over the words. */
  owner?: React.ReactNode;
  /** More than one version of the song (mine, a band's): whose this is, and the way to the others. */
  version?: { name: string; onOpen: () => void } | null;
  /** The song the page was opened on: another version of it shown there is the same page. */
  pageOf?: string;
  /** The editor closed on something saved: the song as it was, and as it is now. */
  onEdited?: (before: Song, after: Song) => void;
}

/** The openAt requests already followed (a page opened again doesn't follow it again). */
const openedAt = new WeakSet<object>();

const formatLength = (s?: number) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : null);
const isImage = (ref: string) => /\.(png|jpe?g|webp|gif|heic)(\?|$)/i.test(ref);

export const SongPage: React.FC<SongPageProps> = (props) => {
  const { song, pane, beside = false, resting, onClose } = props;
  const waiting = song ? null : (props.waiting ?? null);
  const waits = useHubWaits('repertoire');
  const t = useT();
  // Its own band's people and role, whichever band is open.
  const band = useBandOf(song?.band_id, props.isAdmin, props.mySongs?.own);
  // The whole window for the song while it is read or played on two columns (reading/useSongFull.ts).
  const { full } = useSongFull(pane);
  const open = !!song || !!waiting;
  React.useEffect(() => (open ? () => setSongFull(false) : undefined), [open]);
  const whole = full && open;
  React.useLayoutEffect(() => {
    if (!whole) return;
    document.documentElement.setAttribute('data-bw-song-full', '');
    return () => document.documentElement.removeAttribute('data-bw-song-full');
  }, [whole]);
  useSystemBack((!!song && !beside) || !!waiting, () => {
    onClose();
    return true;
  });
  // Another song tapped in the list while the reader shows this one (Practice):
  // the reader sat over the new song's page, so the tap seemed to do nothing
  // (owner 12-18, iPad landscape). The tapped song shows at once; the
  // recording keeps playing in the mini player.
  const reader = useLyricsDoc();
  const shownId = React.useRef(song?.id ?? null);
  React.useEffect(() => {
    const was = shownId.current;
    shownId.current = song?.id ?? null;
    if (song && was && was !== song.id && reader?.songId && reader.songId !== song.id) closeLyrics();
  }, [song, reader]);
  return createPortal(
    <AnimatePresence>
      {(song || waiting) && (
        <motion.div
          // A setlist is one page: its songs change inside it.
          key={props.setlist || waiting?.inSetlist ? 'setlist' : (props.pageOf ?? (song ?? waiting)!.id)}
          {...(pane ? paneMotion(beside) : { initial: { opacity: 0, y: 24 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: 24 }, transition: { type: 'spring' as const, damping: 32, stiffness: 340 } })}
          {...besideList(beside, resting)}
          {...waitsUnder(waits)}
          {...leftScroll('repertoire', `song ${song?.id}`)}
          className={cn('bw-pane-detail bw-song-page fixed inset-0 z-[72] bg-background text-foreground flex flex-col overflow-y-auto overflow-x-hidden', whole && 'bw-song-full')}
          style={{ overscrollBehaviorX: 'none', touchAction: 'pan-y' }}
          role={beside ? 'region' : 'dialog'}
          aria-label={song?.title ?? waiting?.title ?? t('Song')}
          data-testid="song-page"
        >
          <span key={props.over ?? ''} ref={raiseAboveOpenPanes} hidden aria-hidden />
          {waiting && <SongWait {...waiting} pane={pane} onClose={onClose} />}
          {song && props.setlist && (
            <span role="status" className="sr-only">
              {props.setlist.spare ? `${t('Spares')} · ${song.title}` : t('{n} of {total} · {name}', { n: props.setlist.index + 1, total: props.setlist.total, name: song.title })}
            </span>
          )}
          {song && <SongBandScope band={band}>
            <SongPageBody key={props.setlist ? `${song.id}:${props.setlist.index}` : song.id} {...props} song={song} isAdmin={band ? band.isAdmin : props.isAdmin} />
          </SongBandScope>}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};

/** The song on its way (or why it isn't): its own page from the first moment, with the way back. */
const SongWait: React.FC<{ title: string | null; failed: string | null; retry?: () => void; pane: boolean; onClose: () => void }> = ({ title, failed, retry, pane, onClose }) => {
  const t = useT();
  return (
    <>
      <ScreenHeader pane={pane} onBack={onClose} backLabel={t('Back')} title={title || t('Song')} titleSize="h1" />
      <div className="px-4 pt-6 flex flex-col items-start gap-4">
        {failed ? (
          <>
            <p role="alert" className="bw-body-lg">{failed}</p>
            {retry && (
              <PillButton fullWidth={false} onClick={retry}>
                {t('Try again')}
              </PillButton>
            )}
          </>
        ) : (
          <p role="status" className="bw-body-lg text-muted-foreground flex items-center gap-3">
            <Loader2 className="w-5 h-5 animate-spin" aria-hidden />
            {t('Loading…')}
          </p>
        )}
      </div>
    </>
  );
};

const SongPageBody: React.FC<SongPageProps & { song: Song }> = ({
  song,
  isAdmin,
  pane,
  beside,
  resting,
  onClose,
  onPlay,
  onOpenChart,
  onSuggestChange,
  onSetStatus,
  onDelete,
  onOpenExternal,
  onSaved,
  openAt,
  spot,
  onSpotDone,
  extraActions,
  mySongs,
  owner,
  version,
  onEdited,
  setlist,
  practise,
  beneath,
}) => {
  const t = useT();
  const player = usePlayer();
  // Practising the song, hands on the instrument: the screen stays on while
  // its page is open, and may sleep once closed.
  useKeepAwake(true);
  const { size } = useLyricsSize();
  const [optionsOpen, setOptionsOpen] = React.useState(false);
  /** The editor, open in this page (admins; `suggest`: a member, for the admins), at a step; `rev` re-applies the same step. */
  const [editing, setEditing] = React.useState<{
    step: SongStep | null;
    rev: number;
    suggest?: boolean;
  } | null>(null);
  /** The new page's sheets: the song's files, what Live needs. */
  const [filesOpen, setFilesOpen] = React.useState(false);
  const [liveOpen, setLiveOpen] = React.useState(false);
  const edit = React.useCallback((step: SongStep | null) => {
    setFilesOpen(false);
    before.current ??= now.current;
    setEditing((e) => ({ step, rev: (e?.rev ?? 0) + 1 }));
  }, []);
  // The page shows what the editor just saved, before the list catches up.
  const [local, setLocal] = React.useState<Song>(song);
  React.useEffect(() => setLocal(song), [song]);
  const current = local.id === song.id ? local : song;
  const now = React.useRef(current);
  now.current = current;
  /** The song when its editor was opened. */
  const before = React.useRef<Song | null>(null);
  const saved = (s: Song) => {
    now.current = s;
    setLocal(s);
    onSaved?.(s);
  };

  // "In 3 setlists": read when the page opens (the list doesn't carry it).
  const online = useOnline();
  const [setlists, setSetlists] = React.useState<string[] | null>(null);
  /** Deleted, it asks first and can't be undone: an upcoming gig plays it, or that can't be told. Null: not read yet. */
  const [deleteAsks, setDeleteAsks] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    let live = true;
    setSetlists(null);
    setDeleteAsks(null);
    void (async () => {
      try {
        const u = await getSongUsage(song.id);
        if (!live) return;
        setSetlists(u ? u.setlists : null);
        setDeleteAsks(needsDeleteConfirm(u ? u.gigs : null));
      } catch {
        /* the overline just leaves the count out */
      }
    })();
    return () => {
      live = false;
    };
  }, [song.id]);

  const lyrics = normalizeLyrics(current.lyrics);
  const { chart, marks } = React.useMemo(() => openMarks({ chord_chart: current.chord_chart, band_marks: current.band_marks }), [current.chord_chart, current.band_marks]);
  const content = React.useMemo(() => ({ lyrics, chart, marks }), [lyrics, chart, marks]);
  const textViews = availableViews(content);
  const hasChords = !!chart || hasInlineChords(current.lyrics);
  // The band's recording and sheet, on a song of mine that has none: only to play and read. `current` is what is saved.
  const lent = mySongs?.files ?? null;
  const heard = React.useMemo(() => {
    const s = withBandFiles(current, lent);
    // "Play over it": the track, with its bars; the recording stays there to listen to.
    return s.backing_track && filesOf(s).track ? songWith(s, 'track') : songHeard(s);
  }, [current, lent]);
  // A file removed or replaced, here or by a bandmate, stops if it sounds.
  useFollowSongFiles(current.id, React.useMemo(() => [{ ...heard, id: current.id }], [heard, current.id]));
  const score = heard.chart_url || null;
  // The digital score (320), with a part for each player; admins add it while the band has the feature.
  const ownDigital = useSongScore(song.band_id, song.id);
  const lentDigital = useSongScore(lent?.score?.bandId, lent?.score?.songId);
  // In the band's key, measured from the song as it is (move.ts): what draws its notes moves them as far.
  const digital = bandScore(ownDigital ?? lentDigital, { key: current.key, chart: asSongChart(current.chord_chart), lyrics: current.lyrics });
  const scored = React.useMemo(() => (digital?.form ? { ...current, form: digital.form.chart } : current), [current, digital]);
  const scoresOn = useBandFlag(song.band_id, 'digital_scores');
  const memberNames = useMemberNames();
  const [partsOpen, setPartsOpen] = React.useState(false);
  const views: PageView[] = [...textViews, ...(score || digital ? (['score'] as const) : [])];
  const isThisTrack = player.track?.id === song.id;
  const playing = isThisTrack && player.status === 'playing';

  // The person's own pick between the views, kept for every song (SongViews).
  const [preferred, setPreferred] = useSongViewPreference(digital);
  const [scoreView, setScoreView] = React.useState(false);
  // The page that opens on the music picks its view its own way.
  const reading = useSongPageV2();
  const readable = React.useMemo(() => ({ lyrics, chart, marks, score, digital }), [lyrics, chart, marks, score, digital]);
  const read = useReadingView(song.id, readable);
  const writing = !!editing && (editing.suggest ? reading && !isAdmin && !mySongs?.own : isAdmin);
  // Playing, in the page itself (Repertoire 2.0): nothing of it runs on today's page, nor under the editor.
  // Track left, click right: the admin who runs the track, on their own device. Nobody else hears it so.
  // With no paid plan any more it is in stereo again, and the choice is kept.
  const clickHere = useClickTrack(song.band_id);
  // Only a song on bars with its tempo confirmed has a click to put there: every other one stays in stereo.
  const trackPlan = planAgainst(heard.track_plan, heard);
  const [, setOutputs] = React.useState(0);
  const split = isAdmin && !!heard.backing_track && clickHere && outputNow() === 'split' && !!trackPlan && trackPlan.file === heard.audio_url && trackPlan.ok.grid && trackPlan.click > 0;
  const onStereo = () => {
    setOutput('stereo');
    setOutputs((n) => n + 1);
  };
  const play = useSongPlay({ song: heard, lyrics, chart, form: digital?.form?.chart ?? null, on: reading && !writing, onEnd: setlist?.ended, goesOn: !!setlist?.goesOn, split, onStereo, setKey: setlist?.key });
  // Closing the editor finds the list there again.
  React.useEffect(() => {
    if (editing) setSongFull(false);
  }, [editing]);
  const soon = useSetlistStart(reading && !writing ? setlist : null, play, views.length > 0 || play.sources.length > 0);
  useSayOnScreen(reading ? song.id : null, writing ? 'editor' : 'page');
  const placeName = usePlaceName();
  const myNotes = usePersonalLayer(reading ? song.id : null).notes;
  const fromRef = React.useRef(play.from);
  fromRef.current = play.from;
  const playFrom = React.useCallback(
    (at: HeldPlace) => {
      const f = fromRef.current(at);
      return f && { place: placeName(f.place), go: f.go };
    },
    [placeName],
  );
  /** The view that shows what a notification says changed, over the person's own until they pick one. */
  const [spotView, setSpotView] = React.useState<SongView | null>(null);
  const ownView: SongView | null = textViews.includes(preferred) ? preferred : textViews.includes('chords') && preferred === 'structure' ? 'chords' : textViews[0] ?? null;
  const textView = spotView && textViews.includes(spotView) ? spotView : ownView;
  const shownView: PageView | null = reading ? read.view : (scoreView && score) || (digital && preferred === 'score' && !spotView) ? 'score' : textView ?? (score || digital ? 'score' : null);
  const ownKey = songKeyOf(current.key, chart);
  // In a setlist that plays it in another key (330): that one first, then mine.
  const setKeyMoved = ownKey && setShift(setlist?.key, ownKey) ? playedKeyOf(setlist!.key, ownKey) : null;
  // The track sounds in the key the band plays: the setlist's, else the song's.
  const trackRef = heard.audio_url;
  React.useEffect(() => {
    if (!trackRef) return;
    // The same answer every other Play gets (track/live.playsFromSong).
    const was = howPlays(trackRef);
    if (!setPlaying(trackRef, playsFromSong(trackRef, { ...heard, key: ownKey }, setlist?.key, split))) return;
    const is = howPlays(trackRef);
    if (!was?.split || is?.split || was.shift !== (is?.shift ?? 0)) return stopPlayer();
    // Only the click gone (back to stereo): nothing is cut (walk 9 E3). Sounding, it goes on as it is until
    // the next Play; paused, it is read again where it was and stays paused.
    const p = playerState();
    if (!p.track || p.ref !== trackRef) return;
    if (play.phase === 'playing' || play.phase === 'counting') return changeAtNextPlay();
    const coming = p.status === 'loading';
    void playTrack(p.track, trackRef, p.position);
    if (!coming) holdPlayer();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- what is heard of the song
  }, [trackRef, JSON.stringify(trackPlan), ownKey, setlist?.key, split, heard.backing_track]);
  const { mine: semitones, setMine: setSemitones, semitones: written } = useKeyInSet(song.id, setKeyMoved ?? ownKey, ownKey);
  const songKey = setKeyMoved ?? ownKey;
  // Live-ready songs (§4): with the new Live (bar 1, the lit chord and the tempo map are its own).
  const liveV2 = useLiveV2(song.band_id);

  React.useEffect(() => {
    setEditing(null);
    setScoreView(false);
    setSpotView(null);
  }, [song.id]);

  // A notification about this song: what changed is on screen, in view and lit.
  const headRef = React.useRef<HTMLDivElement | null>(null);
  const partRefs = React.useRef<Partial<Record<'details' | 'notes' | 'words' | 'files', HTMLElement | null>>>({});
  const setPart = (part: 'details' | 'notes' | 'words') => (el: HTMLElement | null) => {
    partRefs.current[part] = el;
  };
  /** The files' list, in its sheet: lit when it is there, for a notification about them. */
  const filesEl = React.useRef<HTMLUListElement | null>(null);
  const lightFiles = React.useRef(false);
  const filesHere = React.useCallback((el: HTMLUListElement | null) => {
    filesEl.current = el;
    if (!el || !lightFiles.current) return;
    lightFiles.current = false;
    lightAround([el]);
  }, []);
  const spotNow = spot && spot.id === song.id ? spot : null;
  const spotChords = !!spotNow?.fields?.includes('chords');
  const spotWords = !!spotNow?.fields?.includes('lyrics');
  /** A part of the digital score was given to them: the score, on their part. */
  const spotScore = !!spotNow?.fields?.includes('score');
  /** A view picked since the tap: that one stays. */
  const pickedView = React.useRef(false);
  React.useEffect(() => {
    // Asked: the page, not the editor left open on it (its changes were asked about first).
    // Once: an editor opened after it, while the song is read again, stays.
    if (!spotNow) return;
    pickedView.current = false;
    setEditing(null);
  }, [spotNow?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const userId = useOptionalAuth()?.user?.id;
  React.useEffect(() => {
    // The part was given just now: read again, or it isn't on this page yet.
    if (spotNow?.n && spotScore && song.band_id) void loadScores(userId, song.band_id, [song.id]);
  }, [spotNow?.n, spotScore, song.band_id, song.id, userId]);
  React.useEffect(() => {
    if (!spotNow || pickedView.current || (!spotWords && !spotChords && !spotScore)) return;
    if (reading) {
      if (spotScore) {
        if (digital) read.show('score');
      } else if (spotWords) {
        if (read.tab !== 'lyrics') read.show('lyrics');
      } else read.show(read.tab === 'lyrics' && read.chordsHere ? 'chords' : 'structure');
      return;
    }
    setScoreView(false);
    if (spotScore) {
      setSpotView(null);
      if (digital && preferred !== 'score') setPreferred('score');
      return;
    }
    // The chords aren't in Lyrics, nor the words in Chart.
    setSpotView(spotWords ? (ownView === 'structure' ? 'lyrics' : ownView) : ownView === 'lyrics' ? (textViews.includes('chords') ? 'chords' : 'structure') : ownView);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when asked, and once the song was read again
  }, [spotNow?.n, spotNow?.ready, spotScore && !!digital]);
  React.useEffect(() => {
    if (!spotNow?.ready) return;
    if (editing) {
      onSpotDone?.(false);
      return;
    }
    // The files have their own sheet on the new page: it opens on them.
    const inSheet = reading && files.length > 0 && songPartsOf(spotNow.fields).includes('files');
    if (inSheet && filesOpen && filesEl.current) lightAround([filesEl.current]);
    else if (inSheet) {
      lightFiles.current = true;
      setFilesOpen(true);
    }
    // Removed, not changed (the note, the last file): nothing there to light but the song.
    const parts = songPartsOf(spotNow.fields).flatMap((p) => (p === 'title' ? headRef.current?.querySelector<HTMLElement>('h1') : partRefs.current[p]) ?? []);
    const there = parts.filter((el) => el.childElementCount || el.tagName === 'H1');
    const title = headRef.current?.querySelector<HTMLElement>('h1');
    if (there.length || !inSheet) lightAround(there.length ? there : title ? [title] : []);
    onSpotDone?.(true);
  }, [spotNow?.n, spotNow?.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // Members land on the page; a step that is about files or notes brings that block into view.
  const blockRefs = React.useRef<Partial<Record<'files' | 'notes', HTMLElement | null>>>({});
  const open = React.useCallback(
    (step: SongStep | null) => {
      if (isAdmin) {
        edit(step);
        return;
      }
      const block = step === 'files' || step === 'recording' ? 'files' : step === 'notes' ? 'notes' : null;
      if (reading && block === 'files') {
        setFilesOpen(true);
        return;
      }
      if (block)
        blockRefs.current[block]?.scrollIntoView?.({
          block: 'start',
          behavior: 'smooth',
        });
    },
    [isAdmin, edit, reading],
  );
  React.useEffect(() => {
    // Once, and only for its song: the page opened again later starts on the page.
    if (!openAt || openedAt.has(openAt) || (openAt.id && openAt.id !== song.id)) return;
    openedAt.add(openAt);
    if (!openAt.page) open(stepOf(openAt));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- when asked
  }, [openAt]);
  // openSongAt, the chord editor's "Add the lyrics" and other deep links.
  React.useEffect(() => {
    const on = (e: Event) => {
      const d = (
        e as CustomEvent<{
          id?: string;
          section?: SongSection | 'live';
          step?: SongStep | LiveStep;
          page?: boolean;
        }>
      ).detail;
      if (d?.id !== song.id || beneath) return;
      e.preventDefault();
      if (d.page) setEditing(null);
      else open(stepOf(d));
    };
    window.addEventListener(OPEN_SONG_SECTION, on);
    return () => window.removeEventListener(OPEN_SONG_SECTION, on);
  }, [song.id, open, beneath]);

  const mine = React.useMemo(
    () => ({
      id: song.id,
      band_id: song.band_id,
      title: current.title,
      lyrics,
    }),
    [song.id, song.band_id, current.title, lyrics],
  );
  const statusLabel = current.status === 'ready' ? t('Ready') : current.status === 'learning' ? t('Learning') : t('Suggested');
  const spokenKey = useSetKeySpoken();
  const chips = [songKey, current.bpm ? `${current.bpm} BPM` : null, current.time_signature || chart?.time || null, formatLength(current.duration_seconds)].filter(Boolean) as string[];
  const overline = [current.artist || t('Unknown artist'), setlists && setlists.length > 0 ? (setlists.length === 1 ? t('In 1 setlist') : t('In {count} setlists', { count: setlists.length })) : null]
    .filter(Boolean)
    .join(' · ');

  /* Practice: the song full screen in the reader, its recording playing (practiceSession.ts, block 3). */
  const practice = () => startPractice([heard], 0, { view: shownView ?? undefined, chart, play: isThisTrack && (player.ref ?? heard.audio_url) === heard.audio_url ? null : () => onPlay(heard, setlist?.key) });

  const fixLive = (key: ReadinessKey) => {
    const step = LIVE_STEP_OF_CHECK[key];
    edit(step === 'lyrics' ? 'lyrics' : step);
  };
  const tellAdmin = (note: string) =>
    openSuggestChange({
      id: song.id,
      band_id: song.band_id,
      title: current.title,
      artist: current.artist,
      lyrics: current.lyrics,
      notes: current.notes,
      key: current.key,
      bpm: current.bpm,
      duration_seconds: current.duration_seconds,
      start: 'note',
      note,
    });

  // Copy to my bands (case 55): an admin of another band too.
  const copyTo = useCopyToBands(current, isAdmin && !mySongs?.own);
  // What Delete does, before the tap: the words its question has when it asks.
  const withFiles = isStoredSongFile(current.audio_url) || isStoredSongFile(current.chart_url);
  const deleteHint =
    !online || deleteAsks
      ? `${withFiles ? `${t('Its uploaded recording and chart are deleted for good.')} ` : ''}${t('This can’t be undone.')}`
      : deleteAsks === null
        ? undefined
        : withFiles
          ? t('You can undo for 10 seconds, then its files are deleted for good')
          : t('You can undo for 10 seconds');
  // Options: the status, the outside link, Delete. Editing is the Editor; members suggest from the bar.
  const actions: SheetAction[] = [
    // Members: always here; the bar shows it too where it fits (case 33).
    ...(isAdmin ? [] : [{ key: 'suggest', label: t('Suggest a change'), icon: <MessageSquare />, onSelect: () => suggestChange() }]),
    ...(isAdmin && current.status !== 'ready'
      ? [
          {
            key: 'ready',
            label: t('Mark as ready'),
            icon: <CheckCircle2 />,
            onSelect: () => onSetStatus(current, 'ready'),
          },
        ]
      : []),
    ...(isAdmin && current.status !== 'learning'
      ? [
          {
            key: 'learning',
            label: current.status === 'suggested' ? t('Approve · learning') : t('Back to learning'),
            icon: <Music2 />,
            onSelect: () => onSetStatus(current, 'learning'),
          },
        ]
      : []),
    {
      key: 'ug',
      label: t('Open in Ultimate Guitar'),
      icon: <Guitar />,
      onSelect: () => onOpenExternal(current),
    },
    ...copyTo.actions,
    ...(extraActions ? extraActions(current) : []),
    ...(isAdmin
      ? [
          {
            key: 'delete',
            label: t('Delete'),
            hint: deleteHint,
            icon: <Trash2 />,
            danger: true,
            onSelect: () => onDelete(current),
          },
        ]
      : []),
  ];

  const bandNotes = splitChordsLink(current.notes);
  const viewLabel = (v: PageView) => (v === 'lyrics' ? t('Lyrics') : v === 'chords' ? t('Chords') : v === 'structure' ? t('Chart') : digital ? t('Score', { context: 'music' }) : t('Score'));
  const pickView = (v: PageView) => {
    pickedView.current = true;
    setSpotView(null);
    if (reading) {
      setFilesOpen(false);
      read.pick(v === 'chords' ? 'lyrics' : v);
      return;
    }
    if (v === 'score') {
      setScoreView(true);
      if (digital) setPreferred(v);
      return;
    }
    setScoreView(false);
    setPreferred(v);
  };

  /** The editor opens on what is being read: the words, the chart; with neither, on Details. */
  const here: SongStep | null = !reading ? null : read.view === 'structure' ? 'structure' : read.view === 'lyrics' || read.view === 'chords' ? 'lyrics' : null;
  /** A member's: the editor itself on the new page, the sheet on today's. */
  const suggestChange = (step: SongStep | null = here) => {
    if (!reading) return onSuggestChange(current);
    setFilesOpen(false);
    setEditing((e) => ({ step, rev: (e?.rev ?? 0) + 1, suggest: true }));
  };
  const draftKey = songEditorDraftKey(userId, song.id);
  // Read again when the editor closes, and when the song changes under it.
  const draftKept = React.useMemo(() => reading && !editing && (isAdmin ? !!readKeptEdit(draftKey, asEdited(current)) : !mySongs?.own && !!readKeptSuggestion(userId, current)), [reading, isAdmin, editing, draftKey, current, userId, mySongs?.own]);

  const sentWaiting = useWaitingSuggestions(reading && !isAdmin && !mySongs?.own ? current : null, userId);

  if (writing && editing?.suggest) return <SongSuggestPage song={current} pane={pane} step={editing.step} stepRev={editing.rev} onDone={() => setEditing(null)} />;
  if (writing && editing) {
    // The new page has its own editor; off, today's.
    const props = { song: current, pane, step: editing.step, stepRev: editing.rev, onDone: () => {
      setEditing(null);
      const was = before.current;
      before.current = null;
      if (was && was !== now.current) onEdited?.(was, now.current);
    }, onSaved: saved, onSetStatus, liveV2 };
    return reading ? <SongEditorPage {...props} mine={mySongs?.own} /> : <SongEditor {...props} />;
  }

  // Where a link opens (12-20 case 56): inside the app on a phone or tablet, in a new tab on a computer.
  const linkUse = `${t('Link')} · ${Capacitor.isNativePlatform() ? t('Opens inside the app') : t('Opens in a new tab')}`;
  // The song's sounds: its recording, its backing track (335), mine or a band's.
  const sounds = filesOf(heard);
  const audios = (['recording', 'track'] as const).flatMap((role): { role: SongFileRole; ref: string }[] => (sounds[role] ? [{ role, ref: sounds[role]! }] : []));
  const roleName = (role: SongFileRole) => (role === 'track' ? t('Backing track') : t('Recording'));
  const ownAudio = (ref: string) => ref === current.audio_url || ref === current.other_audio_url;
  const placeOf = (ref: string) => (ownAudio(ref) ? current.band_id : lent?.recordingBandId);
  /** Two uploads of one place: kept on this device together. */
  const both = audios.length > 1 && audios.every(({ ref }) => isStoredSongFile(ref)) && placeOf(audios[0].ref) === placeOf(audios[1].ref);
  /** Where each is heard: on stage only the one the band plays the song with. */
  const audioUse = (role: SongFileRole) =>
    audios.length < 2 ? t('Practice, rehearsals, gigs') : (role === 'track') === !!current.backing_track ? (role === 'track' ? t('Rehearsals, gigs') : t('Practice, rehearsals, gigs')) : role === 'recording' ? t('Practice') : null;
  const files: FileItem[] = [
    ...audios.map(({ role, ref }) => {
      const on = playing && (player.ref ?? heard.audio_url) === ref;
      return {
        key: role,
        kind: roleName(role),
        icon: <Mic className="w-5 h-5" />,
        name: nameOfRef(ref),
        use: ownAudio(ref) ? [roleName(role), audioUse(role)].filter(Boolean).join(' · ') : audios.length > 1 ? `${roleName(role)} · ${t('From {band}', { band: lent!.recordingFrom })}` : t('From {band}', { band: lent!.recordingFrom }),
        action: {
          label: on ? t('Pause') : t('Play'),
          icon: on ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />,
          onClick: () => {
            if (reading) {
              // The page's own player: what starts is on the page, not under its files.
              setFilesOpen(false);
              play.playFile(audios.length > 1 ? role : undefined);
            } else if (isThisTrack && (player.ref ?? heard.audio_url) === ref && player.status !== 'error') togglePlay();
            else onPlay(songWith(heard, role), setlist?.key);
          },
        },
      };
    }),
    ...(digital
      ? [
          {
            key: 'digital',
            kind: t('Digital score'),
            icon: <FileMusic className="w-5 h-5" />,
            name: t('Digital score'),
            use: [
              digital.parts.length === 1 ? t('1 part') : t('{n} parts', { n: digital.parts.length }),
              t('{n} of {total} with a player', { n: new Set(Object.entries(digital.players).flatMap(([user, p]) => (!memberNames.size || memberNames.has(user) ? [p] : []))).size, total: digital.parts.length }),
            ].join(' · '),
            action: isAdmin && ownDigital
              ? { label: t('Parts'), icon: <Users className="w-4 h-4" />, onClick: () => setPartsOpen(true) }
              : { label: t('Open', { context: 'verb' }), icon: <ArrowUpRight className="w-4 h-4" />, onClick: () => pickView('score') },
          },
        ]
      : []),
    ...(score
      ? [
          {
            key: 'score',
            kind: t('Score'),
            icon: isImage(score) ? <ScoreThumb refUrl={score} /> : <FileMusic className="w-5 h-5" />,
            name: nameOfRef(score),
            use: current.chart_url ? `${t('Score')} · ${t('Practice, rehearsals, gigs')}` : t('From {band}', { band: lent!.chartFrom }),
            action: {
              label: t('Open', { context: 'verb' }),
              icon: <ArrowUpRight className="w-4 h-4" />,
              onClick: () => onOpenChart(heard),
            },
          },
        ]
      : []),
    ...(current.youtube_url
      ? [
          {
            key: 'youtube',
            kind: 'YouTube',
            icon: <Youtube className="w-5 h-5" />,
            name: t('YouTube video'),
            use: linkUse,
            action: {
              label: t('Open', { context: 'verb' }),
              icon: <ArrowUpRight className="w-4 h-4" />,
              onClick: () => void openLinkInApp(current.youtube_url!),
            },
          },
        ]
      : []),
    ...(current.spotify_id
      ? [
          {
            key: 'spotify',
            kind: 'Spotify',
            icon: <Music2 className="w-5 h-5" />,
            name: t('Spotify'),
            use: linkUse,
            action: {
              label: t('Open', { context: 'verb' }),
              icon: <ArrowUpRight className="w-4 h-4" />,
              onClick: () => void openLinkInApp(`https://open.spotify.com/track/${encodeURIComponent(current.spotify_id!)}`),
            },
          },
        ]
      : []),
    ...(bandNotes.chordsUrl
      ? [
          {
            key: 'chords',
            kind: t('Chords link'),
            icon: <LinkIcon className="w-5 h-5" />,
            name: t('Chords link'),
            use: linkUse,
            action: {
              label: t('Open', { context: 'verb' }),
              icon: <ArrowUpRight className="w-4 h-4" />,
              onClick: () => void openLinkInApp(bandNotes.chordsUrl),
            },
          },
        ]
      : []),
  ];

  // A link saved broken (words taken for a link): said, with the way to put it right; nothing is changed by itself.
  const brokenRefs: Record<string, string | null | undefined> = { youtube: current.youtube_url, chords: bandNotes.chordsUrl };
  for (const { role, ref } of audios) if (ownAudio(ref)) brokenRefs[role] = ref;
  const shownFiles = files.map((f) =>
    isBrokenLink(brokenRefs[f.key])
      ? { ...f, name: t('Broken link'), use: t('This link doesn’t open'), action: { label: t('Fix the link'), icon: <Pencil className="w-4 h-4" />, onClick: () => (isAdmin ? edit('files') : suggestChange('files')) } }
      : f,
  );

  const filesList = (
    <>
      {files.length > 0 && (
        <ul ref={filesHere} className="flex flex-col gap-2" aria-label={t('Files')}>
          {shownFiles.map((f) => (
            <li key={f.key} className="min-h-14 flex items-center gap-3 pl-4 pr-2 py-2 rounded-[16px] bg-card text-card-foreground">
              <span className="shrink-0 flex">{f.icon}</span>
              <span className="flex flex-col flex-1 min-w-0">
                <span className="bw-label-md normal-case truncate">{f.name}</span>
                <span className="bw-body-sm text-muted-foreground">{f.use}</span>
              </span>
              <PillButton size="sm" variant="outline" fullWidth={false} icon={f.action.icon} onClick={f.action.onClick} aria-label={`${f.action.label} · ${f.name}`}>
                {f.action.label}
              </PillButton>
            </li>
          ))}
        </ul>
      )}
      {both ? (
        <SavedAudioRow key={`${sounds.recording}|${sounds.track}`} audioUrl={sounds.recording!} andUrl={sounds.track!} bandId={placeOf(sounds.recording!)} />
      ) : (
        audios.map(({ role, ref }) => isStoredSongFile(ref) && <SavedAudioRow key={ref} audioUrl={ref} what={audios.length > 1 ? roleName(role) : undefined} bandId={placeOf(ref)} />)
      )}
      {isAdmin && !files.length && <p className="bw-body-md text-muted-foreground">{t('A recording, a score, or a link: here for the whole band.')}</p>}
      {isAdmin && (
        <PillButton size="md" variant="outline" fullWidth={false} className="self-start" icon={<Plus className="w-4 h-4" />} onClick={() => edit('files')}>
          {t('Add a file')}
        </PillButton>
      )}
      {isAdmin && scoresOn && !ownDigital && (
        <div className="flex flex-col gap-2">
          <PillButton size="md" variant="outline" fullWidth={false} className="self-start" icon={<FileMusic className="w-4 h-4" />} onClick={() => setPartsOpen(true)}>
            {t('Add a digital score')}
          </PillButton>
          <p className="bw-body-sm text-muted-foreground">{t('A MusicXML file, exported from MuseScore, Sibelius, Finale, or Dorico. For a PDF, use “Add a file”.')}</p>
        </div>
      )}
    </>
  );
  const partsSheet = isAdmin && (scoresOn || ownDigital) && (
    <ScorePartsSheet open={partsOpen} onClose={() => setPartsOpen(false)} song={current} score={ownDigital} onSongChanged={saved} onAdded={() => {
      if (!reading) return pickView('score');
      // Out of Files, to the part just added.
      setFilesOpen(false);
      read.show('score');
    }} onAddPdf={() => {
      setPartsOpen(false);
      edit('files');
    }} />
  );

  if (reading) {
    const live = liveV2 ? songReadinessLabel(scored, t) : null;
    /** Ready: a rare thing to read, in More. Something to fix for the stage: one of the first rows. */
    const liveRow = (icon: React.ReactElement): SheetAction => ({ key: 'live', label: t('Ready to play', { context: 'song' }), hint: live!.label, icon, more: true, onSelect: () => setLiveOpen(true) });
    const none = !read.view;
    const rare = actions.filter((a) => a.key !== 'suggest' && a.key !== 'ready' && a.key !== 'learning' && !(mySongs?.own && copyTo.actions.includes(a)));
    const wholeSong = myNotes.find((n) => n.anchor.type === 'song');
    return (
      <PersonalLayerScope song={mine} playFrom={playFrom}>
        {play.layer}
        <SongReading
          song={current}
          heard={heard}
          isAdmin={isAdmin}
          pane={pane}
          resting={resting}
          onClose={beside ? undefined : onClose}
          content={readable}
          digital={digital}
          stillInLive={!!ownDigital && !followedForm(ownDigital, content)}
          read={{ ...read, pick: (v) => pickView(v) }}
          semitones={semitones}
          onSemitones={setSemitones}
          songKey={songKey}
          written={{ key: ownKey, semitones: written }}
          hasChords={hasChords}
          statusLabel={statusLabel}
          version={version}
          state={
            draftKept || sentWaiting.length || mySongs?.state || owner || (isAdmin && wantsFollowHint(current.id)) ? (
              <div className="flex flex-col gap-2">
                <FollowHint song={current} canEdit={isAdmin} onAdd={() => edit('count')} />
                {draftKept && <OpenRow icon={<Pencil />} label={t('Draft kept')} hint={!isAdmin ? t('Not sent yet') : mySongs?.own ? t('Not saved yet') : t('Not saved for the band yet')} onClick={() => (isAdmin ? edit(here) : suggestChange())} />}
                {sentWaiting.length > 0 && (
                  <OpenRow
                    icon={<MessageSquare />}
                    label={sentWaiting.length === 1 ? t('Your suggestion is waiting') : t('Your {count} suggestions are waiting', { count: sentWaiting.length })}
                    hint={t('The admin hasn’t answered yet')}
                    onClick={() => openSongSuggestions({ bandId: current.band_id, ...(sentWaiting.length === 1 ? { suggestionId: sentWaiting[0] } : {}) })}
                  />
                )}
                {mySongs?.state ?? owner ?? null}
              </div>
            ) : null
          }
          bandNote={bandNotes.notes || null}
          play={play}
          canPlay={!none || play.sources.length > 0}
          onEdit={(step) => edit(step ?? here)}
          onSuggest={() => suggestChange('lyrics')}
          onSaved={(patch) => saved({ ...current, ...patch })}
          options={{
            overline,
            facts: chips.map((c) => (c === songKey ? drawnKey(c) : c)),
            status: { now: current.status as SongStatus, ...(isAdmin ? { set: (s: 'learning' | 'ready') => onSetStatus(current, s) } : {}) },
            main: [
              ...(isAdmin
              ? [{ key: 'edit', label: t('Edit song'), hint: mySongs?.own ? t('Only you see this song') : t('For the whole band'), icon: <Pencil />, more: true, onSelect: () => edit(here) }]
              : actions.filter((a) => a.key === 'suggest' && !mySongs?.own).map((a) => ({ ...a, hint: t('To the admins, for the whole band'), more: true }))),
              ...(setlist?.changeKey && ownKey ? [{ key: 'set-key', label: t('Key in this setlist'), hint: spokenKey(ownKey, setKeyMoved), icon: <Music2 />, more: true, onSelect: setlist.changeKey }] : []),
              ...(mySongs?.action ? [mySongs.action] : []),
              ...(live && !live.ready ? [liveRow(<AlertCircle />)] : []),
            ],
            notes: {
              onlyMine: mySongs?.own,
              band: mySongs?.own ? null : bandNotes.notes || null,
              mine: wholeSong?.body ?? null,
              count: myNotes.length,
              ...(isAdmin ? { onBand: () => edit('notes') } : {}),
              onMine: () => openNoteFor(mine, null, wholeSong),
            },
            files: files.length > 0 || isAdmin ? { hint: files.map((f) => f.kind).join(' · ') || t('Nothing yet'), onOpen: () => setFilesOpen(true) } : null,
            more: [
              ...(live?.ready ? [liveRow(<CheckCircle2 />)] : []),
              ...rare,
            ],
          }}
          files={filesList}
          practise={practise}
          hasFiles={files.length > 0}
          filesOpen={filesOpen}
          onFilesClose={() => setFilesOpen(false)}
          setlist={setlist}
          soon={soon}
          parts={{ title: headRef, set: setPart }}
        />
        {copyTo.sheet}
        {partsSheet}
        {liveV2 && (
          <SongReadinessSheet
            open={liveOpen}
            onClose={() => setLiveOpen(false)}
            song={scored}
            isAdmin={isAdmin}
            onFix={fixLive}
            onTellAdmin={tellAdmin}
          />
        )}
      </PersonalLayerScope>
    );
  }

  return (
    <PersonalLayerScope song={mine}>
      {/* The head (title, chips, views): in the Duo's Laptop pose it holds the
          Display and stays, and the song scrolls on the Deck under it, so no
          line rests across the fold (index.css). */}
      <div ref={headRef} className="bw-song-head shrink-0">
        {beside ? (
          <PaneHead title={current.title} facts={overline} />
        ) : (
          <ScreenHeader pane={pane} onBack={onClose} backLabel={t('Back')} overline={overline} title={current.title} titleSize="h1" />
        )}
        <div className="bw-song-head-tabs px-4 pt-3 flex flex-col gap-3 w-full">
          <ul
            ref={(el) => {
              partRefs.current.details = el;
            }}
            className="flex flex-wrap gap-2"
            aria-label={t('Song details')}
          >
            {chips.map((c) => (
              // The key keeps its case: "Bb" and "F#m" in capitals read as "BB" and a major "F#M".
              <li key={c} className={cn('min-h-9 px-3 rounded-full bg-card text-card-foreground bw-label-sm flex items-center', c === songKey && 'normal-case')}>
                {c}
              </li>
            ))}
            <li className="min-h-9 px-3 rounded-full bg-card text-card-foreground bw-label-sm flex items-center gap-1.5">
              {current.status === 'ready' && <Check className="w-3.5 h-3.5" aria-hidden />}
              {statusLabel}
            </li>
          </ul>
          <FollowHint song={current} canEdit={isAdmin} onAdd={() => edit('count')} />
          {/* Live-ready songs (§4): what Live needs to follow it; each warning opens its step. */}
          {liveV2 && (
            <SongReadinessRow
              song={scored}
              isAdmin={isAdmin}
              onFix={fixLive}
              onTellAdmin={tellAdmin}
            />
          )}
          {views.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
              <div role="tablist" aria-label={t('Song view')} className="flex flex-wrap items-center gap-1">
                {views.map((v) => (
                  <button
                    key={v}
                    type="button"
                    role="tab"
                    aria-selected={shownView === v}
                    onClick={() => pickView(v)}
                    className={cn('min-h-9 px-3 rounded-full bw-label-sm', shownView === v ? 'bg-surface-inverse text-surface-inverse-foreground' : 'text-muted-foreground')}
                  >
                    {viewLabel(v)}
                  </button>
                ))}
              </div>
              {shownView !== 'lyrics' && (shownView === 'score' ? !!digital : hasChords) && <TransposeControl semitones={semitones} onChange={setSemitones} songKey={songKey} own={ownKey} />}
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 px-4 pt-4 pb-6 w-full flex flex-col gap-6">
        {/* The band's note, before the song: what to know before playing it. */}
        <section
          ref={(el) => {
            blockRefs.current.notes = el;
            partRefs.current.notes = el;
          }}
          aria-label={t('Band notes')}
          className="flex flex-col gap-2"
        >
          {bandNotes.notes ? (
            <div className="flex items-start gap-3 rounded-[20px] bg-card text-card-foreground px-4 py-3">
              <StickyNote className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
              <p className="bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere] min-w-0"><LinkedText text={bandNotes.notes} /></p>
            </div>
          ) : isAdmin ? (
            <button
              type="button"
              onClick={() => edit('notes')}
              className="self-start min-h-11 inline-flex items-center gap-2 px-4 rounded-full border-[1.5px] border-dashed border-foreground/25 bw-label-md"
            >
              <Plus className="w-4 h-4" aria-hidden />
              {t('Add a band note')}
            </button>
          ) : null}
          <FromRehearsalStrip
            songId={song.id}
            bandId={song.band_id}
            title={current.title}
            lyrics={current.lyrics}
            onSaved={(patch) => saved({ ...current, ...patch })}
          />
        </section>

        <div
          ref={(el) => {
            partRefs.current.words = el;
          }}
          role="tabpanel"
          aria-label={shownView ? viewLabel(shownView) : t('Lyrics')}
          className="flex flex-col gap-4"
        >
          {shownView === 'score' && digital ? (
            <TransposeProvider semitones={semitones} songKey={songKey}>
              <ScorePane song={{ ...content, score, digital }} size={size} muted="text-muted-foreground" songId={song.id} title={current.title} />
              {isAdmin && ownDigital && !followedForm(ownDigital, content) && (
                <p className="bw-body-sm text-muted-foreground">{t('This score stays still while you play: its bars aren’t the ones the song follows.')}</p>
              )}
            </TransposeProvider>
          ) : shownView === 'score' && score ? (
            <ScoreView refUrl={score} onOpen={() => onOpenChart(current)} />
          ) : shownView ? (
            <TransposeProvider semitones={semitones} songKey={songKey}>
              <VoiceAssignmentScope songId={song.id} songTitle={current.title} lyrics={lyrics} songParts={current.vocal_parts} setlistSongId={setlist?.gig?.rowId} setlistParts={setlist?.gig?.singers} gig={!!setlist?.gig}>
                <SongBody song={content} view={shownView as SongView} size={size} className="w-full flex flex-col gap-8" />
              </VoiceAssignmentScope>
            </TransposeProvider>
          ) : null}
          {/* No words yet: the way to add them (admins) or to send them in (members). */}
          {!(lyrics || '').trim() &&
            !chart &&
            !digital &&
            (isAdmin ? (
              <PillButton variant="outline" fullWidth={false} icon={<Plus className="w-[18px] h-[18px]" />} onClick={() => edit('lyrics')}>
                {t('Add lyrics & chords')}
              </PillButton>
            ) : (
              <PillButton variant="outline" fullWidth={false} icon={<MessageSquare className="w-[18px] h-[18px]" />} onClick={() => onSuggestChange(current)}>
                {t('Suggest the lyrics')}
              </PillButton>
            ))}
        </div>

        {(files.length > 0 || isAdmin) && (
          <section
            ref={(el) => {
              blockRefs.current.files = el;
              partRefs.current.files = el;
            }}
            className="flex flex-col gap-3"
          >
            <h2 className="bw-label-md">{t('Files')}</h2>
            {filesList}
          </section>
        )}

        <section className="flex flex-col gap-3" data-testid="just-for-you" aria-label={t('Just for you')}>
          <div className="flex items-center gap-2">
            <h2 className="bw-label-md flex-1">{t('Just for you')}</h2>
            {/* Never confused with the band's data: its own label and look. */}
            <span className="inline-flex items-center gap-1.5 min-h-8 px-3 rounded-full border border-dashed border-foreground/40 bw-label-sm">
              <Lock className="w-3.5 h-3.5" aria-hidden />
              {t('Only you see this')}
            </span>
          </div>
          <MyNotesBar />
        </section>
      </div>

      {/* Fits a 360 px phone and the Duo's pane: Practice gives way first, a member's Suggest a change moves to Options. */}
      <div className="bw-sticky-cta @container sticky bottom-0 px-4 pt-3 bg-background flex items-center gap-2" style={{ paddingBottom: 'calc(var(--safe-bottom) + 16px)' }}>
        <PillButton spoken={`${t('Practice')}: ${current.bpm ? t('Full screen · {bpm} BPM', { bpm: current.bpm }) : t('Full screen')}`} className="flex-1 min-w-0 px-4 [&>span]:min-w-0" icon={<Play className="w-[18px] h-[18px] shrink-0" />} onClick={practice}>
          {t('Practice')}
        </PillButton>
        {isAdmin ? (
          <PillButton variant="outline" fullWidth={false} className="shrink-0 px-4" icon={<Pencil className="w-[18px] h-[18px]" />} onClick={() => edit(null)}>
            {t('Editor')}
          </PillButton>
        ) : (
          <PillButton variant="outline" fullWidth={false} className="shrink-0 px-4 hidden @min-[520px]:inline-flex" icon={<MessageSquare className="w-[18px] h-[18px]" />} onClick={() => onSuggestChange(current)}>
            {t('Suggest a change')}
          </PillButton>
        )}
        <IconButton label={t('Options')} icon={<MoreHorizontal />} variant="outline" className="shrink-0" onClick={() => setOptionsOpen(true)} aria-haspopup="dialog" />
      </div>
      <OptionsSheet open={optionsOpen} onClose={() => setOptionsOpen(false)} title={current.title} actions={actions} tone="light" zIndex={110} />
      {copyTo.sheet}
      {partsSheet}
    </PersonalLayerScope>
  );
};

interface FileItem {
  key: string;
  /** What it is, in a word (the new page's Files row). */
  kind: string;
  icon: React.ReactNode;
  name: string;
  use: string;
  action: { label: string; icon: React.ReactNode; onClick: () => void };
}

/** A file's name: an upload's own name, or a link's site and last part. */
const nameOfRef = (ref: string): string => {
  if (isStoredSongFile(ref)) return fileNameOf(ref);
  try {
    const u = new URL(ref);
    const last = decodeURIComponent(u.pathname.split('/').filter(Boolean).pop() || '');
    return last ? `${u.hostname.replace(/^www\./, '')} · ${last}` : u.hostname.replace(/^www\./, '');
  } catch {
    return ref;
  }
};

/** A picture score's preview in the Files list (its icon until it loads, or if it can't). */
const ScoreThumb: React.FC<{ refUrl: string }> = ({ refUrl }) => {
  const [src, setSrc] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    let live = true;
    setSrc(null);
    setFailed(false);
    void resolveSongFileUrl(refUrl)
      .then((u) => live && setSrc(u))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [refUrl]);
  if (!src || failed) return <FileMusic className="w-5 h-5" />;
  return <img src={src} alt="" data-file-preview className="w-10 h-10 rounded-[8px] object-cover bg-white" onError={() => setFailed(true)} />;
};

/** The Score view: a picture inline, a PDF (or a link) opened full screen. */
const ScoreView: React.FC<{ refUrl: string; onOpen: () => void }> = ({ refUrl, onOpen }) => {
  const t = useT();
  const [src, setSrc] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);
  const image = isImage(refUrl);
  React.useEffect(() => {
    if (!image) return;
    let live = true;
    setSrc(null);
    setFailed(false);
    void resolveSongFileUrl(refUrl)
      .then((u) => live && (u ? setSrc(u) : setFailed(true)))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [refUrl, image]);
  return (
    <div className="flex flex-col gap-3">
      {image && src && <img src={src} alt={t('Score')} className="w-full rounded-[16px] bg-white" onError={() => setFailed(true)} />}
      {image && failed && <p className="bw-body-md text-muted-foreground">{t('Couldn’t load the score.')}</p>}
      {!image && (
        <div className="flex items-center gap-3 rounded-[16px] bg-card text-card-foreground px-4 py-3">
          <FileMusic className="w-5 h-5 shrink-0" aria-hidden />
          <span className="bw-label-md normal-case flex-1 min-w-0 truncate">{nameOfRef(refUrl)}</span>
        </div>
      )}
      <PillButton variant="outline" fullWidth={false} className="self-start" icon={<ArrowUpRight className="w-4 h-4" />} onClick={onOpen}>
        {t('Open the score')}
      </PillButton>
    </div>
  );
};
