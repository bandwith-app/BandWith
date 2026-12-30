import React from 'react';
import { KeyQuestion, useKeyQuestion, TrackStays } from './KeyQuestion';
import { foldSemitones } from '@/lib/transpose';
import { useToastClear } from '@/app/hooks/useToastClear';
import '@/styles/song-editing.css';
import { Check, ChevronLeft, Eye, Pencil, RotateCcw, X } from '@/app/components/icons';
import { PillButton } from '@/app/components/bw';
import { IconButton, NavBackButton } from '@/app/components/bw/Screen';
import { SaveStatus } from '@/app/components/bw/SaveStatus';
import { inkStyle } from '@/app/components/ui/SongOver';
import { StyleNamesProvider } from '@/app/components/ui/VoiceParts';
import { cn } from '@/app/components/ui/utils';
import { showAppToast } from '@/lib/appToast';
import { useSystemBack } from '@/lib/backStack';
import { useOnlyMine } from '@/lib/songBand';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { chordAnalyzerOn } from '@/lib/chordAnalyzer/flag';
import { useRailLayout } from '@/lib/deviceRegions';
import { useT } from '@/lib/i18n';
import { watchSize } from '@/lib/watchSize';
import type { SongChart } from '@/lib/ireal';
import type { Song } from '@/lib/services/songs';
import type { SongStep } from '@/lib/songEdit';
import { normalizeLyrics } from '@/lib/songFormat';
import type { ImportedSong } from '@/lib/songImport';
import { moveChart, signsNow, tidy, tintsNow, withSigns, withTints, type BandMarks } from '@/lib/songPage/bandMarks';
import { barOf } from '@/lib/songPage/bandSigns';
import type { Role } from '@/lib/songPage/opening';
import { chordsUsed } from '@/lib/songPage/shapes';
import { chordTokenSymbol } from '@/lib/musicSymbols';
import { chordLabel } from '@/lib/ireal';
import { replaceWords } from '@/lib/songPage/words';
import { AnalyzeAudioSheet } from '../AnalyzeAudio';
import { useChordPlacer } from '../ChordEditor';
import type { SongEdit } from '../useSongEdit';
import { EditorChart } from './EditorChart';
import { EditorDetails, type NewSongParts } from './EditorDetails';
import { EditorWords } from './EditorWords';
import { ImportSheet, type Taken } from './ImportSheet';
import { landOn } from './landOn';
import { EditorNote } from './parts';
import { Preview, type PreviewSong } from './Preview';
import { useSteadyTaps } from './steadyTaps';
import { ShapeButton, ShapesBox } from './ShapesBox';
import { SuggestDetails } from './SuggestDetails';
import { SuggestingProvider, type Suggesting } from './suggesting';
import { useBars } from './useBars';
import { useDraftSteps } from './useDraftSteps';
import { useKeptFocus } from './useKeptFocus';
import { useWordsBox } from './useWordsBox';
import { keepEngraver } from '@/lib/score/engraver';
import { useScoreParts } from './ScoreParts';
import type { Ink } from '@/lib/songPage/inks';
import { ChordInks, ChordsOrSigns, ColorButton, LookRow, LostChords, lostText, OfChord, PutBack, SectionChords, ShapesButton, WordSigns, WordsBar, WordsTools } from './WordsTools';

/*
 * The song's editor, one for everyone (Repertoire 2.0, block 3; behind
 * song_page_v2): Details, Lyrics & chords, Chart. One draft, one Save, both
 * useSongEdit's. A big screen shows all of it; a phone what is corrected on
 * the go, the rest under More tools.
 */

/** A phone on its side: two bars would leave the song half of the screen. */
const LOW = '(orientation: landscape) and (max-height: 500px) and (min-width: 560px)';
function useLowScreen(): boolean {
  const query = () => typeof window !== 'undefined' && !!window.matchMedia?.(LOW).matches;
  const [low, setLow] = React.useState(query);
  React.useEffect(() => {
    const see = () => setLow(query());
    see();
    window.addEventListener('resize', see);
    return () => window.removeEventListener('resize', see);
  }, []);
  return low;
}

export type EditorTab = 'details' | 'words' | 'chart';

/** The part used last on this device: "Edit song" opens on it. Never used: Details. */
const LAST_TAB = 'bw-editor-tab';
function lastTab(): EditorTab {
  try {
    const v = localStorage.getItem(LAST_TAB);
    return v === 'words' || v === 'chart' ? v : 'details';
  } catch {
    return 'details';
  }
}
function keepTab(tab: EditorTab): void {
  try {
    localStorage.setItem(LAST_TAB, tab);
  } catch {
    /* private mode */
  }
}

