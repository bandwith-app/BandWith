/**
 * Case 317: adding a song, creating a setlist or saving one with no signal,
 * or a weak one. Each gets its id on the phone, at the tap; with no signal,
 * a network error, or no answer within 4 seconds it is kept in the offline
 * queue (syncQueue.ts) and sent when the signal is back. Sent twice (a reply
 * lost), it meets its own id: still one song, one setlist.
 *
 * The screens read what waits with pendingRepertoire / usePendingRepertoire:
 * the rows show "Waiting to send", and "Not saved" once the server refused one
 * (it is then in the not-saved list, Settings › Offline & live).
 */
import { inPlay } from '@/lib/setMarks';
import { getIsNetworkOnline } from './networkState';
import { t } from '@/lib/i18n';
import { UserError } from '@/lib/userError';
import { useEffect, useState } from 'react';
import {
  changeQueuedMutation,
  enqueueMutation,
  generateClientId,
  getPendingMutations,
  isTransientSyncError,
  removeQueuedMutations,
  subscribeToSyncQueue,
  type OfflineMutation,
} from './syncQueue';
import { isNoAnswer, isOfflineError } from './networkErrors';
import { diffSetlist, hasSetlistChange } from '@/lib/setlistChanges';
import { newsBefore } from '@/lib/tellBand';
import { beforeCutoff, SEND_CUTOFF_MS } from './cutoff';
import { requestSync } from './syncNow';
import { readRepertoire, rowsInOrder, type KeptSetlist } from './repertoire';
import { createSetlist, createSong, replaceSetlistSongs, type SavedSetlistRow, type Setlist, type SetlistState, type Song } from '@/lib/services/songs';
import { overMine } from '@/lib/setlistOver';
import { LIVE_REFUSED_EVENT, readRefusedLiveOps, type RefusedRepertoireChange } from '@/lib/liveOutbox';
import { songIdentity } from '@/lib/songPayload';
import { carryLineTiming } from '@/lib/lineTimingCarry';
import { lrcPlacedAgain, type ClockRow } from '@/lib/lrc';
import type { QueuedSetlist, QueuedSetlistSong, QueuedSong } from './repertoireReplay';
import { keepSentRepertoire } from './repertoireSent';

import { MINE_KEPT, touchedFields, withSongEdit, type QueuedSongEdit } from './songEditReplay';
import { DRAFT_FIELDS, draftAsStored, draftOf, sameField, type SongDraft } from '@/lib/songDraft';

export type { QueuedSetlistSong } from './repertoireReplay';
export { beforeCutoff, SEND_CUTOFF_MS } from './cutoff';

const offlineNow = () => !getIsNetworkOnline();
/** No answer, a network error, or the server out of reach: kept on the phone, not an error. */
const keepable = (err: unknown) => isOfflineError(err) || isNoAnswer(err) || isTransientSyncError(err);

const stamp = () => new Date().toISOString();
const asSong = (row: QueuedSong['row']): Song => ({ created_at: stamp(), updated_at: stamp(), ...row }) as unknown as Song;

export interface SongSent {
  /** Saved on the server now. */
  song?: Song;
  /** Kept on the phone, to be sent: as the list shows it. */
  queued?: Song;
  /** Kept because the server didn't answer in time (a weak signal). */
  timedOut?: boolean;
  error?: Error;
}

const enqueueOpts = (owner: string | null | undefined) => (owner !== undefined ? { owner } : {});

/**
 * A new song: sent now, or kept on the phone (no signal, a network error, no
 * answer by `cutoffAt`). The server tells the band as it lands there (337).
 */
