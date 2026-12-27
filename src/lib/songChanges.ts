/**
 * What changed inside a line of a song: the words and the chords of one version
 * the other doesn't have. For who decides about a suggestion, a version or a
 * newer song: the changed line says it changed, these say what.
 */
import { parseLine } from './songFormat';

/** By their place in the line: its words, and its chords, as they are drawn (songPage/inks). */
export interface Changed {
  words: Set<number>;
  chords: Set<number>;
}

/** Pairs of equal things, in order (longest common subsequence). */
function matches<T>(a: T[], b: T[], same: (x: T, y: T) => boolean): [number, number][] {
  const n = b.length + 1;
  const at = new Int32Array((a.length + 1) * n);
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) at[i * n + j] = same(a[i], b[j]) ? at[(i + 1) * n + j + 1] + 1 : Math.max(at[(i + 1) * n + j], at[i * n + j + 1]);
  const out: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (same(a[i], b[j])) out.push([i++, j++]);
    else if (at[(i + 1) * n + j] >= at[i * n + j + 1]) i++;
    else j++;
  }
  return out;
}

/** The words of a line with the chords on each, by number; the chords after the last word are on a word of their own. */
function read(line: string): { words: string[]; chords: { c: string; n: number }[][] } {
  const m = parseLine(line);
  let n = 0;
  if (m.row) return { words: [], chords: [m.tail.map((c) => ({ c, n: n++ }))] };
  const chords = m.words.map((w) => w.chords.map((x) => ({ c: x.chord, n: n++ })));
  return { words: m.words.map((w) => w.text), chords: [...chords, m.tail.map((c) => ({ c, n: n++ }))] };
}

export function changedInLine(from: string, to: string): { from: Changed; to: Changed } {
  const [a, b] = [read(from), read(to)];
  const out = { from: { words: new Set<number>(), chords: new Set<number>() }, to: { words: new Set<number>(), chords: new Set<number>() } };
  const chords = (x: { c: string; n: number }[] = [], y: { c: string; n: number }[] = []) => {
    const met = matches(x, y, (p, q) => p.c === q.c);
    x.forEach((p, i) => met.some(([k]) => k === i) || out.from.chords.add(p.n));
    y.forEach((p, i) => met.some(([, k]) => k === i) || out.to.chords.add(p.n));
  };
  let [i, j] = [0, 0];
  // Between two words both have, a word stands in the place of another: its chord is compared with that one's.
  for (const [k, l] of [...matches(a.words, b.words, (x, y) => x === y), [a.words.length, b.words.length]]) {
    for (; i < k || j < l; i++, j++) {
      const [x, y] = [i < k ? i : -1, j < l ? j : -1];
      if (x >= 0) out.from.words.add(x);
      if (y >= 0) out.to.words.add(y);
      chords(a.chords[x], b.chords[y]);
    }
    [i, j] = [k, l];
    chords(a.chords[k], b.chords[l]);
    i++;
    j++;
  }
  return out;
}

const letters = (s: string) => read(s).words.map((w) => w.toLowerCase());

/** Which taken-away line each added one stands for: the ones that share enough, in order. The others are new, or gone. */
export function sameLines(del: string[], add: string[]): [number, number][] {
  if (del.length * add.length > 4000) return [];
  const alike = (x: string, y: string) => {
    const [a, b] = [letters(x), letters(y)];
    if (!a.length || !b.length) return a.length === b.length;
    return matches(a, b, (p, q) => p === q).length * 2 >= Math.min(a.length, b.length);
  };
  return matches(del, add, alike);
}
