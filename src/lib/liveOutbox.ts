/**
 * Changes made with no signal during a gig or rehearsal (plan §3.5): my
 * personal notes, suggestions to the band ("Note for the band" included) and
 * the leader's new song order in Stage. Kept on this device, shown at once,
 * sent when back online. Same pattern as the rehearsal notes outbox
 * (rehearsalNotesOutbox.ts), whose changes count in the same "waiting" tag.
 * Every change carries its own id, so sending one twice is harmless. Kept per
 * user under `bw:`, which logout wipes.
 */
import { isNoAnswer, isOfflineError, isServerUnreachable } from './offline/networkErrors';
import type { NoteAnchor, PersonalNote } from './personalNotes';
import type { NightAnswer } from './services/nightAnswers';
import type { PencilMark } from './songPage/pencil';
import { OUTBOX_EVENT, readOutbox, writeOutbox } from './rehearsalNotesOutbox';
import { whileSending } from './sendingNow';

export interface OrderRow {
  id: string;
  setlist_id: string;
  song_id: string;
  position: number;
  set_number: number;
  /** The set's own name and the Spares mark (366), when the setlist has any. */
  set_name?: string | null;
  spare?: boolean;
}

/** A setlist as it was seen, in play order. With `spare` said, its set names and Spares were seen too (366). */
export type OrderSeen = { songId: string; setNumber?: number; id?: string; setName?: string; spare?: boolean };
const TRIED_MAX = 8;
export const seenOf = (rows: OrderRow[]): OrderSeen[] =>
  [...rows].sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position).map((r) => ({
    id: r.id,
    songId: r.song_id,
    setNumber: r.set_number ?? 1,
    ...(r.spare !== undefined ? { setName: r.set_name ?? undefined, spare: r.spare } : {}),
  }));

/**
 * Server problems met by a waiting change (not "no signal"): how many tries,
 * since when. Past the stuck cap it is set aside as not saved.
 */
interface LiveOpTries {
  failedTries?: number;
  firstFailedAt?: string;
}

export type LiveOp = (
  /** A personal note written or edited; `isNew`: not on the server yet. */
  | { kind: 'note'; id: string; songId: string; anchor: NoteAnchor; body: string; isNew?: boolean }
  | { kind: 'noteDelete'; id: string; songId: string }
  /** My pencil on a song (334), all of its changes in one: by mark, as it is now; null: rubbed out. */
  | { kind: 'marks'; songId: string; set: Record<string, Omit<PencilMark, 'id'> | null>; /** Written for the whole band (365), by an admin. */ band?: true }
  /** A suggestion to the band (song_suggestions row, with its own id). */
  | { kind: 'suggestion'; id: string; row: Record<string, unknown> }
  /**
   * The leader's new order; `before`: the order the server had (for the
   * band's summary push, and saved only over it: with `id`, row by row, 188).
   * `sent`: on its way once. `tried`: earlier ones of mine that may have landed, saved over too (setlistOver.ts).
   */
  | { kind: 'order'; setlistId: string; eventId?: string; rows: OrderRow[]; before: OrderSeen[]; tried?: OrderSeen[][]; sent?: boolean }
  /**
   * The key a song is played in, in one setlist only (330): by its row. `was`: the key it had when it was
   * changed; it is written over that one only, or over one of mine that may have landed (`tried`).
   * `sent`: on its way once. `own`, `title`, `set`: to say it in words.
   */
  | { kind: 'setKey'; rowId: string; bandId?: string; title?: string; set?: string; own?: string | null; was: string | null; key: string | null; tried?: (string | null)[]; sent?: boolean }
  /**
   * A tap whose own save is still on its way, or waits for its Undo: what the offline queue takes over
   * (`type`, `payload`) if the app closes before the answer (heldWrites.ts, offline/handOver.ts). Never sent from here.
   */
  | { kind: 'tap'; key: string; type: string; payload: unknown; token?: string }
  /**
   * Something deleted with Undo. `seen`: the updated_at it had, `uses`: what had it: changed by somebody else, or put
   * somewhere since, it is asked again. `anyway`: asked, and deleted whatever changed. `since`: what came meanwhile, to say why.
   */
  | { kind: 'delete'; key: string; what: DeletedWhat; ids: string[]; title: string; seen?: string | null; uses?: DeletedUses; anyway?: true; since?: UsedSince; todo?: DeletedTodo; token?: string }
  /** "I'm free" / "I can't" on a possible date, for the day and time its row showed. */
  | { kind: 'date'; key: string; hold: { eventId: string; date: string; startTime: string | null; endTime: string | null }; answer: 'free' | 'busy'; token?: string }
  /** One night of a repeating rehearsal: can't, or can after all (355). */
  | { kind: 'night'; key: string; night: NightAnswer; token?: string }
) &
  LiveOpTries & {
    /** The page it was made on sends it, or offers its Undo: nobody else does while that page is open (heldWrites.ts). */
    held?: { tab: string; until: number };
  };
