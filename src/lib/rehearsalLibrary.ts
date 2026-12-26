import { getSongs, getSetlists, getSetlistSongIds, type Song, type Setlist } from '@/lib/services/songs';

export interface RehearsalLibrary {
  songs: Song[];
  setlists: { setlist: Setlist; songIds: string[]; keys?: Record<string, string> }[];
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
 * (with every song's lyrics) per setlist (Supabase egress).
 */
export async function loadRehearsalLibrary(bandId: string): Promise<RehearsalLibrary> {
  const [songsRes, setlistsRes] = await Promise.all([
    getSongs(bandId, { columns: 'list' }),
    getSetlists(bandId),
  ]);
  const setlists = setlistsRes.data ?? [];
  const { data: ids, keys } = await getSetlistSongIds(setlists.map((s) => s.id));
  return {
    songs: songsRes.data ?? [],
    setlists: setlists.map((setlist) => ({ setlist, songIds: ids.get(setlist.id) ?? [], keys: keys?.get(setlist.id) })),
  };
}
