/**
 * One sync pass at a time across the tabs of this device (final audit H2: two
 * tabs sent the same waiting gig, and the slower one deleted it). The browser's
 * own lock: it goes with its tab, so a closed or crashed one leaves nothing.
 *
 * Not the queue's lock ('bw:offline_queue'): that one is taken inside a pass.
 */
const PASS_LOCK = 'bw:offline_pass';

/** Refused by the same tab for this long, that tab is stuck (a send with no answer, a suspended page). */
export const STUCK_PASS_MS = 120_000;

const lockManager = (): LockManager | null => {
  try {
    return (typeof navigator !== 'undefined' && navigator.locks) || null;
  } catch {
    return null;
  }
};

/** Asked again within this (a waiting change is looked at every minute), it is the same wait. */
const SAME_WAIT_MS = 90_000;
/** The tab that refused us, since when and until when, with no pass of ours in between. */
let refusedBy: { tab: string | undefined; since: number; last: number } | null = null;

const holder = async (locks: LockManager): Promise<string | undefined> => {
  try {
    return (await locks.query()).held?.find((l) => l.name === PASS_LOCK)?.clientId;
  } catch {
    return undefined;
  }
};

/** Asks for the lock and answers as soon as it is known: its release, or null when another tab has it. */
const ask = (locks: LockManager, options: LockOptions): Promise<(() => void) | null> =>
  new Promise((resolve, reject) => {
    locks
      .request(PASS_LOCK, options, (lock) => {
        if (!lock) {
          resolve(null);
          return undefined;
        }
        return new Promise<void>((release) => resolve(release));
      })
      // After the answer: taken over by another tab (this one was stuck). Nothing to do.
      .catch(reject);
  });

/**
 * The release of the pass lock, or null: another tab is sending. `waitMs`: wait
 * for it that long. Without the browser's locks a pass runs as it always did.
 */
export async function takePass(waitMs = 0): Promise<(() => void) | null> {
  const locks = lockManager();
  if (!locks) return () => {};
  try {
    let release = await ask(locks, { ifAvailable: true });
    if (!release && waitMs > 0) {
      const over = new AbortController();
      const timer = setTimeout(() => over.abort(), waitMs);
      release = await ask(locks, { signal: over.signal }).catch((error) => {
        if (over.signal.aborted) return null;
        throw error;
      });
      clearTimeout(timer);
    }
    if (!release) {
      const tab = await holder(locks);
      const now = Date.now();
      const waiting = refusedBy && refusedBy.tab === tab && now - refusedBy.last <= SAME_WAIT_MS ? refusedBy.since : now;
      refusedBy = { tab, since: waiting, last: now };
      // Taken over: what it was sending may go twice, which the server's ids make harmless.
      if (now - waiting >= STUCK_PASS_MS) release = await ask(locks, { steal: true });
    }
    if (release) refusedBy = null;
    return release;
  } catch (error) {
    console.warn('[SyncQueue] no lock across tabs:', error);
    return () => {};
  }
}
