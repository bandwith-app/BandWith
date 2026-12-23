/**
 * After Restore purchases: the band the subscription pays for, from the server
 * only (never the plan kept on the device). The store just knows that the
 * account has one; it never moves to the band on screen by itself (243). One
 * bought on another BandWith account comes over with the webhook, a moment
 * later, so the server is asked a few times.
 */
import { answerWithin } from './askTwice';
import { parseEntitlements } from './plans';
import type { Store } from './storePurchase';
import { supabase } from './supabase';

const LOOKS_MS = [0, 2000, 3000, 4000];
/** One look, and all of them: a slow band never holds the answer for ever. */
const LOOK_MS = 4000;
const ALL_MS = 15_000;

async function paidHere(store: Store, bandId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc('bw_band_entitlements', { p_band_id: bandId });
    const e = error ? null : parseEntitlements(data);
    return !!e && e.plan !== 'free' && e.source === store && e.isPayer;
  } catch {
    return false;
  }
}

/** `bandId` when it is on that band, else another of `bandIds`, else null (none of them, as far as we know). */
export function restoredOn(store: Store, bandId: string, bandIds: readonly string[]): Promise<string | null> {
  const ids = [bandId, ...bandIds.filter((id) => id !== bandId)];
  let over = false;
  const looks = async () => {
    for (const ms of LOOKS_MS) {
      if (ms) await new Promise((r) => setTimeout(r, ms));
      if (over) return null;
      const paid = await Promise.all(ids.map((id) => answerWithin(paidHere(store, id), false, LOOK_MS)));
      if (paid.includes(true)) return ids[paid.indexOf(true)];
    }
    return null;
  };
  return answerWithin<string | null>(looks(), null, ALL_MS).finally(() => (over = true));
}
