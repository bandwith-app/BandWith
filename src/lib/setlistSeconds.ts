import type { KeptSetlist } from '@/lib/offline/repertoire';

/**
 * How long a listed setlist is. Its total was counted when the list was read, and a song's length can
 * change after that (its recording is added): counted from the songs as they are now when they are all here.
 */
export function setlistSeconds(setlist: KeptSetlist, songs: ReadonlyMap<string, { duration_seconds?: number | null }>): number {
  const { rows } = setlist;
  if (!rows || rows.length !== (setlist.song_count ?? 0) || rows.some((r) => !songs.has(r.song_id))) return setlist.total_duration_seconds ?? 0;
  return rows.reduce((sum, r) => sum + (songs.get(r.song_id)?.duration_seconds || 0), 0);
}
