import {
  getOfflineItem,
  getOfflineItemOrThrow,
  setOfflineItem,
  removeOfflineItem,
  LEGACY_MUTATION_QUEUE_KEY,
} from './storage';
import { causeOf, isAnsweredLate, isNoAnswer, isOfflineError, isServerUnreachable } from './networkErrors';
import { extrasOf, mergeExtras, remainingExtras, lineupDiff, replayEventExtras, sendPageMoney, SETLIST_WAITING, takeOutRemoved, type PageMoney, type QueuedEventExtras, type QueuedTasks } from './eventExtras';
import * as eventsService from '@/lib/services/events';
import { afterGivenUp, FEE_COLUMNS, sendFeeSave, splitFeePatch, type FeeSave, type WaitingFees } from '@/lib/services/eventFees';
import { clashedEventChange, eventTitleOf, isEventMutation, refusedEventChange, refusedReason } from './droppedEventChange';
import { setRealGigIds } from './realGigIds';
import { actionKey, CHANGED_SINCE, isKeptAction, isKeptNotice, refusedAction, replayDelete, replayKeptAction, sendsSettled, trackSend, type KeptActionType, type KeptOutcome } from './keptActionReplay';
import { sameUnit, settleClash, type EventRow, type RowEdit } from '@/lib/eventRowChange';
import { saveEventRow } from '@/lib/services/eventRowSave';
import { EVENT_CANCELLED, isCancelledNow } from '@/lib/services/cancelledMeanwhile';
import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { occursOn } from '@/lib/recurrenceSkips';
import type { SeriesSeen } from '@/lib/inviteWhen';
import { isStuck, keepRefused, LIVE_REFUSED_EVENT, readRefusedLiveOps, refusedId, removeRefusedLiveOp, type RefusedAction } from '@/lib/liveOutbox';
import { newOfflineId } from '@/lib/uuid';
import { takePass } from './oneTabPass';
import { requestSync } from './syncNow';
import { whileSending } from '@/lib/sendingNow';
import { packGear } from '@/lib/services/gearPacked';
import {
  isRepertoireMutation,
  isRepertoireTransient,
  refusedRepertoireChange,
  refusedSongIds,
  replayRepertoire,
  songsBeforeSetlists,
  type QueuedSetlist,
} from './repertoireReplay';
import { isSubKind } from './subAnswers';
import { keepSentRepertoire } from './repertoireSent';

/** Per-user queue keys live under the `bw:` prefix that clearOfflineCache() wipes on logout. */
export const OFFLINE_QUEUE_PREFIX = 'bw:offline_queue:';
/** A non-network failure is retried this many times before the mutation is dropped. */
export const MAX_RETRIES = 5;
/** Wait before retrying a mutation the server rejected (1st, 2nd, 3rd, 4th+ failure). */
const RETRY_DELAYS_MS = [30_000, 2 * 60_000, 10 * 60_000, 30 * 60_000];
export const retryDelayMs = (retryCount: number): number =>
  RETRY_DELAYS_MS[Math.min(Math.max(retryCount, 1), RETRY_DELAYS_MS.length) - 1];
/** How long queue operations wait for the auth layer to report the current user. */
const USER_RESOLVE_TIMEOUT_MS = 2000;

export interface OfflineMutation {
  id: string;
  /**
   * rsvp: the user's own answer to an event invite, made with no signal (C-14).
   * create_song / create_setlist / save_setlist: the repertoire made with no signal (317,
   * repertoireReplay.ts), with ids made on the phone.
   * edit_song: changes to a song of the band made with no signal (songEditReplay.ts).
   * pack_gear: an item of a gig's gear ticked or unticked with no signal (310, useGigPacked.ts).
   * poll_vote, add_expense, cancel_gig, save_stage, share_version: done with no signal (keptActionReplay.ts).
   * tell_locked_in: the band to be told of a rehearsal locked in, kept before it is made (lockedInNotice.ts).
   * tell_lineup: who a lineup saved adds or takes off, kept before it is written (lineupNotice.ts).
   * tell_poll: a poll to finish and ask the band about, kept before it is published (pollNotice.ts).
   */
  type: 'create_event' | 'update_event' | 'delete_event' | 'rsvp' | 'create_song' | 'create_setlist' | 'save_setlist' | 'edit_song' | 'pack_gear' | KeptActionType;
  timestamp: number;
  payload: any;
  retryCount: number;
  /** Message of the last non-network failure, if any. */
  lastError?: string;
  /** Epoch ms before which automatic passes leave this mutation alone (set after a rejection). */
  nextRetryAt?: number;
  /** Tries the server answered too late (isAnsweredLate), and when the first was. Not in retryCount. */
  late?: { tries: number; since: number };
  /** Bumped each time its payload is changed in place (changeQueuedMutation): a pass that sent an older one keeps it. */
  rev?: number;
}

export interface DroppedMutation {
  mutation: OfflineMutation;
  error: string;
  /**
   * max_retries: rejected by the server MAX_RETRIES times; orphaned: targets
   * an offline event that no longer exists; refused: an invite answer the
   * server would not take (removed from the event, event deleted): it would
   * never go through, so it is not retried.
   */
  reason: 'max_retries' | 'orphaned' | 'refused';
  /** Refused because someone else changed the gig's fees meanwhile (282), cancelled it while it was being edited, or changed the same of its own fields (`row`: only those were refused). */
  changed?: 'fee' | 'cancelled' | 'row' | 'since';
  /** `since`, an expense: what it is now, in words and as it is stored. */
  theirs?: RefusedAction['theirs'];
  /** `since`, a gig to delete: what came in it. */
  since?: RefusedAction['since'];
  /** Filed in the not-saved list by the pass itself (a song or setlist, 317; a gig or rehearsal change). */
  kept?: boolean;
  /** `row`: the event's name as the server has it. */
  title?: string;
}

/** What a queued invite answer carries (rsvpQueue.ts builds it). */
export interface QueuedRsvp {
  membershipId: string;
  status: 'confirmed' | 'declined';
  eventId: string;
  title?: string;
  bandId?: string;
  eventType?: 'gig' | 'rehearsal' | 'quote';
  /** The day shown when answering: for a repeating rehearsal, the date answered on (265 checks it is still one). */
  date?: string;
  /** The start time the answer was given for (null: no time set). Missing on answers queued before 12-17: not checked. */
  startTime?: string | null;
  /** The answer before this one, to show again if the server refuses (the admins are told the server's). */
  previousStatus?: string;
  /** This answer's id (265): sent again after a lost reply, it gets the same reply. */
  requestId?: string;
  /** The row's responded_at as this phone read it when the member answered (null: none). Missing: not checked. */
  seenAt?: string | null;
  /** This phone's earlier requests for the event when the member answered: a change by them is not someone else's. */
  own?: string[];
  /** When the invitation answered from the inbox was made: a row made after it is another invitation. */
  invitedAt?: string;
  /** The series as the member saw it (265: another cadence or first date since is 'moved'). */
  series?: SeriesSeen;
  /** Case 116: the note written with the answer offline, saved on the row once the answer is. */
  note?: string;
}

export interface SyncResult {
  /** Mutations successfully applied on the server this pass. */
  synced: number;
  /** Mutations that failed this pass (still queued for retry, or dropped). */
  failed: number;
  /** Mutations permanently removed from the queue without being applied. */
  dropped: number;
  droppedMutations: DroppedMutation[];
  /** Invite answers made offline that reached the server this pass: the admins are told now. */
  rsvpsSent: QueuedRsvp[];
  /**
   * The user's own row as the server has it after each invite answer replayed this pass that got
   * one back (265's member: written, already so, or not written): what the screen shows once no
   * answer for that event waits on the phone any more (Codex rev4 of #703 #4 #5).
   */
  rsvpRows: AnswerRow[];
  /**
   * The account the pass sent for. Another one signed in meanwhile: its results are not the new
   * account's to show or tell (Codex rev5 of #703 #5).
   */
  owner?: string | null;
}

/** The user's own answer on an event, as the server has it. */
export interface AnswerRow { eventId: string; status: string }

const emptyResult = (): SyncResult => ({ synced: 0, failed: 0, dropped: 0, droppedMutations: [], rsvpsSent: [], rsvpRows: [] });

// ---------------------------------------------------------------------------
// User scoping
// ---------------------------------------------------------------------------

export const getOfflineQueueKey = (userId: string | null | undefined): string =>
  `${OFFLINE_QUEUE_PREFIX}${userId || 'anonymous'}`;

let currentUserId: string | null = null;
let userResolved = false;
let resolveUserReady: () => void = () => {};
const userReady = new Promise<void>((resolve) => {
  resolveUserReady = resolve;
});

/** temp (offline_*) event id -> real server id, for mutations enqueued after their create synced. */
const tempIdMap = new Map<string, string>();
/**
 * The same, for every gig seen waiting in the queue: the id its create asks for. Another tab may send
 * it, and only that one learns it landed; here its card still has the offline_* id.
 */
const madeHere = new Map<string, string>();
const noteMade = (items: OfflineMutation[]): void => {
  for (const m of items) {
    if (m?.type === 'create_event' && m.payload?.clientId) tempIdsOf(m).forEach((t) => madeHere.set(t, m.payload.clientId));
  }
};

/**
 * Serialises every read-modify-write of the stored queue so an enqueue that
 * happens while a sync is in flight cannot be overwritten.
 */
let queueLock: Promise<unknown> = Promise.resolve();
const withQueueLock = <T>(fn: () => Promise<T>): Promise<T> => {
  // Across tabs too (Codex rev6 of #703 #2): another tab's read-modify-write of the same queue waits.
  const held = (): Promise<T> => {
    const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
    return locks?.request ? (locks.request('bw:offline_queue', fn) as Promise<T>) : fn();
  };
  const run = queueLock.then(held, held);
  queueLock = run.catch(() => {});
  return run;
};

/**
 * Runs `fn` with the offline queues held (#296 round 11, the failed-sign-out
 * wipe reads, clears and writes them back). A sync pass already running is
 * waited for first, at most `waitMs`, so what it applied is out of the stored
 * queue (its reconcile) before `fn` reads it. While `fn` runs, no enqueue,
 * adoption or reconcile interleaves. A pass still running after the wait
 * reconciles after `fn`, on what `fn` wrote back (it drops what it applied),
 * and is waited for again, at most `waitMs`, so that lands before the caller
 * goes on (a reload).
 */
export const withOfflineQueuesHeld = async <T>(fn: () => Promise<T>, waitMs = 6000): Promise<T> => {
  const passDone = () => syncPassDone(waitMs);
  await passDone();
  try {
    return await withQueueLock(fn);
  } finally {
    await passDone();
  }
};

/**
 * What a web page still open on the version before (or a site put back to it) would drop as unknown, or
 * send without looking: kept under a key of its own that it doesn't read. The key begins as the refused
 * list's: that version's sign-out keeps those too. An account's queue only; the rest stays in one.
 */
export const KEPT_QUEUE_PREFIX = 'bw:live_refused:queue:';
const keptQueueOf = (key: string): string | null => {
  const uid = key.startsWith(OFFLINE_QUEUE_PREFIX) ? key.slice(OFFLINE_QUEUE_PREFIX.length) : '';
  return uid && uid !== 'anonymous' ? `${KEPT_QUEUE_PREFIX}${uid}` : null;
};
const isNewKind = (m: OfflineMutation): boolean => isAction(m) || !isKnownKind(m) || (m.type === 'save_setlist' && !!m.payload?.keepName);

/**
 * What this version sends. A type added above and not here doesn't compile.
 *
 * Adding a kind: on a version without it a change of that kind waited here while later changes to the
 * same gig, song or setlist went out (replayQueue goes on past it). So it can be sent after them: send
 * it only if what it changes is still as it was when it was made (what it was goes in its payload, as
 * `opened` does for update_event), or it writes the older over the newer.
 */
const KNOWN_KINDS: Record<Exclude<OfflineMutation['type'], KeptActionType>, true> = {
  create_event: true, update_event: true, delete_event: true, rsvp: true, create_song: true,
  create_setlist: true, save_setlist: true, edit_song: true, pack_gear: true,
};
/**
 * False: made by a newer version (a tab still open on this one, the site put back to it). It can't be
 * sent from here: it stays on the device, whole, for the version that can. Never dropped as a mistake.
 */
export const isKnownKind = (m: OfflineMutation): boolean => Object.keys(KNOWN_KINDS).includes(m.type) || isKeptAction(m.type);

/** The two as one list, in the order they were made. Null: nothing stored. */
const joined = async (key: string, get: (key: string) => Promise<OfflineMutation[] | null>): Promise<OfflineMutation[] | null> => {
  const keptKey = keptQueueOf(key);
  const [main, all] = [await get(key), keptKey ? await get(keptKey) : null].map((x) => (Array.isArray(x) ? x : null));
  // Moved to the first one, the app closed before it left the second (writeQueue): the first has it.
  const inMain = new Set(main?.map((m) => m.id));
  const kept = all?.filter((m) => !inMain.has(m.id)) ?? null;
  if (!main || !kept?.length) return main ?? kept;
  const out: OfflineMutation[] = [];
  let next = 0;
  for (const m of main) {
    while (next < kept.length && kept[next].timestamp < m.timestamp) out.push(kept[next++]);
    out.push(m);
  }
  return [...out, ...kept.slice(next)];
};

