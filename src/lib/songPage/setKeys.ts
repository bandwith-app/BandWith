import { asSongChart, keyLabel } from '@/lib/ireal';
import { foldSemitones, parseKey, transposeKey } from '@/lib/transpose';

/**
 * A key for one setlist only (setlist_songs.key, 330): the song keeps its own. Kept as the key itself, not as
 * a number of semitones, so the setlist stays in D whatever happens to the song's key later.
 */

/** The major key with the same notes: Am → C. */
const majorOf = (k: { pc: number; minor: boolean }) => k.pc + (k.minor ? 3 : 0);

/**
 * How far the setlist's key is from the song's, by the shortest way: +2, −3. 0: the song's own, or one of the two
 * has no key. A song in C labelled Am since, with the same chords, is as far as it was: one major and the other
 * minor, their notes are compared.
 */
export function setShift(inSet: string | null | undefined, own: string | null | undefined): number {
  const to = parseKey(inSet);
  const from = parseKey(own);
  if (!to || !from) return 0;
  return foldSemitones(to.minor === from.minor ? to.pc - from.pc : majorOf(to) - majorOf(from));
}

/** The same key, however it is written: A# and Bb; never C and Am, though their notes are the same. */
export function sameKey(a: string | null | undefined, b: string | null | undefined): boolean {
  const [x, y] = [parseKey(a), parseKey(b)];
  return !!x && !!y && x.pc === y.pc && x.minor === y.minor;
}

/** The key as it is said: the setlist's; the song's own, moved as far, when only one of them is minor ("D" for a song in Am: Bm). */
export function playedKeyOf(inSet: string | null | undefined, own: string): string {
  const n = setShift(inSet, own);
  if (!n) return own;
  return parseKey(inSet)!.minor === parseKey(own)!.minor ? inSet! : transposeKey(own, n);
}

/** The key to keep for a song moved by `n` in this setlist; null (nothing kept) back on its own, or with no key to move. */
export function setKeyAt(own: string | null | undefined, n: number): string | null {
  const by = foldSemitones(n);
  return by && own && parseKey(own) ? transposeKey(own, by) : null;
}

/** The song's own key: written, or the one its chart is in. */
export const ownKeyOf = (song: { key?: string | null; chord_chart?: unknown }): string | null => song.key?.trim() || keyLabel(asSongChart(song.chord_chart)?.key) || null;

/** A song's key, and how far it is from another's (the band's, for my version); as it is written when they have the same notes: Am, not C. */
export const farFrom = (key: string, from: string | null | undefined): { own: string; inSet: string } => ({ own: from && setShift(key, from) ? from : key, inSet: key });
