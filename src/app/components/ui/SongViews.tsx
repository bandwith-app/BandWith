import React from 'react';
import { roleSongView } from '@/lib/songPage/opening';
import { useSongPageV2 } from '@/lib/songPageV2';
import { useMyInstrument } from '@/lib/songBand';
import { useOptionalAuth } from '@/lib/AuthContext';
import { useT } from '@/lib/i18n';
import { transposeChord } from '@/lib/transpose';
import { ChordToken } from './MusicSymbol';
import {
  availableViews,
  defaultSongView,
  resolveView,
  sectionLabel,
  sectionProgressions,
  SONG_VIEWS,
  type SongContent,
  type SongView,
} from '@/lib/songFormat';
import { ChordChartView } from './ChordChart';
import { useChordTap } from './ChordShapes';
import { ScoreView } from './ScoreView';
import { ScorePane } from '@/app/components/score/ScorePane';
import type { SongScore } from '@/lib/score/parts';
import { BandPencil } from '@/app/components/songs/pencil/MyMarks';
import { OPENS_KEY, SONG_PREFS, songPrefsChanged, useBandMarks, useRepeatSigns } from '@/lib/songPage/prefs';
import { wholeChart } from '@/lib/ireal';
import { useReadNow } from '@/lib/readNow';
import { hasRoad, writtenOut } from '@/lib/songPage/play';
import { LyricsText } from './LyricsViewer';
import { useTranspose } from './Transpose';
import { signsNow, tintsNow } from '@/lib/songPage/bandMarks';
import { withoutHolds, withoutSigns } from '@/lib/songPage/charts';
import { SIGN, SongOverLayer, SongOverScope, useBandSigns } from './SongOver';
import { signsOnBoxes } from '@/lib/songPage/bandSigns';
import { signText } from '@/lib/songPage/signWords';
import { ChartZoom, PinchSize } from './PinchToRead';
import { StyleNamesProvider } from './VoiceParts';
import { cn } from './utils';
import { NoteText } from '@/app/components/ui/Accidentals';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';

const VIEW_KEY = 'bw-song-view';
/** On songs with a digital score: 'score', or 'text' for the view kept in VIEW_KEY. */
const DIGITAL_KEY = 'bw-song-view-digital';
const listeners = new Set<() => void>();

const readChoice = (): SongView | null => {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v && (SONG_VIEWS as readonly string[]).includes(v) ? (v as SongView) : null;
  } catch {
    return null;
  }
};

const readDigital = (): 'score' | 'text' | null => {
  try {
    const v = localStorage.getItem(DIGITAL_KEY);
    return v === 'score' || v === 'text' ? v : null;
  } catch {
    return null;
  }
};

/** "Songs open on: Score", chosen or learned (songPage/prefs.ts). */
const readOpensOnScore = (): boolean => {
  try {
    return localStorage.getItem(OPENS_KEY) === 'score';
  } catch {
    return false;
  }
};

/** The view kept on this device, or null when nothing was picked yet. */
export const storedSongView = readChoice;

/** The views as they are kept now; call the answer to put them back (Undo). */
export function keepSongViews(): () => void {
  const keys = [VIEW_KEY, DIGITAL_KEY];
  let was: (string | null)[] = [];
  try {
    was = keys.map((k) => localStorage.getItem(k));
  } catch {
    /* nothing kept */
  }
  return () => {
    try {
      keys.forEach((k, i) => (was[i] == null ? localStorage.removeItem(k) : localStorage.setItem(k, was[i]!)));
    } catch {
      /* per-device preference */
    }
    listeners.forEach((l) => l());
  };
}

/**
 * The song view this person reads: the one they last picked on this device,
 * else the one for their instrument in the band (singers: lyrics; guitar,
 * keys, bass: chords; drums and horns: structure; with the new song page, its
 * own rule, songPage/opening.ts). Shared by the lyrics
 * reader and Stage mode, so one tap changes both.
 *
 * `digital`: the song's digital score. Who has a part in it starts on the
 * score; a pick between the score and the text is then kept for every song
 * with a digital score, apart from the pick between the views of the text.
 *
 * `paper`: the song's PDF or photos (null: none). Who chose "Songs open on: Score" starts there in Live and in
 * Practice too. Picked here, it lasts while the songs go by, and a song without one keeps the view of its text.
 */
