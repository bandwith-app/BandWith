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
import { accountEpoch } from '@/lib/deviceAccount';
import { inviteFees, sendOrKeepInvites } from '@/lib/eventInvites';
import { supabase } from '@/lib/supabase';
import { t } from '@/lib/i18n';
import { UserError } from '@/lib/userError';
import { updateEvent } from './events';
import { saveEventLineup, type LineupRow } from './eventMemberMoney';
import { notifyEventMembersCreated, notifyEventMembersRemoved } from './notifications';
import { syncEventTasks, withTaskClientIds, type EventTaskDraft } from './eventTasks';
import { isCancelledNow, type EditedAs } from './cancelledMeanwhile';
import { enqueueMutation, eventChangeWaiting, isOfflineEventId, rereadSyncQueue, waitingFees } from '@/lib/offline/syncQueue';
import { requestSync } from '@/lib/offline/syncNow';
import { madeOnWaiting, newFeeSave, sendFeeSave, splitFeePatch, type FeeSave, type FeeSheetSave } from './eventFees';
import { lineupNotice } from '@/lib/offline/lineupNotice';
import { addedAgain, lineupLeavers, newLineupLeaving, type LineupLeaving } from './editPageSave';
import { isNoAnswer, isOfflineError } from '@/lib/offline/networkErrors';
import { getIsNetworkOnline } from '@/lib/offline/networkState';
import { lineupDiff, otherFees, type QueuedEventExtras } from '@/lib/offline/eventExtras';
import { newQueuedRemoval } from '@/lib/offline/queuedRemoval';
import { editToQueue, hasRowChange, type EventRow, type RowEdit } from '@/lib/eventRowChange';
import { saveRowAsking } from '@/lib/changedMeanwhile';

/**
 * `offline`: kept on this device, sent later. With signal too, when the server gave no answer
 * or an earlier change of this gig still waits (`online`: so the words don't say "offline").
 * `feesSaved`: the musicians' fees of a lineup edit went in, even when a later step failed:
 * the sheet's retry starts from them (else it would meet its own fees as "Changed elsewhere").
 */
export type EditSaveResult = {
  error: Error | null; offline?: boolean; online?: boolean; feesSaved?: boolean;
  /** The event's own fields as they are now, and what this save wrote of them. */
  row?: EventRow; written?: EventRow;
};

/** A fee changed since the sheet loaded it (12-20 #118(b)): nothing was written. */
export type StaleFeeError = UserError & { stale: true };
export const isStaleFeeError = (e: unknown): e is StaleFeeError => !!e && typeof e === 'object' && (e as { stale?: unknown }).stale === true;
const staleFeeError = (): StaleFeeError => Object.assign(new UserError(t('Changed elsewhere. Reload to see the latest.')), { stale: true as const });

/** The sheet had not read the person's own waiting change: nothing is saved, and it reads it now. */
const notOnWaiting = (): { error: StaleFeeError } => {
  rereadSyncQueue();
  return { error: staleFeeError() };
};

const offlineNow = () => !getIsNetworkOnline();

/**
 * Queues the change for the next sync. Only to-dos / lineup / setlist
 * changed: an extras-only entry, so the replay never writes the event row
 * (A14: the old title went back over a rename made meanwhile). `title` stays
 * for callers; the queue no longer needs it. `feeSave`: the fees go through
 * the same check as online, with the same id (282). `behind`: kept only because an earlier change
 * of the same event still waits.
 */
async function queueEdit(
  eventId: string,
  updates: Record<string, unknown>,
  _title: string,
  extras?: QueuedEventExtras,
  feeSave?: FeeSave,
  behind?: boolean,
  editedAs?: EditedAs | null,
  opened?: EventRow,
): Promise<EditSaveResult> {
  const hasExtras = !!extras && Object.keys(extras).length > 0;
  const onlyExtras = Object.keys(updates).length === 0 && hasExtras;
  await enqueueMutation('update_event', {
    eventId,
    updates: onlyExtras ? {} : { ...updates, _isPendingSync: true },
    ...(opened ? { opened } : {}),
    ...(onlyExtras ? { extrasOnly: true } : {}),
    ...(hasExtras ? { extras } : {}),
    ...(feeSave ? { feeSave } : {}),
    ...(editedAs ? { editedAs } : {}),
  });
  // Kept with the app online: the queue is asked to go now (what waited first, then this).
  const online = (!!feeSave || !!behind) && !offlineNow() && getIsNetworkOnline();
  if (online) requestSync();
  return { error: null, offline: true, ...(online ? { online } : {}) };
}

