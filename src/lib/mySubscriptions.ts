/**
 * What the reader pays, for every band, also one they left or no longer run (`bw_my_subscriptions`, 347).
 */
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { answerWithin } from '@/lib/askTwice';
import { parseBilling, type PayerBilling } from '@/lib/plans';

export interface MySubscription extends PayerBilling {
  /** The bands it is for. `member`: the reader is still in it. */
  bands: { id: string; name: string; member: boolean }[];
  /** A test purchase: nobody pays it. */
  test?: boolean;
}

/** Null when the server could not say (offline, or older than 347): nothing is known, which is not "none". */
export async function fetchMySubscriptions(): Promise<MySubscription[] | null> {
  const ask = async (): Promise<MySubscription[] | null> => {
    const { data, error } = await supabase.rpc('bw_my_subscriptions');
    if (error || !Array.isArray(data)) return null;
    return data.flatMap((v: unknown) => {
      const b = parseBilling(v);
      if (!b) return [];
      const bands = (v as { bands?: unknown }).bands;
      return [
        {
          ...b,
          ...((v as { test?: unknown }).test === true ? { test: true } : {}),
          bands: (Array.isArray(bands) ? bands : []).flatMap((x: { id?: unknown; name?: unknown; member?: unknown } | null) =>
            typeof x?.id === 'string' ? [{ id: x.id, name: typeof x.name === 'string' ? x.name : '', member: x.member === true }] : [],
          ),
        },
      ];
    });
  };
  try {
    return await answerWithin(ask(), null);
  } catch {
    return null;
  }
}

/** Read again when `key` changes; [] until the server answers. */
export function useMySubscriptions(key: unknown): MySubscription[] {
  const [subs, setSubs] = useState<MySubscription[]>([]);
  useEffect(() => {
    let alive = true;
    void fetchMySubscriptions().then((s) => alive && s && setSubs(s));
    return () => {
      alive = false;
    };
  }, [key]);
  return subs;
}
