import React from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, FileMusic, MessageSquare, MoreHorizontal, Play, Plus, RotateCcw, Sliders, StickyNote } from '@/app/components/icons';
import { BwSheet, IconButton, NavBackButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { OptionsSheet, type SheetAction } from '@/app/components/bw/Sheets';
import { useLaptopPose } from '@/app/components/duo/FoldSplit';
import { cn } from '@/app/components/ui/utils';
import { AccText } from '@/app/components/ui/Accidentals';
import { ScoreView } from '@/app/components/ui/ScoreView';
import { ScorePane } from '@/app/components/score/ScorePane';
import { SongBody } from '@/app/components/ui/SongViews';
import { useLyricsSize } from '@/app/components/ui/LyricsViewer';
import { TransposeControl, TransposeProvider } from '@/app/components/ui/Transpose';
import { VoiceAssignmentScope } from '@/app/components/songs/WhoSingsWhat';
import { FromRehearsalStrip } from '@/app/components/songs/FromRehearsalStrip';
import { MyNotesBar, usePersonalScope } from '@/app/components/songs/PersonalLayer';
import { useToastClear } from '@/app/hooks/useToastClear';
import { useRailLayout } from '@/lib/deviceRegions';
import { useT } from '@/lib/i18n';
import type { SongContent } from '@/lib/songFormat';
import type { SongScore } from '@/lib/score/parts';
import type { Song } from '@/lib/services/songs';
import type { LineTiming } from '@/lib/lineTiming';
import { semitoneLabel, transposeKey } from '@/lib/transpose';
import { useFit } from '@/lib/songPage/useFit';
import { SongMainRow, SongMenuBar, QuickRow, useTabLabel, type QuickItem } from './SongMenus';
import { SizeControl, SongSetupSheet } from './SongSetupSheet';
import { byAssist, useSongMenus } from './useSongMenus';
import type { ReadingView } from './useReadingView';

/** Fit the screen: on until switched off (this device). */
export const FIT_KEY = 'bw-song-fit';
const readFit = () => {
  try {
    return localStorage.getItem(FIT_KEY) !== 'off';
  } catch {
    return true;
  }
};

export interface SongReadingProps {
  song: Song;
  isAdmin: boolean;
  pane: boolean;
  onClose: () => void;
  content: SongContent;
  digital: SongScore | null;
  /** The digital score's bars aren't the ones the song follows in Live (said to admins). */
  stillInLive: boolean;
  read: ReadingView;
  semitones: number;
  onSemitones: (n: number) => void;
  songKey: string | null;
  hasChords: boolean;
  statusLabel: string;
  bandNote: string | null;
  /** My songs: whose the song is and where it stands, over the notes. */
  state?: React.ReactNode;
  /** Practice, as it is today. Undefined: there is nothing to play or read. */
  onPlay?: () => void;
  onEdit: (step: 'lyrics' | 'files') => void;
  onSuggest: () => void;
  onSaved: (patch: { bpm?: number; key?: string; line_timing?: LineTiming }) => void;
  /** The ••• menu. */
  overline: string;
  chips: React.ReactNode[];
  actions: SheetAction[];
  /** The song's files, with what each does. */
  files: React.ReactNode;
  hasFiles: boolean;
  filesOpen: boolean;
  onFilesClose: () => void;
  /** Where a notification lights what changed. */
  parts: { title: React.RefObject<HTMLDivElement | null>; set: (part: 'details' | 'notes' | 'words') => (el: HTMLElement | null) => void };
}

/** The band's note: one line before the music, whole with a tap. */
const BandNote: React.FC<{ text: string }> = ({ text }) => {
  const t = useT();
  const [open, setOpen] = React.useState(false);
  const [long, setLong] = React.useState(false);
  const line = React.useRef<HTMLSpanElement | null>(null);
  React.useLayoutEffect(() => {
    const el = line.current;
    if (!el || open) return;
    const see = () => setLong(el.scrollWidth > el.clientWidth + 1 || text.trim().includes('\n'));
    see();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(see);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, open]);
  const body = (
    <>
      <StickyNote className={cn('w-5 h-5 shrink-0', open && 'mt-px')} aria-hidden />
      <span ref={line} className={cn('flex-1 min-w-0 bw-body-md', open ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'truncate')}>
        {text}
      </span>
      {long && <ChevronDown aria-hidden className={cn('w-5 h-5 shrink-0 transition-transform', open && 'rotate-180')} />}
    </>
  );
  const look = cn('w-full min-h-11 px-4 rounded-[20px] bg-card text-card-foreground flex gap-3 text-left', open ? 'items-start py-3' : 'items-center py-1');
  return long ? (
    <button type="button" aria-expanded={open} aria-label={open ? undefined : t('Band note: {text}', { text })} onClick={() => setOpen(!open)} className={look}>
      {body}
    </button>
  ) : (
    <div className={look}>{body}</div>
  );
};

/** Two lines before anything of the name is cut; both fit the 60 px of the bar. */
const TITLE = 'bw-h3 !leading-[1.05] line-clamp-2 [overflow-wrap:anywhere]';
/** A tap on something that does something of its own is not a tap on the page. */
const ON_ITS_OWN = 'button, a, input, textarea, select, summary, label, iframe, [role="button"], [role="tab"], [role="switch"]';

/**
 * The song page that opens on the music (Repertoire 2.0, block 1): the title, then the first
 * line. Back, My setup and Options are in the menu at the top, the views and the quick settings
 * in the one at the bottom; both lie over the words and come with a tap on the page. Play is
 * always there. Two columns and the Duo's Laptop pose have room: there the menus stay.
 */
export const SongReading: React.FC<SongReadingProps> = (p) => {
  const { song, isAdmin, pane, read, semitones, songKey, digital, content } = p;
  const t = useT();
  const tabLabel = useTabLabel();
  const { twoPane } = useRailLayout();
  const laptop = useLaptopPose();
  const picking = !!usePersonalScope()?.picking;
  const [sheet, setSheet] = React.useState<'setup' | 'options' | null>(null);
  const empty = !read.view;
  const over = !empty && !laptop && !(pane && twoPane);
  const menus = useSongMenus(song.id, over, !!sheet || p.filesOpen);
  const away = !menus.shown;
  const panelId = React.useId();

  const body = React.useRef<HTMLDivElement | null>(null);
  const top = React.useRef<HTMLDivElement | null>(null);
  const root = React.useRef<HTMLDivElement | null>(null);
  const toastClear = useToastClear();

  const { size, step, min, max } = useLyricsSize();
  const [fitOn, setFitOn] = React.useState(readFit);
  const keepFit = (on: boolean) => {
    setFitOn(on);
    try {
      localStorage.setItem(FIT_KEY, on ? 'on' : 'off');
    } catch {
      /* while the page is open */
    }
  };
  const chartHere = read.tab === 'structure';
  const fit = useFit(body, fitOn && chartHere, `${song.id}|${semitones}|${song.updated_at ?? ''}`, false, over);
  const shownSize = chartHere && fit != null ? fit : size;
  // An uploaded page has its own size and key.
  const paper = read.tab === 'score' && !digital;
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
    see();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(see);
    ro.observe(el);
    return () => ro.disconnect();
  }, [chartHere, shownSize, song.id]);

  // The page stays where it is when a size, a view or a key moves it: that isn't the reader scrolling.
  React.useLayoutEffect(() => menus.settle(), [read.view, shownSize, semitones]); // eslint-disable-line react-hooks/exhaustive-deps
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
    if (!laptop || !el || !r || typeof ResizeObserver === 'undefined') return;
    const see = () => r.style.setProperty('--song-head', `${el.offsetHeight}px`);
    see();
    const ro = new ResizeObserver(see);
    ro.observe(el);
    return () => {
      ro.disconnect();
      r.style.removeProperty('--song-head');
    };
  }, [laptop]);
  // Picking a line for a note: the song is all there.
  const hideMenus = menus.hide;
  React.useEffect(() => {
    if (picking) hideMenus();
  }, [picking]); // eslint-disable-line react-hooks/exhaustive-deps

  const resize = (d: 1 | -1) => {
    // A size chosen by hand is wanted: the chart stops fitting itself.
    if (chartHere && fitOn) keepFit(false);
    // From what is on screen: "bigger" is never smaller than the size the chart had found.
    const drawn = chartHere ? body.current?.querySelector<HTMLElement>('[data-chart-size]') : null;
    step(d, drawn ? Math.round(parseFloat(getComputedStyle(drawn).fontSize)) || undefined : undefined);
  };
  // "Ebm" → "E♭m": drawn with the app's own flat and sharp.
  const keyNow = songKey ? transposeKey(songKey, semitones).replace(/^([A-G])b/, '$1♭').replace(/^([A-G])#/, '$1♯') : null;
  const keyText = keyNow && (
    <span className="whitespace-nowrap">
      <AccText text={keyNow} />
      {semitones !== 0 && ` (${semitoneLabel(semitones)})`}
    </span>
  );
  const facts = [
    ...(keyText ? [<React.Fragment key="key">{keyText}</React.Fragment>] : []),
    ...(song.bpm ? [<span key="bpm">{t('{bpm} BPM', { bpm: song.bpm })}</span>] : []),
    ...(!keyText && !song.bpm ? [<span key="artist">{song.artist || t('Unknown artist')}</span>] : []),
  ];
  const line = (more: React.ReactNode[]) => (
    <span className="block truncate">
      {more.map((x, i) => (
        <React.Fragment key={i}>
          {i > 0 && ' · '}
          {x}
        </React.Fragment>
      ))}
    </span>
  );

  const sizeValue = chartHere && fit != null ? t('Fit') : shownSize;
  const quick: QuickItem[] = empty
    ? []
    : [
        ...(canKey
          ? [
              {
                id: 'key',
                label: t('My key'),
                value: keyNow ? keyText : semitoneLabel(semitones),
                control: <TransposeControl semitones={semitones} songKey={songKey} onChange={p.onSemitones} />,
              },
            ]
          : []),
        ...(paper
          ? []
          : [
              {
                id: 'size',
                label: t('Size', { context: 'text' }),
                value: sizeValue,
                control: (
                  <SizeControl
                    value={sizeValue}
                    onStep={resize}
                    min={min}
                    max={max || full}
                    extra={
                      chartHere && !fitOn ? (
                        <PillButton size="sm" variant="outline" fullWidth={false} onClick={() => keepFit(true)}>
                          {t('Fit')}
                        </PillButton>
                      ) : undefined
                    }
                  />
                ),
              },
            ]),
      ];

  // A full page: the keyboard and the screen reader start on it, at its title, not on the list it covers.
  React.useEffect(() => {
    if (!pane && !root.current?.contains(document.activeElement)) root.current?.querySelector<HTMLElement>('[data-song-title]')?.focus({ preventScroll: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const firstButton = () => window.setTimeout(() => top.current?.querySelector<HTMLElement>('button')?.focus(), 0);
  const openMenus = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (byAssist(e)) {
      menus.show({ assist: true });
      firstButton();
    } else menus.toggle();
  };
  const tapPage = (e: React.MouseEvent) => {
    if (!over || picking || (e.target as HTMLElement).closest(ON_ITS_OWN)) return;
    // Words selected with the mouse: they were copying, not calling the menus.
    if (window.getSelection?.()?.toString()) return;
    menus.toggle();
  };

  const footer = !empty || p.onPlay;
  return (
    <div ref={root} data-testid="song-reading" className="bw-song-reading relative flex-1 min-h-0 w-full flex flex-col overflow-hidden">
      <SongMenuBar ref={top} side="top" away={away} over={over} onTouch={menus.touched}>
        <header className="px-4 flex items-center gap-3" style={{ paddingTop: 'var(--safe-top)', minHeight: 'calc(var(--safe-top) + 60px)' }}>
          <span data-item style={{ ['--i' as string]: 1 }} className="shrink-0 flex empty:hidden">
            <NavBackButton pane={pane} onClick={p.onClose} label={t('Back')} size="sm" />
          </span>
          <div ref={over ? undefined : p.parts.title} data-item className="flex-1 min-w-0 flex flex-col gap-0.5">
            {over ? <span className={TITLE}>{song.title}</span> : <h1 className={TITLE}>{song.title}</h1>}
            <span ref={over ? undefined : p.parts.set('details')} className="bw-label-xs normal-case text-muted-foreground min-w-0">{line([...facts, ...(song.status !== 'ready' ? [p.statusLabel] : [])])}</span>
          </div>
          {!empty && (
            <span data-item style={{ ['--i' as string]: 2 }} className="shrink-0 flex">
              <IconButton label={t('My setup')} size="sm" icon={<Sliders />} onClick={() => setSheet('setup')} aria-haspopup="dialog" />
            </span>
          )}
          <span data-item style={{ ['--i' as string]: 3 }} className="shrink-0 flex">
            <IconButton label={t('Options')} size="sm" icon={<MoreHorizontal />} onClick={() => setSheet('options')} aria-haspopup="dialog" />
          </span>
        </header>
      </SongMenuBar>

      <div
        ref={body}
        data-song-body
        data-dock={over || undefined}
        onScroll={(e) => menus.onScroll(e.currentTarget.scrollTop)}
        onClick={tapPage}
        className={cn('flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4', !over && 'pb-6')}
        style={{ overscrollBehavior: 'contain' }}
      >
        {over && (
          <div ref={p.parts.title} aria-hidden={menus.shown || undefined} style={{ paddingTop: 'var(--safe-top)' }}>
            <h1 className="h-[60px]">
              <button
                type="button"
                data-song-title
                tabIndex={menus.shown ? -1 : 0}
                aria-label={t('Show the menus · {title}', { title: song.title })}
                onClick={openMenus}
                className="w-full h-full flex flex-col justify-center gap-0.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring rounded-[12px]"
              >
                <span className={cn(TITLE, 'w-full')}>{song.title}</span>
                <span ref={p.parts.set('details')} className="bw-label-xs normal-case text-muted-foreground w-full">{line(facts)}</span>
              </button>
            </h1>
          </div>
        )}
        <div className="w-full max-w-3xl flex flex-col">
          <div ref={p.parts.set('notes')} className="flex flex-col gap-2 [&:not(:empty)]:pt-2 [&:not(:empty)]:pb-1">
            {p.state}
            {p.bandNote && <BandNote text={p.bandNote} />}
            <FromRehearsalStrip compact songId={song.id} bandId={song.band_id} title={song.title} lyrics={song.lyrics} onSaved={p.onSaved} />
            {/* My notes on the whole song and my files, whole, where I read them. */}
            <MyNotesBar parts="content" />
          </div>
          <div ref={p.parts.set('words')} id={panelId} role="tabpanel" aria-label={read.tab ? tabLabel(read.tab) : t('Lyrics')} data-view={read.view ?? 'empty'} className="flex flex-col">
            {read.tab === 'score' && digital ? (
              <TransposeProvider semitones={semitones} songKey={songKey}>
                <ScorePane song={{ ...content, digital }} size={size} muted="text-muted-foreground" songId={song.id} title={song.title} />
                {isAdmin && p.stillInLive && <p className="bw-body-sm text-muted-foreground pt-4">{t('In Live this score stays still: its bars aren’t the ones the song follows.')}</p>}
              </TransposeProvider>
            ) : read.tab === 'score' && content.score ? (
              <ScoreView score={content.score} songId={song.id} title={song.title} />
            ) : read.view ? (
              <TransposeProvider semitones={semitones} songKey={songKey}>
                <VoiceAssignmentScope songId={song.id} songTitle={song.title} lyrics={content.lyrics}>
                  <div data-fit={chartHere || undefined}>
                    <SongBody
                      page
                      song={content}
                      view={read.view}
                      size={shownSize}
                      // Who sings what comes after the words: the first line is the first thing.
                      className={cn('w-full flex flex-col pt-2', chartHere ? 'gap-6' : 'gap-8 [&>[data-voice-legend]]:order-last')}
                      chartClassName="w-full flex flex-col gap-6 pt-2"
                    />
                  </div>
                </VoiceAssignmentScope>
              </TransposeProvider>
            ) : (
              <div className="flex flex-col items-start gap-4 pt-6">
                <p className="bw-body-lg text-muted-foreground">{t('No lyrics for this song yet.')}</p>
                {isAdmin ? (
                  <>
                    <PillButton fullWidth={false} icon={<Plus className="w-[18px] h-[18px]" />} onClick={() => p.onEdit('lyrics')}>
                      {t('Add lyrics & chords')}
                    </PillButton>
                    {!p.hasFiles && (
                      <PillButton variant="outline" fullWidth={false} icon={<FileMusic className="w-[18px] h-[18px]" />} onClick={() => p.onEdit('files')}>
                        {t('Add a file')}
                      </PillButton>
                    )}
                  </>
                ) : (
                  <PillButton fullWidth={false} icon={<MessageSquare className="w-[18px] h-[18px]" />} onClick={p.onSuggest}>
                    {t('Suggest the lyrics')}
                  </PillButton>
                )}
                {/* What it does have is right here, not behind a menu. */}
                {p.hasFiles && <div className="w-full pt-4 flex flex-col gap-3">{p.files}</div>}
              </div>
            )}
          </div>
        </div>
      </div>

      {over && <div data-song-cap aria-hidden className="absolute inset-x-0 top-0 z-20 bg-background" />}
      {over && (
        <div data-song-dock ref={away ? toastClear : undefined} className="absolute inset-x-0 z-20 h-11 px-4 flex items-end justify-end pointer-events-none" aria-hidden={menus.shown || undefined}>
          {menus.tip && (
            <p role="status" className="absolute inset-x-0 bottom-14 flex justify-center px-4">
              <span className="px-4 py-3 rounded-full bg-surface-inverse text-surface-inverse-foreground bw-label-sm text-center">{t('Tap the page for Back, views, and options')}</span>
            </p>
          )}
          <button type="button" tabIndex={menus.shown ? -1 : 0} aria-label={t('Show the menus')} onClick={openMenus} className="pointer-events-auto absolute left-1/2 -translate-x-1/2 bottom-0 w-16 h-11 flex items-end justify-center">
            <span aria-hidden className="w-8 h-1 rounded-full bg-border" />
          </button>
          {p.onPlay && (
            <PillButton data-play-dock size="md" fullWidth={false} tabIndex={menus.shown ? -1 : 0} aria-label={t('Play', { context: 'song' })} title={t('Play', { context: 'song' })} className="pointer-events-auto w-11 px-0" icon={<Play className="w-[18px] h-[18px]" />} onClick={p.onPlay} />
          )}
        </div>
      )}

      {footer && (
        <SongMenuBar ref={away ? undefined : toastClear} side="bottom" away={away} over={over} onTouch={menus.touched}>
          <div data-song-foot className="px-4 pt-2 flex flex-col gap-1.5">
            {quick.length > 0 && (
              <div data-item style={{ ['--i' as string]: 1 }}>
                <QuickRow items={quick} />
              </div>
            )}
            <div data-item>
              <SongMainRow
                tabs={read.tabs}
                tab={read.tab}
                onPick={read.pick}
                chords={read.tab === 'lyrics' && read.chordsHere ? read.chords : undefined}
                onChords={read.setChords}
                onPlay={p.onPlay}
                panelId={panelId}
              />
            </div>
          </div>
        </SongMenuBar>
      )}

      {read.learned && !sheet && createPortal(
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
        fit={chartHere ? { on: fitOn, tooLong: fit == null, set: keepFit } : null}
        songKey={canKey ? { key: songKey, semitones, set: p.onSemitones } : null}
      />
      <OptionsSheet open={sheet === 'options'} onClose={() => setSheet(null)} overline={p.overline} title={song.title} actions={p.actions} zIndex={110}>
        <ul className="flex flex-wrap gap-2 pb-4" aria-label={t('Song details')}>
          {p.chips.map((c, i) => (
            <li key={i} className="min-h-9 px-3 rounded-full border border-sheet-foreground/20 text-sheet-foreground bw-label-sm normal-case flex items-center gap-1.5">
              {c}
            </li>
          ))}
        </ul>
      </OptionsSheet>
      <BwSheet open={p.filesOpen} onClose={p.onFilesClose} title={t('Files')} overline={song.title} zIndex={110}>
        <div className="dark text-foreground flex flex-col gap-3 pb-2">{p.files}</div>
      </BwSheet>
    </div>
  );
};
