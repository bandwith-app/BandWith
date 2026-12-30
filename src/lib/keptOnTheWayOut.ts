import React from 'react';
import { dismissAppToast, showAppToast } from '@/lib/appToast';
import { useUnsavedGuard } from '@/lib/unsavedGuard';

/** The message of the last one left: it goes when a new song is open again. */
let left: string | undefined;

/**
 * A new song typed and not added yet has one rule for every way out (walk A12): the X, Back, Escape, the
 * side bar, a notification. What is typed waits on the device, and a message says where it comes back.
 * Only an explicit Discard drops it.
 */
export function useKeptOnTheWayOut({
  open,
  waits,
  value,
  store,
  close,
  message,
}: {
  open: boolean;
  /** Something typed that the device can keep (a picked file can't: that way out still asks). */
  waits: boolean;
  /** What is typed: a change of it is stored at once, so no way out finds the device full too late. */
  value: unknown;
  /** Writes it on the device now; false when it can't. */
  store: () => boolean;
  close: () => void;
  message: () => string;
}) {
  const [full, setFull] = React.useState(false);
  const typed = JSON.stringify(value);
  React.useEffect(() => {
    if (open && waits) setFull(!store());
  }, [open, waits, typed, store]);
  const keeps = waits && !full;

  /** Added, sent or thrown away: nothing waits. */
  const done = React.useRef(false);
  const latest = React.useRef({ keeps, message });
  if (open) latest.current = { keeps, message };

  // A move elsewhere while it is open: it goes, and the move goes on.
  useUnsavedGuard(open && keeps, (proceed) => {
    close();
    proceed();
  });

  const gone = React.useRef(!open);
  React.useEffect(() => {
    if (!open) return;
    gone.current = false;
    done.current = false;
    dismissAppToast(left);
    return () => {
      gone.current = true;
      // After the commit: a page only drawn again is not gone.
      queueMicrotask(() => {
        // Already on the device, stored as it was typed: nothing is written after the form has gone.
        const { keeps: kept, message: say } = latest.current;
        if (gone.current && kept && !done.current) left = showAppToast(say(), 'info');
      });
    };
  }, [open]);

  return { keeps, done: React.useCallback(() => void (done.current = true), []) };
}
