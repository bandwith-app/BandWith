import { songFromRow, type LiveSong } from '../livePack';
import { keptSetlist, readRepertoire } from './repertoire';

/**
 * A gig's setlist for Live out of the band's kept repertoire: the apps keep every song and setlist by
 * themselves, so a gig that was never opened with a signal still has its songs on the phone. Its live
 * pack, when there is one, comes first (it has my notes, my files and the band's too). Null when the
 * setlist wasn't kept with its songs; empty when it has none.
 */
/** Songs added with no signal: with their lyrics and chords, as the repertoire kept on this device has them. */
export async function withKeptSongs(songs: LiveSong[], userId: string | null | undefined, bandId: string | null | undefined): Promise<LiveSong[]> {
  const bare = (s: LiveSong) => !s.id && !!s.songId;
  if (!bandId || !songs.some(bare)) return songs;
  const byId = new Map((await readRepertoire(userId, bandId))?.songs.map((x) => [x.id, x]));
  return songs.map((s) => {
    const song = bare(s) ? byId.get(s.songId!) : undefined;
    return song ? songFromRow({ song_id: s.songId, set_number: s.setNumber, song }, s.title) : s;
  });
}

export async function keptLiveSetlist(
  userId: string | null | undefined,
  bandId: string,
  setlistId: string,
  unknownTitle: string,
): Promise<{ songs: LiveSong[]; savedAt: string } | null> {
  const kept = await readRepertoire(userId, bandId);
  const setlist = keptSetlist(kept, setlistId);
  if (!kept || !setlist) return null;
  const rows = [...(setlist.songs ?? [])].sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position);
  return { songs: rows.map((r) => songFromRow(r, unknownTitle)), savedAt: new Date(kept.savedAt).toISOString() };
}
