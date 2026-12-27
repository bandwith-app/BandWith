import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Check, ChevronLeft, ChevronRight, ListMusic, Loader2, Pause, Play, Plus, Square, Volume2, X } from '@/app/components/icons';
import { haptic } from '@/lib/haptics';
import { cn } from '@/app/components/ui/utils';
import { useSongTranspose } from '@/app/components/ui/Transpose';
import { transposeKey } from '@/lib/transpose';
import { useT } from '@/lib/i18n';
import { formatClock } from '@/lib/stageRegia';
import { stepOver } from '@/lib/stageLive';
import { useSystemBack, isEditableTarget } from '@/lib/backStack';
import { useRailLayout } from '@/lib/deviceRegions';
import { availableViews, normalizeLyrics, resolveView, SONG_VIEWS, type SongView } from '@/lib/songFormat';
import { songViewLabel } from '@/app/components/ui/SongViews';
import { FoldSplit, useLaptopPose } from '@/app/components/duo/FoldSplit';
import { audioReasonText } from '@/app/components/event/audioReason';
import type { StageRegia } from '@/app/components/event/useStageRegia';
import { previousRecordingText } from '@/app/components/ui/PreviousRecording';
import { BackNow, HoldButton, outputSays, RegiaMessages, RegiaPlayPrevious, RegiaRowPlay, RegiaSheet, RegiaTryAgain, rowFailure, silencedSays, type RegiaSays, useJustBack } from './StageRegia';
import { useNoStrayTaps } from './useNoStrayTaps';
import { watchSize } from '@/lib/watchSize';
import { QuietLiveRow } from './QuietLive';
import { usePedals, useSwipeNav } from './useSwipeNav';
import type { Step } from '@/lib/swipeNav';
import { DotLine, KeyTag } from '@/app/components/songs/reading/SetKey';
import { SegmentedTabs } from '@/app/components/bw/SegmentedTabs';
import { FIT, FitText } from '@/app/components/bw/FitText';
import { ArtistKey } from './StageSetlist';
import { LiveStatus } from './StageV2';
import type { StageSong } from './StageMode';

/**
 * The stage manager's own screen (owner request, 12-02): the setlist on the
 * left, the song full screen on the right, Play in sync and hold-to-stop as
 * in the Regia bar, the song views one tap away, and a way back to the admin
 * Stage screen.
 *
 * A row tap, a swipe on the song, Prev / Next and a pedal only CUE a song on
 * this screen: the band stays where it is, and the audio keeps playing, until
 * Play in sync (regia.play) sends everyone there. The row's ▶ plays at once.
 *
 * Layouts: a list column and the song (tablets, laptops, phones in landscape),
 * the list on the left page and the song on the right (iPhone Duo as a book),
 * the song on the upright half and the list with the transport on the lying
 * half (Laptop pose), and the song alone with the list in a sheet (phones in
 * portrait, iPhone Duo closed).
 */

