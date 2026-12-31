/**
 * Case 317: sending the songs and setlists made with no signal, kept in the
 * offline queue (syncQueue.ts) with ids made on the phone. A send whose reply
 * was lost meets its own id the next time (23505): that is "already saved",
 * never a second copy. The band hears of a new song or a saved setlist only
 * once it is on the server.
 *
 * Kept free of the queue itself (syncQueue imports this), so there is no
 * import cycle.
 */
import { supabase } from '@/lib/supabase';
import { createSetlist, createSong, putSetlistKeys, replaceSetlistSongs, type SetlistState, type Song } from '@/lib/services/songs';
import { notifySetlistSaved } from '@/lib/services/setlistNotify';
import { diffSetlist, entriesFromRows, type SetlistEntry } from '@/lib/setlistChanges';
import { readRefusedLiveOps, type RefusedRepertoireChange } from '@/lib/liveOutbox';
import { isNoAnswer, isOfflineError, isServerUnreachable } from './networkErrors';
import { draftFieldLabel } from '@/lib/songDraft';
import { draftValueText, replaySongEdit, touchedFields, type QueuedSongEdit } from './songEditReplay';

export type RepertoireMutationType = 'create_song' | 'create_setlist' | 'save_setlist' | 'edit_song';
export const isRepertoireMutation = (type: string): type is RepertoireMutationType =>
  type === 'create_song' || type === 'create_setlist' || type === 'save_setlist' || type === 'edit_song';

/** A new song, as the Add song sheet made it (no files: those need a connection). */
export interface QueuedSong {
  clientId: string;
  bandId: string;
  /** The account it was made by (the queue is per account; this only helps an orphan check). */
  owner?: string;
  /** The row to insert, its id = clientId. */
  row: Partial<Song> & { id: string; title: string };
  /** A member's suggestion: the server tells the admins (108), not the app. */
  suggested: boolean;
  /** Changed after it was queued: a send that meets the row already there writes these values on it. */
  edited?: boolean;
  /** Sheet fields emptied in an edit of the waiting copy: cleared on the server if it was saved already. */
  cleared?: string[];
}

export interface QueuedSetlistSong {
  song_id: string;
  set_number: number;
  /** The key it is played in here (330), null for the song's own; missing: its row's stays. */
  key?: string | null;
  /** Its row, for an existing setlist (who sings it and its notes stay). */
  id?: string;
  /** Its set's name and whether it is one of the Spares (366): on every song or on none. */
  set_name?: string | null;
  spare?: boolean | null;
  /** For the words of a refused one only; never sent. */
  title?: string;
}

/** A new setlist (create_setlist) or a setlist saved with no signal (save_setlist). */
export interface QueuedSetlist {
  setlistId: string;
  bandId: string;
  owner?: string;
  name: string;
  /** save_setlist from a gig's page: only the songs are saved, the setlist's own name stays (`name` is for the lists of what waits). */
  keepName?: true;
  /** The gig whose page it was saved from: its lineup is told, not the whole band. */
  eventId?: string;
  songs: QueuedSetlistSong[];
  /** save_setlist: the setlist as it was loaded; it is saved only over that (188). */
  expected?: SetlistState;
  /** The name before (a rename is told to the band). */
  previousName?: string;
  /** Earlier versions of it (a save, or a new setlist changed while it waited), maybe already sent: met on the server, they count as mine. */
  mine?: Array<{ name: string; songs: { song_id: string; set_number: number }[] }>;
}

export type ReplayOutcome = { ok: true } | { ok: false; error: unknown; refused?: boolean; reason?: 'changed' };

const code = (err: unknown): string => String((err as { code?: unknown } | null)?.code ?? '');
/** Its own id met (a send whose reply was lost): already saved. Another unique rule is a refusal. */
const isDuplicate = (err: unknown, table: 'songs' | 'setlists') => {
  if (code(err) !== '23505') return false;
  const e = err as { message?: unknown; details?: unknown; constraint?: unknown } | null;
  return new RegExp(`\\b${table}_pkey\\b`).test(`${e?.message ?? ''} ${e?.details ?? ''} ${e?.constraint ?? ''}`);
};
/** Never going to pass as it is: no longer allowed, the band or a song gone, the setlist changed, a unique rule. */
const isRefusal = (err: unknown) => ['42501', '23503', '23505', 'BW_SETLIST_CHANGED'].includes(code(err));

/** The Add song sheet's optional fields: left empty in an edit, cleared on the server. */
const CLEARABLE = ['artist', 'key', 'bpm', 'duration_seconds', 'genre', 'lyrics', 'chord_chart'];

const sendable = (songs: QueuedSetlistSong[]) => songs.map(({ title: _title, ...s }) => s);
type Ordered = { name: string; songs: { song_id: string; set_number?: number; set_name?: string | null; spare?: boolean | null }[] };
/** `b`: what is wanted there; its set names and spares count when it says them (366). */
const sameOrder = (a: Ordered, b: Ordered) =>
  a.name === b.name &&
  a.songs.length === b.songs.length &&
  a.songs.every((s, i) => s.song_id === b.songs[i].song_id && (s.set_number ?? 1) === (b.songs[i].set_number ?? 1)
    && (b.songs[i].spare === undefined || b.songs[i].spare === null || ((s.set_name ?? null) === (b.songs[i].set_name ?? null) && !!s.spare === !!b.songs[i].spare)));

