import { useEffect, useRef } from 'react';
import { HERE_MS, inView } from '@/lib/chatRead';
import { isInFront, touchedWithin } from '@/lib/someoneHere';

/** On screen for this long, in one go: seen, not a row that runs past. */
const SEEN_MS = 1000;
const LOOK_MS = 250;

/**
 * Looking at the list is enough (Antonio, Dec 27; before, opening it marked nothing, UX audit B-16). The rows that
 * were really on screen for a second, with the app in front and somebody there (as for a chat, chatRead.ts), are
 * told in one go once one leaves the list: closed, a page in front of it, the app to the background. Never while it
 * is open, so what is new keeps its mark under the eyes. A row that was never reached stays new.
 *
 * `rows`: the ones still new, each with the ids it stands for; on screen each is a [data-notice] with its id.
 */
export function useSeenRows(onScreen: boolean, rows: readonly { id: string; ids: string[] }[], onSeen?: (ids: string[]) => void): void {
  const now = useRef({ rows, onSeen });
  now.current = { rows, onSeen };
  useEffect(() => {
    if (!onScreen) return;
    const since = new Map<string, number>();
    const seen = new Map<string, string[]>();
    const look = () => {
      if (!isInFront() || !touchedWithin(HERE_MS)) return since.clear();
      const fresh = now.current.rows.filter((r) => !seen.has(r.id));
      if (!fresh.length) return;
      const els = new Map([...document.querySelectorAll<HTMLElement>('[data-notice]')].map((el) => [el.dataset.notice, el]));
      const at = Date.now();
      for (const { id, ids } of fresh) {
        const el = els.get(id);
        if (!el || !inView(el)) since.delete(id);
        else if (!since.has(id)) since.set(id, at);
        else if (at - since.get(id)! >= SEEN_MS) seen.set(id, ids);
      }
    };
    const tell = () => {
      const ids = [...seen.values()].flat();
      seen.clear();
      since.clear();
      if (ids.length) now.current.onSeen?.(ids);
    };
    const away = () => {
      if (!isInFront()) tell();
    };
    const every = setInterval(look, LOOK_MS);
    document.addEventListener('visibilitychange', away);
    return () => {
      clearInterval(every);
      document.removeEventListener('visibilitychange', away);
      tell();
    };
  }, [onScreen]);
}
