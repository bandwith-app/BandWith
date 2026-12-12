/**
 * The sets of a setlist as the editors hold them (gig overview, gig form,
 * Repertoire): each set a block of songs, edited the same way everywhere
 * (12-11, simpler sets). A song is in a setlist once, so adding it to another
 * set moves it there.
 */

export interface BlockSong {
  uid: string;
  songId?: string;
}

export interface SetBlock<S extends BlockSong = BlockSong> {
  uid: string;
  songs?: S[];
}

/**
 * Adds songs at the end of one set (none or an unknown one: the first; no
 * sets yet: a new one from `newSet`). A song already in another set moves
 * here and keeps its own entry (its stored row, singers, notes); one already
 * in this set stays where it is.
 */
export function addSongsToSet<S extends BlockSong, B extends SetBlock<S>>(
  sets: B[],
  setUid: string | null,
  incoming: S[],
  newSet: () => B,
): B[] {
  const base = sets.length > 0 ? sets : [newSet()];
  const target = (setUid && base.find((s) => s.uid === setUid)) || base[0];
  const inTarget = new Set((target.songs || []).map((sg) => sg.songId).filter(Boolean));
  const wanted = incoming.filter((sg) => sg.songId && !inTarget.has(sg.songId));
  if (wanted.length === 0) return sets.length > 0 ? sets : base;
  const wantedIds = new Set(wanted.map((sg) => sg.songId));

  // Taken out of the other sets, first occurrence kept to move here.
  const moved = new Map<string, S>();
  const rest = base.map((s) => {
    if (s.uid === target.uid) return s;
    const songs = s.songs || [];
    if (!songs.some((sg) => sg.songId && wantedIds.has(sg.songId))) return s;
    return {
      ...s,
      songs: songs.filter((sg) => {
        if (!sg.songId || !wantedIds.has(sg.songId)) return true;
        if (!moved.has(sg.songId)) moved.set(sg.songId, sg);
        return false;
      }),
    };
  });
  const added = wanted.map((sg) => moved.get(sg.songId!) ?? sg);
  return rest.map((s) => (s.uid === target.uid ? { ...s, songs: [...(s.songs || []), ...added] } : s));
}

/**
 * Moves one song (by its row uid) to the end of another set, keeping its own
 * entry; `toSetUid` null makes a new set at the end for it (owner 12-12:
 * songs move between sets often). Unknown song or set, or the same set:
 * unchanged.
 */
export function moveSongToSet<S extends BlockSong, B extends SetBlock<S>>(
  sets: B[],
  songUid: string,
  toSetUid: string | null,
  newSet: () => B,
): B[] {
  const from = sets.find((s) => (s.songs || []).some((sg) => sg.uid === songUid));
  if (!from || toSetUid === from.uid) return sets;
  const target = toSetUid ? sets.find((s) => s.uid === toSetUid) : undefined;
  if (toSetUid && !target) return sets;
  const song = (from.songs || []).find((sg) => sg.uid === songUid)!;
  const out = sets.map((s) => (s.uid === from.uid ? { ...s, songs: (s.songs || []).filter((sg) => sg.uid !== songUid) } : s));
  if (target) return out.map((s) => (s.uid === target.uid ? { ...s, songs: [...(s.songs || []), song] } : s));
  return [...out, { ...newSet(), songs: [song] }];
}

/** The set one place up (-1) or down (+1); unchanged at the ends. */
export function moveSet<B extends { uid: string }>(sets: B[], setUid: string, delta: -1 | 1): B[] {
  const i = sets.findIndex((s) => s.uid === setUid);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= sets.length) return sets;
  const next = [...sets];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Takes a set out, with its songs (they stay in the library). */
export function removeSet<B extends { uid: string }>(sets: B[], setUid: string): B[] {
  return sets.filter((s) => s.uid !== setUid);
}

/** For the song picker: each song's set ("Set 1"), leaving out the set songs are added to. */
export function setNamesBySong<S extends BlockSong>(
  sets: SetBlock<S>[],
  exceptUid: string | null,
  name: (n: number) => string,
): Record<string, string> {
  const out: Record<string, string> = {};
  sets.forEach((s, i) => {
    if (s.uid === exceptUid) return;
    for (const sg of s.songs || []) if (sg.songId && !(sg.songId in out)) out[sg.songId] = name(i + 1);
  });
  return out;
}
