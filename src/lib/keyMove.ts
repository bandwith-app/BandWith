/**
 * The key was changed where the song has chords (walk 2-D2): how far the words and the chart each have to
 * move to be in the new one. 0: that part is there already, or has no chords. Pure.
 */
import type { SongChart } from './ireal';
import { isChordToken } from './lyrics';
import { guessKey, keyName, songChords } from './songFormat';
import { foldSemitones, parseKey } from './transpose';

export interface KeyMove {
  words: number;
  chart: number;
  /** The key the chords are in. */
  from: string;
}

type Key = NonNullable<ReturnType<typeof parseKey>>;
const majorTonic = (k: { pc: number; minor: boolean }) => (k.minor ? (k.pc + 3) % 12 : k.pc);

// A chart stored with holes (a null bar, a section with none) is read as far as it goes.
export const chartChords = (chart: SongChart | null | undefined): string[] =>
  [...new Set(chart?.sections?.flatMap((s) => s?.bars?.flatMap((b) => b?.chords ?? []) ?? []) ?? [])].filter((c) => typeof c === 'string' && isChordToken(c));

/** How far these chords are from `to`: by what they sound like, else by the key they were in. */
function shiftOf(chords: string[], was: Key | null, to: Key): number {
  if (!chords.length) return 0;
  const guess = guessKey(chords);
  if (guess && guess.fit >= 0.6) return foldSemitones(majorTonic(to) - majorTonic(guess));
  if (!was) return 0;
  return foldSemitones(was.minor === to.minor ? to.pc - was.pc : majorTonic(to) - majorTonic(was));
}

/** `was`: the key the chords were written in (the song's before this change), when it had one. */
export function keyMove(key: string | null | undefined, was: string | null | undefined, lyrics: string, chart: SongChart | null | undefined): KeyMove | null {
  const to = parseKey(key);
  const before = parseKey(was);
  if (!to || (before && before.pc === to.pc && before.minor === to.minor)) return null;
  const words = shiftOf(songChords(lyrics), before, to);
  const bars = shiftOf(chartChords(chart), before, to);
  if (!words && !bars) return null;
  const guess = guessKey(songChords(lyrics).length ? songChords(lyrics) : chartChords(chart));
  const from = (before ? was! : (guess && keyName(guess.pc, guess.minor)) || chartChords(chart)[0] || songChords(lyrics)[0]).trim();
  return { words, chart: bars, from };
}
