import { getSongs, getSetlists, getSetlistSongIds, type Song, type Setlist } from '@/lib/services/songs';
import { readRepertoire } from '@/lib/offline/repertoire';
import { firstKeys } from '@/lib/services/rehearsalSubs';
import { sessionUserId } from '@/lib/sessionUser';

export interface RehearsalLibrary {
  songs: Song[];
  /** `unread`: its songs can't be read now, and were never kept here. `savedAt`: they are older than the rest of the copy. */
  setlists: { setlist: Setlist; songIds: string[]; keys?: Record<string, string>; unread?: boolean; savedAt?: number }[];
  /** Read from the copy on this device: when it was made (ms). */
  savedAt?: number;
  /** Nothing could be read, here or from the server. */
  unread?: boolean;
}

/**
 * The rows of a new rehearsal's setlist: the songs of the saved setlists put together, then the ones picked one by
 * one, each once, in the key of the setlist it came from (330): the band rehearses what it will play.
 */
export function rehearsalRows(data: {
  setlistSnapshotFinal?: { songs?: { songId: string; setKey?: string | null }[] } | null;
  setlist?: { id?: string; songId?: string; type?: string; setKey?: string | null }[] | null;
}): { song_id: string; position: number; set_number: number; key?: string }[] {
  const rows = new Map<string, string | null | undefined>();
  for (const s of data.setlistSnapshotFinal?.songs ?? []) if (s.songId && !rows.has(s.songId)) rows.set(s.songId, s.setKey);
  for (const s of data.setlist ?? []) {
    const id = s?.songId || s?.id;
    if ((s?.type ?? 'song') === 'song' && typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) && !rows.has(id)) rows.set(id, s.setKey);
  }
  return [...rows].map(([song_id, key], position) => ({ song_id, position, set_number: 1, ...(key ? { key } : {}) }));
}

/**
 * Songs and setlists for the rehearsal wizard. It shows titles, durations and
 * genres only, so songs come without lyrics/charts/notes, and the setlists'
 * running orders come from one ids-only query instead of one full setlist
 * (with every song's lyrics) per setlist (Supabase egress). What can't be read (no signal) comes from the
 * repertoire kept on the device, with its day; what isn't there either says so.
 */
export async function loadRehearsalLibrary(bandId: string): Promise<RehearsalLibrary> {
  const [songsRes, setlistsRes] = await Promise.all([
    getSongs(bandId, { columns: 'list' }),
    getSetlists(bandId),
  ]);
  const setlists = setlistsRes.data ?? [];
  const { data: ids, keys, error } = await getSetlistSongIds(setlists.map((s) => s.id));
  const failed = !songsRes.data || !setlistsRes.data || !!error;
  const kept = failed ? await readRepertoire(await sessionUserId().catch(() => null), bandId) : null;
  return {
    ...(kept ? { savedAt: kept.savedAt } : failed && !songsRes.data ? { unread: true } : {}),
    songs: songsRes.data ?? kept?.songs.filter((s) => s.status !== 'archived') ?? [],
    setlists: (setlistsRes.data ?? kept?.setlists ?? []).map((setlist) => {
      if (setlistsRes.data && !error) return { setlist, songIds: ids.get(setlist.id) ?? [], keys: keys?.get(setlist.id) };
      const { rows, rowsAt } = kept?.setlists.find((s) => s.id === setlist.id) ?? {};
      return rows
        ? { setlist, songIds: rows.map((r) => r.song_id), keys: firstKeys(rows), ...(rowsAt && kept && rowsAt < kept.savedAt ? { savedAt: rowsAt } : {}) }
        : { setlist, songIds: [], unread: true };
    }),
  };
}
