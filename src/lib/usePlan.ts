/**
 * The band's plan and limits on the device (paid plans P1). Same pattern as
 * `flags.ts`: memory, then the device, then `bw_band_entitlements`, asked
 * again at most every 10 minutes, on resume, and right after the server
 * refused something because of a limit (`invalidatePlan`).
 *
 * Unknown (offline, first launch, not a member) is null: the app then never
 * blocks anything; the server decides (P2).
 *
 * Kept per account and per band (Codex review F17, 12-13): on a shared phone
 * or tablet the next person never sees the previous one's plan details
 * (admin, payer, source). AuthContext names the account (`setPlanUser`) and
 * forgets every stored plan at sign-out (`forgetPlans`).
 */
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { onAppResume } from '@/lib/appResume';
import { entitlementsRow, parseEntitlements, type Entitlements } from '@/lib/plans';

const TTL_MS = 10 * 60_000;
const PREFIX = 'bw-plan:';
/** The signed-in account; without one nothing is kept on the device. */
let planUser: string | null = null;
/** Signed out, until an account is named again. */
let signedOut = false;
/** Bumped when the account changes: an answer asked for the previous one is dropped. */
let generation = 0;
const storeKey = (bandId: string) => (planUser ? `${PREFIX}${planUser}:${bandId}` : null);
const cache = new Map<string, { at: number; ent: Entitlements }>();
const inflight = new Map<string, { ask: number; p: Promise<Entitlements | null> }>();
/** Every question has its number; an answer older than the one already in is dropped (walk 12-28, N1). */
let asks = 0;
const answered = new Map<string, number>();
/** `bandId` null: every band (the account changed). */
const listeners = new Set<(bandId: string | null, ent: Entitlements | null) => void>();

const readStored = (bandId: string): Entitlements | null => {
  const key = storeKey(bandId);
  if (!key) return null;
  try {
    return parseEntitlements(JSON.parse(localStorage.getItem(key) || 'null'));
  } catch {
    return null;
  }
};

/** Stored plans to drop: every one, or (keep set) all but this account's. */
const dropStored = (keep: string | null) => {
  try {
    const own = keep ? `${PREFIX}${keep}:` : null;
    Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '')
      .filter((k) => k.startsWith(PREFIX) && (!own || !k.startsWith(own)))
      .forEach((k) => localStorage.removeItem(k));
  } catch {
    /* storage blocked: nothing kept anyway */
  }
};

const resetMemory = () => {
  cache.clear();
  inflight.clear();
  answered.clear();
  generation += 1;
  listeners.forEach((l) => l(null, null));
};

/**
 * The account signed in on this device (null: none). Another account drops
 * the previous one's plans, in memory and on the device; the same account
 * keeps them (offline next launch). Older builds' band-only keys always go.
 */
export function setPlanUser(userId: string | null | undefined): void {
  const next = userId || null;
  if (next) signedOut = false;
  dropStored(next);
  if (next === planUser) return;
  planUser = next;
  resetMemory();
}

/** Sign-out: no plan of any account stays on the device. */
export function forgetPlans(): void {
  signedOut = true;
  planUser = null;
  dropStored(null);
  resetMemory();
}

/**
 * Is this account's session over (signed out, or another account in)? What is
 * about it is then not asked for. No account named yet counts as not over.
 */
export const sessionOver = (userId?: string | null): boolean => signedOut || (!!userId && !!planUser && userId !== planUser);

/** The account these plans are of (planArrival keeps its notes by it too). */
export const planAccount = (): string | null => planUser;

/** The newest known plan for a band (memory, then the device), without asking the server. */
export const knownPlan = (bandId: string | null | undefined): Entitlements | null =>
  !bandId ? null : cache.get(bandId)?.ent ?? readStored(bandId);

export async function fetchBandPlan(bandId: string, force = false): Promise<Entitlements | null> {
  // Signed out: the server would only refuse, and nothing of the band is asked for.
  if (signedOut) return null;
  const hit = cache.get(bandId);
  if (!force && hit && Date.now() - hit.at < TTL_MS) return hit.ent;
  // Forced (a payment, a refusal): one already out was asked before that, its answer may be the old plan.
  const running = force ? undefined : inflight.get(bandId);
  if (running) return running.p;
  const asked = generation;
  const ask = ++asks;
  const p = (async () => {
    try {
      const { data, error } = await supabase.rpc('bw_band_entitlements', { p_band_id: bandId });
      // Asked for an account that has signed out since: not this one's answer.
      if (asked !== generation) return knownPlan(bandId);
      const ent = error ? null : parseEntitlements(data);
      if (!ent || ask < (answered.get(bandId) ?? 0)) return knownPlan(bandId);
      answered.set(bandId, ask);
      cache.set(bandId, { at: Date.now(), ent });
      const key = storeKey(bandId);
      try {
        if (key) localStorage.setItem(key, JSON.stringify(entitlementsRow(ent)));
      } catch {
        /* storage blocked: memory only */
      }
      listeners.forEach((l) => l(bandId, ent));
      return ent;
    } catch {
      return asked === generation ? knownPlan(bandId) : null;
    } finally {
      if (inflight.get(bandId)?.ask === ask) inflight.delete(bandId);
    }
  })();
  inflight.set(bandId, { ask, p });
  return p;
}

/** Ask the server again now (after a `BW_PLAN_LIMIT` refusal, or a purchase). */
export function invalidatePlan(bandId: string | null | undefined): Promise<Entitlements | null> {
  if (!bandId) return Promise.resolve(null);
  cache.delete(bandId);
  return fetchBandPlan(bandId, true);
}

/** The band's plan: the known one at once, refreshed from the server. */
export function usePlan(bandId: string | null | undefined): Entitlements | null {
  const [ent, setEnt] = useState<Entitlements | null>(() => knownPlan(bandId));
  useEffect(() => {
    setEnt(knownPlan(bandId));
    if (!bandId) return;
    let alive = true;
    const load = () =>
      void fetchBandPlan(bandId).then((e) => {
        if (alive) setEnt(e);
      });
    load();
    const onChange = (id: string | null, e: Entitlements | null) => {
      if (!alive) return;
      if (id === bandId) setEnt(e);
      // Another account: nothing of the previous one shows, this one's is asked.
      else if (id === null) {
        setEnt(null);
        load();
      }
    };
    listeners.add(onChange);
    const offResume = onAppResume(load);
    return () => {
      alive = false;
      listeners.delete(onChange);
      offResume();
    };
  }, [bandId]);
  return ent;
}

/** Test helper. */
export const __resetPlanCache = () => {
  signedOut = false;
  cache.clear();
  inflight.clear();
  answered.clear();
};
