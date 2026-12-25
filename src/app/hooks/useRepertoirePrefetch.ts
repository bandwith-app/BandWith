import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { onAppResume } from '@/lib/appResume';
import { LIVE_PACK_CHOICE_EVENT, readChoice } from '@/lib/livePackConsent';
import { readRepertoire, refreshKeptRepertoire } from '@/lib/offline/repertoire';
import { keepScores } from '@/lib/score/store';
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
          if (!read || !scoresMay()) continue;
          const kept = await readRepertoire(userId, id);
          const songs = [...new Set((kept?.setlists ?? []).flatMap((s) => s.rows?.map((r) => r.song_id) ?? []))];
          await keepScores(userId, id, songs, scoresMay).catch(() => false);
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