export async function createSongOrQueue(
  row: Partial<Song> & { title: string },
  opts: { bandId: string; owner?: string | null; suggested?: boolean; cutoffAt?: number },
): Promise<SongSent> {
  const id = typeof row.id === 'string' && row.id ? row.id : generateClientId();
  const full = { ...row, id } as QueuedSong['row'];
  const payload: QueuedSong = {
    clientId: id,
    bandId: opts.bandId,
    ...(opts.owner ? { owner: opts.owner } : {}),
    row: full,
    suggested: opts.suggested ?? row.status === 'suggested',
  };
  const keep = async (timedOut: boolean): Promise<SongSent> => {
    try {
      await enqueueMutation('create_song', payload, undefined, enqueueOpts(opts.owner));
    } catch (error) {
      return { error: error as Error };
    }
    return { queued: asSong(full), ...(timedOut ? { timedOut } : {}) };
  };
  if (offlineNow()) return keep(false);
  const sending = createSong(full);
  const answer = await beforeCutoff(sending, opts.cutoffAt ?? Date.now() + SEND_CUTOFF_MS);
  if (!answer.done) {
    // The answer came late, saved: out of the queue (its id would make a second send harmless anyway).
    void sending.then(async (late) => {
      if (!late?.data || late.error) return;
      await removeQueuedMutations((m) => m.type === 'create_song' && m.payload?.clientId === id && !m.payload?.edited);
    });
    return keep(true);
  }
  const { data, error } = answer.value;
  if (data && !error) return { song: data };
  if (keepable(error)) return keep(false);
  return { error: (error ?? new Error('not saved')) as Error };
}

/** What the Add song sheet shows (and so sends again in full when a waiting song is edited). */
const SHEET_FIELDS = new Set(['title', 'artist', 'key', 'bpm', 'duration_seconds', 'genre', 'lyrics', 'chord_chart', 'status']);

/** A value that says nothing (null, blank text). */
const blank = (v: unknown) => v == null || (typeof v === 'string' && !v.trim());

/**
 * A waiting song changed (its sheet saved again): the waiting copy takes the
 * new values, same id. False when it isn't waiting any more.
 */
export function editQueuedSong(id: string, edit: Partial<Song> & { title: string }, owner?: string | null): Promise<boolean> {
  // An empty field of the sheet (all text or numbers) is left out: it is never sent, or named in `cleared`; never sent as ''.
  const row = Object.fromEntries(Object.entries(edit).filter(([k, v]) => k === 'title' || !SHEET_FIELDS.has(k) || !blank(v))) as typeof edit;
  return changeQueuedMutation(
    (m) => m.type === 'create_song' && m.payload?.clientId === id,
    (m) => {
      const before = (m.payload as QueuedSong).row as Record<string, unknown>;
      // Fields the sheet doesn't show (a link, its files, where it came from) stay as they were;
      // the ones it shows are as saved now (one left empty is cleared).
      const kept = Object.fromEntries(Object.entries(before).filter(([k]) => !SHEET_FIELDS.has(k)));
      // The line times of a .lrc follow the words and the BPM changed here, as they do on a song already sent.
      if (before.line_timing && !row.line_timing) {
        const next = { ...before, ...row } as Partial<Song>;
        const lines = carryLineTiming(before.lyrics as string, 'lyrics' in row ? row.lyrics : null, before.line_timing)?.timing;
        if (lines) kept.line_timing = lrcPlacedAgain(lines, before as ClockRow, next as ClockRow) ?? lines;
        else delete kept.line_timing;
      }
      // The fields this person emptied (they had a value here and now have none): only these are cleared on the server.
      const had = Object.keys(before).filter((k) => !blank(before[k]));
      const was = new Set([...had, ...((m.payload as QueuedSong).cleared ?? [])]);
      const cleared = [...SHEET_FIELDS].filter((k) => k !== 'title' && k !== 'status' && was.has(k) && !(k in row));
      return {
        ...(m.payload as QueuedSong),
        row: { ...kept, ...row, ...(before.source ? { source: before.source } : {}), id },
        edited: true,
        ...(cleared.length ? { cleared } : {}),
      };
    },
    owner,
  );
}

export interface SetlistMade {
  setlist?: Setlist;
  queued?: KeptSetlist;
  timedOut?: boolean;
  error?: Error;
}

