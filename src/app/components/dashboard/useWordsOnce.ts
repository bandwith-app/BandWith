import { useEffect, useState } from 'react';

/**
 * "Open the words" on a score that can't follow (Live): the words for this
 * song, this time. The person's saved view and Big chords stay as they were.
 * Choosing a view, or moving to another song, ends it.
 */
export function useWordsOnce(current: number) {
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    setAt((was) => (was === current ? was : null));
  }, [current]);
  return { words: at === current, open: () => setAt(current), end: () => setAt(null) };
}
