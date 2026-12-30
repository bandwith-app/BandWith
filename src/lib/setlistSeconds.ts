import { durationLabel } from '@/lib/gigDuration';
import { inPlay } from '@/lib/setMarks';
import type { KeptSetlist } from '@/lib/offline/repertoire';

/**
 * What a list says of a setlist: its songs and how long they are, counted from the songs as they are now (a
 * song's length can change after the setlists were read), by the rule its page has too: a song this person
 * can't read isn't shown there, and isn't counted here; one archived is shown, played and counted.
 */
export function setlistShown(setlist: KeptSetlist, songs: ReadonlyMap<string, { duration_seconds?: number | null }>): { count: number; seconds: number } {
  const { lengths } = setlist;
  // The Spares are in neither (366).
  const rows = setlist.rows && inPlay(setlist.rows.map((r) => ({ ...r, setNumber: r.set_number })));
  const last = (id: string): number | undefined => {
    const song = songs.get(id);
    return song ? song.duration_seconds || 0 : lengths?.[id];
  };
  const each = rows?.map((r) => last(r.song_id));
  // Its songs weren't read, or it was kept before which ones could be read was: as it was counted then.
  if (!each || (!lengths && each.some((x) => x === undefined))) return { count: setlist.song_count ?? 0, seconds: setlist.total_duration_seconds ?? 0 };
  const known = each.filter((x) => x !== undefined);
  return { count: known.length, seconds: known.reduce((a, b) => a + b, 0) };
}

/** "6 songs · 1 h 5 min": the line under a setlist's name, wherever setlists are listed. */
export const setlistLine = ({ count, seconds }: { count: number; seconds: number }, t: (s: string, v?: Record<string, string | number>) => string): string =>
  `${count === 1 ? t('{count} song', { count: 1 }) : t('{count} songs', { count })}${seconds ? ` · ${durationLabel(Math.round(seconds / 60), t)}` : ''}`;