/** A draft that is back: the part used last if something of it is there, else the first part that has some. */
function draftTab(edit: SongEdit, note: string, last: EditorTab): EditorTab {
  if (!edit.keptBack) return last;
  const has = new Set<EditorTab>(edit.changed.map((f) => (f === 'lyrics' || f === 'marks' ? 'words' : f === 'chart' ? 'chart' : 'details')));
  // (A file to choose again is asked for in Details.)
  if (note || edit.keptBack.fileLost) has.add('details');
  return has.has(last) ? last : ((['words', 'chart', 'details'] as const).find((t) => has.has(t)) ?? last);
}

/** The phone's other tools, once opened, stay open for the visit. */
let toolsOpen = false;
/** Tests: a new visit. */
export const resetMoreTools = () => {
  toolsOpen = false;
};

interface Place {
  tab: EditorTab;
  /** data-editor-step to bring into view. */
  focus?: string;
  /** It is under More tools on a phone. */
  more?: boolean;
}
/** Where a step opens (openSongAt, a readiness warning, "Add a file"). */
export function placeOf(step: SongStep | null | undefined): Place {
  switch (step) {
    case 'lyrics':
    case 'words':
    case 'chords':
    case 'voices':
      return { tab: 'words' };
    case 'structure':
      return { tab: 'chart' };
    case 'recording':
    case 'files':
    case 'notes':
      return { tab: 'details', focus: step };
    case 'tempo':
      // The BPM itself, beside the key.
      return { tab: 'details', focus: 'bpm' };
    case 'count':
      return { tab: 'details', focus: 'tempo' };
    case 'changes':
      // Asked for where bar 1 is not set (LiveReadiness): it is seen on the recording, above the changes.
      return { tab: 'details', focus: 'start' };
    case 'parts':
    case 'timing':
      return { tab: 'details', focus: step };
    default:
      return { tab: 'details' };
  }
}

export interface EditorScreenProps {
  edit: SongEdit;
  pane: boolean;
  step?: SongStep | null;
  stepRev?: number;
  /** Closes the editor, once nothing would be lost. */
  onClose: () => void;
  /** The song on the page follows what a window of its own saved (the digital score). */
  liveV2: boolean;
  isNew?: NewSongParts;
  /** Said over the parts: work brought back, a file that waits for the signal. */
  notice?: React.ReactNode;
  /** A member's: what is written goes to the admins, the band's song stays as it is. */
  suggest?: Suggesting;
}

