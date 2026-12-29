import { useCallback, useEffect, useMemo, useState } from 'react';
import { getCacheKey, getOfflineItem, setOfflineItem } from '@/lib/offline/storage';
import { LIVE_OUTBOX_EVENT } from '@/lib/liveOutbox';
import { earliestOn } from '@/lib/nextNight';
import { ofNightKey, withMine, type NightRow } from '@/lib/oneNight';
import { useGivenAnswers } from '@/lib/rowAnswer';
import { listNightAnswers, NIGHTS_CHANGED, waitingNights } from '@/lib/services/nightAnswers';
import { supabase } from '@/lib/supabase';

interface Repeating {
  id?: string | null;
  is_recurring?: boolean | null;
  start_time?: string | null;
  time?: string | null;
}
const NONE: NightRow[] = [];

/**
 * The nights somebody can't make, of the rehearsals that repeat (355): the server's, kept for no signal, and over
 * them what was said on this device, its Undo still open or on its way.
 */
export function useNights(userId: string | undefined, events: readonly Repeating[] | null | undefined, refresh?: unknown): NightRow[] {
  const ids = useMemo(() => (events ?? []).filter((e) => e.is_recurring && e.id && !String(e.id).startsWith('offline_')).map((e) => String(e.id)).sort().join(), [events]);
  const [rows, setRows] = useState<NightRow[]>(NONE);
  const [asked, setAsked] = useState(0);
  const again = useCallback(() => setAsked((n) => n + 1), []);
  const cacheKey = getCacheKey(userId, 'global', 'event_nights');

  useEffect(() => {
    if (!userId) return setRows(NONE);
    let here = true;
    getOfflineItem<NightRow[]>(cacheKey).then((kept) => here && kept && setRows((now) => (now === NONE ? kept : now))).catch(() => {});
    return () => { here = false; };
  }, [userId, cacheKey]);

  useEffect(() => {
    if (!userId || !ids) return;
    let current = true;
    void listNightAnswers(ids.split(','), earliestOn(new Date())).then(({ data }) => {
      if (!current || !data) return;
      setRows(data);
      setOfflineItem(cacheKey, data).catch(() => {});
    });
    return () => { current = false; };
  }, [userId, ids, asked, refresh, cacheKey]);

  useEffect(() => {
    if (!userId || !ids) return;
    let burst: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(burst); burst = setTimeout(again, 400); };
    const channel = supabase.channel(`nights-${Math.random().toString(36).slice(2, 9)}`).on('postgres_changes', { event: '*', schema: 'public', table: 'event_night_answers' }, soon).subscribe();
    window.addEventListener(NIGHTS_CHANGED, soon);
    window.addEventListener('online', soon);
    return () => {
      clearTimeout(burst);
      void supabase.removeChannel(channel);
      window.removeEventListener(NIGHTS_CHANGED, soon);
      window.removeEventListener('online', soon);
    };
  }, [userId, ids, again]);

  // Mine, from the tap.
  const given = useGivenAnswers();
  const [outbox, setOutbox] = useState(0);
  useEffect(() => {
    const changed = () => setOutbox((n) => n + 1);
    window.addEventListener(LIVE_OUTBOX_EVENT, changed);
    return () => window.removeEventListener(LIVE_OUTBOX_EVENT, changed);
  }, []);
  return useMemo(() => {
    if (!userId) return NONE;
    const starts = new Map((events ?? []).map((e) => [String(e.id), e.start_time ?? e.time ?? null]));
    const now = Object.entries(given).flatMap(([id, g]): NightRow[] => {
      const at = ofNightKey(id);
      return at ? [{ event_id: at.eventId, user_id: userId, night: at.night, answer: g.answer === 'no' ? 'declined' : 'confirmed', start_time: starts.get(at.eventId) ?? null }] : [];
    });
    const mine = [...waitingNights(userId), ...now];
    return mine.length ? withMine(rows, mine) : rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `outbox`: what waits on this device changed
  }, [rows, given, outbox, userId, events]);
}