/** A new, empty setlist: made now, or kept on the phone (its songs are added in the editor, then saved). */
export async function createSetlistOrQueue(opts: { bandId: string; name: string; owner?: string | null; cutoffAt?: number }): Promise<SetlistMade> {
  const id = generateClientId();
  const row = { id, band_id: opts.bandId, name: opts.name, is_template: false };
  const keep = async (timedOut: boolean): Promise<SetlistMade> => {
    const payload: QueuedSetlist = { setlistId: id, bandId: opts.bandId, ...(opts.owner ? { owner: opts.owner } : {}), name: opts.name, songs: [] };
    try {
      await enqueueMutation('create_setlist', payload, undefined, enqueueOpts(opts.owner));
    } catch (error) {
      return { error: error as Error };
    }
    return { queued: { ...row, song_count: 0, created_at: stamp(), updated_at: stamp(), rows: [] } as unknown as KeptSetlist, ...(timedOut ? { timedOut } : {}) };
  };
  if (offlineNow()) return keep(false);
  const answer = await beforeCutoff(createSetlist(row as never), opts.cutoffAt ?? Date.now() + SEND_CUTOFF_MS);
  if (!answer.done) return keep(true);
  const { data, error } = answer.value;
  if (data && !error) return { setlist: data };
  if (keepable(error)) return keep(false);
  return { error: (error ?? new Error('not saved')) as Error };
}

export interface SetlistSaved {
  /** Saved on the server now: the order before (for the band's note) and the rows as saved. */
  saved?: { previous?: { song_id: string; set_number?: number | null; position?: number | null }[]; rows?: SavedSetlistRow[] };
  /** Kept on the phone, to be sent. */
  queued?: true;
  timedOut?: boolean;
  /** Changed by someone else since it was loaded: nothing saved (the editor shows the choice). */
  conflict?: SetlistState;
  error?: Error;
}

const isSetlistOp = (setlistId: string, type: OfflineMutation['type']) => (m: OfflineMutation) =>
  m.type === type && m.payload?.setlistId === setlistId;

/**
 * Saves a setlist's name and songs: into its waiting copy (a new setlist not
 * sent yet, or an earlier save still waiting), or now, or kept on the phone
 * (no signal, a network error, no answer in time, or a song of it still
 * waiting to be sent: it goes right after that song).
 */
