import React from 'react';
import { inPlay } from '@/lib/setMarks';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, Loader2, Music, Pause, Play, SkipBack, SkipForward, Square, X } from '@/app/components/icons';
import { openLyrics, useLyricsDoc } from '@/lib/lyrics';
import { PillButton } from '@/app/components/bw/Form';
import { IconButton } from '@/app/components/bw/Screen';
import { PreviousRecording } from '@/app/components/ui/PreviousRecording';
import { openSongResource } from '@/lib/services/songFiles';
import { retryPlayer, rewindPlayer, seekTo, stopPlayer, togglePlay, usePlayer } from '@/lib/audioPlayer';
import { usePlayerFromSongs, usePlayerSide } from '@/lib/musicPlace';
import { useOptionalBand } from '@/lib/BandContext';
import { openSongAt } from '@/lib/songEdit';
import { useSongOnScreen } from '@/lib/songPage/onScreen';
import { useSongPageV2 } from '@/lib/songPageV2';
import { usePlayerDock } from '@/lib/playerDock';
import { startMediaControls } from '@/lib/mediaControls';
import { endPractice, openPracticeReader, practiceSides, practiceStep, readerOnSession, resumePractice, usePracticeSession } from '@/lib/practiceSession';
import { haptic } from '@/lib/haptics';
import { useT } from '@/lib/i18n';
import { cn } from '@/app/components/ui/utils';
import { watchSize } from '@/lib/watchSize';

