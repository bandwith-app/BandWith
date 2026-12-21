import { useSyncExternalStore } from 'react';

/**
 * Quotes whose gig failed to confirm in this session (review H1 of the Dec 20
 * block 7 work). An accepted quote's gig is tentative until someone confirms
 * it, which is normal, not a failure: "Not confirmed yet" turns red, with Try
 * again, only after a confirm actually failed here ("Confirm & open gig", or
 * a deposit recorded without the gig being confirmed). A later confirm that
 * works clears it.
 */
const failed = new Set<string>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function markQuoteConfirmFailed(quoteId: string | number): void {
  const id = String(quoteId);
  if (failed.has(id)) return;
  failed.add(id);
  emit();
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
