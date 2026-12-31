import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronDown, Loader2, Minus, Music2, Plus, WifiOff, X } from '@/app/components/icons';
import { IconButton } from '@/app/components/bw/Screen';
import { PillButton } from '@/app/components/bw/Form';
import { LineNotes, MyNotesBar, PersonalLayerScope, PickableLine, useLineRefs } from '@/app/components/songs/PersonalLayer';
import { FromRehearsalStrip } from '@/app/components/songs/FromRehearsalStrip';
import { useCloseOnNavigate } from '@/app/nav/useNav';
import { useReadSize } from '@/lib/songPage/pageLook';
import { useSongScore } from '@/lib/score/store';
import { bandScore } from '@/lib/score/stage';
import { useSongNow } from '@/lib/score/useSongNow';
import { chordRow, closeLyrics, openLyrics, parseInline, parseLyrics, splitChords, useLyricsDoc, type ChordRowPart } from '@/lib/lyrics';
import { repeatedSections } from '@/lib/songPage/repeats';
import { useOptionalBand } from '@/lib/BandContext';
import { useOptionalAuth } from '@/lib/AuthContext';
import { openChordEditor, SONG_SAVED } from '@/app/components/songs/ChordEditor';
import { asSongChart, wholeChart, songKeyOf } from '@/lib/ireal';
import { ChordToken } from './MusicSymbol';
import { useChordTap } from './ChordShapes';
import { transposeChord } from '@/lib/transpose';
import { TransposeControl, TransposeProvider, useKeyInSet, useTranspose } from './Transpose';
import { playTrack, usePlayer } from '@/lib/audioPlayer';
import { PracticeEmbed, PracticeNextRow, PracticePlayerBar, PracticeQueueBar, PracticeStartBar } from './PracticePlayer';
import { practiceStep } from '@/lib/practiceSession';
import { useLeavesWithList } from '@/app/nav/useLeavesWithList';
import { useSystemBack } from '@/lib/backStack';
import { closeLyricsByHand, useMusicPage } from '@/lib/musicPlace';
import { useT } from '@/lib/i18n';
import { availableViews, hasInlineChords, normalizeLyrics, resolveView, sectionLabel } from '@/lib/songFormat';
import { SongBody, SongViewTabs, songViewLabel, useSongViewPreference } from './SongViews';
import type { SongView } from '@/lib/songFormat';
import { cn } from '@/app/components/ui/utils';
import { ErrorBoundary } from './ErrorBoundary';
import { VoiceAssignmentScope } from '@/app/components/songs/WhoSingsWhat';
import { isMyPart, lineVoice, singersOf, songVoiceParts, stripVoiceMarkers, voiceRuns, type VoicePart } from '@/lib/voiceParts';
import { SingerTag, useLineSingers, useMyVoicePart, useVoiceAssignment, useVoiceHighlight, voiceClass, VoiceLegend, type LineSinger } from './VoiceParts';
import { useFlag } from '@/lib/appFlags';
import { useSongPageV2 } from '@/lib/songPageV2';
import { AsTheBand, useBandMarks } from '@/lib/songPage/prefs';
import { inkVar, inWords, LINE_START, type LineInks, type WordAt } from '@/lib/songPage/inks';
import { inkStyle, SongOverLayer, useBandInks } from './SongOver';
import { useKeepAwake, usePosture } from '@/lib/posture';
import { useCollapsingHeader } from '@/lib/collapsingHeader';
import { FollowArea } from '@/app/components/dashboard/StageFollow';
import { useBePlaying } from '@/lib/onStage';
import { PRACTICE_ACCENT, PracticeFollowSwitch, PracticeTempoButton, usePracticeFollow } from './PracticeFollow';
import { NoteText } from '@/app/components/ui/Accidentals';

const SIZES = [18, 21, 24, 28, 33, 40];
const SIZE_KEY = 'bw-lyrics-size';
/** Upper bound of the height the folded bar itself gives back (padding, the artist line). */
const HEADER_FOLDS = 24;

const sizeListeners = new Set<(size: number) => void>();

/** Lyrics text size (A− / A+), kept per device and shared with Stage mode. */
export function useLyricsSize() {
  const [size, setSize] = React.useState(() => {
    try {
      const v = Number(localStorage.getItem(SIZE_KEY));
      return SIZES.includes(v) ? v : 24;
    } catch {
      return 24;
    }
  });
  // Readers mounted together (Stage mode under its Laptop pose wedge) keep one size.
  React.useEffect(() => {
    sizeListeners.add(setSize);
    return () => {
      sizeListeners.delete(setSize);
    };
  }, []);
  const step = React.useCallback(
    (d: number, /** The size on screen, when it isn't the kept one (a chart that fits itself). */ from = size) => {
      const near = d > 0 ? SIZES.findIndex((s) => s > from) : SIZES.filter((s) => s < from).length - 1;
      const i = d > 0 && near < 0 ? SIZES.length - 1 : Math.max(0, near);
      sizeListeners.forEach((l) => l(SIZES[i]));
      setSize(SIZES[i]);
      try {
        localStorage.setItem(SIZE_KEY, String(SIZES[i]));
      } catch {
        /* per-device preference */
      }
    },
    [size],
  );
  return { size, step, min: size === SIZES[0], max: size === SIZES[SIZES.length - 1] };
}

