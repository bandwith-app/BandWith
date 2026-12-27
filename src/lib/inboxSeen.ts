import { atLeast, seenAs, type InboxRow, type Seen } from './inboxClear';

/**
 * The notifications opened or dealt with on this phone that the server may not
 * show as such yet (owner, Dec 22: the number stayed after the tap). A list
 * asked for before the tap still says "unread", and so does every list after a
 * save that failed. Kept per account, also after a reload: each list is shown
 * with them applied, and what wasn't saved is sent again with the next one.
 */
interface Entry {
  how: Seen;
  /** When it was opened. */
  at: string;
  /** Asks for an answer? Missing: the row wasn't in the list (opened by its push). */
  asks?: boolean;
  /** The row can get more news in place: which were seen (heldAt, inboxClear.ts). */
  held?: string;
  /** Saved: gone once a list asked for later has arrived. */
  saved?: number;
}

export interface SeenRow {
  id: string;
  asks?: boolean;
  how?: Seen;
  held?: string;
}

/** More came into the row after what was seen of it: it is new again. */
const moreSince = (held: string | undefined, now: string | undefined): boolean =>
  !!held && !!now && held !== now && Date.parse(now) >= Date.parse(held);

const KEY = 'bw.inboxSeen.';
const CAP = 300;
const byUser = new Map<string, Map<string, Entry>>();

function onDisk(userId: string): Map<string, Entry> {
  const map = new Map<string, Entry>();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY + userId) ?? '[]') as unknown;
    if (Array.isArray(raw)) for (const [id, e] of raw as [string, Entry][]) if (typeof id === 'string' && e?.at) map.set(id, e);
  } catch {
    /* unreadable or blocked: this visit only */
  }
  return map;
}

function entriesOf(userId: string): Map<string, Entry> {
  let map = byUser.get(userId);
  if (!map) byUser.set(userId, (map = onDisk(userId)));
  return map;
}

function store(userId: string): void {
  // Over what is there: another tab's taps, not saved yet, stay.
  const all = onDisk(userId);
  for (const [id, e] of entriesOf(userId)) {
    const there = all.get(id);
    if (there && there.how !== e.how && atLeast(there.how, e.how)) continue; // Opened or answered there.
    if (e.saved !== undefined) all.delete(id);
    else all.set(id, e);
  }
  const open = [...all].slice(-CAP);
  try {
    if (open.length) localStorage.setItem(KEY + userId, JSON.stringify(open));
    else localStorage.removeItem(KEY + userId);
  } catch {
    /* full or blocked: this visit only */
  }
}

/** Seen, opened or dealt with (`how`, or a row's own): from now on, whatever an older list says. */
export function noteSeen(userId: string, rows: readonly SeenRow[], every: Seen, at = new Date().toISOString()): void {
  const map = entriesOf(userId);
  for (const { id, asks, how = every, held } of rows) {
    const had = map.get(id);
    if (had && atLeast(had.how, how) && !moreSince(had.held, held)) continue;
    map.set(id, { how, at: had?.at ?? at, ...(asks === undefined ? {} : { asks }), ...(held ? { held } : {}) });
  }
  store(userId);
}

/** The rows as this phone knows them. */
export function withSeen<T extends InboxRow & { created_at?: string }>(userId: string, rows: readonly T[]): T[] {
  const map = entriesOf(userId);
  return rows.map((n) => {
    const e = map.get(n.id);
    return e && !moreSince(e.held, n.created_at) ? seenAs(n, e.how, e.at) : n;
  });
}

/** Opened here: the server's count may still hold them. */
export const seenIds = (userId: string): string[] => [...entriesOf(userId).keys()];

/** What still has to be saved. */
export const unsavedSeen = (userId: string): Array<{ id: string } & Entry> =>
  [...entriesOf(userId)].filter(([, e]) => e.saved === undefined).map(([id, e]) => ({ id, ...e }));

/** These are saved, as `how` (dealt with meanwhile, or seen again with more in it: that still has to go). */
export function markSaved(userId: string, ids: readonly string[], how: Seen, held?: string, now = Date.now()): void {
  const map = entriesOf(userId);
  for (const id of ids) {
    const e = map.get(id);
    if (e && e.how === how && e.held === held) map.set(id, { ...e, saved: now });
  }
  store(userId);
}

/** A list asked for at `asked` has arrived: what was saved before that is in it. */
export function forgetSaved(userId: string, asked: number): void {
  const map = entriesOf(userId);
  for (const [id, e] of map) if (e.saved !== undefined && e.saved < asked) map.delete(id);
}

export const __resetInboxSeenForTest = (): void => byUser.clear();
