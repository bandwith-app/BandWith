import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { onAppResume } from '@/lib/appResume';
import { LIVE_PACK_CHOICE_EVENT, readChoice } from '@/lib/livePackConsent';
import { refreshKeptRepertoire } from '@/lib/offline/repertoire';
import { onCellular } from './useLivePackPrefetch';

/**
 * The apps, with "Automatic download" on (Settings → Offline & live): each
 * band's songs, lyrics and setlists are brought up to date on this phone once
 * a day, so Repertoire opens offline even if it wasn't opened there before.
 * Text only: recordings come down when someone asks.
 */
export function useRepertoirePrefetch(userId: string | null | undefined, bandIds: string[] | null) {
  const busy = useRef(false);
  const key = bandIds ? bandIds.slice().sort().join(',') : '';
  useEffect(() => {
    if (!userId || !key || !Capacitor.isNativePlatform()) return;
    let alive = true;
    const run = async () => {
      const choice = readChoice(userId);
      if (busy.current || !choice.auto || navigator.onLine === false || (choice.wifiOnly && onCellular())) return;
      busy.current = true;
      try {
        for (const id of key.split(',')) {
          if (!alive) return;
          await refreshKeptRepertoire(userId, id).catch(() => false);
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
