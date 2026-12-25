/**
 * The system's own media controls (the browser's player, the computer's
 * media keys, a phone's lock screen) for the app's one player.
 *
 * Without this the browser draws its own for our recording: no title, and
 * only back and forward by seconds in the same song (owner, 12-22, Practice
 * setlist on a computer). Here it says the song, the setlist or the band,
 * and does what the mini player does. While a setlist is practiced it moves
 * between songs; many systems have room for one pair of buttons only, so the
 * jumps by seconds are offered just when there is no song either side.
 *
 * Stage's audio is not ours to describe: it closes the player when it starts
 * (useStageRegia), and everything here goes with it. A webview with no Media
 * Session (Android's) is left as it is.
 */
import { holdPlayer, onPlayerChange, playerState, seekTo, stopPlayer, togglePlay } from './audioPlayer';
import { onLyricsChange } from './lyrics';
import { onPracticeChange, practiceSession, practiceSides, practiceStep } from './practiceSession';

/** A jump back or forward when the system asks for one with no length. */
const JUMP_S = 10;
const ACTIONS = ['play', 'pause', 'stop', 'seekto', 'seekbackward', 'seekforward', 'previoustrack', 'nexttrack'] as const;
type Action = (typeof ACTIONS)[number];
type Handlers = Partial<Record<Action, MediaSessionActionHandler>>;

const ARTWORK = [
  { src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
  // Not /images/app-icon.png: that one is the logo before the redesign.
  { src: '/brand/app-icon.png', sizes: '1024x1024', type: 'image/png' },
];

const media = (): MediaSession | null =>
  typeof navigator !== 'undefined' && navigator.mediaSession && typeof MediaMetadata !== 'undefined' ? navigator.mediaSession : null;

/**
 * Keeps the system's controls in step with the player until the returned
 * function is called. `band`: the band open now, the album of a song played
 * on its own (kept while that song plays, whatever band is opened meanwhile).
 */
export function startMediaControls(band: () => string | null | undefined): () => void {
  const ms = media();
  if (!ms) return () => undefined;
  let shown = '';
  let handled = '';
  let trackBand: { id: string; name: string } | null = null;
  /** The place last told, and when: told again only when it isn't where it would be by itself. */
  let told: { at: number; position: number; duration: number; playing: boolean } | null = null;

  const handle = (key: string, handlers: Handlers) => {
    if (key === handled) return;
    handled = key;
    for (const action of ACTIONS) {
      try {
        ms.setActionHandler(action, handlers[action] ?? null);
      } catch {
        /* an action this browser doesn't know */
      }
    }
  };
  const tellPosition = (next: { position: number; duration: number; playing: boolean } | null) => {
    if (!next) {
      if (told) ms.setPositionState?.();
      told = null;
      return;
    }
    const now = Date.now();
    const expected = told ? told.position + (told.playing ? (now - told.at) / 1000 : 0) : 0;
    if (told && told.duration === next.duration && told.playing === next.playing && Math.abs(expected - next.position) < 1) return;
    told = { ...next, at: now };
    try {
      ms.setPositionState?.({ duration: next.duration, playbackRate: 1, position: Math.min(next.position, next.duration) });
    } catch {
      /* a length the browser refuses: no place shown */
    }
  };
  const clear = () => {
    if (shown) {
      ms.metadata = null;
      ms.playbackState = 'none';
    }
    shown = '';
    trackBand = null;
    tellPosition(null);
    handle('', {});
  };

  const sync = () => {
    const p = playerState();
    if (!p.track) return clear();
    const own = practiceSession();
    // Open on its page with another song playing: that song is not the setlist's.
    const s = own?.page && own.songs[own.index]?.id !== p.track.id ? null : own;
    // The setlist has moved and its song is not in the player yet (it comes at once): nothing to say of the one before.
    if (s?.name && s.songs[s.index]?.id !== p.track.id) return;
    if (trackBand?.id !== p.track.id) trackBand = { id: p.track.id, name: band() || '' };
    const setlist = s?.name ? s : null;
    const album = setlist?.name || trackBand.name;
    const text = JSON.stringify([p.track.id, p.track.title, p.track.artist ?? '', album]);
    if (text !== shown) {
      shown = text;
      ms.metadata = new MediaMetadata({ title: p.track.title, artist: p.track.artist ?? '', album, artwork: ARTWORK });
    }
    // The next song on its way is still the setlist playing: the controls don't blink between two songs.
    ms.playbackState = p.status === 'playing' || p.status === 'loading' ? 'playing' : 'paused';
    tellPosition(p.duration > 0 && p.status !== 'error' ? { position: p.position, duration: p.duration, playing: p.status === 'playing' } : null);

    const sides = setlist ? practiceSides() : null;
    const songs = !!sides && (sides.previous || sides.next);
    const jump = (by: number) => (d: MediaSessionActionDetails) => seekTo(playerState().position + by * (d.seekOffset || JUMP_S));
    handle(`${songs}:${sides?.previous}:${sides?.next}`, {
      play: () => {
        if (playerState().status === 'paused') togglePlay();
      },
      pause: holdPlayer,
      stop: () => stopPlayer(),
      seekto: (d) => {
        if (d.seekTime != null) seekTo(d.seekTime);
      },
      // Nobody is looking at the app: the song it moves to starts by itself.
      previoustrack: sides?.previous ? () => void practiceStep(-1, { auto: true }) : undefined,
      nexttrack: sides?.next ? () => void practiceStep(1, { auto: true }) : undefined,
      seekbackward: songs ? undefined : jump(-1),
      seekforward: songs ? undefined : jump(1),
    });
  };

  const off = [onPlayerChange(sync), onPracticeChange(sync), onLyricsChange(sync)];
  sync();
  return () => {
    off.forEach((o) => o());
    clear();
  };
}
