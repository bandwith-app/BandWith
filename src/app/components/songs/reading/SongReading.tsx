import React from 'react';
import { leftScroll } from '@/app/nav/leftOpen';
import { LinkedText } from '@/app/components/ui/LinkedText';
import { createPortal } from 'react-dom';
import { ArrowLeft, FileMusic, FileText, HelpCircle, MessageSquare, Minus, MoreHorizontal, Pencil, Play, Plus, RotateCcw, Sliders, StickyNote } from '@/app/components/icons';
import { PaneHead } from '@/app/components/bw/PaneHead';
import { BwSheet, IconButton, NavBackButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import type { SheetAction } from '@/app/components/bw/Sheets';
import { AcademySheet } from '@/app/components/academy/AcademySheet';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { EmptyState } from '@/app/components/ui/EmptyState';
import { PreviousRecording } from '@/app/components/ui/PreviousRecording';
import { cn } from '@/app/components/ui/utils';
import { VersionLabel } from '@/app/components/mysongs/SongVersions';
import { AccText } from '@/app/components/ui/Accidentals';
import { ScoreView } from '@/app/components/ui/ScoreView';
import { ScorePane } from '@/app/components/score/ScorePane';
import { SongBody } from '@/app/components/ui/SongViews';
import { useLyricsSize } from '@/app/components/ui/LyricsViewer';
import { TransposeControl, TransposeProvider } from '@/app/components/ui/Transpose';
import { VoiceAssignmentScope } from '@/app/components/songs/WhoSingsWhat';
import { AskedLine } from './AskedLine';
import { FromRehearsalStrip } from '@/app/components/songs/FromRehearsalStrip';
import { MyNotesBar, openNoteFor, usePersonalScope } from '@/app/components/songs/PersonalLayer';
import { SongOverScope } from '@/app/components/ui/SongOver';
import { MyMarks } from '@/app/components/songs/pencil/MyMarks';
import { PencilBar } from '@/app/components/songs/pencil/PencilBar';
import { PencilContext, usePencil } from '@/app/components/songs/pencil/usePencil';
import { MyPencilIcon } from '@/app/components/songs/pencil/ink';
import { PencilInHand } from '@/lib/songPage/pencilInHand';
import { PinchSize, PinchSizeContext } from '@/app/components/ui/PinchToRead';
import { usePageSize } from '@/lib/songPage/pageLook';
import { runOf } from '@/lib/pages/paper';
import { useFlag } from '@/lib/appFlags';
import { usePagesWritable } from '@/lib/songPage/pagesShown';
import { songLineRefs } from '@/lib/personalNotes';
import { useMediaQuery } from '@/app/hooks/useMediaQuery';
import { useToastClear } from '@/app/hooks/useToastClear';
import { useRailLayout } from '@/lib/deviceRegions';
import { usePlayerSide } from '@/lib/musicPlace';
import { watchSize } from '@/lib/watchSize';
import type { AcademyTarget } from '@/lib/academy';
import { useT } from '@/lib/i18n';
import type { SongContent } from '@/lib/songFormat';
import type { SongScore } from '@/lib/score/parts';
import type { Song } from '@/lib/services/songs';
import type { LineTiming } from '@/lib/lineTiming';
import { prefersFlats, semitoneLabel, transposeKey } from '@/lib/transpose';
import { useFit } from '@/lib/songPage/useFit';
import { useWholeLines } from '@/lib/songPage/wholeLines';
import { wordChords } from '@/lib/songPage/score';
import { hasRoad } from '@/lib/songPage/play';
import { hasPhrases } from '@/lib/songPage/charts';
import { keepBandMarks, keepGuitarChords, keepPhrases, keepRepeatSigns, useBandMarks, useGuitarChords, usePhrases, useRepeatSigns } from '@/lib/songPage/prefs';
import { hasMarks } from '@/lib/songPage/bandMarks';
import { songVoiceParts } from '@/lib/voiceParts';
import { voicePartLabel } from '@/app/components/ui/VoiceParts';
import { SongMainRow, SongMenuBar, QuickRow, useTabLabel, type QuickItem, type RowMiddle } from './SongMenus';
import { PageSizeControl, SizeControl, SongSetupSheet } from './SongSetupSheet';
import { byAssist, useSongMenus } from './useSongMenus';
import { FollowArea } from '@/app/components/dashboard/StageFollow';
import { isOutside } from '@/lib/songPage/sources';
import { HoldToPlay } from './HoldToPlay';
import { SongShapes } from './SongShapes';
import { TrackStrip, trackStripOn } from '../track/TrackStrip';
import { useBarsName } from './ListenSettings';
import { SongOptions, type OptionsPage, type SongOptionsProps } from './SongOptions';
import { PlayPointSheet } from './PlayPointSheet';
import { useCountSound } from '@/app/components/ui/PracticeCountIn';
import { CountCard, OutsideFrame, PlayError, SongTransport, usePlayButton, useSourceName } from './SongPlayParts';
import { DeckFoot, NextCard, SetRow, SoonCard, SwipeName, TurnButtons, usePlaceInSet } from './SetlistParts';
import { ReadingButtons } from './ReadingButtons';
import { DotLine, KeyTag, drawnKey } from './SetKey';
import { useHeadRoom, useMenuRoom } from './useMenuRoom';
import type { SetlistStart } from './useSetlistStart';
import { setSongFull, useSongFull } from './useSongFull';
import { useSystemBack } from '@/lib/backStack';
import { useSwipe } from '@/lib/songPage/useSwipe';
import type { SongInSetlist } from '@/lib/songPage/inSetlist';
import { haptic } from '@/lib/haptics';
import { FOLLOW_ACCENT, type SongPlay } from './useSongPlay';
import type { ReadingView } from './useReadingView';
import { BottomAction } from '@/app/components/bw/BottomAction';

/** Fit the screen: on until switched off (this device). */
export const FIT_KEY = 'bw-song-fit';
/** The lyrics' own: a size chosen by hand on a short song is wanted there, not on the charts. */
export const WORDS_FIT_KEY = 'bw-lyrics-fit';
/** The largest a song's words get by themselves. */
const WORDS_MAX = 40;
const readFit = (key: string) => {
  try {
    return localStorage.getItem(key) !== 'off';
  } catch {
    return true;
  }
};

export interface SongReadingProps {
  song: Song;
  isAdmin: boolean;
  pane: boolean;
  /** None beside its list: there is nothing to go back to. */
  onClose?: () => void;
  /** Shown by itself beside the list: its pages are not downloaded until it is touched. */
  resting?: boolean;
  content: SongContent;
  digital: SongScore | null;
  /** The digital score's bars aren't the ones the song follows in Live (said to admins). */
  stillInLive: boolean;
  read: ReadingView;
  /** My key: counted from the key it is played in, the song's own or this setlist's. */
  semitones: number;
  onSemitones: (n: number) => void;
  songKey: string | null;
  /** The key the song is written in, and how far everything drawn moves from it. */
  written: { key: string | null; semitones: number };
  hasChords: boolean;
  statusLabel: string;
  /** The song has more than one version: whose this one is, and the way to the others (first of the details). */
  version?: { name: string; onOpen: () => void } | null;
  /** Whose song it is (My songs): a card of its own, first under the title. */
  state?: React.ReactNode;
  bandNote: string | null;
  /** Playing, here in the page. */
  play: SongPlay;
  /** The song as Play has it: with the file it uses, and that file's bars. */
  heard?: Song;
  /** Nothing to play and nothing to read: no Play. */
  canPlay: boolean;
  onEdit: (step: 'lyrics' | 'files' | 'tempo' | null) => void;
  onSuggest: () => void;
  onSaved: (patch: { bpm?: number; key?: string; line_timing?: LineTiming }) => void;
  /** The ••• menu. */
  options: Omit<SongOptionsProps, 'title'>;
  /** The song's files, with what each does. */
  files: React.ReactNode;
  hasFiles: boolean;
  filesOpen: boolean;
  /** Opened from To practice. */
  practise?: boolean;
  onFilesClose: () => void;
  /** Opened from a setlist: its place there, and the song about to start by itself. */
  setlist?: SongInSetlist | null;
  soon?: SetlistStart | null;
  /** Where a notification lights what changed. */
  parts: { title: React.RefObject<HTMLDivElement | null>; set: (part: 'details' | 'notes' | 'words') => (el: HTMLElement | null) => void };
}

/** The band's note, whole, before the music: nobody has to know there is more of it. */
const BandNote: React.FC<{ text: string; own?: boolean }> = ({ text, own }) => {
  const t = useT();
  return (
    <div role="note" aria-label={own ? t('Notes') : t('Band note')} className="w-full min-h-11 px-4 py-3 rounded-[20px] bg-card text-card-foreground flex items-start gap-3">
      <StickyNote className="w-5 h-5 shrink-0 mt-px" aria-hidden />
      <span className="flex-1 min-w-0 bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere]"><LinkedText text={text} /></span>
    </div>
  );
};

/** Two lines before anything of the name is cut; both fit the 60 px of the bar. */
const TITLE = 'bw-whole-words bw-h3 !leading-[1.05] line-clamp-2 max-[359px]:line-clamp-3 text-balance [overflow-wrap:anywhere]';
/** A browser's own smooth scroll to the top, at its longest. */
const GLIDE_MS = 1500;
/** The setlist's song before this one: which way it was left, and whether its menus were up (they stay up). */
let left: { dir: 1 | -1; open: boolean; assist: boolean } | null = null;
/** The page leans once towards the next song: the only hint of the swipe. */
let hinted = false;
const calm = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
/** What I write on a song, over its words and its bars. One element for good: the page isn't drawn again for it. */
const MARKS = <MyMarks />;
/** A tap on something that does something of its own is not a tap on the page. */
const ON_ITS_OWN = 'button, a, input, textarea, select, summary, label, iframe, [role="button"], [role="tab"], [role="switch"]';

/**
 * The song page that opens on the music (Repertoire 2.0, block 1): the title, then the first
 * line. Back, My setup and Options are in the menu at the top, the views, the quick settings and Play
 * in the one at the bottom; both lie over the words and come with a tap on the page, or on the arrow
 * under the song, which has Play or Pause beside it (ReadingButtons). Two columns and the Duo's Laptop pose have room: there the menus stay.
 */
export const SongReading: React.FC<SongReadingProps> = (p) => {
  const { song, isAdmin, pane, read, semitones, songKey, digital, content, play, heard, resting: untouched } = p;
  const set = p.setlist ?? null;
  /** Opened from its gig: tonight's singers. */
  const gig = set?.gig;
  const soon = p.soon?.state ? p.soon : null;
  const [came] = React.useState(() => {
    const was = set ? left : null;
    left = null;
    return was ?? (set?.start?.wait ? { dir: 1 as const, open: false, assist: false } : null);
  });
  const t = useT();
  const tabLabel = useTabLabel();
  const { twoPane } = useRailLayout();
  const laptop = useLaptopPose();
  /** Another song's player is over the list beside this page, not over it. */
  const { can: canFull, full: wholeWindow } = useSongFull(pane);
  const beside = usePlayerSide() === 'lead' && pane && twoPane && !wholeWindow;
  const mineHere = usePersonalScope();
  const picking = !!mineHere?.picking;
  const voice = read.role === 'sings';
  const pencil = usePencil(song.id, voice ? 'breath' : 'circle', isAdmin && !p.options.notes.onlyMine);
  // Back to two columns: the song stops, and its menus are there again. In a setlist the arrow is Back, as on
  // a phone: it closes the song on its setlist, which goes on playing. On a tablet held upright it is Back too:
  // the list is under this page, not beside it.
  const listBeside = wholeWindow && twoPane && !set;
  const backToList = () => {
    if (live || phase === 'paused') play.stop();
    soon?.stop();
    setSongFull(false);
  };
  useSystemBack(listBeside, () => {
    backToList();
    return true;
  });
  const [sheet, setSheet] = React.useState<'setup' | 'points' | OptionsPage | null>(null);
  const [help, setHelp] = React.useState<AcademyTarget | undefined>(undefined);
  const empty = !read.view;
  const over = !empty && !laptop && !(pane && twoPane && !wholeWindow);
  const phase = play.phase;
  const outside = isOutside(play.source);
  /** The count, or the file on its way to it: its card is the only thing at the bottom. */
  const counting = phase === 'counting' || (phase === 'loading' && !outside) || !!soon;
  /** Its card waits for Play: nothing has begun, the page is as at rest. */
  const live = (counting && soon?.state !== 'tap') || phase === 'loading' || phase === 'playing';
  /** The score's list of parts is open. */
  const [partsUp, setPartsUp] = React.useState(false);
  const menus = useSongMenus(over, !!sheet || p.filesOpen || partsUp, phase === 'playing', came ?? (p.practise && over ? { open: true } : {}));
  const away = !menus.shown;
  const panelId = React.useId();

  const body = React.useRef<HTMLDivElement | null>(null);
  const top = React.useRef<HTMLDivElement | null>(null);
  const root = React.useRef<HTMLDivElement | null>(null);
  const toastClear = useToastClear();

  const { size, step, min, max } = useLyricsSize();
  const chartHere = read.tab === 'structure';
  const wordsHere = read.tab === 'lyrics' && !empty;
  const fits = chartHere || wordsHere;
  const [fitsOn, setFitsOn] = React.useState(() => ({ chart: readFit(FIT_KEY), words: readFit(WORDS_FIT_KEY) }));
  const fitOn = chartHere ? fitsOn.chart : fitsOn.words;
  const keepFit = (on: boolean) => {
    setFitsOn((f) => (chartHere ? { ...f, chart: on } : { ...f, words: on }));
    try {
      localStorage.setItem(chartHere ? FIT_KEY : WORDS_FIT_KEY, on ? 'on' : 'off');
    } catch {
      /* while the page is open */
    }
  };
  const signs = useRepeatSigns();
  const notesOn = usePhrases();
  const bandOn = useBandMarks();
  const guitar = useGuitarChords();
  const styles = React.useMemo(() => songVoiceParts(content.lyrics).filter((v) => v !== 'lead'), [content.lyrics]);
  // Lyrics never get smaller than the size this person reads at, and nothing changes size while the song plays.
  const fit = useFit(body, fitOn && fits, `${song.id}|${read.view}|${signs}|${bandOn}|${notesOn}|${guitar}|${p.written.semitones}|${song.updated_at ?? ''}|${wordsHere ? size : ''}|${wholeWindow}`, live || phase === 'paused' || pencil.on, over, wordsHere ? { from: size, max: WORDS_MAX } : undefined);
  const shownSize = fits && fit != null ? fit : size;
  /** Larger (or a chart smaller) than the size this person keeps: the page found it. */
  const fitted = fit != null && (chartHere || fit !== size);
  // An uploaded page has its own size and key.
  const paper = read.tab === 'score' && !digital;
  const writable = usePagesWritable(paper && !untouched ? content.score : null);
  const canKey = !paper && (!!songKey || p.hasChords || (read.tab === 'score' && !!digital));

  // The chart is already as big as its tightest bar allows: a bigger size would change nothing.
  const [full, setFull] = React.useState(false);
  React.useLayoutEffect(() => {
    const el = chartHere ? body.current?.querySelector<HTMLElement>('[data-chart-size]') : null;
    if (!el) {
      setFull(false);
      return;
    }
    const see = () => setFull(parseFloat(getComputedStyle(el).fontSize) < shownSize - 0.5);
    return watchSize(el, see);
  }, [chartHere, shownSize, song.id]);

  // The page stays where it is when a size, a view or a key moves it: that isn't the reader scrolling.
  React.useLayoutEffect(() => menus.settle(), [read.view, shownSize, p.written.semitones]); // eslint-disable-line react-hooks/exhaustive-deps
  // Each view starts from its top.
  const tabNow = read.tab;
  const tabWas = React.useRef(tabNow);
  React.useLayoutEffect(() => {
    if (tabWas.current !== tabNow && body.current) body.current.scrollTop = 0;
    tabWas.current = tabNow;
  }, [tabNow]);
  // Laptop pose: the music has what the Display has left under the head.
  React.useLayoutEffect(() => {
    const el = top.current;
    const r = root.current;
    if (!laptop || !el || !r) return;
    const see = () => r.style.setProperty('--song-head', `${el.offsetHeight}px`);
    const stop = watchSize(el, see);
    return () => {
      stop();
      r.style.removeProperty('--song-head');
    };
  }, [laptop]);
  useWholeLines(body, laptop, `${song.id}|${read.view}|${shownSize}|${p.written.semitones}`);
  const room = useMenuRoom(root, body, over, away);
  useHeadRoom(root, over);
  // Picking a line for a note: the song is all there.
  const hideMenus = menus.hide;
  React.useEffect(() => {
    if (picking) hideMenus();
  }, [picking]); // eslint-disable-line react-hooks/exhaustive-deps

  // My pencil: the song stops, the menus go, and every tap on the page writes. Not on a file the browser shows, or a link to another site.
  const canPencil = !empty && (!paper || writable);
  const takePencil = () => {
    // Options was opened from a menu that is about to go: the sheet would give the focus to the first button of the page, and bring it into view.
    root.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    setSheet(null);
    if (live || phase === 'paused') play.stop();
    soon?.stop();
    mineHere?.setShow(true);
    menus.hide();
    pencil.start();
  };
  useSystemBack(pencil.on, () => {
    pencil.stop();
    return true;
  });
  /** What is being typed outgrew the page: it goes on in a note of mine, under the same line. */
  const longer = (text: string) => {
    const at = pencil.ask?.m.a.replace(/\|\d+$/, '');
    if (!mineHere?.song) return;
    openNoteFor({ ...mineHere.song, drawn: { semitones: p.written.semitones, flats: prefersFlats(p.written.key, p.written.semitones) } }, songLineRefs(mineHere.song.lyrics).find((l) => `${l.key}|${l.occ}` === at) ?? null, undefined, text);
    pencil.dropAsk();
  };

  // From a setlist: the song before or after, by swipe, by arrow or from the menu.
  const turn = (dir: 1 | -1) => {
    if (!set || !(dir > 0 ? set.next : set.prev)) return;
    haptic.tap();
    left = { dir, open: menus.shown && phase !== 'playing', assist: menus.assist };
    set.go(dir, live && !soon);
  };
  const resting = !live && !sheet && !p.filesOpen && !picking && !pencil.on;
  const swipe = useSwipe(root, { on: !!set && resting, prev: !!set?.prev, next: !!set?.next, go: turn });
  React.useLayoutEffect(() => {
    if (!came) return;
    const from = calm() ? 'none' : `translateX(${came.dir * 72}px)`;
    root.current?.querySelectorAll('[data-slide], [data-song-head], [data-score-room]').forEach((el) => el.animate?.([{ transform: from, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 250, easing: 'cubic-bezier(.22,1,.36,1)' }));
    // The keyboard stays on the arrow it pressed.
    if (came.assist) root.current?.querySelector<HTMLElement>(`[data-turn="${came.dir}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const restingNow = React.useRef(resting);
  restingNow.current = resting;
  const canLean = !!set?.next && !set.start;
  React.useEffect(() => {
    if (!canLean || hinted || calm() || !window.matchMedia?.('(pointer: coarse)').matches) return;
    const a = window.setTimeout(() => {
      if (!restingNow.current || root.current?.hasAttribute('data-dragging')) return;
      hinted = true;
      swipe.lean();
    }, 700);
    const b = window.setTimeout(() => root.current?.hasAttribute('data-hint') && swipe.rest(), 1600);
    return () => {
      window.clearTimeout(a);
      window.clearTimeout(b);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const turnRef = React.useRef(turn);
  turnRef.current = turn;
  const inSet = !!set;
  React.useEffect(() => {
    if (!inSet) return;
    const key = (e: KeyboardEvent) => {
      if (!restingNow.current || e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
      // A field, the views, a sheet: the arrows are theirs.
      const at = e.target instanceof Element ? e.target : null;
      if (at?.closest?.('input, textarea, select, [contenteditable], [role="tablist"]') || (at && at !== document.body && !root.current?.contains(at) && !at.contains?.(root.current))) return;
      turnRef.current(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [inSet]);

  // Opened while it plays already (Resume), on a tablet held upright: the whole window, as when it started.
  React.useEffect(() => {
    if (live && canFull && !twoPane) setSongFull(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Playing, the page is the song's: the menus go, and come back when it stops.
  const phaseWas = React.useRef(phase);
  const quietly = React.useRef(false);
  React.useEffect(() => {
    const was = phaseWas.current;
    phaseWas.current = phase;
    if (was === phase) return;
    const wasLive = was === 'loading' || was === 'counting' || was === 'playing';
    // Playing, the song has the whole window. Its Play pressed with a key: the keyboard keeps its buttons there.
    if (live && !wasLive && canFull && !wholeWindow) {
      setSongFull(true);
      if (root.current?.querySelector('[data-play]:focus-visible')) menus.show({ assist: true });
    }
    if (live && !wasLive && !menus.assist) menus.hide();
    // Paused with the button over the words: one touch, and what is read stays in sight.
    if (!live && wasLive && !quietly.current) menus.bring();
    quietly.current = false;
    // Back at the start: so is the page, unless this person moves it alone.
    if (phase === 'stopped' && was !== 'error' && !outside && play.follow.on && play.follow.canFollow) {
      // Its way up isn't the reader scrolling: the menus stay.
      menus.settle(GLIDE_MS);
      body.current?.scrollTo?.({ top: 0, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
    // The keyboard goes on from the button that took the place of the one pressed.
    const at = document.activeElement;
    if (menus.assist && (!at || at === document.body || at.closest('[data-play], [data-song-count]')))
      root.current?.querySelector<HTMLElement>('[data-song-count] button, [data-play]')?.focus({ preventScroll: true });
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps
  // It starts, and it isn't the recording they asked for: the menu comes to say so, and why, and goes by itself.
  const heardPrevious = phase === 'playing' && !!play.previous;
  React.useEffect(() => {
    if (heardPrevious) menus.bring();
  }, [heardPrevious]); // eslint-disable-line react-hooks/exhaustive-deps
  // Spotify's player folds with the menu it is in: it is there when it needs a tap.
  const tapIt = play.outside.tapIt;
  React.useEffect(() => {
    if (tapIt) menus.bring();
  }, [tapIt]); // eslint-disable-line react-hooks/exhaustive-deps

  const resize = (d: 1 | -1) => {
    // A size chosen by hand is wanted: the page stops choosing it. (Bigger, on words already at this person's size: that is their new smallest, Fit goes on from there.)
    if (fits && fitOn && (chartHere || fitted || d < 0)) keepFit(false);
    // From what is on screen: "bigger" is never smaller than the size the chart had found.
    const drawn = chartHere ? body.current?.querySelector<HTMLElement>('[data-chart-size]') : null;
    step(d, drawn ? Math.round(parseFloat(getComputedStyle(drawn).fontSize)) || undefined : fitted ? shownSize : undefined);
  };
  const resizeNow = React.useRef(resize);
  resizeNow.current = resize;
  /** Two fingers on the words or on the score. */
  const bigger = React.useCallback((d: 1 | -1) => resizeNow.current(d), []);
  // The key read now, the setlist's or mine, and how far it is from the song's own.
  const keyText = songKey && <KeyTag own={p.written.key ?? songKey} inSet={transposeKey(songKey, semitones)} />;
  /** Played in another key in this setlist: that one, in bold, then mine; the setlist's name stays with the place in it. */
  const moved = set?.key && p.written.key && set.key !== p.written.key ? set.key : null;
  const keyFact = moved ? (
    <span className="inline-flex items-center align-middle">
      <KeyTag own={p.written.key!} inSet={moved} className="text-foreground" />
    </span>
  ) : (
    keyText
  );
  const mine = !!moved && semitones !== 0;
  // The band's own pages can't follow another key, the setlist's or mine: said right after it.
  const printed = paper && p.written.key && (moved || semitones !== 0) ? p.written.key : null;
  const placeInSet = usePlaceInSet();
  const factsOf = (previous: boolean) => [
    ...(keyFact ? [<React.Fragment key="key">{keyFact}</React.Fragment>] : []),
    ...(mine
      ? [
          <span key="mine" className="font-semibold text-foreground">
            {t('My key')} {keyText}
          </span>,
        ]
      : []),
    ...(printed
      ? [
          <span key="printed" data-printed-key className="normal-case whitespace-nowrap">
            <AccText text={t('Pages in {key}', { key: drawnKey(printed) })} />
          </span>,
        ]
      : []),
    ...(previous ? [<span key="previous">{t('Previous recording')}</span>] : []),
    ...(!keyText && !song.bpm ? [<span key="artist">{song.artist || t('Unknown artist')}</span>] : []),
    // From a setlist its place comes before the tempo: the line is cut at the end when the buttons are out.
    ...(set ? [<span key="place" data-set-place>{set.spare ? t('Spares') : placeInSet(set.index + 1, set.total)}</span>] : []),
    ...(set ? [<span key="set">{set.name}</span>] : []),
    // With two keys and a setlist there is room for nothing else.
    ...(song.bpm && !(set && mine) ? [<span key="bpm">{t('{bpm} BPM', { bpm: song.bpm })}</span>] : []),
  ];
  const facts = factsOf(false);
  // On more lines rather than cut: a third one when the song has two keys here.
  const line = (more: React.ReactNode[]) => <DotLine facts={more} className={cn('leading-[1.3]', mine || printed ? 'max-h-[3.9em]' : 'max-h-[2.6em]')} />;

  /** Before the facts, on its own line when they don't fit beside it: a band's name is never cut. */
  const withVersion = (facts: React.ReactNode, covered: boolean) =>
    p.version ? (
      <span className="flex flex-wrap items-center gap-x-3">
        <VersionLabel {...p.version} covered={covered} />
        {facts}
      </span>
    ) : (
      facts
    );

  const pageSize = usePageSize(paper ? content.score : null);
  const sizeValue = fitted ? t('Fit') : shownSize;
  const barsName = useBarsName();
  const sourceName = useSourceName();
  const quick: QuickItem[] = empty
    ? []
    : [
        ...(canKey
          ? [
              {
                id: 'key',
                label: t('My key'),
                short: t('My key', { context: 'pill' }),
                plain: true,
                // No key and nothing moved: a dash, never a bare "0" (walk D11).
                value: keyText || (semitones ? semitoneLabel(semitones) : '–'),
                control: <TransposeControl semitones={semitones} songKey={songKey} own={p.written.key} onChange={p.onSemitones} />,
              },
            ]
          : []),
        ...(paper
          ? writable && content.score
            ? [{ id: 'page', label: t('Page', { context: 'size' }), value: `${Math.round(pageSize * 100)}%`, control: <PageSizeControl score={content.score} /> }]
            : []
          : [
              {
                id: 'size',
                label: t('Size', { context: 'text' }),
                short: t('Size', { context: 'text pill' }),
                value: sizeValue,
                control: (
                  <SizeControl
                    value={sizeValue}
                    onStep={resize}
                    min={min}
                    max={max || full}
                    extra={
                      fits && !fitOn ? (
                        <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => keepFit(true)}>
                          {t('Fit')}
                        </PillButton>
                      ) : undefined
                    }
                  />
                ),
              },
            ]),
        ...(p.canPlay && play.canCount
          ? [
              {
                id: 'count',
                label: t('Count-in'),
                value: play.bars === 0 ? barsName(0) : play.bars === 1 ? t('1 bar', { context: 'pill' }) : t('2 bars', { context: 'pill' }),
                control: (
                  <span className="flex items-center gap-2">
                    <IconButton size="sm" className="border-border" icon={<Minus />} label={t('Fewer bars')} disabled={play.bars === 0} onClick={() => play.setBars((play.bars - 1) as 0 | 1)} />
                    <span className="bw-label-md min-w-[4.5em] text-center" aria-live="polite">
                      {barsName(play.bars)}
                    </span>
                    <IconButton size="sm" className="border-border" icon={<Plus />} label={t('More bars')} disabled={play.bars === 2} onClick={() => play.setBars((play.bars + 1) as 1 | 2)} />
                  </span>
                ),
              },
            ]
          : []),
        ...(play.sources.length > 1
          ? [
              {
                id: 'listen',
                label: t('Listen', { context: 'song' }),
                value: sourceName(play.source),
                onTap: () => play.pick(play.sources[(play.sources.indexOf(play.source) + 1) % play.sources.length]),
              },
            ]
          : []),
      ];

  /** A song with no tempo: stopped, and its tempo opened. */
  const setTempo = isAdmin ? () => { play.stop(); p.onEdit('tempo'); } : undefined;
  // A phone on its side: one row at the bottom, the words keep the rest. What doesn't fit between the views and
  // Play is one tap away: the quick settings in My setup, the next song's name at the end of the page.
  const short = useMediaQuery('(max-height: 479px)') && !laptop;
  const turns = set ? <TurnButtons set={set} onTurn={turn} /> : null;
  const transport = !outside && (phase === 'playing' || phase === 'paused');
  const before = <PreviousRecording why={play.previous} song={{ id: song.id, bandId: song.band_id }} className="text-muted-foreground" />;
  const middle: RowMiddle[] | undefined = !short || counting
    ? undefined
    : phase === 'error'
      ? [{ key: 'error', above: <PlayError play={play} />, node: () => turns }]
      : transport
        ? [
            ...(play.previous ? [] : [{ key: 'transport', node: () => <><div className="flex-1 min-w-[300px]"><SongTransport play={play} onSetTempo={setTempo} partAbove={trackStripOn(heard ?? song, play)} /></div>{turns}</> }]),
            { key: 'over', above: <><SongTransport play={play} onSetTempo={setTempo} partAbove={trackStripOn(heard ?? song, play)} />{before}</>, node: () => turns },
          ]
        : set
          ? [{ key: 'next', node: () => <SetRow set={set} onTurn={turn} className="flex-1 min-w-[260px]" /> }, { key: 'turns', node: () => turns }]
          : quick.length > 0
            ? [{ key: `quick ${quick.map((q) => `${q.id}${typeof q.value === 'string' ? q.value : semitones}`).join()}`, node: (alone) => <QuickRow items={quick} inline onOpen={alone} /> }, { key: '' }]
            : undefined;

  // A full page: the keyboard and the screen reader start on it, at its title, not on the list it covers.
  React.useEffect(() => {
    if (!pane && !root.current?.contains(document.activeElement)) root.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Playing, Pause is what they came for. */
  const firstButton = () => window.setTimeout(() => (phase === 'playing' ? root.current?.querySelector<HTMLElement>('[data-play]') : top.current?.querySelector<HTMLElement>('button'))?.focus(), 0);
  const openMenus = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (byAssist(e)) {
      menus.show({ assist: true });
      firstButton();
    } else menus.toggle();
  };
  const tapPage = (e: React.MouseEvent) => {
    if ((!over && (!canFull || empty)) || picking || pencil.on || counting || (e.target as HTMLElement).closest(ON_ITS_OWN)) return;
    // Words selected with the mouse: they were copying, not calling the menus.
    if (window.getSelection?.()?.toString()) return;
    // Beside its list: the page takes the whole window first, and nothing is over it.
    if (!over) return setSongFull(true);
    menus.toggle();
  };

  /** Nothing to read and nothing to play: the words are the next thing, and the page's main button (2.0). */
  const wordsFirst = empty && !p.canPlay && soon?.state !== 'nothing' && soon?.state !== 'tap' && !read.tab;
  const footer = !empty || p.canPlay || !!set || wordsFirst;
  const button = usePlayButton(play);
  useCountSound(play.count, play.split, play.countFile);
  const playButton = p.canPlay ? { ...button, onPress: play.press } : undefined;
  /** Its own player is on the page: YouTube's always in sight, over the music and never under anything. */
  const video = play.source === 'youtube' && !!play.outside.src;
  const frame = <OutsideFrame play={play} title={song.title} video={song.youtube_url} />;
  const reading = over && away && !counting && !pencil.on && !picking && !sheet && !p.filesOpen;
  /** The count has the room of the two buttons; on its side they are in a column, and it is under the song. */
  const dock = over && away && counting && !pencil.on;
  const pressHere = (e: React.MouseEvent) => {
    quietly.current = live;
    // The keyboard and the screen reader keep the same button in the menu, and it stays.
    if (byAssist(e)) {
      menus.show({ assist: true });
      window.setTimeout(() => root.current?.querySelector<HTMLElement>('[data-song-count] button, [data-main-row] [data-play]')?.focus({ preventScroll: true }), 0);
    }
    play.press();
  };
  // The menu lies exactly over it: opening one moves nothing.
  const title = over && (
    <div data-song-head ref={p.parts.title} aria-hidden={menus.shown || undefined} className="shrink-0 px-4" style={{ paddingTop: 'var(--song-top)' }}>
      <div className="flex items-center gap-3" style={{ height: 'calc(max(var(--safe-top) + 60px, var(--head-h, 0px)) - var(--song-top))' }}>
        <div onClick={tapPage} className="flex-1 min-w-0 flex flex-col gap-0.5">
          <h1 tabIndex={-1} className={cn(TITLE, 'outline-none')}>
            {song.title}
          </h1>
          <span ref={p.parts.set('details')} className="bw-label-xs normal-case text-muted-foreground w-full">{/* The menu says it in full; away, the title keeps it. Its row has one height: no word moves. */ withVersion(line(factsOf(!!play.previous)), menus.shown)}</span>
        </div>
      </div>
    </div>
  );
  const going = soon?.state === 'nothing';
  const countCard = (cls?: string) => (soon && set ? <SoonCard set={set} start={{ ...soon, stop: () => { soon.stop(); menus.bring(); } }} className={cls} /> : <CountCard play={play} className={cls} bare={laptop} onSetTempo={setTempo} stays={p.written.semitones && p.written.key && play.source !== 'none' && play.source !== 'track' ? drawnKey(p.written.key) : null} />);
  const points: SheetAction | null = p.canPlay && play.timeline
    ? { key: 'points', label: t('Play from a point'), hint: t('A part, a line, or a bar'), icon: <Play />, more: true, onSelect: () => setSheet('points') }
    : null;
  /** A chart is on the page: what its signs ask is one tap away, in the Academy, and never under the music. */
  const signsHelp: SheetAction[] = chartHere
    ? [{ key: 'signs', label: t('Chart symbols'), hint: t('What each sign asks you to play'), icon: <HelpCircle />, more: true, onSelect: () => { setSheet(null); setHelp({ article: 'chart-symbols' }); } }]
    : [];
  /** How many bars the song plays: its score lights with it when it has as many. */
  const scoreBars = play.timeline?.bars.length ?? null;
  /** A song of words and no chart: its chords stand over the notes too, when their bars are known. */
  const onScore = read.tab === 'score' && !!digital && !content.chart;
  const ctx = play.follow.ctx;
  const scoreChords = React.useMemo(() => (onScore ? wordChords(ctx, content.lyrics) : null), [onScore, ctx, content.lyrics]);
  /** Pages that don't move yet: the way to show where the parts start (admins). */
  const edit = React.useRef(p.onEdit);
  edit.current = p.onEdit;
  // A band's file lent to a song of mine: the band shows where its parts start.
  const canPlace = isAdmin && song.chart_url === content.score;
  const pagesFollow = useFlag('song_pages');
  const still = React.useMemo(() => ({ onPlace: canPlace ? () => edit.current('files') : undefined }), [canPlace]);
  /**
   * The score's own row (which part this is) never goes away with the notes: it is in the top menu, under the
   * song's name, and at the start of the page, exactly under it. With a video over the music it has its line there.
   */
  const [headInMenu, setHeadInMenu] = React.useState<HTMLElement | null>(null);
  const [headOnPage, setHeadOnPage] = React.useState<HTMLElement | null>(null);
  const scoreHead = read.tab === 'score' && !!digital;
  const menusNow = React.useRef(menus);
  menusNow.current = menus;
  const heads = React.useMemo(
    () => ({
      menu: headInMenu,
      page: headOnPage,
      onTouch: () => menusNow.current.touched(),
      onSheet: (open: boolean) => {
        // Another part can be shorter: the page moves by itself, and the menu stays.
        if (!open) menusNow.current.settle(1000);
        setPartsUp(open);
      },
    }),
    [headInMenu, headOnPage],
  );
  const HEAD_ROW = 'shrink-0 pt-1 pb-3 empty:hidden';
  // The words, the chart or the score: drawn again when they change, not at every bar that lights in them.
  const music = React.useMemo(
    () =>
      read.tab === 'score' && digital ? (
        <>
          <PinchSize size={size} late />
          <ScorePane heads={heads} page={{ bars: scoreBars, full: !signs, chords: scoreChords }} song={{ ...content, digital }} size={size} muted="text-muted-foreground" songId={song.id} title={song.title} />
        </>
      ) : read.tab === 'score' && content.score && untouched ? (
        <div className="flex flex-col items-start pt-6">
          <PillButton variant="outline" fullWidth={false} icon={<FileText className="w-[18px] h-[18px]" />}>
            {t('Open the score')}
          </PillButton>
        </div>
      ) : read.tab === 'score' && content.score ? (
        // The score on paper: its pages move with the song too.
        <ScoreView score={content.score} songId={song.id} title={song.title} song={content} still={still} />
      ) : read.view ? (
        // Known as the page opens (they come with the song): what stands over the words is there with them, and moves nothing later.
        <VoiceAssignmentScope songId={song.id} songTitle={song.title} lyrics={content.lyrics} songParts={song.vocal_parts} setlistSongId={gig?.rowId} setlistParts={gig?.singers} gig={!!gig}>
          <div data-fit={fits || undefined}>
            <SongBody
              page
              song={content}
              view={read.view}
              size={shownSize}
              assign={!live}
              className={cn('w-full flex flex-col pt-2', chartHere ? 'gap-6' : 'gap-8 [&>[data-voice-switch]]:-mb-4')}
              chartClassName="w-full flex flex-col gap-6 pt-2"
            />
          </div>
        </VoiceAssignmentScope>
      ) : null,
    [read.tab, read.view, digital, scoreBars, scoreChords, signs, content, size, shownSize, chartHere, fits, live, song.id, song.title, song.vocal_parts, gig?.rowId, gig?.singers, still, untouched, heads],
  );
  const followed = (
    <TransposeProvider semitones={p.written.semitones} songKey={p.written.key}>
      <SongShapes content={content} view={read.tab === 'score' ? null : read.view} beside={pane && twoPane} off={live || picking}>
        <FollowArea page follow={play.follow} accent={FOLLOW_ACCENT}>
          <SongOverScope over={MARKS}>
            <PinchSizeContext.Provider value={bigger}>
              <HoldToPlay>{music}</HoldToPlay>
            </PinchSizeContext.Provider>
          </SongOverScope>
        </FollowArea>
      </SongShapes>
    </TransposeProvider>
  );
  const nameFacts = withVersion(line([...facts, ...(song.status !== 'ready' && !(set && mine) ? [p.statusLabel] : [])]), away);
  const headButtons = !empty && (
    <>
      {/* The pencil, for everyone; an admin's editor is under it in Options. Where nothing can be written on, it stays here. */}
      {canPencil ? !pencil.on && <IconButton label={t('My pencil')} icon={<MyPencilIcon />} onClick={takePencil} /> : isAdmin && <IconButton label={t('Edit song')} icon={<Pencil />} onClick={() => p.onEdit(null)} />}
      <IconButton label={t('My setup')} icon={<Sliders />} onClick={() => setSheet('setup')} aria-haspopup="dialog" />
    </>
  );
  const moreButton = <IconButton label={t('Options')} icon={<MoreHorizontal />} onClick={() => setSheet('options')} aria-haspopup="dialog" />;
  /** Beside its list, nothing to go back to: the head of everything open there. */
  const atRest = pane && twoPane && !wholeWindow && !laptop && !over && !p.onClose;
  const page = (
    <div ref={root} data-testid="song-reading" data-pencil={pencil.on || undefined} data-player-beside={beside || undefined} data-whole-window={wholeWindow || undefined} className="bw-song-reading relative flex-1 min-h-0 w-full flex flex-col overflow-hidden">
      <SongMenuBar ref={top} side="top" away={away} over={over} onTouch={menus.touched}>
        {atRest ? (
          <PaneHead title={song.title} facts={nameFacts} nameRef={p.parts.title} factsRef={p.parts.set('details')} actions={<>{headButtons}{moreButton}</>} />
        ) : (
        <header data-keys={mine || printed ? '' : undefined} className="px-4 pb-1 flex items-center gap-2" style={{ paddingTop: 'var(--song-top)', minHeight: 'calc(var(--safe-top) + 60px)' }}>
          <span data-item style={{ ['--i' as string]: 1 }} className="shrink-0 flex empty:hidden">
            {listBeside ? <IconButton label={t('Back to the list')} icon={<ArrowLeft />} onClick={backToList} /> : p.onClose && <NavBackButton pane={pane} onClick={p.onClose} label={t('Back')} />}
          </span>
          <div ref={over ? undefined : p.parts.title} data-item data-song-name className="flex-1 min-w-0 flex flex-col gap-0.5">
            {/* The page's heading, also with the menu over the song: the one below is hidden then. */}
            {over && away ? <span className={TITLE}>{song.title}</span> : <h1 className={TITLE}>{song.title}</h1>}
            <span ref={over ? undefined : p.parts.set('details')} className="bw-label-xs normal-case text-muted-foreground min-w-0">{nameFacts}</span>
          </div>
          {!empty && (
            <span data-item style={{ ['--i' as string]: 2 }} className="shrink-0 flex gap-1.5">
              {headButtons}
            </span>
          )}
          <span data-item style={{ ['--i' as string]: 3 }} className="shrink-0 flex -ml-0.5">
            {moreButton}
          </span>
        </header>
        )}
        <AskedLine songId={song.id} bandId={song.band_id} />
        {scoreHead && !(video && over) && <div ref={setHeadInMenu} className={cn(HEAD_ROW, 'px-4')} />}
        {(!video || !over) && frame}
      </SongMenuBar>

      {title}
      {scoreHead && video && over && <div data-score-room ref={setHeadOnPage} className={cn(HEAD_ROW, 'px-4')} />}
      {video && over && frame}
      {set && <SwipeName side="prev" set={set} />}
      {set && <SwipeName side="next" set={set} />}
      <TrackStrip song={heard ?? song} play={play} set={set} />

      {/* The song, and the room of the two buttons after it; on its side, a column beside it that never goes, or the words would be drawn again. */}
      <div data-song-room className={over ? cn('flex-1 min-h-0 flex', short ? 'flex-row' : 'flex-col') : 'contents'}>
      {/* Before the words, for who hears the page. */}
      {over && (short || !(dock || pencil.on)) && <ReadingButtons side={short} idle={!reading} words={menus.words} onMenu={openMenus} onTap={tapPage} play={playButton && { ...playButton, onPress: pressHere }} />}
      <div
        ref={body}
        data-song-body
        {...leftScroll('repertoire', `words ${p.song.id} ${read.tab}`)}
        data-swipeable={!!set || undefined}
        {...(set ? swipe.props : {})}
        data-dock={over ? (short ? 'side' : 'bottom') : undefined}
        onScroll={(e) => menus.onScroll(e.currentTarget.scrollTop)}
        onClick={tapPage}
        className={cn('flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden px-4', !over && 'pb-6')}
        style={{ overscrollBehavior: 'contain' }}
      >
        {scoreHead && over && !video && <div data-score-room ref={setHeadOnPage} {...((menus.shown ? { inert: '' } : {}) as object)} aria-hidden={menus.shown || undefined} className={HEAD_ROW} />}
        {over && <div aria-hidden style={{ height: 'var(--asked-h, 0px)' }} />}
        {/* With the whole window, in the middle of it: bars get more of it than words, whose lines would be too long to read. */}
        <div data-slide data-took-place className={cn('w-full flex flex-col', wholeWindow ? ['mx-auto', read.tab === 'score' ? 'max-w-6xl' : chartHere ? 'max-w-5xl' : 'max-w-3xl'] : 'max-w-3xl')}>
          <div ref={p.parts.set('notes')} className="flex flex-col gap-2 [&:not(:empty)]:pt-2 [&:not(:empty)]:pb-1">
            {p.state && <div data-song-state>{p.state}</div>}
            {p.bandNote && <BandNote text={p.bandNote} own={p.options.notes.onlyMine} />}
            <FromRehearsalStrip compact startOpen={p.practise} songId={song.id} bandId={song.band_id} title={song.title} lyrics={song.lyrics} onSaved={p.onSaved} />
            {/* My notes on the whole song and my files, whole, where I read them. */}
            <MyNotesBar parts="content" />
          </div>
          <div ref={p.parts.set('words')} id={panelId} role="tabpanel" aria-label={read.tab ? tabLabel(read.tab) : t('Lyrics')} data-view={read.view ?? 'empty'} className="flex flex-col">
            {read.tab === 'score' && digital ? (
              <>
                {followed}
                {isAdmin && p.stillInLive && <p className="bw-body-sm text-muted-foreground pt-4">{t('This score stays still while you play: its bars aren’t the ones the song follows.')}</p>}
              </>
            ) : read.tab === 'score' && content.score ? (
              followed
            ) : read.view ? (
              followed
            ) : (
              <div className="flex flex-col gap-4 pt-6">
                {/* What is next is the page's main button, at its foot: the words, or Play where it plays all the same. The other ways on
                    are here. A setlist going on by itself (SoonCard says what comes next): adding the words stops it here. */}
                <EmptyState
                  title={t('No lyrics or chart yet')}
                  actions={[
                    isAdmin && (going || !wordsFirst) && { label: t('Add lyrics'), icon: <Plus className="w-[18px] h-[18px]" />, onClick: () => { if (going) soon?.stop(); p.onEdit('lyrics'); } },
                    isAdmin && !going && !p.hasFiles && { label: t('Add a file'), icon: <FileMusic className="w-[18px] h-[18px]" />, onClick: () => p.onEdit('files') },
                    !isAdmin && !going && !wordsFirst && { label: t('Suggest the lyrics'), icon: <MessageSquare className="w-[18px] h-[18px]" />, onClick: p.onSuggest },
                  ].filter((a) => !!a)}
                />
                {/* What it does have is right here, not behind a menu. */}
                {p.hasFiles && <div className="w-full pt-4 flex flex-col gap-3">{p.files}</div>}
              </div>
            )}
          </div>
          {/* At the end: taking the pencil never moves the page under the finger. */}
          {pencil.on && !pencil.forBand && mineHere?.song && !mineHere.placed.song.length && (
            <button type="button" onClick={() => openNoteFor(mineHere.song!, null)} className="self-start mt-8 min-h-11 inline-flex items-center gap-2 px-4 rounded-full border-[1.5px] border-current bw-label-sm normal-case" style={{ color: 'var(--accent-personal-ink)' }}>
              <Plus className="w-4 h-4" aria-hidden />
              {t('Write a note on the whole song')}
            </button>
          )}
          {/* Where the menu is always there (computer, two panes, a song with nothing to read) its row is enough. */}
          {set && !live && over && !pencil.on && <NextCard set={set} onTurn={turn} inMenu={menus.shown} />}
        </div>
        <div ref={room} aria-hidden data-menu-room />
      </div>
      </div>

      {dock && (
        <div data-song-dock ref={toastClear} className="shrink-0 px-4 pt-2">
          {countCard()}
        </div>
      )}

      {pencil.on && (
        <SongMenuBar ref={toastClear} side="bottom" away={false} over={false}>
          <PencilBar pencil={pencil} voice={voice} short={short} onNote={longer} />
        </SongMenuBar>
      )}
      {footer && !pencil.on && (
        <SongMenuBar ref={away ? undefined : toastClear} side="bottom" away={away} over={over} onTouch={menus.touched}>
          <div data-song-foot className={cn('px-4 pt-2 flex flex-col gap-1.5', laptop && 'flex-1 min-h-0 overflow-y-auto')}>
            {/* Over the words the count has its own place (data-song-dock): one card, never two while this menu goes. */}
            {counting && !(over && away) ? (
              countCard()
            ) : counting || middle ? null : (
              <div data-item style={{ ['--i' as string]: 1 }} className="empty:hidden">
                {phase === 'error' ? (
                  <PlayError play={play} />
                ) : transport ? (
                  <>
                    <SongTransport play={play} onSetTempo={setTempo} partAbove={trackStripOn(heard ?? song, play)} />
                    {before}
                  </>
                ) : quick.length > 0 ? <QuickRow items={quick} /> : null}
              </div>
            )}
            {set && !counting && !middle && !laptop && <SetRow set={set} onTurn={turn} />}
            <div data-item className={cn((counting || (empty && !p.canPlay)) && 'hidden')}>
              <SongMainRow
                tabs={read.tabs}
                tab={read.tab}
                onPick={read.pick}
                chords={read.tab === 'lyrics' && read.chordsHere ? read.chords : undefined}
                onChords={read.setChords}
                play={laptop ? undefined : playButton}
                panelId={panelId}
                middle={middle}
              />
            </div>
            {wordsFirst && (
              <div data-item>
                {isAdmin ? (
                  <BottomAction words={t('Add lyrics')} icon={<Plus />} onClick={() => p.onEdit('lyrics')} />
                ) : (
                  <BottomAction words={t('Suggest')} spoken={t('Suggest the lyrics')} about={t('Suggest the lyrics')} icon={<MessageSquare />} onClick={p.onSuggest} />
                )}
              </div>
            )}
            {laptop && (playButton || set) && <DeckFoot set={set} onTurn={turn} play={playButton} waiting={!!soon} />}
          </div>
        </SongMenuBar>
      )}

      {read.learned && !sheet && !p.filesOpen && createPortal(
        <div
          role="status"
          data-learned
          className="bw-toast bw-pane-float animate-in fade-in slide-in-from-bottom-2 duration-200 fixed left-4 right-4 max-w-[500px] mx-auto z-[250] pl-4 pr-2 py-2 min-h-14 rounded-2xl shadow-2xl flex items-center gap-3 border border-white/15 backdrop-blur-md bg-zinc-900/95 text-white"
          style={{ bottom: 'var(--bw-toast-bottom)' }}
        >
          <span className="flex-1 min-w-0 bw-label-md line-clamp-2">{t('Songs now open on {view}', { view: tabLabel(read.learned) })}</span>
          <button type="button" onClick={read.undoLearned} className="shrink-0 h-11 px-4 rounded-full bg-accent text-accent-foreground bw-label-sm flex items-center gap-2 active:scale-[var(--press-scale,0.97)] transition-transform">
            <RotateCcw className="w-4 h-4" aria-hidden />
            {t('Undo')}
          </button>
        </div>,
        document.body,
      )}

      <SongSetupSheet
        open={sheet === 'setup'}
        onClose={() => setSheet(null)}
        read={read}
        size={paper ? null : { value: sizeValue, step: resize, min, max: max || full }}
        pages={paper && writable ? content.score : null}
        stillPages={pagesFollow && !runOf(content).names.length ? { ours: song.chart_url === content.score, add: canPlace ? () => { setSheet(null); p.onEdit('lyrics'); } : undefined } : null}
        fit={fits ? { on: fitOn, tooLong: fit == null, words: wordsHere, set: keepFit } : null}
        repeats={(chartHere && hasRoad(content.chart)) || (read.tab === 'score' && !!digital && hasRoad(content.chart ?? digital.form?.chart)) ? { on: signs, set: keepRepeatSigns } : null}
        phrases={chartHere && hasPhrases(content.chart) ? { on: notesOn, set: keepPhrases } : null}
        band={styles.length > 0 || hasMarks(content) || pencil.counts.band > 0 ? { on: bandOn, set: keepBandMarks, hint: styles.length > 0 && !chartHere && !paper ? styles.map((v) => voicePartLabel(v, t, content.marks?.names)).join(' · ') : t('What the band wrote on the song') } : null}
        guitar={read.tab !== 'score' && p.hasChords && content.lyrics ? { on: guitar, set: keepGuitarChords } : null}
        songKey={canKey ? { key: songKey, semitones, set: p.onSemitones, own: moved ? p.written.key : null } : null}
        play={p.canPlay ? play : null}
        isAdmin={isAdmin}
        hasBpm={!!song.bpm}
        goesOn={set ? { on: set.goesOn, set: set.setGoesOn, its: set.goesOnIsIts } : null}
      />
      <SongOptions {...p.options} pencil={canPencil ? { count: pencil.counts.mine, band: pencil.canBand ? pencil.counts.band : undefined, onlyHere: pencil.counts.onlyHere, onTake: takePencil } : null} more={[...(points ? [points] : []), ...signsHelp, ...p.options.more]} title={song.title} page={sheet === 'options' || sheet === 'notes' || sheet === 'more' ? sheet : null} go={setSheet} />
      <AcademySheet target={help} onClose={() => setHelp(undefined)} />
      <PlayPointSheet open={sheet === 'points'} onClose={() => setSheet(null)} play={play} title={song.title} byBars={read.tab !== 'lyrics'} />
      <BwSheet open={p.filesOpen} onClose={p.onFilesClose} title={t('Files')} overline={song.title} tone="light" zIndex={110}>
        <div className="flex flex-col gap-3 pb-2">{p.files}</div>
      </BwSheet>
    </div>
  );
  return (
    <PencilContext.Provider value={pencil}>
      <PencilInHand.Provider value={pencil.on}>{page}</PencilInHand.Provider>
    </PencilContext.Provider>
  );
};