const MONO: React.CSSProperties = { fontFamily: 'var(--font-mono)' };
const pad2 = (n: number) => String(n).padStart(2, '0');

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
  /** "Venue · City" and the set, under "Stage manager". */
  place: string | null;
  offline: string | null;
  /** The view of a song: one with pages can be read on them, the next one on its words. */
  viewOf: (song: StageSong | undefined) => SongView;
  onView: (v: SongView, song: StageSong) => void;
  /** Big chords (live v2): the tab, and whether it is picked. */
  bigAvailable: boolean;
  big: boolean;
  onBig: (on: boolean) => void;
  /** The song's body in the view picked (StageMode adds transpose and Follow on the band's song). */
  renderSong: (song: StageSong, index: number) => React.ReactNode;
  /** Whether this song's words were opened for now ("Open the words"): its tabs say so. */
  wordsFor?: (song: StageSong, index: number) => boolean;
  canAddSongs: boolean;
  onAddSong: () => void;
  /** Back to the admin's Stage screen (the audio keeps playing). */
  onExit: () => void;
  /** The stage manager is a band admin ("Back to admin"); a member named for this event goes "Back to Live" (219). Default: an admin. */
  admin?: boolean;
  accent: string;
  /**
   * Live v2: Play in sync is Live's Play (counted in, the shared playhead
   * starts, everyone's line and chords follow, the file plays on it). `play`
   * answers false when it can't (no tempo, not the leader): the file plays
   * alone, as before. `songId`: the song the playhead runs on (null: none).
   */
  sync?: {
    play: (i: number) => boolean;
    stop: () => void;
    songId: string | null;
    /** Rehearsals, the song running: the big button pauses it for everyone, as Live's. */
    pause?: () => void;
    /** …and paused: Resume from `place`; From the top is `play`. */
    paused?: { songId: string; place: string; resume: () => void };
  };
}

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
  admin = true,
  accent,
  sync,
}) => {
  const t = useT();
  const backLabel = admin ? t('Back to admin') : t('Back to Live');
  const backAsk = admin ? t('Back to admin?') : t('Back to Live?');
  const { w, h } = useViewport();
  const { twoPane } = useRailLayout();
  const laptop = useLaptopPose();
  const [cue, setCue] = useState<number | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  /** What there is to say, whole; or why one song of the list can't play here. */
  const [sheet, setSheet] = useState<'says' | NonNullable<ReturnType<typeof rowFailure>> | null>(null);

  const total = songs.length;
  const loadedIndex = regia.loadedId ? songs.findIndex((s) => s.id === regia.loadedId) : -1;
  const active = regia.status === 'playing' || regia.status === 'paused' || regia.status === 'loading';
  // The song on air: the one loaded while it plays, else the band's.
  const onAir = active && loadedIndex >= 0 ? loadedIndex : Math.max(0, Math.min(current, total - 1));
  // Ended: the next song comes up cued (Play in sync sends it).
  const autoCue = regia.status === 'ended' && regia.nextIndex != null ? regia.nextIndex : null;
  const shownIndex = Math.max(0, Math.min(cue ?? autoCue ?? onAir, total - 1));
  const shown = songs[shownIndex];
  const view = viewOf(shown);
  const cued = shownIndex !== onAir;
  const onAirSong = songs[onAir];

  // A cue the band has reached is no cue any more.
  useEffect(() => {
    if (cue !== null && cue === onAir) setCue(null);
  }, [cue, onAir]);
  useEffect(() => {
    if (cue !== null && cue >= total) setCue(null);
  }, [cue, total]);

  const step = useCallback(
    (d: Step) => {
      const to = stepOver(songs, shownIndex, d, skipped ?? new Set());
      if (to === shownIndex || to < 0 || to >= songs.length) return;
      haptic.tap();
      setCue(to);
    },
    [songs, shownIndex, skipped],
  );
  const shownRow = (rowKey ? rowKey(songs[shownIndex]?.id) : songs[shownIndex]?.id) ?? shownIndex;
  const contentRef = useRef<HTMLDivElement | null>(null);
  const laptopContentRef = useRef<HTMLDivElement | null>(null);
  useSwipeNav(contentRef, !laptop, step);
  useSwipeNav(laptopContentRef, laptop, step);
  usePedals(!confirming && !listOpen, step);
  useEffect(() => {
    contentRef.current?.scrollTo?.({ top: 0 });
    laptopContentRef.current?.scrollTo?.({ top: 0 });
    // (By song, not by place: one put back in the setlist may have another.)
  }, [shownRow, view, big]);

  // System Back and Escape ask first, as the button does.
  useSystemBack(true, () => {
    setConfirming((c) => !c);
    return true;
  });
  // The setlist panel (phones upright) closes first.
  useSystemBack(listOpen, () => {
    setListOpen(false);
    return true;
  });
  const listCloseRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (listOpen) listCloseRef.current?.focus();
  }, [listOpen]);

  // Every view stays on screen (the owner: choose the view at once, full screen);
  // the ones this song lacks are greyed out. Score when a song of the setlist has one, Big chords when the band follows.
  // Keys 1 to 5, in this order.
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
    if (confirming || listOpen) return;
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

  const [myKey] = useSongTranspose(shown?.songId);
  const back = useJustBack(regia);
  // (Not the song picked: the arrows are tapped fast.)
  const noStray = useNoStrayTaps([regia.silenced, back, regia.status === 'loading', regia.status === 'playing', sync?.songId, !!sync?.pause, !!sync?.paused].join());
  if (!shown) return null;

  // ── the transport ─────────────────────────────
  const isShownLoaded = loadedIndex === shownIndex && regia.loadedId != null;
  const playing = regia.status === 'playing';
  const loading = regia.status === 'loading' && isShownLoaded;
  const pauseHere = playing && isShownLoaded;
  /** The song goes on for the band, and this device lost its sound: the big button brings it back. */
  const silent = !!regia.silenced && isShownLoaded && !cued;
  /** Just back in sync: the row stays as it was, the big button only says so. */
  const justBack = back && isShownLoaded && !cued;
  const weak = silent && regia.comeback === 'weak';
  const resumeHere = regia.status === 'paused' && isShownLoaded;
  // Live v2: the band follows this song on the shared playhead. Like Live's
  // transport, the big button then stops it for everyone (a pause would leave
  // the band's lines and chords running over a silent file).
  const syncHere = !!sync?.songId && sync.songId === shown.id && !cued;
  const syncPause = syncHere ? sync?.pause : undefined;
  const syncPaused = !cued && sync?.paused && sync.paused.songId === shown.id ? sync.paused : undefined;
  const playLabel = loading
    ? t('Loading…')
    : silent
      ? t('Back in sync')
    : syncPaused
      ? t('Resume')
    : syncHere
      ? syncPause
        ? t('Pause')
        : t('Stop')
      : pauseHere
      ? t('Pause')
      : resumeHere
        ? t('Play')
        : t('Play in sync');
  const playHint = cued
    ? t('Everyone jumps to {n} · {title}', { n: pad2(shownIndex + 1), title: shown.title })
    : syncPaused
      ? syncPaused.place
    : silent
      ? null
    : pauseHere
      ? t('Playing in sync')
      : !shown.audio
        ? t('No audio')
        : null;
  // As Live's own: white while there is something to stop, lime when it starts.
  const goes = !loading && !silent && !syncPaused && (syncHere || pauseHere);
  const stops = goes && syncHere && !syncPause && !justBack;
  const onPlay = () => {
    haptic.medium();
    if (loading) return;
    if (silent) {
      void regia.toggle();
      return;
    }
    if (syncPaused) {
      syncPaused.resume();
      return;
    }
    if (syncHere) {
      if (syncPause) syncPause();
      else sync!.stop();
      return;
    }
    if (pauseHere || resumeHere) void regia.toggle();
    else {
      // The same Play as Live (the playhead starts); else the file alone.
      if (!sync?.play(shownIndex)) void regia.play(shownIndex);
      setCue(null);
    }
  };
  const stopOk = ['playing', 'paused', 'ended'].includes(regia.status) || !!sync?.songId;
  const posMs = isShownLoaded ? regia.positionMs : 0;
  const durMs = isShownLoaded ? regia.durationMs : null;
  const pct = durMs ? Math.min(100, (posMs / durMs) * 100) : 0;

  // What went wrong with the song shown (as the Regia bar says it).
  const errFor = regia.error && 'title' in regia.error ? regia.error.title === shown.title : true;
  const notice = !regia.error || !errFor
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

  const statusChip = cued ? (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed px-2 py-0.5 bw-label-xs" style={{ borderColor: accent, color: accent }}>
      {t('Cued · not sent')}
    </span>
  ) : pauseHere && !silent ? (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 bw-label-xs text-black" style={{ backgroundColor: accent }}>
      <span aria-hidden className="w-1.5 h-1.5 rounded-full bg-black" />
      {t('Playing in sync')}
    </span>
  ) : resumeHere ? (
    <span className="inline-flex items-center rounded-full border border-white/40 px-2 py-0.5 bw-label-xs text-white">{t('Paused')}</span>
  ) : null;

  const meta = [
    shown.artist,
    // As Live's own line: the key its words are in, mine when I moved it.
    shown.key && <React.Fragment key="key">{myKey ? `${t('My key')} ` : ''}<KeyTag own={shown.ownKey ?? shown.key} inSet={transposeKey(shown.key, myKey)} /></React.Fragment>,
    shown.bpm ? t('{bpm} BPM', { bpm: shown.bpm }) : null,
    shown.duration,
  ].filter(Boolean);
  const narrow = !twoPane && !laptop && w < 640;
  const short = h < 520;
  // The song's column is narrow (a phone in landscape, the Duo as a book or turned): Stop
  // keeps its icon only and the arrows shrink, so Play in sync keeps its words.
  const paneW = narrow || laptop ? w : twoPane ? w / 2 : w - Math.min(360, Math.max(232, w * 0.3));
  const compactDock = paneW < 520;
  // The setlist's column is narrow too (a phone in landscape, a small tablet): a length beside the title
  // broke it mid-word, a line more per song. The title has the row to itself; the controls say the length of the song picked.
  const listW = narrow || laptop ? w : twoPane ? w / 2 : w - paneW;
  const slimRows = listW < 300;

  // ── pieces ────────────────────────────────────
  const backButton = (compact: boolean) => (
    <button
      type="button"
      onClick={() => {
        haptic.tap();
        setConfirming(true);
      }}
      aria-label={compact ? backLabel : undefined}
      className={cn('flex items-center gap-2 min-h-11 rounded-full border border-white/30 text-white bw-label-xs whitespace-nowrap shrink-0', compact ? 'w-11 border-white/40 justify-center' : 'px-3 self-start')}
    >
      <ArrowLeft className={cn('shrink-0', compact ? 'w-5 h-5' : 'w-4 h-4')} aria-hidden />
      {!compact && backLabel}
    </button>
  );

  const row = (song: StageSong, i: number, afterPick?: () => void) => {
    const struck = !!song.id && !!skipped?.has(song.id);
    const isAir = i === onAir;
    const isCue = cued && i === shownIndex;
    const done = i < onAir && !isAir;
    const next = !cued && regia.nextIndex === i;
    const audio = song.audio ? regia.audio[song.audio] : undefined;
    const tag = isAir && playing ? null : isCue ? (
      <span className="bw-label-xs shrink-0 rounded-full border border-dashed px-2 py-0.5" style={{ borderColor: accent, color: accent }}>
        {t('Cued')}
      </span>
    ) : next ? (
      <span className="bw-label-xs shrink-0 rounded-full px-2 py-0.5 text-black" style={{ backgroundColor: accent }}>
        {t('Up next')}
      </span>
    ) : done ? null : !song.audio ? (
      <span className="bw-label-xs shrink-0 rounded-full border border-white/30 px-2 py-0.5 text-white/70">{t('Live')}</span>
    ) : null;
    const songMeta = (song.artist || song.key) && <ArtistKey song={song} />;
    return (
      <li key={song.id ?? `${song.title}-${i}`} data-regia-row={i} className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            setCue(i === onAir ? null : i);
            afterPick?.();
          }}
          aria-label={t('Cue {title}', { title: song.title })}
          aria-current={isAir ? 'true' : undefined}
          className={cn(
            'flex-1 min-w-0 flex items-center gap-3 min-h-14 px-3 py-2 rounded-[14px] text-left',
            isAir && playing ? 'text-black' : 'text-white',
            isCue && 'outline outline-2 outline-dashed -outline-offset-2',
            !isAir && done && 'opacity-55',
          )}
          style={{
            backgroundColor: isAir && playing ? accent : isAir ? 'rgba(255,255,255,0.08)' : undefined,
            outlineColor: isCue ? accent : undefined,
          }}
        >
          <span className="bw-num text-[13px] w-6 shrink-0 opacity-70" style={MONO}>
            {pad2(i + 1)}
          </span>
          {/* The title gets the row's full width (two lines at most); the tag and the key go under it. */}
          <span data-regia-row-text className="flex-1 min-w-0 flex flex-col gap-0.5">
            <span className="flex items-baseline gap-3">
              <span className={cn('flex-1 min-w-0 leading-tight font-semibold line-clamp-2 [overflow-wrap:anywhere]', slimRows && short ? 'text-[15px]' : 'text-lg', struck && 'line-through opacity-60')}>{song.title}</span>
              {song.duration && !slimRows && (
                <span data-row-length className={cn('bw-num text-[13px] shrink-0', isAir && playing ? 'text-black/70' : 'text-white/70')} style={MONO}>
                  {song.duration}
                </span>
              )}
            </span>
            {(tag || songMeta) && (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                {tag}
                {songMeta && <span className={cn('min-w-0 bw-body-sm', isAir && playing ? 'text-black/70' : 'text-white/55')}>{songMeta}</span>}
              </span>
            )}
          </span>
          {done && <Check className="w-4 h-4 shrink-0 text-white/50" aria-hidden />}
        </button>
        {song.audio && !(isAir && playing) && (
          <RegiaRowPlay title={song.title} playing={false} audio={audio} onPlay={() => {
            setCue(null);
            void regia.play(i);
          }} onWhy={rowFailure(regia, song) ? () => setSheet(rowFailure(regia, song)) : undefined} accent={accent} />
        )}
      </li>
    );
  };

  const statusLine = regia.downloading
    ? t('Downloading {done}/{total} · {pct}%', {
        done: Math.min(regia.downloading.total, regia.downloading.done + 1),
        total: regia.downloading.total,
        pct: Math.round(regia.downloading.progress * 100),
      })
    : regia.readiness.withAudio === 0
      ? t('No song in this setlist has audio')
      : t('Audio ready {ready}/{total}', { ready: regia.readiness.ready, total: regia.readiness.withAudio });

  // A phone in landscape: the warning goes over the controls, where it is one line; in the setlist's column it took a song's place.
  const warnBySong = short && !narrow && !twoPane && !laptop;
  const quietRow = <QuietLiveRow regia={regia} started={active || !!sync?.songId} />;
  const small = narrow || short;
  const noticeSays: RegiaSays | null = silent
    ? silencedSays(t, weak)
    : notice
    ? { alert: true, full: notice, short: regia.error?.kind === 'load' ? t('“{title}” can’t be played.', { title: regia.error.title }) : notice }
    : null;
  const outSays = regia.outputWarning ? outputSays(regia.outputWarning, t) : null;
  // While something plays, where it sounds comes first (as on the card), and always before a pick not added; no sound at all, that.
  const outFirst = !silent && (regia.status === 'playing' || loading || regia.error?.kind === 'insert' || regia.error?.kind === 'changed');
  const says = (outFirst ? [outSays, noticeSays] : [noticeSays, outSays]).filter((m): m is RegiaSays => !!m);
  const openSays = () => setSheet('says');
  // In landscape the song's own message takes the line; the output's waits in the sheet a tap away.
  const outputWarning = outSays ? (
    warnBySong && noticeSays ? null : <RegiaMessages says={[outSays]} small={small} onOpen={openSays} accent={accent} />
  ) : narrow ? null : quietRow;
  const sheetUp = sheet && (
    <RegiaSheet
      says={sheet === 'says' ? says : undefined}
      failed={sheet === 'says' ? undefined : [sheet]}
      onRetry={
        sheet !== 'says' || regia.error?.kind === 'load'
          ? () => {
              setSheet(null);
              void (sheet === 'says' ? regia.tryAgain() : regia.retry());
            }
          : undefined
      }
      onClose={() => setSheet(null)}
    />
  );

  const listFoot = (
    <div className="flex flex-col gap-2 shrink-0 pt-2 border-t border-white/15">
      <span className="flex items-center gap-2 min-w-0 bw-body-sm text-white/70" role="status">
        <Volume2 className="w-4 h-4 shrink-0" style={{ color: accent }} aria-hidden />
        <span className="truncate">
          {statusLine}
          {regia.output && !regia.outputWarning && regia.output.name ? ` · ${regia.output.name}` : ''}
        </span>
      </span>
      {canAddSongs && (
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            onAddSong();
          }}
          className="flex items-center gap-2 min-h-11 px-3 rounded-full border border-white/30 text-white bw-label-xs"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden />
          <span className="truncate">{t('Play a song not in the setlist')}</span>
        </button>
      )}
    </div>
  );

  const listHead = (
    <div className="flex flex-col gap-2 shrink-0 pb-2">
      {backButton(false)}
      <span className="bw-label-xs" style={{ color: accent }}>
        {t('Stage manager')}
      </span>
      {(place || offline) && !short && <span className="bw-body-sm text-white/60 truncate">{[place, offline].filter(Boolean).join(' · ')}</span>}
      {!warnBySong && outputWarning}
    </div>
  );

  const rows = (afterPick?: () => void) => (
    <ul aria-label={t('Setlist')} className="flex flex-col gap-1">
      {songs.map((s, i) => row(s, i, afterPick))}
    </ul>
  );

  // The app's own tabs, on black.
  const tabsBar = (
    // Three whole on a phone and on a page of the Duo, the picked one with its check, whatever the letters measure:
    // the words keep their size and share the air that is left, a longer language takes two lines.
    <div className="dark shrink-0 @container">
      <SegmentedTabs
        variant="chips"
        className="@max-[480px]:gap-1 @max-[480px]:[&>button]:grow @max-[480px]:[&>button]:shrink @max-[480px]:[&>button]:px-1.5 @max-[480px]:[&>button>span]:whitespace-normal @max-[480px]:[&>button>span]:overflow-visible @max-[480px]:[&>button>span]:leading-[1.15]"
        label={t('Song view')}
        value={(picked ?? '') as SongView | 'big'}
        onChange={pick}
        tabs={tabs.map((v) => ({ value: v, label: v === 'big' ? t('Big chords') : songViewLabel(v, t), disabled: !tabOn(v) }))}
      />
    </div>
  );

  // As tall with its label as without: "Playing in sync" comes and the words under it stay where they are.
  const posLine = (
    <span className="flex items-center gap-2 min-w-0 min-h-6">
      <span className="bw-num text-[13px] text-white/60 shrink-0" style={MONO}>
        {pad2(shownIndex + 1)}/{pad2(total)}
      </span>
      {statusChip}
    </span>
  );
  // The same head as the rest of Live (StageV2Strip): what this screen is or does, then the number and the title.
  const state = cued ? t('Cued · not sent') : pauseHere ? t('Playing in sync') : resumeHere ? t('Paused') : t('Stage manager');
  const head = narrow ? (
    <div className="bw-regia-head flex items-center gap-2 min-w-0 min-h-14 shrink-0">
      <div className="flex-1 min-w-0 flex flex-col">
        <LiveStatus text={state} offline={false} lit={!cued && pauseHere} accent={accent} />
        <span className="flex items-baseline gap-2 min-w-0 [.bw-large-text_&]:flex-col [.bw-large-text_&]:items-stretch [.bw-large-text_&]:gap-0">
          <span className="bw-num text-[15px] text-white/60 shrink-0" style={MONO}>
            {pad2(shownIndex + 1)}/{pad2(total)}
          </span>
          <FitText as="h2" text={shown.title} sizes={FIT.strip} maxLines={2} wholeWords className="font-semibold uppercase text-white leading-tight" />
        </span>
        {meta.length > 0 && <span className="bw-label-xs text-white/60" style={MONO}><DotLine facts={meta} /></span>}
      </div>
      <button
        type="button"
        onClick={() => {
          haptic.tap();
          setListOpen(true);
        }}
        aria-haspopup="dialog"
        aria-label={t('Setlist {pos}/{total}', { pos: pad2(onAir + 1), total: pad2(total) })}
        className="shrink-0 w-14 h-14 flex items-center justify-center rounded-full bg-white/10 text-white"
      >
        <ListMusic className="w-6 h-6" aria-hidden />
      </button>
      {backButton(true)}
    </div>
  ) : (
    <div className="bw-regia-head flex flex-col gap-0.5 min-w-0 shrink-0">
      {posLine}
      <h2 className={cn('uppercase text-white [overflow-wrap:anywhere]', short ? 'bw-h3 truncate' : 'bw-h1 line-clamp-2')}>{shown.title}</h2>
      {meta.length > 0 && !short && <span className="bw-label-xs text-white/60" style={MONO}><DotLine facts={meta} /></span>}
    </div>
  );

  const cueBar = cued && (
    <p role="status" className="bw-body-sm text-white rounded-[12px] border border-dashed px-3 py-2 shrink-0" style={{ borderColor: accent }}>
      {t('Cued on this screen only. The band still sees {title}. Play in sync sends everyone here.', { title: onAirSong?.title ?? '' })}
    </p>
  );

  // Under the words, over the controls: it comes and goes, and the words being read stay where they are.
  const noticeLine = noticeSays ? (
    <div className="flex flex-col gap-2 shrink-0">
      <RegiaMessages says={warnBySong ? says : [noticeSays]} small={small} onOpen={openSays} accent={accent} />
      {!warnBySong && regia.error?.kind === 'load' && regia.error.reason === 'slow' && <RegiaTryAgain regia={regia} />}
    </div>
  ) : isShownLoaded && regia.previous ? (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 shrink-0">
      <p role="status" className="flex-[1_1_12rem] min-w-0 bw-body-sm text-white/80">
        {previousRecordingText(regia.previous, t, regia.previousHeld)}
      </p>
      {regia.previousHeld && <RegiaPlayPrevious regia={regia} />}
    </div>
  ) : null;

  const body = (ref: React.RefObject<HTMLDivElement | null>) => (
    <SongScroll box={ref}>{renderSong(shown, shownIndex)}</SongScroll>
  );

  const dock = (
    <div className="bw-regia-dock flex flex-col gap-2 shrink-0 pt-2">
      <div className="flex items-center gap-3">
        <span className="bw-num text-[13px] text-white/70 shrink-0" style={MONO}>
          {formatClock(posMs)}
        </span>
        <span aria-hidden className="flex-1 h-1 rounded-full bg-white/15 overflow-hidden">
          <span className="block h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: accent }} />
        </span>
        <span className="bw-num text-[13px] text-white/70 shrink-0" style={MONO}>
          {durMs ? formatClock(durMs) : shown.duration ?? '—'}
        </span>
      </div>
      <div className="flex items-stretch gap-2" onClickCapture={noStray}>
        {(silent || justBack) && (syncPause || !syncHere) ? (
          // The band still plays: Pause stays in reach, in the place of the song before.
          <button
            type="button"
            onClick={() => {
              haptic.medium();
              if (syncPause) syncPause();
              else regia.pause();
            }}
            aria-label={t('Pause')}
            className={cn('min-h-14 flex items-center justify-center rounded-[20px] bg-white/10 text-white shrink-0', compactDock ? 'w-12' : 'w-14')}
          >
            <Pause className="w-6 h-6" aria-hidden />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => step(-1)}
            disabled={stepOver(songs, shownIndex, -1, skipped ?? new Set()) === shownIndex}
            aria-label={t('Previous song')}
            className={cn('min-h-14 flex items-center justify-center rounded-[20px] bg-white/10 text-white shrink-0 disabled:opacity-40', compactDock ? 'w-12' : 'w-14')}
          >
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}
        {justBack ? <BackNow /> : <button
          type="button"
          onClick={onPlay}
          disabled={weak}
          // Counting in: this is the leader's Stop (StageCountIn, stopOnScreen). Not while it says "Loading…": it does nothing then.
          data-count-stop={stops ? '' : undefined}
          aria-busy={loading || (silent && regia.comeback === 'going') || undefined}
          aria-label={playHint && cued ? `${playLabel} · ${playHint}` : playLabel}
          className="flex-1 min-w-0 flex items-center justify-center gap-2 min-h-14 px-3 rounded-[20px] text-black disabled:opacity-40"
          style={{ backgroundColor: goes ? '#fff' : accent }}
        >
          {loading || (silent && regia.comeback === 'going' && !compactDock) ? <Loader2 className="w-6 h-6 shrink-0 animate-spin" aria-hidden /> : silent ? (compactDock ? null : <Play className="w-6 h-6 shrink-0" aria-hidden />) : syncHere && !syncPause ? <Square className="w-6 h-6 shrink-0" aria-hidden /> : syncPause || (pauseHere && !syncPaused) ? <Pause className="w-6 h-6 shrink-0" aria-hidden /> : <Play className="w-6 h-6 shrink-0" aria-hidden />}
          <span className="min-w-0 flex flex-col items-start leading-tight">
            <span data-play-words className={cn('bw-button-sm max-w-full', silent ? 'line-clamp-2 [.bw-large-text_&]:line-clamp-3 text-center leading-tight' : 'truncate')}>{playLabel}</span>
            {playHint && (!compactDock || syncPaused) && <span className="bw-body-sm text-black/70 truncate max-w-full">{playHint}</span>}
          </span>
        </button>}
        {syncPaused ? (
          // Nothing left to stop: From the top in its place.
          <button
            type="button"
            onClick={() => {
              haptic.medium();
              sync?.play(shownIndex);
            }}
            className={cn('min-h-14 max-w-28 rounded-[20px] bg-white/10 text-white bw-label-xs text-center shrink-0', compactDock ? 'max-w-20 px-2' : 'px-4')}
          >
            {t('From the top')}
          </button>
        ) : stops ? null : (
          // (The big button is the Stop then: one is enough.)
          <HoldButton
            label={t('Stop')}
            hint={t('Hold to stop')}
            disabled={!stopOk}
            onHold={() => {
              // The band's playhead stops with the audio (Live v2).
              if (sync?.songId) sync.stop();
              void regia.stop();
            }}
            className={cn('min-h-14 rounded-[20px] bg-white/10 text-white bw-button-sm disabled:opacity-40 shrink-0', compactDock ? 'px-3' : 'px-4')}
          >
            <Square className="w-5 h-5 shrink-0" />
            <span className={cn(compactDock && 'sr-only')}>{t('Stop')}</span>
          </HoldButton>
        )}
        <button
          type="button"
          onClick={() => step(1)}
          disabled={stepOver(songs, shownIndex, 1, skipped ?? new Set()) === shownIndex}
          aria-label={t('Next song')}
          className={cn('min-h-14 flex items-center justify-center rounded-[20px] bg-white/10 text-white shrink-0 disabled:opacity-40', compactDock ? 'w-12' : 'w-14')}
        >
          <ChevronRight className="w-6 h-6" />
        </button>
      </div>
    </div>
  );

  const confirm = confirming && (
    <div className="fixed inset-0 z-[140] flex items-center justify-center bg-black/70 px-6" onClick={() => setConfirming(false)}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={backAsk}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] flex flex-col gap-3 rounded-[20px] border border-white/25 bg-black px-5 py-4 text-white"
      >
        <h2 className="bw-h3 normal-case">{backAsk}</h2>
        <p className="bw-body-md text-white/80">{t('The audio keeps playing. The stage manager bar in Stage brings you back here.')}</p>
        <span className="flex gap-2 justify-end flex-wrap">
          <button type="button" onClick={() => setConfirming(false)} className="min-h-11 px-4 rounded-full border border-white/40 text-white bw-label-sm">
            {t('Stay')}
          </button>
          <button
            type="button"
            onClick={() => {
              haptic.medium();
              setConfirming(false);
              onExit();
            }}
            className="min-h-11 px-4 rounded-full text-black bw-label-sm"
            style={{ backgroundColor: accent }}
          >
            {backLabel}
          </button>
        </span>
      </div>
    </div>
  );

  // ── Laptop pose: the song upright, the list and the transport lying flat ──
  if (laptop) {
    return (
      <>
        <FoldSplit
          variant="stage"
          zIndex={127}
          displayLabel={t('Song')}
          deckLabel={t('Controls')}
          display={
            <div className="bw-fold-pad flex flex-col gap-2 h-full px-4 pt-3 pb-3 text-white">
              {head}
              {tabsBar}
              {cueBar}
              {body(laptopContentRef)}
            </div>
          }
          deck={
            <div className="flex flex-col gap-2 h-full min-h-0 px-4 pt-3 text-white">
              <div className="flex items-center gap-2 shrink-0">
                {backButton(false)}
                {/* The room left beside Back to admin: the warning wraps there (it ran off the screen's side, then over the button). */}
                <div className="flex-1 min-w-0 flex flex-col items-end">{outputWarning}</div>
              </div>
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{rows()}</div>
              {noticeLine}
              {dock}
            </div>
          }
        />
        {(confirm || sheetUp) && createPortal(<>{confirm}{sheetUp}</>, document.body)}
      </>
    );
  }

  const songPane = (
    <section aria-label={t('Song')} className="flex flex-col gap-2 min-w-0 min-h-0 h-full">
      {head}
      {narrow && !regia.outputWarning && quietRow}
      {tabsBar}
      {cueBar}
      {body(contentRef)}
      {noticeLine}
      {warnBySong && outputWarning}
      {dock}
    </section>
  );

  const layer = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('Stage manager')}
      data-regia-full
      className={cn('bw-regia-full fixed inset-0 z-[126] bg-black text-white', twoPane ? 'bw-regia-full--book' : 'flex')}
    >
      {twoPane ? (
        <>
          <aside aria-label={t('Setlist')} className="bw-regia-list absolute inset-y-0 left-0 flex flex-col min-h-0 px-4 pt-3 pb-3" style={{ width: 'var(--bw-pane-leading-w)' }}>
            {listHead}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{rows()}</div>
            {listFoot}
          </aside>
          <div className="bw-regia-song absolute inset-y-0 right-0 flex flex-col min-h-0 px-4 pt-3 pb-3" style={{ left: 'var(--bw-pane-trailing-x)' }}>
            {songPane}
          </div>
        </>
      ) : narrow ? (
        <div className="flex-1 min-w-0 flex flex-col min-h-0 px-4 pt-3 pb-3">
          {outputWarning}
          {songPane}
        </div>
      ) : (
        <>
          <aside aria-label={t('Setlist')} className="flex flex-col min-h-0 shrink-0 pl-4 pr-3 pt-3 pb-3 border-r border-white/15" style={{ width: 'clamp(232px, 30vw, 360px)' }}>
            {listHead}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{rows()}</div>
            {listFoot}
          </aside>
          <div className="flex-1 min-w-0 flex flex-col min-h-0 pl-4 pr-4 pt-3 pb-3">{songPane}</div>
        </>
      )}
      {narrow && listOpen && (
        // Inside this screen, edge to edge (a sheet would stop at the Duo's hidden rail).
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('Setlist')}
          className="absolute inset-0 z-[2] flex flex-col bg-black px-4"
          style={{ paddingTop: 'calc(var(--safe-top, 0px) + 12px)', paddingBottom: 'calc(var(--safe-bottom, 0px) + 12px)' }}
        >
          <div className="bw-regia-head flex items-center gap-3 shrink-0 pb-3">
            <h2 className="flex-1 min-w-0 bw-h3 text-white truncate">{t('Setlist')}</h2>
            <button
              ref={listCloseRef}
              type="button"
              onClick={() => setListOpen(false)}
              aria-label={t('Close')}
              className="w-11 h-11 flex items-center justify-center rounded-full border border-white/40 text-white shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">{rows(() => setListOpen(false))}</div>
          {listFoot}
        </div>
      )}
      {confirm}
      {sheetUp}
    </div>
  );
  return createPortal(layer, document.body);
};
