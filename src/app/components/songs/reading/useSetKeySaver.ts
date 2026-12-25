import React from 'react';
import { showAppToast } from '@/lib/appToast';
import { t } from '@/lib/i18n';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { saveSetlistKey } from '@/lib/services/setlistKeys';

/** A semitone after the other is one change: written once the finger has stopped. */
export const KEY_REST_MS = 600;

/** A key for one setlist: on screen at once, written a moment later; not written, it goes back and says so. */
export function useSetKeySaver(show: (rowId: string, key: string | null) => void, saved?: (rowId: string, key: string | null) => void) {
  const now = React.useRef({ show, saved });
  now.current = { show, saved };
  const waiting = React.useRef(new Map<string, { was: string | null; key: string | null; timer: number }>());
  const line = React.useRef<Promise<void>>(Promise.resolve());

  const send = React.useCallback((rowId: string) => {
    const w = waiting.current.get(rowId);
    if (!w) return;
    window.clearTimeout(w.timer);
    waiting.current.delete(rowId);
    if (w.key === w.was) return;
    line.current = line.current.then(async () => {
      const { error } = await saveSetlistKey(rowId, w.key).catch((e: unknown) => ({ error: e }));
      if (!error) return now.current.saved?.(rowId, w.key);
      // Moved again meanwhile: that one is written from the key the band still has.
      const next = waiting.current.get(rowId);
      if (next) next.was = w.was;
      else now.current.show(rowId, w.was);
      showAppToast(t('Could not change the key in this setlist. Try again.'), 'error');
    });
  }, []);

  React.useEffect(() => {
    const all = waiting.current;
    const flush = () => [...all.keys()].forEach(send);
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [send]);

  return React.useCallback(
    (rowId: string, was: string | null, key: string | null) => {
      if (!getIsNetworkOnline()) {
        showAppToast(t('You’re offline. The key of a setlist is changed for the whole band: try again with a connection.'), 'info');
        return;
      }
      const w = waiting.current.get(rowId);
      if (w) window.clearTimeout(w.timer);
      waiting.current.set(rowId, { was: w ? w.was : was, key, timer: window.setTimeout(() => send(rowId), KEY_REST_MS) });
      now.current.show(rowId, key);
    },
    [send],
  );
}