export async function saveSetlistOrQueue(opts: {
  setlistId: string;
  bandId: string;
  name: string;
  /** From a gig's page: the setlist's own name isn't touched (`name` says which gig, while it waits). */
  keepName?: true;
  /** The gig whose page it is: its lineup is told. */
  eventId?: string;
  songs: QueuedSetlistSong[];
  /** The setlist as loaded: saved only over it (188). */
  expected?: SetlistState;
  /** An order made in Live, part of this save: what the server may hold of it, saved over too (versionsUnder). */
  mine?: { song_id: string; set_number: number }[][];
  previousName?: string;
  owner?: string | null;
  cutoffAt?: number;
}): Promise<SetlistSaved> {
  const { setlistId, name, songs } = opts;
  // 4 s from the tap, whatever the queue reads below take.
  const cutoffAt = opts.cutoffAt ?? Date.now() + SEND_CUTOFF_MS;
  const under = (opts.mine ?? []).map((songs) => ({ name: opts.expected?.name ?? opts.previousName ?? name, songs: songs.map(({ song_id, set_number }) => ({ song_id, set_number })) }));
  // The version it replaces may have been sent already, its reply lost: met on the server, it is mine.
  const withThis = (m: OfflineMutation) => {
    const p = m.payload as QueuedSetlist;
    const before = { name: p.name, songs: p.songs.map(({ song_id, set_number }) => ({ song_id, set_number })) };
    const { keepName: _keep, eventId: _gig, ...rest } = p;
    // Its name as set in Songs & setlists stays, whoever changes the songs after.
    return { ...(opts.keepName ? p : { ...rest, name }), songs, mine: [...(p.mine ?? []), before, ...under] };
  };
  // A new setlist still waiting: its create carries the songs.
  if (await changeQueuedMutation(isSetlistOp(setlistId, 'create_setlist'), withThis, opts.owner)) return { queued: true };
  // A save of it still waiting: this one replaces it, over the same loaded setlist.
  if (await changeQueuedMutation(isSetlistOp(setlistId, 'save_setlist'), withThis, opts.owner)) return { queued: true };
  const payload: QueuedSetlist = {
    setlistId,
    bandId: opts.bandId,
    ...(opts.owner ? { owner: opts.owner } : {}),
    name,
    ...(opts.keepName ? { keepName: opts.keepName, ...(opts.eventId ? { eventId: opts.eventId } : {}) } : {}),
    songs,
    ...(opts.expected ? { expected: opts.expected } : {}),
    ...(opts.previousName !== undefined ? { previousName: opts.previousName } : {}),
    ...(under.length ? { mine: under } : {}),
  };
  const keep = async (timedOut: boolean): Promise<SetlistSaved> => {
    try {
      await enqueueMutation('save_setlist', payload, undefined, enqueueOpts(opts.owner));
    } catch (error) {
      return { error: error as Error };
    }
    return { queued: true, ...(timedOut ? { timedOut } : {}) };
  };
  const waitingSongs = new Set(
    (await getPendingMutations().catch(() => [] as OfflineMutation[])).filter((m) => m.type === 'create_song').map((m) => m.payload?.clientId),
  );
  if (offlineNow() || songs.some((s) => waitingSongs.has(s.song_id))) return keep(false);
  const sent = songs.map(({ title: _title, ...s }) => s);
  // Closed before its answer: who plays it still hears what changed, if it was saved.
  const change = diffSetlist((opts.expected?.songs ?? []).map((s) => ({ songId: s.song_id, setNumber: s.set_number })), sent.map((s) => ({ songId: s.song_id, setNumber: s.set_number })));
  const renamed = !opts.keepName && name !== (opts.previousName ?? name);
  const news = opts.expected && (renamed || hasSetlistChange(change))
    ? newsBefore({ what: 'setlist', setlistId, eventId: opts.keepName && opts.eventId, change, renamed, want: { songs: sent.map(({ song_id, set_number }) => ({ song_id, set_number })), ...(renamed ? { name } : {}) } })
    : null;
  const answer = await beforeCutoff(
    opts.expected
      ? overMine((expected: SetlistState) => replaceSetlistSongs(setlistId, sent, { ...(opts.keepName ? {} : { name }), expected }), opts.expected, opts.mine, sent)
      : replaceSetlistSongs(setlistId, sent, { ...(opts.keepName ? {} : { name }) }),
    cutoffAt,
  );
  // Late, it may still land: the queued copy then meets the setlist already so, and counts as saved.
  if (!answer.done) return keep(true).finally(() => news?.done());
  news?.done();
  const res = answer.value;
  if (res.error) return keepable(res.error) ? keep(false) : { error: res.error };
  if (res.conflict) return { conflict: res.conflict };
  void keepSentRepertoire('save_setlist', payload, res.rows).catch(() => undefined);
  return { saved: { previous: res.previous, ...(res.rows ? { rows: res.rows } : {}) } };
}

export type SongEditSent<R> =
  /** Sent now: what `send` answered. */
  | { sent: R }
  /** Kept on the phone, to be sent; `timedOut`: the server didn't answer in time. */
  | { queued: true; timedOut?: true };

const isSongEdit = (songId: string) => (m: OfflineMutation) => m.type === 'edit_song' && m.payload?.songId === songId;

/**
 * Changes to a song of the band (its editor, its status): sent now with
 * `send`, or kept on the phone (no signal, a network error, no answer in 4 s)
 * and sent field by field when the signal is back (songEditReplay.ts). A change
 * of the same song still waiting takes the new values: one change, sent once.
 * Throws what `send` throws when it is a real refusal.
 */
