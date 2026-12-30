import { useEffect, useState, useSyncExternalStore } from 'react';

/**
 * Live, while a song is on screen: nothing may move under who is reading it.
 * Live says which song (and which of its screens) is showing; what would push
 * the screen down waits for the next one; the offline bar, for the end of Live.
 */
let showing: string | null = null;
const heard = new Set<() => void>();
const publish = (key: string | null) => {
  if (key === showing) return;
  showing = key;
  heard.forEach((cb) => cb());
};
const subscribe = (cb: () => void) => {
  heard.add(cb);
  return () => void heard.delete(cb);
};

/** Live says what it shows; null when it closes. */
export function useShowsStageSong(key: string): void {
  useEffect(() => publish(key), [key]);
  useEffect(() => () => publish(null), []);
}

/** Told when Live shows another song (the leader's moves too). */
export const onStageSong = subscribe;

/** Which song Live shows now; null outside it. */
export const useStageSong = (): string | null => useSyncExternalStore(subscribe, () => showing, () => null);

/** The value as it was when this song came on screen; outside Live, the value itself. */
export function useHeldForSong<V extends boolean | string>(value: V): V {
  const key = useSyncExternalStore(subscribe, () => showing, () => null);
  const [held, setHeld] = useState<{ key: string | null; value: V }>({ key, value });
  if (held.key !== key || (key === null && held.value !== value)) {
    setHeld({ key, value });
    return value;
  }
  return held.value;
}

/** The value as it was when Live opened, until it closes: the app's offline bar neither comes nor goes in between. */
export const useHeldInLive = (value: boolean): boolean => useHeldForPage(value).shown;

/** The full pages on screen, as pageLayers finds them: a section's own (a setlist's, a song's) too, which the app's places don't name. */
let pages = '';
const pagesHeard = new Set<() => void>();
export const publishPages = (key: string) => {
  if (key === pages) return;
  pages = key;
  pagesHeard.forEach((cb) => cb());
};
const onPages = (cb: () => void) => {
  pagesHeard.add(cb);
  return () => void pagesHeard.delete(cb);
};

/** Counts the times the app came back to the front: nobody has a finger on it then. */
function useTimesInFront(): number {
  const [times, setTimes] = useState(0);
  useEffect(() => {
    const seen = () => document.visibilityState === 'visible' && setTimes((n) => n + 1);
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, []);
  return times;
}

/**
 * The same everywhere else: the value as it was when this page came on screen, or the app came
 * back to the front. What pushes the page never does it under a finger. Live holds it from its
 * opening to its end, whatever happens to the song, the page or the phone: on stage the next song
 * is being read at once. No `page`: the value itself, outside Live.
 */
export function useHeldForPage(value: boolean, page?: string): { shown: boolean; inLive: boolean } {
  const song = useSyncExternalStore(subscribe, () => showing, () => null);
  const times = useTimesInFront();
  const over = useSyncExternalStore(onPages, () => pages, () => '');
  const inLive = song !== null;
  const key = inLive ? 'live' : page === undefined ? null : `page ${times} ${page} ${over}`;
  const [held, setHeld] = useState({ key, value });
  if (held.key !== key || (key === null && held.value !== value)) {
    setHeld({ key, value });
    return { shown: value, inLive };
  }
  return { shown: held.value, inLive };
}
