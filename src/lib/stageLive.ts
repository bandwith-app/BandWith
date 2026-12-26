/**
 * Stage mode live sync ("follow the leader"), the parts without React or
 * Supabase so they can be tested.
 *
 * The band admin's app sends a StageLiveState on the gig's private Realtime
 * channel (migration 085) whenever they move to another song or reorder the
 * setlist. Every other app in Stage mode applies the newest state. "Newest"
 * is a Lamport clock (`seq`), not wall time, so two phones with different
 * clocks still agree; ties go to the larger sender id.
 */

/** Realtime topic of a gig's Stage mode channel (see migration 085). */
export const stageTopic = (eventId: string) => `stage:event:${eventId}`;
/**
 * The gig's clock topic (migration 191): every band member may broadcast here,
 * so a member's clock pings reach the leader (the stage topic is admin-only).
 */
export const stageClockTopic = (eventId: string) => `stage-clock:event:${eventId}`;

export interface StageLiveState {
  /** Lamport clock: one more than the highest seq the sender had seen. */
  seq: number;
  /** Random id of the sending app (one per Stage mode session). */
  from: string;
  /** setlist_songs row id of the current song, or null before the first song. */
  songId: string | null;
  /** Live order of setlist_songs row ids, or null when the saved order stands. */
  order: string[] | null;
  /** Songs struck off for tonight (row ids): shown crossed out, Prev / Next skip them. */
  skipped?: string[];
  /** The current song was removed from the setlist and the band is still on it: what a phone without its row needs to show it. */
  removed?: RemovedSong;
  /** The current song was removed and put back while the band was on it: the row it had. `songId` is its new one. */
  back?: string;
}

export interface RemovedSong {
  /** songs.id. */
  songId: string;
  title: string;
  /** The key it had in this setlist. */
  key?: string;
  setNumber?: number;
}

const parseRemoved = (v: unknown): RemovedSong | null => {
  const p = v as Record<string, unknown> | null;
  if (!p || typeof p !== 'object' || typeof p.songId !== 'string' || !p.songId || typeof p.title !== 'string') return null;
  return {
    songId: p.songId,
    title: p.title.slice(0, 200),
    ...(typeof p.key === 'string' && p.key.length <= 8 ? { key: p.key } : {}),
    ...(typeof p.setNumber === 'number' && Number.isInteger(p.setNumber) ? { setNumber: p.setNumber } : {}),
  };
};

/** Start of the clock floor below (2024-01-01 UTC). */
const SEQ_EPOCH_MS = Date.UTC(2024, 0, 1);

/**
 * Next seq for a sender: one more than the newest it has seen, and never
 * below the time in tenths of a second since 2024 (fits the 4 bytes of the
 * Bluetooth state until 2037). A leader that reopens Stage mode or restarts
 * the app forgets its old seq; the floor keeps its new states newer than
 * the ones the band already has, so members keep following.
 */
export const nextSeq = (last: number | null | undefined, now: number = Date.now()) =>
  Math.min(0xffffffff, Math.max((last ?? 0) + 1, Math.floor((now - SEQ_EPOCH_MS) / 100)));

/**
 * A leader's clock measured further off than this (either way) is not taken:
 * that phone's states never count, and the member says the times are far
 * apart (main session's rule). Within it, seqs are judged with the offset.
 */
export const MAX_CLOCK_OFFSET_MS = 5 * 60_000;
/** The offset if it may be used, else null (see MAX_CLOCK_OFFSET_MS). */
export const usableOffset = (offset: number) => (Math.abs(offset) <= MAX_CLOCK_OFFSET_MS ? offset : null);

/** How far a seq may run ahead of this phone's clock (a leader's clock not measured yet): 5 minutes. */
export const SEQ_AHEAD_MAX = 3_000;
/** With the leader's clock measured, how far a seq may run beyond it: 30 seconds (Claude on #280). */
export const SEQ_AHEAD_MEASURED = 300;

/**
 * A seq that could come from a leader's clock. One far ahead (say 0xFFFFFFFF)
 * is made up: it would win over every real state for the rest of the gig.
 * Bluetooth states can be made by anyone with the band key, so they're checked.
 */
export const seqPlausible = (seq: number, now: number = Date.now(), ahead: number = SEQ_AHEAD_MAX) =>
  seq <= Math.floor((now - SEQ_EPOCH_MS) / 100) + ahead;

