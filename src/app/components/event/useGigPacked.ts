import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { onAppResume } from '@/lib/appResume';
import { showAppToast } from '@/lib/appToast';
import { hold, type Held } from '@/lib/heldWrites';
import { isRefusal } from '@/lib/saveAction';
import { userMessage } from '@/lib/userError';
import { useAlive } from '@/lib/useAlive';
import { getCacheKey, getOfflineItem, setOfflineItem } from '@/lib/offline/storage';
import { isOfflineError } from '@/lib/offline/networkErrors';
import { enqueueMutation, getPendingMutations, isTransientSyncError, removeQueuedMutations, subscribeToSyncQueue } from '@/lib/offline/syncQueue';
import { beforeCutoff, SEND_CUTOFF_MS } from '@/lib/offline/repertoireQueue';
import { loadGigPacked, packGear, NOBODY_PACKS, type GigPacked, type PackedRow, type PackTick } from '@/lib/services/gearPacked';

export interface PackedMark {
  packed: boolean;
  /** Who ticked it: 'me', or their name (null: not known). */
  by: 'me' | string | null;
  /** When (ms). */
  at: number | null;
  /** Kept on this phone, not sent yet. */
  waiting: boolean;
}

export interface GigPackedControls {
  /** Who may tick is known (or can't be, with no signal and nothing kept). */
  loaded: boolean;
  may: boolean;
  markOf: (itemId: string) => PackedMark;
  toggle: (itemId: string) => void;
}

/** Changes arriving together cause one reload. */
const SETTLE_MS = 300;

/**
 * What is packed for a gig (310): shown at once, saved as it is tapped, kept on the phone with no
 * signal (the offline queue sends it, also with this page closed), and kept live with whoever else
 * is loading the van.
 */
