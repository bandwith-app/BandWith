/**
 * Days a member marked busy (owner L2, 12-15; migration 248). A marked day
 * counts as busy all day in the band's free counts (bw_band_free_slots):
 * date pickers, the Calendar day panel, polls. A member writes only their
 * own days; band-mates read them (the "who is free when" grid). No reason is
 * stored.
 */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { clearFreeSlotCache } from '@/lib/bandAvailability';
import { addDaysLocal } from '@/lib/assetStatus';

export interface BusyDay {
  userId: string;
  /** YYYY-MM-DD */
  day: string;
}

/** Busy days between two dates (inclusive), for these people (default: everyone the caller may read). */
export async function listBusyDays(from: string, to: string, userIds?: string[]): Promise<BusyDay[]> {
  let q = supabase.from('member_busy_days').select('user_id, day').gte('day', from).lte('day', to);
  if (userIds?.length) q = q.in('user_id', userIds);
  const { data, error } = await q;
  if (error) throw error;
  return (data || []).map((r: { user_id: string; day: string }) => ({ userId: String(r.user_id), day: String(r.day).slice(0, 10) }));
}

type Changed = (userId: string, days: readonly string[], busy: boolean) => void;
const listeners = new Set<Changed>();
/** My days were marked or freed, from here or from another page: whoever shows them says so at once. */
export function onBusyDaysChanged(fn: Changed): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Marks (busy = true) or frees your own days: one, or a whole time away. */
export async function setMyBusyDays(userId: string, days: readonly string[], busy: boolean): Promise<{ error: Error | null }> {
  if (!days.length) return { error: null };
  const { error } = busy
    ? await supabase.from('member_busy_days').upsert(days.map((day) => ({ user_id: userId, day })), { onConflict: 'user_id,day', ignoreDuplicates: true })
    : await supabase.from('member_busy_days').delete().eq('user_id', userId).in('day', [...days]);
  // The free counts change with it.
  clearFreeSlotCache();
  if (!error) listeners.forEach((l) => l(userId, days, busy));
  return { error: error ? new Error(error.message) : null };
}

/** The most days marked at once. */
export const AWAY_MAX_DAYS = 366;

/** Every day from the first to the last, both included; [] when they are the wrong way round or too many. */
export function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let d = from; d && d <= to; d = addDaysLocal(d, 1)) {
    if (days.length === AWAY_MAX_DAYS) return [];
    days.push(d);
  }
  return days;
}

/** The days marked, as stretches: Aug 3 to Aug 17, Sep 2. */
export function stretches(days: Iterable<string>): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  for (const day of [...days].sort()) {
    const last = out[out.length - 1];
    if (last && addDaysLocal(last.to, 1) === day) last.to = day;
    else if (last?.to !== day) out.push({ from: day, to: day });
  }
  return out;
}

/** Your own busy days in a range, and a toggle that updates them at once (undone on error). */
export function useMyBusyDays(userId: string | undefined, from: string, to: string) {
  const [days, setDays] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (!userId || !from || !to) return;
    let live = true;
    listBusyDays(from, to, [userId])
      .then((rows) => live && setDays(new Set(rows.map((r) => r.day))))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [userId, from, to]);
  useEffect(
    () =>
      onBusyDaysChanged((who, changed, busy) => {
        if (who !== userId) return;
        setDays((prev) => {
          const next = new Set(prev);
          for (const d of changed) {
            if (busy && d >= from && d <= to) next.add(d);
            else if (!busy) next.delete(d);
          }
          return next;
        });
      }),
    [userId, from, to],
  );
  const toggle = useCallback(
    async (day: string): Promise<{ busy: boolean; error: Error | null }> => {
      if (!userId) return { busy: false, error: new Error('signed out') };
      const busy = !days.has(day);
      const flip = (on: boolean) =>
        setDays((prev) => {
          const next = new Set(prev);
          if (on) next.add(day);
          else next.delete(day);
          return next;
        });
      flip(busy);
      const { error } = await setMyBusyDays(userId, [day], busy);
      if (error) flip(!busy);
      return { busy, error };
    },
    [userId, days],
  );
  return { days, toggle };
}
