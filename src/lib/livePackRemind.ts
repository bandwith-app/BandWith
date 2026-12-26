/**
 * When an admin's "Remind" (Offline: 4 of 5 ready) can work (12-20 #247).
 *
 * The server's bw_live_pack_remind (migrations 170 + 198) answers false, with
 * no reason, when the gig is not between its today and 7 days from it
 * (bw_live_pack_window_events: up to 7 days after the later of the band's day
 * and the database's, UTC; since 339 the next night of a rehearsal that
 * repeats, which is the date its page is opened on) and for a second reminder to the
 * same member for the same gig within 6 hours. The app works out the same
 * rule so it never offers a button that can only fail.
 *
 * The last reminder's time lives in the member's notifications, which the
 * admin's app can't read: this device keeps the time of each reminder it sent.
 */

const DAY_MS = 86_400_000;
const WINDOW_DAYS = 7;
export const REMIND_GAP_MS = 6 * 3_600_000;

const STAMP_PREFIX = 'bw-live-pack-remind:';
const stampKey = (eventId: string, userId: string) => `${STAMP_PREFIX}${eventId}:${userId}`;

const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const dayMs = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** The first day Remind works for a gig on `eventDate` (YYYY-MM-DD): 7 days before. */
export function remindOpensOn(eventDate: string): string {
  return isoDay(dayMs(eventDate) - WINDOW_DAYS * DAY_MS);
}

export type RemindState =
  | { kind: 'open' }
  /** More than 7 days before the gig: it works from `from` (YYYY-MM-DD). */
  | { kind: 'early'; from: string }
  /** Reminded at `at` (ISO), less than 6 hours ago. */
  | { kind: 'reminded'; at: string }
  /** The gig's day has passed (for the server): nothing to remind. */
  | { kind: 'closed' };

export function remindState({ eventDate, now = new Date(), last, after }: { eventDate?: string | null; now?: Date; last?: string | null; /** A night of the same series that comes before this one. */ after?: string | null }): RemindState {
  const date = /^\d{4}-\d{2}-\d{2}/.exec(eventDate || '')?.[0];
  if (date && !Number.isNaN(dayMs(date))) {
    // The server's today: the database's current_date (UTC).
    const today = isoDay(now.getTime());
    const next = after && !Number.isNaN(dayMs(after)) ? isoDay(dayMs(after) + DAY_MS) : '';
    const from = next > remindOpensOn(date) ? next : remindOpensOn(date);
    if (today < from) return { kind: 'early', from };
    if (today > date) return { kind: 'closed' };
  }
  if (last) {
    const t = Date.parse(last);
    if (!Number.isNaN(t) && now.getTime() - t < REMIND_GAP_MS && t <= now.getTime() + 60_000) return { kind: 'reminded', at: last };
  }
  return { kind: 'open' };
}

/** The time this device last reminded `userId` about `eventId` (ISO), or null. */
export function lastRemindAt(eventId: string, userId: string): string | null {
  try {
    return localStorage.getItem(stampKey(eventId, userId));
  } catch {
    return null;
  }
}

/** Keeps a reminder sent now (or `at`); older ones are dropped on the way. */
export function recordRemind(eventId: string, userId: string, at: Date = new Date()): string {
  const iso = at.toISOString();
  try {
    // Only the last 6 hours matter: drop older stamps so they don't pile up.
    const old: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(STAMP_PREFIX)) continue;
      const t = Date.parse(localStorage.getItem(k) || '');
      if (Number.isNaN(t) || at.getTime() - t >= REMIND_GAP_MS) old.push(k);
    }
    old.forEach((k) => localStorage.removeItem(k));
    localStorage.setItem(stampKey(eventId, userId), iso);
  } catch {
    /* storage full or blocked: the button just shows again */
  }
  return iso;
}
