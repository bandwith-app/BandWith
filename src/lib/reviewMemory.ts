/**
 * What this device remembers for the store's review card (lib/reviewAsk). Only here, never sent
 * anywhere. A leaf module: the screens that show an error write to it.
 */

export interface ReviewMemory {
  /** Per person (hashed id): the first day this device saw them signed in. */
  first: Record<string, string>;
  /** Every time the store was asked on this device, whoever was signed in. */
  asks: { who: string; version: string; at: number }[];
  /** The last day something failed in front of them. */
  trouble?: string;
}

export const REVIEW_MEMORY_KEY = 'bandwith.review.v1';
export const YEAR_MS = 365 * 86_400_000;

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** The person in the memory, without their id written out. */
export function whoKey(userId: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < userId.length; i++) h = Math.imul(h ^ userId.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}

const empty = (): ReviewMemory => ({ first: {}, asks: [] });

/** Null: the storage can't be read or holds something else, and then nothing is ever asked. */
export function readReviewMemory(): ReviewMemory | null {
  try {
    const raw = localStorage.getItem(REVIEW_MEMORY_KEY);
    if (raw === null) return empty();
    const v = JSON.parse(raw) as Partial<ReviewMemory>;
    if (!v || typeof v.first !== 'object' || !v.first || !Array.isArray(v.asks)) return null;
    return { first: v.first, asks: v.asks, trouble: v.trouble };
  } catch {
    return null;
  }
}

function change(edit: (m: ReviewMemory) => void): boolean {
  const memory = readReviewMemory() ?? empty();
  edit(memory);
  try {
    localStorage.setItem(REVIEW_MEMORY_KEY, JSON.stringify(memory));
    return true;
  } catch {
    return false;
  }
}

/** The first day they were signed in here; kept once. */
export function noteSeen(userId: string, now: Date = new Date()): void {
  const who = whoKey(userId);
  if (readReviewMemory()?.first[who]) return;
  change((m) => {
    m.first[who] = dayKey(now);
  });
}

/** An error, or a save that failed, was put in front of them: not today. */
export function noteTrouble(now: Date = new Date()): void {
  const today = dayKey(now);
  if (readReviewMemory()?.trouble === today) return;
  change((m) => {
    m.trouble = today;
  });
}

/**
 * Written before the store is asked, so an app closed meanwhile doesn't ask twice. The returned
 * function takes it back (the store could not be reached); null: it couldn't be written, don't ask.
 */
export function noteAsk(userId: string, version: string, now: Date = new Date()): (() => void) | null {
  const ask = { who: whoKey(userId), version, at: now.getTime() };
  const written = change((m) => {
    m.asks = [...m.asks.filter((a) => now.getTime() - a.at < 2 * YEAR_MS), ask];
  });
  if (!written) return null;
  return () => {
    change((m) => {
      m.asks = m.asks.filter((a) => !(a.at === ask.at && a.who === ask.who));
    });
  };
}
