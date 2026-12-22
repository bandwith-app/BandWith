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
import { inviteFees, sendOrKeepInvites } from '@/lib/eventInvites';
import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { UserError } from '@/lib/userError';
import { updateEvent } from './events';
import { saveEventLineup, type LineupRow } from './eventMemberMoney';
import { notifyEventMembersCreated, notifyEventMembersRemoved } from './notifications';
import { syncEventTasks, withTaskClientIds, type EventTaskDraft } from './eventTasks';
import { enqueueMutation, rereadSyncQueue, waitingFees } from '@/lib/offline/syncQueue';
import { requestSync } from '@/lib/offline/syncNow';
import { madeOnWaiting, newFeeSave, sameFee, sendFeeSave, splitFeePatch, type FeeSave, type FeeSheetSave } from './eventFees';
import { isOfflineError } from '@/lib/offline/networkErrors';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { lineupDiff, type QueuedEventExtras } from '@/lib/offline/eventExtras';

/**
 * `offline`: kept on this device, sent later. With signal too, when the server gave no answer
 * or an earlier change of this gig still waits (`online`: so the words don't say "offline").
 * `feesSaved`: the musicians' fees of a lineup edit went in, even when a later step failed:
 * the sheet's retry starts from them (else it would meet its own fees as "Changed elsewhere").
 */
export type EditSaveResult = { error: Error | null; offline?: boolean; online?: boolean; feesSaved?: boolean };

/** A fee changed since the sheet loaded it (12-20 #118(b)): nothing was written. */
export type StaleFeeError = UserError & { stale: true };
export const isStaleFeeError = (e: unknown): e is StaleFeeError => !!e && typeof e === 'object' && (e as { stale?: unknown }).stale === true;
const staleFeeError = (): StaleFeeError => Object.assign(new UserError(t('Changed elsewhere. Reload to see the latest.')), { stale: true as const });

/** The sheet had not read the person's own waiting change: nothing is saved, and it reads it now. */
const notOnWaiting = (): { error: StaleFeeError } => {
  rereadSyncQueue();
  return { error: staleFeeError() };
};

const offlineNow = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/**
 * Queues the change for the next sync. Only to-dos / lineup / setlist
 * changed: an extras-only entry, so the replay never writes the event row
 * (A14: the old title went back over a rename made meanwhile). `title` stays
 * for callers; the queue no longer needs it. `feeSave`: the fees go through
 * the same check as online, with the same id (282).
 */
async function queueEdit(
  eventId: string,
  updates: Record<string, unknown>,
  _title: string,
  extras?: QueuedEventExtras,
  feeSave?: FeeSave,
): Promise<EditSaveResult> {
  const hasExtras = !!extras && Object.keys(extras).length > 0;
  const onlyExtras = Object.keys(updates).length === 0 && hasExtras;
  await enqueueMutation('update_event', {
    eventId,
    updates: onlyExtras ? {} : { ...updates, _isPendingSync: true },
    ...(onlyExtras ? { extrasOnly: true } : {}),
    ...(hasExtras ? { extras } : {}),
    ...(feeSave ? { feeSave } : {}),
  });
  // Fees kept with the app online: the queue is asked to go now (what waited first, then these).
  const online = !!feeSave && getIsNetworkOnline();
  if (online) requestSync();
  return { error: null, offline: true, ...(online ? { online } : {}) };
}

/** The event row: one card's fields. */
export async function saveEventFields(eventId: string, patch: Record<string, unknown>, title: string): Promise<EditSaveResult> {
  if (offlineNow()) return queueEdit(eventId, patch, title);
  const { error } = await updateEvent(eventId, patch as any);
  if (error && isOfflineError(error)) return queueEdit(eventId, patch, title);
  return { error };
}

/**
 * The fee sheet: the gig's fee, payment status and notes (`patch`, null when
 * they stay) and the musicians' fees, one save, only over the fees the sheet
 * loaded (12-20 #118(b)). Someone else changed one meanwhile: nothing is
 * written. Offline, or the call never answered: queued with the same id. With
 * an earlier fee or lineup change of this gig still in the queue it goes behind it: sent
 * now, the older one would land on top of it later.
 */
export async function saveEventFees(
  eventId: string,
  patch: Record<string, unknown> | null,
  title: string,
  sheet: FeeSheetSave,
): Promise<EditSaveResult> {
  const updates = patch || {};
  const waiting = await waitingFees(eventId);
  if (waiting && !madeOnWaiting(sheet, waiting)) return notOnWaiting();
  const save = newFeeSave({ ...sheet, title });
  if (offlineNow() || waiting) return queueEdit(eventId, updates, title, undefined, save);
  const out = await sendFeeSave(eventId, save, splitFeePatch(updates).fees);
  if (out.kind === 'noAnswer') return queueEdit(eventId, updates, title, undefined, save);
  if (out.kind === 'stale') return { error: staleFeeError() };
  return { error: out.kind === 'error' ? (out.error as Error) : null };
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
  /**
   * A gig's lineup: `members`, the musicians already on it whose fee was changed, with the fee the
   * sheet loaded (12-20 #118(b)). They go first, only over those fees; then only who was added or taken
   * off is written, so nobody else's fee is touched. Absent (a rehearsal): the whole list, as before.
   */
  fees?: FeeSheetSave;
}

/**
 * The lineup. `wanted` is the
 * whole lineup after the edit, with roles and fees; new people get
 * `status` (pending, or confirmed for the admin who edits). An empty list
 * takes everyone off.
 */