/** True when `next` should replace `current` (it is newer). */
export const isNewer = (next: Pick<StageLiveState, 'seq' | 'from'>, current: Pick<StageLiveState, 'seq' | 'from'> | null) =>
  !current || next.seq > current.seq || (next.seq === current.seq && next.from > current.from);

/** Checks a broadcast payload; anything malformed is dropped. */
export const parseStageState = (payload: unknown): StageLiveState | null => {
  if (!payload || typeof payload !== 'object') return null;
  const p = payload as Record<string, unknown>;
  if (typeof p.seq !== 'number' || !Number.isFinite(p.seq) || p.seq < 0) return null;
  if (typeof p.from !== 'string' || !p.from) return null;
  if (p.songId !== null && typeof p.songId !== 'string') return null;
  if (p.order !== null && !(Array.isArray(p.order) && p.order.length <= 500 && p.order.every((x) => typeof x === 'string'))) {
    return null;
  }
  const skipped =
    Array.isArray(p.skipped) && p.skipped.length <= 500 && p.skipped.every((x) => typeof x === 'string') ? (p.skipped as string[]) : null;
  const removed = p.songId ? parseRemoved(p.removed) : null;
  return {
    seq: p.seq,
    from: p.from,
    songId: (p.songId as string | null) ?? null,
    order: (p.order as string[] | null) ?? null,
    ...(skipped && skipped.length ? { skipped } : {}),
    ...(removed ? { removed } : {}),
    ...(p.songId && typeof p.back === 'string' && p.back && p.back !== p.songId ? { back: p.back } : {}),
  };
};

/**
 * `songs` in the live `order`: songs named in the order come first, in that
 * order; songs it doesn't know (added since) keep their saved place after them.
 */
export function applyOrder<T extends { id?: string }>(songs: T[], order: string[] | null): T[] {
  if (!order || order.length === 0) return songs;
  const byId = new Map<string, T>();
  songs.forEach((s) => s.id && byId.set(s.id, s));
  const out: T[] = [];
  const used = new Set<string>();
  for (const id of order) {
    const s = byId.get(id);
    if (s && !used.has(id)) {
      out.push(s);
      used.add(id);
    }
  }
  songs.forEach((s) => {
    if (!s.id || !used.has(s.id)) out.push(s);
  });
  return out;
}

/**
 * `now`, with the songs of `before` it no longer has still in their place (after the song they
 * followed): the setlist as it was seen, for the song that comes after one just removed.
 */
export function keepPlaces<T extends { id?: string }>(before: readonly T[], now: readonly T[]): T[] {
  const out = now.slice();
  before.forEach((s, i) => {
    if (!s.id || out.some((o) => o.id === s.id)) return;
    const prev = i > 0 ? out.findIndex((o) => o.id === before[i - 1].id) : -1;
    out.splice(prev + 1, 0, s);
  });
  return out;
}

/** Same ids in the same order. */
export const sameOrder = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/** `list` with the item at `from` moved to `to`. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export interface SetlistRowRef {
  id: string;
  songId: string;
  setNumber?: number;
}

/**
 * setlist_songs rows to save for a new order. Positions run 1..n across the
 * whole setlist (as replaceSetlistSongs writes them) and each slot keeps its
 * set number, so sets keep their size when a song moves across them (as in
 * the setlist editor). `saved` is the setlist in its saved order.
 */
export function reorderRows(setlistId: string, saved: SetlistRowRef[], ordered: SetlistRowRef[]) {
  const slotSets = saved.map((s) => s.setNumber ?? 1);
  return ordered.map((s, i) => ({
    id: s.id,
    setlist_id: setlistId,
    song_id: s.songId,
    position: i + 1,
    set_number: slotSets[i] ?? s.setNumber ?? 1,
  }));
}

/** Index of the current song, falling back to the first song. */
export const indexOf = (songs: { id?: string }[], songId: string | null) => {
  if (!songId) return 0;
  const i = songs.findIndex((s) => s.id === songId);
  return i < 0 ? 0 : i;
};

/**
 * The next song from `from` in direction `delta` that isn't struck off; `from`
 * itself when there is none (the end of the set, or all the rest struck).
 */
export function stepOver(songs: { id?: string }[], from: number, delta: number, skipped: ReadonlySet<string>): number {
  const dir = delta < 0 ? -1 : 1;
  let steps = Math.abs(delta) || 1;
  let i = from;
  let last = from;
  while (steps > 0) {
    i += dir;
    if (i < 0 || i >= songs.length) return last;
    const id = songs[i]?.id;
    if (id && skipped.has(id)) continue;
    last = i;
    steps -= 1;
  }
  return last;
}