export function useSongViewPreference(digital?: SongScore | null, paper?: string | null): [SongView, (v: SongView) => void] {
  const { viewFor, pick } = useSongViewsPreference();
  return [viewFor(digital, paper), React.useCallback((v: SongView) => pick(v, digital, paper), [pick, digital, paper])];
}

/** The same, for a screen that shows any song of the setlist (the stage manager's): the view of each one. */
export function useSongViewsPreference(): {
  viewFor: (digital?: SongScore | null, paper?: string | null) => SongView;
  pick: (v: SongView, digital?: SongScore | null, paper?: string | null) => void;
} {
  const auth = useOptionalAuth();
  const uid = auth?.user?.id;
  const instrument = useMyInstrument();
  const [choice, setChoice] = React.useState<SongView | null>(readChoice);
  const [digitalChoice, setDigitalChoice] = React.useState(readDigital);
  const [opensOnScore, setOpensOnScore] = React.useState(readOpensOnScore);
  const [paperPicked, setPaperPicked] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    const l = () => {
      setChoice(readChoice());
      setDigitalChoice(readDigital());
      setOpensOnScore(readOpensOnScore());
    };
    listeners.add(l);
    window.addEventListener(SONG_PREFS, l);
    return () => {
      window.removeEventListener(SONG_PREFS, l);
      listeners.delete(l);
    };
  }, []);
  const pick = React.useCallback((v: SongView, digital?: SongScore | null, paper?: string | null) => {
    if (digital) {
      try {
        localStorage.setItem(DIGITAL_KEY, v === 'score' ? 'score' : 'text');
      } catch {
        /* per-device preference */
      }
      setDigitalChoice(v === 'score' ? 'score' : 'text');
      if (v === 'score') {
        listeners.forEach((l) => l());
        songPrefsChanged();
        return;
      }
    }
    if (paper !== undefined && !digital) {
      // Picked where there are no pages, it says nothing about the songs that have them.
      if (paper) setPaperPicked(v === 'score');
      if (v === 'score') return;
    }
    // The score belongs to the one song that has it: not kept as the view for every other song (review M9).
    if (v === 'score') {
      setChoice(v);
      return;
    }
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* per-device preference */
    }
    setChoice(v);
    listeners.forEach((l) => l());
    songPrefsChanged();
  }, []);
  // With the new song page, Live and the reader start where the page does (opening.ts).
  const byPage = useSongPageV2();
  const viewFor = (digital?: SongScore | null, paper?: string | null): SongView => {
    const own = digital && (digitalChoice ? digitalChoice === 'score' : !!uid && !!digital.players[uid]);
    const onPaper = !!paper && (paperPicked ?? (byPage && opensOnScore));
    return own || onPaper ? 'score' : choice ?? (byPage ? roleSongView(instrument) : defaultSongView(instrument));
  };
  return { viewFor, pick };
}

/**
 * The views' names (11-20). "Chords" alone read as "the chords only" to the
 * band, but it was the lyrics with their chords: that view is now "Lyrics &
 * chords", and the chords-only view (the iReal chart bar by bar, or each
 * section's progression in boxes) is the "Chord chart". The stored keys
 * (`chords`, `structure`) stay, so everyone's pick carries over.
 */
export const songViewLabel = (v: SongView, t: (k: string) => string) =>
  v === 'lyrics' ? t('Lyrics') : v === 'chords' ? t('Lyrics & chords') : v === 'score' ? t('Score') : t('Chord chart');

/** Lyrics · Lyrics & chords · Chord chart: one tap switches (only the views this song has). */
export const SongViewTabs: React.FC<{
  song: SongContent;
  view: SongView;
  onChange: (v: SongView) => void;
  className?: string;
  /** Stage only (always dark): classes of the selected and the other tabs. Elsewhere: the app's own tabs. */
  on?: string;
  off?: string;
  /** One row whatever the text's size: pushed aside, never stacked. */
  oneRow?: boolean;
}> = ({ song, view, onChange, className, on, off, oneRow }) => {
  const t = useT();
  const views = availableViews(song);
  if (views.length < 2) return null;
  const nameOf = (v: SongView) => (v === 'score' && song.digital ? t('Score', { context: 'music' }) : songViewLabel(v, t));
  if (!on) return <SegmentedTabs variant={oneRow ? 'chips' : 'fit'} label={t('Song view')} value={view} onChange={onChange} className={cn(oneRow && 'min-w-0 mx-0 px-0', className)} tabs={views.map((v) => ({ value: v, label: nameOf(v) }))} />;
  return (
    <div role="tablist" aria-label={t('Song view')} className={cn('flex items-center gap-1', className)}>
      {views.map((v) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={view === v}
          onClick={() => onChange(v)}
          className={cn('min-h-9 px-3 rounded-full bw-label-sm transition-colors whitespace-nowrap', view === v ? on : off)}
        >
          {nameOf(v)}
        </button>
      ))}
    </div>
  );
};

