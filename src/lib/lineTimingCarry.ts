/**
 * Case 40 (12-20 feedback, DF9): correcting one word of the lyrics dropped
 * every line timing, because the timing carries a hash of the words
 * (lineTiming.ts). Here the timing follows the lines instead:
 *   · a line still there (same words) keeps its time;
 *   · lines rewritten in place (as many new lines as old ones between two
 *     that stayed) keep the times of the lines they replace: a word changed
 *     doesn't move where a line starts;
 *   · any other new line gets a time in between its neighbours and is named
 *     in `retap`, so I tap just that one again (Lyrics timing).
 * Bars per line: the bars follow their lines, a new line gets 2 bars.
 * Two voices at once (`over`): kept where the two lines are still neighbors.
 * Nothing of the old lines left (a new song): null, the timing goes.
 *
 * Pure: no React, no I/O.
 */
import { liveLines, lyricsHash, validLineTiming, type LineTiming } from './lineTiming';
import { overlapPairs } from './lineOverlap';
import { tapLines } from './syncLines';

const NEW_LINE_BARS = 2;

export interface CarriedTiming {
  /** The timing for the new lyrics (valid for them), with `retap` when lines need a new time. */
  timing: LineTiming;
  /** liveLines indexes of the new lyrics whose time was guessed: tap them again. */
  retap: number[];
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** Pairs of equal lines, in order (longest common subsequence). */
function commonLines(a: string[], b: string[]): [number, number][] {
  const n = a.length;
  const m = b.length;
  const len: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) len[i][j] = a[i] === b[j] ? len[i + 1][j + 1] + 1 : Math.max(len[i + 1][j], len[i][j + 1]);
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[i] === b[j]) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (len[i + 1][j] >= len[i][j + 1]) i++;
    else j++;
  }
  return pairs;
}

/** Half the words (or more) still there: the same line, a word or two changed. */
function similar(a: string, b: string): boolean {
  const wa = a.split(/\s+/).filter(Boolean);
  const wb = new Set(b.split(/\s+/).filter(Boolean));
  if (!wa.length || !wb.size) return false;
  const kept = wa.filter((w) => wb.has(w)).length;
  return kept * 2 >= Math.max(wa.length, wb.size);
}

/** For each new line, the old line it continues (null: a new line). */
function lineMap(oldLines: string[], newLines: string[]): { from: (number | null)[]; matched: number } {
  const pairs = commonLines(oldLines, newLines);
  const from: (number | null)[] = newLines.map(() => null);
  let matched = 0;
  let oi = 0;
  let ni = 0;
  const fillGap = (oEnd: number, nEnd: number) => {
    // Rewritten in place: as many new lines as old ones between two that stayed.
    // Only a line that is still mostly the same keeps its time; one written anew is tapped again.
    if (oEnd - oi === nEnd - ni)
      for (let k = 0; k < nEnd - ni; k++) if (similar(oldLines[oi + k], newLines[ni + k])) from[ni + k] = oi + k;
  };
  for (const [o, n] of pairs) {
    fillGap(o, n);
    from[n] = o;
    matched++;
    oi = o + 1;
    ni = n + 1;
  }
  fillGap(oldLines.length, newLines.length);
  return { from, matched };
}

export function carryLineTiming(oldLyrics: string | null | undefined, newLyrics: string | null | undefined, timing: unknown): CarriedTiming | null {
  const saved = validLineTiming(timing, oldLyrics);
  if (!saved) return null;
  const oldLines = liveLines(oldLyrics).map((l) => norm(l.text));
  const newLines = liveLines(newLyrics).map((l) => norm(l.text));
  if (!newLines.length) return null;
  const { from, matched } = lineMap(oldLines, newLines);
  // Not one line of the old words left: a new song, nothing to carry.
  if (matched === 0 && from.every((x) => x == null)) return null;
  // Lines still to tap again from before (an earlier carry) stay named.
  const before = new Set(saved.retap ?? []);
  const retap = from.flatMap((o, i) => (o == null || before.has(o) ? [i] : []));
  const hash = lyricsHash(newLyrics);
  const over = carryOver(saved.over, from, oldLyrics, newLyrics);
  const on = saved.audio ? { audio: saved.audio } : {};

  if (saved.mode === 'bars' && saved.bars?.length === oldLines.length) {
    const perBar = ticksPerBar(saved);
    if (perBar) {
      const bars = from.map((o) => (o == null ? NEW_LINE_BARS : saved.bars![o]));
      const at: number[] = [];
      bars.reduce((tick, b) => (at.push(tick), tick + Math.max(0, b) * perBar), saved.at[0] ?? 0);
      return { timing: withRetap({ v: 1, hash, at, mode: 'bars', bars, ...over, ...on }, retap), retap };
    }
  }

  // Taps (or bars that can't be read back): known times stay, the others in between.
  const at = placed(from, saved.at, 4);
  // A .lrc's lines keep the moments of the file the same way (2 s a new line at the end).
  const file = saved.from ? { from: saved.from, ...(saved.ms ? { ms: placed(from, saved.ms, 2000) } : {}) } : {};
  return { timing: withRetap({ v: 1, hash, at, mode: saved.mode, ...file, ...over, ...on }, retap), retap };
}

