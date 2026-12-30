/**
 * The sets of a setlist as the editors hold them (gig overview, gig form,
 * Repertoire): each set a block of songs, edited the same way everywhere
 * (12-11, simpler sets). A song is in a setlist once, so adding it to another
 * set moves it there. The Spares (366) are a block too, always the last.
 */
import { sparesLast, type SetMarks } from './setMarks';

export interface BlockSong {
  uid: string;
  songId?: string;
}

export interface SetBlock<S extends BlockSong = BlockSong> extends SetMarks {
  uid: string;
  songs?: S[];
}

/** The Spares before there are any: where songs are added or moved to make them. */
export const NEW_SPARES = 'new-spares' as const;

/** A new set, before the Spares. */
export function addBlock<B extends SetMarks>(sets: B[], block: B): B[] {
  return sparesLast([...sets, block]);
}

/**
 * Adds songs at the end of one set (none or an unknown one: the first that
 * isn't the Spares; none yet: a new one from `newSet`). A song already in another set moves
 * here and keeps its own entry (its stored row, singers, notes); one already
 * in this set stays where it is.
 */
export function addSongsToSet<S extends BlockSong, B extends SetBlock<S>>(
  sets: B[],
  setUid: string | null,
  incoming: S[],
  newSet: () => B,
): B[] {
  if (setUid === NEW_SPARES) {
    const spares = sets.find((s) => s.spare) ?? { ...newSet(), songs: [], spare: true };
    const list = sets.includes(spares) ? sets : [...sets, spares];
    const next = addSongsToSet<S, B>(list, spares.uid, incoming, newSet);
    // Nothing picked: no Spares.
    return next === list ? sets : next;
  }
  const asked = setUid ? sets.find((s) => s.uid === setUid) : undefined;
  const base = asked || sets.some((s) => !s.spare) ? sets : addBlock(sets, newSet());
  const target = asked || base.find((s) => !s.spare)!;
  const inTarget = new Set((target.songs || []).map((sg) => sg.songId).filter(Boolean));
  const wanted = incoming.filter((sg) => sg.songId && !inTarget.has(sg.songId));
  if (wanted.length === 0) return base;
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
 * songs move between sets often); NEW_SPARES moves it to the Spares, made if
 * there are none (366). Unknown song or set, or the same set: unchanged.
 */
export function moveSongToSet<S extends BlockSong, B extends SetBlock<S>>(
  sets: B[],
  songUid: string,
  toSetUid: string | null,
  newSet: () => B,
): B[] {
  const from = sets.find((s) => (s.songs || []).some((sg) => sg.uid === songUid));
  if (!from || toSetUid === from.uid) return sets;
  if (toSetUid === NEW_SPARES) {
    const spares = sets.find((s) => s.spare);
    if (spares) return moveSongToSet<S, B>(sets, songUid, spares.uid, newSet);
    const made = { ...newSet(), songs: [] as S[], spare: true };
    return moveSongToSet<S, B>([...sets, made], songUid, made.uid, newSet);
  }
  const target = toSetUid ? sets.find((s) => s.uid === toSetUid) : undefined;
  if (toSetUid && !target) return sets;
  const song = (from.songs || []).find((sg) => sg.uid === songUid)!;
  const out = sets.map((s) => (s.uid === from.uid ? { ...s, songs: (s.songs || []).filter((sg) => sg.uid !== songUid) } : s));
  if (target) return out.map((s) => (s.uid === target.uid ? { ...s, songs: [...(s.songs || []), song] } : s));
  return addBlock(out, { ...newSet(), songs: [song] });
}

/** The set one place up (-1) or down (+1); unchanged at the ends, and the Spares stay at the foot. */
export function moveSet<B extends { uid: string; spare?: boolean }>(sets: B[], setUid: string, delta: -1 | 1): B[] {
  const i = sets.findIndex((s) => s.uid === setUid);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= sets.length || sets[i].spare || sets[j].spare) return sets;
  const next = [...sets];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

/** Takes a set out, with its songs (they stay in the library). */
export function removeSet<B extends { uid: string }>(sets: B[], setUid: string): B[] {
  return sets.filter((s) => s.uid !== setUid);
}

/**
 * The picker closed: the set "New set" made for it (`made`) goes if nothing was
 * put in it, and Spares left empty go too. Unchanged: the same list.
 */
export function dropUnfilled<B extends { uid: string; spare?: boolean; songs?: readonly unknown[] }>(sets: B[], made: string | null): B[] {
  const next = sets.filter((s) => (s.songs?.length ?? 0) > 0 || (!s.spare && s.uid !== made));
  return next.length === sets.length ? sets : next;
}

/** For the song picker: each song's set ("Set 1"), leaving out the set songs are added to. */
export function setNamesBySong<S extends BlockSong>(
  sets: SetBlock<S>[],
  exceptUid: string | null,
  name: (n: number, index: number) => string,
): Record<string, string> {
  const out: Record<string, string> = {};
  sets.forEach((s, i) => {
    if (s.uid === exceptUid) return;
    for (const sg of s.songs || []) if (sg.songId && !(sg.songId in out)) out[sg.songId] = name(i + 1, i);
  });
  return out;
}

/**
 * Something taken out, back where it was: after what came before it, or before what came after it, among
 * those still there. `was`: the list as it was before.
 */
export function putBack<T extends { uid: string }>(list: T[], item: T, was: readonly { uid: string }[]): T[] {
  if (list.some((x) => x.uid === item.uid)) return list;
  const at = was.findIndex((x) => x.uid === item.uid);
  const here = (x: { uid: string }) => list.findIndex((y) => y.uid === x.uid);
  const before = was.slice(0, Math.max(at, 0)).reverse().map(here).find((i) => i >= 0);
  const after = at < 0 ? undefined : was.slice(at + 1).map(here).find((i) => i >= 0);
  const to = before !== undefined ? before + 1 : after ?? list.length;
  return [...list.slice(0, to), item, ...list.slice(to)];
}

/** Undo of Remove song: back in its set, at its place (the set comes back too if it left meanwhile). `was`: the sets before. */
export function putSongBack<S extends BlockSong, B extends SetBlock<S>>(sets: B[], songUid: string, was: B[]): B[] {
  const from = was.find((s) => (s.songs || []).some((sg) => sg.uid === songUid));
  if (!from || sets.some((s) => (s.songs || []).some((sg) => sg.uid === songUid))) return sets;
  const song = (from.songs || []).find((sg) => sg.uid === songUid)!;
  if (!sets.some((s) => s.uid === from.uid)) return putBack(sets, { ...from, songs: [song] }, was);
  return sets.map((s) => (s.uid === from.uid ? { ...s, songs: putBack(s.songs || [], song, from.songs || []) } : s));
}

/** Undo of Remove set: the whole set at its place, but for the songs that came back meanwhile in another one. */
export function putSetBack<S extends BlockSong, B extends SetBlock<S>>(sets: B[], setUid: string, was: B[]): B[] {
  const set = was.find((s) => s.uid === setUid);
  if (!set) return sets;
  const here = new Set(sets.flatMap((s) => (s.songs || []).map((sg) => sg.uid)));
  const songs = (set.songs || []).filter((sg) => !here.has(sg.uid));
  if (!sets.some((s) => s.uid === setUid)) return putBack(sets, { ...set, songs }, was);
  return songs.reduce((out, sg) => putSongBack<S, B>(out, sg.uid, was), sets);
}
