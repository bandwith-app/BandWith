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
import { isOfflineError } from './networkErrors';
import { readRepertoire, type KeptSetlist } from './repertoire';
import { createSetlist, createSong, replaceSetlistSongs, type SavedSetlistRow, type Setlist, type SetlistState, type Song } from '@/lib/services/songs';
import { LIVE_REFUSED_EVENT, readRefusedLiveOps, type RefusedRepertoireChange } from '@/lib/liveOutbox';
import { songIdentity } from '@/lib/songPayload';
import { carryLineTiming } from '@/lib/lineTimingCarry';
import { lrcPlacedAgain, type ClockRow } from '@/lib/lrc';
import { tellSongAdded, type QueuedSetlist, type QueuedSetlistSong, type QueuedSong } from './repertoireReplay';

export type { QueuedSetlistSong } from './repertoireReplay';

/** How long a save waits for the server before it is kept on the phone. */
export const SEND_CUTOFF_MS = 4000;

const offlineNow = () => typeof navigator !== 'undefined' && navigator.onLine === false;
/** No answer, a network error, or the server out of reach: kept on the phone, not an error. */
const keepable = (err: unknown) => isOfflineError(err) || isTransientSyncError(err);

/** `p`'s answer if it comes before `at` (ms since epoch); otherwise { done: false }. */
export function beforeCutoff<T>(p: Promise<T>, at: number): Promise<{ done: true; value: T } | { done: false }> {
  const wait = Math.max(0, at - Date.now());
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ done: false }), wait);
    p.then(
      (value) => {
        clearTimeout(timer);
        resolve({ done: true, value });
      },
      (error) => {
        clearTimeout(timer);
        resolve({ done: true, value: { data: null, error } as unknown as T });
      },
    );
  });
}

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
 * answer by `cutoffAt`). The band is told only once it is on the server
 * (the caller tells it for `song`; the queue for `queued`).
 */
export async function createSongOrQueue(
  row: Partial<Song> & { title: string },
  opts: { bandId: string; owner?: string | null; suggested?: boolean; byName?: string; cutoffAt?: number },
): Promise<SongSent> {
  const id = typeof row.id === 'string' && row.id ? row.id : generateClientId();
  const full = { ...row, id } as QueuedSong['row'];
  const payload: QueuedSong = {
    clientId: id,
    bandId: opts.bandId,
    ...(opts.owner ? { owner: opts.owner } : {}),
    row: full,
    suggested: opts.suggested ?? row.status === 'suggested',
    ...(opts.byName ? { byName: opts.byName } : {}),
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
      tellSongAdded(payload, late.data);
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
  songs: QueuedSetlistSong[];
  /** The setlist as loaded: saved only over it (188). */
  expected?: SetlistState;
  previousName?: string;
  owner?: string | null;
  cutoffAt?: number;
}): Promise<SetlistSaved> {
  const { setlistId, name, songs } = opts;
  // 4 s from the tap, whatever the queue reads below take.
  const cutoffAt = opts.cutoffAt ?? Date.now() + SEND_CUTOFF_MS;
  // The version it replaces may have been sent already, its reply lost: met on the server, it is mine.
  const withThis = (m: OfflineMutation) => {
    const p = m.payload as QueuedSetlist;
    const before = { name: p.name, songs: p.songs.map(({ song_id, set_number }) => ({ song_id, set_number })) };
    return { ...p, name, songs, mine: [...(p.mine ?? []), before] };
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
    songs,
    ...(opts.expected ? { expected: opts.expected } : {}),
    ...(opts.previousName !== undefined ? { previousName: opts.previousName } : {}),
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
  const answer = await beforeCutoff(
    replaceSetlistSongs(setlistId, sent, { name, ...(opts.expected ? { expected: opts.expected } : {}) }),
    cutoffAt,
  );
  // Late, it may still land: the queued copy then meets the setlist already so, and counts as saved.
  if (!answer.done) return keep(true);
  const res = answer.value;
  if (res.error) return keepable(res.error) ? keep(false) : { error: res.error };
  if (res.conflict) return { conflict: res.conflict };
  return { saved: { previous: res.previous, ...(res.rows ? { rows: res.rows } : {}) } };
}

/** Songs and setlists of a band that wait on this phone, or that the server refused. */
export interface PendingRepertoire {
  /** New songs waiting to be sent, as the list shows them. */
  songs: Song[];
  /** New setlists waiting, with their songs. */
  setlists: KeptSetlist[];
  /** Existing setlists saved with no signal: their name and songs as saved here. */
  saves: Record<string, { name: string; songs: QueuedSetlistSong[] }>;
  /** Ids shown as "Waiting to send". */
  waiting: Set<string>;
  /** Ids shown as "Not saved" (refused; in the not-saved list). */
  notSaved: Set<string>;
  /** New songs and setlists the server refused (not on the server: listed from here). */
  refusedSongs: Song[];
  refusedSetlists: KeptSetlist[];
}

export const emptyPending = (): PendingRepertoire => ({
  songs: [], setlists: [], saves: {}, waiting: new Set(), notSaved: new Set(), refusedSongs: [], refusedSetlists: [],
});

const asSetlist = (p: QueuedSetlist): KeptSetlist =>
  ({
    id: p.setlistId,
    band_id: p.bandId,
    name: p.name,
    is_template: false,
    song_count: p.songs.length,
    created_at: stamp(),
    updated_at: stamp(),
    // Rows never saved have no id (the editor treats them as new): none is made up here.
    rows: p.songs.map((s, i) => ({ ...(s.id ? { id: s.id } : {}), setlist_id: p.setlistId, song_id: s.song_id, set_number: s.set_number, position: i + 1, created_at: stamp() })),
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
      out.saves[p.setlistId] = { name: p.name, songs: p.songs };
      out.waiting.add(p.setlistId);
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