/**
 * Cancelled by another admin since the card was opened (`openedAs`, cancelledMeanwhile.ts): refused, with
 * what was typed still there (a new date would tell the lineup about a gig that is off). null: goes on, also
 * when there is no answer: the save meets the same, and queues.
 */
async function cancelledSince(eventId: string, openedAs?: EditedAs | null): Promise<UserError | null> {
  if (!openedAs || !(await isCancelledNow(eventId).catch(() => false))) return null;
  return new UserError(t('This event was canceled meanwhile, so your changes weren’t saved. They’re still here.'));
}

/**
 * The event row: one card's fields, only over the ones the card opened with (second audit E1). One
 * someone else changed too is asked, or goes to "Not saved" with both versions when it is sent later.
 */
export async function saveEventFields(eventId: string, edit: RowEdit, title: string, openedAs?: EditedAs | null): Promise<EditSaveResult> {
  let asked = false;
  const queue = async (behind?: boolean): Promise<EditSaveResult> => {
    // Theirs picked for all of it, then no signal: nothing is left to send.
    const kept = asked && !hasRowChange(edit.updates) ? { error: null } : await queueEdit(eventId, edit.updates, title, undefined, undefined, behind, openedAs, editToQueue(edit).opened);
    return asked ? { ...kept, row: { ...edit.opened, ...edit.updates }, written: edit.updates } : kept;
  };
  // An earlier change of it still in the queue goes first: sent now, the older one would land on top.
  const behind = await eventChangeWaiting(eventId, ['row']);
  if (offlineNow() || behind) return queue(behind);
  const off = await cancelledSince(eventId, openedAs);
  if (off) return { error: off };
  const out = await saveRowAsking(eventId, title, edit, { picked: (next) => { edit = next; asked = true; } });
  if (!out) return { error: new UserError(t('Not saved')) };
  edit = out.edit;
  if (out.kind === 'error') return isOfflineError(out.error) || isNoAnswer(out.error) ? queue() : { error: out.error as Error };
  return { error: null, row: out.row, written: edit.updates };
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
  openedAs?: EditedAs | null,
): Promise<EditSaveResult> {
  const updates = patch || {};
  const waiting = await waitingFees(eventId);
  if (waiting && !madeOnWaiting(sheet, waiting)) return notOnWaiting();
  const save = newFeeSave({ ...sheet, title });
  const queue = () => queueEdit(eventId, updates, title, undefined, save, undefined, openedAs);
  if (offlineNow() || waiting || isOfflineEventId(eventId)) return queue();
  const off = await cancelledSince(eventId, openedAs);
  if (off) return { error: off };
  const out = await sendFeeSave(eventId, save, splitFeePatch(updates).fees);
  if (out.kind === 'noAnswer') return queue();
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
  /**
   * What the lineup was open as (cancelledMeanwhile.ts): cancelled by another admin meanwhile, nobody
   * is added to it (they would be invited to a gig that is off), online and from the queue. null: not checked.
   */
  editedAs?: EditedAs | null;
  /** Who an earlier save of this sheet took off, kept by the sheet: its next save still tells them (second audit E2). */
  leaving?: LineupLeaving;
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
): Promise<EditSaveResult & { added: string[]; removed: string[]; invitesFailed?: boolean; otherFee?: string[] }> {
  const epoch = accountEpoch();
  const none = { added: [] as string[], removed: [] as string[] };
  const onlyNew = !!ctx.fees;
  const memo = ctx.leaving ?? newLineupLeaving();
  // An earlier save did not know yet who had left: looked at again first.
  await memo.again?.();
  // Taken off by that save, whose later step failed: ticked again, they are new.
  const loadedIds = ctx.loadedIds?.filter((id) => !memo.off.includes(id));
  const waiting = onlyNew ? await waitingFees(ctx.eventId) : null;
  const behind = await eventChangeWaiting(ctx.eventId, eventPatch && Object.keys(eventPatch).length > 0 ? ['lineup', 'row'] : ['lineup']);
  const feesOf = (): Record<string, number> => Object.fromEntries(wanted.filter((r) => r.fee).map((r) => [r.user_id, Number(r.fee) || 0]));
  const from = { bandId: ctx.bandId, eventType: ctx.eventType, actorId: ctx.actorId, actorName: ctx.actorName, noticeId: memo.noticeId };
  // Queued, the invites go with the sync, to whoever this edit added (#742 R4).
  const queued = (): QueuedEventExtras => {
    const ids = loadedIds ? wanted.map((r) => r.user_id).filter((id) => id !== ctx.actorId && !loadedIds.includes(id)) : [];
    return {
      lineup: wanted,
      ...(loadedIds ? { lineupBase: loadedIds } : {}),
      ...(onlyNew ? { lineupOnlyNew: true, lineupSheet: { title: ctx.title, symbol: ctx.fees?.symbol, names: ctx.fees?.lineup } } : {}),
      ...(ids.length > 0
        ? { invite: { bandId: ctx.bandId, eventType: ctx.eventType, actorId: ctx.actorId, actorName: ctx.actorName, ids, memberFees: feesOf(), feeTbd: !!ctx.feeTbd } }
        : {}),
      // And the notice to whoever it takes off.
      ...(!loadedIds || memo.leaving.length > 0 || loadedIds.some((id) => id !== ctx.actorId && !wanted.some((r) => r.user_id === id))
        ? { removal: newQueuedRemoval({ ...from, ids: memo.leaving }) }
        : {}),
    };
  };
  if (ctx.fees && waiting && !madeOnWaiting(ctx.fees, waiting)) return { ...notOnWaiting(), ...none };
  const again = addedAgain(waiting, loadedIds, wanted.map((r) => ({ id: r.user_id, fee: r.fee, name: ctx.fees?.lineup?.find((x) => x.user_id === r.user_id)?.name })));
  const members = [...(ctx.fees?.members ?? []), ...again];
  const feeSave = ctx.fees && members.length > 0 ? newFeeSave({ ...ctx.fees, members, title: ctx.title }) : undefined;
  const queueAll = () => queueEdit(ctx.eventId, eventPatch || {}, ctx.title, queued(), feeSave, behind, ctx.editedAs);
  if (offlineNow() || waiting || behind) return { ...(await queueAll()), ...none };

  const off = await cancelledSince(ctx.eventId, ctx.editedAs);
  if (off) return { error: off, ...none };

  // The musicians' fees first, over the ones the sheet loaded: changed elsewhere writes nothing at all.
  let saved: { feesSaved?: boolean } = {};
  if (feeSave) {
    const out = await sendFeeSave(ctx.eventId, feeSave, {});
    if (out.kind === 'noAnswer') return { ...(await queueAll()), ...none };
    if (out.kind === 'stale') return { error: staleFeeError(), ...none };
    if (out.kind === 'error') return { error: out.error as Error, ...none };
    saved = { feesSaved: true };
  }

  // Who is to be told is kept on the device before the lineup is written, in case the app closes in between.
  const notice = lineupNotice(ctx.eventId, ctx.title);
  const keepLeaving = (ids: string[]) => notice.keep({ removal: newQueuedRemoval({ ...from, ids }) });
  const leavers = lineupLeavers(ctx.eventId, wanted.map((r) => r.user_id), loadedIds, ctx.actorId, keepLeaving);
  const told = new Set<string>();
  /**
   * Who has left is told, whatever happens to the rest of the save: tried again, they are not on the
   * lineup any more. `lost`: the answer was lost, and with no way to look the queue tells them, and the next save looks again.
   */
  const tellLeft = async (lost = false): Promise<void> => {
    await leavers.settle().catch(() => {});
    memo.off = [...new Set([...memo.off, ...leavers.takenOff()])];
    memo.leaving = [...new Set([...memo.leaving, ...leavers.leaving()])];
    memo.again = lost && leavers.unsettled() ? () => tellLeft(true) : undefined;
    const to = leavers.toldOff().filter((id) => !told.has(id));
    to.forEach((id) => told.add(id));
    try {
      if (lost) await leavers.handOver(from);
      if (to.length > 0) await notice.tell('removal', () => notifyEventMembersRemoved(ctx.bandId, ctx.eventId, ctx.title || 'Event', ctx.date, ctx.eventType, ctx.actorId, ctx.actorName, to, memo.noticeId));
    } catch (err) {
      console.error('Notify error:', err);
    }
  };

  let existing: { user_id: string; status?: string | null; role?: string | null }[];
  try {
    existing = await leavers.takeOut();
  } catch (err) {
    // Nobody was asked to leave: it was the lineup that could not be read.
    if (isOfflineError(err) && !leavers.unsettled()) return { ...(await queueEdit(ctx.eventId, eventPatch || {}, ctx.title, queued(), undefined, undefined, ctx.editedAs)), ...none };
    // Refused, they are still on it. No answer, they may have left.
    await tellLeft(isOfflineError(err) || isNoAnswer(err));
    return { error: new Error((err as { message?: string } | null)?.message), ...none, ...saved };
  }
  const statusOf = new Map(existing.map((r) => [r.user_id, r.status]));
  const roleOf = new Map(existing.map((r) => [r.user_id, r.role ?? null]));
  const diff = lineupDiff(existing, wanted, loadedIds);
  const removed = diff.removed;
  // No role given: the one already on the lineup stays. A gig's fees went on their own (above).
  const rows = diff.rows
    .filter((r) => !onlyNew || !statusOf.has(r.user_id))
    .map((r) => (r.role === undefined ? { ...r, role: roleOf.get(r.user_id) ?? null } : r));
  // Told as on the Edit page: not the admin who edits, not who had declined.
  // Someone this editor added who is already on the lineup with an unanswered
  // invite was written by an earlier try of this same save that then failed
  // (the fee, say) before anyone was told: they are told now (Dec 20 feedback 78).
  const loaded = loadedIds ? new Set(loadedIds) : null;
  const added = diff.rows
    .map((r) => r.user_id)
    .filter((id) => id !== ctx.actorId && (!statusOf.has(id) || (!!loaded && !loaded.has(id) && statusOf.get(id) === 'pending')));
  if (added.length > 0) {
    await notice.keep({ invite: { bandId: ctx.bandId, eventType: ctx.eventType, actorId: ctx.actorId, actorName: ctx.actorName, ids: added, memberFees: feesOf(), feeTbd: !!ctx.feeTbd } });
  }
  const { error: upErr } = await saveEventLineup(ctx.eventId, rows);
  if (upErr) {
    // With no answer they may be on it: still kept.
    if (!isOfflineError(upErr) && !isNoAnswer(upErr)) await notice.done('invite');
    await tellLeft();
    return { error: upErr, ...none, ...saved };
  }

  // The fee that follows the lineup. Refused, the people are saved all the
  // same: they are told now, then the error goes back (#742 R1).
  const patchError = eventPatch && Object.keys(eventPatch).length > 0 ? (await updateEvent(ctx.eventId, eventPatch as any)).error : null;

  let invitesFailed = false;
  if (added.length > 0) {
    const memberFees = feesOf();
    // Refused: kept for the event's page, with Try again (Dec 20 feedback 78).
    invitesFailed = !(await sendOrKeepInvites(
      ctx.eventId,
      added,
      (ids, now) =>
        notice.tell('invite', () => notifyEventMembersCreated(ctx.bandId, ctx.eventId, now?.title ?? (ctx.title || 'Event'), now?.date ?? ctx.date, now ? now.time : ctx.time || null, ctx.eventType, ctx.actorId, ctx.actorName, ids, {
          venue: now ? now.venue : ctx.venue,
          ...inviteFees(memberFees, !!ctx.feeTbd, now),
          once: true,
        })),
      ctx.actorId,
      { epoch },
    ));
    if (!invitesFailed) await notice.done('invite');
  }
  await tellLeft();
  // Added by another admin meanwhile, with their fee: it stays, and the sheet says so.
  const otherFee = onlyNew && loaded ? await otherFees(ctx.eventId, wanted.filter((r) => statusOf.has(r.user_id) && !loaded.has(r.user_id))) : [];
  return { error: patchError, ...(patchError ? saved : {}), added, removed, ...(invitesFailed ? { invitesFailed } : {}), ...(otherFee.length > 0 ? { otherFee } : {}) };
}

/** The to-dos: renamed, removed and new ones (syncEventTasks). */
export async function saveTasksEdit(
  eventId: string,
  drafts: EventTaskDraft[],
  eventDate: string | null,
  originalIds: string[],
  title: string,
  openedAs?: EditedAs | null,
): Promise<EditSaveResult> {
  // Ids of new to-dos chosen now, so the queue keeps the ones a cut-off try sent.
  withTaskClientIds(drafts);
  const behind = await eventChangeWaiting(eventId, ['tasks']);
  const queue = () => queueEdit(eventId, {}, title, { tasks: { drafts, originalIds, eventDate } }, undefined, behind);
  if (offlineNow() || behind) return queue();
  // Queued, they are only a list nobody is told about: sent anyway.
  const off = await cancelledSince(eventId, openedAs);
  if (off) return { error: off };
  const { error } = await syncEventTasks(eventId, drafts, eventDate, originalIds);
  if (error && (isOfflineError(error) || isNoAnswer(error))) return queue();
  return { error };
}
