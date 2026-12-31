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
import { notifySetlistSaved } from '@/lib/services/setlistNotify';
import { diffSetlist } from '@/lib/setlistChanges';
import { keepSentRepertoire } from './repertoireSent';
import { sessionUserId } from '@/lib/sessionUser';
import { syncEventTasks, type EventTaskDraft } from '@/lib/services/eventTasks';
import { getEventMemberMoney, saveEventLineup, type LineupRow } from '@/lib/services/eventMemberMoney';
import { getEventPrivate } from '@/lib/services/eventPrivate';
import { sameFee, sendFeeSave, type FeeSave, type FeeSaveOutcome } from '@/lib/services/eventFees';
import { persistComposerStage, type ComposerStagePayload } from '@/lib/services/composerStage';
import { withDueDate } from '@/lib/todos';
import { sendQueuedInvite, type QueuedInvite } from './queuedInvite';
import { inviteRehearsalSubs } from '@/lib/services/rehearsalSubs';
import { openRehearsalTell, rehearsalWhen } from '@/lib/rehearsalTell';
import { sendQueuedRemoval, type QueuedRemoval } from './queuedRemoval';
import { t } from '@/lib/i18n';
import { showAppToast } from '@/lib/appToast';
import { placeOf } from '@/lib/bandTab';

export interface QueuedSetlist {
  bandId: string;
  name: string;
  /** `key`: the one it is played in here, null for the song's own; missing: its row's stays. */
  songs: { song_id: string; position: number; set_number: number; key?: string | null; set_name?: string | null; spare?: boolean | null }[];
  /** Editing: every song was removed from the gig's setlist. */
  cleared?: boolean;
  /** Editing: the setlist as the wizard loaded it (never overwrite a newer one). */
  loaded?: LoadedGigSetlist | null;
  /** The new setlist's row id, fixed when queued: a retry after a failed link finds it instead of making a second one (B9). */
  clientId?: string;
  /** Titles and artists by song id, for a form opened on the gig while it waits. Never sent. */
  names?: Record<string, { title: string; artist?: string }>;
  /** Changed while the gig waited: the songs it had before, each version (one may be on the server already). */
  earlier?: QueuedSetlist['songs'][];
  /** Saved from the gig's page, not with the gig's form: the lineup is told once it is there. */
  tell?: true;
}

export interface QueuedTasks { drafts: EventTaskDraft[]; originalIds: string[]; eventDate: string | null }