export type DeletedWhat = 'song' | 'setlist' | 'gear' | 'kit' | 'todoList' | 'todo' | 'notices' | 'rehearsalNote';
/** What had it when it was deleted ("setlist:…", "gig:…", "kit:…"), and a sum of what was in it (services/deleteUses.ts). */
export type DeletedUses = { by: string[]; inside?: string };
/** Put somewhere since (by name), or what is in it changed. */
export type UsedSince = { by?: string[]; inside?: true };
/** What came in a gig after it was deleted here (offline/gigInside.ts): its new to-dos by name, another setlist. */
export type GigSince = { todos?: string[]; setlist?: true };
/** A to-do keeps no day of its last change: it is told by what it says. `was`: as it was on screen, and as it was saved before a change of mine still on its way. */
export type DeletedTodo = { eventId: string; was?: TodoSeen[] };
export type TodoSeen = { title: string; is_completed: boolean; due_date: string | null; assignee_ids: string[]; required: boolean; notes: string | null };
/** Sent from here at the next pass. */
export const isWaitingOp = (op: LiveOp): boolean => !op.held && op.kind !== 'tap';

/** The change as written, without its try count. */
function withoutTries<T extends LiveOpTries>(op: T): Omit<T, keyof LiveOpTries> {
  const { failedTries: _tries, firstFailedAt: _since, ...rest } = op;
  return rest;
}

const keyOfOp = (op: LiveOp): string => {
  switch (op.kind) {
    case 'note':
    case 'noteDelete':
      return `note:${op.id}`;
    case 'marks':
      return `marks:${op.band ? 'band:' : ''}${op.songId}`;
    case 'suggestion':
      return `suggestion:${op.id}`;
    case 'order':
      return `order:${op.setlistId}`;
    case 'setKey':
      return `setKey:${op.rowId}`;
    case 'tap':
    case 'delete':
    case 'date':
    case 'night':
      return `${op.kind}:${op.key}`;
  }
};

/** Queue a change: it replaces a waiting one for the same thing. */
export function addLiveOp(ops: LiveOp[], next: LiveOp): LiveOp[] {
  // A newer version starts again from zero tries.
  const op = withoutTries(next) as LiveOp;
  const key = keyOfOp(op);
  const prev = ops.find((o) => keyOfOp(o) === key);
  const kept = ops.filter((o) => keyOfOp(o) !== key);
  // A new note deleted while it waits: the delete goes all the same. Its first send may have landed with no
  // answer (or be on its way), and the note would come back (final audit M5). No such note: nothing to do there.
  if (op.kind === 'note' && prev?.kind === 'note' && prev.isNew) return [...kept, { ...op, isNew: true }];
  if (op.kind === 'marks' && prev?.kind === 'marks') return [...kept, { ...op, set: { ...prev.set, ...op.set } }];
  if (op.kind === 'order' && prev?.kind === 'order') {
    // One already on its way may have landed: this one goes over it too.
    const all = [...(prev.tried ?? []), ...(prev.sent ? [seenOf(prev.rows)] : []), ...(op.tried ?? [])];
    const tried = all.filter((o, i) => all.findIndex((x) => JSON.stringify(x) === JSON.stringify(o)) === i).slice(-TRIED_MAX);
    return [...kept, { ...op, before: prev.before, ...(tried.length ? { tried } : {}) }];
  }
  if (op.kind === 'setKey') {
    const before = prev?.kind === 'setKey' ? prev : null;
    // One already on its way may have landed: this one goes over it too.
    const tried = before?.sent ? [...new Set([...(before.tried ?? []), before.key])] : before?.tried;
    const now = { ...op, was: before ? before.was : op.was, ...(tried ? { tried } : {}) };
    // Back to the key it had, and nothing sent: nothing to say to the server.
    return now.key === now.was && !tried ? kept : [...kept, now];
  }
  return [...kept, op];
}

/** My notes on a song as this device will see them once its changes are sent. */
export function applyNoteOps(saved: PersonalNote[], ops: LiveOp[], songId: string): PersonalNote[] {
  const byId = new Map(saved.map((n) => [n.id, n]));
  for (const op of ops) {
    if (op.kind === 'note' && op.songId === songId) {
      const was = byId.get(op.id);
      byId.set(op.id, { ...(was ?? { id: op.id, song_id: songId }), anchor: op.anchor, body: op.body });
    } else if (op.kind === 'noteDelete' && op.songId === songId) byId.delete(op.id);
  }
  return [...byId.values()];
}