/** Where each line starts now: a known one where it was, a run of new ones shares the span between two known ones. */
function placed(from: (number | null)[], was: readonly number[], each: number): number[] {
  const at = from.map((o) => (o == null ? NaN : was[o]));
  for (let i = 0; i < at.length; i++) {
    if (!Number.isNaN(at[i])) continue;
    let j = i;
    while (j < at.length && Number.isNaN(at[j])) j++;
    const prev = i > 0 ? at[i - 1] : null;
    const next = j < at.length ? at[j] : null;
    // At the end, `each` a line (a bar: 4 ticks).
    // Never before the song's start (new lines added above the first timed one).
    const lo = prev ?? (next != null ? Math.max(0, next - (j - i) * each) : 0);
    const hi = next ?? lo + (j - i + 1) * each;
    for (let k = i; k < j; k++) at[k] = round2(lo + ((hi - lo) * (k - i + 1)) / (j - i + 1));
    i = j - 1;
  }
  // In order: a moved line never starts before the one above it.
  for (let i = 1; i < at.length; i++) if (at[i] < at[i - 1]) at[i] = at[i - 1];
  return at;
}

/** The overlaps whose two lines are both still there, one right after the other, sung by different voices. */
function carryOver(over: LineTiming['over'], from: (number | null)[], oldLyrics: string | null | undefined, newLyrics: string | null | undefined): Pick<LineTiming, 'over'> {
  if (!over?.length) return {};
  const ticks = new Map(over);
  const was = new Map(overlapPairs(oldLyrics).map((p) => [p.line, p.with]));
  const out = overlapPairs(newLyrics).flatMap((p): [number, number][] => {
    const o = from[p.line];
    if (o == null || !ticks.has(o) || from[p.with] == null || was.get(o) !== from[p.with]) return [];
    return [[p.line, ticks.get(o)!]];
  });
  return out.length ? { over: out } : {};
}

/** The same for a song whose lines get new times (a .lrc file): what was lit together with them stays so, where the lines are still there. */
export function overKept(timing: unknown, oldLyrics: string | null | undefined, newLyrics: string | null | undefined): Pick<LineTiming, 'over'> {
  const saved = validLineTiming(timing, oldLyrics);
  if (!saved?.over) return {};
  const words = (lyrics: string | null | undefined) => liveLines(lyrics).map((l) => norm(l.text));
  return carryOver(saved.over, lineMap(words(oldLyrics), words(newLyrics)).from, oldLyrics, newLyrics);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

const withRetap = (t: LineTiming, retap: number[]): LineTiming => (retap.length ? { ...t, retap } : t);

/** Ticks in one bar, read back from a bars-per-line timing (null when no line spans a bar). */
function ticksPerBar(t: LineTiming): number | null {
  const bars = t.bars ?? [];
  for (let i = 0; i + 1 < t.at.length; i++) if (bars[i] > 0) return (t.at[i + 1] - t.at[i]) / bars[i];
  return null;
}

/**
 * The lines to tap again, numbered as the Lyrics timing screen lists them
 * (tapLines: the lines tapped, from 1). A chord row that starts with the
 * line after it is never tapped: it follows that line.
 */
export function retapLineNumbers(lyrics: string | null | undefined, retap: readonly number[] | undefined): number[] {
  if (!retap?.length) return [];
  const want = new Set(retap);
  return tapLines(lyrics).flatMap((l, k) => (want.has(l.line) ? [k + 1] : []));
}

/** "Line 5 · Tap its time again", "Lines 5, 6 · Tap their time again". */
export function retapLabel(numbers: number[], tr: (s: string, v?: Record<string, string | number>) => string): string {
  return numbers.length === 1
    ? tr('Line {n} · Tap its time again', { n: numbers[0] })
    : tr('Lines {list} · Tap their time again', { list: numbers.join(', ') });
}
