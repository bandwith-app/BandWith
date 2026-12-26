import React from 'react';
import { onOutsideStop } from '@/lib/outsideSound';
import { spotifyEmbedUrl, youTubeEmbedUrl } from '@/lib/recordingLinks';

/** No word from the player this long after Play: it wants a tap of its own. */
const ANSWER_MS = 4000;
/** Paused while it was still coming, it may start by itself (its address says so) for this long after its first word. */
const HALT_MS = 10_000;
const YOUTUBE = 'https://www.youtube-nocookie.com';
const SPOTIFY = 'https://open.spotify.com';

export interface OutsidePlayer {
  /** Its address, once it is on the page. */
  src: string | null;
  frame: React.RefObject<HTMLIFrameElement | null>;
  onLoad: () => void;
  playing: boolean;
  /** Asked to play, nothing heard yet. */
  waiting: boolean;
  /** It didn't start by itself: Play is in the player. */
  tapIt: boolean;
  /** On the page, without playing. */
  bring: () => void;
  play: () => void;
  pause: () => void;
}

/** The message a player sends about itself: playing or not (null: nothing about that). */
export function playingIn(kind: 'youtube' | 'spotify', data: unknown): boolean | null {
  let d = data as Record<string, unknown> | null;
  if (typeof data === 'string') {
    try {
      d = JSON.parse(data);
    } catch {
      return null;
    }
  }
  if (!d || typeof d !== 'object') return null;
  if (kind === 'spotify') {
    const p = d.payload as { isPaused?: unknown } | undefined;
    return d.type === 'playback_update' && typeof p?.isPaused === 'boolean' ? !p.isPaused : null;
  }
  const info = d.info as { playerState?: unknown } | number | null | undefined;
  const s = d.event === 'onStateChange' ? info : typeof info === 'object' ? info?.playerState : undefined;
  // 1 playing, 3 buffering; -1 not started, 0 over, 2 paused, 5 ready.
  return typeof s === 'number' ? s === 1 || s === 3 : null;
}

/** The message says its song is over. */
export function endedIn(kind: 'youtube' | 'spotify', data: unknown): boolean {
  let d = data as Record<string, unknown> | null;
  if (typeof data === 'string') {
    try {
      d = JSON.parse(data);
    } catch {
      return false;
    }
  }
  if (!d || typeof d !== 'object') return false;
  if (kind === 'spotify') {
    const p = d.payload as { isPaused?: unknown; position?: unknown; duration?: unknown } | undefined;
    const of = Number(p?.duration);
    return d.type === 'playback_update' && p?.isPaused === true && of > 0 && Number(p.position) >= of - 500;
  }
  const info = d.info as { playerState?: unknown } | number | null | undefined;
  return (d.event === 'onStateChange' ? info : typeof info === 'object' ? info?.playerState : undefined) === 0;
}

/**
 * YouTube's or Spotify's own player on the song page: Play below the music starts and pauses it,
 * and says "Pause" only when the player itself says it plays.
 */
