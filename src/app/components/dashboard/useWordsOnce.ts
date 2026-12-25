import { useEffect, useRef, useState } from 'react';

/**
 * "Open the words" on a score that can't follow (Live): the words for that
 * song, this time. The person's saved view and Big chords stay as they were.
 * Choosing a view, or leaving the song once it played, ends it.
 *
 * `current` is the song playing. The stage manager may open the words of
 * another one they are looking at: `open(song)` acts on that one only.
 */
export function useWordsOnce<K>(current: K) {
  const [opened, setOpened] = useState<ReadonlySet<K>>(new Set<K>());
  const was = useRef(current);
  useEffect(() => {
    const left = was.current;
    was.current = current;
    if (left !== current) setOpened((now) => new Set([...now].filter((song) => song !== left)));
  }, [current]);
  return {
    words: opened.has(current),
    has: (song: K) => opened.has(song),
    open: (song: K = current) => setOpened((now) => new Set(now).add(song)),
    end: () => setOpened(new Set<K>()),
  };
}