// ------------------------------------------------------------- storage --

const KEY_PREFIX = 'bw:live_outbox:';
export const LIVE_OUTBOX_EVENT = 'bw:live-outbox';
const keyOf = (userId: string) => `${KEY_PREFIX}${userId}`;

/**
 * The band's pencil waits apart: a page still open on the version before would send it as the person's own
 * (it doesn't know `band`), and stops at a kind it doesn't know. The name is one that page never reads and
 * keeps through every wipe (the refused lists' prefix), also when a newer one signs out; an account
 * deleted takes it (the id at the end).
 */
const bandKeyOf = (userId: string) => `bw:live_refused:band-waiting:${userId}`;
const forBand = (op: { kind: string }) => op.kind === 'marks' && !!(op as { band?: true }).band;

const listAt = <T,>(key: string): T[] => {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(v) ? (v as T[]) : [];
  } catch {
    return [];
  }
};

export function readLiveOutbox(userId: string | null | undefined): LiveOp[] {
  return userId ? [...listAt<LiveOp>(keyOf(userId)), ...listAt<LiveOp>(bandKeyOf(userId))] : [];
}

/** False when the device refused to store it (full or blocked). */
export function writeLiveOutbox(userId: string, ops: LiveOp[]): boolean {
  let ok = true;
  try {
    for (const [key, list] of [[bandKeyOf(userId), ops.filter(forBand)], [keyOf(userId), ops.filter((o) => !forBand(o))]] as const) {
      if (!list.length) localStorage.removeItem(key);
      else if (localStorage.getItem(key) !== JSON.stringify(list)) localStorage.setItem(key, JSON.stringify(list));
    }
  } catch {
    /* storage full or blocked: the change stays in memory for this visit */
    ok = false;
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(LIVE_OUTBOX_EVENT, { detail: { userId } }));
  return ok;
}

/**
 * Changes the server refused for their own account (note gone, no longer
 * allowed, setlist changed meanwhile): kept on this phone, out of the queue so
 * they don't block the rest, shown in Settings › Offline & live until the
 * person removes them. Sign-out keeps them (KEEP_ON_SIGN_OUT_PREFIXES in
 * offline/storage.ts); only deleting the account erases them. Never dropped
 * silently: when the list is full, or storage can't take the copy, the
 * change stays in the queue.
 */
const REFUSED_PREFIX = 'bw:live_refused:';
export const REFUSED_LIMIT = 100;
/** The refused list changed (Settings › Offline & live shows it). */
export const LIVE_REFUSED_EVENT = 'bw:live-refused';
export const refusedKey = (userId: string) => `${REFUSED_PREFIX}${userId}`;
/** Kept apart: a web page still open on the version before can't show these, and stopped at the first. */
const refusedActionsKey = (userId: string) => `${REFUSED_PREFIX}actions:${userId}`;
/** The band's pencil, apart too: that page's "Try again" would send it as the person's own. */
const refusedBandKey = (userId: string) => `${REFUSED_PREFIX}band:${userId}`;
/** A `storage` event about this account's list (null: everything was cleared). */
export const isRefusedKey = (key: string | null, userId: string) => key === null || key === refusedKey(userId) || key === refusedActionsKey(userId) || key === refusedBandKey(userId);

/**
 * A gig setlist edited offline (the gig wizard) that met someone else's newer
 * setlist when sent: never written over it, kept here with its songs.
 */
export type RefusedGigSetlist = {
  kind: 'gigSetlist';
  eventId: string;
  setlistId: string;
  songs: { song_id: string; set_number: number }[];
  reason: 'changed';
};
/**
 * A gig or rehearsal change made offline that the server kept refusing
 * (syncQueue: MAX_RETRIES, or its offline-made event is gone): kept here with
 * the gig's title and what changed, not thrown away (audit 12-15 C-17).
 * `fields`: the changed fields as the words to copy ("start time 9:00 PM").
 */
export type RefusedEventChange = {
  kind: 'eventChange';
  action: 'create' | 'update' | 'delete';
  eventId?: string;
  title: string;
  fields: string[];
  /** The queued entry's id: the same one refused twice (the app was closed before the queue was written) is kept once. */
  entry?: string;
  /** A fee save's own id (282): the same one refused twice (the app was closed in between) is kept once. */
  feeRequest?: string;
  /**
   * One field (or the date with its times…) that someone else changed too (second audit E1): both
   * versions, to pick one. `id`: the queued entry's, so the same one refused twice is kept once.
   */
  clash?: { id: string; unit: string; mine: Record<string, unknown>; theirs: Record<string, unknown>; editedAs?: 'gig' | 'quote'; personalGig?: Record<string, unknown> };
};
/**
 * A song or setlist made (or a setlist saved) with no signal that the server
 * refused (case 317): no longer admin, band gone, someone changed the setlist
 * meanwhile. `words`: what to copy; `mutation`: the queued change as it was,
 * for Try again (same ids, so it is still sent once).
 */
