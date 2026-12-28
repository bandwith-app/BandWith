/** Sent now, or kept on this device until the signal is back: what keptActionReplay.ts sends. */
import { CHECKED_COLUMNS, type EventRow } from '@/lib/eventRowChange';
import { PACK_EVENT_FIELDS } from '@/lib/livePack';
import { refusedId, removeRefusedLiveOp, type RefusedLiveOp } from '@/lib/liveOutbox';
import { deviceAccount, sameAccount } from '@/lib/deviceAccount';
import { dropHeld, hold } from '@/lib/heldWrites';
import { isNoAnswer, isOfflineError } from './networkErrors';
import type { KeptVersion } from '@/lib/mySongs/shareVersion';
import { getIsNetworkOnline } from './networkState';
import { beforeCutoff, SEND_CUTOFF_MS } from './cutoff';
import { requestSync } from './syncNow';
import type { GigInside } from './gigInside';
import type { KeptSubAnswer, KeptSubDates } from './subAnswers';
import { waitingGigSetlist } from './gigSetlistKept';
import { actionKey, gigStanding, PRIVATE, sendsSettled, trackSend, type KeptActionType, type KeptDelete, type KeptExpense, type KeptGigOff, type KeptNoticeType, type KeptPollVote, type KeptStage } from './keptActionReplay';
import { enqueueMutation, getPendingMutations, isOfflineEventId, isSongSave, isTransientSyncError, realEventId, removeQueuedMutations, waitingFees, wasSent, type OfflineMutation } from './syncQueue';

interface Payloads {
  poll_vote: KeptPollVote;
  add_expense: KeptExpense;
  cancel_gig: KeptGigOff;
  save_stage: KeptStage;
  delete_event: KeptDelete;
  share_version: KeptVersion;
  sub_answer: KeptSubAnswer;
  sub_dates: KeptSubDates;
}
/** The notices (`tell_…`) are kept where the save is made (their own payload), never taken back here. */
type Type = Exclude<KeptActionType, KeptNoticeType> | 'delete_event';

/** No answer, a network error, or the server out of reach. */
export const isKeepable = (error: unknown): boolean => isOfflineError(error) || isNoAnswer(error) || isTransientSyncError(error);

/** This very thing waiting in the queue, as it was kept. */
export async function waitingAction<K extends Type>(type: K, like: Partial<Payloads[K]>): Promise<Payloads[K] | null> {
  const key = actionKey(type, like);
  const found = (await getPendingMutations().catch(() => [] as OfflineMutation[])).find((m) => actionKey(m.type, m.payload) === key);
  return found ? (found.payload as Payloads[K]) : null;
}

/** What waits of a kind. */
export const waitingActions = async <K extends Type>(type: K): Promise<Payloads[K][]> =>
  (await getPendingMutations().catch(() => [] as OfflineMutation[])).filter((m) => m.type === type).map((m) => m.payload as Payloads[K]);

/** My song's own changes still here: what goes to a band goes after them. */
const songWaits = async (songId: string): Promise<boolean> => (await getPendingMutations().catch(() => [] as OfflineMutation[])).some((m) => isSongSave(m, songId));

/** My yes for a song, not sent yet: no longer. The song was changed again, or it is only for me. */
export const dropSharing = (songId: string): Promise<void> => removeQueuedMutations((m) => m.type === 'share_version' && m.payload?.songId === songId);

/** Taken back before it was sent. */
export const dropAction = <K extends Type>(type: K, like: Partial<Payloads[K]>): Promise<void> => {
  const key = actionKey(type, like);
  return removeQueuedMutations((m) => actionKey(m.type, m.payload) === key);
};

/** How long an Undo waits for a send still on its way. */
const UNDO_WAIT_MS = 6000;

/**
 * Taken back. 'dropped': never sent, nothing happened. 'sent': it was, or may have been: only the server
 * knows (null: a send is still on its way). What was sent at once can land after this phone gave up on it.
 */
export async function takeBack<K extends Type>(type: K, like: Partial<Payloads[K]>): Promise<{ was: 'dropped' | 'sent' | null; payload: Payloads[K] | null }> {
  const key = actionKey(type, like);
  if (key) dropHeld('tap', key);
  let taken = null as (Payloads[K] & { sent?: true }) | null;
  // Read as it is taken out: a pass sending it marks it first, under the same lock.
  await removeQueuedMutations((m) => {
    if (actionKey(m.type, m.payload) !== key) return false;
    taken = (wasSent(m) ? { ...m.payload, sent: true } : m.payload) as Payloads[K];
    return true;
  });
  const payload = taken as (Payloads[K] & { sent?: true }) | null;
  if (payload && !payload.sent) return { was: 'dropped', payload };
  return { was: (await sendsSettled(key, UNDO_WAIT_MS)) ? 'sent' : null, payload };
}