/** The songs are there already (a reply lost): the keys that go with them may not be. */
const keysToo = async (setlistId: string, songs: ReturnType<typeof sendable>) =>
  songs.some((s) => s.key !== undefined) ? (await putSetlistKeys(setlistId, songs)).error : null;

/** New songs of this account the server refused (kept in the not-saved list): a setlist goes without them. */
export function refusedSongIds(owner: string | null): Set<string> {
  return new Set(
    readRefusedLiveOps(owner)
      .filter((o): o is RefusedRepertoireChange & { rid?: string } => o.kind === 'repertoire' && o.what === 'song')
      .map((o) => o.itemId),
  );
}

/** Sends one queued song or setlist. `owner`: the queue's account. */
export async function replayRepertoire(type: RepertoireMutationType, payload: unknown, owner: string | null): Promise<ReplayOutcome> {
  if (type === 'edit_song') return replaySongEdit(payload as QueuedSongEdit);
  const fail = (error: unknown): ReplayOutcome => ({ ok: false, error, ...(isRefusal(error) ? { refused: true } : {}) });
  if (type === 'create_song') {
    const p = payload as QueuedSong;
    const { data, error } = await createSong(p.row);
    if (data && !error) return { ok: true };
    if (!isDuplicate(error, 'songs')) return fail(error);
    // Already on the server (a reply lost). Changed since it was first sent: those values go on it now.
    if (p.edited) {
      const { id: _id, band_id: _band, status: _status, ...given } = p.row as Record<string, unknown>;
      // Only the fields this person emptied are cleared (a bandmate's work on the others stays).
      const cleared = Object.fromEntries((p.cleared ?? []).filter((k) => CLEARABLE.includes(k) && !(k in given)).map((k) => [k, null]));
      const fields = { ...cleared, ...given };
      const res = await supabase.from('songs').update(fields as never).eq('id', p.clientId).select('id');
      if (res.error) return fail(res.error);
      // Nothing written (no longer allowed to change it): refused, kept in the not-saved list.
      if (!res.data?.length) return { ok: false, error: { code: '42501', message: 'not written' }, refused: true };
    }
    return { ok: true };
  }

  const p = payload as QueuedSetlist;
  // A song of it the server refused isn't there: the setlist goes without it (the song is in the not-saved list).
  const gone = refusedSongIds(owner);
  const songs = sendable(p.songs.filter((s) => !gone.has(s.song_id)));
  const changed = (): ReplayOutcome => ({ ok: false, error: Object.assign(new Error('BW_SETLIST_CHANGED'), { code: 'BW_SETLIST_CHANGED' }), refused: true, reason: 'changed' });
  // A version of mine as it may have been sent: with its songs, or without the ones refused since.
  const isMine = (stored: SetlistState, v: { name: string; songs: { song_id: string; set_number: number }[] }) =>
    sameOrder(stored, v) || sameOrder(stored, { name: v.name, songs: v.songs.filter((s) => !gone.has(s.song_id)) });
  if (type === 'create_setlist') {
    const made = await createSetlist({ id: p.setlistId, band_id: p.bandId, name: p.name, is_template: false } as never);
    if (made.error && !isDuplicate(made.error, 'setlists')) return fail(made.error);
    const tellBand = () => {
      if (songs.length) void notifySetlistSaved({ setlistId: p.setlistId, change: diffSetlist([], entriesFromRows(songs.map((s, i) => ({ ...s, position: i + 1 })))) });
    };
    if (!made.error) {
      // Its songs and name in one go (188).
      const res = await replaceSetlistSongs(p.setlistId, songs, { name: p.name });
      if (res.error) return fail(res.error);
      tellBand();
      return { ok: true };
    }
    // Already on the server (a reply lost): the band may have worked on it since (final audit H3).
    // Written only while it is as this phone left it: empty, or a version sent from here.
    const mine = p.mine ?? [];
    // Made empty and never changed here: nothing more to send.
    if (!p.songs.length && !mine.length) return { ok: true };
    const names = new Set([...mine.map((v) => v.name), p.name]);
    let name: string | undefined = p.name;
    let expected: SetlistState = { name: mine[0]?.name ?? p.name, songs: [] };
    // The second time over what the first one found; changed again in between, it is refused.
    for (let i = 0; i < 2; i++) {
      const res = await replaceSetlistSongs(p.setlistId, songs, { ...(name ? { name } : {}), expected });
      if (res.error) return fail(res.error);
      const stored = res.conflict;
      if (!stored || sameOrder(stored, { name: p.name, songs })) {
        const unsent = stored && (await keysToo(p.setlistId, songs));
        if (unsent) return fail(unsent);
        tellBand();
        return { ok: true };
      }
      // Still empty but renamed by someone: my songs go in, their name stays (unless I renamed it too).
      const renamedByThem = !stored.songs.length && !names.has(stored.name);
      if (renamedByThem ? names.size > 1 : stored.songs.length > 0 && ![...mine, p].some((v) => isMine(stored, v))) return changed();
      name = renamedByThem ? undefined : p.name;
      expected = stored;
    }
    return changed();
  }

  // An existing setlist: only over the setlist as it was loaded.
  const name = p.keepName ? {} : { name: p.name };
  const named = <V extends { name: string }>(v: V, stored: SetlistState): V => (p.keepName ? { ...v, name: stored.name } : v);
  const tellSaved = (before: SetlistEntry[]) =>
    void notifySetlistSaved({
      setlistId: p.setlistId,
      ...(p.eventId ? { eventId: p.eventId } : {}),
      change: diffSetlist(before, songs.map((s) => ({ songId: s.song_id, setNumber: s.set_number }))),
      renamed: !!p.previousName && p.previousName !== p.name,
    });
  let res = await replaceSetlistSongs(p.setlistId, songs, { ...name, ...(p.expected ? { expected: p.expected } : {}) });
  if (!res.error && res.conflict) {
    // It is already this (the first try went through, its reply lost).
    if (sameOrder(res.conflict, named({ name: p.name, songs }, res.conflict))) {
      const unsent = await keysToo(p.setlistId, songs);
      if (unsent) return fail(unsent);
      // Nobody was told: that goes with the answer that never came.
      if (p.expected) tellSaved(p.expected.songs.map((s) => ({ songId: s.song_id, setNumber: s.set_number })));
      return { ok: true };
    }
    // An earlier version of this same save went through: this one goes over it.
    if ((p.mine ?? []).some((v) => isMine(res.conflict!, named(v, res.conflict!)))) {
      res = await replaceSetlistSongs(p.setlistId, songs, { ...name, expected: p.keepName ? { songs: res.conflict.songs } : res.conflict });
      if (!res.error && res.conflict) return changed();
    } else {
      // Someone else changed it meanwhile: never written over (kept as not saved, with its words).
      return changed();
    }
  }
  if (res.error) return fail(res.error);
  tellSaved(entriesFromRows(res.previous ?? []));
  return { ok: true };
}