export type RefusedRepertoireChange = {
  kind: 'repertoire';
  what: 'song' | 'newSetlist' | 'setlist' | 'songEdit';
  bandId: string;
  /** The song's or setlist's id (made on the phone for a new one). */
  /** The queued entry's id: refused again with what was changed since, the newer one takes its place. */
  entry?: string;
  itemId: string;
  title: string;
  words: string;
  mutation: { type: 'create_song' | 'create_setlist' | 'save_setlist' | 'edit_song'; payload: unknown };
};
/**
 * A gig cancelled or deleted, an expense or a stage made with no signal, that the server did not
 * take: no longer admin, or (`reason` changed) someone changed the same gig meanwhile, so it is
 * asked again. `words`: an expense, to copy; the band a version was for. `mutation`: as it was queued, to send it again.
 */
export type RefusedAction = {
  kind: 'action';
  what: 'delete' | 'cancel' | 'expense' | 'stage' | 'version';
  eventId?: string;
  title: string;
  words?: string;
  /** An expense someone else corrected too: what it is now. */
  theirs?: { words: string; row: Record<string, unknown> };
  /** A gig not deleted: what came in it meanwhile. */
  since?: GigSince;
  entry?: string;
  mutation: { type: string; payload: unknown };
};
/**
 * A refused change, with its own id in the list (`rid`). `why`: refused by
 * the server, or `stuck` (it never answered, the stuck cap).
 */
export type RefusedLiveOp = (LiveOp | RefusedGigSetlist | RefusedEventChange | RefusedRepertoireChange | RefusedAction) & {
  rid?: string;
  why?: 'refused' | 'stuck';
  /**
   * Refused because someone changed the same thing meanwhile: a Live order (case 244: Use my order /
   * Keep theirs), a setlist (317), a song (Dec 23: Use mine / Keep theirs), a gig's fees (282). cancelled: the gig was cancelled while it was edited.
   */
  reason?: 'changed' | 'cancelled';
  /** A setlist's key somebody else changed: the one it has now. Absent: the song is no longer in that setlist. */
  theirs?: string | null;
};
/** The id a refused change is removed by (never its position: another tab may have changed the list). */
export const refusedId = (op: RefusedLiveOp): string => op.rid ?? JSON.stringify(op);

export function readRefusedLiveOps(userId: string | null | undefined): RefusedLiveOp[] {
  return userId ? [refusedKey(userId), refusedActionsKey(userId), refusedBandKey(userId)].flatMap((key) => listAt<RefusedLiveOp>(key)) : [];
}
export const refusedListFull = (userId: string | null | undefined) => readRefusedLiveOps(userId).length >= REFUSED_LIMIT;
/**
 * Every change the band refused for this account and kept on this phone:
 * Stage (above) and rehearsal notes (`bw:rehearsal_notes_rejected:`, #296).
 */
export function refusedChanges(userId: string | null | undefined): number {
  return readRefusedLiveOps(userId).length + refusedRehearsalNotes(userId);
}

/**
 * Of those, the rehearsal notes not saved: bw:rehearsal_notes_rejected:<uid>
 * (#296: an array of RehearsalNote, one per refused version, listed in
 * Settings with #296). Read defensively: only entries with a note id count.
 */
export function refusedRehearsalNotes(userId: string | null | undefined): number {
  if (!userId) return 0;
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(`bw:rehearsal_notes_rejected:${userId}`) || '[]');
    return Array.isArray(raw) ? raw.filter((n) => !!n && typeof n === 'object' && typeof (n as { id?: unknown }).id === 'string').length : 0;
  } catch {
    return 0; // unreadable: none
  }
}

/** "Erase them" at sign-out: this account's refused changes go (Stage and rehearsal). */
export function discardRefusedChanges(userId: string | null | undefined): void {
  if (!userId) return;
  try {
    localStorage.removeItem(refusedKey(userId));
    localStorage.removeItem(refusedActionsKey(userId));
    localStorage.removeItem(refusedBandKey(userId));
    localStorage.removeItem(`bw:rehearsal_notes_rejected:${userId}`);
  } catch {
    /* storage blocked */
  }
  try {
    window.dispatchEvent(new CustomEvent(LIVE_REFUSED_EVENT, { detail: { userId } }));
  } catch {
    /* no window */
  }
}

