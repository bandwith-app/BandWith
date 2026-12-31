import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Plus } from '@/app/components/icons';
import { haptic } from '@/lib/haptics';
import { cn } from '@/app/components/ui/utils';
import { TransposeProvider, useSongTranspose } from '@/app/components/ui/Transpose';
import { setShift } from '@/lib/songPage/setKeys';
import { accidentals } from '@/lib/ireal';
import { useT } from '@/lib/i18n';
import { inSetCount, stepOver } from '@/lib/stageLive';
import { useSystemBack, isEditableTarget } from '@/lib/backStack';
import { useRailLayout } from '@/lib/deviceRegions';
import { liveLayout, lyricColumns } from '@/lib/liveLayout';
import { availableViews, hasSomethingToRead, normalizeLyrics, resolveView, SONG_VIEWS, type SongView } from '@/lib/songFormat';
import { FoldSplit, useLaptopPose } from '@/app/components/duo/FoldSplit';
import { audioReasonText } from '@/app/components/event/audioReason';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import { previousRecordingText } from '@/app/components/ui/PreviousRecording';
import { ConfirmSheet } from '@/app/components/bw/Sheets';
import { BwSheet } from '@/app/components/bw/Screen';
import { outputSays, RegiaMessages, RegiaOptionsEntry, RegiaPlayPrevious, regiaReady, RegiaRowPlay, RegiaRowWhy, RegiaSheet, RegiaTryAgain, rowFailure, rowSays, silencedSays, TrackTime, type RegiaSays, useSmallCard } from './StageRegia';
import { canStop, cueSays, playForAll, regiaBusy, regiaHere, regiaNow, RegiaStop, RegiaTransport, stopAll, stopsAll, type BandReach, type RegiaSync } from './StageRegiaTransport';
import type { TransportState } from '@/lib/liveTransport';
import { MyNotesBar } from '@/app/components/songs/PersonalLayer';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { songViewLabel } from '@/app/components/ui/SongViews';
import { useNoStrayTaps } from './useNoStrayTaps';
import { useTextScale } from '@/lib/textScale';
import { watchSize } from '@/lib/watchSize';
import { QuietLiveRow } from './QuietLive';
import { usePedals, useSwipeNav } from './useSwipeNav';
import type { Step } from '@/lib/swipeNav';
import { CloseWhenPicking, StageV2Options, StageV2Strip, StageV2Transport, useSideways, useSongFacts, type OptionsSheetProps, type StripStatus, type V2View } from './StageV2';
import { SetlistRows, StageV2Rail, StageV2TitleRow, type ChordSource, type SetlistRowsProps } from './StageV2Wide';
import type { FollowTempo } from './StageFollow';
import type { CrewMember } from './StageSetlist';
import type { StageSong } from './StageMode';
import { useAtRehearsal } from '@/lib/atRehearsal';
import { useLockOk } from '@/lib/liveLockLayer';

/**
 * The stage manager's own screen (owner request, 12-02). Since Dec 27 it is Live itself, with its parts and in its
 * places: the same setlist rows, title, bar and Options, in the same layouts (liveLayout). What is its own: a row
 * tap, a swipe on the song, Prev / Next and a pedal only CUE a song on this screen: the band stays where it is, and
 * the audio keeps playing, until Play in sync sends everyone there. Choosing and starting songs is the work here: the
 * setlist stays in sight on every tablet and computer, each row with its own Play (that song for everyone, now), and
 * so do the views. Stop is held, always in its place.
 *
 * Over the bar: where the recording is, and what there is to say (it comes and goes under the words, which stay still).
 */

/** Whether the stage manager's screen is open (kept per device; opens again when the Regia is turned on). */
const PREF_KEY = 'bw-regia-full-v1';
const prefListeners = new Set<() => void>();
const readPref = () => {
  try {
    return localStorage.getItem(PREF_KEY) !== '0';
  } catch {
    return true;
  }
};
export function useRegiaFullScreen(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(readPref);
  useEffect(() => {
    const l = () => setOn(readPref());
    prefListeners.add(l);
    return () => {
      prefListeners.delete(l);
    };
  }, []);
  const set = useCallback((v: boolean) => {
    try {
      localStorage.setItem(PREF_KEY, v ? '1' : '0');
    } catch {
      /* private mode: kept for this session only */
    }
    setOn(v);
    prefListeners.forEach((l) => l());
  }, []);
  return [on, set];
}

/** The window's width and height (the layout follows them). */
const useViewport = () => {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const on = () => setSize(read());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return size;
};

