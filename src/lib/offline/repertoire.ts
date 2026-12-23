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
}
export interface KeptRepertoire {
  songs: Song[];
  setlists: KeptSetlist[];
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
  const before = kept.setlists.some((s) => !s.rows) ? await readRepertoire(userId, bandId) : null;
  const rowsOf = new Map(before?.setlists.map((s) => [s.id, s.rows]));
  const setlists = before ? kept.setlists.map((s) => (s.rows || !rowsOf.get(s.id) ? s : { ...s, rows: rowsOf.get(s.id) })) : kept.setlists;
  await setOfflineItem(keyOf(userId, bandId), { ...kept, setlists }).catch(() => undefined);
}

/** A kept setlist with its songs, as getSetlist gives it; null when it wasn't kept whole. */
export function keptSetlist(kept: KeptRepertoire | null, setlistId: string): SetlistWithSongs | null {
  const found = kept?.setlists.find((s) => s.id === setlistId);
  if (!kept || !found?.rows) return null;
  const { rows, ...setlist } = found;
  const songs = new Map(kept.songs.map((s) => [s.id, s]));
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
  await keepRepertoire(userId, bandId, { songs: songs.data, setlists: setlists.data, savedAt: now });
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
