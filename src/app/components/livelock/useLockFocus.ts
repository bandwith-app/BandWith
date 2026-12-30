import React from 'react';

/** The keyboard and the screen reader go into the lock's page when it opens, and back where they were after it. */
export function useLockFocus() {
  const ref = React.useRef<HTMLDivElement | null>(null);
  React.useEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    ref.current?.focus({ preventScroll: true });
    // Once the wall around it is down.
    return () => void window.setTimeout(() => was?.isConnected && was !== document.body && was.focus({ preventScroll: true }), 0);
  }, []);
  return ref;
}
