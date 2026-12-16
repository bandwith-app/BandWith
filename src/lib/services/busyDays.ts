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

/** Marks (busy = true) or frees one of your own days. */
export async function setMyBusyDay(userId: string, day: string, busy: boolean): Promise<{ error: Error | null }> {
  const { error } = busy
    ? await supabase.from('member_busy_days').upsert({ user_id: userId, day }, { onConflict: 'user_id,day', ignoreDuplicates: true })
    : await supabase.from('member_busy_days').delete().eq('user_id', userId).eq('day', day);
  // The free counts change with it.
  clearFreeSlotCache();
  return { error: error ? new Error(error.message) : null };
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
      const { error } = await setMyBusyDay(userId, day, busy);
      if (error) flip(!busy);
      return { busy, error };
    },
    [userId, days],
  );
  return { days, toggle };
}