/**
 * Structure from the lyrics when there's no chart: each section with its
 * chord progression, as boxes.
 */
const LyricsStructure: React.FC<{ lyrics: string; size: number; muted: string; line: string; className?: string; page?: boolean }> = ({
  lyrics,
  size,
  muted,
  line,
  className,
  page,
}) => {
  const t = useT();
  const { semitones, flats } = useTranspose();
  const tapOn = useChordTap(true);
  const sections = React.useMemo(() => sectionProgressions(lyrics), [lyrics]);
  // "Drums out" is written for who reads this page.
  const own = useBandSigns();
  const signs = React.useMemo(() => signsOnBoxes(own, lyrics), [own, lyrics]);
  const px = Math.max(12, Math.round(size * 0.44));
  const sign = (text: string, room?: string) => (
    <span data-cue className={cn(SIGN, 'shrink-0 whitespace-nowrap truncate')} style={{ fontSize: px, lineHeight: `${Math.round(px * 1.25)}px`, maxWidth: room }}>
      {signText(text, t)}
    </span>
  );
  /** Up to the next sign, or the end of the row. */
  const roomOf = (boxes: Record<number, string>, j: number) => {
    let n = 1;
    while ((j + n) % 4 && !boxes[j + n]) n++;
    return `calc(${n * 100}% - 4px)`;
  };
  return (
    <div className={cn('relative', className ?? 'w-full flex flex-col gap-6 pt-4')} style={{ fontSize: size, lineHeight: 1.2 }}>
      {sections.map((s, i) => (
        <section key={i} data-structure-section={s.index} className="flex flex-col gap-2">
          {s.name && (
            <div className="flex items-center gap-2 min-w-0">
              <h3 className={cn('bw-label-md uppercase', muted)}><NoteText text={sectionLabel(s.name, t)} /></h3>
              {signs[s.index]?.head && sign(signs[s.index].head!)}
            </div>
          )}
          {s.chords.length > 0 ? (
            <div className="grid grid-cols-4 gap-y-[0.5em]">
              {s.chords.map((c, j) => (
                // Chord-level follow (chordSync.ts): box j of the section (ChordEvent.box "section:box").
                // The new song page's boxes are measured, to fit the screen (useFit).
                <span key={j} className="min-w-0 flex flex-col justify-end items-start gap-1 font-semibold whitespace-nowrap">
                  {signs[s.index]?.boxes[j] && sign(signs[s.index].boxes[j], roomOf(signs[s.index].boxes, j))}
                  <span data-chord={j} data-cell={page ? `${s.index}:${j}` : undefined} className={cn('self-stretch border-l px-[0.4em] min-h-[1.6em] flex items-center', line)}>
                    <span {...tapOn(transposeChord(c, semitones, flats), true)}>
                      <ChordToken token={transposeChord(c, semitones, flats)} />
                    </span>
                  </span>
                </span>
              ))}
            </div>
          ) : (
            <p className={cn('bw-body-sm', muted)}>{t('No chords in this section.')}</p>
          )}
        </section>
      ))}
      {page && <SongOverLayer lyrics="" view="chart" size={size} />}
    </div>
  );
};

/**
 * Where SongBody draws the chords to play for this view: the chart's bars,
 * the lyrics' chords (or the structure boxes made from them), or none
 * (lyrics only). Live v2's NOW box reads the same place, so the two agree.
 */