export async function saveSongEditOrQueue<R>(opts: {
  /** The song as it was opened (asEdited), and as wanted. No picked file: those need a connection. */
  loaded: Song;
  draft: SongDraft;
  owner?: string | null;
  chordsLabel?: string;
  send: () => Promise<R>;
  cutoffAt?: number;
}): Promise<SongEditSent<R>> {
  const { loaded } = opts;
  const draft = draftAsStored(loaded, opts.draft, opts.chordsLabel);
  // Said now, not after days in the queue: a file's times can't be placed without it.
  if (draft.lineTimes && !(Number(draft.bpm) > 0)) throw new UserError(t('Write the BPM: the line times need it.'));
  const cutoffAt = opts.cutoffAt ?? Date.now() + SEND_CUTOFF_MS;
  const opened = draftOf(loaded);
  // On top of one that waits: only what changed since it (its base stays, except for fields first changed now).
  const merged = await changeQueuedMutation(
    isSongEdit(loaded.id),
    (m) => {
      const p = m.payload as QueuedSongEdit;
      const before = touchedFields(p);
      const now = DRAFT_FIELDS.filter((k) => !sameField(k, opened, draft));
      const base = { ...p.base } as SongDraft;
      const next = { ...p.draft } as SongDraft;
      for (const k of now) {
        if (!before.includes(k)) (base as unknown as Record<string, unknown>)[k] = opened[k];
        (next as unknown as Record<string, unknown>)[k] = draft[k];
      }
      // Fields first changed now are the same in every earlier version as when the song was opened.
      const mine = [...(p.mine ?? []), p.draft]
        .slice(-MINE_KEPT)
        .map((v) => ({ ...v, ...Object.fromEntries(now.filter((k) => !before.includes(k)).map((k) => [k, opened[k]])) }) as SongDraft);
      return { ...p, title: next.title, base, draft: next, mine, ...(now.includes('lineTimes') ? { timing: loaded.line_timing ?? null } : {}) };
    },
    opts.owner,
    // The queue can't be read on this device: nothing known to wait, the save goes on.
  ).catch(() => false);
  if (merged) {
    if (!offlineNow()) requestSync(true);
    return { queued: true };
  }
  const keep = async (timedOut: boolean): Promise<SongEditSent<R>> => {
    const payload: QueuedSongEdit = {
      songId: loaded.id,
      bandId: loaded.band_id,
      ...(opts.owner ? { owner: opts.owner } : {}),
      title: draft.title,
      base: opened,
      draft,
      ...(draft.lineTimes ? { timing: loaded.line_timing ?? null } : {}),
      ...(opts.chordsLabel ? { chordsLabel: opts.chordsLabel } : {}),
    };
    await enqueueMutation('edit_song', payload, undefined, enqueueOpts(opts.owner));
    return { queued: true, ...(timedOut ? { timedOut: true as const } : {}) };
  };
  if (offlineNow()) return keep(false);
  // Late, it may still land: the queued copy then finds its own values there, and writes nothing.
  const answer = await beforeCutoff(
    opts.send().then((value) => ({ ok: true as const, value }), (error: unknown) => ({ ok: false as const, error })),
    cutoffAt,
  );
  if (!answer.done) return keep(true);
  if (answer.value.ok) return { sent: answer.value.value };
  if (keepable(answer.value.error)) return keep(false);
  throw answer.value.error;
}

/** Songs and setlists of a band that wait on this phone, or that the server refused. */
export interface PendingRepertoire {
  /** New songs waiting to be sent, as the list shows them. */
  songs: Song[];
  /** New setlists waiting, with their songs. */
  setlists: KeptSetlist[];
  /** Existing setlists saved with no signal: their name and songs as saved here. */
  saves: Record<string, { name?: string; songs: QueuedSetlistSong[] }>;
  /** Changes to songs of the band made with no signal, as wanted (withSongEdit). */
  edits: Record<string, QueuedSongEdit>;
  /** Ids shown as "Waiting to send". */
  waiting: Set<string>;
  /** Ids shown as "Not saved" (refused; in the not-saved list). */
  notSaved: Set<string>;
  /** New songs and setlists the server refused (not on the server: listed from here). */
  refusedSongs: Song[];
  refusedSetlists: KeptSetlist[];
}

export const emptyPending = (): PendingRepertoire => ({
  songs: [], setlists: [], saves: {}, edits: {}, waiting: new Set(), notSaved: new Set(), refusedSongs: [], refusedSetlists: [],
});

