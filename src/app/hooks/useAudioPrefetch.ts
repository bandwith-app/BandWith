import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { supabase } from '@/lib/supabase';
import { cachedAudio, downloadAudio } from '@/lib/regiaAudio';
import { noteSavedAudio } from '@/lib/savedAudioBands';
import { onConnectionChange } from '@/lib/connection';
import { LIVE_PACK_CHOICE_EVENT, waitsForWifi } from '@/lib/livePackConsent';
import { localToday, prefetchSetlistIds, type PrefetchEvent } from '@/lib/audioPrefetch';

const isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);

/**
 * When the app opens with internet: the phone of whoever can be the stage
 * manager (an admin, or the member named on a gig: `userId`) downloads the song
 * files of the setlists of its confirmed gigs and rehearsals in the next few days
 * (lib/audioPrefetch), so the stage manager plays them with no signal. Native apps only
 * (the files go to the app's own storage; on the web the gig's
 * "Download audio" button does it). One file at a time; once per set of gigs,
 * and again when the internet comes back. With "Wi-Fi only" on, never on mobile data.
 */
export function useAudioPrefetch(events: PrefetchEvent[], isAdmin: (bandId?: string) => boolean, userId?: string | null) {
  const native = Capacitor.isNativePlatform();
  const ids = native ? prefetchSetlistIds(events, isAdmin, localToday(), undefined, userId) : [];
  const key = ids.join('|');
  const idsRef = useRef(ids);
  idsRef.current = ids;
  const bandOf = useRef(new Map<string | undefined, string | undefined>());
  bandOf.current = new Map(events.map((e) => [e.setlistId, e.band_id]));
  const done = useRef<string | null>(null);
  const running = useRef(false);
  /** A pass asked for while one runs (the gigs changed): runs after it. */
  const again = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    if (!key) return;
    let stopped = false;
    const run = async () => {
      if (running.current) {
        again.current = run;
        return;
      }
      if (stopped || !isOnline() || waitsForWifi(userId) || done.current === key) return;
      running.current = true;
      try {
        const { data, error } = await supabase.from('setlist_songs').select('setlist_id, song:songs(audio_url)').in('setlist_id', idsRef.current);
        if (error || !data) return;
        /** Every band that plays it: a link can be of two. */
        const bands = new Map<string, Set<string | undefined>>();
        for (const r of data as { setlist_id?: string; song?: { audio_url?: string | null } | null }[]) {
          const ref = r.song?.audio_url;
          if (ref) bands.set(ref, (bands.get(ref) ?? new Set()).add(bandOf.current.get(r.setlist_id)));
        }
        const refs = [...bands.keys()];
        const have = await cachedAudio(refs);
        const note = async (ref: string) => {
          for (const b of bands.get(ref)!) await noteSavedAudio([ref], b);
        };
        for (const ref of have) await note(ref);
        let offline = false;
        for (const ref of refs) {
          if (stopped) return;
          if (have.has(ref)) continue;
          if (waitsForWifi(userId)) return;
          const result = await downloadAudio(ref, undefined, [...bands.get(ref)!][0]);
          if (result.ok) await note(ref);
          if (!result.ok && result.reason === 'offline') offline = true;
        }
        // Fetched (or the links are broken: the gig's card says why). Lost
        // internet midway: the next 'online' tries again.
        if (!offline && !stopped) done.current = key;
      } catch {
        /* next time */
      } finally {
        running.current = false;
        const next = again.current;
        again.current = null;
        if (next) void next();
      }
    };
    const timer = window.setTimeout(() => void run(), 0);
    const back = () => void run();
    window.addEventListener('online', back);
    window.addEventListener(LIVE_PACK_CHOICE_EVENT, back);
    const offConnection = onConnectionChange(back);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      window.removeEventListener('online', back);
      window.removeEventListener(LIVE_PACK_CHOICE_EVENT, back);
      offConnection();
    };
  }, [key, userId]);
}