/** The first send of a thing still on its way. `takenBack`: Undo did not wait for it, so what goes with it is still to do if it lands. */
const firstSends = new Map<string, { takenBack?: true }>();

/** What was last asked of a gig, or of anything kept, here: a later choice ends what an earlier Undo waits for. */
const wishes = new Map<string, number>();
const wish = (key: string | null): void => void (key && wishes.set(key, (wishes.get(key) ?? 0) + 1));
/** The last Undo of each, counted among them. */
const undos = new Map<string, number | undefined>();
/** The gig put back on by hand. */
export const putBackByHand = (eventId: string): void => wish(actionKey('cancel_gig', { eventId }));

/** 'back': it stands. 'off': it had gone already. 'gone': the gig cancelled is not there any more. Null: it can't be told now. */
export type Undone = 'back' | 'off' | 'gone' | null;
const standing = async (type: 'cancel_gig' | 'delete_event', eventId: string): Promise<Undone> => {
  const now = await gigStanding(eventId);
  if (!now || now === 'on') return now && 'back';
  if (type === 'delete_event') return now === 'gone' ? 'off' : 'back';
  return now === 'gone' ? 'gone' : 'off';
};

/** Undo of a gig cancelled or deleted here. */
export async function undoGigOff(type: 'cancel_gig' | 'delete_event', id: string): Promise<Undone> {
  const eventId = realEventId(id);
  const key = actionKey(type, { eventId });
  wish(key);
  if (key) undos.set(key, wishes.get(key));
  const { was } = await takeBack(type, { eventId });
  if (was === 'dropped') return 'back';
  // Made here, and nothing of it waits: it went with its gig before it was ever sent.
  if (isOfflineEventId(eventId)) return type === 'delete_event' ? 'off' : 'gone';
  if (was === null) {
    const first = key && firstSends.get(key);
    if (first) first.takenBack = true;
    return null;
  }
  return standing(type, eventId);
}

/**
 * After an Undo with no answer: asks, less and less often, until the server says where the gig stands.
 * It only reads: off by now, it may have been somebody else. Null: decided again here since, or signed out.
 */
export async function undoSettled(type: 'cancel_gig' | 'delete_event', id: string, everyMs = 4000): Promise<Undone> {
  const eventId = realEventId(id);
  const same = sameAccount();
  const key = actionKey(type, { eventId });
  const asked = key && undos.get(key);
  for (let wait = everyMs; ; wait = Math.min(wait * 1.5, 60_000)) {
    const now = getIsNetworkOnline() && (await sendsSettled(key, 60_000)) ? await standing(type, eventId) : null;
    if (!same() || (key && wishes.get(key) !== asked)) return null;
    if (now) return now;
    await new Promise((r) => setTimeout(r, wait));
  }
}

export type Sent<R> = { sent: R } | { kept: true };

/**
 * Sends it (`send` throws what goes wrong), or keeps it: no signal, no answer in 4 s, or the same
 * thing already waits (the newer one takes its place, never sent around it). Throws a real refusal,
 * and when it could not be kept. `late`: kept, then the first send was answered after all: done.
 * `landed`: the answer says it is done (a send that answers with a refusal instead of throwing).
 */
export async function sendOrKeep<K extends Type, R>(type: K, payload: Payloads[K], send: () => Promise<R>, owner: string | null | undefined = deviceAccount() ?? undefined, opts: { late?: (value: R) => void; landed?: (value: R) => boolean } = {}): Promise<Sent<R>> {
  // The app closed before the answer: the queue has it when it opens again (heldWrites.ts).
  const as = actionKey(type, payload);
  const held = as && owner && owner === deviceAccount() ? hold({ kind: 'tap', key: as, type, payload: { ...payload, sent: true } }) : null;
  try {
    return await sendNowOrKeep(type, payload, send, owner, opts);
  } finally {
    held?.done();
  }
}