export function useOutsidePlayer(kind: 'youtube' | 'spotify' | null, link: string | null | undefined, onEnd?: () => void): OutsidePlayer {
  const [up, setUp] = React.useState<{ key: string; auto: boolean } | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [asked, setAsked] = React.useState(0);
  const [tapIt, setTapIt] = React.useState(false);
  const frame = React.useRef<HTMLIFrameElement | null>(null);
  const heard = React.useRef(false);
  const want = React.useRef(false);
  /** Pause was pressed before it started: said again at its first word, and if it starts all the same. */
  const halt = React.useRef(false);
  const halted = React.useRef<number | undefined>(undefined);
  /** It has played: Spotify goes on with one word and starts with another. */
  const started = React.useRef(false);
  const end = React.useRef(onEnd);
  end.current = onEnd;
  const hello = React.useRef<number | null>(null);
  const key = kind && link ? `${kind}|${link}` : null;
  const here = up && up.key === key ? up : null;

  const src = React.useMemo(() => {
    if (!here || !kind) return null;
    if (kind === 'spotify') return spotifyEmbedUrl(link);
    const at = window.location.origin;
    const base = youTubeEmbedUrl(link, at);
    // A page of the phone's own app gets the app's web address (recordingLinks.ts); any other, its own.
    return base && `${base}&enablejsapi=1${base.includes('&origin=') ? '' : `&origin=${encodeURIComponent(at)}`}${here.auto ? '&autoplay=1' : ''}`;
  }, [here, kind, link]);

  const send = React.useCallback(
    (what: 'play' | 'pause') => {
      const w = frame.current?.contentWindow;
      if (!w || !kind) return;
      if (kind === 'spotify') w.postMessage({ command: what === 'pause' ? 'pause' : started.current ? 'resume' : 'play' }, SPOTIFY);
      else w.postMessage(JSON.stringify({ event: 'command', func: what === 'play' ? 'playVideo' : 'pauseVideo', args: '' }), YOUTUBE);
    },
    [kind],
  );

  React.useEffect(() => {
    setPlaying(false);
    setAsked(0);
    setTapIt(false);
    heard.current = false;
    want.current = false;
    halt.current = false;
    started.current = false;
    return () => {
      window.clearTimeout(halted.current);
      if (hello.current != null) window.clearInterval(hello.current);
    };
  }, [key]);

  React.useEffect(() => {
    if (!src || !kind) return;
    const from = kind === 'spotify' ? SPOTIFY : YOUTUBE;
    const on = (e: MessageEvent) => {
      if (e.origin !== from || e.source !== frame.current?.contentWindow) return;
      if (!heard.current) {
        heard.current = true;
        if (hello.current != null) window.clearInterval(hello.current);
        // It is awake now: what was asked while it loaded.
        if (want.current) send('play');
        else if (halt.current) {
          send('pause');
          halted.current = window.setTimeout(() => (halt.current = false), HALT_MS);
        }
      }
      if (started.current && endedIn(kind, e.data)) {
        // Said more than once: the first is the end.
        started.current = false;
        setPlaying(false);
        end.current?.();
        return;
      }
      const now = playingIn(kind, e.data);
      if (now == null) return;
      if (halt.current) {
        if (now) {
          started.current = true;
          send('pause');
          return;
        }
        // It had started, and has stopped: from now on what it plays is asked for in the player itself.
        if (started.current) halt.current = false;
      }
      setPlaying(now);
      if (now) {
        started.current = true;
        want.current = false;
        setAsked(0);
        setTapIt(false);
      }
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, [src, kind, send]);

  React.useEffect(() => {
    if (!asked) return;
    const id = window.setTimeout(() => {
      want.current = false;
      setAsked(0);
      setTapIt(true);
    }, ANSWER_MS);
    return () => window.clearTimeout(id);
  }, [asked]);

  const pause = () => {
    // On its way: nobody hears this word there yet.
    if (here && (want.current || (here.auto && !heard.current))) halt.current = true;
    want.current = false;
    setAsked(0);
    send('pause');
  };
  const stop = React.useRef(pause);
  stop.current = pause;
  React.useEffect(() => (src ? onOutsideStop(() => stop.current()) : undefined), [src]);

  return {
    src,
    frame,
    onLoad: () => {
      // YouTube talks once it is asked to.
      if (kind !== 'youtube') return;
      const say = () => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 'bw', channel: 'widget' }), YOUTUBE);
      if (hello.current != null) window.clearInterval(hello.current);
      let n = 0;
      say();
      hello.current = window.setInterval(() => {
        if (heard.current || ++n > 20) window.clearInterval(hello.current!);
        else say();
      }, 250);
    },
    playing: !!src && playing,
    waiting: !!src && asked > 0,
    tapIt: !!src && tapIt && !playing,
    bring: () => key && !here && setUp({ key, auto: false }),
    play: () => {
      if (!key) return;
      want.current = true;
      halt.current = false;
      setTapIt(false);
      setAsked((n) => n + 1);
      if (!here) setUp({ key, auto: true });
      else send('play');
    },
    pause,
  };
}