export function useGigPacked(eventId: string, bandId: string, userId: string | null): GigPackedControls {
  const alive = useAlive();
  const [saved, setSaved] = useState<GigPacked>(NOBODY_PACKS);
  /** This phone's taps, newest per item, until the server has them. */
  const [mine, setMine] = useState<ReadonlyMap<string, PackTick>>(new Map());
  const [waiting, setWaiting] = useState<ReadonlyMap<string, PackTick>>(new Map());
  const [loaded, setLoaded] = useState(false);
  const cacheKey = getCacheKey(userId, bandId, `gig-packed:${eventId}`);

  /** The gig on screen, the reads of it asked, the newest one shown, how many have no answer yet, and its rows as last heard. */
  const now = useRef({ cacheKey: '', asked: 0, shown: 0, open: 0, rows: null as GigPacked | null });

  /** The server's rows: on screen, and on the phone for when there is no signal. */
  const keep = useCallback(
    (next: GigPacked) => {
      now.current.rows = next;
      setSaved(next);
      void setOfflineItem(cacheKey, next);
    },
    [cacheKey],
  );

  const load = useCallback(async () => {
    const gig = now.current;
    const turn = ++gig.asked;
    gig.open += 1;
    const { data } = await loadGigPacked(eventId);
    gig.open -= 1;
    if (!alive.current || gig !== now.current) return;
    setLoaded(true);
    // No answer: what is on screen stays. An older read that comes back late says nothing.
    if (!data || turn < gig.shown) return;
    gig.shown = turn;
    keep(data);
  }, [eventId, keep, alive]);

  useEffect(() => {
    const gig = { cacheKey, asked: 0, shown: 0, open: 0, rows: null as GigPacked | null };
    now.current = gig;
    setLoaded(false);
    setSaved(NOBODY_PACKS);
    setMine(new Map());
    // As this phone last saw it, while the server is asked: on a weak signal that takes long.
    void getOfflineItem<GigPacked>(cacheKey).then((kept) => {
      if (!kept || !alive.current || gig !== now.current || gig.rows) return;
      gig.rows = kept;
      setSaved(kept);
    });
    void load();
    // In a pocket or with no signal the phone misses what the others tick.
    const again = () => void load();
    const stop = onAppResume(again);
    window.addEventListener('online', again);
    return () => {
      stop();
      window.removeEventListener('online', again);
    };
  }, [load, cacheKey, alive]);

  // What waits in the offline queue for this gig; once it goes out, the rows are read again.
  const waited = useRef(0);
  useEffect(() => {
    const ofGig = async () => (await getPendingMutations()).filter((m) => m.type === 'pack_gear' && m.payload?.gigId === eventId).map((m) => m.payload as PackTick);
    const read = () =>
      void ofGig()
        .then(async (before) => {
          let ticks = before;
          const sent = ticks.length < waited.current;
          waited.current = ticks.length;
          // First what the server has now, or a tick just sent would blink off. Another may have
          // been kept meanwhile: the queue is read again.
          if (sent) {
            await load();
            ticks = await ofGig();
            waited.current = ticks.length;
          }
          if (alive.current) setWaiting(new Map(ticks.map((x) => [x.itemId, x])));
        })
        .catch(() => undefined);
    return subscribeToSyncQueue(read);
  }, [eventId, load, alive]);

  // Somebody else ticks: the rows are read again.
  useEffect(() => {
    if (!saved.may) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), SETTLE_MS);
    };
    const channel = supabase
      .channel(`gear-packed-${eventId}-${Math.random().toString(36).slice(2, 8)}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'event_gear_packed', filter: `event_id=eq.${eventId}` }, later)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'event_gear_packed', filter: `event_id=eq.${eventId}` }, later)
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [eventId, saved.may, load]);

  const rows = useMemo(() => new Map(saved.rows.map((r) => [r.inventory_id, r])), [saved]);

  const markOf = useCallback(
    (itemId: string): PackedMark => {
      const tick = mine.get(itemId) ?? waiting.get(itemId);
      const row = rows.get(itemId);
      const by = (r?: PackedRow) => (!r ? null : r.changed_by === userId ? 'me' : r.by_name);
      return tick ? { packed: tick.packed, by: 'me', at: tick.at, waiting: waiting.has(itemId) } : { packed: !!row?.packed, by: by(row), at: row ? Date.parse(row.changed_at) : null, waiting: false };
    },
    [mine, waiting, rows, userId],
  );

  const sending = useRef(new Set<string>());
  const latest = useRef(new Map<string, PackTick>());
  /** On this device from the tap: the app closed before it is saved, it still goes. */
  const held = useRef(new Map<string, Held | null>());
  /** One tick of an item at a time, the last tap last. */
  const send = useCallback(
    async (itemId: string) => {
      if (sending.current.has(itemId)) return;
      sending.current.add(itemId);
      try {
        for (let tick = latest.current.get(itemId); tick; tick = latest.current.get(itemId)) {
          const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
          const answer = offline ? ({ done: false } as const) : await beforeCutoff(packGear(tick), Date.now() + SEND_CUTOFF_MS);
          const error = answer.done ? answer.value.error : null;
          let failed: unknown = null;
          if (!answer.done || isOfflineError(error) || isTransientSyncError(error)) {
            // Sent twice, a tick is harmless: it carries when it was tapped.
            await enqueueMutation('pack_gear', tick, undefined, { owner: userId }).catch((e) => (failed = e));
            if (!failed && alive.current) setWaiting((w) => new Map(w).set(itemId, tick));
          } else if (error) failed = error;
          else {
            const row = answer.value.data;
            // An older tap of it, kept with no signal, has nothing left to say.
            await removeQueuedMutations((m) => m.type === 'pack_gear' && m.payload?.gigId === tick!.gigId && m.payload?.itemId === itemId);
            if (row && alive.current && now.current.cacheKey === cacheKey) {
              const gig = now.current;
              // A read asked before this tick knows nothing of it: it no longer counts, and is asked again.
              gig.shown = ++gig.asked;
              const s = gig.rows ?? { may: true, rows: [] };
              keep({ ...s, rows: [...s.rows.filter((r) => r.inventory_id !== row.inventory_id), row] });
              if (gig.open > 0) void load();
            }
          }
          if (latest.current.get(itemId) !== tick) continue;
          latest.current.delete(itemId);
          held.current.get(itemId)?.done();
          if (failed) {
            showAppToast(isRefusal(failed) ? t('Not saved: you’re no longer on this gig.') : userMessage(failed, t('Not saved')), 'error');
            void load();
          }
          if (!alive.current) return;
          setMine((m) => {
            const next = new Map(m);
            if (next.get(itemId) === tick) next.delete(itemId);
            return next;
          });
        }
      } finally {
        sending.current.delete(itemId);
      }
    },
    [userId, load, keep, cacheKey, alive],
  );

  const toggle = useCallback(
    (itemId: string) => {
      const before = latest.current.get(itemId) ?? mine.get(itemId) ?? waiting.get(itemId);
      const at = Date.now();
      const tap = Math.max(at, (before?.tap ?? 0) + 1, (rows.get(itemId)?.tap ?? 0) + 1);
      const tick: PackTick = { gigId: eventId, itemId, packed: !(before ?? markOf(itemId)).packed, at, tap };
      setLoaded(true); // the rows keep their places from the first tap
      latest.current.set(itemId, tick);
      held.current.set(itemId, hold({ kind: 'tap', key: `gear:${eventId}:${itemId}`, type: 'pack_gear', payload: tick }));
      setMine((m) => new Map(m).set(itemId, tick));
      void send(itemId);
    },
    [eventId, markOf, send, mine, waiting, rows],
  );

  return { loaded, may: saved.may, markOf, toggle };
}
