import { asSongChart, keyLabel } from '@/lib/ireal';
import { foldSemitones, parseKey, transposeKey } from '@/lib/transpose';

/**
 * A key for one setlist only (setlist_songs.key, 330): the song keeps its own. Kept as the key itself, not as
 * a number of semitones, so the setlist stays in D whatever happens to the song's key later.
 */

/** How far the setlist's key is from the song's, by the shortest way: +2, −3. 0: the song's own, or one of the two has no key. */
export function setShift(inSet: string | null | undefined, own: string | null | undefined): number {
  const to = parseKey(inSet);
  const from = parseKey(own);
  return to && from ? foldSemitones(to.pc - from.pc) : 0;
}

/** The key to keep for a song moved by `n` in this setlist; null (nothing kept) back on its own, or with no key to move. */
export function setKeyAt(own: string | null | undefined, n: number): string | null {
  const by = foldSemitones(n);
  return by && own && parseKey(own) ? transposeKey(own, by) : null;
}

/** The song's own key: written, or the one its chart is in. */
export const ownKeyOf = (song: { key?: string | null; chord_chart?: unknown }): string | null => song.key?.trim() || keyLabel(asSongChart(song.chord_chart)?.key) || null;
