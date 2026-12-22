/**
 * What the gig / rehearsal wizard saves besides the event row: its setlist,
 * to-dos, lineup changes and (iPad composer) rider & stage. Saved offline,
 * they travel with the queued create_event / update_event and are replayed
 * once the event itself is on the server (see syncQueue executeMutation).
 *
 * Replay is best effort after the event is saved: a failure is logged and
 * returned, but never makes the queue send the event again (that would
 * duplicate to-dos or a rider).
 */
import { supabase } from '@/lib/supabase';
import type { StageUnits } from '../stageUnits';
import { createSetlist } from '@/lib/services/songs';
import { saveExistingGigSetlist, SetlistConflictError, type LoadedGigSetlist } from '@/lib/services/gigSetlistSave';
import { keepRefused, LIVE_REFUSED_EVENT } from '@/lib/liveOutbox';
import { sessionUserId } from '@/lib/sessionUser';
import { syncEventTasks, type EventTaskDraft } from '@/lib/services/eventTasks';
import { getEventMemberMoney, saveEventLineup, type LineupRow } from '@/lib/services/eventMemberMoney';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import type { FeeSave } from '@/lib/services/eventFees';
import { persistComposerStage, type ComposerStagePayload } from '@/lib/services/composerStage';
import { sendQueuedInvite, type QueuedInvite } from './queuedInvite';

export interface QueuedSetlist {
  bandId: string;
  name: string;
  songs: { song_id: string; position: number; set_number: number }[];
  /** Editing: every song was removed from the gig's setlist. */
  cleared?: boolean;
  /** Editing: the setlist as the wizard loaded it (never overwrite a newer one). */
  loaded?: LoadedGigSetlist | null;
  /** The new setlist's row id, fixed when queued: a retry after a failed link finds it instead of making a second one (B9). */
  clientId?: string;
}

export interface QueuedEventExtras {
  setlist?: QueuedSetlist;
  tasks?: { drafts: EventTaskDraft[]; originalIds: string[]; eventDate: string | null };
  /** Edit only: the lineup the admin set (a create carries it in memberIds). */
  lineup?: LineupRow[];
  /**
   * The lineup (user ids) as the editor loaded it. The replay applies only
   * the change made from it (Codex review 12-13 A3): it removes only people
   * taken off that list, and adds only people not on it. Someone another
   * admin added meanwhile stays; someone another admin removed is not put
   * back. Missing (changes queued by an older build): the whole list, as before.
   */
  lineupBase?: string[];
  /**
   * The fees of who was on the lineup already went on their own, checked (282's feeSave): only who
   * was added or taken off is written here, so a fee someone else changed since is not put back.
   */
  lineupOnlyNew?: boolean;
  /** With lineupOnlyNew, for "Not saved" if it is refused: the gig, the currency's symbol and who was on the lineup as it was set. */
  lineupSheet?: { title?: string; symbol?: string; names?: { user_id: string; name: string }[] };
  /** iPad composer: stage and rider document. */
  stage?: { bandId: string; payload: ComposerStagePayload; gig: { title: string; date?: string; venue?: string; stageUnits?: StageUnits } };
  /** The lineup's invites, sent once it is saved. */
  invite?: QueuedInvite;
}

/** The extras in a queued payload, or null when there are none. */
export const extrasOf = (payload: any): QueuedEventExtras | null => {
  const extras = payload?.extras;
  return extras && typeof extras === 'object' && Object.keys(extras).length > 0 ? (extras as QueuedEventExtras) : null;
};

/**
 * Lineup edit as a diff, like the online save: keep everyone's RSVP, remove
 * only who was taken out, add the new ones with the status queued for them.
 * With `base` (the lineup the editor loaded), only the change made from it:
 * people on the server but not in `base` (added meanwhile by someone else)
 * are never removed, and people in `base` no longer on the server (removed
 * meanwhile by someone else) are not put back.
 */
