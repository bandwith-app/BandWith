import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { onAppResume } from '@/lib/appResume';
import { LIVE_PACK_CHOICE_EVENT, readChoice, waitsForWifi } from '@/lib/livePackConsent';
import { keepRepertoire, readRepertoire, refreshKeptRepertoire, savedOrder } from '@/lib/offline/repertoire';
import { getSetlist } from '@/lib/services/songs';
import { SETLIST_ORDER_SAVED } from '@/lib/setlistOrderSaved';
import { keepRepertoireScores, keepRepertoireStaff, scoresKeptSince } from '@/lib/score/ahead';
import { onConnectionChange } from '@/lib/connection';

/**
 * Each band's songs, lyrics and setlists are kept up to date on this device,
 * so Repertoire and every setlist open offline even if they weren't opened
 * there before (partner, Dec 23: a setlist missing offline). In a browser too
 * (journeys, Dec 26: a musician who opens BandWith there at the venue), only
 * the text, when the page has nothing else to do, and not with Save-Data on.
 * The band in use first.
 * Text only (under 1 MB for 700 songs), so it doesn't wait for "Automatic
 * download" (Settings → Offline & live), which is about gigs and recordings;
 * "Wi-Fi only" is still respected.
 *
 * The digital scores (320) of those setlists are files: they come after, and
 * only with "Automatic download" on. A song put in a setlist after its gig was
 * downloaded has its score at the venue too.
 */
const savesData = (): boolean => !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
/** When the page has nothing else to do (Safari can't say: a moment later). */
const idle = (): Promise<void> =>
  new Promise((go) => (typeof window.requestIdleCallback === 'function' ? void window.requestIdleCallback(() => go(), { timeout: 10_000 }) : void setTimeout(go, 200)));

/** An order saved from Live: the setlist kept here has it at once, not at the next round hours later. */
async function keepOrder(userId: string, bandIds: string[], setlistId: string): Promise<void> {
  for (const id of bandIds) {
    if (!(await readRepertoire(userId, id))?.setlists.some((s) => s.id === setlistId)) continue;
    const at = Date.now();
    const { data } = await getSetlist(setlistId);
    const kept = data && (await readRepertoire(userId, id));
    if (kept) await keepRepertoire(userId, id, { ...kept, setlists: kept.setlists.map((s) => (s.id === setlistId ? { ...s, ...savedOrder(s, (data.songs ?? []).map(({ song: _song, ...r }) => r), at) } : s)) });
    return;
  }
}

export function useRepertoirePrefetch(userId: string | null | undefined, bandIds: string[] | null, inUse?: string | null) {
  const busy = useRef(false);
  /** The Wi-Fi came back during a round, which may have left things out. */
  const once = useRef(false);
  const key = bandIds ? bandIds.slice().sort((a, b) => Number(b === inUse) - Number(a === inUse) || (a < b ? -1 : 1)).join(',') : '';
  useEffect(() => {
    if (!userId || !key) return;
    const app = Capacitor.isNativePlatform();
    let alive = true;
    const scoresMay = () => {
      return app && alive && readChoice(userId).auto && navigator.onLine !== false && !waitsForWifi(userId);
    };
    const run = async () => {
      if (busy.current || navigator.onLine === false || waitsForWifi(userId) || (!app && savesData())) return;
      busy.current = true;
      once.current = false;
      // "Delete all" meanwhile: no band's scores come down any more in this round.
      const kept = scoresKeptSince(userId);
      try {
        for (const id of key.split(',')) {
          if (!app) await idle();
          if (!alive || waitsForWifi(userId)) return;
          await refreshKeptRepertoire(userId, id).catch(() => false);
          if (!app && alive && !waitsForWifi(userId)) await keepRepertoireStaff(userId, id).catch(() => false);
          if (scoresMay() && kept()) await keepRepertoireScores(userId, id, () => scoresMay() && kept()).catch(() => false);
        }
      } finally {
        busy.current = false;
        if (once.current && alive) void run();
      }
    };
    const again = () => void run();
    const ordered = (e: Event) => {
      const id = (e as CustomEvent<{ setlistId?: string }>).detail?.setlistId;
      if (id) void keepOrder(userId, key.split(','), id).catch(() => undefined);
    };
    window.addEventListener(SETLIST_ORDER_SAVED, ordered);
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
      window.removeEventListener(SETLIST_ORDER_SAVED, ordered);
      window.removeEventListener(LIVE_PACK_CHOICE_EVENT, again);
    };
  }, [userId, key]);
}
