import { getCacheKey, getOfflineItem, setOfflineItem } from './storage';
import { sessionUserId } from '../sessionUser';
import { getSetlists, getSongs, type Setlist, type SetlistSong, type SetlistWithSongs, type Song } from '../services/songs';

/**
 * The band's repertoire kept on this device: every song with its lyrics and
 * chords, and every setlist with its order, so Repertoire opens with no
 * signal (partner, 12-11: it said "Songs 0"). Kept each time Repertoire loads
 * and by itself in the apps, every few hours (useRepertoirePrefetch). One copy per account and band, under the `bw:`
 * keys: a sign-out or a change of role wipes it.
 */
export interface KeptSetlist extends Setlist {
  /** Its songs in order, without the song data; missing when they weren't all read. */
  rows?: SetlistSong[];
  /** They couldn't be read last time: when these were (ms). */
  rowsAt?: number;
  /** How long each song this account can read lasts, archived ones too (setlistSeconds.ts). */
  lengths?: Record<string, number>;
}
export interface KeptRepertoire {
  songs: Song[];
  setlists: KeptSetlist[];
  /** Archived songs still in a setlist: out of the repertoire, but played. */
  archived?: Song[];
  /** When the server last gave it (ms). */
  savedAt: number;
}

const keyOf = (userId: string, bandId: string) => getCacheKey(userId, bandId, 'repertoire');

export async function readRepertoire(userId: string | null | undefined, bandId: string): Promise<KeptRepertoire | null> {
  if (!userId) return null;
  const v = await getOfflineItem<KeptRepertoire>(keyOf(userId, bandId)).catch(() => null);
  return v && Array.isArray(v.songs) && Array.isArray(v.setlists) ? v : null;
}

export async function keepRepertoire(userId: string | null | undefined, bandId: string, kept: KeptRepertoire): Promise<void> {
  // Signed out (or someone else) by now: nothing is left behind.
  if (!userId || (await sessionUserId()) !== userId) return;
  // A setlist whose songs couldn't be read this time keeps the ones it had here: older ones open, none don't.
  const before = !kept.archived || kept.setlists.some((s) => !s.rows) ? await readRepertoire(userId, bandId) : null;
  const had = new Map(before?.setlists.map((s) => [s.id, s]));
  const setlists = kept.setlists.map((s) => {
    const old = s.rows ? undefined : had.get(s.id);
    return old?.rows ? { ...s, rows: old.rows, lengths: old.lengths, rowsAt: old.rowsAt ?? before!.savedAt } : s;
  });
  await setOfflineItem(keyOf(userId, bandId), { ...kept, setlists, archived: kept.archived ?? before?.archived }).catch(() => undefined);
}

/** A setlist's rows after its order was saved: each song keeps what this setlist says of it (its note, who sings, its start). */
export const rowsInOrder = (setlistId: string, saved: readonly Partial<SetlistSong>[], before: readonly SetlistSong[] | undefined): SetlistSong[] =>
  saved.map((r, i) => ({ ...before?.find((x) => x.id === r.id), ...r, setlist_id: setlistId, position: i + 1 }) as SetlistSong);

/** The same, with when it was sent (another admin's order may come before the answer): newer than the rest of the repertoire, and than a gig's pack downloaded before it. */
export const savedOrder = (sl: KeptSetlist, saved: readonly Partial<SetlistSong>[] | undefined, at: number): Pick<KeptSetlist, 'rows' | 'rowsAt'> =>
  saved ? { rows: rowsInOrder(sl.id, saved, sl.rows), rowsAt: at } : { rows: undefined, rowsAt: undefined };

/** A kept setlist with its songs, as getSetlist gives it; null when it wasn't kept whole. */
export function keptSetlist(kept: KeptRepertoire | null, setlistId: string): (SetlistWithSongs & Pick<KeptSetlist, 'rowsAt'>) | null {
  const found = kept?.setlists.find((s) => s.id === setlistId);
  if (!kept || !found?.rows) return null;
  const { rows, ...setlist } = found;
  const songs = new Map([...(kept.archived ?? []), ...kept.songs].map((s) => [s.id, s]));
  return { ...setlist, songs: rows.map((r) => ({ ...r, song: songs.get(r.song_id) })) };
}

/** How old a kept repertoire may get before it is read again (when the app opens or comes back). */
export const REPERTOIRE_MAX_AGE_MS = 3 * 60 * 60 * 1000;

/** Reads the repertoire again when the kept one is 3 hours old (or missing). True when it was brought up to date. */
export async function refreshKeptRepertoire(userId: string, bandId: string, now = Date.now()): Promise<boolean> {
  const kept = await readRepertoire(userId, bandId);
  if (kept && now - kept.savedAt < REPERTOIRE_MAX_AGE_MS) return false;
  const [songs, setlists] = await Promise.all([getSongs(bandId), getSetlists(bandId, { withRows: true })]);
  // Without a setlist's songs it wouldn't open offline: asked again at the next chance, not in 3 hours.
  if (!songs.data || !setlists.data || setlists.data.some((s) => !(s as KeptSetlist).rows)) return false;
  const listed = new Set(songs.data.map((s) => s.id));
  const played = new Set((setlists.data as KeptSetlist[]).flatMap((s) => s.rows!.map((r) => r.song_id)).filter((id) => !listed.has(id)));
  // Not read: the ones kept before stay.
  const all = played.size > 0 ? (await getSongs(bandId, { status: 'archived' })).data : [];
  await keepRepertoire(userId, bandId, { songs: songs.data, setlists: setlists.data, archived: all?.filter((s) => played.has(s.id)), savedAt: now });
  return true;
}

/** The songs of the kept repertoire, counted as Home counts them (archived left out). null: nothing kept. */
export async function keptSongCounts(userId: string | null | undefined, bandId: string): Promise<{ all: number; ready: number; learning: number } | null> {
  const kept = await readRepertoire(userId, bandId).catch(() => null);
  if (!kept) return null;
  const songs = kept.songs.filter((s) => s.status !== 'archived');
  const having = (status: string) => songs.filter((s) => s.status === status).length;
  return { all: songs.length, ready: having('ready'), learning: having('learning') };
}
