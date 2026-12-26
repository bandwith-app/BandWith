/**
 * Sending the changes kept on this phone (liveOutbox.ts) once back online.
 * Each one is safe to send twice; one the server no longer accepts (or that
 * matched no row) is reported as an error, never as sent. Every change is
 * written as the outbox owner only: named in the row where RLS checks it, and
 * the session checked right before the request.
 */
import { supabase } from '../supabase';
import { diffSetlist } from '../setlistChanges';
import { deviceAccount } from '../deviceAccount';
import { flushLiveOutbox, isDefiniteRefusal, queueLiveOp, readLiveOutbox, readRefusedLiveOps, refusedId, removeRefusedLiveOp, type LiveOp, type LiveOutboxApi, type OrderRow, type RefusedLiveOp } from '../liveOutbox';
import { isOfflineError } from '../offline/networkErrors';
import { keepRepertoire, readRepertoire } from '../offline/repertoire';
import { sessionUserId } from '../sessionUser';
import { saveMarks } from '../songPage/myMarks';
import { keySettled, waitingKeys, type SetKeyOp } from '../songPage/setKeyOutbox';
import { saveSetlistKey } from './setlistKeys';
import { replaceSetlistSongs } from './songs';
import { notifySetlistSaved } from './setlistNotify';
import { notifyPersonalChanged } from './personalLayer';
import { notifySuggestionsChanged } from './songSuggestions';

/** Same as useStageLive's: the gig behind reloads its setlist in the new order. */
const SETLIST_ORDER_SAVED = 'bw:setlist-order-saved';

const isDuplicate = (e: unknown) => (e as { code?: string } | null)?.code === '23505';
/** Matched no row (RLS, another session, gone): not done. */
const noRow = (data: unknown) =>
  Array.isArray(data) && data.length > 0 ? null : Object.assign(new Error('Nothing was saved.'), { code: 'PGRST116' });
const notOwner = async (userId: string) =>
  (await sessionUserId()) === userId ? null : Object.assign(new Error('Signed in as someone else.'), { code: '42501' });