/** Stores the queue. False: not stored, and it is as it was. */
const writeQueue = async (key: string, items: OfflineMutation[]): Promise<boolean> => {
  const keptKey = keptQueueOf(key);
  if (!keptKey) return setOfflineItem(key, items);
  let had: Record<string, OfflineMutation[] | null>;
  try {
    had = { [key]: await getOfflineItemOrThrow<OfflineMutation[]>(key), [keptKey]: await getOfflineItemOrThrow<OfflineMutation[]>(keptKey) };
  } catch {
    // One of the two can't be read: nothing is written, or what it holds would go.
    return false;
  }
  const next = { [key]: items.filter((m) => !isNewKind(m)), [keptKey]: items.filter(isNewKind) };
  // The one an entry moves to goes first: closed in between, it is in both, never in none.
  const moved = next[key].some((m) => had[keptKey]?.some((x) => x.id === m.id));
  const [first, second] = moved ? [key, keptKey] : [keptKey, key];
  const store = async (k: string) => (next[k].length === 0 && !had[k]?.length && k === keptKey) || setOfflineItem(k, next[k]);
  if (!(await store(first))) return false;
  if (await store(second)) return true;
  if (had[first]) await setOfflineItem(first, had[first]).catch(() => false);
  else await removeOfflineItem(first).catch(() => undefined);
  return false;
};

const readQueue = async (key: string): Promise<OfflineMutation[] | null> => {
  const items = await joined(key, getOfflineItem);
  if (items) noteMade(items);
  return items;
};

/** The queue to change: [] when none is stored; a read that failed throws (it is not written over: Codex rev5 of #703 #1). */
const readQueueToChange = async (key: string): Promise<OfflineMutation[]> => {
  let items: unknown;
  try {
    items = await joined(key, getOfflineItemOrThrow);
  } catch {
    throw new Error(OFFLINE_SAVE_FAILED);
  }
  return Array.isArray(items) ? items : [];
};

/** The queue to take something out of, or change: null when none is stored, or it can't all be read (then nothing is written). */
const readWholeQueue = (key: string): Promise<OfflineMutation[] | null> => joined(key, getOfflineItemOrThrow).catch(() => null);

/** Best-effort owner of a queued mutation, from fields callers already put in the payload. */
const ownerHint = (m: OfflineMutation): string | undefined =>
  m?.payload?.personalGigInput?.userId || m?.payload?.eventData?.created_by || m?.payload?.owner || undefined;

/**
 * Moves mutations from an un-owned key (legacy global queue, or the anonymous
 * queue used before the user was known) into the user's queue. If any is
 * visibly someone else's, the ones that name their account go to that account's
 * queue (final audit L9: all were dropped); the ones that name nobody are
 * dropped rather than replayed under the wrong account.
 */
const adoptOrphanQueue = async (fromKey: string, userId: string): Promise<void> => {
  const orphan = await readQueue(fromKey);
  if (orphan === null) return;
  const mixed = orphan.some((m) => ownerHint(m) && ownerHint(m) !== userId);
  /** A change of a gig made offline goes with the gig, which names its account. */
  const ofGig = new Map(orphan.filter((m) => m?.type === 'create_event').flatMap((m) => tempIdsOf(m).map((id) => [id, ownerHint(m)] as const)));
  const byOwner = new Map<string, OfflineMutation[]>();
  for (const m of orphan) {
    const owner = ownerHint(m) ?? (mixed ? ofGig.get(m?.payload?.eventId) : userId);
    if (owner) byOwner.set(owner, [...(byOwner.get(owner) ?? []), m]);
    else console.warn(`[SyncQueue] Discarded a queued ${m.type} from ${fromKey}: it could be another user's`);
  }
  // The un-owned copy goes only once their queues hold it (A2: a refused write lost them both).
  for (const [owner, items] of byOwner) {
    const key = getOfflineQueueKey(owner);
    const current = await readQueueToChange(key);
    const known = new Set(current.map((m) => m.id));
    if (!(await writeQueue(key, [...current, ...items.filter((m) => !known.has(m.id))]))) return;
  }
  await removeOfflineItem(fromKey);
};

/**
 * Sets the user whose offline queue is read, written and synced. Called
 * automatically from Supabase auth events; callers may also call it directly
 * (e.g. right after sign-in / sign-out).
 */
export const setOfflineQueueUser = (userId: string | null): void => {
  const changed = !userResolved || userId !== currentUserId;
  currentUserId = userId;
  if (!userResolved) {
    userResolved = true;
    resolveUserReady();
  }
  if (!changed) return;
  tempIdMap.clear();
  madeHere.clear();
  if (userId) {
    withQueueLock(async () => {
      await adoptOrphanQueue(LEGACY_MUTATION_QUEUE_KEY, userId);
      await adoptOrphanQueue(getOfflineQueueKey(null), userId);
    })
      .catch((err) => console.warn('[SyncQueue] Failed to migrate orphan queue:', err))
      .finally(() => notifySubscribers());
  } else {
    notifySubscribers();
  }
};

let authBound = false;
/** Nobody will say who is signed in: not waited for. */
let authSilent = false;
const ensureAuthBinding = () => {
  if (authBound) return;
  authBound = true;
  try {
    supabase.auth.onAuthStateChange((event, session) => {
      // An INITIAL_SESSION without a session (e.g. offline with an expired
      // token) must not override a user that was already set explicitly.
      if (event === 'INITIAL_SESSION' && !session && userResolved) return;
      setOfflineQueueUser(session?.user?.id ?? null);
    });
  } catch (err) {
    authSilent = true;
    console.warn('[SyncQueue] Could not subscribe to auth changes:', err);
  }
};

const resolveUser = async (): Promise<string | null> => {
  ensureAuthBinding();
  if (!userResolved && !authSilent) {
    await Promise.race([
      userReady,
      new Promise<void>((resolve) => setTimeout(resolve, USER_RESOLVE_TIMEOUT_MS)),
    ]);
  }
  return currentUserId;
};

/**
 * Can the server know who is asking? The queue's account can be the stored one, with its token expired
 * and not renewed yet (no answer from the sign-in server): what is sent then goes as nobody's, and the
 * server's refusal would drop a change its owner may make. Nothing happens on a client without it (tests).
 */
const signedInAs = async (userId: string): Promise<boolean> => {
  const auth = supabase.auth as Partial<typeof supabase.auth> | undefined;
  if (typeof auth?.getSession !== 'function') return true;
  try {
    return (await auth.getSession()).data?.session?.user?.id === userId;
  } catch {
    return false;
  }
};

// Bumped whenever an invite answer leaves the queue (sent, refused, replaced): a lineup read begun
// before reads the waiting answers again (Codex rev5 of #703 #6).
let answersLeft = 0;
/** How many times an invite answer left the queue so far (compare two readings). */
export const answersLeftCount = (): number => answersLeft;

/** The account whose queue is read and sent now (null: none). */
export const offlineQueueUser = (): string | null => currentUserId;

// ---------------------------------------------------------------------------
// Subscribers
// ---------------------------------------------------------------------------

/**
 * `count`: changes waiting. `retryAt`: when the ones the server rejected may
 * go again (automatic passes skip them until then), so "sending" never
 * counts a change that won't be sent now.
 */
type SyncCallback = (count: number, retryAt: number[]) => void;
const subscribers = new Set<SyncCallback>();
const retryTimes = (m: OfflineMutation[]): number[] => m.flatMap((x) => (x.nextRetryAt ? [x.nextRetryAt] : []));

/** What waits for signal: not an invite answer, or a lock-in's notice, on its way now (its kept copy, rev4 of #703 #6). */
const waitingNow = (mutations: OfflineMutation[]): OfflineMutation[] =>
  mutations.filter((m) => !((m.type === 'rsvp' || isKeptNotice(m.type)) && isAnswerSending(m.payload?.requestId)));

/** How many waited when the queue could last be read: said when it can't be. */
const seenKey = (userId: string): string => `bw:${userId}:waiting_seen`;
const seenCount = (userId: string): number => {
  try {
    return Number(localStorage.getItem(seenKey(userId))) || 0;
  } catch {
    return 0;
  }
};
/**
 * How many changes wait in a queue this device can't read now (its storage is broken): nothing of it
 * is sent, and that has to be seen. 0: it can be read.
 */
export const unreadableWaiting = async (): Promise<number> => {
  const userId = await resolveUser();
  if (!userId || (await joined(getOfflineQueueKey(userId), getOfflineItemOrThrow).then(() => true, () => false))) return 0;
  return seenCount(userId);
};

/** What the bar counts, and when the refused ones go again. */
const countWaiting = async (): Promise<[count: number, retryAt: number[]]> => {
  const userId = currentUserId;
  const mutations = waitingNow(await getPendingMutations());
  const unread = await unreadableWaiting();
  if (!unread && userId && userId === currentUserId) {
    try {
      if (mutations.length > 0) localStorage.setItem(seenKey(userId), String(mutations.length));
      else localStorage.removeItem(seenKey(userId));
    } catch {
      // Only a count.
    }
  }
  return [Math.max(mutations.length, unread), retryTimes(mutations)];
};

const notifySubscribers = async () => {
  try {
    const now = await countWaiting();
    subscribers.forEach((cb) => cb(...now));
  } catch {
    // Ignore
  }
};

/** Another tab may have changed the queue: whoever shows it reads it again. */
export const rereadSyncQueue = (): void => void notifySubscribers();

export const subscribeToSyncQueue = (cb: SyncCallback): (() => void) => {
  subscribers.add(cb);
  countWaiting().then((now) => cb(...now)).catch(() => cb(0, []));
  return () => subscribers.delete(cb);
};

// ---------------------------------------------------------------------------
// Queue API
// ---------------------------------------------------------------------------

export const getPendingMutations = async (): Promise<OfflineMutation[]> => {
  const userId = await resolveUser();
  await queueLock; // let a pending orphan-queue migration land first
  return (await readQueue(getOfflineQueueKey(userId))) || [];
};

/** A queued change of a gig's fees, payment status, notes (the fee sheet saves these three together) or lineup. */
const carriesFees = (m: OfflineMutation): boolean =>
  m.type === 'update_event' &&
  (!!m.payload?.feeSave || !!m.payload?.extras?.lineup || FEE_COLUMNS.some((k) => k in ((m.payload?.updates as object | undefined) ?? {})));

/**
 * The fees the changes of this event still in this account's queue will leave; null when none of
 * them touches the fees or the lineup. A fee saved now would later find an older one written over
 * it, so it goes behind them (not behind a to-do or a setlist, which may wait much longer).
 */
export const waitingFees = async (eventId: string): Promise<WaitingFees | null> => {
  const pending = await getPendingMutations();
  // Its old card may still have the offline id of a gig another tab sent: changed since, it is under the real one.
  const ids = [realEventId(eventId), madeHere.get(eventId)];
  const queued = pending.filter((m) => carriesFees(m) && ids.includes(withRealEventId(m).payload?.eventId));
  if (queued.length === 0) return null;
  const out: WaitingFees = { members: new Map() };
  for (const { payload } of queued) {
    if (payload.updates && 'fee' in payload.updates) out.gig = payload.updates.fee ?? null;
    if (typeof payload.updates?.payment_status === 'string') out.paymentStatus = payload.updates.payment_status;
    const lineup = extrasOf(payload);
    // With lineupOnlyNew, only who it adds gets the fee written on it.
    for (const r of lineup?.lineup ?? []) if (!lineup?.lineupOnlyNew || !(lineup.lineupBase ?? []).includes(r.user_id)) out.members.set(r.user_id, Number(r.fee) || 0);
    for (const m of (payload.feeSave as FeeSave | undefined)?.members ?? []) out.members.set(m.user_id, m.fee);
  }
  return out;
};

/** The to-dos of this event's changes still in this account's queue, oldest first. */
export const waitingTaskChanges = async (eventId: string): Promise<QueuedTasks[]> => {
  const ids = [realEventId(eventId), madeHere.get(eventId)];
  return (await getPendingMutations())
    .filter((m) => m.type === 'update_event' && ids.includes(withRealEventId(m).payload?.eventId))
    .flatMap((m) => extrasOf(m.payload)?.tasks ?? []);
};

/** What a save writes: the event's own fields, its lineup, its to-dos, the fees. */
export type EventPart = 'row' | 'lineup' | 'tasks' | 'fees';
const touches: Record<EventPart, (payload: any) => boolean> = {
  row: (p) => Object.keys(p?.updates ?? {}).some((k) => !k.startsWith('_')) || !!p?.personalGigInput,
  lineup: (p) => !!p?.extras?.lineup,
  tasks: (p) => !!p?.extras?.tasks,
  // The musicians' fees alone leave the event's own fields as they are.
  fees: (p) => !!p?.feeSave,
};

/**
 * The id of an event made offline, still held by a form that was open while it was sent: the
 * server never knew it, only the queue can turn it into the real one.
 */
export const isOfflineEventId = (id: unknown): boolean => isTempId(id);
export const realEventId = (id: string): string => tempIdMap.get(id) ?? id;
setRealGigIds(realEventId);

/**
 * Does an earlier change of the same `parts` of this event still wait in this account's queue (or
 * its creation, for one made offline)? A later save goes behind it: sent now, the older one would
 * land on top of it afterwards. Not behind a setlist alone, which may wait much longer (#292).
 * Always true for an id made offline: only the queue knows the real one.
 */
export const eventChangeWaiting = async (eventId: string, parts: readonly EventPart[]): Promise<boolean> =>
  isTempId(eventId) ||
  (await getPendingMutations()).some((m) =>
    m.type === 'update_event' && withRealEventId(m).payload?.eventId === eventId && parts.some((part) => touches[part](m.payload)));

