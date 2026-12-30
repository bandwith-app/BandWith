/**
 * A saved setlist (setlist_songs rows) as the gig wizard edits it: one entry
 * per set, songs in their saved order.
 */
import { ownKeyOf, playedKeyOf, setShift } from '@/lib/songPage/setKeys';
import { newRowKey } from '@/lib/uuid';
import { groupSets } from '@/lib/setMarks';

export interface WizardSetSong {
  uid: string;
  title: string;
  artist: string;
  songId: string;
  /** The key its setlist plays it in (330); none: the song's own. */
  key?: string;
  /** What its row says: the key it is played in and, moved, the song's own. */
  songKey?: string;
  ownKey?: string;
}

export interface WizardSet {
  uid: string;
  title: string;
  songs: WizardSetSong[];
  name?: string;
  spare?: boolean;
}

export interface SavedSetlistSong {
  song_id: string;
  set_number?: number | null;
  position?: number | null;
  key?: string | null;
  set_name?: string | null;
  spare?: boolean | null;
  song?: { title?: string | null; artist?: string | null; key?: string | null; chord_chart?: unknown } | null;
}

/** Groups the rows by set (1, 2, …) and keeps each set's saved order. */
export function setsFromSetlistSongs(rows: SavedSetlistSong[], setTitle: (n: number) => string): WizardSet[] {
  const saved = rows.filter((row) => row?.song_id);
  return groupSets(saved, (row) => ({ n: row.set_number && row.set_number >= 1 ? Math.floor(row.set_number) : 1, name: row.set_name, spare: row.spare }))
    .map(({ n, items: songs, name, spare }) => ({
      uid: newRowKey(`set-${n}`),
      title: setTitle(n),
      ...(name ? { name } : {}),
      ...(spare ? { spare: true } : {}),
      songs: [...songs]
        .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
        .map((s) => {
          const own = s.song ? ownKeyOf(s.song) : null;
          const moved = setShift(s.key, own) !== 0;
          const played = moved ? playedKeyOf(s.key, own!) : own;
          return {
          uid: newRowKey('song'),
          title: s.song?.title || 'Untitled',
          artist: s.song?.artist || '',
          songId: s.song_id,
          ...(s.key ? { key: s.key } : {}),
          ...(played ? { songKey: played } : {}),
          ...(moved ? { ownKey: own! } : {}),
          };
        }),
    }));
}

/** Songs across all sets. */
export function setSongCount(sets: { songs?: unknown[] }[]): number {
  return sets.reduce((n, s) => n + (s.songs?.length ?? 0), 0);
}

/** Takes the given songs out of every set (sets themselves stay). */
export function removeSongsFromSets<T extends { songs?: { songId?: string }[] }>(sets: T[], songIds: string[]): T[] {
  if (songIds.length === 0) return sets;
  const drop = new Set(songIds);
  return sets.map((s) => ({ ...s, songs: (s.songs || []).filter((sg) => !sg.songId || !drop.has(sg.songId)) }));
}