async function sendNowOrKeep<K extends Type, R>(type: K, payload: Payloads[K], send: () => Promise<R>, owner: string | null | undefined, { late, landed = () => true }: { late?: (value: R) => void; landed?: (value: R) => boolean }): Promise<Sent<R>> {
  const key = actionKey(type, payload);
  wish(key);
  let mine: unknown = null;
  const keep = async (sent = false): Promise<{ kept: true }> => {
    const before = (await waitingAction(type, payload)) as ({ sent?: true } & Partial<KeptExpense>) | null;
    // Any version kept before may have got there: compared with what is there when this one is sent.
    // The first one always: it says what I corrected. What I chose to write over stays chosen.
    const all = type === 'add_expense' && before?.row ? [...(before.mine ?? []), before.row] : [];
    const versions = all.length > 0 ? { mine: all.length > 10 ? [all[0], ...all.slice(-9)] : all, ...(before?.seen ? { seen: before.seen } : {}) } : null;
    mine = { ...payload, ...versions, ...(sent || before?.sent ? { sent: true } : {}) };
    await enqueueMutation(type, mine, undefined, owner !== undefined ? { owner } : {});
    if (getIsNetworkOnline()) requestSync();
    return { kept: true };
  };
  // A gig made with no signal and not sent yet: after it.
  const madeHere = isOfflineEventId((payload as { eventId?: string }).eventId);
  if (madeHere || !getIsNetworkOnline() || (await waitingAction(type, payload)) || (type === 'share_version' && (await songWaits((payload as KeptVersion).songId)))) return keep();
  // Late, it may still land: sent again, it counts once.
  const going = Promise.resolve().then(send).then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error }));
  let kept: Promise<{ kept: true }> | null = null;
  const first: { takenBack?: true } = {};
  if (key) firstSends.set(key, first);
  const settled = going.then(async (out) => {
    // Refused, late: it stays, and its next send says what is wrong.
    if (!kept || !out.ok || !landed(out.value) || !(await kept.catch(() => null))) return;
    // Answered after all: what waits is done, unless it was changed or taken back since.
    let done = !!first.takenBack;
    await removeQueuedMutations((m) => {
      if (actionKey(m.type, m.payload) !== key || JSON.stringify({ ...m.payload, sent: true }) !== JSON.stringify({ ...(mine as object), sent: true })) return false;
      return (done = true);
    });
    if (done) late?.(out.value);
  }).finally(() => key && firstSends.get(key) === first && firstSends.delete(key));
  void trackSend(key, settled);
  const answer = await beforeCutoff(going, Date.now() + SEND_CUTOFF_MS);
  if (!answer.done) return (kept = keep(true));
  if (answer.value.ok) return { sent: answer.value.value };
  if (!isKeepable(answer.value.error)) throw answer.value.error;
  return keep(true);
}

/**
 * The gig as it is seen here, with what waits to be changed on it: that goes first. Refused (somebody
 * else changed the same), the gig isn't as it was seen, and it is asked about too. The fee waiting may
 * be worked out again as it is sent: not compared. Opened from the gig's live pack: only what the pack has, and its fee and client,
 * never in a pack: a gig with a price is asked about.
 */
export async function openedForOff(eventId: string, opened: EventRow, fromPack = false): Promise<EventRow> {
  const queue = await getPendingMutations().catch(() => [] as OfflineMutation[]);
  const own = queue.filter((m) => m.type === 'update_event' && realEventId(m.payload?.eventId) === realEventId(eventId)).map((m) => (m.payload?.updates ?? {}) as EventRow);
  const seen: EventRow = Object.assign({}, opened, ...own);
  const fees = await waitingFees(eventId).catch(() => null);
  const known = CHECKED_COLUMNS.filter((c) => c in opened && !(c === 'fee' && fees) && (!fromPack || PACK_EVENT_FIELDS.includes(c) || PRIVATE.includes(c)));
  return { ...Object.fromEntries(known.map((c) => [c, seen[c]])), ...(opened.band_id ? { band_id: opened.band_id } : {}) };
}

/** Who is on its lineup as seen here, with who waits to be added to it. */
export async function lineupForOff(eventId: string, ids: readonly string[] | undefined): Promise<string[] | undefined> {
  if (!ids) return undefined;
  const waiting = await waitingFees(eventId).catch(() => null);
  return [...new Set([...ids, ...(waiting?.members.keys() ?? [])])];
}

/** Its to-dos and songs as seen here, with a setlist of it that waits to be sent. */
export async function insideForOff(eventId: string, setlistId: string | null | undefined, inside: GigInside = {}): Promise<GigInside> {
  const waits = await waitingGigSetlist(eventId, setlistId).catch(() => null);
  return waits ? { ...inside, songs: waits.songs.map((s) => [s.song_id, s.set_number, s.key]) } : inside;
}

/** "Try again", "Delete anyway", "Cancel anyway": sent again whatever changed. Queued first; only then out of "Not saved". */
export async function sendActionAgain(userId: string, op: RefusedLiveOp): Promise<void> {
  if (op.kind !== 'action') return;
  const { opened: asked, ...payload } = op.mutation.payload as KeptGigOff & { seen?: Record<string, unknown> };
  if (asked?.band_id) payload.bandId = String(asked.band_id);
  // Over theirs as it was shown, never over what is corrected after.
  if (op.what === 'expense' && op.theirs) payload.seen = op.theirs.row;
  wish(actionKey(op.mutation.type, payload));
  await enqueueMutation(op.mutation.type as OfflineMutation['type'], payload, undefined, { owner: userId });
  removeRefusedLiveOp(userId, refusedId(op));
  requestSync(true);
}