/** The code of a queued fee refused because someone else changed the fees meanwhile. */
const FEE_CHANGED = 'BW_FEE_CHANGED';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** RFC 4122 v4 UUID; crypto.randomUUID when available, with fallbacks. */
export const generateClientId = (): string => {
  const c: Crypto | undefined = typeof globalThis !== 'undefined' ? (globalThis as any).crypto : undefined;
  if (c && typeof c.randomUUID === 'function') {
    return c.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

/** Give create payloads a stable row id so a replayed insert cannot duplicate. */
/** A setlist the replay creates gets its row id now, so a retry cannot make a second one (B9). */
const withSetlistClientId = (payload: any): any => {
  const setlist = payload?.extras?.setlist;
  if (!setlist || typeof setlist !== 'object' || setlist.clientId) return payload;
  return { ...payload, extras: { ...payload.extras, setlist: { ...setlist, clientId: generateClientId() } } };
};

const withClientId = (payload: any): any => {
  if (!payload || typeof payload !== 'object' || payload.clientId) return payload;
  const existing = payload.eventData?.id;
  const clientId = typeof existing === 'string' && UUID_RE.test(existing) ? existing : generateClientId();
  return { ...payload, clientId };
};

/** enqueueMutation's error when the device would not store the change. */
export const OFFLINE_SAVE_FAILED = 'BW_NOT_STORED_ON_DEVICE';
/** enqueueMutation's error when another account is signed in than the one the change is for. */
export const OTHER_ACCOUNT = 'BW_OTHER_ACCOUNT';
export const isOtherAccountError = (e: unknown): boolean => (e as { code?: string } | null)?.code === OTHER_ACCOUNT;

export interface EnqueueOptions {
  /**
   * The account the change is for (the one signed in when it was made): stored in that account's
   * queue only, and refused if another one is signed in by then (Codex rev4 of #703 #2).
   */
  owner?: string | null;
  /**
   * An invite answer on its way now (kept before it goes, rev4 #6): it replaces only an earlier
   * copy of itself (same request), not the answers kept before it, which go first if it is lost.
   */
  keepOthers?: boolean;
  /** Another change that goes in right before this one, in the same write: both are kept, or neither. */
  first?: { type: OfflineMutation['type']; payload: any };
}

/** One invite answer per event (by row, for one kept before the event was known). */
const rsvpQueueKey = (p: any): string => (p?.eventId ? `e:${p.eventId}` : `m:${p?.membershipId}`);

export const enqueueMutation = async (
  type: OfflineMutation['type'],
  payload: any,
  tempId?: string,
  opts: EnqueueOptions = {},
): Promise<string> => {
  const id = tempId || newOfflineId();
  const newMutation: OfflineMutation = {
    id,
    type,
    timestamp: Date.now(),
    payload: withSetlistClientId(type === 'create_event' ? { sent: false, ...withClientId(payload) } : payload),
    retryCount: 0,
  };

  const userId = await resolveUser();
  await withQueueLock(async () => {
    // Another account signed in while it was being made: not put in that account's queue (rev4 #2).
    if (opts.owner !== undefined && ((opts.owner ?? null) !== userId || currentUserId !== userId)) {
      throw Object.assign(new Error(OTHER_ACCOUNT), { code: OTHER_ACCOUNT });
    }
    const key = getOfflineQueueKey(userId);
    let current = await readQueueToChange(key);
    if (type === 'rsvp') {
      // A second answer to the same invite replaces the first: only the
      // latest is sent (C-14). By event (the queue is the account's), from Event Detail and the
      // inbox alike (M5: Event Detail's was kept by row, the inbox's by event, and both went out).
      const rsvpKey = rsvpQueueKey;
      const same = current.filter((m) => m.type === 'rsvp' && rsvpKey(m.payload) === rsvpKey(payload));
      // The answer the server had before the first of them, not the one shown since (rev4 #5): what
      // shows again if this one is never written.
      if (same.length > 0) newMutation.payload = { ...newMutation.payload, previousStatus: same[0].payload?.previousStatus };
      // The same answer again, with no new note: the one written before still goes with it (case 116).
      const last = same[same.length - 1]?.payload;
      if (last?.note && !newMutation.payload?.note && last.status === payload?.status) {
        newMutation.payload = { ...newMutation.payload, note: last.note };
      }
      const replaced = (m: OfflineMutation) =>
        m.type === 'rsvp' && (opts.keepOthers ? !!payload?.requestId && m.payload?.requestId === payload.requestId : rsvpKey(m.payload) === rsvpKey(payload));
      current = current.filter((m) => !replaced(m));
    }
    // An item ticked, then unticked: only how it is now is sent.
    if (type === 'pack_gear') current = current.filter((m) => !(m.type === type && m.payload?.gigId === payload.gigId && m.payload?.itemId === payload.itemId));
    // Done again before it was sent: only the last one goes.
    const again = actionKey(type, payload);
    if (again) current = current.filter((m) => actionKey(m.type, m.payload) !== again);
    // A form opened on a gig made offline, sent since: kept with its real id (the map of the two is
    // lost when the app closes).
    const waiting = new Set(current.filter((m) => m.type === 'create_event').flatMap(tempIdsOf));
    const sentSince = new Map([...madeHere].filter(([t]) => !waiting.has(t)));
    const real = (m: OfflineMutation) => withRealGig(withRealEventId(withRealEventId(m), sentSince), sentSince);
    // Always after what waits already, two in the same instant or the phone's clock moved back: the order is by it.
    const last = current.reduce((most, m) => Math.max(most, m.timestamp || 0), 0);
    newMutation.timestamp = Math.max(newMutation.timestamp, last + 1);
    if (opts.first) current.push(real({ ...opts.first, id: newOfflineId(), timestamp: newMutation.timestamp++, retryCount: 0 }));
    current.push(real(newMutation));
    // Nothing stored (storage full, write aborted): the caller must not say
    // "Saved offline" (Codex review 12-13 A2).
    if (!(await writeQueue(key, current))) throw new Error(OFFLINE_SAVE_FAILED);
    noteMade([newMutation]);
  });
  notifySubscribers();
  return id;
};

/**
 * The kept copy of an invite answer taken out (its reply came: it is not sent again). By request
 * id. Best effort.
 */
export const removeAnswerRequest = async (requestId: string, owner?: string | null): Promise<void> => {
  if (!requestId) return;
  try {
    const userId = owner !== undefined ? owner : await resolveUser();
    await withQueueLock(async () => {
      const key = getOfflineQueueKey(userId);
      const current = await readWholeQueue(key);
      if (current === null || !current.some((m) => m.type === 'rsvp' && m.payload?.requestId === requestId)) return;
      answersLeft++;
      await writeQueue(key, current.filter((m) => !(m.type === 'rsvp' && m.payload?.requestId === requestId)));
    });
    notifySubscribers();
  } catch (err) {
    console.warn('[SyncQueue] could not clear the answer kept as', requestId, err);
  }
};

// Invite answers this app is sending right now (by request id): a sync pass leaves their kept copy
// alone meanwhile (the reply decides whether it is sent again).
const answersSending = new Set<string>();
export const markAnswerSending = (requestId: string, on: boolean): void => {
  if (on) answersSending.add(requestId);
  else if (answersSending.delete(requestId)) void notifySubscribers();
};
export const isAnswerSending = (requestId: string | undefined): boolean => !!requestId && answersSending.has(requestId);

// ---------------------------------------------------------------------------
// This phone's own answer requests, by event (265, Codex rev2 of #703 #8): an answer kept here
// is written over a change made since the phone read the row only if that change was one of
// these (an online answer whose reply came late or never), never over someone else's.
const OWN_ANSWERS_PREFIX = 'bw:rsvp_own:';
const OWN_ANSWERS_KEEP = 8;
type OwnAnswers = Record<string, string[]>;

// The store's read-modify-writes one at a time: two answers begun together both stay.
let ownLock: Promise<unknown> = Promise.resolve();
const withOwnLock = <T>(fn: () => Promise<T>): Promise<T> => {
  const run = ownLock.then(fn, fn);
  ownLock = run.catch(() => {});
  return run;
};
const ownKey = async (owner?: string | null) => `${OWN_ANSWERS_PREFIX}${(owner !== undefined ? owner : await resolveUser()) ?? 'anon'}`;

/** This phone's answer requests for the event so far (best effort: [] when unreadable). `owner`: whose. */
export const ownAnswerRequests = async (eventId: string, owner?: string | null): Promise<string[]> => {
  if (!eventId) return [];
  try {
    const key = await ownKey(owner);
    return await withOwnLock(async () => {
      const all = await getOfflineItem<OwnAnswers>(key);
      return Array.isArray(all?.[eventId]) ? [...all![eventId]] : [];
    });
  } catch {
    return [];
  }
};

const changeOwn = async (eventId: string, requestId: string, owner: string | null | undefined, keep: boolean): Promise<void> => {
  if (!eventId || !requestId) return;
  try {
    const key = await ownKey(owner);
    await withOwnLock(async () => {
      const all = (await getOfflineItemOrThrow<OwnAnswers>(key)) || {};
      const list = (all[eventId] || []).filter((x) => x !== requestId);
      if (keep) all[eventId] = [...list, requestId].slice(-OWN_ANSWERS_KEEP);
      else if (list.length > 0) all[eventId] = list;
      else delete all[eventId];
      await setOfflineItem(key, all);
    });
  } catch (err) {
    console.warn('[SyncQueue] could not keep the answer request', err);
  }
};

/**
 * An answer's place among this phone's answers for the event, taken when it is begun, in the order
 * they are begun (Codex rev5 of #703 #2): `pick` chooses its request id under the same lock, so two
 * answers begun together never each take the other for the newer one. The id goes last; `before`:
 * the ones begun before it. Unreadable: `before` is [] and nothing is kept (best effort).
 */
export const reserveOwnAnswerRequest = (
  eventId: string, owner: string | null, pick: () => string | Promise<string>, status?: string,
): Promise<{ requestId: string; before: string[] }> => {
  const key = `${OWN_ANSWERS_PREFIX}${owner ?? 'anon'}`;
  return withOwnLock(async () => {
    // Unreadable: tried once more, then nothing is sent or kept (an empty history would take an
    // earlier answer for a newer one: Codex rev6 of #703 #5).
    const all = (await getOfflineItemOrThrow<OwnAnswers>(key).catch(() => getOfflineItemOrThrow<OwnAnswers>(key))) || {};
    const requestId = await pick();
    if (status) answerStatuses.set(requestId, status);
    if (!eventId) return { requestId, before: [] };
    const before = (all[eventId] || []).filter((x) => x !== requestId);
    all[eventId] = [...before, requestId].slice(-OWN_ANSWERS_KEEP);
    if (!(await setOfflineItem(key, all))) console.warn('[SyncQueue] could not keep the answer request');
    return { requestId, before };
  });
};

// The answer each request begun in this app carries: a later one that is the same answer does not
// take over an earlier one's notice (it is 'unchanged' then: told by neither, rev5 of #703 #8).
const answerStatuses = new Map<string, string>();

/**
 * Has this phone begun another answer for the event since `own` was taken, one not known to be
 * `status` too (Codex rev5 of #703 #8)? That one is what the admins hear and the screen shows.
 */
export const newerOtherAnswer = async (
  eventId: string, own: string[], requestId: string, status: string, owner?: string | null,
): Promise<boolean> =>
  (await ownAnswerRequests(eventId, owner)).some((id) => id !== requestId && !own.includes(id) && answerStatuses.get(id) !== status);

/**
 * Kept when the answer is begun, before anything is read or sent (Codex rev4 of #703 #1): an answer
 * given after it, while it is still on its way, counts it as earlier; from then on it may have
 * changed the row.
 */
export const rememberOwnAnswerRequest = (eventId: string, requestId: string, owner?: string | null): Promise<void> =>
  changeOwn(eventId, requestId, owner, true);

/**
 * Taken out once it is known it wrote nothing (refused, never sent, not stored: rev4 #4): an older
 * answer is not taken as overtaken by it.
 */
export const forgetOwnAnswerRequest = (eventId: string, requestId: string, owner?: string | null): Promise<void> =>
  changeOwn(eventId, requestId, owner, false);

export const removeMutation = async (id: string): Promise<void> => {
  const userId = await resolveUser();
  await withQueueLock(async () => {
    const key = getOfflineQueueKey(userId);
    const current = await readWholeQueue(key);
    if (current === null) return;
    if (current.some((m) => m.id === id && m.type === 'rsvp')) answersLeft++;
    if (!(await writeQueue(key, current.filter((m) => m.id !== id)))) console.warn('[SyncQueue] could not store the queue without', id);
  });
  notifySubscribers();
};

/**
 * Changes a queued mutation's payload in place (317: a waiting song or setlist
 * edited again): it keeps its place and is still sent once. `change` gets the
 * mutation and returns its new payload, or null to leave it. False when none
 * matches (it was sent meanwhile) or the device didn't store the change.
 */
export const changeQueuedMutation = async (
  pick: (m: OfflineMutation) => boolean,
  change: (m: OfflineMutation) => any,
  owner?: string | null,
): Promise<boolean> => {
  const userId = await resolveUser();
  if (owner !== undefined && (owner ?? null) !== userId) return false;
  const done = await withQueueLock(async () => {
    const key = getOfflineQueueKey(userId);
    const current = await readQueueToChange(key);
    const at = current.findIndex(pick);
    if (at < 0) return false;
    const payload = change(current[at]);
    if (payload == null) return false;
    const next = [...current];
    next[at] = { ...current[at], payload, rev: (current[at].rev ?? 0) + 1 };
    return writeQueue(key, next);
  });
  notifySubscribers();
  return done;
};

/** Takes queued mutations out (317: a late answer saved the song after all). Best effort. */
export const removeQueuedMutations = async (pick: (m: OfflineMutation) => boolean): Promise<void> => {
  const userId = await resolveUser();
  await withQueueLock(async () => {
    const key = getOfflineQueueKey(userId);
    const current = await readWholeQueue(key);
    if (current === null || !current.some(pick)) return;
    await writeQueue(key, current.filter((m) => !pick(m)));
  }).catch(() => undefined);
  notifySubscribers();
};

/**
 * Removes the offline queue of the given user (default: current user) plus
 * the legacy global queue. clearOfflineCache() on logout also covers this.
 */
export const clearOfflineQueue = async (userId?: string | null): Promise<void> => {
  const target = userId !== undefined ? userId : await resolveUser();
  await withQueueLock(async () => {
    await removeOfflineItem(getOfflineQueueKey(target));
    if (target) await removeOfflineItem(`${KEPT_QUEUE_PREFIX}${target}`);
    await removeOfflineItem(LEGACY_MUTATION_QUEUE_KEY);
  });
  tempIdMap.clear();
  madeHere.clear();
  notifySubscribers();
};

// ---------------------------------------------------------------------------
// Sync
// ---------------------------------------------------------------------------

const isTempId = (id: unknown): id is string => typeof id === 'string' && id.startsWith('offline_');

/** Every temp id a create mutation can be referenced by. */
export const tempIdsOf = (m: OfflineMutation): string[] =>
  [m.id, m.payload?.eventData?.id, m.payload?.eventData?._tempId].filter(isTempId);

const errorMessage = (err: any): string =>
  String(err?.message || err?.error_description || err || 'Unknown error');

const errorCode = (err: any): string | undefined =>
  err && typeof err === 'object' && err.code != null ? String(err.code) : undefined;

/** Postgres unique_violation: on a create with a client id it means "already inserted". */
const isDuplicateKeyError = (err: any): boolean => errorCode(err) === '23505';

/**
 * Errors worth retrying indefinitely (connectivity, auth/session, server
 * load). Anything else (RLS 42501, constraint / type errors, 4xx) counts
 * towards MAX_RETRIES.
 */
export const isTransientSyncError = (error: any): boolean => {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true;
  const err = causeOf(error);
  const code = errorCode(err);
  const msg = errorMessage(err).toLowerCase();
  if (code === 'PGRST301' || msg.includes('jwt') || msg.includes('not authenticated') || msg.includes('authentication is required')) {
    return true;
  }
  if (code && /^[0-9A-Z]{5}$/.test(code)) {
    // SQLSTATE: connection exception, transaction rollback, insufficient resources, operator intervention
    return /^(08|40|53|57)/.test(code);
  }
  // PostgREST could not reach its database: the server's outage, not a refusal.
  if (isServerUnreachable(err) || isAnsweredLate(err)) return true;
  if (code && code.startsWith('PGRST')) return false;
  const status = Number(err?.status);
  if (status === 401 || status === 408 || status === 429 || status >= 500) return true;
  return isOfflineError(error) || isNoAnswer(error);
};

/** One more try the server answered too late, or undefined when that is not what happened. */
const lateTry = (m: OfflineMutation, error: unknown): OfflineMutation['late'] =>
  isAnsweredLate(error) && (typeof navigator === 'undefined' || navigator.onLine)
    ? { tries: (m.late?.tries ?? 0) + 1, since: m.late?.since ?? Date.now() }
    : undefined;

/** Extras still to save for an event whose row is on the server now. */
interface ExtrasLeft {
  eventId: string;
  extras: QueuedEventExtras;
  error: any;
  /** Only the setlist, with no room in the refused list (#292): retried, never dropped. */
  waiting?: boolean;
}

type ExecOutcome =
  | { ok: true; realId?: string; extrasLeft?: ExtrasLeft; quiet?: boolean; previous?: string | null; row?: AnswerRow; editsLeft?: boolean }
  | { ok: false; error: any; orphaned?: boolean; refused?: boolean; extrasLeft?: ExtrasLeft; row?: AnswerRow; noAnswer?: boolean };

/**
 * Replays the extras; what failed comes back to stay in the queue (audit 05
 * #6). `owner`: the queue's account, under which a refused setlist is filed
 * (#292). A setlist with no room in the refused list (SETLIST_WAITING) is
 * `waiting`: it stays queued and is never dropped.
 */
const replayExtras = async (eventId: string, extras: QueuedEventExtras, owner: string | null): Promise<ExtrasLeft | undefined> => {
  const failed = await replayEventExtras(eventId, extras, owner);
  const left = Array.isArray(failed) ? remainingExtras(extras, failed) : null;
  if (!left) return undefined;
  const waiting = failed.includes(SETLIST_WAITING);
  const error = waiting
    ? Object.assign(new Error('BW_REFUSED_FULL'), { code: 'BW_REFUSED_FULL' })
    : failed.error ?? new Error(`Not saved: ${failed.join(', ')}`);
  return { eventId, extras: left, error, ...(waiting ? { waiting: true } : {}) };
};

/** A queued retry of only the extras that failed, for an event already saved. */
const extrasOnlyMutation = (from: OfflineMutation, left: ExtrasLeft): OfflineMutation => ({
  id: from.type === 'update_event' && from.payload?.extrasOnly ? from.id : `extras_${from.id}`,
  type: 'update_event',
  timestamp: from.timestamp,
  // A lineup still to write asks again whether the gig is off: nobody is invited to a cancelled one.
  payload: {
    eventId: left.eventId, updates: {}, extrasOnly: true, extras: left.extras,
    ...(from.payload?.editedAs && left.extras?.lineup ? { editedAs: from.payload.editedAs } : {}),
  },
  retryCount: 0,
});

/** Cancelled, deleted as it was seen, an expense, a stage: "Not saved" keeps the whole of it, to send again. */
/** A song of mine being made or changed. */
export const isSongSave = (m: OfflineMutation, songId: string): boolean =>
  (m.type === 'edit_song' && m.payload?.songId === songId) || (m.type === 'create_song' && m.payload?.clientId === songId);
const isAction = (m: OfflineMutation): boolean => isKeptAction(m.type) || (m.type === 'delete_event' && !!m.payload?.asSeen);

const resolveEventId = (eventId: any): { id: any; orphaned: boolean } => {
  if (!isTempId(eventId)) return { id: eventId, orphaned: false };
  const real = tempIdMap.get(eventId);
  return real ? { id: real, orphaned: false } : { id: eventId, orphaned: true };
};

/** Stores the total worked out for a queued edit, so a later try (or start) never moves it twice. */
const keepPayload = (mutation: OfflineMutation, owner: string | null, keys: readonly string[]) =>
  withQueueLock(async () => {
    const key = getOfflineQueueKey(owner);
    const stored = await readWholeQueue(key);
    if (!stored) return;
    const next = stored.map((m) => (m.id === mutation.id ? { ...m, payload: { ...m.payload, ...Object.fromEntries(keys.filter((k) => mutation.payload[k] !== undefined).map((k) => [k, mutation.payload[k]])) } } : m));
    if (!(await writeQueue(key, next))) throw new Error(OFFLINE_SAVE_FAILED);
  });

/** Who this change is about to take off its lineup is written on it first: told once it is saved, also after a restart. */
const noteTakenOff = async (mutation: OfflineMutation, eventId: string, extras: QueuedEventExtras | null, owner: string | null): Promise<void> => {
  const { lineup, lineupBase, removal } = extras ?? {};
  if (!extras || !lineup || !removal) return;
  const { data, error } = await supabase.from('event_members').select('user_id, status').eq('event_id', eventId);
  if (error) throw error;
  const rows = (data || []) as { user_id: string; status?: string | null }[];
  const declined = new Set(rows.filter((r) => r.status === 'declined').map((r) => r.user_id));
  const leaving = lineupDiff(rows, lineup, lineupBase).removed.filter((id) => id !== removal.actorId && !declined.has(id) && !removal.ids.includes(id));
  if (leaving.length === 0) return;
  extras.removal = { ...removal, ids: [...removal.ids, ...leaving] };
  await keepPayload(mutation, owner, ['extras']);
};

/** The code of a change that found no room in "Not saved": it waits in the queue. */
const REFUSED_FULL = 'BW_REFUSED_FULL';

/**
 * The event's own fields, only over the ones the edit was made on (second audit E1). What someone
 * else changed too is not written: it goes to "Not saved" with both versions, to pick one, and
 * leaves this entry, so a later try never asks again. The rest is saved. `clashed`: what was filed.
 */
const sendRow = async (mutation: OfflineMutation, eventId: string, owner: string | null, clashed: DroppedMutation[]): Promise<{ ok: true; row: EventRow } | Extract<ExecOutcome, { ok: false }>> => {
  for (let tries = 0; tries < 5; tries++) {
    const { updates, opened } = mutation.payload as RowEdit;
    const out = await saveEventRow(eventId, { updates, opened });
    if (out.kind === 'saved') return { ok: true, row: out.row };
    if (out.kind === 'error') return { ok: false, error: out.error };
    for (const clash of out.clashes) {
      const refused = clashedEventChange(`${mutation.id}:${clash.unit}`, eventId, clash, out.row, mutation.payload, t);
      if (!owner || !keepRefused(owner, refused, 'refused', 'changed')) return { ok: false, error: Object.assign(new Error(REFUSED_FULL), { code: REFUSED_FULL }) };
      // Made on top of one refused before it: this one holds it too.
      for (const op of readRefusedLiveOps(owner)) {
        if (op.kind === 'eventChange' && op.eventId === eventId && op.clash?.unit === clash.unit && op.clash.id !== refused.clash?.id && sameUnit(clash.unit, op.clash.mine, opened)) removeRefusedLiveOp(owner, refusedId(op));
      }
      clashed.push({
        mutation: { ...mutation, id: `${mutation.id}_${clash.unit}`, payload: { eventId, updates: clash.mine } },
        error: '', reason: 'refused', changed: 'row', kept: true, title: refused.title,
      });
      mutation.payload = { ...mutation.payload, ...settleClash(mutation.payload as RowEdit, clash, 'theirs') };
      await keepPayload(mutation, owner, ['updates', 'opened']);
    }
  }
  return { ok: false, error: new Error('The event keeps changing') };
};

/** The longest a first send is waited for: a write is given up 15 s after it began (writeDeadline.ts), 4 of them gone already. */
const FIRST_SEND_MS = 12_000;

/** Sent with keptActionReplay: with no answer it waits; anything else the server says is its answer. */
const sendKept = async (send: () => Promise<KeptOutcome>): Promise<ExecOutcome> => {
  let error: unknown;
  try {
    const out = await send();
    if (out.ok) return { ok: true };
    if (out.refused) return { ok: false, error: out.error, refused: true };
    error = out.error;
  } catch (err) {
    error = err;
  }
  const refused = !!(error as { refused?: unknown } | null)?.refused || !isTransientSyncError(error);
  return { ok: false, error, ...(refused ? { refused } : {}) };
};

/** `made`: a band gig's create as it is stored, when edits made while it waited are folded into `mutation`. */
const executeMutation = async (mutation: OfflineMutation, owner: string | null = null, clashed: DroppedMutation[] = [], made?: OfflineMutation): Promise<ExecOutcome> => {
  if (isRepertoireMutation(mutation.type)) {
    const out = await replayRepertoire(mutation.type, mutation.payload, owner);
    if (out.ok) await keepSentRepertoire(mutation.type, mutation.payload).catch(() => undefined);
    return out.ok ? { ok: true } : { ok: false, error: out.error, ...(out.refused ? { refused: true } : {}) };
  }
  if (isKeptAction(mutation.type)) {
    const { type, payload } = mutation;
    const target = resolveEventId(payload?.eventId);
    if (target.orphaned) return { ok: false, orphaned: true, error: new Error(`Offline event ${payload?.eventId} no longer pending`) };
    return sendKept(() => replayKeptAction(type, payload?.eventId ? { ...payload, eventId: target.id } : payload));
  }
  if (mutation.type === 'pack_gear') {
    // Refused: off the lineup since, or the gig or the item is gone.
    const { error } = await packGear(mutation.payload);
    return error ? { ok: false, error, refused: !isTransientSyncError(error) } : { ok: true };
  }
  if (mutation.type === 'rsvp') {
    const p = (mutation.payload || {}) as QueuedRsvp;
    const { membershipId, status, eventId, date, startTime } = p;
    const code = (c: string) => Object.assign(new Error(c), { code: c });
    // 265: checked and written by the server in one step (H12), on the row answered, and only over
    // the row as this phone read it, or over this phone's own later changes (M5, Codex rev2 #4 #7 #8).
    // Kept by a build from before 12-17 (no request id, nothing read kept): it can't be checked
    // against a newer answer or another invitation, so it isn't sent; the member answers again
    // (Codex rev3 of #703 #6).
    if (!p.requestId || p.seenAt === undefined || startTime === undefined) {
      return { ok: false, error: code('BW_RSVP_SUPERSEDED'), refused: true };
    }
    if (eventId) {
      await rememberOwnAnswerRequest(eventId, p.requestId, owner);
      const r = await eventsService.answerOwnInvite(eventId, status, {
        day: date ?? null, start: startTime, requestId: p.requestId, memberId: membershipId || undefined,
        invitedAt: p.invitedAt, seenAt: p.seenAt, own: p.own, user: owner ?? undefined, series: p.series,
      });
      if (!r.missing) {
        if (r.error) return { ok: false, error: r.error, refused: !isTransientSyncError(r.error) };
        const result = r.data?.result;
        // Another account signed in on this phone meanwhile (rev3 #10): nothing was written; it
        // stays in its owner's queue for when they are back (read as "not authenticated").
        if (result === 'other_user') return { ok: false, error: Object.assign(new Error('BW_RSVP_OTHER_USER: not authenticated as the answer\'s account'), { code: 'BW_RSVP_OTHER_USER' }) };
        // The member's row as the server has it now, whatever the reply (rev4 #4 #5).
        const rowStatus = r.data?.member?.status;
        const row = rowStatus ? { eventId, status: String(rowStatus) } : undefined;
        // Written nothing: not this phone's any more, an older answer isn't overtaken by it (rev4 #4).
        if (result !== 'saved' && result !== 'unchanged') await forgetOwnAnswerRequest(eventId, p.requestId, owner);
        // Begun on this phone after this one: that answer is the one the admins hear (rev3 #4, rev5 #8).
        const newerHere = async () =>
          (await ownAnswerRequests(eventId, owner)).some((id) => id !== p.requestId && !(p.own || []).includes(id));
        const newerOther = () => newerOtherAnswer(eventId, p.own || [], p.requestId!, status, owner);
        // Case 116: the note given with the answer goes with it. Not written (no signal): the answer
        // is sent again as itself (same reply) and the note with it, never one without the other.
        if ((result === 'saved' || result === 'unchanged') && p.note && owner) {
          const w = await eventsService.saveOwnAnswerNote(eventId, owner, p.note);
          if (w.error && isTransientSyncError(w.error)) return { ok: false, error: w.error };
        }
        // The admins are told the answer it replaced on the server (rev2 #9), not this phone's guess.
        if (result === 'saved') return (await newerOther()) ? { ok: true, quiet: true, row } : { ok: true, previous: r.data?.previous ?? null, row };
        // Already the answer: nothing to tell, unless a note came with it (case 116).
        if (result === 'unchanged') return p.note && !(await newerOther()) ? { ok: true, previous: status, row } : { ok: true, quiet: true, row };
        if (result === 'moved') return { ok: false, error: code('BW_RSVP_DATE_MOVED'), refused: true, row };
        // A newer answer given on this phone after this one stands (rev3 #4): nothing to say.
        if (result === 'stale' && (await newerHere())) {
          return { ok: true, quiet: true, row };
        }
        // Someone answered since, or this is another invitation now (rev2 #5 #7): not sent, said so.
        if (result === 'stale' || result === 'replaced') return { ok: false, error: code('BW_RSVP_SUPERSEDED'), refused: true, row };
        return { ok: false, error: new Error('BW_RSVP_REFUSED'), refused: true, row };
      }
    }
    // Before 265 is on the server: the check, then the write, as before.
    // The answer was for a day and a time: if the admin has moved the event since, it is not sent
    // (it would confirm the new date without the member: Codex audit 12-17). They are asked again.
    if (eventId && date) {
      const when = await eventsService.getEventWhen(eventId);
      if (when.error) return { ok: false, error: when.error, refused: !isTransientSyncError(when.error) };
      if (!when.data) return { ok: false, error: new Error('BW_RSVP_REFUSED'), refused: true };
      const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : null);
      // The day answered for must still be one of its dates (M4: a repeating rehearsal's, the first included).
      const gone = !occursOn({ date: when.data.date, is_recurring: when.data.isRecurring, recurrence_rule: when.data.recurrenceRule }, date);
      const moved = gone || (startTime !== undefined && hhmm(when.data.startTime) !== hhmm(startTime));
      if (moved) return { ok: false, error: code('BW_RSVP_DATE_MOVED'), refused: true };
    }
    // An answer given offline from the inbox: its row is found now (Codex audit 12-17, 04 #8).
    let rowId = membershipId;
    if (!rowId) {
      if (!eventId || !owner) return { ok: false, error: new Error('BW_RSVP_REFUSED'), refused: true };
      const row = await eventsService.getUserEventMembership(eventId, owner);
      if (row.error) return { ok: false, error: row.error, refused: !isTransientSyncError(row.error) };
      if (!row.data?.id) return { ok: false, error: new Error('BW_RSVP_REFUSED'), refused: true };
      rowId = row.data.id;
    }
    const { data, error } = await eventsService.respondToEventInvite(rowId, status);
    if (!error && data) {
      // Case 116: the note goes with the answer (on a network failure both go again).
      if (p.note && eventId && owner) {
        const w = await eventsService.saveOwnAnswerNote(eventId, owner, p.note);
        if (w.error && isTransientSyncError(w.error)) return { ok: false, error: w.error };
      }
      return { ok: true };
    }
    // No row came back: the member is no longer on the event (or it was deleted).
    return { ok: false, error: error || new Error('BW_RSVP_REFUSED'), refused: !error || !isTransientSyncError(error) };
  }
  if (mutation.type === 'create_event') {
    // Sent before with no answer: sent the same again, so what the server has is known; its edits go after it.
    const editsAfter = !!made && maybeThere(made);
    const { eventData, memberIds, isPersonalGig, personalGigInput, clientId } = (editsAfter ? made : mutation).payload || {};
    let result: { data: any; error: any };
    if (isPersonalGig && personalGigInput) {
      const input = (clientId ? { ...personalGigInput, id: clientId } : personalGigInput) as eventsService.CreatePersonalGigInput;
      result = await eventsService.createPersonalGig(input);
    } else {
      // Clean temporary offline flags from DB payload
      const { _isPendingSync, _tempId, id, eventId, ...cleanEventData } = eventData || {};
      // A rehearsal for a gig made with no signal too: that gig's id on the server, now it is there.
      if (cleanEventData.for_event_id) cleanEventData.for_event_id = realEventId(cleanEventData.for_event_id);
      const normalizedMembers = Array.isArray(memberIds)
        ? memberIds
            .map((m: any) => ({
              user_id: m.user_id || m.id,
              role: m.role || undefined,
              fee: m.fee != null ? Number(m.fee) || 0 : 0,
              status: m.status || 'pending',
            }))
            .filter((m: any) => Boolean(m.user_id))
        : undefined;
      result = await eventsService.createEvent(
        clientId ? { ...cleanEventData, id: clientId } : cleanEventData,
        normalizedMembers
      );
    }
    const extras = isPersonalGig ? null : extrasOf(mutation.payload);
    if (!result.error && result.data) {
      const realId = result.data.id || clientId;
      if (editsAfter) return { ok: true, realId, editsLeft: true };
      // Setlist, to-dos, rider & stage saved with the gig offline.
      const extrasLeft = extras && realId ? await replayExtras(realId, extras, owner) : undefined;
      return { ok: true, realId, extrasLeft };
    }
    if (clientId && isDuplicateKeyError(result.error)) {
      // The first attempt reached the server (e.g. it only timed out on the
      // client) but may have stopped before the lineup: add what is missing.
      // A personal gig's one row is its earnings record (role solo), always
      // built from the gig itself: a folded edit changes its fee, never
      // memberIds (Codex review 12-13 A6: it was skipped, so one lost answer
      // to the first insert left the gig without its earnings).
      // Edited while it waited: the rest as first queued (the edits, sent on their own after this, are
      // made on that).
      const first = made ? made.payload?.memberIds : memberIds;
      const lineup = !isPersonalGig && Array.isArray(first)
        ? first
            .map((m: any) => ({
              event_id: clientId,
              user_id: m.user_id || m.id,
              role: m.role || null,
              fee: m.fee != null ? Number(m.fee) || 0 : 0,
              status: m.status || 'pending',
            }))
            .filter((m: any) => Boolean(m.user_id))
        : [];
      if (isPersonalGig && personalGigInput?.userId) {
        const fee = personalGigInput.fee != null ? Number(personalGigInput.fee) || 0 : 0;
        lineup.push({ event_id: clientId, user_id: personalGigInput.userId, role: 'solo', fee, status: 'confirmed' });
      }
      if (lineup.length > 0) {
        const put = (rows: typeof lineup) => supabase
          .from('event_members')
          .upsert(rows, { onConflict: 'event_id,user_id', ignoreDuplicates: true });
        let { error: lineupErr } = await put(lineup);
        if (lineupErr && made && !isTransientSyncError(lineupErr)) {
          // One who left the band meanwhile is refused, and everyone with them: without who the edits took off.
          const stay = new Set((mutation.payload?.memberIds ?? []).map((m: any) => m.user_id || m.id));
          const rest = lineup.filter((r) => stay.has(r.user_id));
          if (rest.length < lineup.length) lineupErr = rest.length > 0 ? (await put(rest)).error : null;
        }
        if (lineupErr) {
          console.warn('[syncQueue] lineup after duplicate create:', lineupErr);
          // Signal lost again: the create stays queued and the next pass
          // repairs the lineup before anything else (A6: it left the queue
          // and the gig kept no lineup).
          if (isTransientSyncError(lineupErr)) return { ok: false, error: lineupErr };
        }
      }
      // Edited while the create was pending (folded into it): the row on
      // the server still has the first values, so the edit is applied now.
      if (isPersonalGig && personalGigInput && mutation.payload?.personalEdited) {
        const { error: editErr } = await eventsService.updatePersonalGig({ ...personalGigInput, eventId: clientId });
        if (editErr) return { ok: false, error: editErr };
      }
      // The setlist, the to-dos and the invites wait for the edits (the pass sends both next).
      if (made) return { ok: true, realId: clientId, editsLeft: true };
      const extrasLeft = extras ? await replayExtras(clientId, extras, owner) : undefined;
      return { ok: true, realId: clientId, extrasLeft };
    }
    return { ok: false, error: result.error || new Error('Create returned no data') };
  }

  if (mutation.type === 'update_event') {
    const { eventId, updates, isPersonalGig, personalGigInput } = mutation.payload || {};
    const target = resolveEventId(eventId);
    if (target.orphaned) {
      return { ok: false, orphaned: true, error: new Error(`Offline event ${eventId} no longer pending`) };
    }
    if (isPersonalGig && personalGigInput) {
      if (mutation.payload.opened) {
        const sent = await sendRow(mutation, target.id, owner, clashed);
        if (!sent.ok) return sent;
        const { error } = 'fee' in mutation.payload.updates ? await eventsService.savePersonalGigFee(target.id, personalGigInput.userId, mutation.payload.updates.fee) : { error: null };
        return error ? { ok: false, error } : { ok: true };
      }
      const { error } = await eventsService.updatePersonalGig({ ...personalGigInput, eventId: target.id });
      return error ? { ok: false, error } : { ok: true };
    }
    let extras = extrasOf(mutation.payload);
    // An edit never writes the status: builds before this one queued "confirmed" (and the event's
    // type as it was opened) with every save of the Edit page, which put a cancelled gig back on.
    const { _isPendingSync, _tempId, status: sentStatus, ...cleanUpdates } = updates || {};
    if (sentStatus !== undefined) delete cleanUpdates.event_type;
    // Cancelled by another admin while it was being edited: nothing is written on it (who was added
    // would be invited to a gig that is off), and what was typed is kept in "Not saved" with why.
    if (mutation.payload?.editedAs || sentStatus !== undefined) {
      try {
        if (await isCancelledNow(target.id)) {
          return { ok: false, refused: true, error: Object.assign(new Error(t('This event was canceled meanwhile, so your changes weren’t saved.')), { code: EVENT_CANCELLED }) };
        }
      } catch (error) {
        return { ok: false, error };
      }
    }
    // 12-20 #118(b): the fees of the fee and lineup sheets go first, only over the ones the sheet
    // loaded (282's bw_save_event_fees). Someone else changed one meanwhile: the whole entry is
    // refused, nothing of it is written, and it is shown in "Not saved" with why. Saved already by
    // an earlier send whose reply was lost: the database knows its id and writes nothing again.
    const feeSave = mutation.payload?.feeSave as FeeSave | undefined;
    if (feeSave) {
      const { fees, rest } = splitFeePatch(cleanUpdates);
      // Made on this phone's copy of the lineup (#118): the total moves by what was changed, from the
      // server's rows (this entry goes before the lineup's, so before anyone is taken off).
      const { total, lineupOnly } = mutation.payload as PageMoney;
      let out: Awaited<ReturnType<typeof sendPageMoney>>;
      try {
        out = await sendPageMoney(target.id, { fees, save: feeSave, total, lineupOnly }, () => keepPayload(mutation, owner, ['total', 'lineupOnly']));
      } catch (error) {
        return { ok: false, error };
      }
      if (out.kind === 'stale') {
        return { ok: false, refused: true, error: Object.assign(new Error(t('Changed elsewhere. Reload to see the latest.')), { code: FEE_CHANGED }) };
      }
      if (out.kind !== 'saved') return { ok: false, error: out.error, noAnswer: out.kind === 'noAnswer' };
      for (const k of Object.keys(cleanUpdates)) if (!(k in rest)) delete cleanUpdates[k];
    }
    try {
      await noteTakenOff(mutation, target.id, extras, owner);
    } catch (error) {
      return { ok: false, error };
    }
    if (mutation.payload?.extrasOnly) {
      // The event row is saved already: only the extras that failed last time.
      const extrasLeft = extras ? await replayExtras(target.id, extras, owner) : undefined;
      return extrasLeft ? { ok: false, error: extrasLeft.error, extrasLeft } : { ok: true };
    }
    // A setlist kept queued by a #292-only build (lastError BW_REFUSED_FULL,
    // no updates): the event row is already saved.
    if (!(mutation.lastError === 'BW_REFUSED_FULL' && Object.keys(cleanUpdates).length === 0)) {
      // Who was taken off leaves first: a new date asks the lineup again (258), not them (final
      // audit #14). Not done now: the lineup step below does it, as before.
      if (extras?.lineup) {
        await takeOutRemoved(target.id, extras.lineup.map((r) => r.user_id), extras.lineupBase).catch((err) => {
          console.warn('[syncQueue] lineup removal before the update not saved for', target.id, err);
        });
      }
      if (mutation.payload?.opened) {
        const sent = await sendRow(mutation, target.id, owner, clashed);
        if (!sent.ok) return sent;
      } else if (!feeSave || Object.keys(cleanUpdates).length > 0) {
        const { error } = await eventsService.updateEvent(target.id, cleanUpdates);
        if (error) return { ok: false, error };
      }
    }
    // Lineup, setlist and to-dos edited offline.
    const extrasLeft = extras ? await replayExtras(target.id, extras, owner) : undefined;
    return { ok: true, extrasLeft };
  }

  if (mutation.type === 'delete_event') {
    const target = resolveEventId(mutation.payload?.eventId);
    if (target.orphaned) {
      return { ok: false, orphaned: true, error: new Error(`Offline event ${mutation.payload?.eventId} no longer pending`) };
    }
    if (mutation.payload?.asSeen) return sendKept(() => replayDelete({ ...mutation.payload, eventId: target.id }));
    const { error } = await eventsService.deleteEvent(target.id);
    return error ? { ok: false, error } : { ok: true };
  }

  return { ok: false, orphaned: true, error: new Error(`Unknown mutation type ${(mutation as any).type}`) };
};

/** The mutation with its temp event id replaced by the real one, once known. */
export const withRealEventId = (m: OfflineMutation, map: Map<string, string> = tempIdMap): OfflineMutation => {
  const eventId = m.payload?.eventId;
  if (m.type === 'create_event' || !isTempId(eventId)) return m;
  const real = map.get(eventId);
  return real ? { ...m, payload: { ...m.payload, eventId: real } } : m;
};

/** The id of the gig a rehearsal waiting to be made is for. */
const forGigOf = (m: OfflineMutation): string | undefined => (m.type === 'create_event' ? m.payload?.eventData?.for_event_id : undefined);
/** A rehearsal made for a gig made offline too, with that gig's real id once it is known. */
const withRealGig = (m: OfflineMutation, map: Map<string, string> = tempIdMap): OfflineMutation => {
  const real = map.get(forGigOf(m) ?? '');
  if (!real) return m;
  const { eventData, extras } = m.payload;
  return { ...m, payload: { ...m.payload, eventData: { ...eventData, for_event_id: real }, ...(extras?.subs ? { extras: { ...extras, subs: { ...extras.subs, gigId: real } } } : {}) } };
};

/**
 * Queued changes of a gig made offline that isn't in the queue any more: another tab sent it (or gave
 * it up). There on the server, its real id is known from here on. False: no answer, ask again later.
 */
const findSentElsewhere = async (queue: OfflineMutation[]): Promise<boolean> => {
  const waiting = new Set(queue.filter((m) => m.type === 'create_event').flatMap(tempIdsOf));
  const named = new Set(queue.map((m) => forGigOf(m) ?? (m.type === 'create_event' ? undefined : m.payload?.eventId)).filter(isTempId));
  for (const temp of named) {
    const id = madeHere.get(temp);
    if (!id || waiting.has(temp) || tempIdMap.has(temp)) continue;
    const { data, error } = await supabase.from('events').select('id').eq('id', id).maybeSingle();
    if (error && isTransientSyncError(error)) return false;
    if (data) tempIdMap.set(temp, id);
  }
  return true;
};

/** Merge an update to a not-yet-synced event into its pending create. */
const foldUpdateIntoCreate = (create: OfflineMutation, update: OfflineMutation): OfflineMutation => {
  const { eventId: _ignored, ...gigFields } = update.payload?.personalGigInput || {};
  const payload = {
    ...create.payload,
    eventData: { ...(create.payload?.eventData || {}), ...(update.payload?.updates || {}) },
  };
  const updateExtras = extrasOf(update.payload);
  const extras = mergeExtras(extrasOf(create.payload), updateExtras);
  if (extras) payload.extras = extras;
  // The lineup edited before the create synced becomes the create's lineup.
  if (updateExtras?.lineup) payload.memberIds = updateExtras.lineup;
  // The fee sheet's: only the fees change, everyone keeps their role.
  const fees = new Map((update.payload?.feeSave as FeeSave | undefined)?.members.map((m) => [m.user_id, m.fee]) ?? []);
  if (fees.size > 0 && Array.isArray(payload.memberIds)) {
    payload.memberIds = payload.memberIds.map((m: any) => (fees.has(m.user_id || m.id) ? { ...m, fee: fees.get(m.user_id || m.id) } : m));
  }
  if (create.payload?.personalGigInput && update.payload?.personalGigInput) {
    payload.personalGigInput = { ...create.payload.personalGigInput, ...gigFields };
    // A replay that meets the first attempt's row applies these on top.
    payload.personalEdited = true;
  }
  return { ...create, payload };
};

/**
 * A band gig's create, as stored, and the edits made while it waited. The first time it is sent they
 * are put in it and it is stored like that, marked `sent` (keepAsSent): with no answer, the server has
 * exactly that or nothing. The edits made after stay apart, and go on it once it is there. One queued
 * by an older app has no mark: nobody knows if it was sent, so it counts as sent.
 */
interface FoldedCreate { create: OfflineMutation; edits: OfflineMutation[] }
const maybeThere = (create: OfflineMutation): boolean => create.payload?.sent !== false;
/** The server refused it: is it surely not there? (The gig may have gone in, and only its lineup been refused.) */
const surelyNotThere = async (create: OfflineMutation): Promise<boolean> => {
  const { data, error } = await supabase.from('events').select('id').eq('id', create.payload?.clientId).maybeSingle();
  return !error && !data;
};

/**
 * The create met its own gig on the server (sent before, its answer lost): that one has the values it
 * was first sent with, so the edits go on it one by one, as edits of any gig (final audit H1: they were
 * dropped). What they carry besides the row, the fees and the lineup is in the create's extras already.
 */
const editsOfLanded = ({ create, edits }: FoldedCreate, realId: string): OfflineMutation[] => {
  let on: string[] = (create.payload?.memberIds ?? []).map((m: any) => m.user_id || m.id);
  const out: OfflineMutation[] = [];
  for (const edit of edits) {
    const { lineup, lineupBase, lineupOnlyNew, lineupSheet } = extrasOf(edit.payload) ?? {};
    // The whole lineup as it was set, made on the one the gig waited with.
    const extras: QueuedEventExtras = lineup
      ? { lineup, lineupBase: [...new Set([...on, ...(lineupBase ?? [])])], ...(lineupOnlyNew ? { lineupOnlyNew } : {}), ...(lineupSheet ? { lineupSheet } : {}) }
      : {};
    if (lineup) on = lineup.map((r) => r.user_id);
    if (!lineup && !touches.row(edit.payload) && !touches.fees(edit.payload)) continue;
    const { extras: _merged, ...payload } = edit.payload;
    // Its real id at once: the map of the two is lost with a sign-out.
    out.push({ ...edit, payload: { ...payload, eventId: realId, ...(lineup ? { extras } : {}) } });
  }
  return out;
};

/** Stores a create as it is about to be sent (FoldedCreate). False: not stored (no room, or taken out meanwhile), so it is not sent. */
const keepAsSent = (create: OfflineMutation, edits: OfflineMutation[], key: string): Promise<boolean> =>
  withQueueLock(async () => {
    const stored = await readWholeQueue(key);
    if (!stored?.some((m) => m.id === create.id)) return false;
    const inIt = new Map(edits.map((e) => [e.id, e.rev ?? 0]));
    const next = stored
      .filter((m) => !inIt.has(m.id) || (m.rev ?? 0) > inIt.get(m.id)!)
      .map((m) => (m.id === create.id ? { ...m, payload: create.payload } : m));
    return writeQueue(key, next);
  });

/** Sent, but with no room on the device to write it on the entry. */
const sentUnwritten = new Set<string>();
export const wasSent = (m: OfflineMutation): boolean => !!m.payload?.sent || sentUnwritten.has(m.id);

/** A kept action is about to be sent: written on it first, so an Undo knows. False: taken back or changed since; it is looked at again. */
const markSent = (action: OfflineMutation, key: string): Promise<boolean> =>
  withQueueLock(async () => {
    const stored = await readWholeQueue(key);
    const at = stored?.findIndex((m) => m.id === action.id && (m.rev ?? 0) === (action.rev ?? 0)) ?? -1;
    if (!stored || at < 0) return false;
    if (stored[at].payload?.sent) return true;
    // Not stored (the device is full): it goes all the same.
    if (!(await writeQueue(key, stored.map((m, i) => (i === at ? { ...m, payload: { ...m.payload, sent: true } } : m))))) sentUnwritten.add(action.id);
    return true;
  });

/** The gigs made offline that still wait, by the id they have here, each with its edits so far in it. */
export const waitingGigs = async (): Promise<Map<string, OfflineMutation>> => {
  const out = new Map<string, OfflineMutation>();
  for (const m of await getPendingMutations()) {
    const create = m.type === 'create_event' ? m : m.type === 'update_event' ? out.get(m.payload?.eventId) : undefined;
    if (!create) continue;
    const now = create === m ? m : foldUpdateIntoCreate(create, m);
    tempIdsOf(create).forEach((id) => out.set(id, now));
  }
  return out;
};

/**
 * What goes with a gig made offline, for a form or a page opened on it while it waits: the server
 * can't be asked for it yet (final audit H4). `realId`: it has been sent since.
 */
export const waitingGigExtras = async (eventId: string): Promise<{ realId?: string; extras: QueuedEventExtras | null }> => {
  const create = (await waitingGigs()).get(eventId);
  const realId = create ? undefined : tempIdMap.get(eventId) ?? madeHere.get(eventId);
  return { ...(realId ? { realId } : {}), extras: extrasOf(create?.payload) };
};

let isProcessing = false;
/** Resolves once no sync pass is running, or after `waitMs`. */
export const syncPassDone = async (waitMs: number) => {
  const until = Date.now() + waitMs;
  while (isProcessing && Date.now() < until) await new Promise((r) => setTimeout(r, 25));
};

/**
 * Sign-out: sends the user's queued edits, a few seconds at most, a pass already running first. What
 * is left stays where it is, in the account's own queue: the sign-out's clear keeps it, and a pass
 * still sending writes what it did on it. Never put back from a copy taken here: the copy brought back
 * what was sent meanwhile and dropped what that pass had left to send (final audit M4).
 */
export const sendQueueBeforeSignOut = async (waitMs = 6000): Promise<void> => {
  const until = Date.now() + waitMs;
  const left = () => Math.max(0, until - Date.now());
  await syncPassDone(left());
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([processSyncQueue(undefined, { waitMs: left() }), new Promise((resolve) => (timer = setTimeout(resolve, left())))]);
  clearTimeout(timer);
  await syncPassDone(left());
};

export interface SyncOptions {
  /** Retry rejected mutations now, ignoring their backoff (the user asked to sync). */
  force?: boolean;
  /** Another tab is sending: wait for it this long (a forced pass waits FORCED_WAIT_MS). */
  waitMs?: number;
}

const FORCED_WAIT_MS = 6000;
const LOOK_AGAIN_MS = 5000;
let lookAgain: ReturnType<typeof setTimeout> | undefined;
let lookAgainForced = false;
/** Another tab is sending this device's changes: once it is done, count what is left and send it. */
const lookAgainSoon = (force = false) => {
  clearTimeout(lookAgain);
  lookAgainForced ||= force;
  lookAgain = setTimeout(() => {
    notifySubscribers();
    requestSync(lookAgainForced);
    lookAgainForced = false;
  }, LOOK_AGAIN_MS);
};

/**
 * Replays pending mutations silently to Supabase.
 */
export const processSyncQueue = (onSuccessToast?: (msg: string) => void, options?: SyncOptions): Promise<SyncResult> =>
  whileSending(replayQueue(onSuccessToast, options));

const replayQueue = async (
  onSuccessToast?: (msg: string) => void,
  options: SyncOptions = {}
): Promise<SyncResult> => {
  if (isProcessing) return emptyResult();
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return emptyResult();
  }

  isProcessing = true;
  const result = emptyResult();
  // Sent, but not all of it: a part is in "Not saved".
  let partly = 0;
  const pass = await takePass(options.waitMs ?? (options.force ? FORCED_WAIT_MS : 0));
  if (!pass) {
    isProcessing = false;
    lookAgainSoon(options.force);
    return result;
  }

  try {
    const userId = await resolveUser();
    if (!userId) return result;
    result.owner = userId;
    const key = getOfflineQueueKey(userId);
    await queueLock; // let a pending orphan-queue migration land first
    // Half of it read (the gig without its expense, or the other way round) would send the wrong things: the next pass.
    const snapshot = (await readWholeQueue(key)) ?? [];
    if (snapshot.length === 0) {
      // Said as waiting after a read that failed for a moment: nothing does.
      if (seenCount(userId) > 0) void notifySubscribers();
      return result;
    }
    noteMade(snapshot);
    // All of it waits for the token: the next pass looks again.
    if (!(await signedInAs(userId))) return result;
    if (!(await findSentElsewhere(snapshot).catch(() => false))) return result;

    /** ids to delete from storage at the end (applied, folded, cancelled or dropped). */
    const processed = new Set<string>();
    /** replacement versions of mutations that stay queued (folded payload / bumped retryCount). */
    const updated = new Map<string, OfflineMutation>();
    /** an applied mutation whose extras partly failed -> the retry of just those, in its place. */
    const followUps = new Map<string, OfflineMutation>();

    // Pass 1: fold updates/deletes that target a pending offline create into that create.
    const work: OfflineMutation[] = [];
    const pendingCreates = new Map<string, OfflineMutation>();
    /** By create id: so a create that turns out to be on the server already still has its edits (final audit H1). */
    const foldedInto = new Map<string, FoldedCreate>();
    for (const original of snapshot) {
      const m: OfflineMutation = { ...original };
      const targetId = m.payload?.eventId;
      const create = (m.type === 'update_event' || m.type === 'delete_event') && isTempId(targetId)
        ? pendingCreates.get(targetId)
        : undefined;

      if (create && m.type === 'update_event') {
        const folded = foldUpdateIntoCreate(create, m);
        const idx = work.indexOf(create);
        work[idx] = folded;
        tempIdsOf(create).forEach((t) => pendingCreates.set(t, folded));
        const apart = foldedInto.get(create.id) ?? { create, edits: [] };
        foldedInto.set(create.id, { ...apart, edits: [...apart.edits, m] });
        continue;
      }
      if (create && m.type === 'delete_event') {
        // Created and deleted while offline: nothing to send.
        work.splice(work.indexOf(create), 1);
        tempIdsOf(create).forEach((t) => pendingCreates.delete(t));
        foldedInto.get(create.id)?.edits.forEach((e) => processed.add(e.id));
        foldedInto.delete(create.id);
        processed.add(create.id);
        processed.add(m.id);
        // Its stage, an expense, "cancelled": they go with it.
        const ids = tempIdsOf(create);
        for (let i = work.length - 1; i >= 0; i--) {
          if (isKeptAction(work[i].type) && ids.includes(work[i].payload?.eventId)) processed.add(work.splice(i, 1)[0].id);
        }
        continue;
      }
      if (m.type === 'create_event') {
        tempIdsOf(m).forEach((t) => pendingCreates.set(t, m));
      }
      work.push(m);
    }

    // Pass 2: replay in order. Mutations still in their retry backoff wait for a later pass.
    // 317: a setlist naming a song still waiting to be created goes after it.
    const ordered = songsBeforeSetlists(work);
    /** New songs of this pass still to be sent (a setlist holding one waits for it). */
    const songsWaiting = new Set<string>(work.filter((m) => m.type === 'create_song').map((m) => m.payload?.clientId).filter(Boolean));
    /** A refused song or setlist goes to the not-saved list; with no room there it waits, never dropped. */
    const fileRefused = (m: OfflineMutation, error: unknown): boolean => {
      const changed = /^BW_(SETLIST|SONG)_CHANGED$/.test(String((error as { code?: unknown } | null)?.code ?? ''));
      return keepRefused(userId, { ...refusedRepertoireChange(m.type as 'create_song', m.payload, t), entry: m.id }, 'refused', changed ? 'changed' : undefined);
    };
    const droppedCreates = new Set<string>();
    const now = Date.now();
    /** Events with to-dos / setlist / rider still waiting: later edits of them wait too, in order. */
    const extrasPending = new Set<string>();
    const eventOf = (m: OfflineMutation): string | undefined =>
      m.type === 'create_event' ? undefined : withRealEventId(m).payload?.eventId;
    /** Fees still waiting to be sent: later edits of the event wait too (an older fee must not win). */
    const feeQueued = (m: OfflineMutation): boolean => m.type === 'update_event' && !!m.payload?.feeSave;
    /** Events with a change of their own fields that failed and is tried again later: a later change waits, or the older one would land on top of it. */
    const rowsPending = new Set<string>();
    /** Events whose fees or lineup still wait: the only ones a later fee save waits behind. */
    const feesPending = new Set<string>();
    /** No room there: it waits on this device. Said once, not at every try. */
    const sayFull = (m: OfflineMutation) => {
      if (m.lastError === 'BW_REFUSED_FULL' || typeof window === 'undefined') return;
      window.dispatchEvent(new CustomEvent(LIVE_REFUSED_EVENT, { detail: { userId, kind: 'eventChange', full: true } }));
    };
    /**
     * A gig or rehearsal change refused or given up: kept in "Not saved" here, whoever runs the pass
     * (final audit M1: the sign-out's, "Send now"'s and "Try again"'s were in no list).
     */
    const fileChange = (d: DroppedMutation): boolean => {
      const action = isAction(d.mutation) ? refusedAction(d.mutation, eventTitleOf) : null;
      if (action) return keepRefused(userId, { ...action, ...(d.theirs ? { theirs: d.theirs } : {}), ...(d.since ? { since: d.since } : {}) }, 'refused', d.changed ? 'changed' : undefined);
      return keepRefused(userId, { ...refusedEventChange(d, t, eventTitleOf), entry: d.mutation.id }, 'refused', refusedReason(d));
    };
    /** Goes to "Not saved" when it is refused. */
    const filed = (m: OfflineMutation): boolean => isEventMutation(m.type) || (isKeptAction(m.type) && m.type !== 'poll_vote' && !isKeptNotice(m.type) && !isSubKind(m.type));
    /** Creates refused, and not on the server: their edits go in them again, one of them may be what makes them pass. */
    const notThere = new Set<string>();
    /** Gigs that were on the server, or are now, with edits still to go: the edits, then what goes with the gig. */
    const landed = new Map<string, OfflineMutation[]>();
    const realIds = new Map<string, string>();
    /** What waits for room there: later changes of the event wait behind it. */
    const waitForRoom = (m: OfflineMutation, target: string | undefined) => {
      sayFull(m);
      if (!target) return;
      extrasPending.add(target);
      rowsPending.add(target);
      if (carriesFees(m)) feesPending.add(target);
    };
    /** The changes given up (fees, the event's own fields). */
    const givenUp: OfflineMutation[] = [];
    const rebase = (m: OfflineMutation, gone: OfflineMutation): OfflineMutation => {
      if (m.type !== 'update_event' || eventOf(m) !== eventOf(gone)) return m;
      const fees = feeQueued(m) && carriesFees(gone) ? { feeSave: afterGivenUp(m.payload.feeSave, gone.payload) } : null;
      // The event's own fields too: `gone` never wrote them, so they are still as it opened with them.
      const was = m.payload?.opened && gone.payload?.opened ? Object.entries(gone.payload.opened).filter(([c]) => c in (gone.payload.updates ?? {})) : [];
      const row = was.length > 0 ? { opened: { ...m.payload.opened, ...Object.fromEntries(was) } } : null;
      return fees || row ? { ...m, payload: { ...m.payload, ...fees, ...row } } : m;
    };
    /** Given up: what waited behind it starts from what it was made on. */
    const giveUp = (gone: OfflineMutation) => {
      if (!carriesFees(gone) && !gone.payload?.opened) return;
      givenUp.push(gone);
      for (let i = ordered.findIndex((m) => m.id === gone.id) + 1; i < ordered.length; i++) {
        const next = rebase(ordered[i], gone);
        if (next === ordered[i]) continue;
        ordered[i] = next;
        updated.set(next.id, next);
      }
    };
    // An edit given up after it took someone off its lineup: they are told all the same, the date is theirs again.
    const untoldOf = (m: OfflineMutation): Pick<QueuedEventExtras, 'removal'> => {
      const { removal, ...others } = extrasOf(m.payload) ?? {};
      return removal?.ids.length && (Object.keys(others).length > 0 || !m.payload?.extrasOnly) ? { removal } : {};
    };
    /** The edit given up, without the notice that stays to send. */
    const withoutNotice = (m: OfflineMutation): OfflineMutation => {
      const { removal: _sent, ...extras } = extrasOf(m.payload) ?? {};
      return { ...m, payload: { ...m.payload, extras } };
    };
    const onlyExtras = (m: OfflineMutation, extras: QueuedEventExtras): OfflineMutation => ({
      ...m,
      payload: { eventId: m.payload?.eventId, updates: {}, extrasOnly: true, extras },
      retryCount: 0,
      late: undefined,
      lastError: undefined,
      nextRetryAt: Date.now() + retryDelayMs(1),
    });
    for (const mutation of ordered) {
      // Of a newer version: it waits here, not tried and not counted, and what is behind it goes on.
      if (!isKnownKind(mutation)) continue;
      const target = eventOf(mutation);
      // A rehearsal for a gig that still waits goes after it: sent first, it would have no gig.
      const itsGig = forGigOf(mutation);
      if (isTempId(itsGig) && !tempIdMap.has(itsGig) && ordered.some((m) => m.type === 'create_event' && !processed.has(m.id) && tempIdsOf(m).includes(itsGig))) continue;
      // What was done on a gig that still waits goes after it too.
      const onGig = isAction(mutation) ? mutation.payload?.eventId : undefined;
      if (isTempId(onGig) && !tempIdMap.has(onGig) && ordered.some((m) => m.type === 'create_event' && !processed.has(m.id) && tempIdsOf(m).includes(onGig))) continue;
      if (mutation.type === 'create_setlist' || mutation.type === 'save_setlist') {
        const gone = refusedSongIds(userId);
        const needs = ((mutation.payload as QueuedSetlist)?.songs ?? []).some((x) => songsWaiting.has(x.song_id) && !gone.has(x.song_id));
        if (needs) continue;
      }
      if (target && (feeQueued(mutation) ? feesPending.has(target) : extrasPending.has(target) || (['update_event', 'cancel_gig', 'delete_event'].includes(mutation.type) && rowsPending.has(target)))) {
        if (carriesFees(mutation)) feesPending.add(target);
        continue;
      }
      if (!options.force && mutation.nextRetryAt && mutation.nextRetryAt > now) {
        if (target && carriesFees(mutation)) feesPending.add(target);
        if (target && (mutation.payload?.extrasOnly || feeQueued(mutation))) extrasPending.add(target);
        if (target && mutation.type === 'update_event') rowsPending.add(target);
        continue;
      }
      // The pass started for `userId`. Another account signed in meanwhile
      // (or this one signed out): nothing more is sent, it would go out under
      // the new session. What is left stays in `userId`'s queue (`key`).
      if (currentUserId !== userId) break;
      // Another tab took the queue over (this one took too long): it sends the rest.
      if (pass.lost()) break;
      // My version goes to a band after the changes it is made of.
      if (mutation.type === 'share_version' && ordered.some((m) => isSongSave(m, mutation.payload?.songId) && !processed.has(m.id))) continue;
      // The lock-in is still being made here: it tells the band itself.
      if (isKeptNotice(mutation.type) && isAnswerSending(mutation.payload?.requestId)) continue;
      if (mutation.type === 'rsvp') {
        // An answer this app is sending right now: its reply decides (rev4 #6). One taken out since
        // the pass began (its reply came, a newer answer replaced it, another tab sent it): not
        // sent again.
        if (isAnswerSending(mutation.payload?.requestId)) continue;
        const stillThere = await readQueue(key);
        // Unread, it can't be told whether a later answer replaced it: it waits (rev6 #10).
        if (!stillThere || !stillThere.some((m) => m.id === mutation.id)) continue;
        // A later answer of the account to the same invite waits too (one sent at once, kept until
        // its reply, after a restart): only the latest is sent (Codex rev5 of #703 #7). It carries
        // the answer before the first of them (enqueue), and this one among the ones it is
        // written over.
        const at = stillThere.findIndex((m) => m.id === mutation.id);
        if (stillThere.slice(at + 1).some((m) => m.type === 'rsvp' && rsvpQueueKey(m.payload) === rsvpQueueKey(mutation.payload))) {
          processed.add(mutation.id);
          updated.delete(mutation.id);
          continue;
        }
      }
      const bandGig = mutation.type === 'create_event' && !mutation.payload?.isPersonalGig;
      const made = bandGig ? foldedInto.get(mutation.id)?.create : undefined;
      if (bandGig && !maybeThere(mutation)) {
        mutation.payload = { ...mutation.payload, sent: true };
        if (!(await keepAsSent(mutation, foldedInto.get(mutation.id)?.edits ?? [], key).catch(() => false))) continue;
        if (currentUserId !== userId) break;
      }
      const kept = isAction(mutation) ? actionKey(mutation.type, mutation.payload) : null;
      // Sent as it was: only what an earlier try left may be found done as ours.
      const toSend = wasSent(mutation) ? { ...mutation, payload: { ...mutation.payload, sent: true } } : { ...mutation };
      if (kept) {
        // Its first send may still be on its way: its answer first, or the two would cross.
        await sendsSettled(kept, FIRST_SEND_MS);
        if (currentUserId !== userId || pass.lost()) break;
        if (!(await markSent(mutation, key).catch(() => false))) continue;
        // Tried again later, it is written back from here.
        mutation.payload = { ...mutation.payload, sent: true };
      }
      let outcome: ExecOutcome;
      const gaveUp = result.droppedMutations.length;
      try {
        outcome = await trackSend(kept, executeMutation(kept ? toSend : mutation, userId, result.droppedMutations, made));
      } catch (err) {
        console.warn(`[SyncQueue] Error executing mutation ${mutation.id}:`, err);
        outcome = { ok: false, error: err };
      }

      if (mutation.type === 'rsvp' && outcome.row) result.rsvpRows.push(outcome.row);
      if (outcome.ok) {
        result.synced++;
        if (result.droppedMutations.length > gaveUp) partly++;
        processed.add(mutation.id);
        updated.delete(mutation.id);
        if (mutation.type === 'create_song') songsWaiting.delete(mutation.payload?.clientId);
        if (mutation.type === 'rsvp' && !outcome.quiet) {
          const sent = mutation.payload as QueuedRsvp;
          result.rsvpsSent.push(outcome.previous !== undefined ? { ...sent, previousStatus: outcome.previous ?? undefined } : sent);
        }
        if (mutation.type === 'create_event' && outcome.realId) {
          for (const t of tempIdsOf(mutation)) {
            tempIdMap.set(t, outcome.realId);
            realIds.set(t, outcome.realId);
          }
        }
        const folded = foldedInto.get(mutation.id);
        if (folded && outcome.editsLeft && outcome.realId) {
          // Its edits next, then what goes with the gig (the invites last).
          const extras = extrasOf(mutation.payload);
          const next = editsOfLanded(folded, outcome.realId);
          if (extras) next.push(extrasOnlyMutation(mutation, { eventId: outcome.realId, extras, error: null }));
          landed.set(mutation.id, next);
          ordered.splice(ordered.indexOf(mutation) + 1, 0, ...next);
          continue;
        }
        folded?.edits.forEach((e) => processed.add(e.id));
        if (outcome.extrasLeft) {
          // The event is saved, some of its to-dos / setlist / rider are not:
          // those stay queued and are retried on their own (audit 05 #6).
          result.failed++;
          const follow = extrasOnlyMutation(mutation, outcome.extrasLeft);
          followUps.set(mutation.id, follow);
          extrasPending.add(outcome.extrasLeft.eventId);
          if (carriesFees(follow)) feesPending.add(outcome.extrasLeft.eventId);
          const late = lateTry(follow, outcome.extrasLeft.error);
          if (!late && isTransientSyncError(outcome.extrasLeft.error)) break;
          // A setlist waiting for room in the refused list (#292) is never
          // counted towards MAX_RETRIES.
          follow.retryCount = outcome.extrasLeft.waiting || late ? 0 : 1;
          if (late) follow.late = late;
          follow.lastError = outcome.extrasLeft.waiting ? 'BW_REFUSED_FULL' : errorMessage(outcome.extrasLeft.error);
          follow.nextRetryAt = Date.now() + retryDelayMs(1);
        }
        continue;
      }

      result.failed++;
      const message = errorMessage(outcome.error);
      if (target && mutation.payload?.extrasOnly) extrasPending.add(target);
      // Steps that did save are not sent again (a retry would add a second rider).
      const narrowed: OfflineMutation = outcome.extrasLeft
        ? { ...mutation, payload: { ...mutation.payload, extras: outcome.extrasLeft.extras } }
        : mutation;

      // The token ended during the pass: not an answer to this change. It and everything after it wait.
      if (!(await signedInAs(userId))) {
        if (narrowed !== mutation) updated.set(mutation.id, narrowed);
        break;
      }

      const repertoire = isRepertoireMutation(mutation.type);
      if (outcome.orphaned || outcome.refused) {
        if (repertoire && !fileRefused(mutation, outcome.error)) {
          updated.set(mutation.id, { ...mutation, lastError: 'BW_REFUSED_FULL', nextRetryAt: Date.now() + retryDelayMs(1) });
          continue;
        }
        const code = errorCode(outcome.error);
        const changed = code === CHANGED_SINCE ? 'since' as const : code === EVENT_CANCELLED ? 'cancelled' as const : code === FEE_CHANGED && !mutation.payload?.feeSave?.afterGivenUp ? 'fee' as const : null;
        const { theirs, since } = (outcome.error ?? {}) as Pick<DroppedMutation, 'theirs' | 'since'>;
        // Cancelled before the retry of its lineup: only the lineup is refused, the setlist and the
        // to-dos left with it stay to send.
        const left = mutation.payload?.extrasOnly && changed === 'cancelled' ? extrasOf(mutation.payload) : undefined;
        const part = (ofLineup: boolean) => Object.fromEntries(Object.entries(left ?? {}).filter(([k]) => k !== 'removal' && (k.startsWith('lineup') || k === 'invite') === ofLineup)) as QueuedEventExtras;
        const kept: QueuedEventExtras = { ...(left?.lineup ? part(false) : {}), ...(outcome.orphaned ? {} : untoldOf(mutation)) };
        const rest = Object.keys(kept).length > 0 ? kept : null;
        const gone: OfflineMutation = rest ? { ...mutation, id: `${mutation.id}_lineup`, payload: left ? { ...mutation.payload, extras: part(true) } : withoutNotice(mutation).payload } : mutation;
        const dropped: DroppedMutation = { mutation: gone, error: message, reason: outcome.refused ? 'refused' : 'orphaned', ...(changed ? { changed } : {}), ...(theirs ? { theirs } : {}), ...(since ? { since } : {}), ...(repertoire ? { kept: true } : {}) };
        if (filed(mutation)) {
          if (!fileChange(dropped)) {
            waitForRoom(mutation, target);
            // No room in "Not saved": it waits, with what was typed (as a song or a setlist does).
            updated.set(mutation.id, { ...mutation, lastError: 'BW_REFUSED_FULL', nextRetryAt: Date.now() + retryDelayMs(1) });
            continue;
          }
          dropped.kept = true;
        }
        if (rest) {
          updated.set(mutation.id, onlyExtras(mutation, rest));
          if (target) extrasPending.add(target);
        } else {
          processed.add(mutation.id);
          updated.delete(mutation.id);
        }
        if (mutation.type === 'create_song') songsWaiting.delete(mutation.payload?.clientId);
        result.droppedMutations.push(dropped);
        if (mutation.type === 'create_event') droppedCreates.add(mutation.id);
        giveUp(mutation);
        continue;
      }

      if (errorCode(outcome.error) === REFUSED_FULL && !outcome.extrasLeft) {
        // No room in "Not saved" for what someone else changed too: it waits, with what was typed.
        waitForRoom(mutation, target);
        updated.set(mutation.id, { ...mutation, lastError: REFUSED_FULL, nextRetryAt: Date.now() + retryDelayMs(1) });
        continue;
      }

      // Answered, too late: it is tried again, and what is behind it goes on.
      const late = outcome.noAnswer ? undefined : lateTry(mutation, outcome.error);
      if (!late && (outcome.noAnswer || isTransientSyncError(outcome.error) || (repertoire && isRepertoireTransient(outcome.error)))) {
        // Connectivity/auth problem: keep this and everything after it as-is and stop.
        if (narrowed !== mutation) updated.set(mutation.id, narrowed);
        break;
      }

      if (mutation.type === 'create_event' && (await surelyNotThere(mutation).catch(() => false))) notThere.add(mutation.id);
      // Only a setlist waiting for room in the refused list (#292): tried
      // again later, never dropped.
      const waiting = !!outcome.extrasLeft?.waiting;
      const retried: OfflineMutation = {
        ...narrowed,
        retryCount: waiting || late ? mutation.retryCount || 0 : (mutation.retryCount || 0) + 1,
        ...(late ? { late } : {}),
        lastError: waiting ? 'BW_REFUSED_FULL' : message,
      };
      retried.nextRetryAt = Date.now() + retryDelayMs(late ? late.tries : retried.retryCount);
      // Never given up: a gig that may be on the server (typed again, there would be two). Nor, answered
      // too late, an answer to an invite (it has no place in "Not saved").
      const maybeSaved = mutation.type === 'create_event' && !notThere.has(mutation.id);
      const over = late
        ? !maybeSaved && mutation.type !== 'rsvp' && late.tries >= MAX_RETRIES && isStuck(late.tries, Date.now() - late.since)
        : !maybeSaved && retried.retryCount >= MAX_RETRIES;
      if (target && !over) {
        if (feeQueued(retried)) extrasPending.add(target);
        if (retried.type === 'update_event') rowsPending.add(target);
        if (carriesFees(retried)) feesPending.add(target);
      }
      if (over) {
        if (repertoire && !fileRefused(mutation, outcome.error)) {
          updated.set(mutation.id, { ...retried, retryCount: mutation.retryCount || 0, lastError: 'BW_REFUSED_FULL' });
          continue;
        }
        const untold = untoldOf(retried);
        const dropped: DroppedMutation = { mutation: untold.removal ? { ...withoutNotice(retried), id: `${retried.id}_edit` } : retried, error: message, reason: 'max_retries', ...(repertoire ? { kept: true } : {}) };
        if (filed(retried)) {
          if (!fileChange(dropped)) {
            waitForRoom(mutation, target);
            updated.set(mutation.id, { ...retried, retryCount: mutation.retryCount || 0, lastError: 'BW_REFUSED_FULL' });
            continue;
          }
          dropped.kept = true;
        }
        console.warn(`[SyncQueue] Dropping mutation ${mutation.id} after ${retried.retryCount} failed attempts:`, message);
        if (untold.removal) {
          updated.set(mutation.id, onlyExtras(mutation, untold));
          if (target) extrasPending.add(target);
        } else {
          processed.add(mutation.id);
          updated.delete(mutation.id);
        }
        if (mutation.type === 'create_song') songsWaiting.delete(mutation.payload?.clientId);
        result.droppedMutations.push(dropped);
        if (mutation.type === 'create_event') droppedCreates.add(mutation.id);
        giveUp(retried);
      } else {
        updated.set(mutation.id, retried);
      }
    }
    // A create given up is filed with its edits in it.
    for (const [id, { edits }] of foldedInto) if (droppedCreates.has(id)) edits.forEach((e) => processed.add(e.id));
    result.dropped = result.droppedMutations.length;

    // Reconcile against what is stored *now*, so mutations enqueued during the
    // sync survive and a queue cleared during the sync (logout) is not revived.
    const snapshotRev = new Map(snapshot.map((m) => [m.id, m.rev ?? 0] as const));
    const droppedIds = new Set(result.droppedMutations.map((d) => d.mutation.id));
    // Refused before, sent now with what was changed since: no longer "Not saved".
    if (userId) {
      const sent = new Set(snapshot.filter((m) => isRepertoireMutation(m.type) && processed.has(m.id) && !droppedIds.has(m.id)).map((m) => m.id));
      for (const o of sent.size ? readRefusedLiveOps(userId) : []) if (o.kind === 'repertoire' && o.entry && sent.has(o.entry)) removeRefusedLiveOp(userId, refusedId(o));
    }
    if (snapshot.some((m) => m.type === 'rsvp' && processed.has(m.id))) answersLeft++;
    await withQueueLock(async () => {
      const stored = await readWholeQueue(key);
      // Not read (or cleared by a sign-out meanwhile): the applied answers are told now; replayed
      // later, an answer's notice is there already (265's index, Codex rev4 of #703 #7).
      if (stored === null) return;
      // Mutations still queued for an event whose create synced point at its
      // real id now: the temp -> real map lives in memory only, and after a
      // restart they would be dropped as orphaned.
      const real = (m: OfflineMutation) => withRealGig(withRealGig(withRealEventId(withRealEventId(m, realIds)), realIds));
      // A song or setlist changed again while its older copy was being refused: the newer one stays, to be
      // sent (or refused) with what was added. Its older copy in "Not saved" is replaced then (same id).
      const newer = (m: OfflineMutation) => (m.rev ?? 0) > (snapshotRev.get(m.id) ?? 0) && (!droppedIds.has(m.id) || isRepertoireMutation(m.type));
      /** What is left of an entry this pass worked on. */
      const leftOf = (m: OfflineMutation): OfflineMutation[] => {
        const follow = followUps.get(m.id);
        // Sent in this same pass, or tried (its count is on the updated one).
        if (follow) return follow.id !== m.id && processed.has(follow.id) ? [] : [updated.get(follow.id) ?? follow];
        return processed.has(m.id) ? [] : [updated.get(m.id) ?? m];
      };
      // Only with their gig still stored: a tab that took this pass over has sent it, and what is left of
      // its edits is there on its own.
      const afterLanded = new Set(stored.filter((m) => landed.has(m.id)).flatMap((m) => (foldedInto.get(m.id)?.edits ?? []).map((e) => e.id)));
      const next = stored.flatMap((m) => {
        const behind = landed.get(m.id);
        // In the create's place, in the order they go: the edits, then the invites and the rest.
        if (behind) return behind.flatMap((e) => { const now = stored.find((x) => x.id === e.id); return now && newer(now) ? [real(now)] : leftOf(e); });
        if (afterLanded.has(m.id)) return [];
        // Changed in place while this pass sent an older copy (317): the newer one stays to send.
        // A song already on the server then gets those values written on it (`edited`).
        if (newer(m)) {
          const u = updated.get(m.id);
          const retry = u ? { retryCount: u.retryCount, late: u.late, lastError: u.lastError, nextRetryAt: u.nextRetryAt } : {};
          return [{ ...m, ...retry, ...(m.type === 'create_song' && processed.has(m.id) && !droppedIds.has(m.id) ? { payload: { ...m.payload, edited: true } } : {}) }];
        }
        if (followUps.has(m.id) || processed.has(m.id)) return leftOf(m);
        if (m.type === 'create_event') {
          // Not there yet: as it is stored (keepAsSent; later edits apart), with its tries.
          const tried = updated.get(m.id);
          return [{ ...real(m), ...(notThere.has(m.id) ? { payload: { ...real(m).payload, sent: false } } : {}), ...(tried ? { retryCount: tried.retryCount, late: tried.late, lastError: tried.lastError, nextRetryAt: tried.nextRetryAt } : {}) }];
        }
        // Made while this pass ran, behind fees it gave up.
        const late = snapshotRev.has(m.id) ? m : givenUp.reduce(rebase, m);
        return [real(updated.get(m.id) ?? late)];
      });
      // Not stored: the applied ones replay next time (their client ids keep that harmless). An
      // answer sent replays as its first reply (265's request id): the admins are told then, once
      // (Codex rev3 of #703 #9), not now as well.
      if (!(await writeQueue(key, next))) {
        console.warn('[SyncQueue] could not store the queue after the sync');
        result.rsvpsSent = [];
      }
    });
    // Given up here, or deleted before it was sent: there is no gig to find on the server.
    for (const m of snapshot) if (m.type === 'create_event' && processed.has(m.id)) tempIdsOf(m).filter((id) => !tempIdMap.has(id)).forEach((id) => madeHere.delete(id));
    notifySubscribers();

    // Back online: what went whole, and what is kept in "Not saved" (a part of a change too): never all sent when it wasn't.
    const whole = result.synced - partly;
    const lost = result.droppedMutations.filter((d) => d.kept).length;
    if (onSuccessToast && (result.synced > 0 || lost > 0)) {
      const wentIn = whole > 1 ? t('Back online · {count} changes sent', { count: whole }) : whole === 1 ? t('Back online · {count} change sent', { count: whole }) : t('Back online');
      const lostToo = lost > 1 ? t('{n} changes weren’t saved', { n: lost }) : lost === 1 ? t('1 change wasn’t saved') : null;
      onSuccessToast([wentIn, lostToo].filter(Boolean).join(' · '));
    }
  } finally {
    isProcessing = false;
    pass.release();
  }

  return result;
};
