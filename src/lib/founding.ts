/**
 * Founding bands (paid plans L6, plan §0.4, migration 220). The server
 * decides (`bw_founder_status`, the band's admins only): whether the band can
 * get the founding price now, the end of its founding window, and whether the
 * caller gets the founding Bandleader price. No prices here: checkout picks
 * the founder offering (L7).
 */
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { longDate, offerDate } from '@/lib/planText';
import type { Entitlements } from '@/lib/plans';

export interface FounderStatus {
  /** The founding price is available to this band now. */
  founder: boolean;
  /** The partner band (Pro forever, nothing to buy). */
  partner: boolean;
  /** End of the founding window, while it is open or kept. */
  windowUntil: string | null;
  /** The caller gets the founding Bandleader price. */
  bandleaderFounder: boolean;
  /** Before the plans start: what the band will get as it is now (313), or null. Days, "YYYY-MM-DD"; `freeUntil` is the last free one. */
  upcoming?: { founding: boolean; startsOn: string; freeUntil: string } | null;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export function parseFounderStatus(v: unknown): FounderStatus | null {
  if (!isObj(v)) return null;
  return {
    founder: v.founder === true,
    partner: v.partner === true,
    windowUntil: typeof v.window_until === 'string' && v.window_until ? v.window_until : null,
    bandleaderFounder: v.bandleader_founder === true,
    upcoming: parseUpcoming(v.upcoming),
  };
}

function parseUpcoming(v: unknown): FounderStatus['upcoming'] {
  if (!isObj(v) || typeof v.starts_on !== 'string' || typeof v.free_until !== 'string') return null;
  return { founding: v.founding === true, startsOn: v.starts_on, freeUntil: v.free_until };
}

/**
 * Before the plans start (owner, Dec 23): what this band gets, as it is now. The
 * founding price needs a rehearsal or gig before the start; the free months are for
 * every band of someone who signed up before it.
 */
export function foundingPromise(status: FounderStatus | null | undefined): { title: string; body: string } | null {
  const up = status?.upcoming;
  if (!up) return null;
  const date = longDate(up.freeUntil);
  return up.founding
    ? {
        title: t('The founding price is yours'),
        body: t('Pro is free for this band until {date}. Choose a plan by then and the founding price stays for as long as the plan is active.', { date }),
      }
    : {
        title: t('Pro is free for this band until {date}', { date }),
        body: t('Create a rehearsal or gig before {date} to get the founding price too.', { date: longDate(up.startsOn) }),
      };
}

/**
 * The founding lines for Settings → Plan, or null. In the window (the band on
 * its founding grant): Pro free until the date, the price kept if a plan is
 * chosen before it. After it, on a plan bought at the founding price: kept
 * while the plan stays active.
 */
export function founderLines(status: FounderStatus | null | undefined, ent: Entitlements | null | undefined, now: Date): { title: string; body: string } | null {
  if (!status?.founder || !ent?.enforced || !ent.isAdmin) return null;
  const until = status.windowUntil ? Date.parse(status.windowUntil) : NaN;
  // 12-20 #174: a plan paid inside the window already has the founding price.
  const paid = ent.source === 'paddle' || ent.source === 'apple' || ent.source === 'google';
  if (!paid && !Number.isNaN(until) && until > now.getTime()) {
    return {
      title: t('Founding band'),
      body:
        ent.source === 'grant'
          ? t('Pro is free until {date}. Choose a plan by then and the founding price stays for as long as the plan is active.', { date: offerDate(status.windowUntil!) })
          : t('Choose a plan by {date} and the founding price stays for as long as the plan is active.', { date: offerDate(status.windowUntil!) }),
    };
  }
  return { title: t('Founding band'), body: t('Your plan keeps the founding price for as long as it stays active.') };
}

/**
 * 12-20 #174 (migration 280): what the checkout says about the price. Inside
 * the founding months a founding band can subscribe at the founding price; the
 * payment starts at once and ends the free months, so it is said before
 * paying (Terms §6, the stores charge when the purchase is confirmed).
 */
export function founderCheckoutNote(
  offering: 'founder' | 'standard',
  status: FounderStatus | null | undefined,
  ent: Pick<Entitlements, 'source'> | null | undefined,
  now: Date,
): string {
  if (offering !== 'founder') return t('The price and any taxes show before you pay.');
  const until = status?.windowUntil ? Date.parse(status.windowUntil) : NaN;
  if (status?.founder && ent?.source === 'grant' && !Number.isNaN(until) && until > now.getTime()) {
    return t('The founding price stays for as long as you subscribe. Subscribing ends the free months: the first payment is today. The price and any taxes show before you pay.');
  }
  return t('Your founding price applies. The price and any taxes show before you pay.');
}

export async function fetchFounderStatus(bandId: string): Promise<FounderStatus | null> {
  try {
    const { data, error } = await supabase.rpc('bw_founder_status', { p_band_id: bandId });
    return error ? null : parseFounderStatus(data);
  } catch {
    return null;
  }
}

/** The band's founding status for an admin (null while loading, off or none). */
export function useFounderStatus(bandId: string | null | undefined, enabled: boolean, key: unknown = null): FounderStatus | null {
  const [status, setStatus] = useState<FounderStatus | null>(null);
  useEffect(() => {
    let alive = true;
    setStatus(null);
    if (!enabled || !bandId) return;
    void fetchFounderStatus(bandId).then((s) => alive && setStatus(s));
    return () => {
      alive = false;
    };
  }, [bandId, enabled, key]);
  return status;
}