export const liveOutboxApi: LiveOutboxApi = {
  // A note is the outbox owner's: named in the row (RLS user_id = auth.uid()
  // refuses any other session), and edits and deletes match only their notes.
  async isSessionUser(userId) {
    return (await sessionUserId()) === userId;
  },

  async note(op, userId) {
    const row = { song_id: op.songId, anchor: op.anchor, body: op.body, user_id: userId };
    // Written offline: create it with its own id (again is harmless). An
    // edit: only if the note is still there (deleted on another device: nothing).
    const { data, error: writeError } = op.isNew
      ? await supabase.from('song_personal_notes').upsert({ id: op.id, ...row }, { onConflict: 'id' }).select('id')
      : await supabase.from('song_personal_notes').update({ body: op.body, anchor: op.anchor }).eq('id', op.id).eq('user_id', userId).select('id');
    const error = writeError ?? noRow(data);
    if (!error) notifyPersonalChanged(op.songId);
    return { error };
  },

  async noteDelete(op, userId) {
    const { data, error: writeError } = await supabase.from('song_personal_notes').delete().eq('id', op.id).eq('user_id', userId).select('id');
    if (writeError) return { error: writeError };
    // No row, with its owner signed in: the note is already gone (a delete
    // sent again after its answer was lost). Another session: not done.
    if (noRow(data)) {
      const other = await notOwner(userId);
      if (other) return { error: other };
    }
    notifyPersonalChanged(op.songId);
    return { error: null };
  },

  // Mine by row and by session, like the notes: a rubbed out mark that isn't there is gone already.
  async marks(op, userId) {
    const other = await notOwner(userId);
    return other ? { error: other } : saveMarks(op, userId);
  },

  async suggestion(op, userId) {
    // created_by: the owner (RLS refuses it from any other session).
    const { error } = await supabase.from('song_suggestions').insert({ ...op.row, id: op.id, created_by: userId });
    if (error && !isDuplicate(error)) return { error };
    notifySuggestionsChanged();
    return { error: null };
  },

  async order(op: Extract<LiveOp, { kind: 'order' }>, userId) {
    const other = await notOwner(userId);
    if (other) return { error: other };
    // One save (188), only over the order this one was made on: someone
    // changed the setlist meanwhile (songs added, removed, moved), nothing
    // is written and no removed song comes back. Rows keep their ids.
    const inOrder = [...op.rows].sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position);
    const res = await replaceSetlistSongs(
      op.setlistId,
      // Each entry names its row: the same song twice keeps each row's singers.
      inOrder.map((r) => ({ id: r.id, song_id: r.song_id, set_number: r.set_number })),
      { expected: { songs: op.before.map((b) => ({ ...(b.id ? { id: b.id } : {}), song_id: b.songId, set_number: b.setNumber ?? 1 })) } },
    );
    if (res.error) return { error: res.error };
    // "Changed meanwhile" into exactly this order: sent before, its answer
    // lost. Anything else: refused for good, nothing written.
    const now = res.conflict?.songs;
    if (
      now &&
      now.length === inOrder.length &&
      inOrder.every((r, i) => r.song_id === now[i].song_id && (r.set_number ?? 1) === (now[i].set_number ?? 1) && (!now[i].id || now[i].id === r.id))
    )
      return { error: null };
    if (res.conflict) return { error: Object.assign(new Error('The setlist changed meanwhile.'), { code: 'BW_SETLIST_CONFLICT' }) };
    void notifySetlistSaved({
      setlistId: op.setlistId,
      eventId: op.eventId,
      change: diffSetlist(op.before, op.rows.map((r) => ({ songId: r.song_id, setNumber: r.set_number }))),
    });
    try {
      window.dispatchEvent(new CustomEvent(SETLIST_ORDER_SAVED, { detail: { setlistId: op.setlistId } }));
    } catch {
      /* no window */
    }
    return { error: null };
  },

  // By its row, which is one band's: over the key it had, never over somebody else's.
  async setKey(op, userId) {
    const other = await notOwner(userId);
    if (other) return { error: other };
    const { error } = await saveSetlistKey(op.rowId, op.key, [op.was, ...(op.tried ?? [])]);
    if (error && !isDefiniteRefusal(error)) return { error };
    if (!error) readRefusedLiveOps(userId).forEach((o) => o.kind === 'setKey' && o.rowId === op.rowId && removeRefusedLiveOp(userId, refusedId(o)));
    const theirs = (error as { theirs?: string | null } | null)?.theirs;
    const now = !error ? op.key : theirs !== undefined ? theirs : op.was;
    keySettled(op, now);
    // The repertoire kept for no signal says it too: it is what opens first.
    if (op.bandId) void keepKey(userId, op.bandId, op.rowId, now);
    return { error };
  },
};

async function keepKey(userId: string, bandId: string, rowId: string, key: string | null): Promise<void> {
  const kept = await readRepertoire(userId, bandId);
  if (!kept?.setlists.some((s) => s.rows?.some((r) => r.id === rowId && (r.key ?? null) !== key))) return;
  await keepRepertoire(userId, bandId, { ...kept, setlists: kept.setlists.map((s) => (s.rows ? { ...s, rows: s.rows.map((r) => (r.id === rowId ? { ...r, key } : r)) } : s)) });
}