const asSetlist = (p: QueuedSetlist): KeptSetlist =>
  ({
    id: p.setlistId,
    band_id: p.bandId,
    name: p.name,
    is_template: false,
    song_count: inPlay(p.songs).length,
    created_at: stamp(),
    updated_at: stamp(),
    lengths: {},
    // Rows never saved have no id (the editor treats them as new): none is made up here.
    rows: p.songs.map((s, i) => ({ ...(s.id ? { id: s.id } : {}), setlist_id: p.setlistId, song_id: s.song_id, set_number: s.set_number, position: i + 1, ...(s.key !== undefined ? { key: s.key } : {}), ...(s.spare !== undefined ? { set_name: s.set_name ?? null, spare: s.spare } : {}), created_at: stamp() })),
  }) as unknown as KeptSetlist;

export async function pendingRepertoire(bandId: string, userId?: string | null): Promise<PendingRepertoire> {
  const out = emptyPending();
  const queue = await getPendingMutations().catch(() => [] as OfflineMutation[]);
  for (const m of queue) {
    if (m.payload?.bandId !== bandId) continue;
    if (m.type === 'create_song') {
      const p = m.payload as QueuedSong;
      out.songs.push(asSong(p.row));
      out.waiting.add(p.clientId);
    } else if (m.type === 'create_setlist') {
      const p = m.payload as QueuedSetlist;
      out.setlists.push(asSetlist(p));
      out.waiting.add(p.setlistId);
    } else if (m.type === 'save_setlist') {
      const p = m.payload as QueuedSetlist;
      out.saves[p.setlistId] = { ...(p.keepName ? {} : { name: p.name }), songs: p.songs };
      out.waiting.add(p.setlistId);
    } else if (m.type === 'edit_song') {
      const p = m.payload as QueuedSongEdit;
      out.edits[p.songId] = p;
      out.waiting.add(p.songId);
    }
  }
  for (const o of readRefusedLiveOps(userId)) {
    if (o.kind !== 'repertoire' || o.bandId !== bandId) continue;
    const r = o as RefusedRepertoireChange;
    out.notSaved.add(r.itemId);
    if (r.what === 'song') out.refusedSongs.push(asSong((r.mutation.payload as QueuedSong).row));
    if (r.what === 'newSetlist') out.refusedSetlists.push(asSetlist(r.mutation.payload as QueuedSetlist));
  }
  return out;
}

/**
 * A refused song or setlist back in the queue, same ids. A change of a song
 * (`over`: "Use mine", written over a bandmate's) goes under one made since:
 * the newer values stay.
 */
export async function queueRefusedAgain(mutation: RefusedRepertoireChange['mutation'], owner: string, over = false): Promise<void> {
  if (mutation.type === 'edit_song') {
    const old = mutation.payload as QueuedSongEdit;
    const merged = await changeQueuedMutation(
      isSongEdit(old.songId),
      (m) => {
        const p = m.payload as QueuedSongEdit;
        const newer = touchedFields(p);
        const mineToo = touchedFields(old).filter((k) => !newer.includes(k));
        // In both, with the same value: the one just picked.
        const picked = touchedFields(old).filter((k) => newer.includes(k) && sameField(k, old.draft, p.draft));
        const take = (on: SongDraft, from: SongDraft) => ({ ...on, ...Object.fromEntries(mineToo.map((k) => [k, from[k]])) }) as SongDraft;
        return { ...p, base: take(p.base, old.base), draft: take(p.draft, old.draft), mine: (p.mine ?? []).map((v) => take(v, old.base)), ...(over ? { over: [...(p.over ?? []), ...mineToo, ...picked] } : {}) };
      },
      owner,
    );
    if (merged) return;
  }
  // Only the fields shown in "Not saved": one changed later, while it waits, is asked about again.
  const payload = over && mutation.type === 'edit_song' ? { ...(mutation.payload as QueuedSongEdit), over: touchedFields(mutation.payload as QueuedSongEdit) } : mutation.payload;
  await enqueueMutation(mutation.type, payload, undefined, { owner });
}

/** Said after a save that waits on the phone. Not "you're offline" to a phone that is online: its server didn't answer. */
export const keptOnPhoneText = (t: (key: string) => string, timedOut: boolean): string =>
  timedOut || !offlineNow()
    ? t('No answer from the server. Saved on this device, it will be sent when the signal is back.')
    : t('Saved on this device, sent when you’re back online.');

