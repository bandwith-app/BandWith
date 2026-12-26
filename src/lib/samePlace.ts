/** Is a place typed by hand the one the travel miles were worked out for, written a bit differently? */

const SMALL_WORDS = new Set(['the', 'a', 'an', 'at', 'and', 'la', 'le', 'il', 'el', 'die', 'der', 'das', 'o', 'os', 'as']);

const words = (s?: string | null): string[] => {
  const all = (s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  const kept = all.filter((w) => !SMALL_WORDS.has(w));
  return kept.length ? kept : all;
};

/** Letters to add, drop or change to go from one word to the other; stops counting past `max`. */
const edits = (a: string, b: string, max: number): number => {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const next = [i];
    for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
};

/** A slip of the finger: one letter in a word of five or more, two in a long one. Never a number: Pier 17 is not Pier 40. */
const sameWord = (a: string, b: string): boolean => {
  if (a === b) return true;
  const short = Math.min(a.length, b.length);
  if (short < 5 || /\d/.test(a + b)) return false;
  const max = short >= 9 ? 2 : 1;
  return edits(a, b, max) <= max;
};
const has = (list: string[], w: string) => list.some((x) => sameWord(x, w));

/** `details`: the known place's address and city, so "Glenwood Manor, Rhinebeck" is still Glenwood Manor in Rhinebeck. */
export function samePlace(typed: string, known: string, details = ''): boolean {
  const a = words(typed);
  const b = words(known);
  if (!a.length || !b.length) return a.length === b.length;
  if (a.join('') === b.join('')) return true;
  const name = words(known.split(',')[0]);
  // Every word of the place's name is there, and what is added is its own address or city.
  const full = [...b, ...words(details)];
  return name.every((w) => has(a, w)) && a.every((w) => has(full, w));
}
