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
import { updateEvent } from './events';
import { saveEventLineup, type LineupRow } from './eventMemberMoney';
import { notifyEventMembersCreated, notifyEventMembersRemoved } from './notifications';
import { syncEventTasks, withTaskClientIds, type EventTaskDraft } from './eventTasks';
import { enqueueMutation } from '@/lib/offline/syncQueue';
import { isOfflineError } from '@/lib/offline/networkErrors';
import { lineupDiff, type QueuedEventExtras } from '@/lib/offline/eventExtras';

export type EditSaveResult = { error: Error | null; offline?: boolean };

const offlineNow = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/**
 * Queues the change for the next sync. Only to-dos / lineup / setlist
 * changed: an extras-only entry, so the replay never writes the event row
 * (A14: the old title went back over a rename made meanwhile). `title` stays
 * for callers; the queue no longer needs it.
 */
async function queueEdit(eventId: string, updates: Record<string, unknown>, _title: string, extras?: QueuedEventExtras): Promise<EditSaveResult> {
  const hasExtras = !!extras && Object.keys(extras).length > 0;
  const onlyExtras = Object.keys(updates).length === 0 && hasExtras;
  await enqueueMutation('update_event', {
    eventId,
    updates: onlyExtras ? {} : { ...updates, _isPendingSync: true },
    ...(onlyExtras ? { extrasOnly: true } : {}),
    ...(hasExtras ? { extras } : {}),
  });
  return { error: null, offline: true };
}

/** The event row: one card's fields. */
export async function saveEventFields(eventId: string, patch: Record<string, unknown>, title: string): Promise<EditSaveResult> {
  if (offlineNow()) return queueEdit(eventId, patch, title);
  const { error } = await updateEvent(eventId, patch as any);
  if (error && isOfflineError(error)) return queueEdit(eventId, patch, title);
  return { error };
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
): Promise<EditSaveResult & { added: string[]; removed: string[]; invitesFailed?: boolean }> {
  const none = { added: [] as string[], removed: [] as string[] };
  const feesOf = (): Record<string, number> => Object.fromEntries(wanted.filter((r) => r.fee).map((r) => [r.user_id, Number(r.fee) || 0]));
  // Offline, the invites go with the sync, to whoever this edit added (#742 R4).
  const queued = (): QueuedEventExtras => {
    const ids = ctx.loadedIds ? wanted.map((r) => r.user_id).filter((id) => id !== ctx.actorId && !ctx.loadedIds!.includes(id)) : [];
    return {
      lineup: wanted,
      ...(ctx.loadedIds ? { lineupBase: ctx.loadedIds } : {}),
      ...(ids.length > 0
        ? { invite: { bandId: ctx.bandId, eventType: ctx.eventType, actorId: ctx.actorId, actorName: ctx.actorName, ids, memberFees: feesOf(), feeTbd: !!ctx.feeTbd } }
        : {}),
    };
  };
  if (offlineNow()) return { ...(await queueEdit(ctx.eventId, eventPatch || {}, ctx.title, queued())), ...none };

  const { data: existingRows, error: readErr } = await supabase
    .from('event_members')
    .select('user_id, status, role')
    .eq('event_id', ctx.eventId);
  if (readErr) {
    if (isOfflineError(readErr)) return { ...(await queueEdit(ctx.eventId, eventPatch || {}, ctx.title, queued())), ...none };
    return { error: new Error(readErr.message), ...none };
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
    if (error) return { error: new Error(error.message), ...none };
  }
  const { error: upErr } = await saveEventLineup(ctx.eventId, rows);
  if (upErr) return { error: upErr, ...none };

  // The fee that follows the lineup. Refused, the people are saved all the
  // same: they are told now, then the error goes back (#742 R1).
  const patchError = eventPatch && Object.keys(eventPatch).length > 0 ? (await updateEvent(ctx.eventId, eventPatch as any)).error : null;

  // Told as on the Edit page: not the admin who edits, not who had declined.
  // Someone this editor added who is already on the lineup with an unanswered
  // invite was written by an earlier try of this same save that then failed
  // (the fee, say) before anyone was told: they are told now (Dec 20 feedback 78).
  const loaded = ctx.loadedIds ? new Set(ctx.loadedIds) : null;
  const added = rows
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
  return { error: patchError, added, removed, ...(invitesFailed ? { invitesFailed } : {}) };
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