const Inline: React.FC<{ text: string; inks?: LineInks; from?: WordAt }> = ({ text, inks, from = LINE_START }) => {
  let at = from;
  return (
    <>
      {parseInline(text).map((part, k) => {
        const cls = part.bold ? 'font-bold' : part.italic ? 'italic' : undefined;
        if (!inks?.words.size && !inks?.changed) return <span key={k} className={cls}>{part.text}</span>;
        const { pieces, to } = inWords(part.text, at);
        at = to;
        return (
          <span key={k} className={cls}>
            {pieces.map((p, i) => {
              const ink = inks.words.get(p.word);
              const drawn = ink ? <span key={i} data-ink={ink} className="bw-ink" style={{ ['--ink' as string]: inkVar(ink) }}>{p.text}</span> : <React.Fragment key={i}>{p.text}</React.Fragment>;
              return inks.changed?.words.has(p.word) ? <span key={i} data-changed="word">{drawn}</span> : drawn;
            })}
          </span>
        );
      })}
    </>
  );
};

/** Lyrics only: the words, chords dropped (two spaces where a chord was become one). */
const lyricWords = (text: string): string => {
  const segments = splitChords(text);
  return segments ? segments.map((s) => s.text).join('').replace(/\s{2,}/g, ' ') : text;
};

/** What another version of the song doesn't have, by line as it is drawn ("section:line"): SongDiff marks it. */
export const ChangedLines = React.createContext<Map<string, NonNullable<LineInks['changed']>> | undefined>(undefined);
const ChangedChord: React.FC<{ on?: boolean; children: React.ReactNode }> = ({ on, children }) => (on ? <span data-changed="chord">{children}</span> : <>{children}</>);

/**
 * Text with ChordPro-style chords (`[Am]words`): each chord sits above the
 * word it starts on; that word and its chord make one box (never
 * overlapping the next chord), the rest of the words wrap like text.
 */
const ChordedText: React.FC<{ text: string; hideChords?: boolean; chordBase?: number; inks?: LineInks; from?: WordAt }> = ({ text, hideChords, chordBase = 0, inks, from = LINE_START }) => {
  const segments = React.useMemo(() => splitChords(text), [text]);
  const { semitones, flats } = useTranspose();
  const tapOn = useChordTap();
  if (!segments || hideChords) return <Inline text={hideChords ? lyricWords(text) : text} inks={inks} from={from} />;
  // Chord-level follow (chordSync.ts): each chord box is "line:chord" (data-line on the line, data-chord here).
  let nth = chordBase;
  let at = from;
  /** The next words of the line, with their colors. */
  const words = (t: string) => {
    const was = at;
    if (inks) at = inWords(t, at).to;
    return <Inline text={t} inks={inks} from={was} />;
  };
  return (
    <>
      {segments.map((seg, k) => {
        if (!seg.chord) return <React.Fragment key={k}>{words(seg.text)}</React.Fragment>;
        const index = nth++;
        const ink = inks?.chords.get(index);
        const [, head, tail] = seg.text.match(/^(\S*)([\s\S]*)$/) || ['', '', seg.text];
        const chord = transposeChord(seg.chord, semitones, flats);
        const tap = tapOn(chord);
        const rest = head ? tail : tail.replace(/^ /, '');
        const first = head ? words(head) : '\u00a0';
        if (!head && tail) at = { ...at, open: false };
        return (
          <React.Fragment key={k}>
            {/* Text first in the DOM: the box's baseline is the lyric's, the chord shows above it. */}
            {/* An inline-block's baseline is its last line: the word stays on the line, the chord sits above it. */}
            <span className="inline-block align-baseline" data-chord={index} style={ink && { ['--chord-ink' as string]: inkVar(ink) }}>
              <span {...tap} className={cn('bw-chord block text-[0.62em] font-bold leading-[var(--bw-chord-line,1.3)] pr-[0.35em] whitespace-nowrap', tap.className)}><ChangedChord on={inks?.changed?.chords.has(index)}><ChordToken token={chord} /></ChangedChord></span>
              <span className="bw-chord-word block whitespace-pre">{first}</span>
            </span>
            {/* A chord on a space already holds one: no double gap. */}
            {rest && words(rest)}
          </React.Fragment>
        );
      })}
    </>
  );
};

