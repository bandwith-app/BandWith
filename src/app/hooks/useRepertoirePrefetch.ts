import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { onAppResume } from '@/lib/appResume';
import { LIVE_PACK_CHOICE_EVENT, readChoice, waitsForWifi } from '@/lib/livePackConsent';
import { refreshKeptRepertoire } from '@/lib/offline/repertoire';
import { keepRepertoireScores, scoresKeptSince } from '@/lib/score/ahead';
import { onConnectionChange } from '@/lib/connection';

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
  /** The Wi-Fi came back during a round, which may have left things out. */
  const once = useRef(false);
  const key = bandIds ? bandIds.slice().sort().join(',') : '';
  useEffect(() => {
    if (!userId || !key || !Capacitor.isNativePlatform()) return;
    let alive = true;
    const scoresMay = () => {
      return alive && readChoice(userId).auto && navigator.onLine !== false && !waitsForWifi(userId);
    };
    const run = async () => {
      if (busy.current || navigator.onLine === false || waitsForWifi(userId)) return;
      busy.current = true;
      once.current = false;
      // "Delete all" meanwhile: no band's scores come down any more in this round.
      const kept = scoresKeptSince(userId);
      try {
        for (const id of key.split(',')) {
          if (!alive || waitsForWifi(userId)) return;
          await refreshKeptRepertoire(userId, id).catch(() => false);
          if (scoresMay() && kept()) await keepRepertoireScores(userId, id, () => scoresMay() && kept()).catch(() => false);
        }
      } finally {
        busy.current = false;
        if (once.current && alive) void run();
      }
    };
    const again = () => void run();
    // After the screens' own loads.
    const timer = window.setTimeout(again, 6000);
    const offResume = onAppResume(again);
    // "Wi-Fi only": what waited comes when the Wi-Fi is back.
    const offConnection = onConnectionChange(() => {
      if (!readChoice(userId).wifiOnly || waitsForWifi(userId)) return;
      once.current = busy.current;
      again();
    });
    window.addEventListener('online', again);
    window.addEventListener(LIVE_PACK_CHOICE_EVENT, again);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      offResume();
      offConnection();
      window.removeEventListener('online', again);
      window.removeEventListener(LIVE_PACK_CHOICE_EVENT, again);
    };
  }, [userId, key]);
}
