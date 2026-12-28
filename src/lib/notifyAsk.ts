/**
 * When BandWith asks for the notification permission (walk L5): after a line that says why, at the first
 * moment it matters (joined a band, made a gig or a rehearsal), else on the second day. "Not now": again
 * only at the next such moment, or from Settings; twice at most. Kept per device, as the permission is.
 */
const KEY = 'bw:notify-ask';
export const NOTIFY_MOMENT_EVENT = 'bw:notify-moment';

interface Kept {
  /** The first day it could have been asked. */
  since?: string;
  moment?: boolean;
  /** How many times "Not now". */
  no?: number;
}

const read = (): Kept => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') as Kept;
  } catch {
    return {};
  }
};
const write = (next: Kept) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage unavailable: asked at the next moment only
  }
};

/** Joined a band, or made a gig or a rehearsal. */
export function noteNotifyMoment(): void {
  write({ ...read(), moment: true });
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(NOTIFY_MOMENT_EVENT));
}

/** Why it may be asked now; null: not now. `today`: YYYY-MM-DD on this device. */
export function notifyAskDue(today: string): 'moment' | 'day' | null {
  const k = read();
  if (!k.since) write({ ...k, since: today });
  if ((k.no ?? 0) >= 2) return null;
  if (k.moment) return 'moment';
  return !k.no && !!k.since && today > k.since ? 'day' : null;
}

export function notifyNotNow(): void {
  const k = read();
  write({ ...k, moment: false, no: (k.no ?? 0) + 1 });
}
