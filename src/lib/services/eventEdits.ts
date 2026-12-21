/**
 * Saves made from a gig's or rehearsal's overview (one card at a time).
 * Same writes and notifications as the Edit page (handleEventCreate):
 *  - the event row through updateEvent: the database trigger tells the
 *    lineup about a new date, time, load-in / soundcheck or venue;
 *  - the lineup as a diff (everyone keeps their RSVP), with the invite to
 *    who was added and the "taken off the lineup" notice to who was removed;
 *  - the to-dos through syncEventTasks.
 * Offline, the change is queued like the Edit page's (update_event).
 */
import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { UserError } from '@/lib/userError';
import { updateEvent } from './events';
import { saveEventLineup, type LineupRow } from './eventMemberMoney';
import { notifyEventMembersCreated, notifyEventMembersRemoved } from './notifications';
import { syncEventTasks, withTaskClientIds, type EventTaskDraft } from './eventTasks';
import { enqueueMutation } from '@/lib/offline/syncQueue';
import { isOfflineError } from '@/lib/offline/networkErrors';
import { lineupDiff, type QueuedEventExtras } from '@/lib/offline/eventExtras';

/**
 * `feeSaved`: the gig fee the guarded write already stored (12-20 #118(b)),
 * present even when a later step failed, so the caller can start the retry from
 * it (else the retry's expected fee is its own write: a false "Changed elsewhere").
 */
export type EditSaveResult = { error: Error | null; offline?: boolean; feeSaved?: number | null };

/** The fee changed since the sheet loaded it (12-20 #118(b)): nothing was written. */
export type StaleFeeError = UserError & { stale: true };
export const isStaleFeeError = (e: unknown): e is StaleFeeError => !!e && typeof e === 'object' && (e as { stale?: unknown }).stale === true;
const staleFeeError = (): StaleFeeError => Object.assign(new UserError(t('Changed elsewhere. Reload to see the latest.')), { stale: true as const });

const offlineNow = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/**
 * Queues the change for the next sync. Only to-dos / lineup / setlist
 * changed: an extras-only entry, so the replay never writes the event row
 * (A14: the old title went back over a rename made meanwhile). `title` stays
 * for callers; the queue no longer needs it.
 */
async function queueEdit(
  eventId: string,
  updates: Record<string, unknown>,
  _title: string,
  extras?: QueuedEventExtras,
  expectedFee?: number | null,
  feeMaybeSent?: boolean,
): Promise<EditSaveResult> {
  const hasExtras = !!extras && Object.keys(extras).length > 0;
  const onlyExtras = Object.keys(updates).length === 0 && hasExtras;
  await enqueueMutation('update_event', {
    eventId,
    updates: onlyExtras ? {} : { ...updates, _isPendingSync: true },
    ...(onlyExtras ? { extrasOnly: true } : {}),
    ...(hasExtras ? { extras } : {}),
    // The replay writes the fee only over this one (bw_set_event_fee), as online.
    ...('fee' in updates && expectedFee !== undefined ? { expectedFee, ...(feeMaybeSent ? { feeMaybeSent } : {}) } : {}),
  });
  return { error: null, offline: true };
}

type FeeGuard = { done: true; result: EditSaveResult } | { done: false; patch: Record<string, unknown>; feeSaved?: number | null };

/**
 * 12-20 #118(b): the fee goes first, and only over the fee the sheet loaded
 * (282's bw_set_event_fee: events.fee is not readable by clients, so the check
 * lives in the database). 1: the rest of the patch goes on without `fee`. 0 or
 * 2 (the fee already is this one, saved by someone else): another admin changed
 * it, nothing else is written. No function (a database before 282): as before,
 * unguarded. Offline (or the call never answered): the queue carries the
 * expected fee and replays through the same function, marked `feeMaybeSent`
 * when the call got no answer (it may have been saved). A call that answered is
 * never queued again.
 */
async function guardFee(eventId: string, patch: Record<string, unknown>, expectedFee: number | null | undefined, title: string, extras?: QueuedEventExtras): Promise<FeeGuard> {
  if (expectedFee === undefined || !('fee' in patch)) return { done: false, patch };
  const { data, error } = await supabase.rpc('bw_set_event_fee', { p_event_id: eventId, p_expected: expectedFee, p_fee: patch.fee as number | null });
  if (error) {
    const e = error as { code?: string; message?: string };
    if (e.code === 'PGRST202' || e.code === '42883' || /could not find the function/i.test(e.message || '')) return { done: false, patch };
    // No code: nothing of the server's answered (no signal, a gateway's error page). It may have
    // been saved, so it is queued, marked: a second Save would meet its own fee as "changed elsewhere".
    if (isOfflineError(error) || !e.code) return { done: true, result: await queueEdit(eventId, patch, title, extras, expectedFee, !e.code) };
    return { done: true, result: { error: error as unknown as Error } };
  }
  if (Number(data) !== 1) return { done: true, result: { error: staleFeeError() } };
  const { fee: _saved, ...rest } = patch;
  return { done: false, patch: rest, feeSaved: (patch.fee as number | null | undefined) ?? null };
}

/**
 * The event row: one card's fields. `expectedFee`: the fee the sheet loaded
 * (null when empty); given by the fee sheet only, it guards `patch.fee`.
 */
export async function saveEventFields(eventId: string, patch: Record<string, unknown>, title: string, expectedFee?: number | null): Promise<EditSaveResult> {
  if (offlineNow()) return queueEdit(eventId, patch, title, undefined, expectedFee);
  const g = await guardFee(eventId, patch, expectedFee, title);
  if (g.done) return g.result;
  if (g.patch !== patch && Object.keys(g.patch).length === 0) return { error: null };
  const saved = g.feeSaved !== undefined ? { feeSaved: g.feeSaved } : {};
  const { error } = await updateEvent(eventId, g.patch as any);
  if (error && isOfflineError(error)) return { ...(await queueEdit(eventId, g.patch, title)), ...saved };
  return error ? { error, ...saved } : { error };
}

