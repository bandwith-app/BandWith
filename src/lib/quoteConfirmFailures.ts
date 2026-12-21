import { useSyncExternalStore } from 'react';
import { supabase } from '@/lib/supabase';

/**
 * Quotes whose gig failed to confirm in this session (review H1 of the Dec 20
 * block 7 work). An accepted quote's gig is tentative until someone confirms
 * it, which is normal, not a failure: "Not confirmed yet" turns red, with Try
 * again, only after a confirm actually failed here ("Confirm & open gig", or
 * a deposit recorded without the gig being confirmed). A later confirm that
 * works clears it; so does a gig read that shows it confirmed or played, and
 * a change of account (round 2, L-2).
 *
 * The kind: 'retry' (the confirm failed: Try again can work) or 'open' (the gig
 * is not tentative, a cancelled one say: a retry cannot fix it, so the row
 * offers Open gig).
 */
export type QuoteConfirmFailureKind = 'retry' | 'open';
const failed = new Map<string, QuoteConfirmFailureKind>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function markQuoteConfirmFailed(quoteId: string | number, kind: QuoteConfirmFailureKind = 'retry'): void {
  const id = String(quoteId);
  if (failed.get(id) === kind) return;
  failed.set(id, kind);
  emit();
}

/** L-2: a gig read that shows the gig confirmed or played: no failure to show. */
export function noteQuoteGigStatus(quoteId: string | number, status: string | null | undefined): void {
  const s = String(status || '').toLowerCase();
  if (s === 'confirmed' || s === 'completed') clearQuoteConfirmFailed(quoteId);
}

/** L-2: another account must not see this one's failures. */
export function clearAllQuoteConfirmFailed(): void {
  if (failed.size === 0) return;
  failed.clear();
  emit();
}

let authUserId: string | null | undefined;
try {
  if (typeof (supabase?.auth as { onAuthStateChange?: unknown } | undefined)?.onAuthStateChange === 'function') {
    supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user?.id ?? null;
      if (authUserId !== undefined && next !== authUserId) clearAllQuoteConfirmFailed();
      authUserId = next;
    });
  }
} catch {
  /* demo / test clients without auth events */
}

export function clearQuoteConfirmFailed(quoteId: string | number): void {
  if (failed.delete(String(quoteId))) emit();
}

export function isQuoteConfirmFailed(quoteId: string | number): boolean {
  return failed.has(String(quoteId));
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

/** True while the last confirm of this quote's gig, in this session, failed. */
export function useQuoteConfirmFailed(quoteId: string | number): boolean {
  const id = String(quoteId);
  return useSyncExternalStore(subscribe, () => failed.has(id), () => false);
}

/** The kind of the failure (null: none). */
export function useQuoteConfirmFailure(quoteId: string | number): QuoteConfirmFailureKind | null {
  const id = String(quoteId);
  return useSyncExternalStore(subscribe, () => failed.get(id) ?? null, () => null);
}
