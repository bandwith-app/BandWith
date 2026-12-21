import React from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, Loader2, Music, Pause, Play, Square, X } from '@/app/components/icons';
import { openLyrics, useLyricsDoc } from '@/lib/lyrics';
import { IconButton } from '@/app/components/bw/Screen';
import { openSongResource } from '@/lib/services/songFiles';
import { rewindPlayer, seekTo, stopPlayer, togglePlay, usePlayer } from '@/lib/audioPlayer';
import { useT } from '@/lib/i18n';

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
 */
export const MiniPlayer: React.FC = () => {
  const p = usePlayer();
  const tr = useT();
  // Signing out (the app unmounts) stops the music.
  React.useEffect(() => () => stopPlayer(), []);
  const busy = p.status === 'loading';
  const pct = p.duration > 0 ? Math.min(100, (p.position / p.duration) * 100) : 0;
  // While it is up, the page learns how much of its bottom edge the player takes
  // (`--bw-mini-player-clear`, with `data-bw-mini-player` on <html>): hub pages end their
  // list and lift their bottom action above it (release gate 2: it covered the last
  // Contracts card and, on the iPad, "Create document"). styles/index.css.
  const box = React.useRef<HTMLDivElement | null>(null);
  // The reader open on this song has the player in it (Practice, case 47): one player on screen.
  const reader = useLyricsDoc();
  const inReader = !!p.track && !!reader?.songId && reader.songId === p.track.id;
  const shown = !!p.track && !inReader;
  React.useLayoutEffect(() => {
    const root = document.documentElement;
    const clear = () => {
      root.removeAttribute('data-bw-mini-player');
      root.style.removeProperty('--bw-mini-player-clear');
    };
    const el = box.current;
    if (!shown || !el) return clear();
    const measure = () => {
      // offsetTop: where it rests, not where its entrance animation has it right now.
      const space = Math.max(0, Math.round(window.innerHeight - el.offsetTop + 12));
      root.style.setProperty('--bw-mini-player-clear', `${space}px`);
      root.setAttribute('data-bw-mini-player', '');
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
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
      ro?.disconnect();
      mo?.disconnect();
      window.clearTimeout(late);
      window.removeEventListener('resize', onResize);
      clear();
    };
  }, [shown]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {p.track && !inReader && (
        <motion.div
          key="mini-player"
          ref={box}
          role="region"
          aria-label={tr('Now playing')}
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 24, opacity: 0 }}
          transition={{ type: 'spring', damping: 30, stiffness: 340 }}
          className="bw-mini-player bw-rail-clear bw-pane-float dark fixed left-3 right-3 z-[96] mx-auto max-w-[460px] rounded-[24px] bg-sheet text-sheet-foreground shadow-[0_8px_32px_rgba(0,0,0,0.35)] px-3 py-2.5 flex flex-col gap-2"
          style={{ bottom: 'calc(var(--safe-bottom) + 92px)' }}
          data-keep-keyboard=""
        >
          <div className={p.status === 'error' ? 'flex items-start gap-3' : 'flex items-center gap-3'}>
            <span className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center shrink-0" aria-hidden>
              <Music className="w-5 h-5" />
            </span>
            <span className="flex-1 min-w-0 flex flex-col">
              <span className="bw-label-md truncate">{p.track.title}</span>
              {p.status === 'error' ? (
                <span role="alert" className="bw-body-sm text-sheet-foreground/80 whitespace-normal break-words">
                  {p.error}
                </span>
              ) : (
                <span className="bw-body-sm text-sheet-foreground/70 truncate">
                  {busy
                    ? tr('Loading…')
                    : [p.track.artist, p.duration ? `${clock(p.position)} / ${clock(p.duration)}` : null].filter(Boolean).join(' · ')}
                </span>
              )}
            </span>
            {p.status === 'error' && p.sourceUrl ? (
              <IconButton
                label={tr('Open the link')}
                variant="sheet"
                size="sm"
                icon={<Play />}
                onClick={() => void openSongResource(p.sourceUrl)}
              />
            ) : (
              <IconButton
                label={p.status === 'playing' ? tr('Pause') : tr('Play')}
                variant="filled"
                size="sm"
                disabled={busy || p.status === 'error'}
                icon={busy ? <Loader2 className="animate-spin" /> : p.status === 'playing' ? <Pause /> : <Play />}
                onClick={togglePlay}
              />
            )}
            {p.track.lyrics?.trim() && (
              <IconButton
                label={tr('Lyrics')}
                variant="sheet"
                size="sm"
                icon={<BookOpen />}
                onClick={() =>
                  openLyrics({ songId: p.track!.id, title: p.track!.title, artist: p.track!.artist, lyrics: p.track!.lyrics || '' })
                }
              />
            )}
            {/* Stop goes back to 0:00 and the player stays; X closes it (case 47). */}
            {p.status !== 'error' && <IconButton label={tr('Stop')} variant="sheet" size="sm" icon={<Square />} disabled={busy} onClick={rewindPlayer} />}
            <IconButton label={tr('Close the player')} variant="sheet" size="sm" icon={<X />} onClick={stopPlayer} />
          </div>
          {p.duration > 0 && p.status !== 'error' && (
            <input
              type="range"
              aria-label={tr('Position')}
              min={0}
              max={Math.round(p.duration)}
              step={1}
              value={Math.round(p.position)}
              onChange={(e) => seekTo(Number(e.target.value))}
              className="w-full h-1 accent-[var(--accent)]"
              style={{ background: `linear-gradient(to right, var(--accent) ${pct}%, rgba(255,255,255,0.2) ${pct}%)` }}
            />
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
};