export interface LineupEditContext {
  eventId: string;
  bandId: string;
  /** events.event_type ('rehearsal', 'wedding'…): the invitation's wording. */
  eventType: string;
  title: string;
  date: string;
  time: string;
  venue?: string;
  actorId: string;
  actorName: string;
  feeTbd?: boolean;
  /**
   * The lineup (user ids) the editor showed. Only the change made from it is
   * saved, online and from the offline queue (Codex review 12-13 A3): someone
   * another admin added meanwhile is not removed.
   */
  loadedIds?: string[];
  /** The fee the fee sheet loaded (null when empty): guards `eventPatch.fee` (12-20 #118(b)). */
  expectedFee?: number | null;
}

/**
 * The lineup (and, for a gig, the fee that follows it). `wanted` is the
 * whole lineup after the edit, with roles and fees; new people get
 * `status` (pending, or confirmed for the admin who edits). An empty list
 * takes everyone off.
 */
export async function saveLineupEdit(
  ctx: LineupEditContext,
  wanted: LineupRow[],
  eventPatch: Record<string, unknown> | null,
): Promise<EditSaveResult & { added: string[]; removed: string[] }> {
  const none = { added: [] as string[], removed: [] as string[] };
  const queued = (): QueuedEventExtras => ({ lineup: wanted, ...(ctx.loadedIds ? { lineupBase: ctx.loadedIds } : {}) });
  if (offlineNow()) return { ...(await queueEdit(ctx.eventId, eventPatch || {}, ctx.title, queued(), ctx.expectedFee)), ...none };

  // The gig fee first, over the fee the sheet loaded: stale writes nothing at all.
  let saved: { feeSaved?: number | null } = {};
  if (eventPatch) {
    const g = await guardFee(ctx.eventId, eventPatch, ctx.expectedFee, ctx.title, queued());
    if (g.done) return { ...g.result, ...none };
    eventPatch = g.patch;
    if (g.feeSaved !== undefined) saved = { feeSaved: g.feeSaved };
  }

  const { data: existingRows, error: readErr } = await supabase
    .from('event_members')
    .select('user_id, status, role')
    .eq('event_id', ctx.eventId);
  if (readErr) {
    if (isOfflineError(readErr)) return { ...(await queueEdit(ctx.eventId, eventPatch || {}, ctx.title, queued())), ...none };
    return { error: new Error(readErr.message), ...none, ...saved };
  }
  const existing = (existingRows || []) as { user_id: string; status?: string | null; role?: string | null }[];
  const statusOf = new Map(existing.map((r) => [r.user_id, r.status]));
  const roleOf = new Map(existing.map((r) => [r.user_id, r.role ?? null]));
  const diff = lineupDiff(existing, wanted, ctx.loadedIds);
  const removed = diff.removed;
  // No role given: the one already on the lineup stays.
  const rows = diff.rows.map((r) => (r.role === undefined ? { ...r, role: roleOf.get(r.user_id) ?? null } : r));

  if (removed.length > 0) {
    const { error } = await supabase.from('event_members').delete().eq('event_id', ctx.eventId).in('user_id', removed);
    if (error) return { error: new Error(error.message), ...none, ...saved };
  }
  const { error: upErr } = await saveEventLineup(ctx.eventId, rows);
  if (upErr) return { error: upErr, ...none, ...saved };

  if (eventPatch && Object.keys(eventPatch).length > 0) {
    const { error } = await updateEvent(ctx.eventId, eventPatch as any);
    if (error) return { error, ...none, ...saved };
  }

  // Told as on the Edit page: not the admin who edits, not who had declined.
  const added = rows.map((r) => r.user_id).filter((id) => !statusOf.has(id) && id !== ctx.actorId);
  const removedTold = removed.filter((id) => id !== ctx.actorId && statusOf.get(id) !== 'declined');
  try {
    if (added.length > 0) {
      const memberFees: Record<string, number> = {};
      wanted.forEach((r) => {
        if (r.fee) memberFees[r.user_id] = Number(r.fee) || 0;
      });
      await notifyEventMembersCreated(ctx.bandId, ctx.eventId, ctx.title || 'Event', ctx.date, ctx.time || null, ctx.eventType, ctx.actorId, ctx.actorName, added, {
        venue: ctx.venue,
        memberFees,
        feeTbd: !!ctx.feeTbd,
      });
    }
    if (removedTold.length > 0) {
      await notifyEventMembersRemoved(ctx.bandId, ctx.eventId, ctx.title || 'Event', ctx.date, ctx.eventType, ctx.actorId, ctx.actorName, removedTold);
    }
  } catch (err) {
    console.error('Notify error:', err);
  }
  return { error: null, added, removed };
}

/** The to-dos: renamed, removed and new ones (syncEventTasks). */
export async function saveTasksEdit(
  eventId: string,
  drafts: EventTaskDraft[],
  eventDate: string | null,
  originalIds: string[],
  title: string,
): Promise<EditSaveResult> {
  // Ids of new to-dos chosen now, so the queue keeps the ones a cut-off try sent.
  withTaskClientIds(drafts);
  const queue = () => queueEdit(eventId, {}, title, { tasks: { drafts, originalIds, eventDate } });
  if (offlineNow()) return queue();
  const { error } = await syncEventTasks(eventId, drafts, eventDate, originalIds);
  if (error && isOfflineError(error)) return queue();
  return { error };
}