/**
 * A line of chords only (lyrics.chordRow): one compact row of chords, no
 * word row under them and no "♪". "|" is a thin bar line, two spaces a wider
 * gap between bars, "x2" a small note at the end. Each chord keeps its
 * data-chord index and .bw-chord box, so Live v2 lights it on the beat.
 */
const ChordRow: React.FC<{ parts: ChordRowPart[]; inks?: LineInks }> = ({ parts, inks }) => {
  const { semitones, flats } = useTranspose();
  const tapOn = useChordTap();
  let nth = 0;
  return (
    <span className="flex flex-wrap items-stretch gap-x-[0.5em] gap-y-[0.25em] text-[0.62em] font-bold leading-[1.3]">
      {parts.map((p, k) => {
        if (p.kind === 'chord') {
          const index = nth++;
          const chord = transposeChord(p.chord, semitones, flats);
          const tap = tapOn(chord);
          return (
            <span key={k} data-chord={index} className="inline-flex">
              <span {...tap} className={cn('bw-chord whitespace-nowrap', tap.className)}>
                <ChangedChord on={inks?.changed?.chords.has(index)}><ChordToken token={chord} /></ChangedChord>
              </span>
            </span>
          );
        }
        if (p.kind === 'bar') return <span key={k} data-bar aria-hidden className="w-px shrink-0 bg-current opacity-50 mx-[0.15em]" />;
        if (p.kind === 'gap') return <span key={k} data-chord-gap aria-hidden className="w-[0.5em] shrink-0" />;
        return (
          <span key={k} data-chord-note className="font-medium opacity-70 whitespace-nowrap">
            {p.text}
          </span>
        );
      })}
    </span>
  );
};

/**
 * One line of lyrics, with its voice parts (§5): a line sung by one part
 * carries that part's style; words of another part inside a line carry it
 * on their own. With "My part", the parts I don't sing dim a
 * little (`mine` null: nothing dims).
 */
const LyricsLine: React.FC<{
  line: string;
  hideChords?: boolean;
  mine?: VoicePart[] | null;
  plain?: boolean;
  at?: string;
  /** Who sings it (case 54), and whether it is dimmed for not being mine (by singer, not by part). */
  who?: LineSinger | null;
  dimmed?: boolean;
  /** The colors the band gave its words and its chords. */
  inks?: LineInks;
}> = ({ line, hideChords, mine, plain, at, who, dimmed, inks }) => {
  const runs = React.useMemo(() => voiceRuns(line), [line]);
  const voice = React.useMemo(() => lineVoice(line), [line]);
  const row = React.useMemo(() => chordRow(stripVoiceMarkers(line)), [line]);
  // Lyrics only: a chords-only line disappears.
  if (hideChords && (row || !lyricWords(stripVoiceMarkers(line)).trim())) return null;
  if (row) {
    return (
      <p data-line={at} data-chord-row="" className={cn('font-medium', !plain && voice !== 'mixed' && voiceClass(voice))}>
        <ChordRow parts={row} inks={inks} />
      </p>
    );
  }
  // Voice parts switched off (app_flags voice_parts): every line reads as lead, markers never shown.
  if (plain) {
    return (
      <p data-line={at} className="font-medium break-words">
        <ChordedText text={runs.map((r) => r.text).join('')} hideChords={hideChords} inks={inks} />
      </p>
    );
  }
  const dim = (v: VoicePart) => (mine && !isMyPart(v, mine) ? true : undefined);
  if (voice !== 'mixed') {
    return (
      <p
        data-line={at}
        className={cn('font-medium break-words', voiceClass(voice))}
        data-voice={voice === 'lead' ? undefined : voice}
        data-voice-dim={dimmed !== undefined ? dimmed || undefined : dim(voice)}
      >
        {who && <SingerTag who={who} />}
        <ChordedText text={runs.map((r) => r.text).join('')} hideChords={hideChords} inks={inks} />
      </p>
    );
  }
  // The line's chords are counted across its parts (data-chord is the index in the whole line).
  const bases = runs.reduce<number[]>((acc, r, k) => (acc.push(k ? acc[k - 1] + (splitChords(runs[k - 1].text)?.filter((x) => x.chord).length ?? 0) : 0), acc), []);
  // And its words, for their colors.
  const froms = runs.reduce<WordAt[]>((acc, _, k) => (acc.push(k && inks ? inWords(lyricWords(runs[k - 1].text), acc[k - 1]).to : LINE_START), acc), []);
  return (
    <p data-line={at} className="font-medium break-words">
      {who && <SingerTag who={who} />}
      {runs.map((r, k) => (
        <span key={k} className={voiceClass(r.voice)} data-voice={r.voice === 'lead' ? undefined : r.voice} data-voice-dim={dim(r.voice)}>
          <ChordedText text={r.text} hideChords={hideChords} chordBase={bases[k]} inks={inks} from={froms[k]} />
        </span>
      ))}
    </p>
  );
};

