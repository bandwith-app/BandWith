import { useSyncExternalStore } from 'react';
import { clockTime, dateName, t } from './i18n';

/**
 * When this phone last heard from the band's data (offline phase 1; owner,
 * 12-11: "contents up to date to the last connection available"). Noted on
 * every database read that comes back, at most every 30 s, and kept across
 * starts; the offline bar says it, so what's on screen is honest about its age.
 */
export const LAST_SYNCED_KEY = 'bw-last-synced-at';
const EVERY_MS = 30_000;

let cached: number | null | undefined;
const listeners = new Set<() => void>();

export const lastSyncedAt = (): number | null => {
  if (cached !== undefined) return cached;
  try {
    const n = Number(localStorage.getItem(LAST_SYNCED_KEY));
    cached = Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    cached = null;
  }
  return cached;
};

const note = (now: number) => {
  const last = lastSyncedAt();
  if (last !== null && now - last < EVERY_MS) return;
  cached = now;
  try {
    localStorage.setItem(LAST_SYNCED_KEY, String(now));
  } catch {
    /* storage not available: memory only */
  }
  listeners.forEach((l) => l());
};

const isDatabaseRead = (input: RequestInfo | URL): boolean => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  return url.includes('/rest/v1/');
};

/** The client's fetch, noting the time of every database answer that came back. */
export const syncedFetch =
  (inner: typeof fetch, now: () => number = Date.now): typeof fetch =>
  async (input, init) => {
    const res = await inner(input, init);
    if (res.ok && isDatabaseRead(input)) note(now());
    return res;
  };

/** "7:05 PM" (today), "yesterday 8:30 AM", or "Dec 2": short, the bar is one line on a closed Duo. */
export const updatedWhen = (at: number, now: number = Date.now()): string => {
  const d = new Date(at);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(new Date(now)) - day(d)) / 86_400_000);
  if (days <= 0) return clockTime(d);
  if (days === 1) return t('yesterday {time}', { time: clockTime(d) });
  return dateName(d, { month: 'short', day: 'numeric' });
};

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useLastSynced = (): number | null => useSyncExternalStore(subscribe, lastSyncedAt, lastSyncedAt);

/** Tests only. */
export const resetLastSyncedForTests = () => {
  cached = undefined;
};