const clock = (s: number) => {
  const t = Math.max(0, Math.floor(s || 0));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

/**
 * In-app player for song recordings: title, play/pause, stop and a seek bar,
 * floating above the tab bar. Mounted once (AuthenticatedApp), portaled to
 * <body> so no pane's scroller clips it; on a two-page Duo it floats on the
 * trailing page, not across the fold (bw-pane-float). An error is shown whole,
 * wrapped (owner 12-02: the Drive message was cut to one line on the iPad).
 *
 * A setlist practiced with its lyrics closed (owner, 12-22): where it is ("2 of 3 · Rooftop
 * set"), Previous and Next, on a row of their own so the title keeps its room on a phone. It
 * stays up on a song with no recording too: the way on to the next one.
 *
 * On that setlist's own page it is the page's bar (playerDock.ts), wide, with Pause in words.
 *
 * It belongs to the page the song was started from: left, the music stops and it goes (musicPlace.ts).
 *
 * The system's own media controls follow it (mediaControls.ts); `bandName` is what they show
 * for a song played on its own.
 */
export const MiniPlayer: React.FC<{ bandName?: string | null }> = ({ bandName }) => {
  const p = usePlayer();
  const tr = useT();
  // Signing out (the app unmounts) stops the music.
  React.useEffect(() => () => stopPlayer(), []);
  const band = React.useRef(bandName);
  band.current = bandName;
  React.useEffect(() => startMediaControls(() => band.current), []);
  const busy = p.status === 'loading';
  const pct = p.duration > 0 ? Math.min(100, (p.position / p.duration) * 100) : 0;
  // While it is up, the page learns how much of its bottom edge the player takes
  // (`--bw-mini-player-clear`, with `data-bw-mini-player` on <html>): hub pages end their
  // list and lift their bottom action above it (release gate 2: it covered the last
  // Contracts card and, on the iPad, "Create document"). styles/index.css.
  // The element put on screen last, not a ref: back just as it had finished leaving, the player is a
  // new element, and the one gone measured as the whole screen (the page under it went blank).
  // One that goes doesn't take the place of the new one.
  const [el, setEl] = React.useState<HTMLDivElement | null>(null);
  const box = React.useCallback((node: HTMLDivElement | null) => {
    if (node) setEl(node);
  }, []);
  // The reader open on this song has the player in it (Practice, case 47): one player on screen.
  const reader = useLyricsDoc();
  const inReader = !!p.track && !!reader?.songId && reader.songId === p.track.id;
  const session = usePracticeSession();
  // Two columns: over the one it plays from, never over a gig or Home beside it.
  const side = usePlayerSide();
  // Another song played while a setlist is open on its page: the player is that song's.
  const setlist = session?.name && !(session.page && p.track && session.songs[session.index]?.id !== p.track.id) ? session : null;
  // The setlist is on a song with no recording: nothing in the player.
  const silent = setlist && !p.track && !readerOnSession(setlist, reader) ? (setlist.songs[setlist.index] ?? null) : null;
  const song = p.track ?? silent;
  // The song's own page has it too (Repertoire 2.0); its editor doesn't, nor the words one tap away.
  const onScreen = useSongOnScreen();
  // (Under another page of its column, a gig from a notification, it is not on screen.)
  const itsPage = side !== 'lead' && !!song && (!setlist || setlist.page) && onScreen?.id === song.id ? onScreen.as : null;
  // Its words, chart or score: on its page, where it goes on playing from the same point.
  const openBand = useOptionalBand()?.selectedBand?.id;
  const pages = useSongPageV2();
  const toPage = usePlayerFromSongs() && pages;
  const shown = !!song && !inReader && itsPage !== 'page';
  // The setlist's page is in front: the player is its bar.
  const dock = usePlayerDock();
  const docked = shown && !!setlist && dock?.setlistId === setlist.setlistId && side !== 'lead' && !onScreen ? dock!.el : null;
  const sides = setlist && shown ? practiceSides(setlist, reader) : null;
  React.useLayoutEffect(() => {
    const root = document.documentElement;
    const clear = () => {
      root.removeAttribute('data-bw-mini-player');
      root.style.removeProperty('--bw-mini-player-clear');
    };
    // In the page's bar it takes its own room.
    if (!shown || !el || docked) return clear();
    const measure = () => {
      // Off the page its offsetTop is 0, as if it took the whole screen.
      if (!el.isConnected) return;
      // offsetTop: where it rests, not where its entrance animation has it right now.
      const space = Math.max(0, Math.round(window.innerHeight - el.offsetTop + 12));
      root.style.setProperty('--bw-mini-player-clear', `${space}px`);
      root.setAttribute('data-bw-mini-player', '');
    };
    const stop = watchSize(el, measure);
    // A posture or layout change moves it without resizing it, and on the Duo the window's
    // resize comes before <html> learns the new posture (closed landscape kept 0px): measure
    // again when those attributes change, and once the layout has settled after a resize.
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(measure) : null;
    mo?.observe(root, {
      attributes: true,
      attributeFilter: ['class', 'data-bw-posture', 'data-bw-rail-host', 'data-bw-two-pane', 'data-bw-wide', 'data-bw-tab-nav', 'data-keyboard'],
    });
    let late = 0;
    const onResize = () => {
      measure();
      window.clearTimeout(late);
      late = window.setTimeout(measure, 350);
    };
    window.addEventListener('resize', onResize);
    return () => {
      stop();
      mo?.disconnect();
      window.clearTimeout(late);
      window.removeEventListener('resize', onResize);
      clear();
    };
  }, [shown, el, docked]);

  if (typeof document === 'undefined') return null;
  const step = (delta: 1 | -1) => {
    haptic.tap();
    practiceStep(delta);
  };
  const again = p.status === 'error' && !!p.retry;
  const playButton =
    again ? null : p.status === 'error' && p.sourceUrl ? (
      <IconButton label={tr('Open the link')} variant="sheet" size="sm" icon={<Play />} onClick={() => void openSongResource(p.sourceUrl)} />
    ) : (
      <IconButton
        label={p.status === 'playing' ? tr('Pause') : tr('Play')}
        variant="filled"
        size="sm"
        disabled={busy || p.status === 'error'}
        icon={busy ? <Loader2 className="animate-spin" /> : p.status === 'playing' ? <Pause /> : <Play />}
        onClick={() => togglePlay()}
      />
    );
  const time = p.duration > 0 && p.status !== 'error' ? `${clock(p.position)} / ${clock(p.duration)}` : null;
  const playing = p.status === 'playing' || busy;
  /** Its page's one main button: Pause, Resume, and after a recording that failed, once more. */
  const pagePlay = (
    <PillButton
      className="flex-1 min-w-0"
      size="md"
      variant={playing ? 'white' : 'primary'}
      loading={busy}
      icon={playing ? <Pause className="w-[18px] h-[18px]" aria-hidden /> : <Play className="w-[18px] h-[18px]" aria-hidden />}
      onClick={() => {
        haptic.tap();
        if (playing) togglePlay();
        else resumePractice();
      }}
    >
      {playing ? tr('Pause') : p.status === 'error' ? tr('Try again') : tr('Resume')}
    </PillButton>
  );
  const stopButton = p.status !== 'error' && (
    <IconButton label={tr('Stop')} variant="sheet" size="sm" icon={<Square />} disabled={busy} onClick={rewindPlayer} />
  );
  return createPortal(
    <AnimatePresence>
      {shown && song && (
        <motion.div
          key={docked ? 'docked' : 'mini-player'}
          ref={box}
          role="region"
          aria-label={tr('Now playing')}
          initial={docked ? false : { y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 24, opacity: 0 }}
          transition={{ type: 'spring', damping: 30, stiffness: 340 }}
          className={cn(
            'dark rounded-[24px] bg-sheet text-sheet-foreground px-3 py-2.5 flex flex-col gap-2',
            docked ? 'w-full' : 'bw-mini-player bw-rail-clear bw-pane-float fixed left-3 right-3 z-[96] mx-auto max-w-[460px] shadow-[0_8px_32px_rgba(0,0,0,0.35)]',
          )}
          style={docked ? undefined : { bottom: 'calc(var(--safe-bottom) + 92px)' }}
          data-docked={docked ? '' : undefined}
          data-keep-keyboard=""
          data-setlist={setlist ? '' : undefined}
          data-side={side ?? undefined}
        >
          {/* A setlist's two rows are one on a low screen held sideways (index.css). */}
          <div className="bw-mini-rows flex flex-col gap-2">
            <div className={p.status === 'error' ? 'bw-mini-head flex items-start gap-3' : 'bw-mini-head flex items-center gap-3'}>
              <span className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center shrink-0" aria-hidden>
                <Music className="w-5 h-5" />
              </span>
              {/* A setlist moves on by itself: the new song is read out (an error says itself). */}
              <span className="flex-1 min-w-0 flex flex-col" aria-live={setlist && p.status !== 'error' ? 'polite' : undefined}>
                <span className="bw-label-md truncate">{song.title}</span>
                {p.status === 'error' ? (
                  <span role="alert" className="bw-body-sm text-sheet-foreground/80 whitespace-normal break-words">
                    {p.error}
                  </span>
                ) : setlist ? (
                  <span className="bw-body-sm text-sheet-foreground/70 truncate" data-testid="mini-player-place">
                    {p.preparing ? tr('Preparing…') : setlist.songs[setlist.index]?.spare ? `${tr('Spares')} · ${setlist.name}` : tr('{n} of {total} · {name}', { n: setlist.index + 1, total: inPlay(setlist.songs).length, name: setlist.name! })}
                  </span>
                ) : (
                  <span className="bw-body-sm text-sheet-foreground/70 truncate">
                    {busy
                      ? p.preparing ? tr('Preparing…') : tr('Loading…')
                      : [song.artist, p.duration ? `${clock(p.position)} / ${clock(p.duration)}` : null].filter(Boolean).join(' · ')}
                  </span>
                )}
              </span>
              <span className="bw-mini-end flex items-center gap-3 shrink-0">
                {!setlist && playButton}
                {setlist ? (
                  <IconButton label={tr('Lyrics')} variant="sheet" size="sm" icon={<BookOpen />} onClick={openPracticeReader} />
                ) : (toPage ? !itsPage : p.track?.lyrics?.trim()) && (
                  <IconButton
                    label={toPage ? tr('Open the song') : tr('Lyrics')}
                    variant="sheet"
                    size="sm"
                    icon={<BookOpen />}
                    onClick={() =>
                      toPage ? openSongAt({ id: p.track!.id, bandId: p.track!.bandId, page: true }) : openLyrics({ songId: p.track!.id, title: p.track!.title, artist: p.track!.artist, lyrics: p.track!.lyrics || '' })
                    }
                  />
                )}
                {/* Stop goes back to 0:00 and the player stays; X closes it (case 47). */}
                {!setlist && stopButton}
                {/* The setlist practiced ends with the player. */}
                <IconButton label={tr('Close the player')} variant="sheet" size="sm" icon={<X />} onClick={setlist ? endPractice : stopPlayer} />
              </span>
            </div>
            {setlist && (
              <div className="bw-mini-transport flex items-center gap-3">
                {sides && <IconButton label={tr('Previous song')} variant="sheet" size="sm" icon={<SkipBack />} disabled={!sides.previous} onClick={() => step(-1)} />}
                {docked ? pagePlay : !silent && playButton}
                {sides && <IconButton label={tr('Next song')} variant="sheet" size="sm" icon={<SkipForward />} disabled={!sides.next} onClick={() => step(1)} />}
                {docked && p.status === 'error' && p.sourceUrl ? playButton : !silent && stopButton}
                {!docked && <span className="flex-1 min-w-0 bw-label-sm text-right tabular-nums truncate text-sheet-foreground/70">
                  {silent ? (silent.audio_url ? null : tr('No recording')) : p.status === 'error' ? null : busy ? (p.preparing ? tr('Preparing…') : tr('Loading…')) : time}
                </span>}
              </div>
            )}
          </div>
          {/* In the setlist's bar its main button is this one already. */}
          {again && !docked && (
            <PillButton size="md" variant="white" fullWidth={false} className="self-start" onClick={retryPlayer}>
              {tr('Try again')}
            </PillButton>
          )}
          {p.status === 'error' && p.other && (
            <PillButton size="md" variant="white" fullWidth={false} className="self-start" onClick={p.other.play}>
              {p.other.label}
            </PillButton>
          )}
          <PreviousRecording why={p.previous} song={p.track} className="text-sheet-foreground/80" />
          {docked && silent && !silent.audio_url && <span className="bw-body-sm text-sheet-foreground/70">{tr('No recording')}</span>}
          {time && (
            <div className="flex items-center gap-3">
            <input
              type="range"
              aria-label={tr('Position')}
              min={0}
              max={Math.round(p.duration)}
              step={1}
              value={Math.round(p.position)}
              onChange={(e) => seekTo(Number(e.target.value))}
              className="flex-1 min-w-0 h-1 accent-[var(--accent)]"
              style={{ background: `linear-gradient(to right, var(--accent) ${pct}%, rgba(255,255,255,0.2) ${pct}%)` }}
            />
            {docked && <span className="shrink-0 bw-label-sm tabular-nums text-sheet-foreground/70">{time}</span>}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    docked ?? document.body,
    docked ? 'docked' : 'floating',
  );
};