/** The keys changed here, sent now: Done, the sheet closed, the app going away. */
export async function sendKeys(): Promise<void> {
  const me = deviceAccount();
  if (!me || !waitingKeys().length || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
  const sent = await flushLiveOutbox(me, liveOutboxApi, { force: true }).catch(() => null);
  // It joined a pass already past it.
  if (sent?.left && !sent.busy && waitingKeys().some((o) => !o.sent)) await flushLiveOutbox(me, liveOutboxApi, { force: true }).catch(() => null);
}

/** A key not taken, sent again by hand: over the one somebody else gave it. False: not kept on this device. */
export async function sendKeyAgain(userId: string, item: RefusedLiveOp): Promise<boolean> {
  if (item.kind !== 'setKey') return false;
  if (!queueLiveOp(userId, keyAgain(item))) return false;
  removeRefusedLiveOp(userId, refusedId(item));
  if (readLiveOutbox(userId).length) await flushLiveOutbox(userId, liveOutboxApi, { force: true });
  return true;
}
/** The change as it goes again. */
export const keyAgain = (item: RefusedLiveOp & SetKeyOp): SetKeyOp => {
  const { rid: _rid, why: _why, reason: _reason, theirs, sent: _sent, tried, ...op } = item;
  return theirs !== undefined ? { ...op, was: theirs } : { ...op, ...(tried ? { tried } : {}) };
};

/**
 * Stage: the leader's new order could not be saved. With no signal, or the
 * server busy for a moment (503, a timeout: anything but a refusal for good,
 * the outbox's own rule), it stays (on screen, over Bluetooth) and is saved
 * as soon as the server answers: true. Refused for good (not allowed, the
 * setlist changed meanwhile): false, the caller goes back to the saved order.
 * `owner`: who made it; queued only while that account is still the one
 * signed in (re-read now).
 */
export async function keepOrderOffline(
  error: unknown,
  order: { setlistId: string; eventId?: string; rows: OrderRow[]; before: { songId: string; setNumber?: number; id?: string }[] },
  owner?: string | null,
): Promise<boolean> {
  if (!error || (!isOfflineError(error) && isDefiniteRefusal(error))) return false;
  const me = await sessionUserId();
  if (!me || (owner !== undefined && owner !== me)) return false;
  // The device full: not kept, so the caller goes back to the saved order (final audit M7).
  return queueLiveOp(me, { kind: 'order', ...order });
}

/**
 * "Use my order" (case 244): a Live order refused because someone changed
 * the setlist meanwhile is saved over theirs. My songs go in my order; songs
 * they added stay, after mine, in their sets; songs they took out stay out.
 * Checked against the setlist as it is now (read here), so a third change
 * meanwhile is refused again, never written over. No signal: it waits like
 * any Live order.
 */
export async function applyMyOrder(
  userId: string,
  op: Extract<LiveOp, { kind: 'order' }>,
  onQueued?: () => void,
): Promise<{ error: unknown }> {
  const { data, error } = await supabase
    .from('setlist_songs')
    .select('id, song_id, set_number, position')
    .eq('setlist_id', op.setlistId)
    .order('set_number', { ascending: true })
    .order('position', { ascending: true });
  if (error) return { error };
  const now = (data ?? []) as { id: string; song_id: string; set_number: number | null; position: number | null }[];
  const there = new Map(now.map((r) => [r.id, r]));
  const mine = [...op.rows]
    .sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position)
    .filter((r) => there.has(r.id));
  const taken = new Set(mine.map((r) => r.id));
  const added = now.filter((r) => !taken.has(r.id)).map((r) => ({ id: r.id, song_id: r.song_id, set_number: r.set_number ?? 1 }));
  const merged = [...mine.map((r) => ({ id: r.id, song_id: r.song_id, set_number: r.set_number ?? 1 })), ...added].sort(
    (a, b) => a.set_number - b.set_number,
  );
  const rows: OrderRow[] = merged.map((r, i) => ({ ...r, setlist_id: op.setlistId, position: i + 1 }));
  const before = now.map((r) => ({ id: r.id, songId: r.song_id, setNumber: r.set_number ?? 1 }));
  if (!queueLiveOp(userId, { kind: 'order', setlistId: op.setlistId, ...(op.eventId ? { eventId: op.eventId } : {}), rows, before })) {
    return { error: new Error('not kept on this device') };
  }
  // Queued: the caller lets the refused copy go now, before the send (a new refusal then stays).
  onQueued?.();
  await flushLiveOutbox(userId, liveOutboxApi, { force: true });
  return { error: null };
}