export const lineupDiff = (
  existing: { user_id: string; status?: string | null }[],
  wanted: LineupRow[],
  base?: readonly string[] | null,
): { removed: string[]; rows: LineupRow[] } => {
  const statusOf = new Map(existing.map((r) => [r.user_id, r.status]));
  const wantedIds = new Set(wanted.map((r) => r.user_id));
  const loaded = base ? new Set(base) : null;
  return {
    removed: existing.map((r) => r.user_id).filter((id) => !wantedIds.has(id) && (!loaded || loaded.has(id))),
    rows: wanted
      .filter((r) => !loaded || statusOf.has(r.user_id) || !loaded.has(r.user_id))
      .map((r) => ({ ...r, status: statusOf.get(r.user_id) || r.status || 'pending' })),
  };
};

/**
 * Who was taken off the lineup leaves before the event's new date or time is saved (final audit
 * #14): a new date asks the lineup again (258's trigger), and someone removed in the same edit got
 * a new invitation, then the removal notice. Only who is no longer `wanted` (with `base`, only who
 * was taken off that list: lineupDiff). Returns the lineup as it was and who left. Throws when it
 * can't be read or changed: the lineup step after the update tries again, as before.
 */
export const takeOutRemoved = async (
  eventId: string,
  wanted: readonly string[],
  base?: readonly string[] | null,
): Promise<{ before: { user_id: string; status?: string | null }[]; removed: string[] }> => {
  const { data, error } = await supabase.from('event_members').select('user_id, status').eq('event_id', eventId);
  if (error) throw error;
  const before = (data || []) as { user_id: string; status?: string | null }[];
  const { removed } = lineupDiff(before, wanted.map((user_id) => ({ user_id }) as LineupRow), base);
  if (removed.length > 0) {
    const { error: delErr } = await supabase.from('event_members').delete().eq('event_id', eventId).in('user_id', removed);
    if (delErr) throw delErr;
  }
  return { before, removed };
};

/**
 * The gig's total after a change made on a copy of its lineup: queued with the
 * edit as a difference, worked out from the server's rows when it is sent.
 */
export interface QueuedFeeChange {
  /** The change to the extra band fee. */
  extra: number;
  /** Set once worked out: a second try never moves the total twice. */
  from?: number;
  to?: number;
}

/** The same with what was changed on the copy (feeAfterChange's `lineup` and `base`): it goes with the fees (282). */
export interface TotalChange extends QueuedFeeChange {
  lineup: LineupRow[];
  base: string[];
}

/**
 * What the gig's total becomes (undefined: nothing to write). To be called
 * before anyone is taken off: their fee on the server is what comes off.
 * `lineup` and `base` are the queued ones (LineupChanges): a row in `base` was
 * already on the lineup, the others are new; who is only in `base` leaves.
 * Records `from` and `to` on `change`. Throws when it can't be read.
 */
export const feeAfterChange = async (
  eventId: string,
  { lineup, base }: { lineup: readonly LineupRow[]; base: readonly string[] },
  change: QueuedFeeChange,
): Promise<number | undefined> => {
  const price = await getEventPrivate([eventId]);
  if (price.error) throw price.error;
  const row = price.data.find((r) => r.event_id === eventId);
  if (!row) return undefined;
  const current = Number(row.private.fee) || 0;
  let delta: number;
  if (change.to !== undefined) {
    if (current === change.to) return undefined;
    delta = change.to - (change.from ?? 0);
  } else {
    const money = await getEventMemberMoney([eventId]);
    if (money.error) throw money.error;
    const feeOf = new Map(money.data.map((m) => [m.user_id, Number(m.fee) || 0]));
    const loaded = new Set(base);
    const staying = new Set(lineup.map((r) => r.user_id));
    delta = change.extra;
    for (const r of lineup) {
      // Changed here, removed meanwhile: not put back, so not counted.
      if (loaded.has(r.user_id) && !feeOf.has(r.user_id)) continue;
      // Added here and by another admin meanwhile: they stay as they are, with their fee.
      if (!loaded.has(r.user_id) && feeOf.has(r.user_id)) continue;
      delta += (Number(r.fee) || 0) - (feeOf.get(r.user_id) ?? 0);
    }
    for (const id of base) if (!staying.has(id)) delta -= feeOf.get(id) ?? 0;
  }
  const next = Math.max(0, Math.round((current + delta) * 100) / 100);
  // Kept also when it stays the same: a second try, with someone off already, must not move it.
  change.from = current;
  change.to = next;
  return next === current ? undefined : next;
};

