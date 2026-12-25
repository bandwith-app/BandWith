import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { onAppResume } from '@/lib/appResume';
import { LIVE_PACK_CHOICE_EVENT, readChoice } from '@/lib/livePackConsent';
import { refreshKeptRepertoire, REPERTOIRE_MAX_AGE_MS } from '@/lib/offline/repertoire';
import { keepRepertoireScores } from '@/lib/score/ahead';
import { onCellular } from '@/lib/connection';

/**
 * The apps: each band's songs, lyrics and setlists are kept up to date on
 * this phone, so Repertoire and every setlist open offline even if they
 * weren't opened there before (partner, Dec 23: a setlist missing offline).
 * Text only (under 1 MB for 700 songs), so it doesn't wait for "Automatic
 * download" (Settings → Offline & live), which is about gigs and recordings;
 * "Wi-Fi only" is still respected.
 *
 * The digital scores (320) of those setlists are files: they come after, and
 * only with "Automatic download" on. A song put in a setlist after its gig was
 * downloaded has its score at the venue too.
 */
export function useRepertoirePrefetch(userId: string | null | undefined, bandIds: string[] | null) {
  const busy = useRef(false);
  /** Band → when all its scores were last here. */
  const scoresAt = useRef(new Map<string, number>());
  const key = bandIds ? bandIds.slice().sort().join(',') : '';
  useEffect(() => {
    if (!userId || !key || !Capacitor.isNativePlatform()) return;
    let alive = true;
    const scoresMay = () => {
      const c = readChoice(userId);
      return alive && c.auto && navigator.onLine !== false && !(c.wifiOnly && onCellular());
    };
    const run = async () => {
      const choice = readChoice(userId);
      if (busy.current || navigator.onLine === false || (choice.wifiOnly && onCellular())) return;
      busy.current = true;
      try {
        for (const id of key.split(',')) {
          if (!alive) return;
          const read = await refreshKeptRepertoire(userId, id).catch(() => false);
          // All here since the setlists were last read: not looked at again for a while.
          if (!scoresMay() || (!read && Date.now() - (scoresAt.current.get(id) ?? -Infinity) < REPERTOIRE_MAX_AGE_MS)) continue;
          if (await keepRepertoireScores(userId, id, scoresMay).catch(() => false)) scoresAt.current.set(id, Date.now());
          else scoresAt.current.delete(id);
        }
      } finally {
        busy.current = false;
      }
    };
    const again = () => void run();
    // After the screens' own loads.
    const timer = window.setTimeout(again, 6000);
    const offResume = onAppResume(again);
    window.addEventListener('online', again);
    window.addEventListener(LIVE_PACK_CHOICE_EVENT, again);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      offResume();
      window.removeEventListener('online', again);
      window.removeEventListener(LIVE_PACK_CHOICE_EVENT, again);
    };
  }, [userId, key]);
}
