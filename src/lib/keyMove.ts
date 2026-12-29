/**
 * The key was changed where the song has chords (walk 2-D2): how far the words and the chart each have to
 * move to be in the new one. 0: that part is there already, or has no chords. Pure.
 */
import type { SongChart } from './ireal';
import { isChordToken } from './lyrics';
import { guessKey, keyName, playedChords, restsOn, songChords } from './songFormat';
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
const chartPlayed = (chart: SongChart | null | undefined): string[] =>
  (chart?.sections?.flatMap((s) => s?.bars?.flatMap((b) => b?.chords ?? []) ?? []) ?? []).filter((c) => typeof c === 'string' && isChordToken(c));
export const chartChords = (chart: SongChart | null | undefined): string[] => [...new Set(chartPlayed(chart))];

/**
 * How far these chords (each time one is played) are from `to`: from the key they were in when they rest on its
 * home chord, none when they rest on `to`'s, else by what they sound like.
 */
function shiftOf(played: string[], was: Key | null, to: Key): number {
  if (!played.length) return 0;
  const apart = (k: Key) => foldSemitones(k.minor === to.minor ? to.pc - k.pc : majorTonic(to) - majorTonic(k));
  if (was && restsOn(played, was)) return apart(was);
  if (restsOn(played, to)) return 0;
  const guess = guessKey([...new Set(played)]);
  if (guess && guess.fit >= 0.6) return foldSemitones(majorTonic(to) - majorTonic(guess));
  return was ? apart(was) : 0;
}

/** `was`: the key the chords were written in (the song's before this change), when it had one. */
export function keyMove(key: string | null | undefined, was: string | null | undefined, lyrics: string, chart: SongChart | null | undefined): KeyMove | null {
  const to = parseKey(key);
  const before = parseKey(was);
  if (!to || (before && before.pc === to.pc && before.minor === to.minor)) return null;
  const words = shiftOf(playedChords(lyrics), before, to);
  const bars = shiftOf(chartPlayed(chart), before, to);
  if (!words && !bars) return null;
  const guess = guessKey(songChords(lyrics).length ? songChords(lyrics) : chartChords(chart));
  const from = (before ? was! : (guess && keyName(guess.pc, guess.minor)) || chartChords(chart)[0] || songChords(lyrics)[0]).trim();
  return { words, chart: bars, from };
}