/** The fees of a save made on a copy, with the gig's fee worked out from the server's now. Throws when it can't be read. */
export async function settleTotal(
  eventId: string,
  fees: Record<string, unknown>,
  save: FeeSave,
  total: TotalChange,
): Promise<{ fees: Record<string, unknown>; save: FeeSave }> {
  const fee = await feeAfterChange(eventId, total, total);
  const { fee: _shown, ...rest } = fees;
  const { expectedFee: _opened, ...others } = save;
  return fee === undefined ? { fees: rest, save: others } : { fees: { ...rest, fee }, save: { ...others, expectedFee: total.from } };
}

/**
 * replayEventExtras' answer when a refused setlist found no room in the
 * refused list (full, or no account to file it under): it is not dropped.
 * The queue keeps it (only the setlist) and tries again later.
 */
export const SETLIST_WAITING = 'setlist-waiting';

class RefusedListFullError extends Error {
  code = 'BW_REFUSED_FULL';
}

/** The setlist an earlier try made (B9): true when it exists, its songs put in if that try lost them. */
const completeEarlierSetlist = async (setlist: QueuedSetlist): Promise<boolean> => {
  const id = setlist.clientId!;
  const { data: row, error: rowErr } = await supabase.from('setlists').select('id').eq('id', id).maybeSingle();
  if (rowErr) throw rowErr;
  if (!row) return false;
  const { data: songs, error: songsErr } = await supabase.from('setlist_songs').select('song_id').eq('setlist_id', id).limit(1);
  if (songsErr) throw songsErr;
  if ((songs || []).length === 0) {
    const { error: insErr } = await supabase.from('setlist_songs').insert(setlist.songs.map((s) => ({ ...s, setlist_id: id })));
    if (insErr) throw insErr;
  }
  return true;
};

const saveSetlist = async (eventId: string, setlist: QueuedSetlist, owner?: string | null): Promise<void> => {
  const { data: ev, error: readErr } = await supabase.from('events').select('setlist_id').eq('id', eventId).maybeSingle();
  if (readErr) throw readErr;
  const existingId = (ev as { setlist_id?: string | null } | null)?.setlist_id;
  if (existingId) {
    if (setlist.songs.length === 0 && !setlist.cleared) return;
    // A queued create retried after an earlier try made and linked its own
    // setlist (the answer was lost): done, nothing to refuse (urgent 233
    // review, item 7). The link comes only once its songs are in (B9).
    if (!setlist.loaded && setlist.clientId && existingId === setlist.clientId) return;
    // Songs and count in one transaction (188); the setlist keeps its name.
    const songs = setlist.songs.map(({ song_id, set_number }) => ({ song_id, set_number }));
    try {
      await saveExistingGigSetlist(existingId, songs, setlist.loaded);
    } catch (err) {
      // Someone else's setlist meanwhile: not written over it, and never
      // thrown away: kept in the refused list (Settings › Offline & live)
      // of the account that made the change (the queue's owner, not whoever
      // is signed in now), and the app says so (LIVE_REFUSED_EVENT). No room
      // there: it stays queued and the app asks to review the list.
      if (err instanceof SetlistConflictError) {
        const me = owner ?? (await sessionUserId());
        const kept = !!me && keepRefused(me, { kind: 'gigSetlist', eventId, setlistId: setlist.loaded?.id ?? existingId ?? undefined, songs, reason: 'changed' });
        if (!kept) {
          if (me && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(LIVE_REFUSED_EVENT, { detail: { userId: me, kind: 'gigSetlist', full: true } }));
          }
          throw new RefusedListFullError('The refused list is full.');
        }
        // Kept in the refused list: this step is done (A15: it counted as
        // failed, so the copy was filed again on every pass and the gig's
        // later edits waited behind it).
        return;
      }
      throw err;
    }
    return;
  }
  if (setlist.songs.length === 0) return;
  const { data: sl, error } = await createSetlist(
    { ...(setlist.clientId ? { id: setlist.clientId } : {}), band_id: setlist.bandId, name: setlist.name, song_count: setlist.songs.length },
    setlist.songs,
  );
  // Made by an earlier try whose link failed (B9): link that one, once it
  // is really there with its songs (a duplicate song position is a 23505
  // too, and an earlier try may have left it empty).
  const madeBefore = !!setlist.clientId && (error as { code?: string } | null)?.code === '23505'
    && (await completeEarlierSetlist(setlist));
  if (error && !madeBefore) throw error;
  const setlistId = madeBefore ? setlist.clientId : sl?.id;
  if (!setlistId) return;
  const { error: linkErr } = await supabase.from('events').update({ setlist_id: setlistId }).eq('id', eventId);
  if (linkErr) throw linkErr;
};