export interface StageRegiaFullProps {
  regia: StageRegia;
  songs: StageSong[];
  /** useStageLive: the same key for a song removed and put back (its row is another): the words stay where they are. */
  rowKey?: (id: string | undefined) => string | undefined;
  /** The band's song (live.index). */
  current: number;
  skipped?: ReadonlySet<string>;
  /** "Venue · City" and the set, under "Playback". */
  place: string | null;
  /** With no signal: said the whole time, a song cued too. */
  offline: string | null;
  reach?: BandReach;
  /** The view of a song: one with pages can be read on them, the next one on its words. */
  viewOf: (song: StageSong | undefined) => SongView;
  onView: (v: SongView, song: StageSong) => void;
  /** Big chords (live v2): the tab, and whether it is picked. */
  bigAvailable: boolean;
  big: boolean;
  onBig: (on: boolean) => void;
  /** The song's body in the view picked (StageMode adds transpose and Follow on the band's song), in one or two columns. */
  renderSong: (song: StageSong, index: number, columns: 1 | 2) => React.ReactNode;
  /** Whether this song's words were opened for now ("Open the words"): its tabs say so. */
  wordsFor?: (song: StageSong, index: number) => boolean;
  canAddSongs: boolean;
  onAddSong: () => void;
  /** Back to Live (the audio keeps playing). */
  onExit: () => void;
  accent: string;
  /** The band's song was removed from the setlist: said while nothing else is. */
  removed?: boolean;
  /** Live's own: where the band is in its song, who starts the next one. */
  follow: FollowTempo;
  chordSource?: ChordSource;
  crew?: CrewMember[];
  me?: CrewMember;
  /** How the band's song is transposed here (its chords in the rail and the deck). */
  bandKey?: { semitones: number; songKey: string | null };
  /** "Count-in · 100 BPM" for a song. */
  countHint?: (index: number) => string | undefined;
  /** Live's Options, but for what this screen knows by itself. */
  options: Pick<OptionsSheetProps, 'size' | 'connection' | 'connectionSays' | 'onClick' | 'onCountIn' | 'leaderTools' | 'full'>;
  /** The order the song looked at is played in, and its sheet (admins). */
  arrangementFor?: (song: StageSong) => OptionsSheetProps['arrangement'];
  /** My notes on the song looked at: around its words and Options. */
  withNotes?: (song: StageSong, node: React.ReactNode) => React.ReactNode;
  /** Not the leader: how this device follows ("Following Leo"), and the switch, in Options. */
  role?: string | null;
  followRow?: React.ReactNode;
  /** Looking around or on their own: the bar is Live's, with the way back to the band. */
  away?: { state: TransportState; onFollow: () => void; onStayOwn: () => void; leaderName?: string | null } | null;
  sync?: RegiaSync;
}

const MONO: React.CSSProperties = { fontFamily: 'var(--font-mono)' };
const FADE = 'linear-gradient(to bottom, #000 calc(100% - 40px), transparent calc(100% - 4px))';
/** The song: what is still to come goes out of sight under its last line, never cut in half by what stands below it. */
const SongScroll = ({ box, children }: { box: React.RefObject<HTMLDivElement | null>; children: React.ReactNode }) => {
  const [more, setMore] = useState(false);
  const look = useCallback(() => {
    const el = box.current;
    if (el) setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
  }, [box]);
  useEffect(look);
  useEffect(() => watchSize(box.current, look), [box, look]);
  return (
    <div ref={box} data-regia-song onScroll={look} className="flex-1 min-h-0 overflow-y-auto overscroll-contain" style={more ? { WebkitMaskImage: FADE, maskImage: FADE } : undefined}>
      {children}
    </div>
  );
};