/** The band's songs as this phone shows them: with the changes that wait to be sent. */
export function songsWithEdits<S extends Song>(songs: S[], edits: PendingRepertoire['edits']): S[] {
  if (!Object.keys(edits).length) return songs;
  return songs.map((s) => (edits[s.id] ? withSongEdit(s, edits[s.id]) : s));
}

/** The band's setlists as this phone shows them: name and songs of the saves that wait, one row per song. */
export function setlistsWithSaves(setlists: KeptSetlist[], saves: PendingRepertoire['saves']): KeptSetlist[] {
  if (!Object.keys(saves).length) return setlists;
  return setlists.map((sl) => {
    const save = saves[sl.id];
    return save ? { ...sl, name: save.name ?? sl.name, song_count: inPlay(save.songs).length, rows: rowsInOrder(sl.id, save.songs, sl.rows), lengths: sl.lengths ?? {} } : sl;
  });
}

/** The change of one song that waits on this phone, whatever the band on screen. */
export async function waitingSongEdit(songId: string): Promise<QueuedSongEdit | null> {
  const queue = await getPendingMutations().catch(() => [] as OfflineMutation[]);
  return (queue.find(isSongEdit(songId))?.payload as QueuedSongEdit | undefined) ?? null;
}

/** What waits for this band, kept up to date as the queue and the not-saved list change. */
export function usePendingRepertoire(bandId: string | null | undefined, userId: string | null | undefined): PendingRepertoire {
  const [pending, setPending] = useState<PendingRepertoire>(emptyPending);
  useEffect(() => {
    if (!bandId) {
      setPending(emptyPending());
      return;
    }
    let alive = true;
    const read = () => void pendingRepertoire(bandId, userId).then((p) => alive && setPending(p));
    const unsubscribe = subscribeToSyncQueue(() => read());
    window.addEventListener(LIVE_REFUSED_EVENT, read);
    read();
    return () => {
      alive = false;
      unsubscribe();
      window.removeEventListener(LIVE_REFUSED_EVENT, read);
    };
  }, [bandId, userId]);
  return pending;
}

/** The setlists saved here that wait to be sent, of several bands at once ("All"). */
export function useWaitingSaves(bandIds: string[]): PendingRepertoire['saves'] {
  const [saves, setSaves] = useState<PendingRepertoire['saves']>({});
  const key = bandIds.join(',');
  useEffect(() => {
    let alive = true;
    const read = () => void Promise.all(key.split(',').filter(Boolean).map((id) => pendingRepertoire(id))).then((all) => alive && setSaves(Object.assign({}, ...all.map((p) => p.saves))));
    const unsubscribe = subscribeToSyncQueue(() => read());
    read();
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [key]);
  return saves;
}

/**
 * With no signal (or no answer), "already in your library?" is asked of the
 * songs kept on this phone and the ones waiting to be sent.
 */
export async function findDuplicateNearby(userId: string | null | undefined, bandId: string, title: string, artist: string): Promise<string | null> {
  const wanted = songIdentity(title, artist);
  const kept = await readRepertoire(userId, bandId);
  const waiting = (await pendingRepertoire(bandId, userId).catch(() => emptyPending())).songs;
  const hit = [...(kept?.songs ?? []), ...waiting].find((s) => s.status !== 'archived' && songIdentity(s.title, s.artist) === wanted);
  return hit ? hit.title : null;
}

/** The same song among the ones waiting on this phone (the server can't know them yet). */
export async function findWaitingDuplicate(userId: string | null | undefined, bandId: string, title: string, artist: string): Promise<string | null> {
  const wanted = songIdentity(title, artist);
  const { songs } = await pendingRepertoire(bandId, userId).catch(() => emptyPending());
  return songs.find((s) => songIdentity(s.title, s.artist) === wanted)?.title ?? null;
}

/** The id of a song or setlist waiting to be sent (not on the server yet). */
export const isWaitingId = (pending: PendingRepertoire, id: string | null | undefined) => !!id && pending.waiting.has(id);