const saveLineup = async (eventId: string, lineup: LineupRow[], base?: string[], onlyNew?: boolean): Promise<void> => {
  const { data: existing, error: readErr } = await supabase
    .from('event_members')
    .select('user_id, status, role')
    .eq('event_id', eventId);
  if (readErr) throw readErr;
  const current = (existing || []) as { user_id: string; status?: string | null; role?: string | null }[];
  const roleOf = new Map(current.map((r) => [r.user_id, r.role ?? null]));
  const diff = lineupDiff(current, lineup, base);
  const removed = diff.removed;
  // No role queued (the fee sheet sends none): the one on the lineup stays,
  // as the online save does (A3: every offline fee edit cleared the roles).
  const rows = diff.rows
    .filter((r) => !onlyNew || !roleOf.has(r.user_id))
    .map((r) => (r.role === undefined ? { ...r, role: roleOf.get(r.user_id) ?? null } : r));
  if (removed.length > 0) {
    const { error } = await supabase.from('event_members').delete().eq('event_id', eventId).in('user_id', removed);
    if (error) throw error;
  }
  const { error } = await saveEventLineup(eventId, rows);
  if (error) throw error;
};

/**
 * What failed in a replay, by step name ('lineup', 'setlist', 'tasks',
 * 'stage', 'rider'), with the first error (non-enumerable, so the list still
 * compares as a plain array) for telling a lost connection from a rejection.
 */
export type ExtrasFailures = string[] & { readonly error?: unknown };

/** Is there a rider for this gig already (a replay whose answer got lost)? */
const hasRider = async (eventId: string): Promise<boolean> => {
  const { data, error } = await supabase.from('contracts').select('id').eq('event_id', eventId).eq('type', 'rider').limit(1);
  if (error) throw error;
  return Array.isArray(data) && data.length > 0;
};

/**
 * Saves the extras for `eventId`. Returns what failed (empty when all saved).
 * Every step can run again: the queue keeps the failed ones (remainingExtras)
 * and retries only those (audit 05 #6).
 * `owner`: the account whose queue this is (a refused setlist is filed under
 * it). The answer holds SETLIST_WAITING when the setlist must stay queued
 * (#292): remainingExtras keeps the setlist for it, like a 'setlist' failure.
 */
