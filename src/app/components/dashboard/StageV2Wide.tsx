/**
 * Live v2 on wide screens (plan part D, owner 28 Nov: "A con la colonna di
 * B sugli schermi grandi"). liveLayout() picks the layout; these draw it:
 *
 * - StageV2Rail      B's side rail (iPad landscape, the Duo's left page):
 *                    the setlist with the start cue under the next song, the
 *                    big NOW / NEXT chord and the section map.
 * - StageV2TopDeck   any portrait tablet: setlist dots, the title row, NOW /
 *                    NEXT, the labelled section map and the cue, on top.
 * - StageV2TitleRow  the song's title row over the music (rail layout).
 *
 * The transport stays A's (StageV2Transport, with Options).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccText, NoteText } from '@/app/components/ui/Accidentals';
import { KeyTag } from '@/app/components/songs/reading/SetKey';
import { cn } from '@/app/components/ui/utils';
import { useT } from '@/lib/i18n';
import { haptic } from '@/lib/haptics';
import { chordLabel, keyText } from '@/lib/ireal';
import { ChevronDown } from '@/app/components/icons';

/** Where the song body draws the chords (SongViews bodyChordSource): NOW reads the same place. */
export type ChordSource = 'chart' | 'lyric' | null;
import { sectionLabel } from '@/lib/songFormat';
import { transposeChord } from '@/lib/transpose';
import { useTranspose } from '@/app/components/ui/Transpose';
import { liveHeads, setlistLine } from '@/lib/setlistAware';
import { inSetCount, liveNumber } from '@/lib/stageLive';
import { liveLayout, type LiveLayout } from '@/lib/liveLayout';
import { placeText, useFollowFrame, statusText, type FollowTempo } from './StageFollow';
import { AllSongsRow } from '@/app/components/livelock/LiveLockBits';
import { CountOnTitle, LiveStatus, type StripStatus, type V2Facts } from './StageV2';
import { useWholeOrHidden } from './wholeOrHidden';
import { lastOf, ArtistKey, useStartCue, type CrewMember } from './StageSetlist';
import { watchSize } from '@/lib/watchSize';

const MONO: React.CSSProperties = { fontFamily: 'var(--font-mono)' };
type T = ReturnType<typeof useT>;

export interface WideSong {
  id?: string;
  songId?: string;
  title: string;
  artist?: string;
  key?: string;
  /** The song's own key, when this setlist plays it in another. */
  ownKey?: string;
  bpm?: number;
  startCue?: Record<string, unknown>;
  setlistStartCue?: Record<string, unknown>;
  setNumber?: number;
  setName?: string;
  spare?: boolean;
}

/**
 * liveLayout() for the live screen's own box (on a tablet it can sit in the
 * detail pane beside a hub, not the whole window). Folds: the Duo as a book
 * across both pages is StageMode's `split` (always the rail); one page or the
 * closed Duo is just a small box, so only the size counts here.
 */
