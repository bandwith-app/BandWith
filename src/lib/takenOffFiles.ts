/**
 * Files that are no longer their song's: removed, replaced, or the song deleted. Whatever sounds has
 * a Pause in reach only while its song has that file, so one taken off stops, is never started again
 * (by Resume or anything), and whoever remembers it forgets it.
 */

export type TakenOff = { songId: string; gone: string[]; /** The song's file to hear now. */ now: string | null };

const taken = new Set<string>();
const fileKey = (songId: string, ref: string) => `${songId}\n${ref}`;
const listeners = new Set<(t: TakenOff) => void>();
/** The app's player (audioPlayer): told last, when the others have already forgotten the file. */
let player: ((t: TakenOff) => void) | null = null;
let stopping = false;

export const isTakenOff = (songId: string, ref: string): boolean => taken.has(fileKey(songId, ref));
/** The player is being stopped for this: not the person closing it (practiceSession). */
export const takingOff = (): boolean => stopping;
export const forgetTakenOff = (): void => taken.clear();

export const onFilesTakenOff = (l: (t: TakenOff) => void): void => {
  listeners.add(l);
};
export const playerForTakenOff = (p: (t: TakenOff) => void): void => {
  player = p;
};

/** The song's files were `was`, now they are `is`. */
export function songFilesChanged(songId: string, was: readonly string[], is: readonly string[], now: string | null = null): void {
  is.forEach((ref) => taken.delete(fileKey(songId, ref)));
  const gone = was.filter((ref) => !is.includes(ref));
  if (!gone.length) return;
  gone.forEach((ref) => taken.add(fileKey(songId, ref)));
  const off = { songId, gone, now };
  listeners.forEach((l) => l(off));
  stopping = true;
  try {
    player?.(off);
  } finally {
    stopping = false;
  }
}
