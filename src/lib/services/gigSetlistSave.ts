import { putSetlistKeys, replaceSetlistSongs } from './songs';

/**
 * The gig's setlist as the wizard loaded it: which setlist, its songs in play
 * order (with row ids). `id: null`: the gig had no setlist when it was opened.
 */
export type LoadedGigSetlist = { id: string | null; songs: { song_id: string; set_number: number; id?: string; /** The key it had here (330), null for the song's own; missing: not known. */ key?: string | null; set_name?: string | null; spare?: boolean | null }[] };

/** The setlist changed since it was loaded: nothing was written. */
export class SetlistConflictError extends Error {
  code = 'BW_SETLIST_CONFLICT';
  /** The setlist on the server has songs (233 review: the Edit rehearsal page says so only then). */
  hasSongs: boolean;
  constructor(hasSongs = false) {
    super('Someone else changed this setlist while you were editing.');
    this.hasSongs = hasSongs;
  }
}

/**
 * The editor never knew what the setlist held (233, L-A4): nothing was
 * written. A conflict, so the offline replay keeps the songs in the refused
 * list instead of dropping them.
 */
export class SetlistUnknownError extends SetlistConflictError {
  code = 'BW_SETLIST_UNKNOWN';
}

type PlayedSong = { song_id: string; set_number?: number; set_name?: string | null; spare?: boolean | null };
const sameSongs = (a: PlayedSong[], b: PlayedSong[]): boolean =>
  a.length === b.length && a.every((s, i) => s.song_id === b[i].song_id && (s.set_number ?? 1) === (b[i].set_number ?? 1)
    // Sent with marks, the stored ones must be these too (366).
    && (b[i].spare === undefined || ((a[i].set_name ?? null) === (b[i].set_name ?? null) && !!a[i].spare === !!b[i].spare)));

/** Only the keys that aren't what was loaded: one somebody else changed meanwhile, on a song left as it was, stays. */
function newKeys<S extends { song_id: string; key?: string | null }>(songs: S[], loaded: LoadedGigSetlist['songs']): S[] {
  const left = [...loaded];
  return songs.map((s) => {
    const at = left.findIndex((x) => x.song_id === s.song_id);
    const was = at < 0 ? undefined : left.splice(at, 1)[0].key;
    if (s.key === undefined || was === undefined || (was || null) !== (s.key || null)) return s;
    const { key: _same, ...rest } = s;
    return rest as S;
  });
}

/**
 * The gig wizard's save over the gig's existing setlist (online and the
 * offline replay). It keeps the setlist's own name, and with what the wizard
 * loaded it is written only while the setlist is still that (188): a newer
 * setlist from someone else is never overwritten.
 */
export async function saveExistingGigSetlist(
  setlistId: string,
  songs: { song_id: string; set_number: number; key?: string | null; set_name?: string | null; spare?: boolean | null }[],
  loaded?: LoadedGigSetlist | null
) {
  // No loaded version (an editor that never read the setlist, or a save
  // queued by an older build): the songs would replace all of it, unchecked.
  // Nothing written (233, L-A4).
  if (!loaded) throw new SetlistUnknownError();
  // The gig now links another setlist than the one loaded: A is never
  // written over B (Codex review #292 round 6). The gig had none when the
  // wizard opened and has one now (someone else's): the same (round 7, B3).
  // Nothing written.
  if (loaded.id !== setlistId) throw new SetlistConflictError();
  const sent = newKeys(songs, loaded.songs);
  // Marks sent are checked against the marks loaded, none included: another admin's new name is a conflict.
  const marked = songs.some((s) => s.spare !== undefined);
  const res = await replaceSetlistSongs(setlistId, sent, {
    expected: { songs: loaded.songs.map(({ key: _key, ...s }) => (marked ? { ...s, set_name: s.set_name ?? null, spare: !!s.spare } : s)) },
  });
  if (res.error) throw res.error;
  // Exactly this already: an earlier send of it went in and its answer was lost (final audit M2).
  // Changed from what was loaded, as far as anyone is told.
  if (res.conflict && sameSongs(res.conflict.songs ?? [], songs)) {
    // Its keys may not have gone with it.
    const keys = sent.some((s) => s.key !== undefined) ? await putSetlistKeys(setlistId, sent) : null;
    if (keys?.error) throw keys.error;
    return loaded.songs;
  }
  if (res.conflict) throw new SetlistConflictError((res.conflict.songs?.length ?? 0) > 0);
  return res.previous ?? [];
}

/**
 * "Only this date" (bw_move_rehearsal_date) gives the one-off its own copy of
 * the series' setlist, under a new id. The version the editor loaded follows
 * that copy (its songs are the series' own), or the save would be refused as
 * someone else's setlist (urgent 233 review). Nothing loaded stays so.
 */
export function loadedAfterMove<T extends LoadedGigSetlist | null | undefined>(loaded: T, setlistId: string | null): T {
  if (!loaded) return loaded;
  return { ...loaded, id: setlistId } as T;
}
