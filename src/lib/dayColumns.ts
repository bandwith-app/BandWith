/**
 * A night of more than four times, in columns: three, and two or one when a
 * word wouldn't fit whole (larger text, a narrow phone, "SPERRSTUNDE").
 */

/** One letter of the mono label, at the text's own size. */
const LETTER = 7.4;

/** The narrowest column, in px at 100% text, for these labels and times. */
export function dayColumn(words: string[]): number {
  // A time is set half a point larger than its label.
  const letters = Math.max(0, ...words.map((w) => (/\d/.test(w) ? Math.ceil(w.length * 1.09) : w.length)));
  return Math.ceil(letters * LETTER);
}

/** Goes with `--day-col`, the number above. */
export const DAY_GRID = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,max(30%,calc(var(--day-col)*var(--bw-text-scale,1)))),1fr))]';