export function bodyChordSource(song: SongContent, view: SongView): 'chart' | 'lyric' | null {
  const shown = resolveView(view, song);
  if (!shown) return null;
  // The score has the chart's own bars: the chords to play are the chart's.
  if (shown === 'score') return song.digital && song.chart ? 'chart' : null;
  if (shown === 'structure') return song.chart ? 'chart' : 'lyric';
  if (shown === 'chords') return !/\[[A-G]/.test(song.lyrics || '') && song.chart ? 'chart' : 'lyric';
  return null;
}

/** A song in the chosen view (or the nearest one it has), with what the band wrote on it (unless "Band marks" is off). */
export const SongBody: React.FC<SongBodyProps> = (p) => {
  useReadNow(p.songId);
  const v2 = useSongPageV2();
  const on = useBandMarks();
  const { lyrics, marks } = p.song;
  const chart = p.song.chart && wholeChart(p.song.chart);
  const bare = React.useMemo(() => (v2 && !on && chart ? withoutSigns(chart) : chart), [v2, on, chart]);
  const signs = React.useMemo(() => (v2 && on ? signsNow(marks, lyrics).signs : []), [v2, on, marks, lyrics]);
  const tints = React.useMemo(() => (v2 && on ? tintsNow(marks, lyrics).tints : []), [v2, on, marks, lyrics]);
  const inks = v2 && on ? marks?.inks : undefined;
  const band = React.useMemo(() => (v2 && (bare || signs.length || tints.length || inks) ? { chart: on || !bare ? bare : withoutHolds(bare), signs, tints, inks } : null), [v2, on, bare, signs, tints, inks]);
  const song = React.useMemo(() => (bare === p.song.chart ? p.song : { ...p.song, chart: bare }), [bare, p.song]);
  return (
    <StyleNamesProvider value={v2 ? marks?.names : null}>
      <SongOverScope band={band}>
        <BandPencil songId={v2 ? p.songId : null}>
          <SongBodyDrawn {...p} song={song} drawn={v2} />
        </BandPencil>
      </SongOverScope>
    </StyleNamesProvider>
  );
};

interface SongBodyProps {
  song: SongContent;
  view: SongView;
  size: number;
  muted?: string;
  line?: string;
  className?: string;
  chartClassName?: string;
  /** The words' own legend, the voices of the song (off on the floor wedge, read at a glance). */
  showLegend?: boolean;
  /** The song (the score's copy kept on this device, offline). */
  songId?: string | null;
  title?: string;
  /** The new song page: its chart drawing (ChordChartPage). */
  page?: boolean;
  /** The way to "Who sings what" on a song where nobody is marked yet (admins). */
  assign?: boolean;
}
/** `drawn`: the chart as the song page draws it (Live and Practice too): one grid for a song, wherever it is read. */
const SongBodyDrawn: React.FC<SongBodyProps & { drawn: boolean }> = ({ drawn, song, view, size, muted = 'text-muted-foreground', line = 'border-border', className, chartClassName, showLegend = true, songId, title, page, assign }) => {
  const t = useT();
  const shown = resolveView(view, song);
  const signs = useRepeatSigns();
  // Without repeat signs: every bar, in the order it is played, each with the name of the bar it is written in.
  const full = React.useMemo(() => (!signs && song.chart && hasRoad(song.chart) ? writtenOut(song.chart) : null), [signs, song.chart]);
  if (!shown) return <p className={cn('bw-body-lg', muted)}>{t('No lyrics or chart yet')}</p>;
  if (shown === 'score' && song.digital)
    return (
      <>
        <PinchSize size={size} late />
        <ScorePane song={{ ...song, digital: song.digital }} size={size} muted={muted} songId={songId} title={title} />
      </>
    );
  // The score uploaded to the song (case 46): the file itself.
  if (shown === 'score' && song.score) return <ScoreView score={song.score} songId={songId} title={title} song={song} className={page ? undefined : 'pt-1'} />;
  if (shown === 'structure') {
    return song.chart ? (
      <ChartZoom chart={song.chart}>
        <ChordChartView page={page || drawn} chart={full?.chart ?? song.chart} cells={full?.cells} size={size} muted={muted} line={line} className={chartClassName} showSummary={!page} />
      </ChartZoom>
    ) : (
      <>
        <PinchSize size={size} />
        <LyricsStructure lyrics={song.lyrics || ''} size={size} muted={muted} line={line} className={className} page={page || drawn} />
      </>
    );
  }
  if (shown === 'chords' && !/\[[A-G]/.test(song.lyrics || '') && song.chart) {
    // No chords in the lyrics: the chart is what there is to play.
    return (
      <ChartZoom chart={song.chart}>
        <ChordChartView page={drawn} chart={full?.chart ?? song.chart} cells={full?.cells} size={size} muted={muted} line={line} className={chartClassName} />
      </ChartZoom>
    );
  }
  return (
    <>
      <PinchSize size={size} />
      <LyricsText lyrics={song.lyrics} size={size} muted={muted} className={className} hideChords={shown === 'lyrics'} showLegend={showLegend} assign={assign} whole={page} />
    </>
  );
};