export const EditorScreen: React.FC<EditorScreenProps> = ({ edit, pane, step, stepRev = 0, onClose, liveV2, isNew, notice, suggest }) => {
  const t = useT();
  const { wide, twoPane } = useRailLayout();
  const laptop = useLaptopPose();
  const trackPage = React.useState(false);
  const mine = useOnlyMine();
  const low = useLowScreen();
  const tabsInHead = wide || low;
  /** How it reads: beside the editor on two columns, else in its place. */
  const beside = wide && twoPane && !laptop;
  const canPeek = !beside;
  const [peek, setPeek] = React.useState(false);
  const peeking = peek && canPeek;
  /** Who reads it: until it is chosen, one who reads what is being written. */
  const [chosen, setReader] = React.useState<Role | null>(null);
  React.useEffect(() => {
    if (!canPeek) setPeek(false);
  }, [canPeek]);
  const { draft, loaded, dirty, persist } = edit;
  // A phrase can be written here also when the signal goes meanwhile.
  React.useEffect(() => void keepEngraver(), []);
  // A member's suggestion may have no Details: what can't be had falls back to the first there is.
  const tabs: EditorTab[] = suggest && !suggest.details ? ['words', 'chart'] : ['details', 'words', 'chart'];
  // Asked for a place (Add lyrics, Track…): there. "Edit song": where the person was last, or where their kept draft
  // is. A new song: its title.
  const [tab, setTab] = React.useState<EditorTab>(() => {
    const at = step ? placeOf(step).tab : isNew ? 'details' : draftTab(edit, (suggest?.details?.note || suggest?.details?.message || '').trim(), lastTab());
    return tabs.includes(at) ? at : tabs[0];
  });
  // Kept once it is a part that was asked for or gone to, never the one fallen back on.
  const untouched = React.useRef<EditorTab | null>(step ? null : tab);
  React.useEffect(() => {
    if (isNew || tab === untouched.current) return;
    untouched.current = null;
    keepTab(tab);
  }, [tab, isNew]);
  const [opened, setOpened] = React.useState(() => toolsOpen || !!placeOf(step).more);
  const [asksTitle, setAsksTitle] = React.useState(false);
  const [importing, setImporting] = React.useState<'all' | 'chords' | null>(null);
  const [analyzeOpen, setAnalyzeOpen] = React.useState(false);
  const body = React.useRef<HTMLDivElement>(null);
  // Laptop pose: what is edited has what the Display has left under the head.
  const root = React.useRef<HTMLDivElement>(null);
  const top = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const el = top.current;
    const r = root.current;
    if (!laptop || !el || !r) return;
    const see = () => r.style.setProperty('--edit-head', `${el.offsetHeight}px`);
    const stop = watchSize(el, see);
    return () => {
      stop();
      r.style.removeProperty('--edit-head');
    };
  }, [laptop]);
  // A big screen is the editor's, whole: the list it was opened from comes back with the song.
  React.useLayoutEffect(() => {
    const page = root.current?.closest('.bw-pane-detail');
    if (!wide || !page) return;
    page.setAttribute('data-editor-room', '');
    return () => page.removeAttribute('data-editor-room');
  }, [wide]);
  const panelId = React.useId();
  const more = wide || opened;
  useKeptFocus(root, wide, () => setOpened(true));

  const steps = useDraftSteps(draft, edit.setDraft);
  const marks = draft.marks ?? null;
  /** The chart comes, goes or is another one: the band's signs go with it, from the words to its bars and back. */
  const withChart = (to: SongChart | null, lyrics = draft.lyrics, from: BandMarks | null = marks) => {
    // The band's signs on the words aren't a member's to move: they find their bars when the band has the chart.
    if (suggest && !suggest.hasChart) return { patch: { chart: to }, lost: 0 };
    const r = moveChart(from, lyrics, draft.chart, to);
    return { patch: { chart: r.chart, ...(r.marks || draft.marks ? { marks: r.marks } : {}) }, lost: r.lost };
  };
  const noBar = (n: number) => (n === 1 ? t('1 sign has no bar in it') : t('{n} signs have no bar in it', { n }));
  const setChart = (to: SongChart | null) => {
    const { patch, lost } = withChart(to);
    steps.change(patch);
    if (lost) showAppToast(noBar(lost), 'info');
  };
  /** The chord shapes are open, in the place of the words or of the chart. */
  const [shaping, setShaping] = React.useState(false);
  /** The chord they were opened from. */
  const [shapeAt, setShapeAt] = React.useState<string | null>(null);
  const openShapes = (chord: string | null = null) => {
    words.stop(false);
    bars.stop();
    setShapeAt(chord);
    setShaping(true);
    body.current?.scrollTo?.(0, 0);
  };
  // A phone has no room for the tools over the page: each chord has its own way in.
  const ofChord = wide || suggest ? undefined : (c: string, alone = true) => (chordTokenSymbol(c) ? null : <ShapeButton chord={chordLabel(c)} own={draft.marks?.shapes} onDraw={openShapes} beside={low} alone={alone} />);
  /** On the words they are the band's own; a suggestion carries the ones on a chart. */
  const signsOn = !suggest || !!draft.chart;
  /** Signs, for the word or the section picked: with a chart they are on its bars. */
  const openSigns = React.useRef(() => {});
  const inkNow = React.useRef<Ink | undefined>(undefined);
  const openBar = React.useRef((_at: [number, number, number]) => {});
  const placer = useChordPlacer({
    text: draft.lyrics,
    onChange: (lyrics) => steps.change({ lyrics }),
    songKey: draft.key || null,
    chart: draft.chart,
    hint: false,
    // Who sings is marked on the words selected.
    voices: false,
    fade: true,
    // With its color: only the words have one for each chord.
    ofChord: ofChord && ((c: string) => <OfChord shape={ofChord(c)} color={<ColorButton label={t('Color of the chord')} now={inkNow.current} tight={!low} onClick={() => setInking(true)} />} beside={low} />),
    beside: low,
    side: signsOn ? <ChordsOrSigns signs={false} onChange={(on) => on && openSigns.current()} /> : undefined,
  });
  /** A phone: the colors of the chord picked are open, in the place of the chords. */
  const [inking, setInking] = React.useState(false);
  const words = useWordsBox({ text: draft.lyrics, marks, onChange: (lyrics, typing, wrote) => steps.change({ lyrics, ...(wrote !== undefined ? { marks: wrote } : {}) }, typing), placer, chart: draft.chart, shown: tab === 'words' && !shaping, onUndo: steps.undo, onChartSign: (at) => openBar.current(at), signsRead: !signsOn });
  const bars = useBars({ chart: draft.chart, stored: loaded.chord_chart as typeof draft.chart, song: { id: loaded.id, band_id: loaded.band_id, bpm: draft.bpm, key: draft.key, lyrics: draft.lyrics }, words: draft.lyrics, songKey: draft.key || null, shown: tab === 'chart' && !shaping, wide, ofChord, beside: low, onChange: (chart, typing) => (chart ? steps.change({ chart }, typing) : setChart(null)) });

  const { chordInk } = words;
  inkNow.current = chordInk?.one ?? chordInk?.all;
  React.useEffect(() => {
    if (!chordInk) setInking(false);
  }, [chordInk]);

  const go = (to: EditorTab, first?: Parameters<typeof steps.reset>[0]) => {
    words.stop(false);
    if (to !== tab || first) steps.reset(first);
    setTab(to);
    setShaping(false);
    setPeek(false);
    if (to !== tab) body.current?.scrollTo?.(0, 0);
  };
  const used = React.useMemo(() => (shaping ? [...new Set([...chordsUsed({ lyrics: draft.lyrics, chart: draft.chart }), ...(shapeAt ? [shapeAt] : [])])] : []), [shaping, shapeAt, draft.lyrics, draft.chart]);
  /** Suggesting: the message to the admins, from the words. */
  const toMessage = React.useRef(() => {});
  toMessage.current = () => {
    go('details');
    landOn(() => body.current, 'message');
  };
  const suggesting = React.useMemo(() => (suggest?.details ? { ...suggest, details: { ...suggest.details, toMessage: () => toMessage.current() } } : suggest ?? null), [suggest]);
  openBar.current = ([s, b, time]) => {
    go('chart');
    // It is there, picked, with its signs open: a word over them would only cover them.
    bars.open([s, b], 'signs', time);
  };
  openSigns.current = () => {
    if (!draft.chart) return words.toggleSigns();
    const sign = words.signsAt();
    if (!sign) return;
    const to = barOf(draft.chart, draft.lyrics, sign.nth, sign.word);
    if (!to) return void showAppToast(t('These words have no bar in the chart'), 'info');
    go('chart');
    bars.open([to[0], to[1]], 'signs', to[2]);
  };
  const [naming, setNaming] = React.useState(false);
  const { reset: resetSteps } = steps;

  /** Thrown away by hand: one tap brings it back, until something else is typed. */
  const [thrown, setThrown] = React.useState<{ loaded: Song; draft: SongEdit['draft']; now: SongEdit['draft'] | null } | null>(null);
  const discard = () => {
    setThrown({ loaded, draft, now: null });
    edit.discard();
  };
  React.useEffect(() => {
    // The draft after the discard is the one to compare with; any change of it is new work.
    setThrown((x) => (!x ? x : !x.now ? { ...x, now: draft } : x.now === draft ? x : null));
  }, [draft]);

  // Asked to open at a step.
  React.useEffect(() => {
    if (!step) return;
    const at = placeOf(step);
    setTab(at.tab);
    setShaping(false);
    setPeek(false);
    if (at.more) setOpened(true);
    if (!at.focus) return;
    return landOn(() => body.current, at.focus);
  }, [step, stepRev]);

  // Discarded, a bandmate's taken, saved: another base, the steps before it are gone.
  const base = React.useRef(loaded);
  React.useEffect(() => {
    if (base.current.updated_at !== loaded.updated_at || base.current.id !== loaded.id) resetSteps();
    base.current = loaded;
  }, [loaded, resetSteps]);

  // One level at a time: the chord or the bar being picked, then the editor (its unsaved work asks first).
  const back = () => {
    if (peeking) setPeek(false);
    else if (shaping) setShaping(false);
    else if (inking) setInking(false);
    else if (words.placing) words.stop(false);
    else if (bars.picked) bars.stop();
    // The key question not seen yet: it comes before "Save your changes?", whose Save would not ask it.
    else if (keyQ.move && !suggest && !keyShown.current) showKeyQuestion();
    else edit.leave(onClose);
  };
  useSystemBack(true, () => {
    back();
    return true;
  });
  React.useEffect(() => {
    const undo = (e: KeyboardEvent) => {
      if (tab === 'details' || peeking || !(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return;
      e.preventDefault();
      steps.undo();
    };
    window.addEventListener('keydown', undo);
    return () => window.removeEventListener('keydown', undo);
  });

  const digital = useScoreParts({ edit });
  const scoreParts = suggest ? null : digital;
  const take = ({ song: found, score, recording, parts }: Taken) => {
    setImporting(null);
    // Of what is found, a suggestion takes what it can carry.
    const song: ImportedSong = !suggest ? found : { lyrics: found.lyrics, chart: found.chart, key: found.key, bpm: found.bpm };
    // Who plays what is asked at once, over the part of the editor the rest went to.
    if (parts) scoreParts?.open(parts);
    if (!score && !recording && !Object.values(song).some(Boolean)) return go('details');
    // The same words without chords (a page copied, a .txt): the song's chords stay on them.
    const words = song.lyrics ? replaceWords(normalizeLyrics(draft.lyrics), normalizeLyrics(song.lyrics)) : null;
    const lost = words?.lost ?? [];
    const patch = edit.importPatch(words ? { ...song, lyrics: words.text } : song);
    // Other words: what the band wrote on the ones that are still there stays on them; the rest goes, and Undo brings it back.
    let left = 0;
    if (marks || patch.to.chart) {
      const text = patch.to.lyrics ?? draft.lyrics;
      let kept = marks;
      if (patch.to.lyrics !== undefined && kept) kept = withTints(withSigns(kept, text, signsNow(kept, text).signs), text, tintsNow(kept, text).tints);
      if (patch.to.chart) {
        const moved = withChart(patch.to.chart, text, kept);
        patch.to.chart = moved.patch.chart;
        kept = moved.patch.marks ?? kept;
        left = moved.lost;
      }
      if (kept !== marks) {
        patch.from.marks = draft.marks;
        patch.to.marks = kept;
      }
    }
    edit.setDraft((d) => ({
      ...d,
      ...patch.to,
      ...(score ? { score: { ...d.score, file: score }, pages: null } : {}),
      ...(recording ? { audio: { ...d.audio, file: recording } } : {}),
    }));
    // Each part goes where it is edited, and Undo there takes it out again.
    const to: EditorTab = song.lyrics || song.times ? 'words' : song.chart ? 'chart' : 'details';
    go(to, to === 'details' ? undefined : patch);
    showAppToast(lost.length ? lostText(t, lost) : left ? `${t('Added.')} ${noBar(left)}` : suggest ? suggest.added : t('Added. Save to keep it'), lost.length || left ? 'info' : 'success');
  };
  const paste = (song: ImportedSong) => take({ song });

  const steady = useSteadyTaps();
  const keyQ = useKeyQuestion(loaded, draft);
  /** Leaving with the question open shows it once first; Save, until it is answered. */
  const keyShown = React.useRef(false);
  if (!keyQ.move) keyShown.current = false;
  const showKeyQuestion = () => {
    keyShown.current = true;
    go('details');
    window.setTimeout(() => body.current?.querySelector('[data-key-question]')?.scrollIntoView?.({ block: 'center' }), 30);
  };
  // Messages sit over the tabs or the chord picker, never on what is about to be tapped (walk D8).
  const toastClear = useToastClear();
  const canSave = !!draft.title.trim() && (dirty || persist.state.status === 'error');
  const save = () => {
    if (persist.saving) return;
    if (!draft.title.trim()) {
      // Never a dead button: it says what is missing, where it is written.
      if (!dirty && !isNew) return;
      setAsksTitle(true);
      go('details');
      window.setTimeout(() => body.current?.querySelector<HTMLElement>('[data-editor-title]')?.focus(), 30);
      return;
    }
    if (keyQ.move && !suggest) return showKeyQuestion();
    if (canSave) void persist.run();
  };

  const analyze = chordAnalyzerOn() && !suggest ? () => setAnalyzeOpen(true) : undefined;
  const label: Record<EditorTab, string> = { details: t('Details'), words: t('Lyrics & chords'), chart: t('Chart', { context: 'song' }) };
  const tablist = (
    <div
      role="tablist"
      aria-label={t('Editor')}
      data-editor-tabs
      style={{ '--tab-letters': tabs.reduce((n, x) => n + label[x].length, 0) } as React.CSSProperties}
      className={cn('flex items-center gap-1 rounded-full bg-card p-1 min-w-0 overflow-x-auto scrollbar-hide', !low && 'w-full', wide && '@min-[900px]:w-auto')}
      onKeyDown={(e) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        const to = tabs[(tabs.indexOf(tab) + d + tabs.length) % tabs.length];
        go(to);
        e.currentTarget.querySelector<HTMLElement>(`[data-tab="${to}"]`)?.focus();
      }}
    >
      {tabs.map((x) => (
        <button
          key={x}
          type="button"
          role="tab"
          data-tab={x}
          aria-selected={tab === x}
          aria-controls={panelId}
          tabIndex={tab === x ? 0 : -1}
          onClick={() => go(x)}
          className={cn(
            'min-h-11 rounded-full bw-label-sm whitespace-nowrap',
            low ? 'px-4' : 'flex-auto px-3', wide && '@min-[900px]:flex-none @min-[900px]:px-4',
            tab === x ? 'bg-surface-inverse text-surface-inverse-foreground' : 'text-muted-foreground',
          )}
        >
          {label[x]}
        </button>
      ))}
    </div>
  );

  const longFoot = tab === 'chart' && !shaping && bars.long;
  const picker =
    shaping ? null
    : tab === 'chart' ? bars.pad
    : tab !== 'words' ? null
    : words.returning ? <PutBack words={words} />
    : words.signing ? <WordSigns words={words} />
    : words.head ? <SectionChords words={words} chart={!!draft.chart} onSigns={signsOn ? () => openSigns.current() : undefined} />
    : inking && chordInk && !wide ? <ChordInks chordInk={chordInk} onDone={() => setInking(false)} />
    : placer.picker;
  // Over the phone's keys while the words are written; a big screen has the tools over the page.
  const bar = tab === 'words' && !shaping && !wide && !picker && words.focused ? <WordsBar words={words} onSigns={signsOn ? () => openSigns.current() : undefined} onNames={() => setNaming(true)} /> : null;
  const foot = picker ? 'picker' : bar ? 'bar' : tabsInHead ? null : 'tabs';
  const notes = (edit.keptBack || thrown || notice || suggest?.behind) && (
      <div className={cn('flex flex-col gap-3 max-w-3xl', laptop ? 'px-4 pb-2' : 'pb-5')}>
        {edit.keptBack && (
          <div data-kept-edit>
            <EditorNote
              action={
                <PillButton size="sm" variant="outline" fullWidth={false} onClick={discard}>
                  {isNew ? t('Start over') : t('Discard')}
                </PillButton>
              }
            >
              {isNew ? t('The song you were adding is back.') : !suggest ? t('Your unsaved changes are back.') : suggest.behind ? t('Your draft is back. The band changed the song since: sent like this, your version takes the place of the new one.') : t('Your draft is back. Not sent yet.')}
              {edit.keptBack.fileLost && ` ${t('Choose the file again: it wasn’t uploaded yet.')}`}
            </EditorNote>
          </div>
        )}
        {thrown && !edit.keptBack && (
          <EditorNote
            action={
              <PillButton
                size="sm"
                variant="outline"
                fullWidth={false}
                onClick={() => {
                  edit.setLoaded(thrown.loaded);
                  edit.setDraft(thrown.draft);
                  setThrown(null);
                }}
              >
                {t('Bring back')}
              </PillButton>
            }
          >
            {t('Your changes are discarded.')}
          </EditorNote>
        )}
        {suggest?.behind && !edit.keptBack && <EditorNote>{t('The band changed the song while you were writing. Sent like this, your version takes the place of the new one.')}</EditorNote>}
        {notice}
      </div>
    );
  const name = draft.title.trim() || loaded.title || t('New song');
  const onPaper = !!draft.score.file || !!draft.score.ref || !!draft.score.link;
  const seen = React.useMemo((): PreviewSong => ({ lyrics: draft.lyrics, chart: draft.chart, marks: draft.marks, note: draft.bandNotes, onPaper }), [draft.lyrics, draft.chart, draft.marks, draft.bandNotes, onPaper]);
  const reader: Role = chosen ?? (tab === 'chart' && !shaping ? 'drums' : 'plays');
  const openPeek = () => {
    // The keys would cover it.
    if (!wide) words.done();
    setPeek(true);
  };
  /** A phone has no room for the tools over the page: how it reads, and the shapes, are at its top. */
  const look = wide ? undefined : <LookRow onPreview={openPeek} onShapes={suggest ? undefined : () => openShapes()} />;
  const tools = wide && tab === 'words' && !shaping && (
    <div data-editor-tools className="shrink-0 px-4 @min-[760px]:px-6 py-3 border-t border-border">
      <WordsTools words={words} onSigns={signsOn ? () => openSigns.current() : undefined} onNames={() => setNaming(true)} onShapes={() => openShapes()} />
    </div>
  );
  return (
    <SuggestingProvider value={suggesting}>
    <StyleNamesProvider value={marks?.names ?? null}>
      <div ref={root} {...steady} data-testid="song-editor" data-editor={tab} data-tools-open={foot === 'picker' || undefined} data-tools-tall={(tab === 'chart' && !shaping && bars.tall) || undefined} data-wide={wide || undefined} data-preview={beside ? 'beside' : peeking ? 'over' : wide && !laptop ? 'off' : undefined} data-inked={!!marks?.inks?.chords || undefined} style={inkStyle(marks?.inks)} className="bw-song-editing relative flex-1 min-h-0 w-full flex flex-col overflow-hidden @container">
        <div ref={top} data-editor-top className="shrink-0">
          <header data-editor-head className="shrink-0 px-4 pb-2 flex flex-wrap items-center gap-x-2 @min-[360px]:gap-x-3 gap-y-2" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
            <span className="shrink-0 flex empty:hidden">
              <NavBackButton pane={pane} onClick={back} label={t('Close the editor')} icon={<X />} />
            </span>
            <span data-head-name className="flex-1 min-w-min flex flex-col gap-0.5">
              {/* Never cut: a long name is smaller, on the lines it needs. */}
              <h1 data-long={name.length > 60 ? 'very' : name.length > 30 || undefined} className={cn('bw-h3 !leading-[1.05] min-w-[88px] text-balance [overflow-wrap:break-word]', name.length > 60 ? '!text-[14px]' : name.length > 30 && '!text-[17px]')}>{name}</h1>
              <span className="bw-label-xs normal-case text-muted-foreground line-clamp-2">{suggest ? suggest.under : mine ? t('Only you') : isNew ? t('New, for the band') : t('Editing for the band')}</span>
            </span>
            {tabsInHead && (
              <span data-head-tabs className={cn('min-w-0 flex', low ? 'shrink-0' : 'order-last basis-full @min-[900px]:order-none @min-[900px]:basis-auto @min-[900px]:flex-1')}>{tablist}</span>
            )}
            {canPeek && wide && (
              <PillButton size="sm" variant="outline" fullWidth={false} data-peek className="h-11" icon={peeking ? <Pencil className="w-4 h-4" /> : <Eye className="w-4 h-4" />} onClick={peeking ? () => setPeek(false) : openPeek}>
                {peeking ? t('Edit') : t('Preview')}
              </PillButton>
            )}
            {/* On a big screen its place stays, so the parts don't move from under the pointer. */}
            {(tabsInHead || tab !== 'details') && (
              <IconButton
                label={t('Undo')}
                icon={<RotateCcw />}
                aria-disabled={!steps.canUndo || undefined}
                data-undo={tab === 'details' || peeking ? 'away' : ''}
                className={cn('aria-disabled:opacity-40', (tab === 'details' || peeking) && 'invisible')}
                // The words keep the caret and the keyboard (iOS moves the focus on the mouse event; lib/keyboardDismiss).
                data-keep-keyboard=""
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={steps.undo}
              />
            )}
            <PillButton
              size="sm"
              fullWidth={false}
              icon={suggest ? suggest.act.icon : <Check className="w-4 h-4" />}
              loading={persist.saving}
              aria-disabled={!canSave || undefined}
              aria-label={suggest?.act.label}
              className="h-11 min-w-11 ml-auto aria-disabled:opacity-40"
              onClick={save}
            >
              {suggest ? (
                <>
                  <span data-save-word className="@min-[560px]:hidden">{suggest.act.short}</span>
                  <span className="hidden @min-[560px]:inline">{suggest.act.label}</span>
                </>
              ) : (
                <span data-save-word>{t('Save')}</span>
              )}
            </PillButton>
          </header>
          <div data-editor-strip className="px-4 pt-1 pb-2 empty:py-0">
            <SaveStatus save={persist} />
          </div>
          {/* The Display's part of the page ends at the fold: the tools and the notes with the head. */}
          {laptop && !peeking && tools}
          {laptop && notes}
        </div>
        {!laptop && tools}

        <div
          ref={body}
          id={panelId}
          role="tabpanel"
          aria-label={label[tab]}
          data-editor-body
          className={cn('flex-1 overflow-y-auto overflow-x-hidden px-4', wide ? '@container pt-5 border-t border-border @min-[760px]:px-6' : 'pt-3', longFoot ? 'min-h-20' : 'min-h-0')}
          style={{ overscrollBehavior: 'contain' }}
        >
          {!laptop && notes}
          {/* Locked while saving: nothing typed meanwhile is dropped when the editor closes. */}
          <fieldset disabled={persist.saving} className="contents">
            {tab === 'details' && suggest?.details && <SuggestDetails edit={edit} suggest={suggest.details} />}
            {tab === 'details' && !suggest && (
              <EditorDetails trackPage={trackPage}
                edit={edit}
                wide={wide}
                laptop={laptop && !wide}
                more={more}
                onMore={() => {
                  toolsOpen = true;
                  setOpened(true);
                }}
                asksTitle={asksTitle}
                onImport={setImporting}
                onPaste={paste}
                onAnalyze={analyze}
                liveV2={liveV2}
                isNew={isNew}
                scoreParts={scoreParts?.row}
                onWords={() => go('words')}
                keyQuestion={
                  <>
                  {!isNew && <TrackStays was={loaded.key} draft={draft} onBack={(key) => edit.set('key', key)} />}
                  {keyQ.move && (
                    <KeyQuestion
                      from={keyQ.move.from}
                      to={draft.key}
                      onMove={() => {
                        const by = keyQ.move!.words || keyQ.move!.chart;
                        steps.change(keyQ.patch());
                        edit.setMoved((n) => foldSemitones(n + by));
                      }}
                      onKeep={keyQ.keep}
                    />
                  )}
                  </>
                }
              />
            )}
            {shaping && (
              <div className="flex flex-col gap-5 max-w-3xl" data-shapes={tab}>
                <PillButton size="md" variant="outline" fullWidth={false} className="self-start max-w-full h-auto min-h-11 py-2 text-left whitespace-normal" icon={<ChevronLeft className="w-4 h-4 shrink-0" />} onClick={() => setShaping(false)}>
                  {tab === 'chart' ? t('Back to the chart') : t('Back to the words')}
                </PillButton>
                <ShapesBox
                  chords={used}
                  first={shapeAt}
                  own={marks?.shapes ?? {}}
                  shown={!!marks?.showShapes}
                  onShown={(on) => steps.change({ marks: tidy({ ...marks, showShapes: on || undefined }) })}
                  onChange={(shapes) => steps.change({ marks: tidy({ ...marks, shapes }) })}
                />
              </div>
            )}
            {tab === 'words' && !shaping && (
              <EditorWords
                edit={edit}
                words={words}
                wide={wide}
                onChange={(lyrics) => steps.change({ lyrics })}
                onFix={(to) => steps.change(to)}
                onPaste={paste}
                onImport={() => setImporting('all')}
                onChart={draft.chart ? undefined : () => setImporting('chords')}
                naming={naming}
                onNaming={setNaming}
                look={look}
                onMarks={(to) => steps.change({ marks: to })}
              />
            )}
            {tab === 'chart' && !shaping && <EditorChart edit={edit} bars={bars} onChange={setChart} onFix={(to) => steps.change(to)} onImport={() => setImporting('chords')} onAnalyze={analyze} look={look ?? (suggest ? null : <ShapesButton onClick={() => openShapes()} />)} />}
          </fieldset>
        </div>
        {edit.fileInputEl}

        {foot && (
          <div ref={toastClear} data-editor-foot={foot} className={cn(longFoot ? 'min-h-0' : 'shrink-0', 'px-4 pt-3 flex flex-col gap-3 border-t border-border bg-background', wide && '@container @min-[760px]:px-6', picker && 'pt-4')}>
            {/* The tools over a big page say it there. */}
            {picker && !wide && tab === 'words' && <LostChords lost={words.lost} />}
            {picker ?? bar ?? tablist}
          </div>
        )}
        {(beside || peeking) && (
          <Preview song={seen} who={reader} onWho={setReader} line={tab === 'words' ? words.line : null} bar={tab === 'chart' ? bars.at : null} atShapes={shaping} back={wide ? undefined : { label: tab === 'chart' ? t('Back to the chart') : t('Back to the words'), onClick: () => setPeek(false) }} className={cn('border-t border-border', beside && 'border-l')} />
        )}
      </div>
      {words.ghost}
      <ImportSheet
        open={!!importing}
        what={importing ?? 'all'}
        onClose={() => setImporting(null)}
        title={draft.title}
        artist={draft.artist}
        words={draft.lyrics}
        chart={draft.chart}
        hasScore={!!draft.score.file || !!draft.score.ref || !!draft.score.link}
        hasRecording={!!draft.audio.file || !!draft.audio.ref || !!draft.audio.link}
        timesFor={edit.timesFor}
        withParts={scoreParts ? { has: scoreParts.has } : undefined}
        onTake={take}
      />
      {scoreParts?.sheet}
      {analyze && (
        <AnalyzeAudioSheet
          open={analyzeOpen}
          onClose={() => setAnalyzeOpen(false)}
          title={draft.title}
          bpm={Number(draft.bpm) > 0 ? Number(draft.bpm) : null}
          timeSignature={draft.timeSignature || null}
          hasChart={!!draft.chart}
          onApply={(chart) => {
            edit.setBeforeAnalysis((b) => b ?? { chart: draft.chart });
            const { patch, lost } = withChart(chart);
            const from = { chart: draft.chart, ...('marks' in patch ? { marks: draft.marks } : {}) };
            edit.setDraft((d) => ({ ...d, ...patch }));
            go('chart', { from, to: patch });
            if (lost) showAppToast(noBar(lost), 'info');
          }}
        />
      )}
      {edit.guard.sheet}
      {edit.conflictSheet}
    </StyleNamesProvider>
    </SuggestingProvider>
  );
};
