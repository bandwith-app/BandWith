import { useCallback, useRef, useState } from 'react';

/**
 * Reads something again on demand: `key` goes in the loading effect's list, which calls
 * `ended(read)` when its read is on screen (true) or failed (false). `reload()` ends with it.
 */
export function useReload(): { key: number; reload: () => Promise<boolean>; ended: (read: boolean) => void } {
  const [key, setKey] = useState(0);
  const waiting = useRef<((read: boolean) => void)[]>([]);
  const reload = useCallback(
    () =>
      new Promise<boolean>((ok) => {
        waiting.current.push(ok);
        setKey((k) => k + 1);
      }),
    [],
  );
  const ended = useCallback((read: boolean) => waiting.current.splice(0).forEach((ok) => ok(read)), []);
  return { key, reload, ended };
}