/** A line with who sings it worked out (case 54). */
const SungLine: React.FC<
  Omit<React.ComponentProps<typeof LyricsLine>, 'who' | 'dimmed'> & {
    whoOf: ((line: string) => LineSinger | null) | null;
    dimmedOf: (w: LineSinger | null | undefined) => boolean | undefined;
  }
> = ({ whoOf, dimmedOf, ...p }) => {
  const who = whoOf?.(p.line) ?? null;
  return <LyricsLine {...p} who={who} dimmed={dimmedOf(who)} />;
};

/**
 * Lyrics as sections of lines (Markdown / JSON, see src/lib/lyrics.ts).
 * `muted` is the class for section names and the empty message.
 */
/** `whole`: every line is a whole number of pixels tall, so the words under a chord and those beside them are drawn on one baseline. */
type LyricsTextProps = { whole?: boolean; lyrics?: string | null; size: number; muted?: string; className?: string; hideChords?: boolean; showLegend?: boolean; /** The way to "Who sings what" on a song where nobody is marked yet (admins). */ assign?: boolean };

export const LyricsText: React.FC<LyricsTextProps> = (props) => {
  const tr = useT();
  // Lyrics that can't be drawn show a line instead of taking the screen down.
  return (
    <ErrorBoundary
      resetKey={props.lyrics}
      fallback={<p className={`bw-body-lg ${props.muted ?? 'text-muted-foreground'}`}>{tr('These lyrics can’t be shown. Check their format in Edit song.')}</p>}
    >
      <LyricsSections {...props} />
    </ErrorBoundary>
  );
};

const LyricsSections: React.FC<LyricsTextProps> = ({
  lyrics,
  size,
  muted = 'text-muted-foreground',
  className,
  hideChords,
  showLegend = true,
  assign = true,
  whole,
}) => {
  const tr = useT();
  // Shown in the band's format (section names, chords on their words), whatever was saved.
  const sections = React.useMemo(() => parseLyrics(normalizeLyrics(lyrics)), [lyrics]);
  const repeats = React.useMemo(() => repeatedSections(sections), [sections]);
  // My notes (109): under their lines, and lines to tap while adding one.
  const refs = useLineRefs(lyrics);
  // Voice parts (§5): a legend when the song uses them; my part bright, the others dimmed.
  // Off with the kill switch (docs/flags.md): plain lines, no legend.
  const voicesFlag = useFlag('voice_parts');
  // "Band marks" off (My setup): the words alone.
  const bandMarks = useBandMarks();
  const pageV2 = useSongPageV2();
  const voicesOn = voicesFlag && (bandMarks || !pageV2);
  const parts = React.useMemo(() => (voicesOn ? songVoiceParts(normalizeLyrics(lyrics)) : []), [lyrics, voicesOn]);
  const myPart = useMyVoicePart();
  // The editor's preview: nobody's own part.
  const forAll = React.useContext(AsTheBand);
  const [kept, setHighlight] = useVoiceHighlight();
  const highlight = kept && !forAll;
  // Who sings each line (case 54): their color and name, once the song says who sings what.
  const singerOf = useLineSingers();
  const whoOf = voicesOn && singerOf ? singerOf : null;
  const uid = useOptionalAuth()?.user?.id;
  const voiceAssignment = useVoiceAssignment();
  const singers = singersOf(voiceAssignment?.parts);
  const amSinger = !!uid && singers.some((s) => s.id === uid);
  // Everyone / My part shows for anyone who sings here (a voice of their own counts).
  const legendMine = myPart ?? (whoOf && amSinger ? [] : null);
  const mine = parts.length > 0 && highlight ? myPart : null;
  const byName = !!whoOf && highlight && !!legendMine;
  const dimmedOf = (w: LineSinger | null | undefined) => (byName && w ? !(w.everyone || (!!uid && w.ids.includes(uid))) : undefined);
  // The legend stands above the words only when it says something about them (marks or singers).
  const legendOnTop = !forAll && (parts.length > 0 || (showLegend && !!whoOf));
  // An admin still reaches "Who sings what" on a song with neither (review H3), under the words:
  // above them it pushed the lines under the pinned buttons of a short screen. Not in Live.
  const colors = useBandInks(lyrics ?? '');
  const changed = React.useContext(ChangedLines);
  const inksOf = (at: string): LineInks | undefined => {
    const [inks, marked] = [colors.lines?.get(at), changed?.get(at)];
    return marked ? { words: inks?.words ?? new Map(), chords: inks?.chords ?? new Map(), changed: marked } : inks;
  };
  const assignBelow = assign && !legendOnTop && showLegend && !!voiceAssignment?.onAssign && !voiceAssignment.live;
  return (
    <div data-inked={colors.any || undefined} className={className ?? 'max-w-3xl mx-auto w-full flex flex-col gap-8 pt-4'} style={whole ? { ...inkStyle(colors.inks), position: 'relative', fontSize: size, lineHeight: `${Math.round(size * 1.45)}px`, ['--bw-chord-line' as string]: `${Math.round(size * 0.62 * 1.3)}px` } : { ...inkStyle(colors.inks), position: 'relative', fontSize: size, lineHeight: 1.45 }}>
      {legendOnTop && (!whole || !!legendMine || voiceAssignment?.forGig) && <VoiceLegend only={whole ? 'switch' : undefined} parts={parts} mine={legendMine} highlight={highlight} onHighlight={setHighlight} muted={muted} />}
      {sections.length === 0 ? (
        <p className={`bw-body-lg ${muted}`}>{tr('No lyrics for this song yet.')}</p>
      ) : (
        sections.map((s, i) => (
          // data-lyric-section / LyricsLine's data-line: Follow the tempo (StageFollow) lights the line being sung.
          <section key={i} data-lyric-section={i} className="flex flex-col gap-1">
            {s.name && <h3 className={`bw-label-md ${muted} uppercase mb-1`}><NoteText text={sectionLabel(s.name, tr)} /></h3>}
            {/* The name alone, written again: what to sing there. */}
            {repeats[i] != null && (
              <p data-repeats className={`${muted} [overflow-wrap:anywhere]`}>{repeats[i] ? tr('Again: {words} …', { words: repeats[i]!.replace(/[\s,;:.…]+$/, '') }) : tr('The same again')}</p>
            )}
            {s.lines.map((line, j) =>
              line.trim() ? (
                refs?.get(`${i}:${j}`) ? (
                  <React.Fragment key={j}>
                    <PickableLine refLine={refs.get(`${i}:${j}`)!} sectionName={s.name}>
                      <SungLine line={line} hideChords={hideChords} mine={mine} plain={!voicesOn} at={`${i}:${j}`} whoOf={whoOf} dimmedOf={dimmedOf} inks={inksOf(`${i}:${j}`)} />
                    </PickableLine>
                    <LineNotes id={`${i}:${j}`} line={line} />
                  </React.Fragment>
                ) : (
                  <SungLine key={j} line={line} hideChords={hideChords} mine={mine} plain={!voicesOn} at={`${i}:${j}`} whoOf={whoOf} dimmedOf={dimmedOf} inks={inksOf(`${i}:${j}`)} />
                )
              ) : (
                <span key={j} className="block h-[0.8em]" aria-hidden />
              )
            )}
          </section>
        ))
      )}
      {/* The song page: who sings what comes after the words, the first line is the first thing. */}
      {whole && legendOnTop && (parts.length > 0 || !!voiceAssignment?.onAssign) && <VoiceLegend only="names" parts={parts} mine={legendMine} highlight={highlight} onHighlight={setHighlight} muted={muted} />}
      {assignBelow && <VoiceLegend parts={[]} mine={null} highlight={highlight} onHighlight={setHighlight} muted={muted} />}
      <SongOverLayer lyrics={lyrics ?? ''} view="words" size={size} muted={muted} />
    </div>
  );
};