/** true: written (the caller may let go of its own copy). */
function writeRefused(userId: string, ops: RefusedLiveOp[], kind?: RefusedLiveOp['kind']): boolean {
  let ok = true;
  try {
    const apart = (o: RefusedLiveOp) => o.kind === 'action' || o.kind === 'setKey' || o.kind === 'delete';
    const actions = ops.filter(apart);
    for (const [key, list] of [[refusedKey(userId), ops.filter((o) => !apart(o) && !forBand(o))], [refusedActionsKey(userId), actions], [refusedBandKey(userId), ops.filter(forBand)]] as const) {
      if (!list.length) localStorage.removeItem(key);
      else if (localStorage.getItem(key) !== JSON.stringify(list)) localStorage.setItem(key, JSON.stringify(list));
    }
  } catch {
    ok = false; /* storage full or blocked */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(LIVE_REFUSED_EVENT, { detail: { userId, ...(kind ? { kind } : {}) } }));
  return ok;
}
const newRid = () => `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
/** Kept in the refused list; true only when really written (full list or storage: false). */
export function keepRefused(
  userId: string,
  op: LiveOp | RefusedGigSetlist | RefusedEventChange | RefusedRepertoireChange | RefusedAction,
  why?: 'refused' | 'stuck',
  reason?: 'changed' | 'cancelled',
  theirs?: string | null,
): boolean {
  const list = readRefusedLiveOps(userId);
  if (op.kind === 'eventChange' && op.clash && list.some((o) => o.kind === 'eventChange' && o.clash?.id === op.clash!.id)) return true;
  if (op.kind === 'eventChange' && op.feeRequest && list.some((o) => o.kind === 'eventChange' && o.feeRequest === op.feeRequest)) return true;
  // The same song or setlist filed by two tabs (one took the other's pass over): once.
  if (op.kind === 'repertoire' && list.some((o) => o.kind === 'repertoire' && o.what === op.what && o.itemId === op.itemId && JSON.stringify(o.mutation) === JSON.stringify(op.mutation))) return true;
  // Filed before the app was closed: the newer one takes its place (it has the edits made since).
  const again =
    op.kind === 'setKey'
      ? list.findIndex((o) => o.kind === 'setKey' && o.rowId === op.rowId)
      : op.kind === 'delete'
      ? list.findIndex((o) => o.kind === 'delete' && o.key === op.key)
      : (op.kind === 'eventChange' || op.kind === 'repertoire' || op.kind === 'action') && op.entry
        ? list.findIndex((o) => o.kind === op.kind && (o as { entry?: string }).entry === op.entry)
        : -1;
  if (again < 0 && list.length >= REFUSED_LIMIT) return false;
  const kept = { ...withoutTries(op as LiveOpTries & typeof op), rid: newRid(), ...(why ? { why } : {}), ...(reason ? { reason } : {}), ...(theirs !== undefined ? { theirs } : {}) } as RefusedLiveOp;
  if (again >= 0) return writeRefused(userId, list.map((o, i) => (i === again ? { ...kept, rid: refusedId(o) } : o)), op.kind);
  return writeRefused(userId, [...list, kept], op.kind) && readRefusedLiveOps(userId).length === list.length + 1;
}
/** The person copied what they needed: this one goes (by its id). */
export function removeRefusedLiveOp(userId: string, rid: string) {
  const list = readRefusedLiveOps(userId);
  const i = list.findIndex((o) => refusedId(o) === rid);
  if (i >= 0) writeRefused(userId, list.filter((_, j) => j !== i));
}
/** Undo a remove: back at its place (unless it is there already). */
export function restoreRefusedLiveOp(userId: string, op: RefusedLiveOp, index: number) {
  const list = readRefusedLiveOps(userId);
  if (list.some((o) => refusedId(o) === refusedId(op))) return;
  const at = Math.max(0, Math.min(index, list.length));
  writeRefused(userId, [...list.slice(0, at), op, ...list.slice(at)]);
}

/**
 * Signing out from the lock screen (nothing can be sent from there) when
 * sign-out would wipe the queues: the waiting changes move to the kept
 * refused lists instead (Stage changes to bw:live_refused:, rehearsal note
 * texts to bw:rehearsal_notes_rejected: in #296's shape), so nothing is
 * destroyed. What finds no room stays queued. A waiting tick or delete of a
 * rehearsal note has no text to keep and stays queued too.
 */
export function keepQueuedAsRefused(userId: string): void {
  const live = readLiveOutbox(userId);
  // A tap has no words of its own: it stays queued, for the offline queue to take.
  if (live.length) writeLiveOutbox(userId, live.filter((op) => op.kind === 'tap' || !keepRefused(userId, op)));
  const ops = readOutbox(userId);
  const saves = ops.filter((o): o is Extract<typeof o, { kind: 'save' }> => o.kind === 'save');
  if (!saves.length) return;
  const key = `bw:rehearsal_notes_rejected:${userId}`;
  // #296's rejectedKey: one entry per version of a note.
  const version = (n: { id?: unknown; body?: unknown; section?: unknown; preset?: unknown; songId?: unknown }) =>
    JSON.stringify([n.id, n.body ?? null, n.section ?? null, n.preset ?? null, n.songId ?? null]);
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(key) || '[]');
    const stored = Array.isArray(raw) ? raw : [];
    const seen = new Set(stored.map((n) => version((n ?? {}) as Record<string, unknown>)));
    const add = saves.map((o) => o.note).filter((n) => !seen.has(version(n)));
    localStorage.setItem(key, JSON.stringify([...stored, ...add]));
    writeOutbox(userId, ops.filter((o) => o.kind !== 'save'));
  } catch {
    /* storage full or blocked: they stay queued */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(LIVE_REFUSED_EVENT, { detail: { userId } }));
}

/**
 * How many waiting changes keepQueuedAsRefused would leave queued (a
 * rehearsal note deleted or ticked, Stage changes past the refused list's
 * room): signing out from the lock screen would wipe them, so it waits.
 */
export function queuedNotKeptOnSignOut(userId: string): number {
  const room = Math.max(0, REFUSED_LIMIT - readRefusedLiveOps(userId).length);
  const live = Math.max(0, readLiveOutbox(userId).length - room);
  return live + readOutbox(userId).filter((o) => o.kind !== 'save').length;
}

/** False when it couldn't be kept on the device (the caller keeps its own copy). */
export function queueLiveOp(userId: string, op: LiveOp): boolean {
  return writeLiveOutbox(userId, addLiveOp(readLiveOutbox(userId), op));
}

/** This Live order got there by itself: its copy here isn't sent after a newer one. */
export function dropLiveOrder(userId: string, op: Extract<LiveOp, { kind: 'order' }>): void {
  const ops = readLiveOutbox(userId);
  const left = ops.filter((o) => o.kind !== 'order' || o.setlistId !== op.setlistId || JSON.stringify(o.rows) !== JSON.stringify(op.rows));
  if (left.length < ops.length) writeLiveOutbox(userId, left);
}

/** The changes that wait to be sent: not the ones their own page is sending now, or offers the Undo of. */
export const waitingOps = (userId: string | null | undefined): LiveOp[] => readLiveOutbox(userId).filter(isWaitingOp);

/** Every change waiting on this phone for this person (rehearsal notes too). */
export const waitingChanges = (userId: string | null | undefined): number =>
  userId ? waitingOps(userId).length + readOutbox(userId).length : 0;

/** Both outboxes announce their changes with these events. */
export const WAITING_EVENTS = [LIVE_OUTBOX_EVENT, OUTBOX_EVENT] as const;

// -------------------------------------------------------------- replay --

type Res = Promise<{ error: unknown }>;
/** `userId`: whose outbox it is (the change is written as that account only). */
export interface LiveOutboxApi {
  note: (op: Extract<LiveOp, { kind: 'note' }>, userId: string) => Res;
  noteDelete: (op: Extract<LiveOp, { kind: 'noteDelete' }>, userId: string) => Res;
  marks: (op: Extract<LiveOp, { kind: 'marks' }>, userId: string) => Res;
  suggestion: (op: Extract<LiveOp, { kind: 'suggestion' }>, userId: string) => Res;
  order: (op: Extract<LiveOp, { kind: 'order' }>, userId: string) => Res;
  setKey: (op: Extract<LiveOp, { kind: 'setKey' }>, userId: string) => Res;
  delete: (op: Extract<LiveOp, { kind: 'delete' }>, userId: string) => Res;
  date: (op: Extract<LiveOp, { kind: 'date' }>, userId: string) => Res;
  night: (op: Extract<LiveOp, { kind: 'night' }>, userId: string) => Res;
  /** Is `userId` the account signed in now? Not: the flush stops, the change waits. */
  isSessionUser?: (userId: string) => Promise<boolean>;
}

const send = (api: LiveOutboxApi, op: LiveOp, userId: string): Res => {
  switch (op.kind) {
    case 'note':
      return api.note(op, userId);
    case 'noteDelete':
      return api.noteDelete(op, userId);
    case 'marks':
      return api.marks(op, userId);
    case 'suggestion':
      return api.suggestion(op, userId);
    case 'order':
      return api.order(op, userId);
    case 'setKey':
      return api.setKey(op, userId);
    case 'delete':
      return api.delete(op, userId);
    case 'date':
      return api.date(op, userId);
    case 'night':
      return api.night(op, userId);
    case 'tap':
      // The offline queue's (never picked: `isWaitingOp`).
      return Promise.resolve({ error: null });
  }
};

/** `busy`: another tab is sending this account's changes right now; nothing sent from here. */
type FlushResult = { sent: number; dropped: number; left: number; busy?: boolean };
/**
 * The flush in flight, per account: another account's flush (signed in
 * meanwhile) runs its own outbox, never waits on or returns this one's.
 */
const flushing = new Map<string, Promise<FlushResult>>();

/**
 * Refused for good, never better on a retry: not allowed (42501), matched no
 * row (PGRST116), data the server rejects (22xxx: too long, bad value), a
 * constraint (23xxx: the song or setlist gone, a check), the setlist changed
 * meanwhile (BW_SETLIST_CONFLICT).
 * Anything else (a server error, a timeout) stays queued and is tried again.
 */
const DEFINITE_REFUSALS = new Set(['42501', 'PGRST116', 'BW_SETLIST_CONFLICT', 'BW_CHANGED_SINCE']);
/** Someone changed the setlist meanwhile (the order was made on another one). */
export const isSetlistConflict = (error: unknown): boolean =>
  !!error && typeof error === 'object' && (error as { code?: unknown }).code === 'BW_SETLIST_CONFLICT';
export const isDefiniteRefusal = (error: unknown): boolean => {
  const code = String((error as { code?: unknown } | null)?.code ?? '');
  // Data the server will never take (22xxx: too long, bad value; 23xxx: a
  // check, a missing song). 23505 (already there) is handled where it occurs.
  return DEFINITE_REFUSALS.has(code) || /^22[0-9A-Z]{3}$/.test(code) || (/^23[0-9A-Z]{3}$/.test(code) && code !== '23505');
};

/** The band's pencil before the database has its table (365): it waits, and holds nothing else back. */
const notYet = (op: LiveOp, error: unknown): boolean => forBand(op) && ['PGRST205', '42P01'].includes(String((error as { code?: unknown } | null)?.code ?? ''));

/**
 * The stuck cap: a change the server keeps failing (a trigger answering 500,
 * 57014, a bare 403) never blocks the ones behind it. After 10 tries over at
 * least 15 minutes, or a day, it is set aside as not saved (kept to copy).
 * "No signal" never counts.
 */
const STUCK_TRIES = 10;
const STUCK_MIN_MS = 15 * 60_000;
const STUCK_MAX_MS = 24 * 60 * 60_000;
/** The same cap for the offline queue (syncQueue). `age`: since the first of these tries failed. */
export const isStuck = (tries: number, age: number): boolean => (tries >= STUCK_TRIES && age >= STUCK_MIN_MS) || age >= STUCK_MAX_MS;
function triedAgain(op: LiveOp, now = Date.now()): { op: LiveOp; stuck: boolean } {
  const failedTries = (op.failedTries ?? 0) + 1;
  const firstFailedAt = op.firstFailedAt ?? new Date(now).toISOString();
  const age = now - Date.parse(firstFailedAt);
  return { op: { ...op, failedTries, firstFailedAt }, stuck: isStuck(failedTries, age) };
}

// After a server error: the next tries wait 5 s, 10 s, 20 s … up to 5 min
// (this tab). "Send now" goes at once.
const retryAfter = new Map<string, { at: number; n: number }>();
const backoff = (userId: string) => {
  const n = (retryAfter.get(userId)?.n ?? 0) + 1;
  retryAfter.set(userId, { n, at: Date.now() + Math.min(5000 * 2 ** (n - 1), 300_000) });
};
/** Of what waits, the changes that wait for their retry time: they don't go with the signal back. */
export const retryingLater = (userId: string) => ((retryAfter.get(userId)?.at ?? 0) > Date.now() ? waitingOps(userId).length : 0);

// One tab sends at a time (two tabs would send the same change twice):
// the Web Locks API where there is one, else a flag that expires.
const LOCK_MS = 60_000;
const tabId = Math.random().toString(36).slice(2);
const lockKey = (userId: string) => `bw:live_outbox_flushing:${userId}`;
function takeTabFlag(userId: string): boolean {
  try {
    const [owner, until] = (localStorage.getItem(lockKey(userId)) || '').split('|');
    if (owner && owner !== tabId && Number(until) > Date.now()) return false;
    localStorage.setItem(lockKey(userId), `${tabId}|${Date.now() + LOCK_MS}`);
  } catch {
    /* storage blocked: this tab only */
  }
  return true;
}
function dropTabFlag(userId: string) {
  try {
    if ((localStorage.getItem(lockKey(userId)) || '').startsWith(`${tabId}|`)) localStorage.removeItem(lockKey(userId));
  } catch {
    /* storage blocked */
  }
}
async function inOneTab(userId: string, run: () => Promise<FlushResult>, busy: () => FlushResult): Promise<FlushResult> {
  const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  if (locks?.request) {
    return locks.request(`bw-live-outbox:${userId}`, { ifAvailable: true }, async (lock) => (lock ? run() : busy()));
  }
  if (!takeTabFlag(userId)) return busy();
  try {
    return await run();
  } finally {
    dropTabFlag(userId);
  }
}

/**
 * Send the waiting changes in order. Still no signal: stop and keep the rest.
 * Sent only when the server wrote it (a write that matched no row is not).
 * Refused for good for its own account (isDefiniteRefusal): moved to the
 * refused list, so one bad change never blocks the others. Any other error:
 * kept in the queue and tried again later. Refused because another account
 * is signed in: kept in the queue. `force`: "Send now", no waiting.
 */
export function flushLiveOutbox(userId: string, api: LiveOutboxApi, opts?: { force?: boolean }) {
  const inFlight = flushing.get(userId);
  if (inFlight) return inFlight;
  const idle = (): FlushResult => ({ sent: 0, dropped: 0, left: waitingOps(userId).length });
  const wait = retryAfter.get(userId);
  if (!opts?.force && wait && wait.at > Date.now()) return Promise.resolve(idle());
  const run: Promise<FlushResult> = inOneTab(
    userId,
    async () => {
      let sent = 0;
      let dropped = 0;
      // Another account signed in on this device: its session never sends this outbox.
      const notMine = async () => !!api.isSessionUser && !(await api.isSessionUser(userId));
      const later = new Set<string>();
      const next = () => waitingOps(userId).find((o) => !later.has(JSON.stringify(o)));
      for (let op = next(), n = 0; op && n < 500; op = next(), n++) {
        if (await notMine()) break;
        // Written down before it goes: closed in between, the next change knows this one may have landed.
        if ((op.kind === 'setKey' || op.kind === 'order') && !op.sent) {
          const was = JSON.stringify(op);
          const out: LiveOp = { ...op, sent: true };
          if (writeLiveOutbox(userId, readLiveOutbox(userId).map((o) => (JSON.stringify(o) === was ? out : o)))) op = out;
        }
        const { error } = await send(api, op, userId);
        if (error && (isOfflineError(error) || isNoAnswer(error))) break;
        // The server can't reach its database (every change would fail): waits,
        // like no signal, and never counts toward the stuck cap.
        if (error && isServerUnreachable(error)) {
          backoff(userId);
          break;
        }
        // Refused because the session changed meanwhile: kept for its account, not dropped.
        if (error && (await notMine())) break;
        const same = JSON.stringify(op);
        if (error && notYet(op, error)) {
          later.add(same);
          continue;
        }
        // Moved again meanwhile, or saved with its setlist: only the newer one has something to say.
        if (error && op.kind === 'order' && !readLiveOutbox(userId).some((o) => JSON.stringify(o) === same)) continue;
        // Not a refusal for good (a server error): kept, tried again later,
        // until the stuck cap sets it aside (then the next change goes).
        let why: 'refused' | 'stuck' = 'refused';
        if (error && !isDefiniteRefusal(error)) {
          const tried = triedAgain(op);
          if (!tried.stuck) {
            writeLiveOutbox(userId, readLiveOutbox(userId).map((o) => (JSON.stringify(o) === same ? tried.op : o)));
            backoff(userId);
            break;
          }
          why = 'stuck';
        }
        // Refused: its copy is written first; no room (list full, storage) → it stays queued.
        // A Live order met someone else's newer setlist: kept to choose (Use my order / Keep theirs, case 244).
        const changed = why === 'refused' && ((op.kind === 'order' || op.kind === 'setKey') && isSetlistConflict(error) || (op.kind === 'delete' && (error as { code?: unknown } | null)?.code === 'BW_CHANGED_SINCE')) ? 'changed' : undefined;
        // With what came meanwhile, to say why it was not deleted.
        const since = op.kind === 'delete' ? (error as { since?: UsedSince } | null)?.since : undefined;
        if (error && !keepRefused(userId, since && op.kind === 'delete' ? { ...op, since } : op, why, changed, op.kind === 'setKey' ? (error as { theirs?: string | null }).theirs : undefined)) break;
        if (error) dropped++;
        else sent++;
        retryAfter.delete(userId);
        writeLiveOutbox(userId, readLiveOutbox(userId).filter((o) => JSON.stringify(o) !== same));
      }
      return { sent, dropped, left: waitingOps(userId).length };
    },
    () => ({ ...idle(), busy: true }),
  ).finally(() => {
    if (flushing.get(userId) === run) flushing.delete(userId);
  });
  flushing.set(userId, run);
  return whileSending(run);
}