/** A network or server outage, not a refusal: the change waits (it never counts towards a drop). */
export const isRepertoireTransient = (err: unknown) => isOfflineError(err) || isNoAnswer(err) || isServerUnreachable(err);

type T = (key: string, vars?: Record<string, string | number>) => string;

/** The not-saved list's entry for a refused song or setlist: what it was, in words to copy. */
export function refusedRepertoireChange(type: RepertoireMutationType, payload: unknown, t: T, titles: Record<string, string> = {}): RefusedRepertoireChange {
  if (type === 'create_song') {
    const p = payload as QueuedSong;
    const head = [p.row.title, p.row.artist].filter(Boolean).join(' · ');
    const lyrics = typeof p.row.lyrics === 'string' && p.row.lyrics.trim() ? `\n\n${p.row.lyrics.trim()}` : '';
    return { kind: 'repertoire', what: 'song', bandId: p.bandId, itemId: p.clientId, title: p.row.title, words: `${head}${lyrics}`, mutation: { type, payload } };
  }
  if (type === 'edit_song') {
    const p = payload as QueuedSongEdit;
    const lines = touchedFields(p).map((k) => `${draftFieldLabel(k, t)}: ${draftValueText(k, p.draft, t)}`);
    return { kind: 'repertoire', what: 'songEdit', bandId: p.bandId, itemId: p.songId, title: p.title, words: [p.title, ...lines].join('\n'), mutation: { type, payload } };
  }
  const p = payload as QueuedSetlist;
  const named = p.songs.map((s) => s.title || titles[s.song_id] || t('Song'));
  const words = [p.name, ...named.map((title, i) => `${i + 1}. ${title}`)].join('\n');
  return { kind: 'repertoire', what: type === 'create_setlist' ? 'newSetlist' : 'setlist', bandId: p.bandId, itemId: p.setlistId, title: p.name, words, mutation: { type, payload } };
}

/**
 * The order to send in: a setlist that names a song still waiting to be
 * created goes right after that song (it can't hold a song the server
 * doesn't have yet). Everything else keeps its place.
 */
export function songsBeforeSetlists<M extends { type: string; payload?: any }>(work: M[]): M[] {
  const songAt = new Map<string, number>();
  work.forEach((m, i) => {
    if (m.type === 'create_song' && m.payload?.clientId) songAt.set(m.payload.clientId, i);
  });
  const after = new Map<number, M[]>();
  const out: M[] = [];
  work.forEach((m, i) => {
    if (m.type === 'create_setlist' || m.type === 'save_setlist') {
      const last = Math.max(-1, ...((m.payload?.songs ?? []) as QueuedSetlistSong[]).map((s) => songAt.get(s.song_id) ?? -1));
      if (last > i) {
        after.set(last, [...(after.get(last) ?? []), m]);
        return;
      }
    }
    out.push(m, ...(after.get(i) ?? []));
  });
  return out;
}
