import { useEffect, useRef } from 'react';
import { Capacitor } from '@capacitor/core';
import { onAppResume } from '@/lib/appResume';
import { onConnectionChange } from '@/lib/connection';
import { LIVE_PACK_REFRESH_EVENT, packRowFromItem, upcomingOccurrences, type LivePackItem } from '@/lib/livePack';
import { askTonight, runLivePackPrefetch, type PrefetchEvent } from '@/lib/livePackStore';
import { LIVE_PACK_CHOICE_EVENT, hasAnswered, readChoice, waitsForWifi, writeChoice } from '@/lib/livePackConsent';
import { readProfileAuto } from '@/lib/livePackStatus';
import { t } from '@/lib/i18n';
import { isFlagOn, useFlag } from '@/lib/appFlags';

const isOnline = () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false);

/**
 * App open, resume and back online (plan §3.2): tidy the live packs (24 h
 * after the event, bands left; cancelled, declined, out of the lineup: on the
 * web too, whenever online), then, in the native apps and only after the
 * person said yes, download the gigs and rehearsals of the next 7 days.
 * A silent push (170) refreshes the event it names at once. "Keep it
 * automatic" chosen on another device (profiles.live_pack_auto) counts here.
 */
type PrefetchSource = LivePackItem & { band_id?: string; is_recurring?: boolean; recurrence_rule?: unknown };

/**
 * The app's band events with a setlist, as the prefetch reads them on `now`.
 * A repeating rehearsal is in the app's list once, on its first date: it
 * comes down for its next date still on (Codex review 12-13 A11). Built at
 * each run, so a resume after midnight moves a series to its new next date.
 */
export function prefetchListFrom(events: PrefetchSource[], now: Date = new Date()): PrefetchEvent[] {
  return upcomingOccurrences(
    events.filter((e) => !!e.eventId && !!e.band_id && !!e.setlistId && !!e.date),
    now,
  ).map((e) => ({
    eventId: e.eventId!,
    bandId: e.band_id,
    date: (e.date || '').slice(0, 10),
    eventType: e.eventType,
    // The type alone never decides (wizard gigs are wedding, club…, A1).
    status: e.status,
    setlistId: e.setlistId,
    row: packRowFromItem(e),
  }));
}

/** How often it is seen whether tonight's gig is due to be asked about: soon enough for the pause between two songs. */
const LOOK_MS = 15_000;

export function useLivePackPrefetch(
  events: PrefetchSource[],
  userId: string | null | undefined,
  /** null while the band list loads. */
  bandIds: string[] | null,
) {
  // Switched off (app_flags live_pack, docs/flags.md): no downloads ahead of
  // time, a running download stops. The tidy-up (old copies moved in, expired
  // packs and bands left removed) always runs, and open / resume still brings
  // a pack already on this phone up to date (partial, no new data). The
  // server sends no silent push while off (170).
  const on = useFlag('live_pack');
  // Status is in the key: a quote confirmed (same id, date, setlist) comes
  // down at once, not at the next resume.
  const key = `${on ? 1 : 0}#${userId ?? ''}#${bandIds ? bandIds.slice().sort().join(',') : '?'}#${events
    .filter((e) => !!e.eventId && !!e.band_id && !!e.setlistId && !!e.date)
    .map((e) => `${e.eventId}@${e.date}@${e.setlistId}@${e.status ?? ''}@${e.is_recurring ? JSON.stringify(e.recurrence_rule ?? null) : ''}`)
    .join('|')}`;
  const ref = useRef({ events, bandIds });
  ref.current = { events, bandIds };
  // Online now: navigator.onLine, kept current by the online / offline events.
  const online = useRef(isOnline());
  useEffect(() => {
    const up = () => (online.current = true);
    const down = () => (online.current = false);
    online.current = isOnline();
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    const run = (force?: string[], wifiBack = false) =>
      void runLivePackPrefetch({
        userId,
        bandIds: ref.current.bandIds,
        events: prefetchListFrom(ref.current.events, new Date()),
        online: online.current,
        // Downloads ahead of time: the native apps only. The web still tidies.
        ahead: Capacitor.isNativePlatform(),
        unknownTitle: t('Unknown Song'),
        // A silent push (sent only while on) refreshes these at once.
        force,
        wifiBack,
        downloads: on,
        keepGoing: () => isFlagOn('live_pack'),
      }).catch(() => undefined);
    const again = () => run();
    const refresh = (e: Event) => {
      const id = (e as CustomEvent).detail?.eventId ?? (e as Event & { eventId?: string }).eventId;
      run(id ? [String(id)] : undefined);
    };
    const timer = window.setTimeout(again, 1500);
    const offResume = onAppResume(again);
    // "Wi-Fi only": what waited comes down when the Wi-Fi is back.
    const offConnection = onConnectionChange(() => readChoice(userId).wifiOnly && !waitsForWifi(userId) && run(undefined, true));
    window.addEventListener('online', again);
    window.addEventListener(LIVE_PACK_CHOICE_EVENT, again);
    window.addEventListener(LIVE_PACK_REFRESH_EVENT, refresh);
    return () => {
      window.clearTimeout(timer);
      offResume();
      offConnection();
      window.removeEventListener('online', again);
      window.removeEventListener(LIVE_PACK_CHOICE_EVENT, again);
      window.removeEventListener(LIVE_PACK_REFRESH_EVENT, refresh);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Tonight's gig, with the app in front all evening: a score added after "ready" is noticed (askTonight says when).
  useEffect(() => {
    if (!userId || !on) return;
    let timer: number | undefined;
    const look = () => void askTonight({ userId, events: prefetchListFrom(ref.current.events), unknownTitle: t('Unknown Song') }).catch(() => undefined);
    // In the background nothing is asked: the timer stops too.
    const front = () => {
      window.clearInterval(timer);
      if (document.visibilityState === 'visible') timer = window.setInterval(look, LOOK_MS);
    };
    front();
    document.addEventListener('visibilitychange', front);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', front);
    };
  }, [userId, on]);

  // Answered "keep it automatic" on another device: this one follows.
  useEffect(() => {
    if (!userId || !on || hasAnswered(readChoice(userId))) return;
    let alive = true;
    void readProfileAuto(userId).then((auto) => {
      if (alive && auto && !hasAnswered(readChoice(userId))) writeChoice(userId, { ...readChoice(userId), auto: true });
    });
    return () => {
      alive = false;
    };
  }, [userId, on]);
}
