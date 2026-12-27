import { useEffect, useState } from 'react';

/** What waited on this phone, on its way to the server right now: the offline queue, Live's changes, the rehearsal notes. */
const going = new Map<() => void, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

/** No answer, and nothing gone, for this long: it is lost, no longer said as sending. */
const LOST_MS = 60_000;
const since = (over: () => void) => {
  clearTimeout(going.get(over));
  going.set(over, setTimeout(over, LOST_MS));
};

/** Said as sending until it is over, whatever comes of it. */
export function whileSending<T>(run: Promise<T>): Promise<T> {
  const over = () => {
    clearTimeout(going.get(over));
    if (going.delete(over)) tell();
  };
  since(over);
  tell();
  run.then(over, over);
  return run;
}

/** One of them went: what is being sent goes on, however long the queue. */
export const oneWent = () => [...going.keys()].forEach(since);

/** A look at the queue that sends nothing is over sooner than this: nothing blinks for it. */
const SEEN_MS = 400;

/** Something is being sent now. */
export function useSending(): boolean {
  const [sending, setSending] = useState(false);
  useEffect(() => {
    let timer: number | undefined;
    const look = () => {
      if (going.size > 0) timer ??= window.setTimeout(() => setSending(true), SEEN_MS);
      else {
        window.clearTimeout(timer);
        timer = undefined;
        setSending(false);
      }
    };
    look();
    listeners.add(look);
    return () => {
      window.clearTimeout(timer);
      listeners.delete(look);
    };
  }, []);
  return sending;
}