export interface QueuedEventExtras {
  setlist?: QueuedSetlist;
  tasks?: QueuedTasks;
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
  /** A rehearsal for a gig: the gig's subs ticked (291), asked once the rehearsal is on the server. */
  subs?: { bandId: string; gigId: string; ids: string[]; date?: string | null; time?: string | null };
  /** The notice to who it takes off, sent once it is saved. */
  removal?: QueuedRemoval;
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
 * `found`: told who is about to leave, before they do (waited for: what to tell them is kept first).
 */
export const takeOutRemoved = async (
  eventId: string,
  wanted: readonly string[],
  base?: readonly string[] | null,
  found?: (removed: string[], before: { user_id: string; status?: string | null }[]) => void | Promise<void>,
): Promise<{ before: { user_id: string; status?: string | null; role?: string | null }[]; removed: string[] }> => {
  const { data, error } = await supabase.from('event_members').select('user_id, status, role').eq('event_id', eventId);
  if (error) throw error;
  const before = (data || []) as { user_id: string; status?: string | null; role?: string | null }[];
  const { removed } = lineupDiff(before, wanted.map((user_id) => ({ user_id }) as LineupRow), base);
  if (removed.length > 0) {
    await found?.(removed, before);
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
  /** Still on the lineup, and their fee taken off the total already by an earlier save of the page: it goes back. */
  back?: string[];
  /** What of `extra` comes from who was added (lineupTotal). */
  extraOfLineup?: number;
}

/**
 * What of the total goes with the lineup (who is added or taken off), sent on its own when someone
 * else changed one of the fees typed over: the lineup is saved all the same, and the total with it.
 */
export function lineupTotal(total: TotalChange): TotalChange | null {
  const base = new Set(total.base);
  const kept = new Set(total.lineup.map((r) => r.user_id));
  const part: TotalChange = {
    extra: total.extraOfLineup ?? 0,
    lineup: total.lineup.filter((r) => !base.has(r.user_id)),
    base: total.base.filter((id) => !kept.has(id)),
    ...(total.back?.length ? { back: total.back } : {}),
  };
  return part.extra || part.lineup.length > 0 || part.base.length > 0 || part.back ? part : null;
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
  { lineup, base, back }: { lineup: readonly LineupRow[]; base: readonly string[]; back?: readonly string[] },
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
    for (const id of back ?? []) delta += feeOf.get(id) ?? 0;
  }
  const next = Math.max(0, Math.round((current + delta) * 100) / 100);
  // Kept also when the total stays the same (a swap of two equal fees): a second
  // try, with the lineup already changed, would count one of them again (1450 for 1200).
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

/** The fees of the Edit page, as they are sent: its own, and with a copy the total's change. */
export interface PageMoney {
  fees: Record<string, unknown>;
  save: FeeSave;
  total?: TotalChange;
  /** With a copy: the lineup's part of the total, a save of its own (lineupTotal). */
  lineupOnly?: { save: FeeSave; total: TotalChange; saved?: boolean };
}

/**
 * Sends them. Refused because someone else changed one: on a copy, the total still moves by who is
 * added or taken off (`lineupMoved`). `keep`: the totals were worked out, before they are written.
 */
export async function sendPageMoney(eventId: string, money: PageMoney, keep: () => Promise<void> = async () => {}): Promise<FeeSaveOutcome & { lineupMoved?: boolean }> {
  const part = money.lineupOnly;
  // Tried already: the fees were refused then, and it may have been saved with its answer lost.
  const refused = part?.total.to !== undefined;
  if (money.total && !refused) {
    // Worked out before anyone is taken off: their fee on the server is what comes off.
    Object.assign(money, await settleTotal(eventId, money.fees, money.save, money.total));
    await keep();
  }
  const out: FeeSaveOutcome = refused ? { kind: 'stale' } : await sendFeeSave(eventId, money.save, money.fees);
  if (out.kind !== 'stale' || !part) return out;
  // Twice at most: the total may change between reading and writing it.
  for (let i = 0; i < 2; i++) {
    const settled = await settleTotal(eventId, {}, part.save, part.total);
    await keep();
    const moved = await sendFeeSave(eventId, settled.save, settled.fees);
    if (moved.kind === 'saved') {
      part.saved = true;
      return { kind: 'stale', lineupMoved: true };
    }
    if (moved.kind !== 'stale') return moved;
  }
  return out;
}

/** Who, of those added here with a fee, another admin had added meanwhile with another one: theirs stays, and it is said. */
export async function otherFees(eventId: string, added: readonly LineupRow[]): Promise<string[]> {
  const typed = added.filter((r) => Number(r.fee) > 0);
  if (typed.length === 0) return [];
  const { data, error } = await getEventMemberMoney([eventId]);
  if (error) return [];
  const feeOf = new Map(data.map((m) => [m.user_id, Number(m.fee) || 0]));
  return typed.filter((r) => feeOf.has(r.user_id) && !sameFee(feeOf.get(r.user_id), Number(r.fee))).map((r) => r.user_id);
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
    const { error: insErr } = await supabase.from('setlist_songs').insert(setlist.songs.map(({ key, set_name, spare, ...s }) => ({ ...s, ...(key ? { key } : {}), ...(set_name ? { set_name } : {}), ...(spare ? { spare } : {}), setlist_id: id })));
    if (insErr) throw insErr;
  }
  return true;
};

/** A queued row as it is saved: without its place in the list. */
const sent = ({ position: _position, key, ...s }: QueuedSetlist['songs'][number]) => ({ ...s, ...(key !== undefined ? { key } : {}) });

/** Its own setlist, put there by an earlier try: written over whichever version of it is there (final audit H4), every key said again. */
const saveOverOwn = async (id: string, songs: { song_id: string; set_number: number; key?: string | null; set_name?: string | null; spare?: boolean | null }[], versions: QueuedSetlist['songs'][]) => {
  for (let i = versions.length - 1; i >= 0; i--) {
    try {
      return await saveExistingGigSetlist(id, songs, { id, songs: versions[i].map(({ key: _key, ...s }) => s) });
    } catch (err) {
      if (i === 0 || !(err instanceof SetlistConflictError)) throw err;
    }
  }
};

/** A gig's first setlist, saved from its page: its lineup hears of it, as when it is saved with a signal. */
const tellSetlist = (eventId: string, setlistId: string, { tell, songs }: QueuedSetlist): void => {
  if (tell) void notifySetlistSaved({ setlistId, eventId, change: diffSetlist([], songs.map((s) => ({ songId: s.song_id, setNumber: s.set_number }))) });
};

const keepInRepertoire = (setlistId: string, { bandId, name, songs, loaded }: QueuedSetlist): Promise<void> =>
  keepSentRepertoire(loaded?.id ? 'save_setlist' : 'create_setlist', { setlistId, bandId, name, songs, keepName: !!loaded?.id }).catch(() => undefined);

const saveSetlist = async (eventId: string, setlist: QueuedSetlist, owner?: string | null): Promise<void> => {
  const { data: ev, error: readErr } = await supabase.from('events').select('setlist_id').eq('id', eventId).maybeSingle();
  if (readErr) throw readErr;
  const existingId = (ev as { setlist_id?: string | null } | null)?.setlist_id;
  const songs = setlist.songs.map(sent);
  const refuse = async (): Promise<void> => {
    const me = owner ?? (await sessionUserId());
    const kept = !!me && keepRefused(me, { kind: 'gigSetlist', eventId, setlistId: (setlist.loaded?.id ?? target)!, songs, reason: 'changed' });
    if (!kept) {
      if (me && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(LIVE_REFUSED_EVENT, { detail: { userId: me, kind: 'gigSetlist', full: true } }));
      }
      throw new RefusedListFullError('The refused list is full.');
    }
  };
  // Taken off the gig meanwhile (2.0 "Remove setlist"): it is never put back with nobody asking. The edit goes
  // to that setlist in Setlists; one deleted since keeps the edit in the refused list.
  let target = existingId;
  if (!existingId && setlist.loaded?.id) {
    if (!setlist.songs.length) return;
    const { data: row, error: rowErr } = await supabase.from('setlists').select('id').eq('id', setlist.loaded.id).maybeSingle();
    if (rowErr) throw rowErr;
    if (!row) return refuse();
    target = setlist.loaded.id;
  }
  if (target) {
    if (setlist.songs.length === 0 && !setlist.cleared) return;
    // A queued create retried after an earlier try made and linked its own
    // setlist (the answer was lost): done, nothing to refuse (urgent 233
    // review, item 7). The link comes only once its songs are in (B9). The same for a gig opened with
    // no setlist (final audit M2: it was refused as someone else's).
    const own = !setlist.loaded?.id && !!setlist.clientId && target === setlist.clientId;
    if (own && !setlist.earlier) return tellSetlist(eventId, target, setlist);
    // Songs and count in one transaction (188); the setlist keeps its name.
    try {
      await (own ? saveOverOwn(target, songs, setlist.earlier!) : saveExistingGigSetlist(target, songs, setlist.loaded));
    } catch (err) {
      // Someone else's setlist meanwhile: not written over it, and never
      // thrown away: kept in the refused list (Settings › Offline & live)
      // of the account that made the change (the queue's owner, not whoever
      // is signed in now), and the app says so (LIVE_REFUSED_EVENT). No room
      // there: it stays queued and the app asks to review the list.
      if (err instanceof SetlistConflictError) {
        await refuse();
        // Kept in the refused list: this step is done (A15: it counted as
        // failed, so the copy was filed again on every pass and the gig's
        // later edits waited behind it).
        return;
      }
      throw err;
    }
    if (own) tellSetlist(eventId, target, setlist);
    await keepInRepertoire(target, setlist);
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
  if (madeBefore && setlist.earlier) {
    await saveOverOwn(setlistId, setlist.songs.map(sent), setlist.earlier);
  }
  const { error: linkErr } = await supabase.from('events').update({ setlist_id: setlistId }).eq('id', eventId);
  if (linkErr) throw linkErr;
  tellSetlist(eventId, setlistId, setlist);
  await keepInRepertoire(setlistId, setlist);
};

const saveLineup = async (eventId: string, { lineup = [], lineupBase: base, lineupOnlyNew: onlyNew, lineupSheet: sheet }: QueuedEventExtras, owner?: string | null): Promise<void> => {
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
  if (!onlyNew || !base) return;
  // Added by another admin meanwhile, with their fee: the one typed here goes to "Not saved".
  const theirs = await otherFees(eventId, diff.rows.filter((r) => roleOf.has(r.user_id) && !base.includes(r.user_id)));
  const me = theirs.length > 0 ? owner ?? (await sessionUserId()) : null;
  if (!me) return;
  const typed = lineup.filter((r) => theirs.includes(r.user_id));
  const nameOf = (id: string) => sheet?.names?.find((n) => n.user_id === id)?.name || t('Unknown musician');
  const title = sheet?.title || t('A gig or rehearsal');
  const kept = keepRefused(me, {
    kind: 'eventChange',
    action: 'update',
    eventId,
    title,
    fields: typed.map((r) => t('{field}: {value}', {
      field: nameOf(r.user_id),
      value: `${sheet?.symbol ?? ''}${Number(r.fee) || 0}`,
    })),
    // Once, however often this lineup is sent.
    feeRequest: `lineup:${eventId}:${typed.map((r) => `${r.user_id}=${r.fee}`).join(',')}`,
  }, 'refused', 'changed');
  showAppToast(kept
    ? t('Someone else changed the fees of {title} meanwhile, so yours weren’t saved. They’re kept in {place}.', { title, place: placeOf('offline', t) })
    : t('Saved. Someone else added {names} meanwhile with another fee: theirs stays.', { names: theirs.map(nameOf).join(', ') }), 'error');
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
  if (extras.lineup) await step('lineup', () => saveLineup(eventId, extras, owner));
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
        if (error) throw error;
      });
    }
    if (payload.createRider) {
      await step('rider', async () => {
        if (await hasRider(eventId)) return;
        const error = await persistComposerStage(eventId, bandId, { stage: null, createRider: true }, gig);
        if (error) throw error;
      });
    }
  }
  if (extras.subs) {
    const { bandId, gigId, ids, date, time } = extras.subs;
    // The server asks each sub once, so a try again never asks twice.
    await step('subs', async () => {
      const { data, error } = await inviteRehearsalSubs(eventId, ids);
      if (error) throw error;
      const byLink = data.filter((i) => i.channel === 'link');
      if (byLink.length > 0) void openRehearsalTell({ what: 'invite', bandId, gigId, whenLabel: rehearsalWhen(date, time), subs: byLink });
    });
  }
  // Last: only once the lineup is saved.
  if (extras.invite) {
    if (failed.includes('lineup')) failed.push('invite');
    else await step('invite', () => sendQueuedInvite(eventId, extras.invite!));
  }
  if (extras.removal) {
    if (failed.includes('lineup')) failed.push('removal');
    else await step('removal', () => sendQueuedRemoval(eventId, extras.removal!));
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
  if (failed.includes('subs') && extras.subs) left.subs = extras.subs;
  if (failed.includes('removal') && extras.removal) left.removal = extras.removal;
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

/**
 * To-dos edited on a gig still waiting (final audit H4: the edit's list replaced the one the gig was
 * made with). `later.originalIds` are the ones its form showed, by the id they were given here: only
 * those can be changed or taken out by it, the others stay. Each day is the date its own form showed:
 * the gig moved by a later edit doesn't count it again.
 */
const mergeTasks = (firstAsMade: QueuedTasks, laterAsMade: QueuedTasks): QueuedTasks => {
  const [first, later] = [firstAsMade, laterAsMade].map((x) => ({ ...x, drafts: x.drafts.map((d) => withDueDate(d, x.eventDate)) }));
  const shown = new Set(later.originalIds);
  const waiting = new Map(first.drafts.map((d) => [d.clientId ?? '', d]));
  const edited = later.drafts.map((d) => {
    const was = d.id ? waiting.get(d.id) : undefined;
    if (!was) return d;
    const { id, ...given } = d;
    // What the form does not know (undefined, its notes: null) stays as it was.
    const now = { ...was, ...Object.fromEntries(Object.entries(given).filter(([k, v]) => v !== undefined && !(k === 'notes' && v === null))), clientId: id } as EventTaskDraft;
    const said = (x: EventTaskDraft) => ({ title: x.title.trim(), people: [...(x.assigneeIds ?? (x.assignedTo ? [x.assignedTo] : []))].sort().join(), required: !!x.required, notes: x.notes?.trim() || '', due: `${x.dueOffset ?? ''} ${x.dueDate ?? ''}`, done: !!x.done });
    const [before, after] = [said(was), said(now)];
    const edited = (Object.keys(after) as (keyof typeof after)[]).filter((k) => was.edited?.includes(k) || before[k] !== after[k]);
    return edited.length ? { ...now, edited } : now;
  });
  const again = new Set(edited.map((d) => d.clientId));
  // One changed on its own stays in its place in the list.
  const alone = later.originalIds.length === 0;
  const inPlace = first.drafts.flatMap((d) => (!d.clientId ? [d] : again.has(d.clientId) ? (alone ? edited.filter((x) => x.clientId === d.clientId) : []) : shown.has(d.clientId) ? [] : [d]));
  const drafts = [...inPlace, ...edited.filter((d) => !inPlace.includes(d))];
  const kept = new Set(drafts.map((d) => d.clientId));
  return {
    drafts,
    // Taken out: deleted, if an earlier try had saved them.
    originalIds: [...new Set([...first.originalIds, ...later.originalIds])].filter((id) => !kept.has(id)),
    eventDate: later.eventDate ?? first.eventDate,
  };
};

/** The songs, the same way: a form that showed the waiting ones has them all, one that did not only adds. */
const mergeSetlist = (first: QueuedSetlist, later: QueuedSetlist): QueuedSetlist => {
  const shown = !!later.cleared || (later.loaded?.songs.length ?? 0) > 0;
  const has = new Set(first.songs.map((s) => s.song_id));
  const songs = shown ? later.songs : [...first.songs, ...later.songs.filter((s) => !has.has(s.song_id))];
  return {
    ...first,
    songs: songs.map((s, position) => ({ ...s, position })),
    ...(songs.length === 0 ? { cleared: true } : {}),
    ...(first.names || later.names ? { names: { ...first.names, ...later.names } } : {}),
    earlier: [...(first.earlier ?? []), first.songs],
  };
};

/** An update queued for a not-yet-synced create: its extras go into the create's. */
export const mergeExtras = (
  create: QueuedEventExtras | null,
  update: QueuedEventExtras | null,
): QueuedEventExtras | undefined => {
  if (!create && !update) return undefined;
  const { lineup: _lineup, lineupBase: _base, lineupOnlyNew: _new, lineupSheet: _sheet, invite: later, removal: _untold, ...rest } = update || {};
  // A create's invite (no ids) is everyone on the lineup, the edited one too.
  // Two edits: the people each added.
  const first = create?.invite;
  const invite = !first ? later : !later || !first.ids ? first : { ...later, ids: [...new Set([...first.ids, ...(later.ids ?? [])])] };
  const tasks = create?.tasks && rest.tasks ? { tasks: mergeTasks(create.tasks, rest.tasks) } : {};
  const setlist = create?.setlist && rest.setlist ? { setlist: mergeSetlist(create.setlist, rest.setlist) } : {};
  return { ...(create || {}), ...rest, ...tasks, ...setlist, ...(invite ? { invite } : {}) };
};