export function useLiveLayout(ref: React.RefObject<HTMLElement | null>): { layout: LiveLayout; width: number } {
  const read = () => {
    const r = ref.current?.getBoundingClientRect();
    // No box yet (first render, jsdom): the window.
    if (r && r.width > 0 && r.height > 0) return { width: Math.round(r.width), height: Math.round(r.height) };
    return { width: typeof window === 'undefined' ? 0 : window.innerWidth, height: typeof window === 'undefined' ? 0 : window.innerHeight };
  };
  const [size, setSize] = useState(read);
  useEffect(() => {
    const on = () =>
      setSize((was) => {
        const now = read();
        return now.width === was.width && now.height === was.height ? was : now;
      });
    on();
    const stop = watchSize(ref.current, on);
    window.addEventListener('resize', on);
    return () => {
      stop();
      window.removeEventListener('resize', on);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);
  return { layout: liveLayout(size), width: size.width };
}

// ── NOW / NEXT ─────────────────────────────────────────────────────────────

/** `always`: also before Play, over the words (the top deck): the first chord, where NOW will be, so Play moves no word. */
function useNowNext(follow: FollowTempo, source: ChordSource = null, always = false) {
  const frame = useFollowFrame(follow);
  const { semitones, flats } = useTranspose();
  // As the song body writes it (ChordToken → chordLabel): "Bb7" → "B♭7", and "N.C." (in words it made every chord small).
  const show = (chord: string) => (chord === 'N.C.' ? chord : chordLabel(transposeChord(chord, semitones, flats)));
  // The place the lime is drawn: the chart's bar or the lyric's chord. With no chords on screen, the timeline's own.
  const fromChart = (has: boolean) => (source ? source === 'chart' : follow.ctx?.timeline.source === 'chart' && has);
  const first = always && follow.canFollow ? follow.firstChord?.[fromChart(!!follow.firstChord.chart) ? 'chart' : 'lyric'] : undefined;
  const still = first ? { starting: true, still: !follow.active, now: null, next: follow.active && frame && frame.status.kind !== 'starting' ? null : { chord: show(first), beats: 0 } } : null;
  if (!follow.active || !follow.chords || !frame?.chords) return still;
  const c = fromChart(!!(frame.chords.chart.now || frame.chords.chart.change)) ? frame.chords.chart : frame.chords.lyric;
  if (!c.now && !c.change) return still;
  return { starting: frame.status.kind === 'starting', still: false, now: c.now ? show(c.now.chord) : null, next: c.change ? { chord: show(c.change.chord), beats: c.change.beatsLeft } : null };
}

/** How wide a chord is, in its own letters' size (an estimate a little over the real width). */
const chordEm = (chord: string) => [...chord].reduce((w, c) => w + (/[mMwW]/.test(c) ? 0.95 : /[ijl/♭()|]/.test(c) ? 0.45 : 0.68), 0);

/** "N.C." is read out in words. */
const ChordSign: React.FC<{ chord: string }> = ({ chord }) => {
  const t = useT();
  return chord === 'N.C.' ? <><span aria-hidden>{chord}</span><span className="sr-only">{t('No chord')}</span></> : <AccText text={chord} />;
};

/** The lime NOW box and NEXT with its beats. Before the song runs: nothing, or with `always` its first chord. */
export const NowNextChord: React.FC<{ follow: FollowTempo; accent: string; size?: 'md' | 'lg'; source?: ChordSource; always?: boolean; className?: string }> = ({
  follow,
  accent,
  size = 'md',
  source = null,
  always,
  className,
}) => {
  const t = useT();
  const nn = useNowNext(follow, source, always);
  const { semitones, flats } = useTranspose();
  // One size for the whole song, where its longest two chords in a row are whole side by side: "B♭maj7/D" cut to "B♭m…"
  // is another chord (Dec 31), and a size that changed with them would move the song.
  const widest = useMemo(() => {
    const em = (list: string[]) => {
      const w = list.map((c) => chordEm(c === 'N.C.' ? c : chordLabel(transposeChord(c, semitones, flats))));
      return Math.max(1, ...w.map((x, i) => x + 0.75 * (w[i + 1] ?? w[0])));
    };
    const all = follow.songChords;
    return all ? Math.max(em(all.chart), em(all.lyric)) : 1;
  }, [follow.songChords, semitones, flats]);
  const over = useFollowFrame(follow)?.status.kind === 'end' && follow.active;
  if (!nn) return null;
  // (50 px: the lime's sides and the gap.)
  const big = `min(${size === 'lg' ? 'clamp(48px, 6vw, 88px)' : 'clamp(40px, 5vw, 64px)'}, (100cqi - 50px) / ${widest.toFixed(2)} / var(--bw-text-scale, 1))`;
  // NEXT comes and goes, its beats count down: its room is always there, with its words on as many rows as they need
  // (large text), so the song under it stands still.
  const nextUp = (next: { chord: string; beats: number } | null) => (
    <div className="grid min-w-0 pb-1">
      <p aria-hidden data-room={t('Next · {n} beats', { n: 4 })} className="bw-label-xs [grid-area:1/1] invisible before:content-[attr(data-room)]" style={MONO} />
      <p className="bw-label-xs text-white/60 [grid-area:1/1] self-end" style={MONO}>
        {next && (next.beats === 1 ? t('Next · 1 beat') : t('Next · {n} beats', { n: next.beats }))}
      </p>
      <p data-v2-next-chord={next ? '' : undefined} className="font-semibold leading-none whitespace-nowrap normal-case" style={{ fontSize: `calc(${big} * 0.75)`, color: accent }}>
        {next ? <ChordSign chord={next.chord} /> : '\u00a0'}
      </p>
    </div>
  );
  if (nn.starting && nn.next) {
    return (
      // Before Play and while it counts nothing sounds yet: the first chord stands where NOW lights up, and at GO
      // the lime comes under it. The chord being read doesn't move.
      <div data-fits-itself className={cn('@container min-w-0', className)}>
      <div key="first" data-v2-now-next className="grid min-w-0">
        <div className="[grid-area:1/1] self-end px-4 pt-2 pb-3 min-w-0">
          <p className="bw-label-xs text-white/60" style={MONO}>{t('First chord')}</p>
          <p data-v2-next-chord className="font-semibold leading-none whitespace-nowrap normal-case" style={{ fontSize: big, color: accent }}>
            <ChordSign chord={nn.next.chord} />
          </p>
        </div>
        {/* The room NOW and NEXT take from GO. */}
        <div aria-hidden className="[grid-area:1/1] invisible flex items-end gap-4 min-w-0">
          <div className="px-4 pt-2 pb-3 shrink-0">
            <p className="bw-label-xs">{'\u00a0'}</p>
            <p data-room={nn.next.chord} className="font-semibold leading-none before:content-[attr(data-room)]" style={{ fontSize: big }} />
          </div>
          {nextUp(null)}
        </div>
      </div>
      </div>
    );
  }
  return (
    // The song is over: its room stays (the setlist above doesn't move), an empty NOW doesn't.
    <div data-fits-itself className={cn('@container min-w-0', className)}>
    <div key="now" data-v2-now-next className={cn('flex items-end gap-4 min-w-0', over && 'invisible')}>
      <div className={cn('rounded-[20px] px-4 pt-2 pb-3 shrink-0', nn.starting ? 'bg-white/10 text-white/60' : 'text-black')} style={nn.starting ? undefined : { backgroundColor: accent }} aria-label={nn.now ? t('Now: {chord}', { chord: nn.now === 'N.C.' ? t('No chord') : nn.now }) : undefined}>
        <p className="bw-label-xs" style={MONO}>
          {t('Now', { context: 'chord' })}
        </p>
        <p className="font-semibold leading-none normal-case" style={{ fontSize: big }}>
          {nn.now ? <AccText text={nn.now} /> : '–'}
        </p>
      </div>
      {nextUp(nn.next)}
    </div>
    </div>
  );
};

// ── Where in the song ──────────────────────────────────────────────────────

/** "Verse 1 · Bar 7" and "Pre-chorus in 2 bars" / "Song ends in 8 bars". Once `over` (nothing of it sounds any more): "End of the song". */
function useWhere(follow: FollowTempo, t: T, over: boolean) {
  const frame = useFollowFrame(follow);
  const tl = follow.ctx?.timeline;
  if (!follow.active || !frame || !tl) return null;
  if (frame.status.kind === 'end') return over ? { here: t('End of the song'), then: null } : null;
  // Paused: the same words as Resume. Otherwise as gigs have always read it.
  const sec = frame.section != null && frame.section >= 0 ? tl.sections[frame.section] : undefined;
  const name = sec?.label ? sectionLabel(sec.label, t) : frame.label ? sectionLabel(frame.label, t) : null;
  const barIn = sec ? frame.bar - sec.start + 1 : frame.bar + 1;
  const here = frame.status.kind === 'paused' ? placeText(tl, frame.bar, t) : name ? t('{section} · Bar {n}', { section: name, n: barIn }) : t('Bar {n}', { n: barIn });
  const left = tl.bars.length - frame.bar;
  const then = frame.status.kind === 'last' ? (left === 1 ? t('Song ends in 1 bar') : t('Song ends in {n} bars', { n: left })) : statusText(frame.status, t);
  return { here, then };
}

/**
 * Where in the song, on its two lines. All they will say in this song is there too, unseen: what stands over them never moves
 * with the words (at the largest text the second line came with the song, and took its room from the setlist: Dec 31).
 */
const WhereLines: React.FC<{ follow: FollowTempo; over?: boolean; whole?: boolean; className?: string }> = ({ follow, over = false, whole, className }) => {
  const t = useT();
  const where = useWhere(follow, t, over);
  const tl = follow.ctx?.timeline;
  const room = useMemo(() => {
    const names = [...new Set((tl?.sections ?? []).map((s) => s.label).filter((x): x is string => !!x))].map((x) => sectionLabel(x, t));
    return {
      here: [t('End of the song'), ...names.map((section) => t('{section} · Bar {n}', { section, n: 10 }))],
      then: [t('Song ends in {n} bars', { n: 10 }), ...names.map((section) => t('Next: {section} in {n} bars', { section, n: 10 }))],
    };
  }, [tl, t]);
  if (!where && !follow.canFollow) return null;
  const line = (said: string | null | undefined, most: string[], look?: string) => (
    <span data-whole={whole ? '' : undefined} className={cn('grid [&>*]:[grid-area:1/1]', look)}>
      <span>{said ? <NoteText text={said} /> : null}</span>
      {most.map((x) => (
        <span key={x} aria-hidden data-where-room={x} className="invisible before:content-[attr(data-where-room)]" />
      ))}
    </span>
  );
  return (
    <p data-v2-where className={cn('bw-label-xs min-w-0', className)} style={MONO}>
      {line(where?.here, room.here)}
      {line(where?.then, room.then, 'text-white/60')}
    </p>
  );
};

/**
 * The chords and where we are, side by side in a deck: each has its share whatever the chords say now, or the lines beside
 * them went on more rows and moved the song. At the largest text one under the other: beside the chords a long section name
 * took so many rows that NOW was under the bar (Dec 31).
 */
const DECK_ROW = 'flex items-end gap-4 [.bw-large-text_&]:flex-col [.bw-large-text_&]:flex-nowrap [.bw-large-text_&]:items-stretch [.bw-large-text_&]:gap-2';
const CHORDS_SHARE = 'shrink-0 w-[65%] [.bw-large-text_&]:w-full';
const WHERE_SHARE = 'flex-1 text-right [.bw-large-text_&]:flex-none [.bw-large-text_&]:text-left';

/** One segment per section, labelled under it, the one playing lit. */
export const SectionMap: React.FC<{ follow: FollowTempo; accent: string; labels?: boolean; className?: string }> = ({ follow, accent, labels = true, className }) => {
  const t = useT();
  const frame = useFollowFrame(follow);
  const sections = follow.ctx?.timeline.sections ?? [];
  if (sections.length < 2) return null;
  const at = frame?.section ?? -1;
  const label = at >= 0 && at < sections.length ? sections[at].label : null;
  return (
    <div
      data-v2-section-map
      role="img"
      aria-label={label ? t('Section {n} of {total}: {name}', { n: at + 1, total: sections.length, name: sectionLabel(label, t) }) : sections.length === 1 ? t('{n} section', { n: 1 }) : t('{n} sections', { n: sections.length })}
      className={cn('flex gap-1', className)}
    >
      {sections.map((s, i) => (
        <span key={i} data-now={i === at || undefined} className="flex flex-col gap-1 min-w-0" style={{ flexGrow: Math.max(1, s.length), flexBasis: 0 }}>
          <span className="h-1.5 rounded-full" style={{ backgroundColor: i === at ? accent : i < at ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.15)' }} />
          {labels && (
            <span className={cn('bw-label-xs truncate', i === at ? '' : 'text-white/45')} style={{ ...MONO, fontSize: 10, ...(i === at ? { color: accent } : null) }} aria-hidden>
              <NoteText text={s.label ? sectionLabel(s.label, t) : ''} />
            </span>
          )}
        </span>
      ))}
    </div>
  );
};

// ── The cue ────────────────────────────────────────────────────────────────

/** The next song and how it starts: a lime card when the cue is mine, one mono line otherwise. `large`: its name is read from the floor (the Duo's flat half). */
export const NextSongCue: React.FC<{
  songs: WideSong[];
  index: number;
  skipped?: ReadonlySet<string>;
  me?: CrewMember;
  crew?: CrewMember[];
  accent: string;
  large?: boolean;
  className?: string;
}> = ({ songs, index, skipped, me, crew = [], accent, large, className }) => {
  const t = useT();
  const line = setlistLine(songs, index, skipped);
  const next = line?.next ? songs[line.next.index] : null;
  const cue = useStartCue(next, me, crew);
  if (!line?.next || !next) return null;
  const num = liveNumber(next, line.next.index);
  // The break is here: said before what comes after it.
  const ends = line.ends ? `${lastOf(t, line.ends, songs[index])} · ` : '';
  if (cue?.mine) {
    return (
      <div data-v2-cue data-cue-mine role="status" className={cn('rounded-[20px] px-5 py-3 text-black', className)} style={{ backgroundColor: accent }}>
        <p className="bw-label-xs" style={MONO}>
          {ends}
          {t('Up next · {n} {title}', { n: num, title: next.title })}
        </p>
        <p className="text-xl font-semibold"><AccText text={cue.text} /></p>
      </div>
    );
  }
  if (large) {
    return (
      <div data-v2-cue role="status" className={cn('flex flex-col gap-1 min-w-0', className)}>
        <p className="bw-label-xs text-white/60" style={MONO}>{ends}{t('Next song')}</p>
        <p className="bw-h2 break-words">{`${num} ${next.title}`}</p>
        {cue && <p className="bw-label-xs normal-case text-white/70" style={MONO}><AccText text={cue.text} /></p>}
      </div>
    );
  }
  return (
    <p data-v2-cue role="status" className={cn('bw-label-xs text-white/70', className)} style={MONO}>
      {ends}
      {t('Next song {n} {title}', { n: num, title: next.title })}
      {cue ? <span className="normal-case"> · <AccText text={cue.text} /></span> : ''}
    </p>
  );
};

// ── Title row ──────────────────────────────────────────────────────────────

const roleChip = (mode: 'following' | 'peeking' | 'own' | undefined, leader: boolean, t: T) =>
  leader ? t('Leading') : mode === 'peeking' ? t('Looking') : mode === 'own' ? t('On your own') : t('Following');

export const StageV2TitleRow: React.FC<{
  songs: WideSong[];
  index: number;
  mode?: 'following' | 'peeking' | 'own';
  leader: boolean;
  /** While peeking: stay on this song (on your own). */
  onStay?: () => void;
  accent: string;
  /** Not connected: its words, in place of who leads (null online). */
  offline?: string | null;
  /** The song on screen was removed from the setlist: said in place of who leads (as StageV2Strip). */
  removed?: boolean;
  facts?: V2Facts | null;
  /** The setlist's own view (skip, order, add a song), as from the strip on a phone. */
  onSetlist?: () => void;
  skipped?: ReadonlySet<string>;
  /** The stage manager's own screen: what it is or does, in place of who leads. */
  status?: StripStatus;
  /** The count-in is read here too (the bar isn't on this half): its place at the end is the caller's to leave. */
  count?: boolean;
  className?: string;
}> = ({ songs, index, mode, leader, onStay, accent, offline, removed, facts, onSetlist, skipped, status, count, className }) => {
  const t = useT();
  const song = songs[index];
  if (!song) return null;
  const lit = leader || mode === 'following' || !mode;
  const line = setlistLine(songs, index, skipped);
  const next = line?.next;
  return (
    // The title has priority: number + title take their whole width, on more lines past the
    // row's own (a name is never cut); key · BPM and who leads (or "Offline") wrap to a second line
    // when they don't fit beside it (the Duo's Laptop top half, narrow panes).
    <div data-v2-title-row className={cn('flex flex-wrap items-center gap-x-3 gap-y-2 min-w-0', className)}>
      <div data-v2-title className="relative flex items-center gap-3 min-h-11 min-w-0 max-w-full shrink-0">
        <span className="bw-num text-white/60 shrink-0" style={MONO}>
          {song.spare ? t('Spares') : `${liveNumber(song, index)}/${String(inSetCount(songs)).padStart(2, '0')}`}
        </span>
        <h2 className="bw-h1 uppercase min-w-0 text-balance [overflow-wrap:anywhere]" aria-live="polite">
          {song.title}
        </h2>
        {onSetlist && (
          // Over the whole name: the same tap as on a phone.
          <button
            type="button"
            onClick={() => {
              haptic.tap();
              onSetlist();
            }}
            aria-label={t('{where} {title}. {next}. Open the setlist', {
              where: song.spare ? t('Spares') : `${liveNumber(song, index)}/${String(inSetCount(songs)).padStart(2, '0')}`,
              title: facts?.setKey ? `${song.title}, ${facts.setKey}` : song.title,
              next: [line?.ends && lastOf(t, line.ends, songs[index]), next ? t('Next: {title}', { title: next.title }) : t('Last song')].filter(Boolean).join('. '),
            })}
            className="shrink-0 before:absolute before:inset-0 before:content-['']"
          >
            <ChevronDown className="w-6 h-6 text-white" aria-hidden />
          </button>
        )}
      </div>
      <div data-v2-title-meta className="flex flex-1 items-center gap-3 min-w-fit">
        {facts && (
          <span data-v2-facts className="bw-label-xs normal-case text-white/60 shrink-0" style={MONO}>
            {facts.shown}
          </span>
        )}
        <LiveStatus text={offline ?? status?.text ?? (removed && mode !== 'peeking' ? t('Removed from the setlist') : roleChip(mode, leader, t))} offline={!!offline} lit={status ? status.lit : lit} accent={accent} room={t('Offline · Bluetooth')} start className="min-h-9 min-w-min" />
        <span role="status" className="sr-only">{offline ?? ''}</span>
        {mode === 'peeking' && onStay && (
          <button
            type="button"
            onClick={() => {
              haptic.tap();
              onStay();
            }}
            className="shrink-0 min-h-14 px-5 rounded-full border border-white/40 bw-button-sm"
          >
            {t('Stay here')}
          </button>
        )}
      </div>
      {count && <CountOnTitle />}
    </div>
  );
};

// ── Rail ───────────────────────────────────────────────────────────────────

export interface SetlistRowsProps {
  songs: WideSong[];
  /** Filled in lime: the song on. */
  index: number;
  /** Outlined in lime: the one that comes next (the stage manager: the one cued). */
  next: number;
  /** How the next one starts, under it. */
  cue?: ReturnType<typeof useStartCue>;
  skipped?: ReadonlySet<string>;
  onSelect: (i: number) => void;
  accent: string;
  /** Said for the row's tap, when it isn't "go there". */
  label?: (song: WideSong, i: number) => string;
  /** Before the artist, when there is something to say: "Up next", "Cued", "No audio", "Downloading 40%". */
  says?: (song: WideSong, i: number) => string | null;
  /** How long it is, at the right (the stage manager times the night): the key then goes with the artist, and the row's end is for `beside`. */
  length?: (song: WideSong) => string | null;
  /** Beside the row, with its own tap: Play, or why the song can't play here. */
  beside?: (song: WideSong, i: number) => React.ReactNode;
  /** After the last song. */
  last?: React.ReactNode;
  /** Before any tap on the list counts (one that is meant for a list that has just moved). */
  guard?: (e: React.MouseEvent) => void;
  className?: string;
}

/** Where a set starts, in Live's lists. */
export const SetHead: React.FC<{ label: string; className?: string }> = ({ label, className }) => (
  <li data-set-head={label} className={cn('shrink-0 bw-label-sm text-white/70 line-clamp-2 [overflow-wrap:anywhere]', className)}>{label}</li>
);

/**
 * The setlist's rows, one look for everyone on stage (Dec 27: Live's rail and the stage manager's list were two):
 * the song on is filled in lime, the next outlined; title, artist, then the key; a name is never cut.
 */
export const SetlistRows: React.FC<SetlistRowsProps> = ({ songs, index, next, cue, skipped, onSelect, accent, label, says, length, beside, last, guard, className }) => {
  const t = useT();
  const list = useRef<HTMLOListElement>(null);
  // The song on is in sight as the night goes on (the list scrolls, never what is around it).
  useEffect(() => {
    const box = list.current;
    const row = box?.querySelector<HTMLElement>('[aria-current]');
    if (!box || !row || box.scrollHeight <= box.clientHeight) return;
    const by = row.getBoundingClientRect();
    const at = box.getBoundingClientRect();
    // With the one after it: a row more at the bottom.
    if (by.top < at.top) box.scrollTop -= at.top - by.top + 4;
    else if (by.bottom + by.height > at.bottom) box.scrollTop += by.bottom + by.height - at.bottom + 4;
  }, [index]);
  const heads = liveHeads(songs, t);
  return (
    <ol ref={list} onClickCapture={guard} aria-label={t('Setlist')} className={cn('@container flex flex-col gap-1', className)}>
      {songs.map((s, i) => {
        const current = i === index;
        const after = i === next && !current;
        const struck = !!s.id && !!skipped?.has(s.id);
        const said = says?.(s, i);
        const long = length?.(s);
        const facts = [said, s.artist].filter(Boolean).join(' · ');
        const row = (
          <li key={s.id ?? i} data-setlist-row={current ? 'now' : after ? 'next' : ''}>
            <div data-one-row className="flex items-center gap-1">
              <button
                type="button"
                aria-current={current || undefined}
                aria-label={label?.(s, i)}
                onClick={() => {
                  haptic.tap();
                  onSelect(i);
                }}
                data-row-tap
                className={cn('flex-1 min-w-0 min-h-14 flex items-center gap-3 px-3 rounded-[16px] text-left border', current ? 'text-black border-transparent' : after ? 'border-current' : 'border-transparent', i < index && !after && 'text-white/45')}
                style={current ? { backgroundColor: accent } : after ? { color: accent } : undefined}
              >
                <span className="bw-num shrink-0 opacity-70" style={MONO}>
                  {liveNumber(s, i)}
                </span>
                <span data-setlist-words className={cn('flex-1 min-w-0 py-1 text-lg leading-tight font-semibold [overflow-wrap:anywhere]', !current && !after && 'text-white', struck && 'line-through text-white/40')}>
                  {/* The length on the title's first line, in every row: one column to read down. */}
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0">
                      <span className="bw-whole-words">{s.title}</span>
                      {struck && <span className="sr-only"> · {t('struck off')}</span>}
                    </span>
                    {long && !struck && <span data-row-length className="bw-num text-[14px] font-medium shrink-0 opacity-70" style={MONO}>{long}</span>}
                  </span>
                  {length ? (
                    !struck && (
                      <span className="block bw-body-sm text-[16px] leading-[1.3] font-normal">
                        {/* In a narrow list (an iPad upright, a phone) what is said has its own line. */}
                          {said && <span className="font-semibold @max-[400px]:block">{said}</span>}
                          <span className="opacity-70">
                            {said && (s.artist || s.key) ? <span className="@max-[400px]:hidden"> · </span> : ''}
                            <ArtistKey song={s} />
                          </span>
                      </span>
                    )
                  ) : (
                    facts && !struck && <span className="block bw-body-sm font-normal opacity-70">{facts}</span>
                  )}
                </span>
                {!length && keyText(s.key) && (
                  <span className="bw-label-xs normal-case shrink-0 opacity-70" style={MONO}>
                    <KeyTag own={s.ownKey ?? s.key!} inSet={s.key} />
                  </span>
                )}
              </button>
              {beside?.(s, i)}
            </div>
            {after && cue && (
              <p data-cue-mine={cue.mine || undefined} className={cn('bw-label-xs normal-case pl-12 pr-2 py-1', cue.mine ? 'font-semibold' : 'text-white/70')} style={{ ...MONO, ...(cue.mine ? { color: accent } : null) }}>
                <AccText text={cue.text} />
              </p>
            )}
          </li>
        );
        return heads[i] ? [<SetHead key={`set-${i}`} label={heads[i]} className="px-3 pt-2" />, row] : row;
      })}
      {last && <li>{last}</li>}
    </ol>
  );
};

export const StageV2Rail: React.FC<{
  songs: WideSong[];
  index: number;
  skipped?: ReadonlySet<string>;
  /** "Harbor Lights · Hoboken, NJ" */
  place?: string | null;
  follow: FollowTempo;
  /** The song is over: said where the song is. */
  over?: boolean;
  me?: CrewMember;
  crew?: CrewMember[];
  onSelect: (i: number) => void;
  accent: string;
  chordSource?: ChordSource;
  /** The stage manager: the row outlined (the song cued, else the next), and what its rows say more. */
  next?: number;
  rows?: Pick<SetlistRowsProps, 'label' | 'says' | 'length' | 'beside' | 'last' | 'guard'>;
  /** Under the setlist's name. */
  says?: React.ReactNode;
  className?: string;
}> = ({ songs, index, skipped, place, follow, over, me, crew = [], onSelect, accent, chordSource = null, next, rows, says, className }) => {
  const t = useT();
  const line = setlistLine(songs, index, skipped);
  const nextIndex = line?.next?.index ?? -1;
  const nextCue = useStartCue(songs[nextIndex], me, crew);
  return (
    <aside data-v2-rail aria-label={t('Setlist')} className={cn('flex flex-col min-h-0 rounded-[28px] bg-[#0E0E0E] px-4 py-4 gap-3', className)}>
      <div className="shrink-0 px-1">
        {place && (
          <p className="bw-label-xs text-white/60 truncate" style={MONO}>
            {place}
          </p>
        )}
        <p className="bw-h2 uppercase">{inSetCount(songs) === 1 ? t('Setlist · 1 song') : t('Setlist · {n} songs', { n: inSetCount(songs) })}</p>
        {says}
      </div>
      <SetlistRows songs={songs} index={index} next={next ?? nextIndex} cue={next === undefined ? nextCue : null} skipped={skipped} onSelect={onSelect} accent={accent} {...rows} className="flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-1 px-1" />
      <div className="shrink-0 flex flex-col gap-2 px-1">
        <AllSongsRow />
        {/* Both are there before Play: what comes in with it takes no row from the setlist above. */}
        <NowNextChord follow={follow} accent={accent} source={chordSource} always />
        <WhereLines follow={follow} over={over} />
        <SectionMap follow={follow} accent={accent} labels={false} />
      </div>
    </aside>
  );
};

// ── Top deck (portrait tablets) ────────────────────────────────────────────

export const StageV2TopDeck: React.FC<{
  songs: WideSong[];
  index: number;
  skipped?: ReadonlySet<string>;
  place?: string | null;
  mode?: 'following' | 'peeking' | 'own';
  leader: boolean;
  onStay?: () => void;
  follow: FollowTempo;
  /** The song is over: said where the song is. */
  over?: boolean;
  me?: CrewMember;
  crew?: CrewMember[];
  onSelect: (i: number) => void;
  accent: string;
  chordSource?: ChordSource;
  offline?: string | null;
  /** The song on screen was removed from the setlist: said in place of who leads (as StageV2Strip). */
  removed?: boolean;
  facts?: V2Facts | null;
  onSetlist?: () => void;
  /** As in SetlistRows. */
  guard?: SetlistRowsProps['guard'];
  className?: string;
}> = ({ songs, index, skipped, place, mode, leader, onStay, follow, over, me, crew, onSelect, accent, chordSource = null, offline, removed, facts, onSetlist, guard, className }) => {
  const t = useT();
  const line = setlistLine(songs, index, skipped);
  const nextIndex = line?.next?.index ?? -1;
  return (
    <section data-v2-top-deck aria-label={t('Now playing')} className={cn('flex-none flex flex-col gap-3 rounded-b-[28px] bg-[#0E0E0E] -mx-4 px-5 pb-4 pt-1', className)}>
      {place && (
        <p className="bw-label-xs text-white/60 truncate" style={MONO}>
          {place}
        </p>
      )}
      <ol onClickCapture={guard} aria-label={t('Setlist')} className="flex items-center gap-1 overflow-x-auto -mx-1 px-1">
        {songs.map((s, i) => {
          const current = i === index;
          const next = i === nextIndex;
          const struck = !!s.id && !!skipped?.has(s.id);
          const num = liveNumber(s, i);
          return (
            <li key={s.id ?? i} className="shrink-0">
              <button
                type="button"
                aria-current={current || undefined}
                aria-label={`${num} ${s.title}${struck ? ` · ${t('struck off')}` : ''}`}
                onClick={() => {
                  haptic.tap();
                  onSelect(i);
                }}
                className={cn('min-h-11 min-w-11 flex items-center justify-center rounded-full bw-label-xs', current && 'px-3 text-black')}
                style={{ ...MONO, ...(current ? { backgroundColor: accent } : null) }}
              >
                {current ? (
                  <span className="whitespace-nowrap">
                    {num} {s.title}
                  </span>
                ) : next ? (
                  <span className="w-8 h-8 rounded-full border-2 flex items-center justify-center" style={{ borderColor: accent, color: accent }}>
                    {num}
                  </span>
                ) : (
                  <span aria-hidden className={cn('w-2 h-2 rounded-full', i < index || struck ? 'bg-white/30' : 'border border-white/50')} />
                )}
              </button>
            </li>
          );
        })}
      </ol>
      <StageV2TitleRow songs={songs} index={index} mode={mode} leader={leader} onStay={onStay} accent={accent} offline={offline} removed={removed} facts={facts} onSetlist={onSetlist} skipped={skipped} />
      <div className={cn(DECK_ROW, 'min-h-0')}>
        <NowNextChord follow={follow} accent={accent} size="lg" source={chordSource} always className={CHORDS_SHARE} />
        <WhereLines follow={follow} over={over} className={WHERE_SHARE} />
      </div>
      <SectionMap follow={follow} accent={accent} />
      <NextSongCue songs={songs} index={index} skipped={skipped} me={me} crew={crew} accent={accent} />
    </section>
  );
};

/** What is over the bar of the flat half: at large text, short of room (a row to resume, to lock, to silence), it scrolls and the bar stays. */
const DECK_OVER_BAR = 'shrink-0 empty:hidden [.bw-large-text_&]:shrink [.bw-large-text_&]:min-h-0 [.bw-large-text_&]:overflow-y-auto overscroll-contain -mx-4 px-4';

/**
 * Duo in Laptop pose (plan part D: B's deck on the flat half): NOW / NEXT, where
 * we are, the section map, the next song's cue, then the transport (children).
 * The song itself is on the upright half.
 *
 * With the stage manager's card (this device plays the audio), the card comes
 * first and the transport stays at the bottom: both always whole. NOW / NEXT and
 * the rest scroll in the room left between them (release gate 2, D6).
 */
export const StageV2LaptopDeck: React.FC<{
  songs: WideSong[];
  index: number;
  skipped?: ReadonlySet<string>;
  follow: FollowTempo;
  /** The song is over: said where the song is. */
  over?: boolean;
  me?: CrewMember;
  crew?: CrewMember[];
  accent: string;
  chordSource?: ChordSource;
  /** The stage manager's card (RegiaBar), when this device plays the audio. */
  regia?: React.ReactNode;
  children?: React.ReactNode;
  /** Prev, Play, Stop, Next: always on the screen, whatever is over it scrolls (Dec 27, at 200% "Now" pushed Stop off it). */
  bar?: React.ReactNode;
}> = ({ songs, index, skipped, follow, over, me, crew, accent, chordSource = null, regia, children, bar }) => {
  const t = useT();
  // Under the Regia card the music gets what room is left: each part shows whole or not at all
  // (gate 2, 12-03: "NEXT · VERSE 2 IN 17 BARS" showed cut in half above the transport).
  const musicRef = useRef<HTMLDivElement>(null);
  useWholeOrHidden(musicRef, !!regia);
  // The next song has its fixed place, over the transport; beside the Regia's card there is room for its one line only.
  const cue = <NextSongCue songs={songs} index={index} skipped={skipped} me={me} crew={crew} accent={accent} large={!regia} />;
  const music = (
    <>
      <div className={DECK_ROW}>
        <div data-whole className={CHORDS_SHARE}>
          <NowNextChord follow={follow} accent={accent} size="lg" source={chordSource} always={!regia} />
        </div>
        <WhereLines follow={follow} over={over && !regia} whole className={WHERE_SHARE} />
      </div>
      <div data-whole>
        <SectionMap follow={follow} accent={accent} />
      </div>
      {/* Its letters are a hair taller than its line: they stay inside the box too. */}
      {regia && <div data-whole className="pb-0.5">{cue}</div>}
    </>
  );
  if (regia) {
    return (
      <div data-v2-laptop-deck className="flex flex-col gap-3 px-4 py-3 h-full min-h-0 text-white">
        {/* Large text: rather than push the bar off the screen, the card scrolls. */}
        <div className="shrink-0 [.bw-large-text_&]:shrink [.bw-large-text_&]:min-h-0 [.bw-large-text_&]:overflow-y-auto overscroll-contain flex flex-col [&>*]:shrink-0">{regia}</div>
        <div ref={musicRef} className="flex-1 min-h-0 overflow-hidden flex flex-col gap-2.5" data-v2-laptop-music>
          {music}
        </div>
        <div className={cn(DECK_OVER_BAR, '-mb-3')}>{children}</div>
        <div className="shrink-0">{bar}</div>
      </div>
    );
  }
  return (
    <div data-v2-laptop-deck className="flex flex-col px-4 py-3 h-full min-h-0 text-white">
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain -mx-4 px-4 -mt-3 pt-3 flex flex-col gap-3">
        {music}
        <div data-v2-deck-bottom className="mt-auto flex flex-col gap-3">
          {cue}
        </div>
      </div>
      {/* The rehearsal's buttons are always whole too: under a long section name they were half under the bar. */}
      <div className={cn(DECK_OVER_BAR, 'pt-3')}>{children}</div>
      <div className="shrink-0">{bar}</div>
    </div>
  );
};
