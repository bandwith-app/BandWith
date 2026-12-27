import { useEffect, useState } from 'react';

/** What waited on this phone, on its way to the server right now: the offline queue, Live's changes, the rehearsal notes. */
let going = 0;
const listeners = new Set<() => void>();
const move = (by: number) => {
  going += by;
  listeners.forEach((l) => l());
};

/** Said as sending until it is over, whatever comes of it. */
export function whileSending<T>(run: Promise<T>): Promise<T> {
  move(1);
  const over = () => move(-1);
  run.then(over, over);
  return run;
}

/** A look at the queue that sends nothing is over sooner than this: nothing blinks for it. */
const SEEN_MS = 400;

/** Something is being sent now. */
export function useSending(): boolean {
  const [sending, setSending] = useState(false);
  useEffect(() => {
    let timer: number | undefined;
    const look = () => {
      if (going > 0) timer ??= window.setTimeout(() => setSending(true), SEEN_MS);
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