export const StageRegiaFull: React.FC<StageRegiaFullProps> = ({
  regia,
  songs,
  rowKey,
  current,
  skipped,
  place,
  offline,
  reach = 'all',
  viewOf,
  onView,
  bigAvailable,
  big,
  onBig,
  renderSong,
  wordsFor,
  canAddSongs,
  onAddSong,
  onExit,
  accent,
  removed = false,
  follow,
  chordSource,
  crew,
  me,
  bandKey,
  countHint,
  options,
  arrangementFor,
  withNotes,
  role,
  followRow,
  away,
  sync,
}) => {
  const lockOk = useLockOk();
  const t = useT();
  const atRehearsal = useAtRehearsal();
  const { w, h } = useViewport();
  const { twoPane } = useRailLayout();
  const laptop = useLaptopPose();
  // The song prepared, by its row: another admin may move the setlist meanwhile. (A song with no row: its place.)
  const [cuedRow, setCuedRow] = useState<{ row?: string; at: number; title: string; songId?: string } | null>(null);
  /** It was prepared and it left the setlist: its name, until something else is done or it is put back. `rows`: what was left. */
  const [wasCued, setGone] = useState<{ row?: string; title: string; songId?: string; rows: (string | undefined)[] } | null>(null);
  const rowOf = useCallback((i: number) => (rowKey ? rowKey(songs[i]?.id) : songs[i]?.id), [rowKey, songs]);
  const setCue = useCallback(
    (i: number | null) => {
      setGone(null);
      setCuedRow(i === null || !songs[i] ? null : { row: rowOf(i), at: i, title: songs[i].title, songId: songs[i].songId });
    },
    [rowOf, songs],
  );
  const putBack = !!wasCued && songs.some((s, i) => (wasCued.row !== undefined && rowOf(i) === wasCued.row) || (!!s.songId && s.songId === wasCued.songId && !wasCued.rows.includes(rowOf(i))));
  const gone = putBack ? null : wasCued?.title ?? null;
  const cueAt = !cuedRow ? null : cuedRow.row === undefined ? (cuedRow.at < songs.length ? cuedRow.at : -1) : songs.findIndex((_, i) => rowOf(i) === cuedRow.row);
  const cue = cueAt === -1 ? null : cueAt;
  const [confirming, setConfirming] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  /** What there is to say, whole; or why one song of the list can't play here. */
  const [sheet, setSheet] = useState<'says' | NonNullable<ReturnType<typeof rowFailure>> | null>(null);

  const total = songs.length;
  /** The setlist's own songs: the Spares have no number (366). */
  const inSet = inSetCount(songs);
  const loadedIndex = regia.loadedId ? songs.findIndex((s) => s.id === regia.loadedId) : -1;
  const active = regia.status === 'playing' || regia.status === 'paused' || regia.status === 'loading';
  // The song on air: the one loaded while it plays, else the band's. Paused and the band gone on: the band's, which
  // is what Play starts (as Live's bar says it).
  const onAir = active && loadedIndex >= 0 && (regia.status !== 'paused' || loadedIndex === current) ? loadedIndex : Math.max(0, Math.min(current, total - 1));
  // Ended: the next song comes up cued (Play in sync sends it).
  const autoCue = regia.status === 'ended' && regia.nextIndex != null ? regia.nextIndex : null;
  const shownIndex = Math.max(0, Math.min(cue ?? autoCue ?? onAir, total - 1));
  const shown = songs[shownIndex];
  const view = viewOf(shown);
  const cued = shownIndex !== onAir;
  const onAirSong = songs[onAir];

  // A cue the band has reached is no cue any more.
  useEffect(() => {
    if (cue !== null && cue === onAir) setCuedRow(null);
  }, [cue, onAir]);
  const left = cueAt === -1 ? cuedRow!.title : null;
  useEffect(() => {
    if (left === null) return;
    setGone({ ...cuedRow!, rows: songs.map((_, i) => rowOf(i)) });
    setCuedRow(null);
  }, [left, cuedRow, songs, rowOf]);
  useEffect(() => {
    if (putBack) setGone(null);
  }, [putBack]);

  const step = useCallback(
    (d: Step) => {
      const to = stepOver(songs, shownIndex, d, skipped ?? new Set());
      if (to === shownIndex || to < 0 || to >= songs.length) return;
      haptic.tap();
      setCue(to);
    },
    [songs, shownIndex, skipped, setCue],
  );
  const shownRow = rowOf(shownIndex) ?? shownIndex;
  const contentRef = useRef<HTMLDivElement | null>(null);
  const laptopContentRef = useRef<HTMLDivElement | null>(null);
  useSwipeNav(contentRef, !laptop, step);
  useSwipeNav(laptopContentRef, laptop, step);
  const covered = confirming || listOpen || optionsOpen || sheet !== null;
  usePedals(!covered, step);
  useEffect(() => {
    contentRef.current?.scrollTo?.({ top: 0 });
    laptopContentRef.current?.scrollTo?.({ top: 0 });
    // (By song, not by place: one put back in the setlist may have another.)
  }, [shownRow, view, big]);

  // System Back and Escape go back to Live, as the button does: asked first only while a recording sounds here
  // (the band in sync with no audio goes on by itself: nothing to say, 2-E E4).
  const sounds = regia.status === 'playing' || regia.status === 'loading';
  const leave = () => {
    haptic.tap();
    if (sounds) setConfirming(true);
    else onExit();
  };
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  useSystemBack(true, () => {
    leaveRef.current();
    return true;
  });

  // The views are over the words where there is room, in Options on a phone; keys 1 to 5 pick them, in this order (a computer, a pedal with keys).
  const content = useMemo(() => ({ lyrics: normalizeLyrics(shown?.lyrics), chart: shown?.chart, score: shown?.score ?? null, digital: shown?.digital, marks: shown?.bandMarks }), [shown?.lyrics, shown?.chart, shown?.score, shown?.digital, shown?.bandMarks]);
  const views = availableViews(content);
  const tabs: (SongView | 'big')[] = [...SONG_VIEWS, ...(songs.some((s) => s.score || s.digital) ? (['score'] as const) : []), ...(bigAvailable ? (['big'] as const) : [])];
  const tabOn = (v: SongView | 'big') => v === 'big' || views.includes(v);
  const words = !!shown && !!wordsFor?.(shown, shownIndex);
  const picked: SongView | 'big' | null = words ? resolveView('lyrics', content) : big && bigAvailable ? 'big' : resolveView(view, content);
  const pick = useCallback(
    (v: SongView | 'big') => {
      haptic.tap();
      if (v === 'big') onBig(true);
      else {
        onBig(false);
        if (shown) onView(v, shown);
      }
    },
    [onBig, onView, shown],
  );
  useEffect(() => {
    if (covered) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) return;
      const n = Number.parseInt(e.key, 10);
      if (!Number.isFinite(n) || n < 1 || n > tabs.length || !tabOn(tabs[n - 1])) return;
      e.preventDefault();
      pick(tabs[n - 1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const [myKey, setMyKey] = useSongTranspose(shown?.songId);
  const { facts, shownKey, printedKey } = useSongFacts(shown, shown?.key || null, myKey, sync && !away ? countHint?.(shownIndex) : undefined);
  // The list moves with the band, or with another admin: a tap on its way never lands on another song.
  const moved = [left ?? gone, songs.map((s) => s.id)].join();
  const noStray = useNoStrayTaps([shown && onAir, regiaNow(regia, sync), moved].join());
  const sideways = useSideways();
  const small = useSmallCard();
  const scale = useTextScale();
  if (!shown) return null;

  const at = regiaHere(regia, shown, cued, sync);
  const weak = at.silent && regia.comeback === 'weak';

  // What went wrong with the song shown (as the Regia bar says it).
  const errFor = regia.error && 'title' in regia.error ? regia.error.title === shown.title : true;
  // Known before Play too, as the card says it: its link has already failed, and the file isn't on this device.
  const broken = (!regia.error || !errFor) && !(at.loaded && (regia.status === 'playing' || regia.status === 'loading')) ? rowFailure(regia, shown) : null;
  const notice = broken
    ? `${t('“{title}” can’t be played.', { title: broken.title })} ${audioReasonText(broken.reason, t)}`
    : !regia.error || !errFor
    ? null
    : regia.error.kind === 'insert'
      ? t('The song couldn’t be added to the setlist.')
      : regia.error.kind === 'changed'
        ? t('The setlist changed meanwhile. Pick the song again.')
        : regia.error.kind === 'load'
          ? `${t('“{title}” can’t be played.', { title: regia.error.title })} ${audioReasonText(regia.error.reason, t)}`
          : regia.error.kind === 'no-audio'
            ? t('“{title}” has no audio: the band plays it live.', { title: regia.error.title })
            : null;

  const plays = regia.status === 'playing' || !!sync?.songId || !!sync?.counting;
  const bandIs = away ? t('On your own') : reach === 'none' ? t('No signal: the band isn’t following you') : plays ? t('The band is playing {title}', { title: onAirSong?.title ?? '' }) : t('The band still sees {title}', { title: onAirSong?.title ?? '' });
  // Where Live is, this is (the Duo as a book and a tablet with two panes: always the rail).
  const layout = laptop ? 'deck' : twoPane ? 'rail' : liveLayout({ width: w, height: h });
  // At large text, a phone or the Duo's half: no room for a sentence over the bar, which would leave no word of the song (on the Duo
  // the bar itself went off the screen). Its first half is said over the name.
  const roomFor = (px: number) => (layout !== 'strip' || sideways ? scale < 1.25 || (layout !== 'strip' && h / scale >= px) : h / scale >= px);
  const cueShort = !roomFor(480);
  // Shorter still: a warning in two or three words, right under the song.
  const tight = !roomFor(400);

  // What this screen is or does, in the place that in Live says who leads.
  const goneText = left ?? gone;
  const goneSays = goneText !== null && !cued ? t('{title} was removed from the setlist', { title: goneText }) : null;
  const state: StripStatus = goneSays && cueShort
    ? { text: goneSays, lit: false, elsewhere: true }
    : cued
    ? { text: cueShort ? bandIs : t('Cued · not sent'), lit: false, elsewhere: true }
    // The band plays it, and nothing comes from here: a song with no recording, or whose file can't be played.
    : at.synced && !at.playing && (!shown.audio || !!notice || regia.waits?.(shownIndex))
      ? { text: shown.audio && !notice && regia.mix?.state === 'preparing' ? t('Preparing…') : t('No audio'), lit: false }
    : (at.playing || at.synced) && !at.silent
      ? { text: t('Playing in sync'), lit: true }
      : at.paused || sync?.bandPaused || (at.here && regia.status === 'paused')
        ? { text: t('Paused'), lit: false }
      : { text: removed ? t('Removed from the setlist') : role ?? t('Playback'), lit: false };
  const columns = twoPane ? lyricColumns(layout, w, w / 2) : layout === 'rail' || layout === 'topDeck' ? lyricColumns('rail', w, w * (layout === 'rail' ? 0.7 : 0.62) - 32) : 1;
  const next = cued ? shownIndex : regia.nextIndex ?? undefined;
  const cueTo = (i: number) => {
    setCue(i === onAir ? null : i);
    setListOpen(false);
  };

  // ── pieces ────────────────────────────────────
  const rows: Pick<SetlistRowsProps, 'label' | 'says' | 'length' | 'beside' | 'last' | 'guard'> = {
    guard: noStray,
    label: (song) => t('Cue {title}', { title: song.title }),
    says: (song, i) => [cued && i === shownIndex ? t('Cued') : !cued && i === next && i !== onAir ? t('Up next') : null, rowSays(regia, song as StageSong, t)].filter(Boolean).join(' · ') || null,
    length: (song) => (song as StageSong).duration ?? null,
    beside: (row, i) => {
      const song = row as StageSong;
      const struck = !!song.id && !!skipped?.has(song.id);
      const why = struck ? null : rowFailure(regia, song);
      if (why) return <RegiaRowWhy title={song.title} onWhy={() => setSheet(why)} accent={accent} />;
      // Its place stays when there is nothing to start: Play moves no row.
      if (struck || !song.audio || regiaBusy(regia, song, i === onAir, sync)) return <span aria-hidden className="w-12 shrink-0" />;
      return (
        <RegiaRowPlay
          title={song.title}
          audio={regia.audio[song.audio]}
          onPlay={() => {
            setCue(null);
            setListOpen(false);
            playForAll(regia, sync, i);
          }}
          accent={accent}
        />
      );
    },
    last: canAddSongs && (
      <button
        type="button"
        onClick={() => {
          haptic.tap();
          setListOpen(false);
          onAddSong();
        }}
        className="w-full min-h-14 flex items-center gap-3 px-3 text-left text-white bw-body-sm"
      >
        <Plus className="w-6 h-6 shrink-0" aria-hidden />
        {t('Play a song not in the setlist')}
      </button>
    ),
  };
  const ready = [regiaReady(regia, t), regia.output && !regia.outputWarning && regia.output.name].filter(Boolean).join(' · ');
  const readyLine = (
    <p role="status" className="bw-label-xs text-white/60" style={MONO}>
      {ready}
    </p>
  );

  const quietRow = <QuietLiveRow regia={regia} started={active || !!sync?.songId} />;
  const err = regia.error;
  const briefError =
    broken ? (broken.reason === 'slow' ? t('Slow download') : t('Can’t be played')) : err?.kind === 'insert' ? t('Not added') : err?.kind === 'changed' ? t('Pick it again') : err?.kind === 'no-audio' ? t('No recording') : err?.kind === 'load' && err.reason === 'slow' ? t('Slow download') : t('Can’t be played');
  const noticeSays: RegiaSays | null = at.silent
    ? silencedSays(t, weak)
    : notice
    ? { alert: true, brief: briefError, full: notice, short: broken || regia.error?.kind === 'load' ? (briefError === t('Slow download') ? t('“{title}” isn’t loading.', { title: shown.title }) : t('“{title}” can’t be played.', { title: shown.title })) : notice }
    : null;
  // Try again is for the song the message names, never another: the one Play was asked for starts, a file that failed is asked for again.
  const retry = at.silent || !notice ? null : broken ? () => void regia.retry() : regia.error?.kind === 'load' ? () => void regia.tryAgain() : null;
  const outSays = regia.outputWarning ? outputSays(regia.outputWarning, t) : null;
  // While something plays, where it sounds comes first (as on the card), and always before a pick not added; no sound at all, that.
  const outFirst = !at.silent && (regia.status === 'playing' || regia.status === 'loading' || regia.error?.kind === 'insert' || regia.error?.kind === 'changed');
  const previousText = !noticeSays && at.loaded && regia.previous ? previousRecordingText(regia.previous, t, regia.previousHeld) : null;
  // Where the lines are short, this too is one of them, with its button in the sheet.
  const previousSays: RegiaSays | null = tight && previousText
    ? {
        status: true,
        brief: t('Previous recording'),
        short: previousText,
        full: previousText,
        row: regia.previousHeld && (
          <div className="flex flex-col items-start gap-3">
            {previousText}
            <RegiaPlayPrevious regia={regia} onPlay={() => setSheet(null)} />
          </div>
        ),
      }
    : null;
  const says = [...(outFirst ? [outSays, noticeSays] : [noticeSays, outSays]), previousSays].filter((m): m is RegiaSays => !!m);
  const openSays = () => setSheet('says');
  const sheetUp = sheet && (
    <RegiaSheet
      says={sheet === 'says' ? says : undefined}
      failed={sheet === 'says' ? undefined : [sheet]}
      onRetry={
        sheet !== 'says' || retry
          ? () => {
              setSheet(null);
              if (sheet === 'says') retry?.();
              else void regia.retry();
            }
          : undefined
      }
      onClose={() => setSheet(null)}
    />
  );

  // A song cued while the band is elsewhere: what is true now, then what the two buttons do. The first thing to read.
  // (On their own, what the band plays isn't known here: the bar's button takes them back.)
  const cueLine = cued && !cueShort ? (
    <div role="status" data-regia-cue className="w-full shrink-0 flex flex-col gap-1 [overflow-wrap:anywhere]">
      <p className={cn(small ? 'bw-h3' : 'bw-h2', 'text-white')}>{bandIs}</p>
      {!away && (
        <p className={cn(small ? 'bw-body-sm' : 'bw-body-lg', 'text-white/80')}>
          {cueSays(t, reach, plays && canStop(regia, sync, true) ? onAirSong?.title ?? '' : undefined)}
        </p>
      )}
    </div>
  ) : goneSays && !cueShort ? (
    <p role="status" className={cn(small ? 'bw-body-sm' : 'bw-body-lg', 'shrink-0 text-white [overflow-wrap:anywhere]')}>
      {goneSays}
    </p>
  ) : null;

  // Under the words, over the controls: it comes and goes, and the words being read stay where they are.
  // (Short of room, it scrolls: the bar is never pushed off the screen.)
  const noticeLine = (
    <div className="flex flex-col gap-2 min-h-0 overflow-y-auto overscroll-contain empty:hidden">
      {!noticeSays && !outSays ? quietRow : !tight && <RegiaMessages says={says} small={small} onOpen={openSays} accent={accent} />}
      {!tight && !broken && retry && regia.error?.kind === 'load' && regia.error.reason === 'slow' && !(small && says.length > 1) && <RegiaTryAgain regia={regia} />}
      {!tight && previousText && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p role="status" className="flex-[1_1_12rem] min-w-0 bw-body-sm text-white/80">
            {previousText}
          </p>
          {regia.previousHeld && <RegiaPlayPrevious regia={regia} />}
        </div>
      )}
    </div>
  );

  const notes = !!withNotes && !!shown.songId;
  const body = (ref: React.RefObject<HTMLDivElement | null>) => (
    <>
      <SongScroll box={ref}>
        {tight && <div className="pb-2 empty:hidden">{noticeLine}</div>}
        {notes && <MyNotesBar className="pb-2" parts="content" />}
        {renderSong(shown, shownIndex, columns)}
      </SongScroll>
      {/* Out of what scrolls: someone halfway down the song sees it come, and the words stay where they are. */}
      {tight && says.length > 0 && (
        <div className="shrink-0 pt-1">
          <RegiaMessages brief small says={says} onOpen={openSays} accent={accent} />
        </div>
      )}
    </>
  );
  const inNotes = (node: React.ReactNode) => <>{notes ? withNotes!(shown, node) : node}</>;

  const openOptions = () => setOptionsOpen(true);
  const hasStep = (d: Step) => stepOver(songs, shownIndex, d, skipped ?? new Set()) !== shownIndex;
  const dock = (withOptions: boolean) => (
    <div className="flex flex-col gap-2 min-h-0 pt-1">
      {!tight && noticeLine}
      {/* Beside the buttons it is about; the words above never move for it. */}
      {cueLine}
      {/* (A cued song's is only 0:00: at large text its room goes to the words.) */}
      {!(cueShort && cued) && <TrackTime positionMs={at.loaded ? regia.positionMs : 0} durationMs={at.loaded ? regia.durationMs : null} length={shown.duration} accent={accent} />}
      {away ? (
        <StageV2Transport
          state={away.state}
          canPrev={hasStep(-1)}
          canNext={hasStep(1)}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
          onPlay={() => {}}
          beside={<RegiaStop regia={regia} sync={sync} cued={cued} />}
          onFollow={() => {
            setCue(null);
            away.onFollow();
          }}
          onStayOwn={away.onStayOwn}
          leaderName={away.leaderName}
          onOptions={withOptions ? openOptions : undefined}
          accent={accent}
        />
      ) : (
        <RegiaTransport
          regia={regia}
          songs={songs}
          index={shownIndex}
          cued={cued}
          reach={reach}
          sync={sync}
          canPrev={hasStep(-1)}
          canNext={hasStep(1)}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
          guard={moved}
          onSent={() => setCue(null)}
          onOptions={withOptions ? openOptions : undefined}
          accent={accent}
        />
      )}
    </div>
  );

  const inBandKey = (node: React.ReactNode) => (
    <TransposeProvider semitones={bandKey?.semitones ?? 0} songKey={bandKey?.songKey ?? null}>
      {node}
    </TransposeProvider>
  );
  const strip = (
    <StageV2Strip
      songs={songs}
      index={shownIndex}
      skipped={skipped}
      onSetlist={() => setListOpen(true)}
      onOptions={openOptions}
      onExit={leave}
      exitBack={atRehearsal ? t('Back to rehearsal') : t('Back to Live')}
      status={state}
      follow={follow}
      accent={accent}
      offline={offline}
      facts={facts}
      className="bw-regia-head"
    />
  );
  // Live's title, and on its right the way back (Live has none there: it is left once, at the end of the night).
  const titleRow = (
    <div data-regia-title className="@container bw-regia-head flex items-start gap-3 min-w-0 shrink-0">
      <StageV2TitleRow songs={songs} index={shownIndex} leader status={state} accent={accent} offline={offline} facts={facts} skipped={skipped} className="flex-1" />
      <BackToLive onPress={leave} />
    </div>
  );
  const rail = inBandKey(
    <StageV2Rail songs={songs} index={onAir} next={next} skipped={skipped} place={place} says={readyLine} rows={rows} follow={follow} me={me} crew={crew} onSelect={cueTo} accent={accent} chordSource={chordSource} className="flex-1" />,
  );

  const viewTabs = (
    <div className="dark shrink-0 @container">
      <SegmentedTabs
        variant="chips"
        className="mx-0 px-0 flex-wrap @max-[560px]:[&>button]:px-3"
        label={t('Song view')}
        value={(picked ?? '') as SongView | 'big'}
        onChange={pick}
        tabs={tabs.map((v) => ({ value: v, label: v === 'big' ? t('Big chords') : songViewLabel(v, t), disabled: !tabOn(v) }))}
      />
    </div>
  );

  const over = (
    <>
      <StageV2Options
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        regia={
          <>
          <RegiaOptionsEntry
            regia={regia}
            stop={canStop(regia, sync, cued) ? { forAll: stopsAll(sync), press: () => {
              setOptionsOpen(false);
              stopAll(regia, sync);
            } } : undefined}
            onAddSong={canAddSongs ? () => {
              setOptionsOpen(false);
              onAddSong();
            } : undefined}
            onPlayNow={shown.audio && sync && !rowFailure(regia, shown) && !(at.here && regia.status === 'playing') ? () => {
              setOptionsOpen(false);
              setCue(null);
              void regia.play(shownIndex, true);
            } : undefined}
          />
          {followRow}
          </>
        }
        notes={
          notes ? (
            <>
              <MyNotesBar parts="controls" />
              <CloseWhenPicking onPick={() => setOptionsOpen(false)} />
            </>
          ) : null
        }
        arrangement={arrangementFor?.(shown)}
        song={content}
        view={(picked ?? view) as V2View}
        onView={(v) => pick(v)}
        bigChords={bigAvailable}
        viewsOut={layout !== 'strip'}
        transpose={shown.chart || /\[[A-G][^\]\s]{0,15}\]/.test(content.lyrics || '') ? { semitones: myKey, set: setMyKey, label: shownKey ? accidentals(shownKey) : null, by: shownKey && printedKey ? setShift(shownKey, printedKey) : myKey } : null}
        follow={follow}
        exitLabel={atRehearsal ? t('Back to rehearsal') : t('Back to Live')}
        onExit={() => {
          setOptionsOpen(false);
          leave();
        }}
        accent={accent}
        {...options}
        onClick={options.onClick ? () => {
          setOptionsOpen(false);
          options.onClick!();
        } : null}
        onCountIn={options.onCountIn ? () => {
          setOptionsOpen(false);
          options.onCountIn!();
        } : null}
      />
      <BwSheet open={listOpen} onClose={() => setListOpen(false)} title={inSet === 1 ? t('Setlist · 1 song') : t('Setlist · {n} songs', { n: inSet })} tone="dark" zIndex={140}>
        <div className="flex flex-col gap-3 text-white">
          {readyLine}
          <SetlistRows songs={songs} index={onAir} next={next ?? -1} skipped={skipped} onSelect={cueTo} accent={accent} {...rows} />
        </div>
      </BwSheet>
      <ConfirmSheet
        open={confirming}
        title={atRehearsal ? t('Back to rehearsal?') : t('Back to Live?')}
        body={t('The audio keeps playing. The Playback card brings you back here.')}
        confirmLabel={atRehearsal ? t('Back') : t('Back to Live')}
        cancelLabel={t('Stay')}
        onConfirm={() => {
          setConfirming(false);
          onExit();
        }}
        onCancel={() => setConfirming(false)}
        zIndex={188}
      />
      {sheetUp}
      {/* As in Live: the count has its room from the start, so Play moves no word. */}
    </>
  );

  // ── Laptop pose: the song upright, the list and the bar lying flat ──
  if (layout === 'deck') {
    return inNotes(
      <>
        <FoldSplit
          variant="stage"
          zIndex={127}
          displayLabel={t('Song')}
          deckLabel={t('Controls')}
          display={
            <div className="bw-fold-pad flex flex-col gap-2 h-full px-4 pt-3 pb-3 text-white">
              {titleRow}
              {viewTabs}
              {body(laptopContentRef)}
            </div>
          }
          deck={
            <div className="flex flex-col gap-2 h-full min-h-0 px-4 pt-3 text-white">
              <SetlistRows songs={songs} index={onAir} next={next ?? -1} skipped={skipped} onSelect={cueTo} accent={accent} {...rows} className="flex-1 min-h-0 overflow-y-auto overscroll-contain" />
              {dock(true)}
            </div>
          }
        />
        {over}
      </>,
    );
  }

  const pane = 'flex flex-col min-h-0 min-w-0 px-4 pt-3 pb-3';
  const layer = (
    <div {...lockOk}
      role="dialog"
      aria-modal="true"
      aria-label={t('Playback')}
      data-regia-full
      data-live-layout={layout}
      className={cn('bw-regia-full fixed inset-0 z-[126] bg-black text-white', twoPane ? 'bw-regia-full--book' : 'flex')}
    >
      {twoPane ? (
        <>
          <div className="bw-regia-list absolute inset-y-0 left-0 flex flex-col min-h-0 px-4 pt-3 pb-3" style={{ width: 'var(--bw-pane-leading-w)' }}>
            {rail}
          </div>
          <section aria-label={t('Song')} className={cn('bw-regia-song absolute inset-y-0 right-0 gap-3', pane)} style={{ left: 'var(--bw-pane-trailing-x)' }}>
            {titleRow}
            {viewTabs}
            {body(contentRef)}
            {dock(true)}
          </section>
        </>
      ) : layout === 'rail' || layout === 'topDeck' ? (
        // Upright too the setlist stays beside the words, wide enough for a name on two lines.
        <>
          <div className={cn('flex flex-col min-h-0 shrink-0 pt-3 pb-3', layout === 'rail' ? 'pl-4' : 'pl-3')} style={{ width: layout === 'rail' ? 'max(340px, 32%)' : '38%' }}>
            {rail}
          </div>
          <section aria-label={t('Song')} className={cn('flex-1 gap-3', pane, layout === 'rail' && 'pl-8')}>
            {titleRow}
            {viewTabs}
            {body(contentRef)}
            {dock(true)}
          </section>
        </>
      ) : sideways ? (
        // A phone on its side: as in Live, the song's name and the bar on the left, the words on the right.
        <section aria-label={t('Song')} className="flex-1 min-w-0 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-x-6 px-4 pt-3 pb-3">
          {/* Short of room (large text), what is over the bar scrolls: the bar stays. */}
          <div className="flex flex-col min-h-0 min-w-0 gap-2">
            <div className="min-h-16 -m-1 p-1 overflow-y-auto overscroll-contain">{strip}</div>
            <div className="mt-auto max-h-full min-h-0 shrink-0 flex flex-col">{dock(false)}</div>
          </div>
          <div className="flex flex-col min-h-0 min-w-0">{body(contentRef)}</div>
        </section>
      ) : (
        <section aria-label={t('Song')} className={cn('flex-1 gap-2', pane)}>
          {strip}
          {body(contentRef)}
          {dock(false)}
        </section>
      )}
      {over}
    </div>
  );
  return inNotes(createPortal(layer, document.body));
};

/** Out of the stage manager's screen, in words where there is room for them: beside a name on the Duo's half, the arrow alone, as on a phone (the name keeps its room). */
const BackToLive: React.FC<{ onPress: () => void }> = ({ onPress }) => {
  const t = useT();
  const atRehearsal = useAtRehearsal();
  const words = atRehearsal ? t('Back to rehearsal') : t('Back to Live');
  return (
    <button type="button" onClick={onPress} aria-label={words} className="shrink-0 min-w-11 min-h-11 flex items-center justify-center gap-2 px-4 @max-[600px]:px-0 rounded-full border border-white/40 text-white bw-label-xs whitespace-nowrap" style={MONO}>
      <ArrowLeft className="w-5 h-5 shrink-0" aria-hidden />
      <span className="@max-[600px]:hidden">{words}</span>
    </button>
  );
};
