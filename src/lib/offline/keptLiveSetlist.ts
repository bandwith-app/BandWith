import { songFromRow, type LivePack, type LiveSong } from '../livePack';
import { bar1For } from '../trackBar1';
import { withSetMarks } from '../setMarks';
import { keptSetlist, readRepertoire } from './repertoire';

const BARE = ['songId', 'setNumber', 'setName', 'spare', 'title', 'artist'];
/** Added with no signal: only its name is known. A song of the setlist just moved has everything of its own (this gig's note, who sings), and keeps it. */
const bare = (s: LiveSong) => !!s.songId && Object.entries(s).every(([k, v]) => v === undefined || BARE.includes(k));

/** Songs added with no signal: with their lyrics and chords, as the repertoire kept on this device has them. */
export async function withKeptSongs(songs: LiveSong[], userId: string | null | undefined, bandId: string | null | undefined): Promise<LiveSong[]> {
  if (!bandId || !songs.some(bare)) return songs;
  const byId = new Map((await readRepertoire(userId, bandId))?.songs.map((x) => [x.id, x]));
  return songs.map((s) => {
    const song = bare(s) ? byId.get(s.songId!) : undefined;
    return song ? songFromRow({ song_id: s.songId, set_number: s.setNumber, set_name: s.setName, spare: s.spare, song }, s.title) : s;
  });
}

/**
 * A gig's setlist for Live out of the band's kept repertoire: the apps keep every song and setlist by
 * themselves, so a gig that was never opened with a signal still has its songs on the phone. Its live
 * pack, when there is one, comes first (it has my notes, my files and the band's too). Null when the
 * setlist wasn't kept with its songs; empty when it has none.
 */
export async function keptLiveSetlist(
  userId: string | null | undefined,
  bandId: string,
  setlistId: string,
  unknownTitle: string,
): Promise<{ songs: LiveSong[]; savedAt: string; whole: boolean } | null> {
  const kept = await readRepertoire(userId, bandId);
  const setlist = keptSetlist(kept, setlistId);
  if (!kept || !setlist) return null;
  const rows = [...(setlist.songs ?? [])].sort((a, b) => (a.set_number ?? 1) - (b.set_number ?? 1) || a.position - b.position);
  return { songs: withSetMarks(rows.map((r) => songFromRow(r, unknownTitle))), savedAt: new Date(setlist.rowsAt ?? kept.savedAt).toISOString(), whole: rows.every((r) => !!r.song) };
}

const at = (iso: string | undefined): number => Date.parse(iso ?? '') || 0;

/** The repertoire's copy has no tempo map (too big to read for every song): the pack's, for the recording it was made on. */
const withTempoOf = (pack: LiveSong[], songs: LiveSong[]): LiveSong[] => {
  const maps = new Map(pack.filter((s) => s.songId && s.tempoMap).map((s) => [s.songId, s.tempoMap]));
  return songs.map((s) => {
    const tempoMap = maps.get(s.songId);
    if (!tempoMap || s.tempoMap) return s;
    return { ...s, tempoMap, firstDownbeatMs: bar1For(tempoMap, s.firstDownbeatMs ?? null, s.audio) ?? undefined };
  });
};
const order = (songs: LiveSong[]) => songs.map((s) => `${s.setNumber ?? 1}:${s.songId}:${s.setName ?? ''}${s.spare ? ':spare' : ''}`).join();
type PackSongs = Pick<LivePack, 'setlistId' | 'songs' | 'savedAt' | 'rowsAt'>;

/**
 * The gig's songs on this device: its live pack's, which has everything. Only when the setlist changed
 * since (other songs or another order, read after it), the repertoire's. My notes and files are the pack's either way.
 */
export async function savedLiveSongs(
  pack: PackSongs | null,
  ...[userId, bandId, setlistId, unknownTitle]: Parameters<typeof keptLiveSetlist>
): Promise<{ songs: LiveSong[]; savedAt: string } | null> {
  const own = pack?.setlistId === setlistId ? pack : null;
  const kept = bandId ? await keptLiveSetlist(userId, bandId, setlistId, unknownTitle).catch(() => null) : null;
  if (!own) return kept;
  return kept?.whole && changedSince(own, kept) ? { ...kept, songs: withTempoOf(own.songs, kept.songs) } : own;
}
const changedSince = (pack: PackSongs, kept: { songs: LiveSong[]; savedAt: string }): boolean =>
  at(kept.savedAt) > at(pack.rowsAt ?? pack.savedAt) && order(kept.songs) !== order(pack.songs);

/** The songs of the setlist changed after this pack was downloaded? */
export async function packIsBehind(pack: PackSongs, userId: string, bandId: string): Promise<boolean> {
  const kept = await keptLiveSetlist(userId, bandId, pack.setlistId, '').catch(() => null);
  return !!kept && changedSince(pack, kept);
}