export async function replayEventExtras(eventId: string, extras: QueuedEventExtras, owner?: string | null): Promise<ExtrasFailures> {
  const failed: string[] = [];
  let firstError: unknown;
  const step = async (name: string, run: () => Promise<void>) => {
    try {
      await run();
    } catch (err) {
      console.warn(`[syncQueue] ${name} not saved for ${eventId}:`, err);
      failed.push(err instanceof RefusedListFullError ? SETLIST_WAITING : name);
      if (firstError === undefined) firstError = err;
    }
  };
  if (extras.lineup) await step('lineup', () => saveLineup(eventId, extras.lineup!, extras.lineupBase, extras.lineupOnlyNew));
  if (extras.setlist) await step('setlist', () => saveSetlist(eventId, extras.setlist!, owner));
  if (extras.tasks && (extras.tasks.drafts.length > 0 || extras.tasks.originalIds.length > 0)) {
    await step('tasks', async () => {
      const { error } = await syncEventTasks(eventId, extras.tasks!.drafts, extras.tasks!.eventDate, extras.tasks!.originalIds);
      if (error) throw error;
    });
  }
  if (extras.stage) {
    const { bandId, payload, gig } = extras.stage;
    // Stage and rider apart, so a retry of one never adds a second rider.
    if (payload.stage) {
      await step('stage', async () => {
        const error = await persistComposerStage(eventId, bandId, { stage: payload.stage, createRider: false }, gig);
        if (error) throw new Error(error);
      });
    }
    if (payload.createRider) {
      await step('rider', async () => {
        if (await hasRider(eventId)) return;
        const error = await persistComposerStage(eventId, bandId, { stage: null, createRider: true }, gig);
        if (error) throw new Error(error);
      });
    }
  }
  // Last: only once the lineup is saved.
  if (extras.invite) {
    if (failed.includes('lineup')) failed.push('invite');
    else await step('invite', () => sendQueuedInvite(eventId, extras.invite!));
  }
  return Object.defineProperty(failed, 'error', { value: firstError, enumerable: false }) as ExtrasFailures;
}

/** The part of `extras` still to save after the steps in `failed` failed, or null when nothing is left. */
export const remainingExtras = (extras: QueuedEventExtras, failed: readonly string[]): QueuedEventExtras | null => {
  if (failed.length === 0) return null;
  const left: QueuedEventExtras = {};
  if (failed.includes('lineup') && extras.lineup) {
    left.lineup = extras.lineup;
    if (extras.lineupBase) left.lineupBase = extras.lineupBase;
    if (extras.lineupOnlyNew) left.lineupOnlyNew = true;
    if (extras.lineupSheet) left.lineupSheet = extras.lineupSheet;
  }
  // SETLIST_WAITING (#292): no room in the refused list, the setlist stays queued too.
  if ((failed.includes('setlist') || failed.includes(SETLIST_WAITING)) && extras.setlist) left.setlist = extras.setlist;
  if (failed.includes('tasks') && extras.tasks) left.tasks = extras.tasks;
  if (failed.includes('invite') && extras.invite) left.invite = extras.invite;
  if (extras.stage && (failed.includes('stage') || failed.includes('rider'))) {
    left.stage = {
      ...extras.stage,
      payload: {
        stage: failed.includes('stage') ? extras.stage.payload.stage : null,
        createRider: failed.includes('rider') && extras.stage.payload.createRider,
      },
    };
  }
  return Object.keys(left).length > 0 ? left : null;
};

/** An update queued for a not-yet-synced create: its extras replace the create's. */
export const mergeExtras = (
  create: QueuedEventExtras | null,
  update: QueuedEventExtras | null,
): QueuedEventExtras | undefined => {
  if (!create && !update) return undefined;
  const { lineup: _lineup, lineupBase: _base, lineupOnlyNew: _new, lineupSheet: _sheet, invite: later, ...rest } = update || {};
  // A create's invite (no ids) is everyone on the lineup, the edited one too.
  // Two edits: the people each added.
  const first = create?.invite;
  const invite = !first ? later : !later || !first.ids ? first : { ...later, ids: [...new Set([...first.ids, ...(later.ids ?? [])])] };
  return { ...(create || {}), ...rest, ...(invite ? { invite } : {}) };
};
