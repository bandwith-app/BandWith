// The key a song is played in on /deputy.html, said as the app says it (KeyTag): "D +2".
import { keyLabel, keyText } from '../lib/ireal';
import { setShift } from '../lib/songPage/setKeys';
import { semitoneLabel } from '../lib/transpose';
import { fill, type DeputyStrings } from './strings';

/** `by`: how far from the song's own key ("+2", "−3"), with `spoken`, the same in words; both only when it is in another. */
export function playedKey(song: { key?: string | null; own_key?: string | null }, S: DeputyStrings): { key: string; by?: string; spoken?: string } | null {
  const key = keyText(song.key ?? undefined);
  if (!key) return null;
  const own = keyLabel(song.own_key ?? undefined);
  const n = setShift(keyLabel(song.key ?? undefined), own);
  if (!n) return { key };
  const up = n > 0;
  const words = Math.abs(n) === 1 ? (up ? S.keyUpOne : S.keyDownOne) : up ? S.keyUp : S.keyDown;
  return { key, by: semitoneLabel(n), spoken: fill(words, { key, n: String(Math.abs(n)), own: keyText(own)! }) };
}