/**
 * Full-screen lyrics reader (stage-friendly: big text, A−/A+ sizes kept
 * between songs). Mounted once (AuthenticatedApp); opened with openLyrics().
 * When the song is playing in the mini player, play/pause sits in the header.
 * Songs with a chord chart (songs.chord_chart) can switch to it.
 */
export const LyricsViewer: React.FC = () => {
  const doc = useLyricsDoc();
  // Reading or practising: the screen stays on (partner, 12-11).
  useKeepAwake(!!doc);
  const player = usePlayer();
  const tr = useT();
  const { size, step, min, max } = useLyricsSize();
  useSystemBack(!!doc, () => {
    closeLyricsByHand();
    return true;
  });
  // A notification or a menu item opens its page in front, never behind the reader.
  useCloseOnNavigate(!!doc, closeLyrics);
  useLeavesWithList(!!doc, closeLyrics, { back: () => doc && openLyrics(doc) });
  // Opened with no page that plays under it (from Home), the song is the reader's own.
  useMusicPage(doc?.songId ? `reader:${doc.songId}` : null);

  const isThisTrack = !!doc?.songId && player.track?.id === doc.songId;
  // Admins fix the chords from the reader (the band song, the same for everyone).
  const band = useOptionalBand();
  const canEditChords = !!band?.isAdmin && !!doc?.songId && !!doc.lyrics?.trim();
  const hasChart = !!doc?.chart;
  // The person's view (instrument or last pick); a menu item can open another one.
  const fileScore = useSongScore(doc?.bandId ?? band?.selectedBand?.id, doc?.songId);
  React.useEffect(() => {
    const onSaved = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; lyrics?: string }>).detail;
      // A save of something else brings no words: the ones shown stay.
      // With a digital score everything comes at once (useSongNow): key, chart, words and notes move together.
      if (d && !fileScore && doc?.songId === d.id && typeof d.lyrics === 'string') openLyrics({ ...doc, lyrics: d.lyrics });
    };
    window.addEventListener(SONG_SAVED, onSaved);
    return () => window.removeEventListener(SONG_SAVED, onSaved);
  }, [doc, fileScore]);
  const songNow = useSongNow(doc, !!fileScore, doc?.bandId ?? band?.selectedBand?.id);
  // Not until the song it is measured against is here: never from fewer facts than the song's page has.
  const digital = songNow ? bandScore(fileScore, songNow) : undefined;
  const [preferred, setPreferred] = useSongViewPreference(digital, doc?.score ?? null);
  const [opened, setOpened] = React.useState<SongView | null>(null);
  React.useEffect(() => {
    setOpened(doc?.view ?? null);
    // The song read again keeps the view on screen: only another opening asks for one.
  }, [doc?.songId, doc?.view, doc?.queue?.index]); // eslint-disable-line react-hooks/exhaustive-deps
  const song = React.useMemo(() => ({ lyrics: normalizeLyrics(doc?.lyrics), chart: doc?.chart && wholeChart(doc.chart), marks: doc?.marks, score: doc?.score ?? null, digital }), [doc, digital]);
  const view = resolveView(opened ?? preferred, song) ?? 'lyrics';
  // The letters, or a PDF's pages.
  const read = useReadSize(song, view, { min, max, step });
  const pick = (v: SongView) => {
    setOpened(null);
    setPreferred(v);
  };
  const showChords = view !== 'lyrics' && (hasChart || hasInlineChords(doc?.lyrics));
  const kind = songViewLabel(view, tr);
  // Transpose on this device: only when there are chords to move.
  // In a setlist with its own key for the song: that one first, then mine.
  const ownKey = songKeyOf(doc?.songKey, asSongChart(doc?.chart));
  const { semitones, songKey, key: keyHere, mine: myShift, setMine: setMyShift } = useKeyInSet(doc?.songId, doc?.setKey || ownKey, ownKey);
  const hasChords = hasChart || /\[[A-G][^\]\s]{0,15}\]/.test(doc?.lyrics || '');
  // My notes and files on this band song (109), only for its band's members.
  const bandId = doc?.bandId ?? band?.selectedBand?.id ?? null;
  const mine = React.useMemo(
    () => (doc?.songId && bandId ? { id: doc.songId, band_id: bandId, title: doc.title, lyrics: song.lyrics } : null),
    [doc?.songId, doc?.title, bandId, song.lyrics],
  );
  // On stage the words need the room (12-02 #4): scrolling down folds the
  // controls to one line, scrolling up or a tap on the bar brings them back.
  // Not in Laptop pose: there the controls are on the Deck, the words fill the Display.
  const bodyRef = React.useRef<HTMLDivElement | null>(null);
  const tabletop = usePosture().posture === 'tabletop';
  // Practice: the line and the chord follow the recording, or the song's BPM (PracticeFollow.tsx).
  // A setlist practiced in order (case 52): where I am, the songs either side, the next one by itself.
  const queue = doc?.queue ?? null;
  const practice = usePracticeFollow(doc, song.lyrics, { form: digital?.form?.chart, big: tabletop, onEnded: queue ? () => practiceStep(1, { auto: true }) : undefined });
  useBePlaying(!!doc && (practice.running || (isThisTrack && player.status === 'playing')));
  const queueControls = queue
    ? {
        onPrevious: queue.index > 0 ? () => practiceStep(-1) : undefined,
        onNext: queue.index < queue.total - 1 ? () => practiceStep(1) : undefined,
      }
    : null;
  // The next song came on by itself: its recording plays (practiceSession), or its run at the BPM starts here.
  const autoStart = !!doc?.autoStart;
  const startRun = practice.start;
  const offersTempo = practice.mode === 'tempo';
  const autoStarted = React.useRef<string | null>(null);
  const autoKey = `${doc?.songId ?? ''}:${doc?.queue?.index ?? ''}`;
  React.useEffect(() => {
    // Another song since: gone back to, it starts again.
    if (autoStarted.current !== autoKey) autoStarted.current = null;
    // Once per song that came on by itself: Stop, or the tempo being offered again, doesn't restart it.
    if (autoStart && offersTempo && autoStarted.current !== autoKey) {
      autoStarted.current = autoKey;
      startRun();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, autoStart, offersTempo]);
  // The follow scrolls the song, and a scroll down folds the controls: opened by hand while it
  // follows, they stay open until the reader scrolls the song by hand (a short landscape
  // screen folded them again on the next line, before the views or the switch could be reached).
  const [heldOpen, setHeldOpen] = React.useState(false);
  React.useEffect(() => setHeldOpen(false), [doc?.songId]);
  const following = practice.follow.active;
  const moreRef = React.useRef<HTMLDivElement | null>(null);
  const [collapsed, setCollapsed] = useCollapsingHeader(
    bodyRef,
    !!doc && !tabletop && !(heldOpen && following),
    `${doc?.songId ?? doc?.title}:${view}`,
    // The views row and My notes, plus what the bar itself loses folded
    // (padding, the artist line): with the rows alone a song ~100 px longer
    // than the screen folded, then had nothing left to scroll (12-03).
    () => (moreRef.current?.offsetHeight ?? 0) + HEADER_FOLDS,
  );
  const showControls = () => {
    setCollapsed(false);
    if (following) setHeldOpen(true);
  };
  const hasMore = availableViews(song).length > 1 || hasChords || !!mine || practice.showSwitch;
  // Counting in (case 48): the first line to sing is already lit, so the eye is there on 1.
  // Counting in again after a pause, the line it comes back on is lit instead.
  const counting = practice.counting && !practice.resuming;
  React.useEffect(() => {
    const root = bodyRef.current;
    if (!counting || !root) return;
    const first = Array.from(root.querySelectorAll('[data-line]')).find((el) => !el.hasAttribute('data-chord-row') && el.textContent?.trim());
    first?.setAttribute('data-practice-first', '');
    return () => first?.removeAttribute('data-practice-first');
  }, [counting, view]);

  return (
    <AnimatePresence>
      {doc && (
        <motion.div
          key="lyrics"
          role="dialog"
          aria-modal="true"
          aria-label={`${kind} · ${doc.title}`}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 24 }}
          transition={{ type: 'spring', damping: 32, stiffness: 340 }}
          className="bw-pane-detail bw-fold-reader fixed inset-0 z-[150] bg-background text-foreground flex flex-col"
        >
          <PersonalLayerScope song={mine}>
            {/* Laptop pose: these controls move to the Deck and the song fills
                the Display (index.css .bw-fold-reader); elsewhere the wrapper
                adds no box. */}
            <div className="bw-reader-controls contents">
              <div
                className={cn('bw-reader-head shrink-0 px-4 flex items-center gap-3 bw-status-clear transition-[padding] duration-200', collapsed ? 'pb-1.5' : 'pb-3')}
                style={{ paddingTop: collapsed ? 'calc(var(--safe-top) + 4px)' : 'calc(var(--safe-top) + 8px)' }}
                data-testid="reader-header"
                data-collapsed={collapsed ? '' : undefined}
              >
                {/* Folded: the title is the way back to every control. */}
                <button
                  type="button"
                  className="bw-reader-title flex-1 min-w-0 flex flex-col text-left cursor-default disabled:cursor-default"
                  onClick={() => collapsed && showControls()}
                  disabled={!collapsed}
                  aria-label={collapsed ? tr('Show controls · {title}', { title: doc.title }) : undefined}
                  tabIndex={collapsed ? 0 : -1}
                >
                  {!collapsed && (
                    <span className="bw-label-sm text-muted-foreground truncate">
                      {queue
                        ? queue.spare ? `${tr('Spares')} · ${queue.name}` : tr('{n} of {total} · {name}', { n: queue.index + 1, total: queue.total, name: queue.name })
                        : doc.artist
                          ? `${kind} · ${doc.artist}`
                          : kind}
                    </span>
                  )}
                  <span className={cn('truncate', collapsed ? 'bw-h3 normal-case' : 'bw-h2')}>{doc.title}</span>
                </button>
                <PracticeTempoButton practice={practice} />
                {canEditChords && !collapsed && (
                  <IconButton label={tr('Edit chords')} size="sm" icon={<Music2 />} onClick={() => openChordEditor(doc.songId!, bandId)} />
                )}
                <IconButton label={read.paper ? tr('Smaller page') : tr('Smaller text')} size="sm" icon={<Minus />} onClick={() => read.step(-1)} disabled={read.min} />
                <IconButton label={read.paper ? tr('Bigger page') : tr('Bigger text')} size="sm" icon={<Plus />} onClick={() => read.step(1)} disabled={read.max} />
                {collapsed && hasMore && (
                  <IconButton label={tr('Show controls')} size="sm" icon={<ChevronDown />} onClick={showControls} />
                )}
                <IconButton label={showChords ? tr('Close') : tr('Close lyrics')} size="sm" icon={<X />} onClick={closeLyricsByHand} />
              </div>
              {/* Views, key and My notes fold away while reading (grid rows animate the height). */}
              <div
                className={cn('bw-reader-more shrink-0 grid transition-[grid-template-rows] duration-200 ease-out', collapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]')}
                data-testid="reader-more"
                ref={moreRef}
                aria-hidden={collapsed || undefined}
                // React 18 sets `inert` only as a string attribute.
                {...((collapsed ? { inert: '' } : {}) as React.HTMLAttributes<HTMLDivElement>)}
              >
                <div className="min-h-0 overflow-hidden flex flex-col">
                  {(availableViews(song).length > 1 || hasChords || practice.showSwitch) && (
                    <div className="shrink-0 px-4 pb-2 flex flex-wrap items-center justify-between gap-2">
                      <SongViewTabs song={song} view={view} onChange={pick} />
                      <PracticeFollowSwitch practice={practice} canEditSong={!!band?.isAdmin} />
                      {hasChords && showChords && <TransposeControl semitones={myShift} onChange={setMyShift} songKey={keyHere} own={ownKey} />}
                    </div>
                  )}
                  {mine && <MyNotesBar className="shrink-0 px-4 pb-2" />}
                </div>
              </div>
              {/* The count-in (case 48): a strip at the top, the song readable under it. */}
              {practice.strip}
              {/* No recording of its own: its YouTube video or Spotify player stays in view (cases 49, 50). */}
              {!doc.practice?.audio && <PracticeEmbed video={doc.video} spotify={doc.spotify} title={doc.title} folded={collapsed} />}
            </div>
            <div
              ref={bodyRef}
              className="bw-reader-body flex-1 min-h-0 overflow-y-auto px-4 pb-16"
              onTouchMove={heldOpen ? () => setHeldOpen(false) : undefined}
              onWheel={heldOpen ? () => setHeldOpen(false) : undefined}
            >
              {/* Opened from To practice (case 57): the copy on this phone says so; reading says so; a song
                  that couldn't be opened says why, with Try again (the reader never closes by itself). */}
              {doc.offline && (
                <p className="mb-3 inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 bw-label-sm text-muted-foreground" data-testid="offline-copy">
                  <WifiOff className="w-4 h-4" aria-hidden />
                  {tr('Offline copy')}
                </p>
              )}
              {doc.loading && (
                <p role="status" className="py-8 flex items-center gap-2 bw-body-md text-muted-foreground">
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden />
                  {tr('Loading…')}
                </p>
              )}
              {doc.failed && (
                <div role="alert" className="py-6 flex flex-col items-start gap-3">
                  <p className="bw-body-md">{doc.failed}</p>
                  {doc.retry && (
                    <PillButton size="sm" variant="outline" onClick={doc.retry}>
                      {tr('Try again')}
                    </PillButton>
                  )}
                </div>
              )}
              {/* Opening or failed: no "No lyrics", no song under the message (review H2). */}
              {!doc.loading && !doc.failed && (
                <>
                  {/* Open rehearsal notes on this song (A3), for the whole band; My notes (109) stay private. */}
                  {doc.songId && bandId && (
                    <FromRehearsalStrip songId={doc.songId} bandId={bandId} title={doc.title} lyrics={doc.lyrics} />
                  )}
                  {/* The band's notes on the song (songs.notes): what admins wrote or accepted from a suggestion. */}
                  {doc.notes?.trim() && (
                    <details className="mb-4 rounded-[20px] bg-card text-card-foreground px-4 py-3">
                      <summary className="bw-label-sm text-muted-foreground cursor-pointer select-none">{tr('Band notes')}</summary>
                      <p className="pt-2 bw-body-md whitespace-pre-wrap [overflow-wrap:anywhere]">{doc.notes.trim()}</p>
                    </details>
                  )}
                  <TransposeProvider semitones={semitones} songKey={songKey}>
                    <VoiceAssignmentScope songId={doc.songId} songTitle={doc.title} lyrics={song.lyrics}>
                      {/* Practice: the line, the bar and the chord being played light up and stay in view (Stage's FollowArea). */}
                      <FollowArea follow={practice.follow} accent={PRACTICE_ACCENT}>
                        <SongBody song={song} view={view} size={size} songId={doc.songId} title={doc.title} />
                      </FollowArea>
                    </VoiceAssignmentScope>
                  </TransposeProvider>
                </>
              )}
            </div>
          </PersonalLayerScope>
          {/* The recording's player, in the reader (case 47): Stop goes back to 0:00, X closes it. */}
          {isThisTrack ? (
            <PracticePlayerBar player={player} queue={queueControls}>
              {queue && <PracticeNextRow next={queue.next} />}
            </PracticePlayerBar>
          ) : queueControls ? (
            <PracticeQueueBar queue={queueControls}>
              <PracticeNextRow next={queue?.next} />
            </PracticeQueueBar>
          ) : (
            // Opened to practice with its recording not playing yet (To practice, case 57).
            doc.practice?.audio &&
            doc.songId && (
              <PracticeStartBar
                bpm={doc.practice.bpm}
                onStart={() => void playTrack({ id: doc.songId!, title: doc.title, artist: doc.artist ?? undefined, lyrics: doc.lyrics, bandId, ...doc.played }, doc.practice!.audio!)}
              />
            )
          )}
          {practice.layers}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