export async function saveLineupEdit(
  ctx: LineupEditContext,
  wanted: LineupRow[],
  eventPatch: Record<string, unknown> | null,
): Promise<EditSaveResult & { added: string[]; removed: string[]; invitesFailed?: boolean }> {
  const none = { added: [] as string[], removed: [] as string[] };
  const onlyNew = !!ctx.fees;
  const waiting = onlyNew ? await waitingFees(ctx.eventId) : null;
  const feesOf = (): Record<string, number> => Object.fromEntries(wanted.filter((r) => r.fee).map((r) => [r.user_id, Number(r.fee) || 0]));
  // Offline, the invites go with the sync, to whoever this edit added (#742 R4).
  const queued = (): QueuedEventExtras => {
    const ids = ctx.loadedIds ? wanted.map((r) => r.user_id).filter((id) => id !== ctx.actorId && !ctx.loadedIds!.includes(id)) : [];
    return {
      lineup: wanted,
      ...(ctx.loadedIds ? { lineupBase: ctx.loadedIds } : {}),
      ...(onlyNew ? { lineupOnlyNew: true, lineupSheet: { title: ctx.title, symbol: ctx.fees?.symbol, names: ctx.fees?.lineup } } : {}),
      ...(ids.length > 0
        ? { invite: { bandId: ctx.bandId, eventType: ctx.eventType, actorId: ctx.actorId, actorName: ctx.actorName, ids, memberFees: feesOf(), feeTbd: !!ctx.feeTbd } }
        : {}),
    };
  };
  if (ctx.fees && waiting && !madeOnWaiting(ctx.fees, waiting)) return { ...notOnWaiting(), ...none };
  // Added in a change that still waits, and added again here with another fee: that one's fee is
  // changed once it is in (the lineup step leaves alone whoever is on the gig by then).
  const again = !waiting || !ctx.loadedIds
    ? []
    : wanted
        .filter((r) => !ctx.loadedIds!.includes(r.user_id) && waiting.members.has(r.user_id) && !sameFee(r.fee as number, waiting.members.get(r.user_id)))
        .map((r) => ({ user_id: r.user_id, expected: waiting.members.get(r.user_id)!, fee: Number(r.fee) || 0, name: ctx.fees?.lineup?.find((x) => x.user_id === r.user_id)?.name }));
  const members = [...(ctx.fees?.members ?? []), ...again];
  const feeSave = ctx.fees && members.length > 0 ? newFeeSave({ ...ctx.fees, members, title: ctx.title }) : undefined;
  const queueAll = () => queueEdit(ctx.eventId, eventPatch || {}, ctx.title, queued(), feeSave);
  if (offlineNow() || waiting) return { ...(await queueAll()), ...none };

  // The musicians' fees first, over the ones the sheet loaded: changed elsewhere writes nothing at all.
  let saved: { feesSaved?: boolean } = {};
  if (feeSave) {
    const out = await sendFeeSave(ctx.eventId, feeSave, {});
    if (out.kind === 'noAnswer') return { ...(await queueAll()), ...none };
    if (out.kind === 'stale') return { error: staleFeeError(), ...none };
    if (out.kind === 'error') return { error: out.error as Error, ...none };
    saved = { feesSaved: true };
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
  // No role given: the one already on the lineup stays. A gig's fees went on their own (above).
  const rows = diff.rows
    .filter((r) => !onlyNew || !statusOf.has(r.user_id))
    .map((r) => (r.role === undefined ? { ...r, role: roleOf.get(r.user_id) ?? null } : r));

  if (removed.length > 0) {
    const { error } = await supabase.from('event_members').delete().eq('event_id', ctx.eventId).in('user_id', removed);
    if (error) return { error: new Error(error.message), ...none, ...saved };
  }
  const { error: upErr } = await saveEventLineup(ctx.eventId, rows);
  if (upErr) return { error: upErr, ...none, ...saved };

  // The fee that follows the lineup. Refused, the people are saved all the
  // same: they are told now, then the error goes back (#742 R1).
  const patchError = eventPatch && Object.keys(eventPatch).length > 0 ? (await updateEvent(ctx.eventId, eventPatch as any)).error : null;

  // Told as on the Edit page: not the admin who edits, not who had declined.
  // Someone this editor added who is already on the lineup with an unanswered
  // invite was written by an earlier try of this same save that then failed
  // (the fee, say) before anyone was told: they are told now (Dec 20 feedback 78).
  const loaded = ctx.loadedIds ? new Set(ctx.loadedIds) : null;
  const added = diff.rows
    .map((r) => r.user_id)
    .filter((id) => id !== ctx.actorId && (!statusOf.has(id) || (!!loaded && !loaded.has(id) && statusOf.get(id) === 'pending')));
  const removedTold = removed.filter((id) => id !== ctx.actorId && statusOf.get(id) !== 'declined');
  let invitesFailed = false;
  if (added.length > 0) {
    const memberFees = feesOf();
    // Refused: kept for the event's page, with Try again (Dec 20 feedback 78).
    invitesFailed = !(await sendOrKeepInvites(
      ctx.eventId,
      added,
      (ids, now) =>
        notifyEventMembersCreated(ctx.bandId, ctx.eventId, now?.title ?? (ctx.title || 'Event'), now?.date ?? ctx.date, now ? now.time : ctx.time || null, ctx.eventType, ctx.actorId, ctx.actorName, ids, {
          venue: now ? now.venue : ctx.venue,
          ...inviteFees(memberFees, !!ctx.feeTbd, now),
          once: true,
        }),
      ctx.actorId,
    ));
  }
  try {
    if (removedTold.length > 0) {
      await notifyEventMembersRemoved(ctx.bandId, ctx.eventId, ctx.title || 'Event', ctx.date, ctx.eventType, ctx.actorId, ctx.actorName, removedTold);
    }
  } catch (err) {
    console.error('Notify error:', err);
  }
  return { error: patchError, ...(patchError ? saved : {}), added, removed, ...(invitesFailed ? { invitesFailed } : {}) };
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
