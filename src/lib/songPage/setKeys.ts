import { foldSemitones, parseKey, transposeKey } from '@/lib/transpose';

/**
 * A key for one setlist only: the song keeps its own. Kept as the key itself, not as a number of semitones,
 * so the setlist stays in D whatever happens to the song's key later.
 */
export type SetKeys = Record<string, string>;
interface Keyed { id: string; key?: string | null }

/** How far the setlist's key is from the song's, by the shortest way: +2, −3. 0: the song's own. */
export function shiftIn(keys: SetKeys, s: Keyed): number {
  const to = parseKey(keys[s.id]), own = parseKey(s.key);
  return to && own ? foldSemitones(to.pc - own.pc) : 0;
}
/** One song moved in this setlist. Back on its own key, nothing is kept. */
export function withShift(keys: SetKeys, s: Keyed, n: number): SetKeys {
  const { [s.id]: _was, ...rest } = keys, by = foldSemitones(n);
  return by && s.key && parseKey(s.key) ? { ...rest, [s.id]: transposeKey(s.key, by) } : rest;
}
