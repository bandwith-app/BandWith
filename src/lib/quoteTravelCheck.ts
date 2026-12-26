/**
 * A quote whose place changed and whose travel fee nobody has checked since. The form says it, and so do the
 * saved quote and its sending screen. Kept on this device only: the quote itself has no field for it.
 */
import { useSyncExternalStore } from 'react';

const KEY = 'bw:quote-travel-check';
const MAX = 50;
const listeners = new Set<() => void>();

const read = (): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};

export const needsTravelCheck = (quoteId?: string | null): boolean => !!quoteId && read().includes(quoteId);

export function setTravelCheck(quoteId: string | null | undefined, on: boolean): void {
  if (!quoteId || needsTravelCheck(quoteId) === on) return;
  const rest = read().filter((id) => id !== quoteId);
  try {
    localStorage.setItem(KEY, JSON.stringify(on ? [...rest, quoteId].slice(-MAX) : rest));
  } catch {
    /* storage full or off: the form has said it already */
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useTravelCheck = (quoteId?: string | null): boolean => useSyncExternalStore(subscribe, () => needsTravelCheck(quoteId), () => false);
